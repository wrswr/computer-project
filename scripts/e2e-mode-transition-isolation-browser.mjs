import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer as createTcpServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';

const webOrigin = process.env.PCWORLD_BROWSER_TEST_WEB ?? 'http://127.0.0.1:5174';
const edgePath = [
  process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
  process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
].filter(Boolean).find(existsSync);
assert.ok(edgePath, 'Microsoft Edge is required for the mode transition isolation walkthrough.');

let edge;
let pageDevtools;
let browserDevtools;
let profile;
let cleanupError;
let campaignComputer;
const browserErrors = [];
const checks = [];
const isolationStages = [];

async function reserveLoopbackPort() {
  const server = createTcpServer();
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not allocate an Edge debugging port.');
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  return address.port;
}

function connectDevTools(endpoint) {
  const socket = new WebSocket(endpoint);
  let nextId = 0;
  const pending = new Map();
  const ready = new Promise((resolve, reject) => { socket.once('open', resolve); socket.once('error', reject); });
  socket.on('message', (raw) => {
    const message = JSON.parse(raw.toString());
    if (message.method === 'Runtime.exceptionThrown') browserErrors.push(message.params.exceptionDetails?.exception?.description ?? message.params.exceptionDetails?.text ?? 'uncaught browser exception');
    if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') browserErrors.push(message.params.args?.map((item) => item.value ?? item.description ?? '').join(' '));
    if (!pending.has(message.id)) return;
    const item = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) item.reject(new Error(message.error.message));
    else item.resolve(message.result);
  });
  socket.on('close', () => {
    for (const item of pending.values()) item.reject(new Error('DevTools socket closed before the command completed.'));
    pending.clear();
  });
  function command(method, params = {}) {
    const id = ++nextId;
    return new Promise((resolve, reject) => { pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params })); });
  }
  return { socket, ready, command };
}

async function evaluate(expression) {
  const response = await pageDevtools.command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
  if (response.exceptionDetails) throw new Error(response.exceptionDetails.exception?.description ?? response.exceptionDetails.text);
  return response.result?.value;
}

