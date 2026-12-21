import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, rmdir, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createTcpServer } from 'node:net';
import WebSocket from 'ws';
import { createServer, preview } from 'vite';
import { loadVerifierModules } from './load-verifier-modules.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmpRoot = path.join(root, 'tmp');
if (process.env.PCWORLD_BROWSER_EXECUTABLE && !existsSync(process.env.PCWORLD_BROWSER_EXECUTABLE)) {
  throw new Error('PCWORLD_BROWSER_EXECUTABLE must name an existing browser executable.');
}
const edgePath = [
  process.env.PCWORLD_BROWSER_EXECUTABLE,
  process.env.PCWORLD_BROWSER_PATH,
  process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
  process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
  process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Google', 'Chrome', 'Application', 'chrome.exe'),
].filter(Boolean).find(existsSync);
assert.ok(edgePath, 'Chrome or Microsoft Edge is required for real assembly workshop browser verification.');
const browserName = path.basename(edgePath).toLowerCase() === 'chrome.exe' ? 'Chrome' :
  path.basename(edgePath).toLowerCase() === 'msedge.exe' ? 'Edge' : 'Chromium';

let tmpRootExisted = existsSync(tmpRoot);
let sessionDir;
let scratchDir;
let edge;
let edgeExit;
let edgeTermination;
let devtools;
let browserDevtools;
let vite;
let origin;
let phase = 'setup';
let cleanupError;
const recovery = process.argv.includes('--recover-gpu');
const gpuAttempts = [];
let injectGpu = false;
const browserErrors = [];
const networkFailures = [];
const modelHttpFailures = [];
const expectedNetworkAborts = [];
const checks = [];
const evidenceDir = path.join(root, 'docs', 'evidence', '2026-12-15', `real-pc-workshop-${new Date().toISOString().replaceAll(':', '-')}`);

const processAlive = (child) => child && child.exitCode === null && child.signalCode === null;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function reservePort() {
  const server = createTcpServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  return address.port;
}

function connect(endpoint, observe = false) {
  const socket = new WebSocket(endpoint.replace('localhost', '127.0.0.1'));
  let nextId = 0;
  const pending = new Map();
  const rejectPending = (error) => {
    for (const request of pending.values()) {
      clearTimeout(request.timer);
      request.reject(error);
    }
    pending.clear();
  };
  socket.on('close', () => rejectPending(new Error('Browser debugging target closed before responding.')));
  socket.on('error', (error) => rejectPending(error));
  const ready = new Promise((resolve, reject) => {
    socket.once('open', resolve);
    socket.once('error', reject);
  });
  socket.on('message', (raw) => {
    const message = JSON.parse(raw.toString());
    if (observe && message.method === 'Runtime.exceptionThrown') {
      browserErrors.push(message.params.exceptionDetails?.exception?.description ?? message.params.exceptionDetails?.text ?? 'uncaught exception');
    }
    if (observe && message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
      const detail = message.params.args?.map((item) => item.value ?? item.description ?? '').join(' ');
      if (!/Failed to load resource: the server responded with a status of 404 \(Not Found\)/i.test(detail)) browserErrors.push(detail);
    }
    if (observe && message.method === 'Network.loadingFailed') {
      const error = message.params.errorText ?? 'network request failed';
      if (error === 'net::ERR_ABORTED') expectedNetworkAborts.push(error);
      else networkFailures.push(error);
    }
    if (observe && message.method === 'Network.responseReceived') {
      const { response } = message.params;
      if (/\/models\/real-pc(?:\/|-v42-staging\/)/.test(response.url ?? '') && response.status >= 400) {
        modelHttpFailures.push({ url: response.url, status: response.status });
      }
    }
    if (!pending.has(message.id)) return;
    const request = pending.get(message.id);
    pending.delete(message.id);
    clearTimeout(request.timer);
    if (message.error) request.reject(new Error(message.error.message));
    else request.resolve(message.result);
  });
  function command(method, params = {}) {
    const id = ++nextId;
    return new Promise((resolve, reject) => {
      if (socket.readyState !== WebSocket.OPEN) {
        reject(new Error(`Browser debugging target is closed: ${method}`));
        return;
      }
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`Browser debugging command timed out: ${method}`));
      }, 60_000);
      pending.set(id, { resolve, reject, timer });
      socket.send(JSON.stringify({ id, method, params }));
    });
  }
  return { socket, ready, command };
}

async function evaluate(expression) {
  const response = await devtools.command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
  if (response.exceptionDetails) throw new Error(response.exceptionDetails.exception?.description ?? response.exceptionDetails.text);
  return response.result?.value;
}

async function waitFor(expression, predicate, label, timeoutMs = 40_000) {
  const deadline = Date.now() + timeoutMs;
  let value;
  while (Date.now() < deadline) {
    try {
      value = await evaluate(expression);
    } catch (error) {
      if (String(error?.message ?? error).includes('Inspected target navigated or closed')) {
        await sleep(100);
        continue;
      }
      throw error;
    }
    if (predicate(value)) return value;
    await sleep(100);
  }
  const tail = await evaluate('document.body?.innerText.slice(-1000) ?? ""').catch(() => '');
  const workshopState = await evaluate(`(() => {
    const dialog = document.querySelector('[data-real-assembly-dialog]');
    if (!dialog) return null;
    return {
      progress: dialog.querySelector('[data-workshop-progress]')?.dataset.workshopProgress,
      parts: [...dialog.querySelectorAll('[data-part-id]')].map((button) => [button.dataset.partId, button.querySelector('small')?.textContent.trim()]),
      message: dialog.querySelector('[role="status"]')?.textContent.trim(),
      power: dialog.querySelector('.real-assembly-power')?.innerText.trim(),
      model: (() => {
        const scene = dialog.querySelector('.real-assembly-scene-wrap');
        const request = performance.getEntriesByType('resource').find((entry) => /\/models\/(real-pc-v42-staging\/motherboard|real-pc\/blender-motherboard\/pc-world-am5-atx-v3)\.glb$/.test(entry.name));
        return {
          state: scene?.dataset.realPcModelState ?? 'missing',
          canvas: Boolean(scene?.querySelector('canvas')),
          loadingMessage: scene?.querySelector('.real-assembly-model-loading')?.textContent.trim() ?? null,
          transferSize: request?.transferSize ?? 0,
          httpFailures: modelHttpFailures.slice(-5),
        };
      })(),
    };
  })()`).catch(() => null);
  await capture(`timeout-${phase}.png`).catch(() => undefined);
  throw new Error(`${label} timed out; state=${JSON.stringify(value)}; workshop=${JSON.stringify(workshopState)}; tail=${JSON.stringify(tail)}; errors=${JSON.stringify(browserErrors.slice(-8))}`);
}

