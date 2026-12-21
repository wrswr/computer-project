import assert from 'node:assert/strict';
import { createServer as createHttpServer } from 'node:http';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer as createTcpServer } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tempRoot = path.resolve('E:/computerstudy/tmp');
const viteCli = path.join(projectRoot, 'node_modules', 'vite', 'bin', 'vite.js');
const sourceCatalog = JSON.parse(await readFile(new URL('../src/content/cases-data.json', import.meta.url), 'utf8'));
const gameCase = sourceCatalog.cases.find((candidate) => candidate.id === 'PC-132');
const gameCases = [gameCase];
assert.ok(gameCase, 'PC-132 must exist in the checked-in source catalog');
assert.equal(gameCase.deviceFormFactor ?? 'desktop', 'desktop', 'PC-132 uses the desktop scene by default');
assert.equal(gameCase.rootCause, 'gpuPcieSlot', 'PC-132 must identify the GPU PCIe slot as its root cause');
assert.equal(gameCase.componentConditions.gpuPowerCable, 'normal', 'PC-132 must preserve the healthy GPU auxiliary power cable');
assert.equal(gameCase.componentConditions.driver, 'normal', 'PC-132 must preserve the healthy GPU driver');
assert.equal(gameCase.componentConditions.motherboard, 'normal', 'PC-132 must preserve the healthy motherboard');
assert.equal(gameCase.repair.workflow, 'hardware-bench', 'PC-132 must use the physical repair bench');
assert.equal(gameCase.replacementPlan, undefined, 'PC-132 reseats the existing GPU without replacing a catalog part');
assert.deepEqual(gameCase.repair.preRepairChecks?.map(({ id }) => id), ['gpu-power-isolation', 'gpu-esd-and-latch']);
assert.ok(gameCase.description.includes('游戏教学模型'), 'PC-132 must identify its simulated teaching data');

const browserPath = [
  process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Google', 'Chrome', 'Application', 'chrome.exe'),
  process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'Google', 'Chrome', 'Application', 'chrome.exe'),
  process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
  process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
].filter(Boolean).find(existsSync);
assert.ok(browserPath, 'Chrome or Microsoft Edge is required for the isolated GPU PCIe repair walkthrough.');
assert.ok(existsSync(viteCli), 'Vite is required to serve the current local source.');

let profile;
let webProcess;
let webClose;
let edge;
let edgeClose;
let edgeStderr = '';
let devtools;
let browserDevtools;
let apiServer;
let apiClose;
let webOrigin;
let edgeDebugPort;
let phase = 'setup';
let cleanupError;
const browserErrors = [];
const apiRequests = [];
const expectedOfflineResponses = [];
const successfulContentResponses = [];
const viewports = [];
const caseChecks = [];
const childRunning = (child) => child && child.exitCode === null && child.signalCode === null;

async function reservePort() {
  const server = createTcpServer();
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not reserve a loopback port.');
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  return address.port;
}

function connectDevTools(endpoint, collectErrors = false) {
  const socket = new WebSocket(endpoint);
  let nextId = 0;
  const pending = new Map();
  const requestUrls = new Map();
  const ready = new Promise((resolve, reject) => { socket.once('open', resolve); socket.once('error', reject); });
  socket.on('message', (raw) => {
    const message = JSON.parse(raw.toString());
    if (collectErrors && message.method === 'Network.requestWillBeSent') requestUrls.set(message.params.requestId, message.params.request.url);
    if (collectErrors && message.method === 'Network.responseReceived' && message.params.response.status >= 400) {
      const url = message.params.response.url;
      const pathName = new URL(url).pathname;
      const status = message.params.response.status;
      if ((pathName === '/favicon.ico' && status === 404) || (pathName.startsWith('/api/') && status === 503)) {
        expectedOfflineResponses.push({ status, path: pathName });
      } else browserErrors.push(`HTTP ${status} ${pathName}`);
    }
    if (collectErrors && message.method === 'Network.responseReceived' && message.params.response.status < 400 && new URL(message.params.response.url).pathname.startsWith('/api/content/')) {
      successfulContentResponses.push(new URL(message.params.response.url).pathname);
    }
    if (collectErrors && message.method === 'Network.loadingFailed') {
      const url = requestUrls.get(message.params.requestId);
      requestUrls.delete(message.params.requestId);
      const pathName = url ? new URL(url).pathname : '';
      const expectedOffline = pathName.startsWith('/api/') && /ERR_CONNECTION_REFUSED|ERR_FAILED|ERR_NAME_NOT_RESOLVED/.test(message.params.errorText);
      if (message.params.errorText !== 'net::ERR_ABORTED' && !expectedOffline && pathName !== '/favicon.ico') {
        browserErrors.push(`${message.params.errorText} ${url ?? ''}`);
      } else if (expectedOffline) expectedOfflineResponses.push({ error: message.params.errorText, path: pathName });
    }
    if (collectErrors && message.method === 'Runtime.exceptionThrown') {
      browserErrors.push(message.params.exceptionDetails?.exception?.description ?? message.params.exceptionDetails?.text ?? 'uncaught browser exception');
    }
    if (!pending.has(message.id)) return;
    const item = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) item.reject(new Error(message.error.message));
    else item.resolve(message.result);
  });
  function command(method, params = {}) {
    const id = ++nextId;
    return new Promise((resolve, reject) => { pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params })); });
  }
  return { socket, ready, command };
}

