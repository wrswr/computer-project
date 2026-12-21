import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer as createTcpServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';

let webOrigin;
let viteProcess;
const browserPath = [
  process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Google', 'Chrome', 'Application', 'chrome.exe'),
  process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'Google', 'Chrome', 'Application', 'chrome.exe'),
  process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
  process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
].filter(Boolean).find(existsSync);
if (!browserPath) throw new Error('Chrome or Microsoft Edge is required for the isolated adventure resume check.');

let edge;
let devtools;
let profile;
let cleanupError;
const browserErrors = [];

async function reserveLoopbackPort() {
  const listener = createTcpServer();
  await new Promise((resolve, reject) => {
    listener.once('error', reject);
    listener.listen(0, '127.0.0.1', resolve);
  });
  const address = listener.address();
  if (!address || typeof address === 'string') throw new Error('Could not allocate an Edge debugging port.');
  await new Promise((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()));
  return address.port;
}

function connectDevTools(endpoint) {
  const socket = new WebSocket(endpoint);
  let nextId = 0;
  const pending = new Map();
  const ready = new Promise((resolve, reject) => {
    socket.once('open', resolve);
    socket.once('error', reject);
  });
  socket.on('message', (raw) => {
    const message = JSON.parse(raw.toString());
    if (message.method === 'Runtime.exceptionThrown') {
      browserErrors.push(message.params.exceptionDetails?.exception?.description ?? message.params.exceptionDetails?.text ?? 'uncaught browser exception');
    } else if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
      browserErrors.push(message.params.args?.map((argument) => argument.value ?? argument.description ?? '').join(' '));
    } else if (message.method === 'Network.loadingFailed') {
      browserErrors.push(`network ${message.params.requestId}: ${message.params.errorText} (${message.params.canceled ? 'canceled' : 'failed'})`);
    }
    if (!pending.has(message.id)) return;
    const { resolve, reject } = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) reject(new Error(message.error.message));
    else resolve(message.result);
  });
  socket.on('close', () => {
    const error = new Error('DevTools connection closed while a command was pending.');
    for (const request of pending.values()) request.reject(error);
    pending.clear();
  });
  socket.on('error', (error) => {
    for (const request of pending.values()) request.reject(error);
    pending.clear();
  });
  function command(method, params = {}) {
    const id = ++nextId;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });
  }
  return { socket, ready, command };
}

async function evaluate(expression) {
  const response = await devtools.command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
  if (response.exceptionDetails) throw new Error(response.exceptionDetails.text);
  return response.result?.value;
}