async function click(selector, label = selector) {
  const target = await evaluate(`(() => {
    const element = document.querySelector(${JSON.stringify(selector)});
    if (!element) return null;
    element.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
    const rect = element.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, width: rect.width, height: rect.height, disabled: Boolean(element.disabled), text: element.innerText.trim() };
  })()`);
  assert.ok(target && target.width > 0 && target.height > 0, `${label} must be visible`);
  assert.equal(target.disabled, false, `${label} must be enabled`);
  await devtools.command('Input.dispatchMouseEvent', { type: 'mouseMoved', x: target.x, y: target.y });
  await devtools.command('Input.dispatchMouseEvent', { type: 'mousePressed', x: target.x, y: target.y, button: 'left', clickCount: 1 });
  await devtools.command('Input.dispatchMouseEvent', { type: 'mouseReleased', x: target.x, y: target.y, button: 'left', clickCount: 1 });
  await sleep(90);
  return target;
}

async function clickModelAt(xRatio, yRatio, label) {
  const point = await evaluate(`(() => {
    const canvas = document.querySelector('.real-assembly-scene-wrap canvas');
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    return { x: rect.left + rect.width * ${xRatio}, y: rect.top + rect.height * ${yRatio} };
  })()`);
  assert.ok(point, `${label} 3D canvas must be visible`);
  await devtools.command('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x, y: point.y });
  await devtools.command('Input.dispatchMouseEvent', { type: 'mousePressed', x: point.x, y: point.y, button: 'left', clickCount: 1 });
  await devtools.command('Input.dispatchMouseEvent', { type: 'mouseReleased', x: point.x, y: point.y, button: 'left', clickCount: 1 });
  await sleep(100);
}

async function reloadPage() {
  try {
    await devtools.command('Page.reload', { ignoreCache: true });
  } catch (error) {
    if (!String(error?.message ?? error).includes('Inspected target navigated or closed')) throw error;
  }
}

async function key(key) {
  const codes = { Escape: 27, Tab: 9, Enter: 13, Space: 32, Shift: 16 };
  await devtools.command('Input.dispatchKeyEvent', { type: 'keyDown', key, code: key === 'Space' ? 'Space' : key, windowsVirtualKeyCode: codes[key] ?? 0 });
  await devtools.command('Input.dispatchKeyEvent', { type: 'keyUp', key, code: key === 'Space' ? 'Space' : key, windowsVirtualKeyCode: codes[key] ?? 0 });
}

async function setViewport(width, height, deviceScaleFactor = 1) {
  await devtools.command('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor, mobile: false, screenWidth: width, screenHeight: height });
  // Headless Edge updates devicePixelRatio but does not emit a native resize for every CDP scale change.
  await evaluate('window.dispatchEvent(new Event("resize")); true');
  await evaluate('window.scrollTo({ top: 0, left: 0, behavior: "instant" }); true');
  await sleep(150);
}

async function setReducedMotion(reduced) {
  await devtools.command('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value: reduced ? 'reduce' : 'no-preference' }],
  });
  await waitFor(`matchMedia('(prefers-reduced-motion: reduce)').matches`, (value) => value === reduced, `reduced motion ${reduced ? 'enabled' : 'disabled'}`);
}

async function capture(name) {
  const result = await devtools.command('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false, fromSurface: true });
  await writeFile(path.join(evidenceDir, name), Buffer.from(result.data, 'base64'));
}

async function readLocalProfile() {
  return evaluate(`(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('pc-world', 4);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const record = await new Promise((resolve, reject) => {
      const request = db.transaction('player-progress', 'readonly').objectStore('player-progress').get('local-player');
      request.onsuccess = () => resolve(request.result ?? null);
      request.onerror = () => reject(request.error);
    });
    db.close();
    return record ? JSON.stringify(record) : null;
  })()`);
}

async function selectPart(id) {
  await click(`[data-part-id="${id}"]`, `${id} part selector`);
}

async function partStatus(id) {
  return evaluate(`document.querySelector('[data-part-id="${id}"] small')?.textContent.trim() ?? null`);
}

async function waitPart(id, status, label = `${id} ${status}`) {
  return waitFor(`document.querySelector('[data-part-id="${id}"] small')?.textContent.trim() ?? null`, (value) => value === status, label, 60_000);
}

async function runManualSequence(order, action, expectedStatus) {
  for (const id of order) {
    await selectPart(id);
    await click(`[data-action="${action}"]`, `${action} ${id}`);
    await waitPart(id, expectedStatus);
  }
}

async function openBuilder() {
  await waitFor('Boolean(document.querySelector("nav.game-mode-nav button[aria-label=\\"整机挑战\\"]:not(:disabled)"))', Boolean, 'game shell and challenge nav');
  if (!await evaluate('Boolean(document.querySelector(".builder-layout"))')) await click('nav.game-mode-nav button[aria-label="整机挑战"]', 'builder navigation');
  await waitFor('Boolean(document.querySelector(".builder-layout"))', Boolean, 'builder layout opens');
  await waitFor('Boolean(document.querySelector("[data-open-real-assembly]"))', Boolean, 'standard desktop challenge exposes the real assembly bay');
}

async function seedIsolatedProfile() {
  if (process.env.PCWORLD_REAL_PC_PREVIEW_DIR) {
    await waitFor('Boolean(document.querySelector(\'nav.game-mode-nav button[aria-label="整机挑战"]:not(:disabled)\'))', Boolean, 'preview storage initializes');
    const [initial] = await loadVerifierModules(['/src/storage/initial-progress.ts']);
    const progress = initial.createEmptyProgress('PC-014');
    progress.builderCompletedChallengeIds = ['BUILD-1080P-001'];
    const seeded = await evaluate(`(async () => {
      const db = await new Promise((resolve, reject) => { const r = indexedDB.open('pc-world', 4); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
      const tx = db.transaction('player-progress', 'readwrite');
      tx.objectStore('player-progress').put(${JSON.stringify(progress)}, 'local-player');
      await new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error); });
      db.close(); return true;
    })()`);
    assert.equal(seeded, true);
    return;
  }
  const result = await evaluate(`(async () => {
    const { createEmptyProgress, loadPlayerProgress } = await import('/src/storage/local-progress.ts');
    await loadPlayerProgress('PC-014');
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('pc-world', 4);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const progress = createEmptyProgress('PC-014');
    progress.builderCompletedChallengeIds = ['BUILD-1080P-001'];
    const tx = db.transaction('player-progress', 'readwrite');
    tx.objectStore('player-progress').put(progress, 'local-player');
    await new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error); });
    db.close();
    return true;
  })()`);
  assert.equal(result, true);
}

async function startEdge() {
  const port = await reservePort();
  const profile = path.join(sessionDir, 'edge-profile');
  await mkdir(profile, { recursive: true });
  edge = spawn(edgePath, [
    '--headless=new', ...(browserName === 'Edge' ? ['--edge-skip-compat-layer-relaunch'] : []), '--no-first-run', '--disable-extensions', '--disable-background-mode',
    '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--disable-breakpad', '--disable-crash-reporter',
    '--disable-features=Crashpad', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, 'about:blank',
  ], { windowsHide: true, stdio: 'ignore', env: { ...process.env, TEMP: scratchDir, TMP: scratchDir, TMPDIR: scratchDir } });
  edgeExit = new Promise((resolve) => edge.once('exit', (code, signal) => { edgeTermination = { code, signal }; resolve(); }));
  let browserInfo;
  for (let attempt = 0; attempt < 300; attempt += 1) {
    if (!processAlive(edge)) throw new Error('Isolated browser exited before DevTools started.');
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(1000) });
      if (response.ok) { browserInfo = await response.json(); break; }
    } catch { /* Browser startup. */ }
    await sleep(60);
  }
  assert.ok(browserInfo?.webSocketDebuggerUrl, 'Browser DevTools did not start.');
  browserDevtools = connect(browserInfo.webSocketDebuggerUrl);
  await browserDevtools.ready;
  const targets = await fetch(`http://127.0.0.1:${port}/json/list`).then((response) => response.json());
  const page = targets.find((target) => target.type === 'page' && target.webSocketDebuggerUrl);
  assert.ok(page, 'Isolated browser page target is missing.');
  devtools = connect(page.webSocketDebuggerUrl, true);
  await devtools.ready;
  await devtools.command('Runtime.enable');
  await devtools.command('Page.enable');
  await devtools.command('Network.enable');
}