async function waitFor(expression, predicate, label, timeoutMs = 25_000) {
  const deadline = Date.now() + timeoutMs;
  let value;
  while (Date.now() < deadline) {
    value = await evaluate(expression);
    if (predicate(value)) return value;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  const tail = await evaluate("document.body?.innerText.slice(-1100) ?? ''").catch(() => '');
  throw new Error(label + ' timed out; last state=' + JSON.stringify(value) + '; page=' + JSON.stringify(tail) + '; browserErrors=' + JSON.stringify(browserErrors.slice(-8)));
}

async function click(selector, label, text = '') {
  const expression = "(() => { const wanted = " + JSON.stringify(text) + "; const button = [...document.querySelectorAll(" + JSON.stringify(selector) + ")].find((item) => !item.disabled && (item.textContent.includes(wanted) || (item.getAttribute('aria-label') || '').includes(wanted))); if (!button) return false; button.click(); return true; })()";
  assert.equal(await evaluate(expression), true, 'button unavailable: ' + label);
}

async function selectValue(selector, value) {
  const expression = "(() => { const select = document.querySelector(" + JSON.stringify(selector) + "); if (!select || ![...select.options].some((option) => option.value === " + JSON.stringify(value) + ")) return false; select.value = " + JSON.stringify(value) + "; select.dispatchEvent(new Event('change', { bubbles: true })); return true; })()";
  return evaluate(expression);
}

async function readProgress(project = 'progress => progress') {
  const expression = "(async () => { const db = await new Promise((resolve, reject) => { const request = indexedDB.open('pc-world'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); }); const progress = await new Promise((resolve, reject) => { const request = db.transaction('player-progress', 'readonly').objectStore('player-progress').get('local-player'); request.onsuccess = () => resolve(request.result ?? null); request.onerror = () => reject(request.error); }); db.close(); return progress ? ((" + project + ")(progress)) : null; })()";
  return evaluate(expression);
}

async function waitProgress(project, predicate, label, timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs;
  let value;
  while (Date.now() < deadline) {
    value = await readProgress(project);
    if (predicate(value)) return value;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(label + ' timed out; last profile value=' + JSON.stringify(value));
}

async function readSharedComputer() {
  return readProgress('progress => progress.sharedComputer ?? null');
}

async function assertShared(expected, label) {
  assert.deepEqual(await readSharedComputer(), expected, label);
  isolationStages.push(label);
}

async function openMoreModes(label) {
  const selector = 'nav.game-mode-nav button[aria-controls="game-mode-overflow"]';
  const expanded = await evaluate("document.querySelector(" + JSON.stringify(selector) + ")?.getAttribute('aria-expanded') === 'true'");
  if (!expanded) await click(selector, label, '更多玩法');
  await waitFor("Boolean(document.querySelector('#game-mode-overflow'))", Boolean, label + ' menu opens');
}

async function waitShell() {
  await waitFor("Boolean(document.querySelector('nav.game-mode-nav button[aria-label=\"冒险世界\"]:not(:disabled)'))", Boolean, 'complete game shell and isolated save load', 60_000);
}

async function startEdge() {
  const port = await reserveLoopbackPort();
  profile = await mkdtemp(path.join(path.resolve(os.tmpdir()), 'pcw-mode-isolation-'));
  edge = spawn(edgePath, [
    '--headless=new', '--edge-skip-compat-layer-relaunch', '--no-first-run', '--disable-extensions', '--disable-background-mode',
    '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader',
    '--disable-breakpad', '--disable-crash-reporter', '--disable-features=Crashpad',
    '--remote-debugging-port=' + port, '--user-data-dir=' + profile, 'about:blank',
  ], { windowsHide: true, stdio: 'ignore' });
  let target;
  for (let attempt = 0; attempt < 400; attempt += 1) {
    if (edge.exitCode !== null) throw new Error('Isolated Edge exited before DevTools became ready.');
    try {
      const targets = await fetch('http://127.0.0.1:' + port + '/json/list').then((response) => response.json());
      target = targets.find((item) => item.type === 'page' && item.webSocketDebuggerUrl);
      if (target) break;
    } catch { /* Edge is starting. */ }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert.ok(target?.webSocketDebuggerUrl, 'Isolated Edge page DevTools did not become ready.');
  pageDevtools = connectDevTools(target.webSocketDebuggerUrl.replace('localhost', '127.0.0.1'));
  await pageDevtools.ready;
  const browserTarget = await fetch('http://127.0.0.1:' + port + '/json/version').then((response) => response.json());
  assert.ok(browserTarget.webSocketDebuggerUrl, 'Isolated Edge browser DevTools did not become ready.');
  browserDevtools = connectDevTools(browserTarget.webSocketDebuggerUrl.replace('localhost', '127.0.0.1'));
  await browserDevtools.ready;
  await pageDevtools.command('Runtime.enable');
  await pageDevtools.command('Page.enable');
}

try {
  const health = await fetch(webOrigin, { signal: AbortSignal.timeout(15_000) });
  assert.equal(health.ok, true, 'local game web is unavailable at ' + webOrigin);
  await startEdge();
  await pageDevtools.command('Page.navigate', { url: webOrigin + '/' });
  await waitShell();
  assert.equal(await readProgress(), null, 'the isolated Edge profile starts without a pre-existing player save');

  await openMoreModes('open Free Lab');
  await click('#game-mode-overflow button', 'open Free Lab to establish a campaign computer', '自由实验室');
  await waitFor("Boolean(document.querySelector('#free-lab-title') && document.querySelector('#lab-fault-component'))", Boolean, 'Free Lab opens from the full game shell');
  await click('.lab-workload-list .lab-choice', 'set a non-default campaign workload', '4K 创作');
  assert.equal(await selectValue('#lab-fault-component', 'cooling'), true, 'Free Lab exposes the cooling component control');
  await click('.lab-fault-controls button', 'degrade cooling health through the Free Lab UI', '降低健康度 45%');
  const savedBaseline = await waitProgress(
    'progress => ({ schemaVersion: progress.schemaVersion, sharedComputer: progress.sharedComputer, bootEscapeCompletions: progress.bootEscapeCompletions, freeLabCheckpoint: progress.freeLabCheckpoint })',
    (value) => value?.schemaVersion === 26 && value.sharedComputer?.workloadId === 'creator-4k' && value.sharedComputer?.components?.cooling?.health === 55 && Boolean(value.freeLabCheckpoint),
    'Free Lab saves the non-default campaign workload, cooling health, and its own checkpoint',
  );
  campaignComputer = savedBaseline.sharedComputer;
  assert.equal(campaignComputer.components.cooling.health, 55);
  assert.deepEqual(await readSharedComputer(), campaignComputer, 'the Free Lab baseline is durable before other modes open');
  checks.push('Free Lab UI saved the campaign baseline: 4K Creator workload and cooling health 55%.');

  await click('nav.game-mode-nav button[aria-label="冒险世界"]', 'enter Adventure World');
  await waitFor("Boolean(document.querySelector('#adventure-title'))", Boolean, 'Adventure World opens');
  await assertShared(campaignComputer, 'entering Adventure World preserves sharedComputer');
  checks.push('Adventure World was opened without deploying a mission; its fixed screen did not write the campaign computer.');

  await click('nav.game-mode-nav button[aria-label="整机挑战"]', 'enter the starter Builder challenge');
  await waitFor("Boolean(document.querySelector('.builder-layout') && document.querySelector('.builder-case-id span')?.textContent.trim() === 'BUILD-1080P-001')", Boolean, 'the unlocked starter Builder challenge opens');
  const alternatePart = await waitFor(
    "(() => { for (const select of document.querySelectorAll('.builder-part-card select')) { const option = [...select.options].find((item) => item.value && item.value !== select.value); if (option) return { selectId: select.id, category: select.id.slice(5), previous: select.value, next: option.value, partName: option.textContent.trim() }; } return null; })()",
    (value) => Boolean(value?.next),
    'the Builder UI exposes an alternate hardware part',
  );
  assert.equal(await selectValue('#' + alternatePart.selectId, alternatePart.next), true, 'change one hardware selection using an option offered by the UI');
  await waitFor("document.querySelector(" + JSON.stringify('#' + alternatePart.selectId) + ")?.value ?? ''", (value) => value === alternatePart.next, 'Builder selection changes');
  const savedBuilderSelection = await waitProgress('progress => progress.builderSelection', (value) => value?.[alternatePart.category] === alternatePart.next, 'Builder choice saves in its own profile field');
  assert.equal(savedBuilderSelection[alternatePart.category], alternatePart.next);
  await assertShared(campaignComputer, 'changing a Builder component without submitting preserves sharedComputer');
  checks.push('Builder challenge component selection changed by UI and persisted separately; no plan was submitted.');

  await click('nav.game-mode-nav button[aria-label="硬件防线"]', 'enter Hardware Defense');
  await waitFor("Boolean(document.querySelector('#tower-title') && document.querySelector('.tower-deploy-roster'))", Boolean, 'Hardware Defense opens with deployment controls', 40_000);
  const availableLane = await waitFor(
    "[...document.querySelectorAll('.tower-deploy-roster button')].find((button) => !button.disabled)?.textContent.trim() ?? ''",
    (value) => value.length > 0,
    'one enabled defense node is offered',
  );
  await click('.tower-deploy-roster button', 'deploy one defense node', availableLane);
  const defenseProgress = await waitProgress(
    'progress => ({ sharedComputer: progress.sharedComputer, commands: progress.towerDefenseCheckpoint?.commands?.length ?? 0 })',
    (value) => value?.commands === 1,
    'one defense deployment is saved to its own checkpoint',
  );
  assert.equal(defenseProgress.commands, 1, 'one defense node was deployed and saved');
  assert.deepEqual(defenseProgress.sharedComputer, campaignComputer, 'defense checkpoint does not include or mutate sharedComputer');
  await assertShared(campaignComputer, 'entering Hardware Defense and deploying one node preserves sharedComputer');
  checks.push('Hardware Defense accepted one UI deployment and saved one deterministic defense command without touching the campaign computer.');

  await openMoreModes('open Startup Escape');
  await click('#game-mode-overflow button', 'enter a Startup Escape route', '启动密室');
  await waitFor("Boolean(document.querySelector('#boot-title'))", Boolean, 'Startup Escape opens its rescue route');
  await assertShared(campaignComputer, 'opening a fixed rescue route preserves the campaign computer');
  await click('.boot-options button', 'answer the first rescue node', '断电后检查内存插槽');
  await assertShared(campaignComputer, 'repairing a fixed rescue route preserves the campaign computer');
  await click('.boot-hub-nav button', 'open shared campaign boot inspection', '战役启动检查');
  await waitFor("Boolean(document.querySelector('#boot-campaign-title'))", Boolean, 'shared boot inspection opens');
  await assertShared(campaignComputer, 'switching to shared inspection does not change the campaign computer');
  await click('nav.game-mode-nav button[aria-label="冒险世界"]', 'return to Adventure World');
  await waitFor("Boolean(document.querySelector('#adventure-title'))", Boolean, 'Adventure World reopens');
  await assertShared(campaignComputer, 'returning from Startup Escape preserves the campaign computer');
  await openMoreModes('return to Free Lab');
  await click('#game-mode-overflow button', 'return to Free Lab from Startup Escape', '自由实验室');
  const returnedLab = await waitFor(
    "({ title: document.querySelector('#free-lab-title')?.textContent.trim(), workload: document.querySelector('.lab-workload-list .lab-choice-active')?.textContent.trim() })",
    (value) => value?.title === '自由实验室' && Boolean(value.workload), 'Free Lab reopens on the campaign computer',
  );
  assert.equal(returnedLab.workload, '4K 创作');
  await assertShared(campaignComputer, 'returning to Free Lab preserves the campaign computer');
  checks.push('Fixed rescue route and shared boot inspection preserve the campaign computer on entry; fixed route repairs remain independent.');
  await pageDevtools.command('Page.reload', { ignoreCache: true });
  await waitShell();
  await assertShared(campaignComputer, 'refresh preserves the campaign sharedComputer');
  const afterRefresh = await readProgress('progress => ({ sharedComputer: progress.sharedComputer, builderSelection: progress.builderSelection, defenseCommands: progress.towerDefenseCheckpoint?.commands?.length ?? 0, freeLabCheckpoint: progress.freeLabCheckpoint })');
  assert.deepEqual(afterRefresh.sharedComputer, campaignComputer);
  assert.equal(afterRefresh.builderSelection[alternatePart.category], alternatePart.next, 'the Builder selection survives refresh independently');
  assert.equal(afterRefresh.defenseCommands, 1, 'the one-node defense checkpoint survives refresh independently');
  assert.ok(afterRefresh.freeLabCheckpoint, 'the unchanged Free Lab checkpoint survives refresh');
  assert.deepEqual(browserErrors, [], 'browser exceptions and console errors: ' + browserErrors.join(' | '));

  checks.push('After full-game-shell refresh, the shared computer and independent Builder/Defense progress remain saved.');
  console.log(JSON.stringify({
    status: 'passed',
    baseline: {
      workloadId: campaignComputer.workloadId,
      coolingHealth: campaignComputer.components.cooling.health,
      seed: campaignComputer.seed,
      tick: campaignComputer.tick,
    },
    expectedModeTransition: { mode: 'Startup Escape', workloadId: campaignComputer.workloadId, seed: campaignComputer.seed, bootStatus: campaignComputer.metrics.bootStatus },
    builderSelection: alternatePart,
    defenseDeployment: availableLane,
    isolationAssertionCount: isolationStages.length,
    isolationStages,
    checks,
  }, null, 2));
} finally {
  if (browserDevtools?.socket.readyState === WebSocket.OPEN) {
    await Promise.race([
      browserDevtools.command('Browser.close').catch(() => undefined),
      new Promise((resolve) => setTimeout(resolve, 2_000)),
    ]);
  }
  if (pageDevtools?.socket.readyState === WebSocket.OPEN) pageDevtools.socket.close();
  if (browserDevtools?.socket.readyState === WebSocket.OPEN) browserDevtools.socket.close();
  let edgeStopped = !edge || edge.exitCode !== null;
  if (!edgeStopped) {
    edgeStopped = await Promise.race([
      new Promise((resolve) => edge.once('close', () => resolve(true))),
      new Promise((resolve) => setTimeout(() => resolve(false), 6_000)),
    ]);
  }
  if (!edgeStopped && edge?.pid) {
    const killed = spawnSync('taskkill.exe', ['/PID', String(edge.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
    if (killed.error || killed.status !== 0) edge.kill();
    edgeStopped = await Promise.race([
      new Promise((resolve) => edge.once('close', () => resolve(true))),
      new Promise((resolve) => setTimeout(() => resolve(false), 5_000)),
    ]);
  }
  if (!edgeStopped) cleanupError = new Error('Could not confirm the isolated Edge process tree has stopped; profile removal was skipped.');
  if (profile && edgeStopped) {
    const tempRoot = path.resolve(os.tmpdir());
    if (!profile.startsWith(tempRoot + path.sep)) cleanupError = new Error('Refusing to remove Edge profile outside the temp directory.');
    else {
      try { await rm(profile, { recursive: true, force: true, maxRetries: 6, retryDelay: 250 }); }
      catch (error) { cleanupError = error; }
    }
  }
}
if (cleanupError) throw cleanupError;