import { loadVerifierModules } from './load-verifier-modules.mjs';
async function waitFor(expression, predicate, label, timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs;
  let value;
  while (Date.now() < deadline) {
    try { value = await evaluate(expression); } catch { await new Promise(resolve => setTimeout(resolve, 100)); continue; }
    if (predicate(value)) return value;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  const page = await evaluate("({ href: location.href, readyState: document.readyState, title: document.title, root: document.querySelector('#root')?.innerHTML.slice(0, 400), body: document.body?.innerText.slice(-1000) ?? '' })").catch((error) => ({ evaluationError: error.message }));
  throw new Error(label + ' timed out; last state: ' + JSON.stringify(value) + '; page: ' + JSON.stringify(page) + '; browser errors: ' + JSON.stringify(browserErrors.slice(-12)));
}

async function click(selector, label, text) {
  const clicked = await evaluate(`(() => {
    const item = [...document.querySelectorAll(${JSON.stringify(selector)})].find((button) => !button.disabled &&
      (button.textContent.includes(${JSON.stringify(text)}) || button.getAttribute('aria-label')?.includes(${JSON.stringify(text)})));
    if (!item) return false;
    item.click();
    return true;
  })()`);
  assert.equal(clicked, true, 'button unavailable: ' + label);
}

async function startEdge() {
  const port = await reserveLoopbackPort();
  profile = await mkdtemp(path.join(path.resolve(os.tmpdir()), 'pcw-adventure-resume-'));
  edge = spawn(browserPath, [
    '--headless=new', '--edge-skip-compat-layer-relaunch', '--no-first-run', '--disable-extensions', '--disable-background-mode',
    '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader',
    '--disable-breakpad', '--disable-crash-reporter', '--disable-features=Crashpad',
    '--remote-debugging-port=' + port, '--user-data-dir=' + profile, 'about:blank',
  ], { windowsHide: true, stdio: 'ignore' });
  for (let attempt = 0; attempt < 600; attempt += 1) {
    if (edge.exitCode !== null) throw new Error('Isolated Edge exited before its debugging endpoint was ready.');
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/list`);
      if (response.ok) {
        const target = (await response.json()).find((item) => item.type === 'page' && item.webSocketDebuggerUrl);
        if (target) {
          devtools = connectDevTools(target.webSocketDebuggerUrl.replace('localhost', '127.0.0.1'));
          await devtools.ready;
          await devtools.command('Runtime.enable');
          await devtools.command('Page.enable');
          await devtools.command('Network.enable');
          return;
        }
      }
    } catch { /* Edge is still starting. */ }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('Isolated Edge debugging endpoint did not become ready.');
}

async function readProgress() {
  return evaluate("(async () => { const db = await new Promise((resolve, reject) => { const r = indexedDB.open('pc-world'); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); }); try { return await new Promise((resolve, reject) => { const r = db.transaction('player-progress', 'readonly').objectStore('player-progress').get('local-player'); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); }); } finally { db.close(); } })()");
}
async function seedProgress(progress) {
  return evaluate("(async () => { const db = await new Promise((resolve, reject) => { const r = indexedDB.open('pc-world'); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); }); try { await new Promise((resolve, reject) => { const tx = db.transaction('player-progress', 'readwrite'); tx.objectStore('player-progress').put(" + JSON.stringify(progress) + ", 'local-player'); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); }); } finally { db.close(); } })()");
}
try {
  const [engine, progressModule, missionModule] = await loadVerifierModules([
    '/src/simulation/engine.ts', '/src/storage/local-progress.ts', '/src/game/adventure-mission.ts',
  ]);
  let campaign = engine.createComputerState(678901, 'creator-4k');
  campaign = engine.applySimulationCommand(campaign, { type: 'degrade-component', component: 'cooling', amount: 45 }).state;
  campaign = engine.advanceSimulation(campaign, 17);
  const seed = { ...progressModule.createEmptyProgress('PC-014'), sharedComputer: campaign, completedWorldMissionIds: ['cpu'] };
  const run = { id: 'isolated-ranked-test', worldId: 'cpu', seed: 987654, rulesVersion: 'pc-world-adventure-1',
    contentVersion: 'builtin-adventure-v1', expiresAt: new Date(Date.now() + 600000).toISOString(),
    mission: missionModule.adventureMissions.find(item => item.world === 'cpu') };
  if (process.env.PCWORLD_BROWSER_TEST_WEB) {
    const origin = new URL(process.env.PCWORLD_BROWSER_TEST_WEB);
    if (origin.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(origin.hostname)) throw new Error('Only loopback test servers are supported');
    webOrigin = origin.origin;
  } else {
    const port = await reserveLoopbackPort();
    webOrigin = 'http://127.0.0.1:' + port;
    viteProcess = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort', '--bypass-lock'], { windowsHide: true, stdio: 'ignore' });
  }
  let ready = false;
  for (let i = 0; i < 300; i++) {
    try { ready = (await fetch(webOrigin)).ok; } catch { /* Starting. */ }
    if (ready) break;
    if (viteProcess && viteProcess.exitCode !== null) throw new Error('Vite exited before becoming ready');
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.ok(ready, 'isolated Vite did not start');
  await startEdge();
  const mock = "(() => { const original = window.fetch.bind(window); const run = " + JSON.stringify(run) +
    "; window.fetch = (input, init) => { const url = new URL(typeof input === 'string' ? input : input.url, location.href); if (url.origin === location.origin && url.pathname.startsWith('/api/')) { if (url.pathname === '/api/adventure-runs' && init?.method === 'POST') return Promise.resolve(new Response(JSON.stringify({ run }), { status: 200, headers: { 'content-type': 'application/json' } })); return Promise.resolve(new Response('{}', { status: 404, headers: { 'content-type': 'application/json' } })); } return original(input, init); }; })()";
  await devtools.command('Page.addScriptToEvaluateOnNewDocument', { source: mock });
  await devtools.command('Page.navigate', { url: webOrigin + '/' });
  await waitFor("Boolean(document.querySelector('#adventure-title'))", Boolean, 'fresh adventure page');
  await waitFor("Boolean(document.querySelector('nav.game-mode-nav button:not(:disabled)'))", Boolean, 'initial save hydration');
  await new Promise(resolve => setTimeout(resolve, 1200));
  await seedProgress(seed);
  const previousTimeOrigin = await evaluate('performance.timeOrigin');
  await devtools.command('Page.reload');
  await waitFor('performance.timeOrigin', value => value !== previousTimeOrigin, 'new document after reload');
  await waitFor("Boolean(document.querySelector('.adventure-ranked-button:not(:disabled)'))", Boolean, 'seeded campaign unlocks ranked');
  const before = await readProgress();
  assert.equal(before.sharedComputer.seed, campaign.seed);
  assert.equal(before.sharedComputer.workload, campaign.workload);
  await click('.adventure-ranked-button', 'start ranked adventure', '赛季排位');
  await waitFor("Boolean(document.querySelector('.adventure-required-scan'))", Boolean, 'ranked mission is active');
  await click('.adventure-required-scan button', 'scan ranked beacon', '扫描');
  await new Promise(resolve => setTimeout(resolve, 1500));
  const during = await readProgress();
  assert.deepEqual(during.sharedComputer, before.sharedComputer, 'ranked run must not overwrite campaign computer');
  assert.deepEqual(during.adventureCheckpoint, before.adventureCheckpoint, 'ranked run must not overwrite campaign checkpoint');
  await click('nav.game-mode-nav button[aria-controls="game-mode-overflow"]', 'open more modes', '');
  await click('#game-mode-overflow button', 'open free lab', '自由实验室');
  await waitFor("Boolean(document.querySelector('#free-lab-title'))", Boolean, 'free lab opens');
  const after = await readProgress();
  assert.deepEqual(after.sharedComputer, before.sharedComputer, 'return to lab must preserve campaign computer');
  await devtools.command('Page.reload');
  await waitFor("Boolean(document.querySelector('#adventure-title'))", Boolean, 'reload returns to adventure');
  assert.deepEqual((await readProgress()).sharedComputer, before.sharedComputer, 'reload preserves campaign computer');
  const directory = path.resolve('docs/evidence/2026-12-15/ranked-campaign-isolation');
  await mkdir(directory, { recursive: true });
  const report = { status: 'passed', recordedAt: new Date().toISOString(), scope: 'isolated Edge profile, loopback Vite, mocked ranked creation only',
    checks: ['seeded campaign retains creator workload and cooling fault', 'ranked start and scan do not modify campaign computer or checkpoint',
      'switching to free lab and reloading retain campaign state'], campaignSeed: campaign.seed, rankedSeed: run.seed };
  await writeFile(path.join(directory, 'report.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report));
} finally {
  const edgeExited = edge ? new Promise((resolve) => edge.once('close', resolve)) : Promise.resolve();
  if (devtools?.socket.readyState === WebSocket.OPEN) {
    await devtools.command('Browser.close').catch(() => undefined);
    devtools.socket.close();
  }
  if (edge && edge.exitCode === null) {
    await Promise.race([edgeExited, new Promise((resolve) => setTimeout(resolve, 3_000))]);
  }
  if (edge && process.platform === 'win32' && edge.exitCode === null) {
    await new Promise((resolve) => {
      const killer = spawn('taskkill.exe', ['/PID', String(edge.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
      killer.once('close', resolve);
      killer.once('error', resolve);
    });
    await Promise.race([edgeExited, new Promise((resolve) => setTimeout(resolve, 3_000))]);
  } else if (edge && process.platform !== 'win32' && edge.exitCode === null) {
    edge.kill('SIGTERM');
    await Promise.race([edgeExited, new Promise((resolve) => setTimeout(resolve, 3_000))]);
  }
  if (profile) {
    const tempRoot = path.resolve(os.tmpdir());
    if (!profile.startsWith(tempRoot + path.sep)) cleanupError = new Error('Refusing to remove Edge profile outside the temp directory.');
    else {
      try { await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 250 }); }
      catch (error) { cleanupError = error; }
    }
  }
  if (viteProcess && viteProcess.exitCode === null) viteProcess.kill();
}

if (cleanupError) throw cleanupError;
