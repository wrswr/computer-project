import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';
import { preview } from 'vite';
import { loadVerifierModules } from './load-verifier-modules.mjs';

const inject = process.argv.includes('--inject-failure');
const candidateOrigin = process.env.PCWORLD_BUILDER_ARENA_ORIGIN;
const candidateManifestPath = process.env.PCWORLD_BUILDER_ARENA_MANIFEST;
const stamp = new Date().toISOString().replaceAll(':', '-').replace('.', '-');
const evidence = path.resolve(process.env.PCWORLD_BUILDER_ARENA_EVIDENCE_DIR ?? path.join('docs/evidence/bug-001', stamp + (inject ? '-injected' : '-normal')));
const executable = [process.env.PCWORLD_BROWSER_EXECUTABLE,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].filter(Boolean).find(existsSync);
assert.ok(executable, 'An Edge or Chrome executable is required');
const temp = await mkdtemp(path.join(os.tmpdir(), 'pcw-bug001-'));
const diagnostics = { inject, startedAt: stamp, requests: [], errors: [], checks: [] };
let server, browser, socket, injected = false, nextId = 0;
const pending = new Map();
const requestUrls = new Map();
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function filesBelow(dir, relative = '') {
  const entries = await readdir(path.join(dir, relative), { withFileTypes: true });
  const result = [];
  for (const entry of entries) {
    const name = path.join(relative, entry.name);
    if (entry.isDirectory()) result.push(...await filesBelow(dir, name));
    else result.push(name);
  }
  return result.sort();
}

function command(method, params = {}) {
  const id = ++nextId;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { pending.delete(id); reject(new Error('CDP timeout: ' + method)); }, 60000);
    pending.set(id, { resolve: (value) => { clearTimeout(timer); resolve(value); }, reject: (error) => { clearTimeout(timer); reject(error); } });
    socket.send(JSON.stringify({ id, method, params }));
  });
}
async function evaluate(expression) {
  const result = await command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
  return result.result?.value;
}
async function wait(expression, predicate, label, timeout = 45000) {
  const end = Date.now() + timeout;
  let value;
  while (Date.now() < end) {
    try { value = await evaluate(expression); } catch (error) {
      if (!/context|navigat/i.test(error.message)) throw error;
    }
    if (predicate(value)) return value;
    await delay(100);
  }
  throw new Error(label + ' timed out: ' + JSON.stringify(value));
}
async function click(selector, text = '') {
  const clicked = await evaluate(`(() => {
    const element = [...document.querySelectorAll(${JSON.stringify(selector)})].find(e => !e.disabled &&
      (e.textContent.includes(${JSON.stringify(text)}) || e.getAttribute('aria-label')?.includes(${JSON.stringify(text)})));
    if (!element) return false;
    element.click(); return true;
  })()`);
  assert.equal(clicked, true, 'Missing button: ' + selector + ' ' + text);
}
const nav = (label) => `nav.game-mode-nav button[aria-label="${label}"]`;
const arenaReady = "Boolean(document.querySelector('#arena-title') && document.querySelector('.arena-symptom strong'))";
async function progress() {
  return evaluate(`(async () => {
    const db = await new Promise((resolve, reject) => { const r = indexedDB.open('pc-world'); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
    try { return await new Promise((resolve, reject) => {
      const tx = db.transaction('player-progress', 'readonly'); const r = tx.objectStore('player-progress').get('local-player');
      tx.oncomplete = () => resolve(r.result ?? null); tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error);
    }); } finally { db.close(); }
  })()`);
}
async function saved(predicate, label) {
  const end = Date.now() + 30000;
  let value;
  while (Date.now() < end) { value = await progress(); if (predicate(value)) return value; await delay(150); }
  const state = await evaluate(`JSON.stringify({ locked: document.querySelector('.arena-locked strong')?.textContent.trim() ?? null,
    selected: document.querySelector('.arena-answer-row button[aria-pressed="true"]')?.textContent.trim() ?? null,
    saveStatus: document.querySelector('.arena-save-status')?.textContent.trim() ?? null,
    route: [...document.querySelectorAll('nav.game-mode-nav button[aria-current="page"]')].map((button) => button.textContent.trim()),
    visibility: document.visibilityState })`).catch(() => 'unavailable');
  const checkpoint = value?.precisionArenaCheckpoint;
  throw new Error(`${label} timed out; last saved profile=${JSON.stringify(value ? {
    completedBuilds: value.builderCompletedChallengeIds,
    checkpoint: checkpoint ? { prediction: checkpoint.prediction, predictionLocked: checkpoint.predictionLocked, actions: checkpoint.actions?.length } : null,
    hasSharedComputer: Boolean(value.sharedComputer),
  } : null)}; UI=${state}`);
}
async function passingSelection() {
  const [hardware, rules] = await loadVerifierModules(['/src/content/hardware.ts', '/src/simulation/build-compatibility.ts']);
  const id = 'BUILD-1080P-001';
  const challenge = hardware.buildChallenges.find((item) => item.id === id);
  let selection = { ...hardware.getDefaultBuildSelection(id) };
  const categories = hardware.getBuildCategories(challenge);
  const score = (s) => { const r = rules.evaluateBuild(s, challenge, hardware.CURRENT_HARDWARE_CATALOG_VERSION); return (r.passed ? 1000000 : 0) - r.issues.length * 10000 + r.score; };
  for (let round = 0; round < categories.length + 2; round++) {
    for (const category of categories) for (const part of hardware.getBuildParts(category.id)) {
      const candidate = { ...selection, [category.id]: part.id };
      if (score(candidate) > score(selection)) selection = candidate;
    }
    if (rules.evaluateBuild(selection, challenge, hardware.CURRENT_HARDWARE_CATALOG_VERSION).passed) {
      return Object.fromEntries(categories.map(({ id }) => [id, selection[id]]));
    }
  }
  throw new Error('No passing starter selection found');
}