async function run() {
  phase = 'temp-session';
  await mkdir(tmpRoot, { recursive: true });
  sessionDir = await mkdtemp(path.join(tmpRoot, 'real-pc-workshop-'));
  assert.ok(path.resolve(sessionDir).startsWith(path.resolve(tmpRoot) + path.sep), 'Refusing to create browser files outside project tmp.');
  scratchDir = path.join(sessionDir, 'scratch');
  await mkdir(scratchDir, { recursive: true });
  process.env.TEMP = scratchDir;
  process.env.TMP = scratchDir;
  process.env.TMPDIR = scratchDir;

  phase = 'vite';
  if (process.env.PCWORLD_REAL_PC_PREVIEW_DIR) {
    const server = await preview({ configFile: false, plugins: recovery ? [{
      name: 'isolated-workshop-failure',
      configurePreviewServer(server) {
        server.middlewares.use((req, res, next) => {
          if (req.url?.split('?')[0] === '/models/real-pc-v42-staging/gpu.glb') {
            const attempt = { status: null };
            gpuAttempts.push(attempt);
            res.on('finish', () => { attempt.status = res.statusCode; });
            if (injectGpu) {
              injectGpu = false;
              res.writeHead(404, { 'Cache-Control': 'no-store' });
              res.end();
              return;
            }
          }
          next();
        });
      },
    }] : [], build: { outDir: path.resolve(process.env.PCWORLD_REAL_PC_PREVIEW_DIR) },
      preview: { host: '127.0.0.1', port: 0, strictPort: true } });
    const address = server.httpServer.address();
    assert.ok(address && typeof address !== 'string');
    origin = 'http://127.0.0.1:' + address.port;
    vite = { close: () => new Promise(resolve => server.httpServer.close(resolve)) };
  } else {
    vite = await createServer({ server: { host: '127.0.0.1', port: 0, strictPort: true }, appType: 'spa' });
    await vite.listen();
    origin = vite.resolvedUrls?.local?.[0] ?? '';
  }
  assert.ok(origin, 'Vite did not publish its isolated URL.');
  await startEdge();
  await devtools.command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await devtools.command('Page.addScriptToEvaluateOnNewDocument', { source: `if(location.origin===${JSON.stringify(new URL(origin).origin)}) { performance.setResourceTimingBufferSize(5000); localStorage.setItem('pc-world.render-quality.v1','performance'); window.__pcWorldGLContextRequests=[]; const originalGetContext=HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext=function(type,options){ if(typeof type==='string' && type.startsWith('webgl')) window.__pcWorldGLContextRequests.push({type,antialias:options?.antialias ?? null,powerPreference:options?.powerPreference ?? null}); return originalGetContext.apply(this,arguments); }; }` });

  phase = 'load';
  await devtools.command('Page.navigate', { url: origin + '/' });
  await waitFor('Boolean(document.querySelector("nav.game-mode-nav"))', Boolean, 'main game shell');
  await seedIsolatedProfile();
  await reloadPage();
  await waitFor('Boolean(document.querySelector("nav.game-mode-nav button[aria-label=\\"整机挑战\\"]:not(:disabled)"))', Boolean, 'isolated builder unlock loads');
  await openBuilder();

  phase = 'desktop-open';
  await setViewport(1440, 900);
  const legacyModel = process.env.PCWORLD_EXPECT_REAL_PC_VERSION === 'v41';
  const modelPaths = legacyModel ? [
    '/models/real-pc/blender-motherboard/pc-world-am5-atx-v3.glb',
    ...['cpu', 'memory', 'storage', 'cooler', 'gpu', 'psu', 'case', 'sidePanel', 'backPanel', 'powerCabling']
      .map((id) => `/models/real-pc/blender-parts/v4.1/${id}.glb`),
  ] : ['motherboard', 'cpu', 'memory', 'storage', 'cooler', 'gpu', 'psu', 'case', 'sidePanel', 'backPanel', 'powerCabling']
    .map((id) => `/models/real-pc-v42-staging/${id}.glb`);
  await waitFor(`(() => {
    const resources = performance.getEntriesByType('resource').map(entry => new URL(entry.name).pathname);
    return Boolean(document.querySelector('.assembly-stage-world-real canvas')) && ${JSON.stringify(modelPaths)}.every(path => resources.includes(path));
  })()`, Boolean, 'the original builder stage loads the same complete ATX model set', 90000);
  await capture('builder-real-preview-1440x900.png');
  const beforeWorkshop = await readLocalProfile();
  const challengeScoreBefore = await evaluate('document.querySelector(".builder-report-total strong")?.textContent.trim() ?? null');
  const glContextRequestStart = await evaluate('window.__pcWorldGLContextRequests?.length ?? 0');
  if (recovery) {
    assert.equal(legacyModel, false);
    assert.ok(process.env.PCWORLD_REAL_PC_PREVIEW_DIR, 'use a production preview for recovery');
    assert.equal(gpuAttempts.at(-1)?.status, 200, 'main preview GPU loaded');
    injectGpu = true;
  }
  await click('[data-open-real-assembly]', 'open ATX disassembly workshop');
  await waitFor('Boolean(document.querySelector("[data-real-assembly-dialog]"))', Boolean, 'workshop modal opens');
  await waitFor('Boolean(document.querySelector("canvas"))', Boolean, 'independent 3D canvas mounts');
  await waitFor('document.querySelector(".real-assembly-scene-wrap")?.dataset.realPcModelState ?? "missing"', (value) => value === 'drawn', 'ATX model is loaded and has completed a visible WebGL draw', 90_000);
  if (recovery) {
    const retry = '.real-assembly-scene-wrap [data-real-pc-retry]';
    await waitFor("document.querySelector('.real-assembly-scene-wrap [data-real-pc-recovery]')?.innerText", value=>value?.includes('已切换基础模型'), 'V4.1 fallback notice', 60000);
    assert.equal(gpuAttempts.at(-1)?.status, 404);
    assert.equal(await evaluate("Boolean(document.querySelector('.assembly-stage-world [data-real-pc-retry]'))"), false);
    await capture('atx-recovery-fallback.png');
    const before = gpuAttempts.length;
    await click(retry, 'retry real GPU download');
    await waitFor("Boolean(document.querySelector('.real-assembly-scene-wrap [data-real-pc-retry]'))", value=>!value && gpuAttempts.length>before && gpuAttempts.at(-1).status===200, 'GPU GLB was refetched successfully', 60000);
    await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))');
    await capture('atx-recovery-reloaded.png');
    await clickModelAt(0.428, 0.538, 'recovered side panel');
    await waitFor(`document.querySelector('[data-part-id="sidePanel"]')?.getAttribute('aria-pressed')`, value=>value==='true', 'recovered mesh selected');
    await click('[data-real-workshop-close]', 'close recovered workshop');
    await waitFor('Boolean(document.querySelector("[data-real-assembly-dialog]"))', (value) => !value, 'recovered workshop closes');
    assert.equal(await readLocalProfile(), beforeWorkshop);
    assert.equal(await evaluate('document.querySelector(".builder-report-total strong")?.textContent.trim() ?? null'), challengeScoreBefore);
    assert.deepEqual(networkFailures, []);
    assert.equal(modelHttpFailures.length, 1);
    assert.equal(modelHttpFailures[0].status, 404);
    assert.deepEqual(browserErrors.filter(e => !/模型资源加载失败|interface failed to render|Failed to load resource.*404/.test(e)), []);
    const result = { status: 'passed', gpuAttempts, modelHttpFailures, browserErrors, challengeScoreBefore, sidePanelPicked: true, saveUnchanged: true };
    await writeFile(path.join(evidenceDir, 'recovery.json'), JSON.stringify(result,null,2)+'\n');
    console.log(JSON.stringify({ ...result, evidenceDir }));
    return;
  }
  const modelTransfers = await waitFor(`(() => {
    const entries = performance.getEntriesByType('resource');
    return ${JSON.stringify(modelPaths)}.map((pathname) => {
      const entry = entries.find((item) => new URL(item.name).pathname === pathname);
      return entry ? (entry.transferSize || entry.decodedBodySize || 0) : 0;
    });
  })()`, (values) => Array.isArray(values) && values.length === modelPaths.length && values.every((size) => size > 0),
  'all 11 lazy ATX GLB resources complete', 90_000);
  const modelRequest = modelTransfers.reduce((total, size) => total + size, 0);
  await sleep(250);
  const initialModel = await evaluate(`(() => ({
    canvas: Boolean(document.querySelector('.real-assembly-scene-wrap canvas')),
    modelState: document.querySelector('.real-assembly-scene-wrap')?.dataset.realPcModelState ?? 'missing',
    size: { width: innerWidth, height: innerHeight, scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth },
    parts: [...document.querySelectorAll('.real-assembly-parts [data-part-id]')].map((button) => [button.dataset.partId, button.querySelector('small')?.textContent.trim()]),
    power: document.querySelector('.real-assembly-power')?.innerText.trim(),
  }))()`);
  assert.equal(initialModel.canvas, true);
  assert.equal(initialModel.modelState, 'drawn', 'initial screenshot is only accepted after an ATX mesh has actually rendered');
  assert.equal(initialModel.parts.length, 10);
  assert.ok(initialModel.size.scrollWidth <= initialModel.size.clientWidth + 1, 'desktop workshop has no page overflow');
  assert.equal(initialModel.power.includes('已连接'), true);
  assert.equal(await evaluate('document.querySelector(".real-assembly-footer")?.innerText.includes("低动效") ?? false'), true, 'the workshop honors prefers-reduced-motion');
  await capture('atx-workshop-initial-1440x900.png');

  if (process.argv.includes('--rollback-smoke') || process.argv.includes('--preview-smoke')) {
    if (process.argv.includes('--rollback-smoke')) assert.equal(legacyModel, true, 'rollback smoke must explicitly expect V4.1');
    await clickModelAt(0.428, 0.538, 'legacy side panel');
    assert.equal(await evaluate('document.querySelector(\'[data-part-id="sidePanel"]\')?.getAttribute("aria-pressed")'), 'true');
    await click('[data-real-workshop-close]', 'close legacy workshop');
    await waitFor('Boolean(document.querySelector("[data-real-assembly-dialog]"))', (value) => !value, 'legacy workshop closes');
    assert.equal(await readLocalProfile(), beforeWorkshop);
    assert.equal(await evaluate('document.querySelector(".builder-report-total strong")?.textContent.trim() ?? null'), challengeScoreBefore);
    assert.deepEqual(browserErrors, []);
    assert.deepEqual(networkFailures, []);
    assert.deepEqual(modelHttpFailures, []);
    const result = { status: 'passed', version: legacyModel ? 'v41' : 'v42', modelPaths, modelRequestBytes: modelRequest, initialModel, checks: ['整机主舞台资源加载，工坊模型完成绘制', '侧板直点与关闭后存档及原挑战分数保持一致'] };
    await writeFile(path.join(evidenceDir, legacyModel ? 'rollback-smoke.json' : 'preview-smoke.json'), JSON.stringify(result, null, 2) + '\n');
    console.log(JSON.stringify({ ...result, evidenceDir }, null, 2));
    return;
  }

  phase = 'camera-presets';
  for (const view of ['front', 'rear', 'cables']) {
    await click(`[data-view-preset="${view}"]`, `${view} camera preset`);
    await sleep(400);
    await capture(`atx-workshop-view-${view}-1440x900.png`);
  }
  await clickModelAt(0.5, 0.53, 'cable-side panel in rear view');
  await waitFor('document.querySelector(\'[data-part-id="backPanel"]\')?.getAttribute("aria-pressed")', (value) => value === 'true', '3D cable-side panel selection');
  await click('[data-action="disconnect-power"]', 'disconnect before opening cable side');
  await click('[data-action="manual-remove"]', 'open cable-side panel');
  await waitPart('backPanel', '在托盘');
  await sleep(400);
  await capture('atx-workshop-view-cables-open-1440x900.png');
  await click('[data-action="manual-install"]', 'close cable-side panel');
  await waitPart('backPanel', '已安装');
  await click('[data-action="reconnect-power"]', 'reconnect after closing cable side');
  await click('[data-action="reset-view"]', 'restore the perspective after camera presets');
  await sleep(400);
  checks.push('Front, rear and cable-side camera presets are available; the cable-side panel can be selected in 3D, opened independently and restored before power reconnects.');

  phase = 'performance-profile';
  await setViewport(1440, 900, 2);
  const performanceProfile = await waitFor(`(() => { const scene=document.querySelector('.real-assembly-scene-wrap'); const canvas=scene?.querySelector('canvas'); const rect=canvas?.getBoundingClientRect(); const gl=canvas?.getContext('webgl2') ?? canvas?.getContext('webgl'); const attrs=gl?.getContextAttributes(); return { profile:scene?.dataset.renderProfile, cap:Number(scene?.dataset.renderPixelRatioCap), shadows:scene?.dataset.renderShadows, antialias:scene?.dataset.renderAntialias, pixelRatio:canvas&&rect?.width ? canvas.width/rect.width : 0, actualAntialias:attrs?.antialias ?? null, contextRequests:(window.__pcWorldGLContextRequests ?? []).slice(${glContextRequestStart}), devicePixelRatio }; })()`, (value) => value?.devicePixelRatio === 2 && value.profile === 'performance' && value.pixelRatio > 0, 'performance profile applies to the workshop canvas at 2x device scale');
  assert.equal(performanceProfile.cap, 1);
  assert.equal(performanceProfile.shadows, 'false');
  assert.equal(performanceProfile.antialias, 'false');
  assert.equal(performanceProfile.actualAntialias, false, `WebGL antialias must be disabled in performance mode: ${JSON.stringify(performanceProfile)}`);
  assert.ok(performanceProfile.pixelRatio <= 1.05, `performance mode must cap render resolution near 1x: ${JSON.stringify(performanceProfile)}`);
  assert.ok(performanceProfile.contextRequests.some((request) => request.antialias === false && request.powerPreference === 'low-power'), `WebGL must receive low-power and antialias-off context options: ${JSON.stringify(performanceProfile.contextRequests)}`);
  await setViewport(1440, 900);
  checks.push('The ATX workshop consumes the shared performance profile: at 2x device scale it caps WebGL rendering at 1x, disables shadows and antialiasing, and requests low-power rendering.');

  phase = 'display-scale-change';
  await click('[data-real-workshop-close]', 'close performance workshop before changing the global quality setting');
  await waitFor('Boolean(document.querySelector("[data-real-assembly-dialog]"))', (value) => value === false, 'performance workshop closes before the quality change');
  await click('button[aria-label^="当前画质"]', 'switch workshop quality to balanced');
  await click('[data-open-real-assembly]', 'open balanced workshop for display-scale testing');
  await waitFor('Boolean(document.querySelector("[data-real-assembly-dialog]"))', Boolean, 'balanced workshop opens');
  await waitFor('document.querySelector(".real-assembly-scene-wrap")?.dataset.renderProfile ?? "missing"', (value) => value === 'balanced', 'balanced workshop profile remounts');
  await waitFor('document.querySelector(".real-assembly-scene-wrap")?.dataset.realPcModelState ?? "missing"', (value) => value === 'drawn', 'ATX model redraws with the balanced profile', 90_000);
  await setViewport(1440, 900, 2);
  const balancedHighScale = await waitFor(`(() => { const canvas=document.querySelector('.real-assembly-scene-wrap canvas'); const rect=canvas?.getBoundingClientRect(); return { devicePixelRatio, ratio:canvas&&rect?.width ? canvas.width/rect.width : 0 }; })()`,
    (value) => value?.devicePixelRatio === 2 && value.ratio >= 1.45 && value.ratio <= 1.55, 'balanced canvas adopts its 1.5x cap on a 2x display');
  await setViewport(1440, 900, 1);
  const balancedNormalScale = await waitFor(`(() => { const canvas=document.querySelector('.real-assembly-scene-wrap canvas'); const rect=canvas?.getBoundingClientRect(); return { devicePixelRatio, ratio:canvas&&rect?.width ? canvas.width/rect.width : 0 }; })()`,
    (value) => value?.devicePixelRatio === 1 && Math.abs(value.ratio - 1) < 0.06, 'balanced canvas restores the new 1x display ratio');
  const canvasPoint = await evaluate(`(() => { const canvas=document.querySelector('.real-assembly-scene-wrap canvas'); const r=canvas.getBoundingClientRect(); for(const [dx,dy] of [[10,10],[30,30],[60,40],[r.width/2,r.height/2]]) { const x=r.left+dx,y=r.top+dy; if(document.elementFromPoint(x,y)===canvas) return {x,y}; } return null; })()`);
  assert.ok(canvasPoint, 'the workshop canvas must have a visible pointer target');
  await devtools.command('Input.dispatchMouseEvent', { type: 'mousePressed', x: canvasPoint.x, y: canvasPoint.y, button: 'left', buttons: 1, clickCount: 1 });
  let reducedScale;
  try {
    await devtools.command('Input.dispatchMouseEvent', { type: 'mouseMoved', x: canvasPoint.x + 4, y: canvasPoint.y + 4, button: 'left', buttons: 1 });
    reducedScale = await waitFor(`(() => { const c=document.querySelector('.real-assembly-scene-wrap canvas'); const r=c.getBoundingClientRect(); return r.width ? c.width/r.width : 0; })()`,
      (value) => value >= 0.62 && value <= 0.74, 'balanced canvas reduces DPR while the pointer is held');
  } finally {
    await devtools.command('Input.dispatchMouseEvent', { type: 'mouseReleased', x: canvasPoint.x + 4, y: canvasPoint.y + 4, button: 'left', buttons: 0, clickCount: 1 });
  }
  const restoredScale = await waitFor(`(() => { const c=document.querySelector('.real-assembly-scene-wrap canvas'); const r=c?.getBoundingClientRect(); return r?.width ? c.width/r.width : 0; })()`,
    (value) => Math.abs(value - 1) < 0.06, 'balanced canvas restores the current display ratio after pointer release');
  await click('[data-real-workshop-close]', 'close balanced workshop after display-scale testing');
  await waitFor('Boolean(document.querySelector("[data-real-assembly-dialog]"))', (value) => value === false, 'balanced workshop closes after DPR restoration');
  await evaluate(`localStorage.setItem('pc-world.render-quality.v1','performance'); window.dispatchEvent(new StorageEvent('storage',{key:'pc-world.render-quality.v1'})); true`);
  await click('[data-open-real-assembly]', 'reopen the performance workshop for assembly regression');
  await waitFor('Boolean(document.querySelector("[data-real-assembly-dialog]"))', Boolean, 'performance workshop reopens after DPR testing');
  await waitFor('document.querySelector(".real-assembly-scene-wrap")?.dataset.renderProfile ?? "missing"', (value) => value === 'performance', 'performance profile is restored for the assembly regression');
  await waitFor('document.querySelector(".real-assembly-scene-wrap")?.dataset.realPcModelState ?? "missing"', (value) => value === 'drawn', 'ATX model redraws after profile restoration', 90_000);
  checks.push(`Balanced rendering followed a 2x-to-1x display-scale change and restored DPR 1.0 after dragging (2x=${balancedHighScale.ratio}, 1x=${balancedNormalScale.ratio}, drag=${reducedScale}, restored=${restoredScale}).`);

  await clickModelAt(0.428, 0.538, 'installed side panel');
  assert.equal(await evaluate('document.querySelector("[data-part-id=\\"sidePanel\\"]")?.getAttribute("aria-pressed")'), 'true', 'clicking the installed 3D side panel selects its tray control');
  checks.push('3D hit testing selected the installed side panel; the accessible part control reflects the same selection.');

  phase = 'auto-teardown';
  await click('[data-action="auto-remove"]');
  await waitFor('document.querySelector(".real-assembly-footer")?.dataset.workshopProgress ?? ""', (value) => value === 'removed', 'automatic teardown removes all ten parts', 90_000);
  assert.equal((await evaluate('document.querySelector(".real-assembly-power")?.innerText ?? ""')).includes('已断电'), true);
  await capture('atx-workshop-auto-teardown-1440x900.png');
  checks.push('Automatic dismantle follows the dependency route, first disconnects external power, and reaches all ten tray parts.');

  phase = 'auto-assembly';
  await click('[data-action="auto-install"]');
  await waitFor('document.querySelector(".real-assembly-footer")?.dataset.workshopProgress ?? ""', (value) => value === 'installed', 'automatic assembly reinstalls all ten parts', 90_000);
  assert.equal((await evaluate('document.querySelector(".real-assembly-power")?.innerText ?? ""')).includes('已断电'), true, 'automatic build must remain unplugged until deliberate reconnection');
  await click('[data-action="reconnect-power"]');
  assert.equal((await evaluate('document.querySelector(".real-assembly-power")?.innerText ?? ""')).includes('已连接'), true);

  phase = 'wrong-order-and-manual-disassembly';
  await click('[data-action="disconnect-power"]');
  await selectPart('motherboard');
  await click('[data-action="manual-remove"]');
  const blockedBoard = await waitFor('document.querySelector(".real-assembly-footer")?.innerText ?? ""', (value) => value.includes('先拆下'), 'unsafe motherboard removal explains its installed dependents');
  assert.match(blockedBoard, /CPU|散热器|显卡/);
  await capture('atx-workshop-wrong-order-1440x900.png');
  const teardownOrder = ['sidePanel', 'backPanel', 'powerCabling', 'gpu', 'cooler', 'storage', 'memory', 'cpu', 'motherboard', 'psu'];
  await runManualSequence(teardownOrder, 'manual-remove', '在托盘');
  await waitFor('document.querySelector(".real-assembly-footer")?.dataset.workshopProgress ?? ""', (value) => value === 'removed', 'manual teardown removes all ten parts');
  await capture('atx-workshop-manual-teardown-1440x900.png');

  phase = 'manual-assembly';
  const assemblyOrder = ['psu', 'motherboard', 'cpu', 'memory', 'storage', 'cooler', 'gpu', 'powerCabling', 'backPanel', 'sidePanel'];
  await runManualSequence(assemblyOrder, 'manual-install', '已安装');
  await waitFor('document.querySelector(".real-assembly-footer")?.dataset.workshopProgress ?? ""', (value) => value === 'installed', 'manual assembly restores all ten parts');
  await capture('atx-workshop-manual-assembly-1440x900.png');
  checks.push('Manual teardown and assembly each completed all ten dependency-checked steps; an out-of-order motherboard removal explained which parts must come out first.');

  phase = 'model-click-and-camera-reset';
  await clickModelAt(0.428, 0.538, 'installed side panel before removal');
  await waitFor('document.querySelector("[data-part-id=\\"sidePanel\\"]")?.getAttribute("aria-pressed") ?? null', (value) => value === 'true', 'direct 3D side panel selection');
  await click('[data-action="manual-remove"]', 'remove the selected glass side panel');
  await waitPart('sidePanel', '在托盘', '3D selected side panel opens the tower');
  await capture('atx-workshop-open-side-1440x900.png');
  await clickModelAt(0.443, 0.533, 'exposed installed GPU');
  const gpuPicked = await waitFor('document.querySelector("[data-part-id=\\"gpu\\"]")?.getAttribute("aria-pressed") ?? null', (value) => value === 'true', 'direct GPU selection through the open case');
  assert.equal(gpuPicked, 'true');
  await selectPart('sidePanel');
  await click('[data-action="manual-install"]', 'restore the glass side panel');
  await waitPart('sidePanel', '已安装', 'side panel reinstalls after selecting the GPU in 3D');
  await capture('atx-workshop-panel-restored-1440x900.png');
  const sceneRect = await evaluate(`(() => { const r=document.querySelector('.real-assembly-scene-wrap canvas').getBoundingClientRect(); return {x:r.x,y:r.y,width:r.width,height:r.height}; })()`);
  const from = { x: sceneRect.x + sceneRect.width * 0.72, y: sceneRect.y + sceneRect.height * 0.56 };
  const to = { x: sceneRect.x + sceneRect.width * 0.8, y: sceneRect.y + sceneRect.height * 0.5 };
  await devtools.command('Input.dispatchMouseEvent', { type: 'mouseMoved', x: from.x, y: from.y });
  await devtools.command('Input.dispatchMouseEvent', { type: 'mousePressed', x: from.x, y: from.y, button: 'left', clickCount: 1 });
  await devtools.command('Input.dispatchMouseEvent', { type: 'mouseMoved', x: to.x, y: to.y, button: 'left', buttons: 1 });
  await devtools.command('Input.dispatchMouseEvent', { type: 'mouseReleased', x: to.x, y: to.y, button: 'left', clickCount: 1 });
  await sleep(180);
  await capture('atx-workshop-rotated-1440x900.png');
  await click('[data-action="reset-view"]', 'reset the orbit camera');
  await sleep(180);
  await capture('atx-workshop-camera-reset-1440x900.png');
  checks.push('Clicking the transparent side panel and exposed GPU in the model updates selection; screenshots record the opened case, orbit and reset views.');

  phase = 'pause-takeover-reverse';
  await setReducedMotion(false);
  await waitFor('document.querySelector(".real-assembly-footer")?.innerText.includes("仅保留在当前窗口") ?? false', Boolean, 'standard movement duration is restored');
  await evaluate(`(() => {
    window.__workshopPausedAt = null;
    const observer = new MutationObserver(() => {
      const text=document.querySelector('[data-part-id="sidePanel"] small')?.textContent.trim()??"";
      const match=/^移动 (\\d+)%$/.exec(text);
      const pause=document.querySelector('[data-action="pause"]:not(:disabled)');
      if (!match || +match[1] < 10 || +match[1] > 90 || !pause) return;
      window.__workshopPausedAt = text;
      observer.disconnect();
      pause.click();
    });
    observer.observe(document.querySelector('[data-real-assembly-dialog]'), {subtree:true, childList:true, characterData:true});
    return true;
  })()`);
  await click('[data-action="auto-remove"]');
  // Pause in the same browser task that observes a middle position. On a slow
  // software renderer, separate CDP round trips can outlast the whole move.
  await waitFor('window.__workshopPausedAt ?? null', Boolean, 'automatic part pauses at an intermediate position');
  await waitFor('Boolean(document.querySelector(\'[data-action="takeover"]:not(:disabled)\') && !document.querySelector(\'[data-action="pause"]\'))', Boolean, 'pause has committed');
  const pausedStatus = await partStatus('sidePanel');
  await sleep(450);
  assert.equal(await partStatus('sidePanel'), pausedStatus, 'paused part must hold its physical interpolation');
  await click('[data-action="takeover"]');
  await evaluate(`(() => {
    window.__workshopReverseAnnouncement = '';
    const status=document.querySelector('.real-assembly-footer [role="status"]');
    const observer=new MutationObserver(() => {
      if (status.textContent.includes('反向')) {
        window.__workshopReverseAnnouncement=status.textContent;
        observer.disconnect();
      }
    });
    observer.observe(status, {subtree:true,childList:true,characterData:true});
    return true;
  })()`);
  await click('[data-action="reverse"]');
  const reverseAnnouncement = await evaluate('window.__workshopReverseAnnouncement ?? ""');
  assert.ok(reverseAnnouncement.includes('反向'), `the workshop announces the reversed movement, received: ${JSON.stringify(reverseAnnouncement)}`);
  await waitPart('sidePanel', '已安装', 'takeover reverses the in-flight side panel to its start position');
  checks.push('Paused autoplay, manual takeover, and mid-motion reversal returned the side panel to its original slot.');
  await setReducedMotion(false);

  phase = 'refresh-isolation';
  const powerBeforeRefreshAction = await evaluate('document.querySelector(".real-assembly-power")?.innerText ?? ""');
  if (powerBeforeRefreshAction.includes('已连接')) await click('[data-action="disconnect-power"]');
  else assert.equal(powerBeforeRefreshAction.includes('已断电'), true, 'refresh isolation starts only after external power is safely disconnected');
  await selectPart('sidePanel');
  await click('[data-action="manual-remove"]');
  await waitFor(`(() => { const text=document.querySelector('[data-part-id="sidePanel"] small')?.textContent.trim()??""; return text.startsWith('移动 ') })()`, Boolean, 'local movement begins before refresh');
  const beforeRefresh = await readLocalProfile();
  assert.equal(beforeRefresh, beforeWorkshop, 'workshop actions must not write any player-progress field');
  const timeOrigin = await evaluate('performance.timeOrigin');
  await reloadPage();
  await waitFor(`performance.timeOrigin !== ${timeOrigin} && Boolean(document.querySelector("nav.game-mode-nav"))`, Boolean, 'page reload closes the modal and restores the game shell');
  assert.equal(await readLocalProfile(), beforeWorkshop, 'refresh must preserve profile exactly as it was before opening the workshop');
  await openBuilder();
  assert.equal(await evaluate('Boolean(document.querySelector("[data-real-assembly-dialog]"))'), false, 'workshop practice progress is ephemeral across refresh');
  const challengeScoreAfter = await evaluate('document.querySelector(".builder-report-total strong")?.textContent.trim() ?? null');
  assert.equal(challengeScoreAfter, challengeScoreBefore, 'existing build challenge evaluation remains unchanged after workshop use and refresh');
  checks.push('IndexedDB profile deep-equaled its pre-workshop value before and after refresh; workshop motion is window-local, and the existing challenge score stayed unchanged.');

  phase = 'notebook-view';
  await setViewport(1366, 768);
  const notebookReloadOrigin = await evaluate('performance.timeOrigin');
  await reloadPage();
  await waitFor(`performance.timeOrigin !== ${notebookReloadOrigin} && Boolean(document.querySelector("nav.game-mode-nav"))`, Boolean, 'fresh notebook viewport reload completes');
  await openBuilder();
  await click('[data-open-real-assembly]');
  await waitFor('Boolean(document.querySelector("[data-real-assembly-dialog]"))', Boolean, 'notebook-sized workshop opens');
  await waitFor('Boolean(document.querySelector(".real-assembly-scene-wrap canvas"))', Boolean, 'notebook 3D canvas mounts');
  await waitFor('document.querySelector(".real-assembly-scene-wrap")?.dataset.realPcModelState ?? "missing"', (value) => value === 'drawn', 'notebook ATX model has completed a visible WebGL draw after refresh', 90_000);
  await sleep(250);
  const notebook = await evaluate(`(() => ({
    modelState: document.querySelector('.real-assembly-scene-wrap')?.dataset.realPcModelState ?? 'missing',
    viewport: { width: innerWidth, height: innerHeight },
    documentWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
    dialog: (() => { const r=document.querySelector('[data-real-assembly-dialog]').getBoundingClientRect(); return {x:r.x,y:r.y,width:r.width,height:r.height}; })(),
    scene: (() => { const r=document.querySelector('.real-assembly-scene-wrap').getBoundingClientRect(); return {x:r.x,y:r.y,width:r.width,height:r.height}; })(),
    controls: [...document.querySelectorAll('.real-assembly-console button')].filter((button)=>{const r=button.getBoundingClientRect();return r.width>0&&r.height>0;}).length,
  }))()`);
  assert.equal(notebook.viewport.width, 1366);
  assert.equal(notebook.modelState, 'drawn', 'notebook screenshot follows an actual ATX mesh draw after refresh');
  assert.ok(notebook.documentWidth <= notebook.clientWidth + 1, `notebook workshop must not overflow horizontally: ${JSON.stringify(notebook)}`);
  assert.ok(notebook.scene.height >= 200, 'notebook view keeps a usable 3D stage');
  assert.ok(notebook.controls >= 10, 'notebook view exposes the workflow controls');
  const notebookSidePanelX = 0.5 + (0.428 - 0.5) * (1.44 / (notebook.scene.width / notebook.scene.height));
  await clickModelAt(notebookSidePanelX, 0.538, 'notebook installed side panel');
  assert.equal(await evaluate('document.querySelector("[data-part-id=\\"sidePanel\\"]")?.getAttribute("aria-pressed")'), 'true', 'notebook 3D hit test selects the installed side panel');
  await capture('atx-workshop-notebook-1366x768.png');
  await key('Escape');
  await waitFor('Boolean(document.querySelector("[data-real-assembly-dialog]"))', (value) => value === false, 'Escape closes the modal');
  const focusReturned = await evaluate('document.activeElement?.matches("[data-open-real-assembly]") ?? false');
  assert.equal(focusReturned, true, 'closing the modal returns focus to its launch control');
  checks.push('1440×900 desktop and 1366×768 notebook screenshots captured after a model mesh completed WebGL drawing; notebook test refreshes at 1366×768, reopens the workshop, confirms side-panel 3D hit, layout, Escape, and focus return.');

  assert.deepEqual(browserErrors, [], `browser errors: ${browserErrors.join(' | ')}`);
  assert.deepEqual(networkFailures, [], `network failures: ${networkFailures.join(' | ')}`);
  assert.deepEqual(modelHttpFailures, [], `real PC model HTTP failures: ${JSON.stringify(modelHttpFailures)}`);
  const evidenceSummary = `# ATX 拆装工坊浏览器验收\n\n- 命令：\`pnpm e2e:real-pc-workshop-browser\`\n- 状态：通过；隔离 ${browserName} 档案，未使用用户现有存档。\n- 覆盖：自动装/拆、逐件装/拆、错序拦截、标准动效暂停/接管/反向、3D 侧板与显卡点选、相机旋转/复位、刷新后练习隔离、原装机挑战分数不变、1366×768 笔记本视口、Escape 与焦点返回。\n- 视口：1440×900 桌面、1366×768 笔记本。\n- 模型：\`${modelRequest}\` 字节传输；READY 仅在模型网格完成 WebGL 绘制后成立；结构/面数 QA 另见 [模型 QA](../real-pc-model/model-structure.json)。\n- 超时留证：模型未在 90 秒内完成绘制时保存 timeout-<阶段>.png，并输出模型状态、资源传输与 HTTP 错误信息。\n- 视觉证据：截图记录合盖、开盖、旋转复位和笔记本视图，画面质量需单独复核。\n- 笔记本：1366×768 视口下刷新后重新打开工坊，确认模型完成绘制并点选侧板后截图。\n- 浏览器运行时错误：0；非预期网络错误：0；模型 HTTP 错误：0；因刷新取消的请求：${expectedNetworkAborts.length}。\n\n## 截图\n\n${[
    'atx-workshop-initial-1440x900.png',
  'atx-workshop-view-front-1440x900.png',
  'atx-workshop-view-rear-1440x900.png',
  'atx-workshop-view-cables-1440x900.png',
  'atx-workshop-view-cables-open-1440x900.png',
    'atx-workshop-auto-teardown-1440x900.png',
    'atx-workshop-wrong-order-1440x900.png',
    'atx-workshop-manual-teardown-1440x900.png',
    'atx-workshop-manual-assembly-1440x900.png',
    'atx-workshop-open-side-1440x900.png',
    'atx-workshop-panel-restored-1440x900.png',
    'atx-workshop-rotated-1440x900.png',
    'atx-workshop-camera-reset-1440x900.png',
    'atx-workshop-notebook-1366x768.png',
  ].map((name) => `- [${name}](${name})`).join('\n')}\n\n## 检查结果\n\n${checks.map((check) => `- ${check}`).join('\n')}\n`;
  await writeFile(path.join(evidenceDir, 'README.md'), evidenceSummary, 'utf8');
  console.log(JSON.stringify({ status: 'passed', browser: browserName, phase, initialModel, modelRequestBytes: modelRequest, notebook, checks, browserErrors, networkFailures, modelHttpFailures, expectedNetworkAborts: expectedNetworkAborts.length, evidenceDir }, null, 2));
}