async function evaluate(expression) {
  const result = await devtools.command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
  return result.result?.value;
}

async function waitFor(expression, predicate, label, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  let value;
  while (Date.now() < deadline) {
    value = await evaluate(expression);
    if (predicate(value)) return value;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  const tail = await evaluate("document.body?.innerText.slice(-1200) ?? ''").catch(() => '');
  throw new Error(`${label} timed out; last value: ${JSON.stringify(value)}; page tail: ${JSON.stringify(tail)}; browser errors: ${JSON.stringify(browserErrors.slice(-8))}`);
}

async function waitCollection(predicate, label, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`${label} timed out; requests: ${JSON.stringify(apiRequests.slice(-8))}`);
}

async function reloadAndWaitForShell(label) {
  const previousTimeOrigin = await evaluate('performance.timeOrigin');
  let reloadError;
  try { await devtools.command('Page.reload', { ignoreCache: true }); }
  catch (error) { reloadError = error; }
  const reconnectDeadline = Date.now() + 15_000;
  while (Date.now() < reconnectDeadline) {
    try {
      const targets = await fetch('http://127.0.0.1:' + edgeDebugPort + '/json/list').then((response) => response.json());
      const target = targets.find((item) => item.type === 'page' && item.url.startsWith(webOrigin) && item.webSocketDebuggerUrl);
      if (target) {
        const previous = devtools;
        const next = connectDevTools(target.webSocketDebuggerUrl.replace('localhost', '127.0.0.1'), true);
        await next.ready;
        await next.command('Runtime.enable');
        await next.command('Network.enable');
        await next.command('Page.enable');
        devtools = next;
        if (previous?.socket.readyState === WebSocket.OPEN) previous.socket.close();
        break;
      }
    } catch { /* Edge recreates its inspected target during page reload. */ }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  if (!devtools || devtools.socket.readyState !== WebSocket.OPEN) throw new Error('Could not reattach to the isolated Edge page after reload.');
  if (reloadError && !(reloadError instanceof Error && reloadError.message.includes('Inspected target navigated or closed'))) throw reloadError;
  await waitFor(
    "({ timeOrigin: performance.timeOrigin, ready: document.readyState, shell: Boolean(document.querySelector('.brand-name') && document.querySelector('nav.game-mode-nav')), navEnabled: (() => { const button = document.querySelector('nav.game-mode-nav button[aria-controls=\"game-mode-overflow\"]'); return Boolean(button && !button.disabled); })() })",
    (state) => state?.timeOrigin !== previousTimeOrigin && state.ready === 'complete' && state.shell && state.navEnabled,
    label,
    60_000,
  );
}

async function click(selector, label, text = '') {
  const result = await evaluate(`(() => {
    const items = [...document.querySelectorAll(${JSON.stringify(selector)})];
    const target = items.find((item) => !item.disabled && item.textContent.includes(${JSON.stringify(text)}));
    if (!target) return {
      clicked: false,
      candidates: items.map((item) => ({ text: item.textContent.trim(), disabled: item.disabled })),
      location: location.href,
      readyState: document.readyState,
      activeMode: document.querySelector('.topbar-center')?.innerText.trim() ?? '',
      nav: document.querySelector('nav.game-mode-nav')?.innerText.trim() ?? '',
      page: document.body?.innerText.slice(0, 700) ?? '',
    };
    target.click();
    return { clicked: true };
  })()`);
  assert.equal(result?.clicked, true, `${label}: ${JSON.stringify(result)}`);
}

async function selectValue(selector, value) {
  return evaluate(`(() => {
    const element = document.querySelector(${JSON.stringify(selector)});
    if (!(element instanceof HTMLSelectElement)) return false;
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(element, ${JSON.stringify(value)});
    element.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`);
}

async function startOfflineApiStub() {
  apiServer = createHttpServer((request, response) => {
    apiRequests.push(request.url ?? '/');
    response.writeHead(503, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    response.end(JSON.stringify({ error: 'isolated E2E deliberately disables release API; test must use checked-in source cases' }));
  });
  await new Promise((resolve, reject) => { apiServer.once('error', reject); apiServer.listen(0, '127.0.0.1', resolve); });
  apiClose = new Promise((resolve) => apiServer.once('close', resolve));
  const address = apiServer.address();
  if (!address || typeof address === 'string') throw new Error('The isolated release API stub failed to bind.');
  return `http://127.0.0.1:${address.port}`;
}

async function startLocalVite(apiProxyTarget) {
  const port = await reservePort();
  webOrigin = `http://127.0.0.1:${port}`;
  webProcess = spawn(process.execPath, [viteCli, '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
    cwd: projectRoot,
    env: { ...process.env, TEMP: profile, TMP: profile, TMPDIR: profile, API_PROXY_TARGET: apiProxyTarget },
    windowsHide: true,
    stdio: 'ignore',
  });
  webClose = new Promise((resolve) => webProcess.once('close', resolve));
  for (let attempt = 0; attempt < 300; attempt += 1) {
    if (!childRunning(webProcess)) throw new Error(`Vite exited before becoming ready (${webProcess.exitCode ?? webProcess.signalCode}).`);
    try {
      const response = await fetch(webOrigin, { signal: AbortSignal.timeout(1000) });
      if (response.ok) return;
    } catch { /* Local Vite is still starting. */ }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('The local Vite source server did not start within 30 seconds.');
}

async function startEdge() {
  const port = await reservePort();
  edgeDebugPort = port;
  edge = spawn(browserPath, [
    '--headless=new', '--no-first-run', '--disable-extensions', '--disable-background-mode',
    '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader',
    '--disable-breakpad', '--disable-crash-reporter', '--disable-features=Crashpad',
    `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, 'about:blank',
  ], { env: { ...process.env, TEMP: profile, TMP: profile, TMPDIR: profile }, windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
  edge.stderr?.on('data', (chunk) => { edgeStderr = (edgeStderr + chunk.toString()).slice(-4000); });
  edgeClose = new Promise((resolve) => edge.once('close', resolve));
  let target;
  for (let attempt = 0; attempt < 600; attempt += 1) {
    if (!childRunning(edge)) throw new Error(`Isolated browser exited before DevTools was ready (${edge.exitCode ?? edge.signalCode}): ${edgeStderr}`);
    try {
      const tabs = await fetch(`http://127.0.0.1:${port}/json/list`).then((response) => response.json());
      target = tabs.find((tab) => tab.type === 'page' && tab.webSocketDebuggerUrl);
      if (target) break;
    } catch { /* Edge is still starting. */ }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert.ok(target?.webSocketDebuggerUrl, 'Isolated browser DevTools endpoint did not become ready.');
  devtools = connectDevTools(target.webSocketDebuggerUrl.replace('localhost', '127.0.0.1'), true);
  await devtools.ready;
  await devtools.command('Runtime.enable');
  await devtools.command('Network.enable');
  await devtools.command('Page.enable');
  const version = await fetch(`http://127.0.0.1:${port}/json/version`).then((response) => response.json());
  browserDevtools = connectDevTools(version.webSocketDebuggerUrl.replace('localhost', '127.0.0.1'));
  await browserDevtools.ready;
  await devtools.command('Page.navigate', { url: `${webOrigin}/` });
  await waitFor('Boolean(document.querySelector("nav.game-mode-nav button[aria-controls=\\"game-mode-overflow\\"]:not(:disabled)"))', Boolean, 'the game shell loads', 60_000);
}

async function initializeProfile() {
  await click('nav.game-mode-nav button[aria-controls="game-mode-overflow"]', 'open additional modes', '更多');
  await click('#game-mode-overflow button', 'initialize local progress using the hardware lesson UI', '硬件图鉴');
  await waitFor('document.querySelectorAll(".lesson-answer:not(:disabled)").length', (count) => count > 0, 'the hardware lesson is interactive');
  const count = await evaluate('document.querySelectorAll(".lesson-answer:not(:disabled)").length');
  let correct = false;
  for (let index = 0; index < count && !correct; index += 1) {
    await evaluate(`document.querySelectorAll('.lesson-answer:not(:disabled)')[${index}]?.click(); true`);
    correct = await waitFor('Boolean(document.querySelector(".lesson-answer.answer-correct"))', Boolean, 'a correct lesson answer creates the isolated profile', 2500).catch(() => false);
  }
  assert.equal(correct, true, 'profile initialization must happen through the local game UI');
}

async function seedPrecedingCases() {
  const index = sourceCatalog.cases.findIndex(({ id }) => id === 'PC-132');
  const priorIds = sourceCatalog.cases.slice(0, index).map(({ id }) => id);
  const seeded = await evaluate(`(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('pc-world');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const tx = db.transaction('player-progress', 'readwrite');
    const store = tx.objectStore('player-progress');
    const request = store.get('local-player');
    request.onsuccess = () => {
      const progress = request.result;
      if (!progress) throw new Error('Lesson UI did not initialize local progress.');
      progress.completedCaseIds = [...new Set([...(progress.completedCaseIds ?? []), ...${JSON.stringify(priorIds)}])];
      progress.lastCaseId = 'PC-132';
      progress.clinicCheckpoint = null;
      store.put(progress, 'local-player');
    };
    await new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error); });
    db.close();
    return ${priorIds.length};
  })()`);
  assert.ok(seeded > 0, 'only prerequisite campaign IDs should be seeded into the private test profile');
  await reloadAndWaitForShell('the isolated profile reloads with prerequisite progress');
}

async function enterClinic() {
  if (await evaluate('Boolean(document.querySelector(".workspace .case-id"))')) return;
  await click('nav.game-mode-nav button[aria-controls="game-mode-overflow"]', 'open additional modes', '更多');
  await click('#game-mode-overflow button', 'open the computer clinic', '电脑门诊');
  await waitFor('Boolean(document.querySelector(".workspace .case-id"))', Boolean, 'clinic workspace loads', 60_000);
}

async function selectCase(gameCase) {
  const optionState = await waitFor(
    "[...document.querySelector('#case-picker')?.options ?? []].map((option) => ({ id: option.value, disabled: option.disabled }))",
    (options) => options?.some(({ id, disabled }) => id === gameCase.id && !disabled),
    `${gameCase.id} is available in the source campaign case picker`,
  );
  assert.ok(optionState.some(({ id, disabled }) => id === gameCase.id && !disabled));
  const current = await evaluate("document.querySelector('.case-id')?.textContent.trim() ?? ''");
  if (!current.includes(gameCase.id)) assert.equal(await selectValue('#case-picker', gameCase.id), true, `${gameCase.id} can be selected from UI`);
  await waitFor(
    "({ id: document.querySelector('.case-id')?.textContent.trim() ?? '', phase: document.querySelector('.phase-tag')?.textContent.trim() ?? '' })",
    (state) => state?.id.includes(gameCase.id) && state.phase.includes('扫描设备'),
    `${gameCase.id} opens at the evidence scan stage`,
  );
}

async function tapButton(selector, text, label) {
  const rect = await evaluate(`(() => {
    const button = [...document.querySelectorAll(${JSON.stringify(selector)})].find((item) => !item.disabled && item.textContent.includes(${JSON.stringify(text)}));
    if (!button) return null;
    button.scrollIntoView({ block: 'center' });
    const bounds = button.getBoundingClientRect();
    return { x: (bounds.left + bounds.right) / 2, y: (bounds.top + bounds.bottom) / 2, left: bounds.left, right: bounds.right, height: bounds.height };
  })()`);
  assert.ok(rect && rect.height >= 44, `${label} must be a 44px touch target: ${JSON.stringify(rect)}`);
  const width = await evaluate('window.innerWidth');
  assert.ok(rect.left >= -1 && rect.right <= width + 1, `${label} must fit the viewport: ${JSON.stringify(rect)}`);
  await devtools.command('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: rect.x, y: rect.y, radiusX: 2, radiusY: 2, force: 1, id: 1 }] });
  await devtools.command('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

async function setViewport(width, height = 844) {
  await devtools.command('Page.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 700 });
  if (width < 700) await devtools.command('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
  else await devtools.command('Emulation.setTouchEmulationEnabled', { enabled: false });
  await new Promise((resolve) => setTimeout(resolve, 200));
}

async function inspectViewport(gameCase, width, primaryLabel = '完成扫描') {
  await setViewport(width);
  const layout = await evaluate(`(() => {
    const root = document.documentElement;
    const submit = [...document.querySelectorAll('.action-card button.primary-button')].find((button) => button.textContent.includes(${JSON.stringify(primaryLabel)}));
    return {
      width: window.innerWidth,
      documentWidth: root.scrollWidth,
      clientWidth: root.clientWidth,
      canvas: Boolean(document.querySelector('.scene-stage canvas')),
      sceneType: document.querySelector('.scene-caption-top strong')?.textContent.trim() ?? '',
      hotspotNames: [...document.querySelectorAll('.scene-hotspot')].map((item) => item.textContent.trim()),
      submit: submit ? { text: submit.textContent.trim(), disabled: submit.disabled, height: submit.getBoundingClientRect().height } : null,
    };
  })()`);
  assert.equal(layout.documentWidth <= layout.clientWidth + 1, true, `${gameCase.id} ${width}px layout must not scroll horizontally: ${JSON.stringify(layout)}`);
  assert.equal(layout.canvas, true, `${gameCase.id} must render its desktop 3D model at ${width}px`);
  assert.match(layout.sceneType, /DESKTOP \/ INTERIOR/);
  assert.ok(layout.hotspotNames.some((name) => name.includes('PCIe 插槽')));
  assert.ok(layout.hotspotNames.some((name) => name.includes('显卡 PCIe 供电线束')));
  assert.ok(layout.submit && !layout.submit.disabled, `${gameCase.id} scan button remains available at ${width}px: ${JSON.stringify(layout)}`);
  if (width < 700) {
    const phaseText = await evaluate("document.querySelector('.phase-tag')?.textContent.trim() ?? ''");
    if (!phaseText.includes('扫描设备')) {
      await click('button[aria-label="重新开始当前病例"]', `${gameCase.id} reset before the next viewport scan`);
      await waitFor("document.querySelector('.phase-tag')?.textContent.trim() ?? ''", (text) => text.includes('扫描设备'), `${gameCase.id} returns to scan before touch testing`);
    }
    await tapButton('.action-card button.primary-button', primaryLabel, `${gameCase.id} ${width}px scan button`);
    await waitFor("document.querySelector('.phase-tag')?.textContent.trim() ?? ''", (phaseText) => phaseText.includes('定位病根'), `${gameCase.id} touch submits scan at ${width}px`);
    await click('button[aria-label="重新开始当前病例"]', `${gameCase.id} reset after viewport touch scan`);
    await waitFor("document.querySelector('.phase-tag')?.textContent.trim() ?? ''", (text) => text.includes('扫描设备'), `${gameCase.id} is ready for the next gameplay step`);
  }
  viewports.push({ caseId: gameCase.id, width, horizontalOverflow: false, desktop3d: layout.canvas, touchScan: width < 700 });
}

async function readCaseRecord(caseId) {
  return evaluate(`(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('pc-world');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const progress = await new Promise((resolve, reject) => {
      const request = db.transaction('player-progress', 'readonly').objectStore('player-progress').get('local-player');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    db.close();
    return progress?.clinicCaseRecords?.filter((record) => record.caseId === ${JSON.stringify(caseId)}).sort((a, b) => b.completedAt - a.completedAt)[0] ?? null;
  })()`);
}

async function openSavedReport(gameCase, expectedRecord) {
  await reloadAndWaitForShell('refresh restores the isolated profile');
  const saved = await readCaseRecord(gameCase.id);
  assert.deepEqual(saved, expectedRecord, `${gameCase.id} report must deep-equal after refresh`);
  await enterClinic();
  const current = await evaluate("({ id: document.querySelector('.case-id')?.textContent.trim() ?? '', phase: document.querySelector('.phase-tag')?.textContent.trim() ?? '' })");
  if (!current.id.includes(gameCase.id)) await selectCase(gameCase);
  const recordView = await waitFor(
    "({ report: document.querySelector('.clinic-case-record')?.innerText ?? '', historyAvailable: Boolean(document.querySelector('.clinic-record-history summary')) })",
    (view) => view?.report.includes(gameCase.id) || view?.historyAvailable,
    'saved report becomes available in the clinic UI after refresh',
    30_000,
  );
  let visible = recordView.report;
  if (!visible.includes(gameCase.id)) {
    const hasHistory = await evaluate('Boolean(document.querySelector(".clinic-record-history summary"))');
    assert.equal(hasHistory, true, `${gameCase.id} history must be available after refresh`);
    await evaluate("document.querySelector('.clinic-record-history summary')?.click(); true");
    visible = await waitFor("document.querySelector('.clinic-record-history')?.innerText ?? ''", (text) => text.includes(gameCase.id), `${gameCase.id} saved report opens in clinic history after refresh`);
  }
  assert.ok(visible.includes(gameCase.repair.title));
  if (expectedRecord.repair.installedPart) assert.ok(visible.includes(expectedRecord.repair.installedPart.name));
  else assert.ok(visible.includes(gameCase.completionMessage));
}

async function verifyViewportNoOverflow(gameCase, widths = [1440, 390, 320]) {
  const measurements = [];
  for (const width of widths) {
    await setViewport(width, width < 700 ? 844 : 960);
    const result = await evaluate(`(() => {
      const root = document.documentElement;
      const button = [...document.querySelectorAll('.repair-card button.primary-button')].find((item) => item.textContent.includes('完成维护并装回'));
      return {
        width: window.innerWidth,
        documentWidth: root.scrollWidth,
        clientWidth: root.clientWidth,
        button: button ? { left: button.getBoundingClientRect().left, right: button.getBoundingClientRect().right, height: button.getBoundingClientRect().height, disabled: button.disabled } : null,
      };
    })()`);
    assert.ok(result.documentWidth <= result.clientWidth + 1, `${gameCase.id} repair layout must not overflow at ${width}px: ${JSON.stringify(result)}`);
    assert.ok(result.button, `${gameCase.id} GPU reseat control must remain rendered at ${width}px`);
    if (width < 700) {
      assert.ok(result.button.left >= -1 && result.button.right <= width + 1 && result.button.height >= 44,
        `${gameCase.id} GPU reseat button must fit and be at least 44px high at ${width}px: ${JSON.stringify(result.button)}`);
    }
    measurements.push({ width, horizontalOverflow: false, install: result.button });
  }
  await setViewport(1440, 960);
  return measurements;
}

async function runCase(gameCase) {
  phase = 'PC-132: scan GPU, PCIe, power-lead, and driver evidence';
  await selectCase(gameCase);
  await waitFor('Boolean(document.querySelector(".scene-stage canvas"))', Boolean, 'PC-132 desktop 3D scene loads', 45_000);

  const safetyIds = ['gpu-power-isolation', 'gpu-esd-and-latch'];
  assert.deepEqual(gameCase.repair.preRepairChecks.map(({ id }) => id), safetyIds);
  const rows = await evaluate("[...document.querySelectorAll('.part-row')].map((item) => item.textContent.trim())");
  for (const label of ['显卡 PCIe 插槽', 'GPU 显卡', '显卡 PCIe 供电线束', '驱动与平台软件', '主板']) {
    assert.ok(rows.some((text) => text.includes(label)), 'PC-132 scan exposes ' + label);
  }

  const evidence = {};
  for (const [id, label] of [
    ['gpuPcieSlot', '显卡 PCIe 插槽'],
    ['gpu', 'GPU 显卡'],
    ['gpuPowerCable', '显卡 PCIe 供电线束'],
    ['driver', '驱动与平台软件'],
    ['motherboard', '主板'],
  ]) {
    await click('.part-row', 'inspect ' + label + ' telemetry', label);
    evidence[id] = await waitFor("document.querySelector('.part-dossier')?.innerText ?? ''", (text) => text.length > 30, label + ' dossier appears');
  }
  assert.match(evidence.gpuPcieSlot, /GPU PCIe Gen 3 ×4/);
  assert.match(evidence.gpuPcieSlot, /4 GB\/s/);
  assert.match(evidence.gpuPcieSlot, /12 GB\/s/);
  assert.match(evidence.gpu, /GPU 100%/);
  assert.match(gameCase.partReadings.gpu.initial, /核心健康 100%/);
  assert.match(gameCase.partReadings.gpu.currentConfiguration, /核心与显存自检正常/);
  assert.match(evidence.gpuPowerCable, /接触完整度 100%/);
  assert.equal(gameCase.initialMetrics.gpuPowerLimit, 0);
  assert.match(evidence.driver, /显卡驱动健康度 100%/);
  assert.match(evidence.motherboard, /虚拟启动自检：就绪/);

  await inspectViewport(gameCase, 1440);
  await inspectViewport(gameCase, 390);
  await inspectViewport(gameCase, 320);
  await click('.action-card button.primary-button', 'scan GPU core, PCIe training, power cable, driver, and motherboard evidence', '完成扫描');
  await waitFor("document.querySelector('.phase-tag')?.textContent.trim() ?? ''", (text) => text.includes('定位病根'), 'PC-132 enters diagnosis');

  phase = 'PC-132: reject GPU core, power, driver, and motherboard misdiagnoses';
  const wrongDiagnosisIds = ['gpu', 'gpuPowerCable', 'driver', 'motherboard'];
  for (const id of wrongDiagnosisIds) {
    const choice = gameCase.choices.find(({ id: choiceId }) => choiceId === id);
    assert.ok(choice && gameCase.wrongFeedback[id]);
    await click('.choice-block .choice-button', 'reject ' + id + ' misdiagnosis', choice.label);
    const notice = await waitFor("document.querySelector('.notice-box')?.textContent.trim() ?? ''", (text) => text.includes(gameCase.wrongFeedback[id]), 'PC-132 gives evidence against ' + id);
    assert.ok(notice.length > 20);
    assert.match(await evaluate("document.querySelector('.phase-tag')?.textContent.trim() ?? ''"), /定位病根/);
  }
  const cause = gameCase.choices.find(({ id }) => id === gameCase.rootCause);
  assert.ok(cause);
  await click('.choice-block .choice-button', 'diagnose the PCIe slot link-training fault', cause.label);
  await waitFor("document.querySelector('.phase-tag')?.textContent.trim() ?? ''", (text) => text.includes('执行修复'), 'PC-132 opens the PCIe slot repair');

  phase = 'PC-132: remove and reseat the GPU under both safety gates';
  await click('.repair-card button.primary-button', 'remove the GPU and inspect its PCIe slot', '拆下并检查病因部件');
  const missing = await waitFor("document.querySelector('.missing-part-notice')?.innerText ?? ''", (text) => text.includes('PCIe'), 'the 3D scene shows the removed GPU slot state');
  assert.ok(missing.includes('缺件占位'));

  const repairLayout = await verifyViewportNoOverflow(gameCase, [390, 320]);
  assert.equal(await evaluate("document.querySelectorAll('.pre-repair-checks input[type=checkbox]').length"), 2);
  const installLabel = '完成维护并装回';
  await click('.repair-card button.primary-button', 'verify GPU reinstall is blocked until AC power is disconnected', installLabel);
  const powerNotice = await waitFor("document.querySelector('.notice-box')?.textContent.trim() ?? ''", (text) => text.includes(gameCase.repair.preRepairChecks[0].label), 'the GPU power-isolation gate blocks repair');
  assert.ok(powerNotice.includes('安全步骤'));

  await evaluate("document.querySelector('.pre-repair-checks input[type=checkbox]')?.click(); true");
  await click('.repair-card button.primary-button', 'verify ESD and latch handling are a separate required gate', installLabel);
  const handlingNotice = await waitFor("document.querySelector('.notice-box')?.textContent.trim() ?? ''", (text) => text.includes(gameCase.repair.preRepairChecks[1].label), 'the GPU ESD and latch gate independently blocks repair');
  assert.ok(handlingNotice.includes('安全步骤'));
  await evaluate("document.querySelectorAll('.pre-repair-checks input[type=checkbox]').forEach((input) => { if (!input.checked) input.click(); }); true");

  await setViewport(320);
  await tapButton('.repair-card button.primary-button', installLabel, 'reseat the GPU at 320px');
  await waitFor("document.querySelector('.phase-tag')?.textContent.trim() ?? ''", (text) => text.includes('运行复测'), 'PC-132 enters same-load retest');
  await waitFor("document.querySelector('.missing-part-notice')", (value) => value === null, 'GPU is reinstalled and no missing-part placeholder remains');
  const baselineHotspot = await waitFor("document.querySelector('.hotspot-gpuPcieSlot')?.innerText ?? ''", (text) => text.includes('PCIe 3 ×4') && text.includes('68.1 FPS'), 'the same-load baseline remains visible until retest');
  assert.match(baselineHotspot, /4 GB\/s/);
  await setViewport(1440, 960);

  phase = 'PC-132: same-load retest and report';
  assert.match(await evaluate("document.querySelector('.scene-caption-top small')?.innerText ?? ''"), /游戏内模拟/);
  await click('.result-preview .primary-button', 'retest the same high-detail 1080p game scene', '开始复测');
  const reportView = await waitFor("({ phase: document.querySelector('.phase-tag')?.textContent.trim() ?? '', text: document.querySelector('.clinic-case-record')?.innerText ?? '' })", (value) => value.phase.includes('诊断完成') && value.text.includes(gameCase.id), 'PC-132 repair report appears');
  assert.ok(reportView.text.includes(gameCase.repair.title));
  const repairedHotspot = await waitFor("document.querySelector('.hotspot-gpuPcieSlot')?.innerText ?? ''", (text) => text.includes('PCIe 4 ×16') && text.includes('120.8 FPS'), 'the desktop scene reflects the repaired link after same-load retest');
  assert.match(repairedHotspot, /32 GB\/s/);

  const record = await waitFor("(async () => { const db = await new Promise((resolve, reject) => { const req = indexedDB.open('pc-world'); req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); }); const progress = await new Promise((resolve, reject) => { const req = db.transaction('player-progress', 'readonly').objectStore('player-progress').get('local-player'); req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); }); db.close(); return progress?.clinicCaseRecords?.filter((item) => item.caseId === 'PC-132').sort((a,b) => b.completedAt-a.completedAt)[0] ?? null; })()", Boolean, 'PC-132 report persists in isolated IndexedDB');
  assert.equal(record.seed, gameCase.seed);
  assert.equal(record.repair.installedPart, undefined, 'PC-132 reseats the original GPU without replacing it');
  assert.ok(record.wrongGuesses >= wrongDiagnosisIds.length);
  assert.equal(record.completionMessage, gameCase.completionMessage);

  assert.equal(record.metrics.before.fps, 68.1);
  assert.equal(record.metrics.after.fps, 120.8);
  assert.ok(record.metrics.before.fps < gameCase.targetFps && record.metrics.after.fps >= gameCase.targetFps);
  assert.equal(record.metrics.before.gpuPcieGeneration, 3);
  assert.equal(record.metrics.after.gpuPcieGeneration, 4);
  assert.equal(record.metrics.before.gpuPcieLaneCount, 4);
  assert.equal(record.metrics.after.gpuPcieLaneCount, 16);
  assert.equal(record.metrics.before.gpuPcieLinkCapacityGbps, 4);
  assert.equal(record.metrics.after.gpuPcieLinkCapacityGbps, 32);
  assert.equal(record.metrics.before.gpuPcieLinkUtilizationPercent, 300);
  assert.equal(record.metrics.after.gpuPcieLinkUtilizationPercent, 37.5);
  assert.equal(record.metrics.before.gpuPcieTransferDemandGbps, 12);
  assert.equal(record.metrics.after.gpuPcieTransferDemandGbps, 12);
  assert.equal(record.metrics.before.gpuPowerLimit, 0);
  assert.equal(record.metrics.after.gpuPowerLimit, 0);

  const slot = record.parts.find((part) => part.id === 'gpuPcieSlot');
  const gpu = record.parts.find((part) => part.id === 'gpu');
  const powerCable = record.parts.find((part) => part.id === 'gpuPowerCable');
  const driver = record.parts.find((part) => part.id === 'driver');
  const motherboard = record.parts.find((part) => part.id === 'motherboard');
  assert.equal(slot?.condition, 'root');
  assert.equal(gpu?.condition, 'complication');
  assert.equal(powerCable?.condition, 'normal');
  assert.equal(driver?.condition, 'normal');
  assert.equal(motherboard?.condition, 'normal');
  assert.match(slot.beforeReading, /Gen 3 ×4.*4 GB\/s/);
  assert.match(slot.afterReading, /Gen 4 ×16.*32 GB\/s/);
  assert.match(gpu.beforeReading, /GPU 100%/);
  assert.match(gpu.afterReading, /GPU 59\.1%/);
  assert.match(gameCase.partReadings.gpu.initial, /核心健康 100%/);
  assert.match(gameCase.partReadings.gpu.repaired, /核心健康保持 100%/);
  assert.match(powerCable.beforeReading, /接触完整度 100%/);
  assert.match(powerCable.afterReading, /接触完整度 100%/);
  assert.match(driver.beforeReading, /显卡驱动健康度 100%/);
  assert.match(driver.afterReading, /显卡驱动健康度 100%/);

  caseChecks.push({
    caseId: 'PC-132',
    source: 'checked-in cases-data.json; isolated release API returns 503',
    reseatedGpu: true,
    rejectedDiagnoses: wrongDiagnosisIds,
    blockedSafetyGates: safetyIds,
    before: record.metrics.before,
    after: record.metrics.after,
    preservedNormalParts: ['gpuPowerCable', 'driver', 'motherboard'],
    gpuRemainsHealthyComplication: gpu.condition === 'complication',
    repairLayout,
  });

  phase = 'PC-132: refresh persistence';
  await openSavedReport(gameCase, record);
  return record;
}

async function cleanup() {
  if (devtools?.socket.readyState === WebSocket.OPEN) devtools.socket.close();
  if (browserDevtools?.socket.readyState === WebSocket.OPEN) {
    try { await Promise.race([browserDevtools.command('Browser.close'), new Promise((resolve) => setTimeout(resolve, 1500))]); }
    catch { /* Edge may close its control socket before returning a response. */ }
    browserDevtools.socket.close();
  }
  if (childRunning(edge)) {
    await Promise.race([edgeClose, new Promise((resolve) => setTimeout(resolve, 6000))]);
    if (childRunning(edge) && edge.pid) {
      const killer = spawn('taskkill.exe', ['/PID', String(edge.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
      await new Promise((resolve) => {
        const timeout = setTimeout(resolve, 5000);
        killer.once('close', () => { clearTimeout(timeout); resolve(); });
        killer.once('error', () => { clearTimeout(timeout); resolve(); });
      });
      await Promise.race([edgeClose, new Promise((resolve) => setTimeout(resolve, 3000))]);
    }
    if (childRunning(edge)) cleanupError = new Error('The owned Edge process did not close after Browser.close and taskkill fallback.');
  }
  if (childRunning(webProcess)) {
    webProcess.kill();
    await Promise.race([webClose, new Promise((resolve) => setTimeout(resolve, 3000))]);
    if (childRunning(webProcess)) cleanupError = new Error('The owned Vite process did not close.');
  }
  if (apiServer?.listening) {
    apiServer.close();
    await Promise.race([apiClose, new Promise((resolve) => setTimeout(resolve, 1500))]);
    if (apiServer.listening) cleanupError = new Error('The owned offline API stub did not close.');
  }
  if (profile) {
    const absoluteProfile = path.resolve(profile);
    const absoluteTemp = path.resolve(tempRoot);
    if (!absoluteProfile.startsWith(absoluteTemp + path.sep)) cleanupError = new Error(`Refusing to remove profile outside E:\\computerstudy\\tmp: ${absoluteProfile}`);
    else {
      try { await rm(absoluteProfile, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }); }
      catch (error) { cleanupError = error; }
    }
  }
}

try {
  await mkdir(tempRoot, { recursive: true });
  profile = await mkdtemp(path.join(tempRoot, 'pcw-clinic-gpu-pcie-'));
  phase = 'start isolated local services';
  const offlineApiTarget = await startOfflineApiStub();
  await startLocalVite(offlineApiTarget);
  assert.equal((await fetch(webOrigin, { signal: AbortSignal.timeout(10_000) })).ok, true, 'local Vite serves current source code');
  await startEdge();
  phase = 'initialize isolated player';
  await initializeProfile();
  await seedPrecedingCases();
  await enterClinic();
  await waitCollection(() => apiRequests.includes('/api/content/latest'), 'clinic content loader checks the release API stub');
  await waitCollection(() => expectedOfflineResponses.some(({ path: pathName }) => pathName === '/api/content/latest'), 'the current release API is isolated from the clinic test');
  for (const gameCase of gameCases) await runCase(gameCase);
  assert.deepEqual(browserErrors, [], `browser runtime/network errors: ${browserErrors.join(' | ')}`);
  assert.deepEqual(successfulContentResponses, [], 'no published content may override the checked-in PC-132 GPU PCIe case');
  console.log(JSON.stringify({
    status: 'passed',
    effectiveContentSource: 'checked-in src/content/cases-data.json; local release API deliberately returned 503',
    offlineApiRequests: apiRequests,
    cases: caseChecks,
    viewports,
    expectedOfflineResponses,
    browserErrors,
  }, null, 2));
} catch (error) {
  console.error(JSON.stringify({
    status: 'failed',
    phase,
    message: error instanceof Error ? error.stack ?? error.message : String(error),
    effectiveContentSource: 'checked-in source; release API stubbed 503',
    offlineApiRequests: apiRequests,
    expectedOfflineResponses,
    browserErrors,
  }, null, 2));
  process.exitCode = 1;
} finally {
  await cleanup();
}

if (cleanupError) {
  console.error(JSON.stringify({ cleanup: 'failed', phase, message: cleanupError.message }, null, 2));
  process.exitCode = 1;
}
console.log(JSON.stringify({ cleanup: {
  phase,
  browserExitCode: edge?.exitCode ?? null,
  browserSignal: edge?.signalCode ?? null,
  browserClosed: !childRunning(edge),
  viteExitCode: webProcess?.exitCode ?? null,
  viteClosed: !childRunning(webProcess),
  offlineApiClosed: !apiServer?.listening,
  profileRemoved: profile ? !existsSync(profile) : true,
  profilePath: profile,
  externalAccountsCreated: false,
} }));