try {
  await mkdir(evidence, { recursive: true });
  let origin;
  if (candidateOrigin) {
    assert.ok(candidateManifestPath, 'A frozen manifest is required when testing a fixed candidate origin.');
    const manifest = JSON.parse(await readFile(path.resolve(candidateManifestPath), 'utf8'));
    const pageResponse = await fetch(candidateOrigin + '/', { signal: AbortSignal.timeout(10_000), cache: 'no-store' });
    assert.equal(pageResponse.ok, true, 'the fixed candidate preview must respond successfully');
    const html = await pageResponse.text();
    const entryPath = html.match(/<script[^>]+src="([^"]+\.js)"/i)?.[1];
    assert.ok(entryPath, 'the fixed candidate entry bundle must be present in index.html');
    const entryResponse = await fetch(new URL(entryPath, candidateOrigin), { signal: AbortSignal.timeout(30_000), cache: 'no-store' });
    assert.equal(entryResponse.ok, true, 'the fixed candidate entry bundle must load successfully');
    const entryHash = createHash('sha256').update(Buffer.from(await entryResponse.arrayBuffer())).digest('hex');
    assert.equal(entryPath, manifest.entry, 'the candidate entry path must match the frozen manifest');
    assert.equal(entryHash, manifest.entrySha256, 'the candidate entry bytes must match the frozen manifest');
    diagnostics.candidateFingerprint = manifest.sourceFingerprint;
    diagnostics.candidateEntrySha256 = entryHash;
    diagnostics.candidateFileCount = manifest.fileCount;
    origin = new URL(candidateOrigin).origin;
  } else {
    const snapshot = path.join(temp, 'dist');
    await cp(path.resolve('dist'), snapshot, { recursive: true });
    const digest = createHash('sha256');
    const files = await filesBelow(snapshot);
    for (const file of files) { digest.update(file.replaceAll('\\', '/') + '\0'); digest.update(await readFile(path.join(snapshot, file))); }
    diagnostics.buildSha256 = digest.digest('hex');
    diagnostics.fileCount = files.length;
    server = await preview({ configFile: false, build: { outDir: snapshot }, preview: { host: '127.0.0.1', port: 0, strictPort: true } });
    const address = server.httpServer.address();
    assert.ok(address && typeof address !== 'string');
    origin = 'http://127.0.0.1:' + address.port;
  }
  const selection = await passingSelection();
  diagnostics.origin = origin;
  const listener = createServer();
  await new Promise((resolve, reject) => listener.once('error', reject).listen(0, '127.0.0.1', resolve));
  const port = listener.address().port;
  await new Promise((resolve) => listener.close(resolve));
  browser = spawn(executable, ['--headless=new', '--no-first-run', '--disable-extensions', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader',
    '--disable-breakpad', '--remote-debugging-port=' + port, '--user-data-dir=' + path.join(temp, 'profile'), 'about:blank'],
  { windowsHide: true, stdio: 'ignore' });
  let target;
  for (let i = 0; i < 300; i++) {
    if (browser.exitCode !== null) throw new Error('Browser exited during startup');
    try { target = (await (await fetch('http://127.0.0.1:' + port + '/json/list')).json()).find(t => t.type === 'page'); } catch { /* starting */ }
    if (target?.webSocketDebuggerUrl) break;
    await delay(100);
  }
  assert.ok(target?.webSocketDebuggerUrl, 'Browser debugging endpoint unavailable');
  socket = new WebSocket(target.webSocketDebuggerUrl.replace('localhost', '127.0.0.1'));
  await new Promise((resolve, reject) => { socket.once('open', resolve); socket.once('error', reject); });
  socket.on('message', (raw) => {
    const message = JSON.parse(raw.toString());
    if (message.id && pending.has(message.id)) {
      const p = pending.get(message.id); pending.delete(message.id);
      if (message.error) p.reject(new Error(message.error.message)); else p.resolve(message.result);
      return;
    }
    const p = message.params;
    if (message.method === 'Network.requestWillBeSent') requestUrls.set(p.requestId, p.request.url);
    if (message.method === 'Network.responseReceived') diagnostics.requests.push({ url: p.response.url, status: p.response.status });
    if (message.method === 'Network.loadingFailed') diagnostics.errors.push({ kind: 'network', url: requestUrls.get(p.requestId), error: p.errorText, canceled: p.canceled });
    if (message.method === 'Runtime.exceptionThrown') diagnostics.errors.push({ kind: 'exception', detail: p.exceptionDetails.exception?.description ?? p.exceptionDetails.text });
    if (message.method === 'Runtime.consoleAPICalled' && p.type === 'error') diagnostics.errors.push({ kind: 'console', detail: p.args.map(a => a.description ?? a.value ?? '').join(' ') });
    if (message.method === 'Fetch.requestPaused') {
      if (!injected && p.request.url.includes('PrecisionArena-')) {
        injected = true;
        void command('Fetch.failRequest', { requestId: p.requestId, errorReason: 'Failed' }).then(() => command('Fetch.disable')).catch(() => {});
      } else void command('Fetch.continueRequest', { requestId: p.requestId }).catch(() => {});
    }
  });
  for (const domain of ['Runtime', 'Page', 'Network']) await command(domain + '.enable');
  await command('Page.addScriptToEvaluateOnNewDocument', { source: "try { localStorage.setItem('pc-world.render-quality.v1','performance'); } catch {}" });
  await command('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  try {
    await command('Page.navigate', { url: origin + '/' });
  } catch (error) {
    if (!String(error.message).includes('CDP timeout: Page.navigate')) throw error;
    // Navigation can outlive the protocol response on a resource-constrained host.
    // Check the actual document before issuing a second navigation.
    const loaded = await evaluate(`location.origin === ${JSON.stringify(origin)} && document.readyState !== 'loading'`).catch(() => false);
    if (!loaded) {
      await command('Page.stopLoading');
      await command('Page.navigate', { url: origin + '/' });
    }
  }
  await wait(`Boolean(document.querySelector(${JSON.stringify(nav('整机挑战') + ':not(:disabled)')}))`, Boolean, 'game navigation');
  console.log('Game navigation ready');
  await click(nav('整机挑战'));
  await wait("Boolean(document.querySelector('.builder-layout'))", Boolean, 'builder');
  for (const [id, value] of Object.entries(selection)) {
    const changed = await evaluate(`(() => { const s = document.querySelector(${JSON.stringify('#part-' + id)}); if (!s || ![...s.options].some(o => o.value === ${JSON.stringify(value)})) return false; s.value = ${JSON.stringify(value)}; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
    assert.equal(changed, true, 'builder selection ' + id);
  }
  await click('.builder-report-footer button.primary-button', '提交整机方案');
  const before = await saved(p => p?.builderCompletedChallengeIds?.includes('BUILD-1080P-001'), 'builder save');
  console.log('Builder result persisted');
  diagnostics.checks.push('通过真实整机提交并等待本机存档写入');
  if (inject) await command('Fetch.enable', { patterns: [{ urlPattern: '*PrecisionArena-*.js*', requestStage: 'Request' }] });
  await click(nav('性能擂台'));
  if (inject) {
    await wait("Boolean(document.querySelector('.game-mode-recovery'))", Boolean, 'injected boundary');
    assert.equal(injected, true);
    await click('.game-mode-recovery button', '重新载入');
    await wait(arenaReady, Boolean, 'arena restores after reload');
    diagnostics.checks.push('模拟一次动态模块请求失败，重新载入后自动返回擂台');
  } else {
    await wait(arenaReady, Boolean, 'first arena entry');
    assert.equal(await evaluate("Boolean(document.querySelector('.game-mode-recovery'))"), false);
    diagnostics.checks.push('首次从整机结算进入性能擂台成功');
  }
  await click('.arena-answer-row button', '散热');
  await click('.arena-card .secondary-button', '锁定预测');
  await wait(`({ answer: document.querySelector('.arena-answer-row button[aria-pressed="true"]')?.textContent.trim() ?? '',
    locked: document.querySelector('.arena-locked strong')?.textContent.trim() ?? '' })`,
    (value) => value?.answer === '散热' && value.locked === '散热', 'arena prediction is locked in the UI');
  const locked = await saved(p => p?.precisionArenaCheckpoint?.predictionLocked, 'arena checkpoint');
  await click(nav('整机挑战'));
  await wait("Boolean(document.querySelector('.builder-layout'))", Boolean, 'builder return');
  await click(nav('性能擂台'));
  await wait(arenaReady, Boolean, 'arena return');
  const after = await saved(p => p?.precisionArenaCheckpoint?.predictionLocked, 'round-trip save');
  assert.deepEqual(after.sharedComputer, before.sharedComputer);
  assert.deepEqual(after.builderResults, before.builderResults);
  assert.deepEqual(after.builderCompletedChallengeIds, before.builderCompletedChallengeIds);
  assert.deepEqual(after.precisionArenaCheckpoint, locked.precisionArenaCheckpoint);
  diagnostics.checks.push('跨模式往返后整机成绩、共享电脑与擂台断点保持一致');
  await command('Page.reload');
  await wait(`Boolean(document.querySelector(${JSON.stringify(nav('性能擂台') + ':not(:disabled)')}))`, Boolean, 'game navigation after reload');
  await click(nav('性能擂台'));
  await wait(arenaReady, Boolean, 'arena restores after page reload');
  const afterRefresh = await saved(p => p?.precisionArenaCheckpoint?.predictionLocked &&
    p?.builderCompletedChallengeIds?.includes('BUILD-1080P-001'), 'builder and arena save after page reload');
  assert.deepEqual(afterRefresh.sharedComputer, before.sharedComputer);
  assert.deepEqual(afterRefresh.builderResults, before.builderResults);
  assert.deepEqual(afterRefresh.builderCompletedChallengeIds, before.builderCompletedChallengeIds);
  assert.deepEqual(afterRefresh.precisionArenaCheckpoint, locked.precisionArenaCheckpoint);
  diagnostics.checks.push('整页刷新后整机成绩、共享电脑与擂台断点恢复且彼此隔离');
  const expectedModelCancellation = (e) => e.kind === 'network' && e.canceled === true && e.error === 'net::ERR_ABORTED' &&
    e.url?.startsWith(origin + '/models/real-pc-v42-') && /\.glb(?:$|[?#])/.test(e.url);
  const expectedNavigationContentCancellation = (e) => {
    if (e.kind !== 'network' || e.canceled !== true || e.error !== 'net::ERR_ABORTED') return false;
    try {
      const url = new URL(e.url);
      return url.origin === origin && (url.pathname === '/api/content/latest' ||
        /^\/api\/content\/campaign-[^/]+\/worlds\/[a-z0-9-]+$/.test(url.pathname));
    } catch { return false; }
  };
  diagnostics.expectedModelLifecycleCancellations = diagnostics.errors.filter(expectedModelCancellation).length;
  const unexpected = diagnostics.errors.filter(e => !expectedModelCancellation(e) && !expectedNavigationContentCancellation(e) &&
    (!inject || !(/PrecisionArena-|interface failed to render|Failed to fetch dynamically imported module|Importing a module script failed|net::ERR_FAILED/i.test(JSON.stringify(e)))));
  assert.deepEqual(unexpected, [], 'unexpected browser diagnostics');
  diagnostics.status = 'passed';
} catch (error) {
  diagnostics.status = 'failed'; diagnostics.failure = error.stack; process.exitCode = 1;
} finally {
  await mkdir(evidence, { recursive: true });
  await writeFile(path.join(evidence, 'report.json'), JSON.stringify(diagnostics, null, 2) + '\n');
  console.log(JSON.stringify({ status: diagnostics.status, evidence, buildSha256: diagnostics.buildSha256, checks: diagnostics.checks, failure: diagnostics.failure }, null, 2));
  if (socket?.readyState === WebSocket.OPEN) {
    await Promise.race([command('Browser.close').catch(() => {}), delay(1000)]); socket.close();
  }
  if (browser && browser.exitCode === null) { browser.kill(); await delay(500); }
  if (server) await new Promise(resolve => server.httpServer.close(resolve));
  if (path.dirname(temp) === path.resolve(os.tmpdir()) && path.basename(temp).startsWith('pcw-bug001-')) {
    await rm(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }).catch(() => {});
  }
}
