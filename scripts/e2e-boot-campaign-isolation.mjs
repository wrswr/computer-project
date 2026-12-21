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
async function waitProgressUntil(predicate, label) {
  const end = Date.now() + 20000;
  let value;
  while (Date.now() < end) {
    value = await readProgress();
    if (predicate(value)) return value;
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  throw new Error(label + ' timed out: ' + JSON.stringify({ memory: value?.sharedComputer?.components?.memory, checkpoint: Boolean(value?.bootEscapeCheckpoint) }));
}
async function seedProgress(progress) {
  return evaluate("(async () => { const db = await new Promise((resolve, reject) => { const r = indexedDB.open('pc-world'); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); }); try { await new Promise((resolve, reject) => { const tx = db.transaction('player-progress', 'readwrite'); tx.objectStore('player-progress').put(" + JSON.stringify(progress) + ", 'local-player'); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); }); } finally { db.close(); } })()");
}

try {
  const [engine, progressModule] = await loadVerifierModules(['/src/simulation/engine.ts', '/src/storage/local-progress.ts']);
  let campaign = engine.createComputerState(123456, 'creator-4k');
  campaign = engine.applySimulationCommand(campaign, { type: 'degrade-component', component: 'memory', amount: 45 }).state;
  campaign = engine.applySimulationCommand(campaign, { type: 'degrade-component', component: 'cooling', amount: 45 }).state;
  campaign = engine.applySimulationCommand(campaign, { type: 'degrade-component', component: 'motherboard', amount: 90 }).state;
  const seed = { ...progressModule.createEmptyProgress('PC-014'), sharedComputer: campaign };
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
  await devtools.command('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await devtools.command('Page.addScriptToEvaluateOnNewDocument', { source:
    "(() => { const original = window.fetch.bind(window); window.fetch = (input, init) => { const url = new URL(typeof input === 'string' ? input : input.url, location.href); return url.origin === location.origin && url.pathname.startsWith('/api/') ? Promise.resolve(new Response('{}', {status:404, headers:{'content-type':'application/json'}})) : original(input, init); }; })()" });
  await devtools.command('Page.navigate', { url: webOrigin + '/' });
  await waitFor("Boolean(document.querySelector('nav.game-mode-nav button:not(:disabled)'))", Boolean, 'save hydration');
  await new Promise(resolve => setTimeout(resolve, 1200));
  await seedProgress(seed);
  const oldOrigin = await evaluate('performance.timeOrigin');
  await devtools.command('Page.reload');
  await waitFor('performance.timeOrigin', value => value !== oldOrigin, 'new document');
  await waitFor("Boolean(document.querySelector('nav.game-mode-nav button:not(:disabled)'))", Boolean, 'rehydrated campaign');
  await click('nav.game-mode-nav button[aria-controls="game-mode-overflow"]', 'open more modes', '');
  await click('#game-mode-overflow button', 'open startup escape', '启动密室');
  await waitFor("Boolean(document.querySelector('#boot-title'))", Boolean, 'fixed route opens');
  const before = (await readProgress()).sharedComputer;
  await click('.boot-options button', 'answer fixed route', '断电后检查内存插槽');
  await waitFor("Boolean(document.querySelector('.boot-feedback-good'))", Boolean, 'fixed repair feedback');
  const fixed = await waitProgressUntil(value => Boolean(value?.bootEscapeCheckpoint), 'fixed checkpoint persisted');
  assert.deepEqual(fixed.sharedComputer, before, 'fixed repair cannot alter campaign');
  assert.ok(fixed.bootEscapeCheckpoint, 'fixed route checkpoint saved');
  await click('.boot-hub-nav button', 'open shared inspection', '战役启动检查');
  await waitFor("Boolean(document.querySelector('#boot-campaign-title'))", Boolean, 'shared inspection opens');
  await click('.boot-campaign-actions button', 'inspect memory', '检查节点');
  await waitFor("document.querySelector('.boot-campaign-controls [role=status]')?.textContent", value => value?.includes('55%'), 'actual memory fault shown');
  const evidenceDir = path.resolve('docs/evidence/2026-12-15/boot-campaign-isolation');
  await mkdir(evidenceDir, { recursive: true });
  await evaluate("document.querySelector('.boot-campaign-hub')?.scrollIntoView({block:'start', behavior:'instant'})");
  await new Promise(resolve => setTimeout(resolve, 1200));
  const screenshot = await devtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await writeFile(path.join(evidenceDir, 'campaign-boot-1440.png'), Buffer.from(screenshot.data, 'base64'));
  await click('.boot-campaign-actions button', 'repair memory', '维修节点');
  await waitFor("document.querySelector('.boot-campaign-controls [role=status]')?.textContent", value => value?.includes('已恢复'), 'shared repair feedback');
  const repaired = await waitProgressUntil(value => value?.sharedComputer?.components?.memory?.health === 100, 'shared repair persisted');
  assert.equal(repaired.sharedComputer.components.memory.health, 100);
  assert.equal(repaired.sharedComputer.components.cooling.health, 55);
  assert.equal(repaired.sharedComputer.workloadId, 'creator-4k');
  assert.equal(repaired.sharedComputer.seed, before.seed);
  assert.deepEqual(repaired.bootEscapeCheckpoint, fixed.bootEscapeCheckpoint);
  await click('.boot-platform-nav button', 'select motherboard', '主板平台');
  await click('.boot-campaign-actions button', 'inspect motherboard', '检查节点');
  await waitFor("document.querySelector('.boot-campaign-controls [role=status]')?.textContent", value => value?.includes('10%'), 'motherboard fault shown');
  await click('.boot-campaign-actions button', 'repair motherboard', '维修节点');
  const platformRepaired = await waitProgressUntil(value => value?.sharedComputer?.components?.motherboard?.health === 100, 'platform repair persisted');
  assert.equal(platformRepaired.sharedComputer.components.memory.health, 100);
  assert.equal(platformRepaired.sharedComputer.components.cooling.health, 55);
  assert.equal(platformRepaired.sharedComputer.workloadId, 'creator-4k');
  assert.deepEqual(platformRepaired.bootEscapeCheckpoint, fixed.bootEscapeCheckpoint);
  await click('.boot-hub-nav button', 'return to fixed route', '救援航线');
  await waitFor("document.querySelector('.boot-save-status')?.textContent", value => value?.includes('战术状态已恢复'), 'fixed route restores after shared repair');
  const origin2 = await evaluate('performance.timeOrigin');
  await devtools.command('Page.reload');
  await waitFor('performance.timeOrigin', value => value !== origin2, 'reload document');
  await waitFor("Boolean(document.querySelector('nav.game-mode-nav button:not(:disabled)'))", Boolean, 'reload campaign');
  await click('nav.game-mode-nav button[aria-controls="game-mode-overflow"]', 'open more modes after reload', '');
  await click('#game-mode-overflow button', 'reopen startup after reload', '启动密室');
  await waitFor("document.querySelector('.boot-save-status')?.textContent", value => value?.includes('战术状态已恢复'), 'fixed route resumes after reload');
  assert.deepEqual((await readProgress()).sharedComputer, platformRepaired.sharedComputer);
  const directory = path.resolve('docs/evidence/2026-12-15/boot-campaign-isolation');
  await mkdir(directory, { recursive: true });
  const report = { status: 'passed', recordedAt: new Date().toISOString(), scope: 'isolated Edge, loopback Vite, synthetic local save',
    checks: ['fixed route entry and repair preserve campaign', 'shared inspection repairs memory and motherboard independently, preserving workload and cooling fault',
      'fixed route checkpoint survives shared repair, mode switch and reload'] };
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