try {
  await mkdir(evidenceDir, { recursive: true });
  await run();
} finally {
  if (devtools?.socket.readyState === WebSocket.OPEN) devtools.socket.close();
  if (browserDevtools?.socket.readyState === WebSocket.OPEN) {
    try { await Promise.race([browserDevtools.command('Browser.close'), sleep(1_500)]); } catch { /* Browser may close its endpoint first. */ }
    browserDevtools.socket.close();
  }
  if (edge && processAlive(edge)) {
    await Promise.race([edgeExit, sleep(4_000)]);
    if (processAlive(edge)) {
      await new Promise((resolve) => {
        const killer = spawn('taskkill.exe', ['/PID', String(edge.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
        const timeout = setTimeout(resolve, 4_000);
        killer.once('close', () => { clearTimeout(timeout); resolve(); });
        killer.once('error', () => { clearTimeout(timeout); resolve(); });
      });
      await Promise.race([edgeExit, sleep(2_000)]);
    }
    if (processAlive(edge)) cleanupError = new Error('The isolated browser did not close.');
  }
  if (vite) {
    try { await vite.close(); } catch (error) { cleanupError = error; }
  }
  if (sessionDir) {
    if (!path.resolve(sessionDir).startsWith(path.resolve(tmpRoot) + path.sep)) cleanupError = new Error('Refusing to remove files outside E:\\computerstudy\\tmp.');
    else {
      try { await rm(sessionDir, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }); } catch (error) { cleanupError = error; }
    }
  }
  if (!tmpRootExisted) {
    try { if ((await readdir(tmpRoot)).length === 0) await rmdir(tmpRoot); } catch { /* Keep unrelated files. */ }
  }
  console.log(JSON.stringify({ cleanup: { phase, browserClosed: !processAlive(edge), isolatedProfileRemoved: sessionDir ? !existsSync(sessionDir) : true, preexistingTmpPreserved: tmpRootExisted, edgeTermination } }));
}

if (cleanupError) throw cleanupError;
