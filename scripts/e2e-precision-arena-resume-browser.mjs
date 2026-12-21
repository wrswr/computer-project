import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer as createTcpServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';
import { createComputerState } from '../src/simulation/engine.ts';

let webOrigin = process.env.PCWORLD_BROWSER_TEST_WEB ?? 'http://127.0.0.1:5174';
let previewServer;
const browserPath = [
  process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
  process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
  process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Google', 'Chrome', 'Application', 'chrome.exe'),
  process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'Google', 'Chrome', 'Application', 'chrome.exe'),
].filter(Boolean).find(existsSync);
if (!browserPath) throw new Error('Chrome or Microsoft Edge is required for the isolated arena resume check.');

let browserProcess;
let devtools;
let profile;
let cleanupError;
const checks = [];
const browserErrors = [];
const networkFailures = [];
let evidenceDirectory;
const uiOnly = process.argv.includes('--ui-only');
const motionProbe = process.argv.includes('--motion-probe');
const noScreenshots = process.argv.includes('--no-screenshots');
const visualProof = process.argv.includes('--visual-proof');
const sceneProbe = process.argv.includes('--scene-probe');

async function reserveLoopbackPort() {
  const listener = createTcpServer();
  await new Promise((resolve, reject) => {
    listener.once('error', reject);
    listener.listen(0, '127.0.0.1', resolve);
  });
  const address = listener.address();
  if (!address || typeof address === 'string') throw new Error('Could not allocate a browser debugging port.');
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
    if (message.method === 'Network.loadingFailed') networkFailures.push(message.params);
    if (message.method === 'Network.responseReceived' && message.params.response.status >= 400) {
      networkFailures.push({ url: message.params.response.url, status: message.params.response.status });
    }
    if (message.method === 'Runtime.exceptionThrown') browserErrors.push(message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text);
    if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
      browserErrors.push(message.params.args.map((arg) => arg.description ?? arg.value ?? '').join(' '));
    }
    if (!pending.has(message.id)) return;
    const { resolve, reject } = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) reject(new Error(message.error.message));
    else resolve(message.result);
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
  const response = await devtools.command('Runtime.evaluate', {
    expression, returnByValue: true, awaitPromise: true, userGesture: true,
  });
  if (response.exceptionDetails) throw new Error(response.exceptionDetails.text);
  return response.result?.value;
}

async function installSfxProbe() {
  await evaluate(`(() => {
    window.__pcwSfxStarted = 0;
    const originalCreate = window.AudioContext.prototype.createOscillator;
    window.AudioContext.prototype.createOscillator = function () {
      const oscillator = originalCreate.call(this);
      const originalStart = oscillator.start.bind(oscillator);
      oscillator.start = (...args) => { window.__pcwSfxStarted += 1; return originalStart(...args); };
      return oscillator;
    };
  })()`);
}

async function waitFor(expression, predicate, label, timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs;
  let value;
  while (Date.now() < deadline) {
    try { value = await evaluate(expression); }
    catch (error) {
      if (!/Inspected target navigated or closed|Execution context was destroyed|Cannot find context/i.test(error.message)) throw error;
      await new Promise((resolve) => setTimeout(resolve, 150));
      continue;
    }
    if (predicate(value)) return value;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  const tail = await evaluate("JSON.stringify({ text: document.body?.innerText.slice(-600), stage: document.querySelector('.arena-stage-shell')?.outerHTML.slice(0,2500), recovery: document.querySelector('.save-load-recovery')?.innerText, storageTrace: window.__pcwStorageTrace, scripts: [...document.scripts].map(s => s.src), resources: performance.getEntriesByType('resource').slice(-12).map(r => ({name:r.name, duration:r.duration})), navEnabled: Boolean(document.querySelector('nav.game-mode-nav button:not(:disabled)')), ready: document.readyState, url: location.href })").catch(() => '');
  throw new Error(label + ' timed out; last state: ' + JSON.stringify(value) + '; page tail: ' + JSON.stringify(tail) + '; network failures: ' + JSON.stringify(networkFailures));
}

async function reloadGame() {
  await devtools.command('Page.bringToFront');
  // Release the previous document's WebGL and IndexedDB resources before
  // opening the same origin again in headless Chromium.
  await devtools.command('Page.navigate', { url: 'about:blank' });
  await waitFor('location.href', (url) => url === 'about:blank', 'the previous game document closes');
  await devtools.command('Page.navigate', { url: webOrigin + '/' });
}

async function click(selector, label, text = '') {
  const target = await evaluate(`(() => {
    const button = [...document.querySelectorAll(${JSON.stringify(selector)})]
      .find((item) => !item.disabled && (
        item.textContent.includes(${JSON.stringify(text)}) ||
        item.getAttribute('aria-label')?.includes(${JSON.stringify(text)})
      ));
    if (!button) return null;
    button.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
    const rect = button.getBoundingClientRect();
    const x = rect.x + rect.width / 2;
    const y = rect.y + rect.height / 2;
    const hit = document.elementFromPoint(x, y);
    return rect.width > 0 && rect.height > 0 ? { x, y, hit: Boolean(hit && button.contains(hit)), left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, viewportWidth: window.innerWidth, viewportHeight: window.innerHeight } : null;
  })()`);
  assert.ok(target, 'button unavailable or not visible: ' + label);
  assert.ok(target.hit, 'mouse target is obscured: ' + label + ' ' + JSON.stringify(target));
  assert.ok(target.left >= -1 && target.right <= target.viewportWidth + 1 && target.top >= -1 && target.bottom <= target.viewportHeight + 1, 'mouse target must be inside the visible viewport: ' + label + ' ' + JSON.stringify(target));
  await devtools.command('Input.dispatchMouseEvent', { type: 'mouseMoved', x: target.x, y: target.y });
  await devtools.command('Input.dispatchMouseEvent', { type: 'mousePressed', x: target.x, y: target.y, button: 'left', clickCount: 1 });
  await devtools.command('Input.dispatchMouseEvent', { type: 'mouseReleased', x: target.x, y: target.y, button: 'left', clickCount: 1 });
}

async function pressKey(key) {
  const keyCodes = { Tab: 9, Enter: 13 };
  const windowsVirtualKeyCode = keyCodes[key];
  assert.ok(windowsVirtualKeyCode, 'unsupported browser test key: ' + key);
  const text = key === 'Enter' ? '\r' : undefined;
  const event = { key, code: key, windowsVirtualKeyCode, nativeVirtualKeyCode: windowsVirtualKeyCode, ...(text ? { text, unmodifiedText: text } : {}) };
  await devtools.command('Input.dispatchKeyEvent', { type: 'keyDown', ...event });
  await devtools.command('Input.dispatchKeyEvent', { type: 'keyUp', ...event });
}

async function pickArenaCooling() {
  // Chromium can temporarily fail to create a WebGL context after navigation.
  // Exercise the same explicit scene retry offered to players, while still
  // requiring a real projected target and a successful canvas hit below.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const state = await evaluate(`(() => {
      const stage = document.querySelector('.arena-stage-shell');
      if (stage?.querySelector('canvas')?.dataset.arenaTargets) return 'ready';
      if (stage?.querySelector('.game-scene-fallback button')) return 'retry';
      return 'loading';
    })()`);
    if (state === 'ready') break;
    if (state === 'retry') {
      await new Promise((resolve) => setTimeout(resolve, 750 * (attempt + 1)));
      await evaluate(`document.querySelector('.arena-stage-shell .game-scene-fallback button')?.click()`);
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  await waitFor("Boolean(document.querySelector('.arena-stage-shell canvas')?.dataset.arenaTargets)", Boolean, 'the arena camera finishes projecting the interactive targets');
  const bounds = await evaluate(`(() => {
    const canvas = document.querySelector('.arena-stage-shell canvas');
    if (!canvas) return null;
    canvas.scrollIntoView({ block: 'center', behavior: 'instant' });
    const r = canvas.getBoundingClientRect();
    return { left: r.left, top: r.top, width: r.width, height: r.height, target: JSON.parse(canvas.dataset.arenaTargets ?? '{}').cooling };
  })()`);
  assert.ok(bounds?.width && bounds?.height, 'arena canvas is available');
  const { left, top, width, height, target } = bounds;
  assert.ok(target, 'the scene camera has projected the cooling target');
  const x = left + (target.x + 1) * width / 2;
  const y = top + (1 - target.y) * height / 2;
  assert.equal(await evaluate(`document.elementFromPoint(${x}, ${y})?.tagName`), 'CANVAS', 'cooling target is unobstructed');
  await devtools.command('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await devtools.command('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await devtools.command('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  await waitFor("document.querySelector('.arena-action-grid select')?.value", (value) => value === 'cooling', '3D cooling target selects the matching tool component');
}

async function tabUntil(selector, label, maxTabs = 20) {
  for (let index = 0; index <= maxTabs; index += 1) {
    if (await evaluate(`document.activeElement?.matches(${JSON.stringify(selector)}) ?? false`)) return index;
    await pressKey('Tab');
  }
  const focused = await evaluate("document.activeElement?.outerHTML?.slice(0, 220) ?? 'no active element'");
  throw new Error('Keyboard could not focus ' + label + '; last focus=' + focused);
}

async function captureScreenshot(name) {
  if (!evidenceDirectory || uiOnly || motionProbe || noScreenshots) return null;
  if (visualProof && name !== 'scene-selection') return null;
  await mkdir(evidenceDirectory, { recursive: true });
  if (visualProof) {
    const data = await waitFor('window.__pcwCanvasCapture ?? null', (value) => typeof value === 'string' && value.startsWith('data:image/png;base64,'), 'the selected WebGL scene is captured');
    const filePath = path.join(evidenceDirectory, name + '-canvas.png');
    await writeFile(filePath, Buffer.from(data.split(',')[1], 'base64'));
    return filePath;
  }
  let timeout;
  const screenshot = await Promise.race([
    devtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true, captureBeyondViewport: false }),
    new Promise((_, reject) => { timeout = setTimeout(() => reject(new Error('Screenshot timed out: ' + name)), 30_000); }),
  ]).finally(() => clearTimeout(timeout));
  const filePath = path.join(evidenceDirectory, name + '.png');
  await writeFile(filePath, Buffer.from(screenshot.data, 'base64'));
  return filePath;
}

async function readArenaCheckpoint() {
  return evaluate(`(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('pc-world');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      return await new Promise((resolve, reject) => {
      const tx = db.transaction('player-progress', 'readonly');
      const request = tx.objectStore('player-progress').get('local-player');
        tx.oncomplete = () => {
          const checkpoint = request.result?.precisionArenaCheckpoint;
          resolve(checkpoint ? {
          scenarioId: checkpoint.scenarioId,
          targetPercent: checkpoint.targetPercent,
          seed: checkpoint.seed,
          actions: checkpoint.actions?.length ?? 0,
          prediction: checkpoint.prediction,
          locked: checkpoint.predictionLocked,
          fingerprint: checkpoint.computerFingerprint,
          } : null);
        };
        tx.onerror = () => reject(tx.error ?? request.error);
        tx.onabort = () => reject(tx.error ?? new Error('arena checkpoint read aborted'));
      });
    } finally {
      db.close();
    }
  })()`);
}

async function readSharedComputerSnapshot() {
  return evaluate(`(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('pc-world');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction('player-progress', 'readonly');
        const request = tx.objectStore('player-progress').get('local-player');
        tx.oncomplete = () => resolve(request.result?.sharedComputer ?? null);
        tx.onerror = () => reject(tx.error ?? request.error);
        tx.onabort = () => reject(tx.error ?? new Error('shared computer read aborted'));
      });
    } finally {
      db.close();
    }
  })()`);
}

async function seedInitialProgressFixture() {
  const sharedComputer = createComputerState(51029, 'game-1080p');
  const seeded = await evaluate(`(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('pc-world');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const tx = db.transaction('player-progress', 'readwrite');
    tx.objectStore('player-progress').put({
      schemaVersion: 26,
      lastCaseId: 'PC-014',
      completedCaseIds: [],
      bestScores: {},
      completionCounts: {},
      sharedComputer: ${JSON.stringify(sharedComputer)},
    }, 'local-player');
    await new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error('local progress seed was aborted'));
    });
    db.close();
    return true;
  })()`);
  assert.equal(seeded, true, 'the isolated new-player profile persists its canonical campaign baseline');
  return sharedComputer;
}

async function waitForSharedComputerSnapshot() {
  const deadline = Date.now() + 20_000;
  let snapshot;
  while (Date.now() < deadline) {
    snapshot = await readSharedComputerSnapshot();
    if (snapshot) return snapshot;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('the adventure world did not initialize the shared computer snapshot');
}

async function waitForArenaCheckpoint(predicate, label) {
  const deadline = Date.now() + 20_000;
  let checkpoint;
  while (Date.now() < deadline) {
    checkpoint = await readArenaCheckpoint();
    if (predicate(checkpoint)) return checkpoint;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(label + ' timed out; last checkpoint: ' + JSON.stringify(checkpoint));
}

async function readArenaChallenge() {
  return evaluate(`(() => {
    const selects = [...document.querySelectorAll('.arena-select-row select')];
    const seedText = document.querySelector('.arena-stage-contract span')?.textContent ?? '';
    return {
      scenarioId: selects[0]?.value,
      targetPercent: Number(selects[1]?.value),
      seed: Number(seedText.split('seed').at(-1)?.trim()),
    };
  })()`);
}

async function startBrowser() {
  const port = await reserveLoopbackPort();
  profile = await mkdtemp(path.join(path.resolve(os.tmpdir()), 'pcw-arena-resume-'));
  browserProcess = spawn(browserPath, [
    '--headless=new', ...(browserPath.toLowerCase().includes('msedge.exe') ? ['--edge-skip-compat-layer-relaunch'] : []),
    '--no-first-run', '--disable-extensions', '--disable-background-mode',
    ...(uiOnly ? ['--disable-webgl'] : ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader']),
    '--disable-breakpad', '--disable-crash-reporter', '--disable-features=Crashpad',
    '--remote-debugging-port=' + port,
    '--user-data-dir=' + profile,
    'about:blank',
  ], { windowsHide: true, stdio: 'ignore' });
  for (let attempt = 0; attempt < 600; attempt += 1) {
    if (browserProcess.exitCode !== null) throw new Error('Isolated browser exited before its debugging endpoint was ready.');
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/list`);
      if (response.ok) {
        const targets = await response.json();
        const target = targets.find((item) => item.type === 'page' && item.webSocketDebuggerUrl);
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

try {
  if (process.argv.includes('--isolated-preview')) {
    const { preview } = await import('vite');
    previewServer = await preview({ configFile: false, preview: { host: '127.0.0.1', port: 0, strictPort: true } });
    const address = previewServer.httpServer.address();
    assert.ok(address && typeof address !== 'string', 'isolated preview must bind a loopback port');
    webOrigin = 'http://127.0.0.1:' + address.port;
  }
  const health = await fetch(webOrigin, { signal: AbortSignal.timeout(5_000) });
  assert.equal(health.ok, true, 'local game page is unavailable');
  await startBrowser();
  await devtools.command('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  if (visualProof) {
    await devtools.command('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
      for (const context of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) {
        if (!context) continue;
        for (const method of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
          const original = context.prototype[method];
          if (!original) continue;
          context.prototype[method] = function (...args) {
            const result = original.apply(this, args);
            const canvas = this.canvas;
            if (window.__pcwCaptureRequested && canvas instanceof HTMLCanvasElement && canvas.closest('.arena-stage-shell')) {
              window.__pcwCaptureRequested = false;
              queueMicrotask(() => { window.__pcwCanvasCapture = canvas.toDataURL('image/png'); });
            }
            return result;
          };
        }
      }
    })()` });
  }
  if (process.argv.includes('--trace-storage')) {
    await devtools.command('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
      const trace = window.__pcwStorageTrace = [];
      const open = IDBFactory.prototype.open;
      IDBFactory.prototype.open = function (...args) {
        const request = open.apply(this, args);
        trace.push('open ' + args.join('/'));
        for (const event of ['success', 'error', 'blocked', 'upgradeneeded']) request.addEventListener(event, () => trace.push('open ' + event));
        return request;
      };
      const transaction = IDBDatabase.prototype.transaction;
      IDBDatabase.prototype.transaction = function (...args) {
        const tx = transaction.apply(this, args);
        const label = 'transaction ' + String(args[0]);
        trace.push(label);
        for (const event of ['complete', 'abort', 'error']) tx.addEventListener(event, () => trace.push(label + ' ' + event));
        return tx;
      };
    })()` });
  }
  if (process.argv.includes('--reduced-motion')) {
    await devtools.command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  }
  if (motionProbe) {
    await devtools.command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await devtools.command('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
      window.__pcwDrawCalls = 0;
      for (const context of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) {
        if (!context) continue;
        for (const method of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
          const original = context.prototype[method];
          if (!original) continue;
          context.prototype[method] = function (...args) { window.__pcwDrawCalls++; return original.apply(this, args); };
        }
      }
    })()` });
  }
  await devtools.command('Page.navigate', { url: webOrigin + '/' });
  await waitFor(
    "Boolean(document.querySelector('nav.game-mode-nav button[aria-label=\"硬件防线\"]:not(:disabled)'))",
    Boolean,
    'the game profile finishes loading',
  );
  const seededCampaignComputer = await seedInitialProgressFixture();
  const sharedComputerBeforeArena = await waitForSharedComputerSnapshot();
  assert.deepEqual(sharedComputerBeforeArena, seededCampaignComputer, 'the isolated profile starts from the canonical new-game campaign computer');
  checks.push('fresh-profile fixture stores the canonical new-game shared computer before entering the isolated arena');
  await click('nav.game-mode-nav button[aria-label="性能擂台"]', 'open the precision arena', '性能擂台');
  await waitFor(
    "({ title: document.querySelector('#arena-title')?.textContent.trim(), scenario: document.querySelector('.arena-symptom strong')?.textContent.trim() })",
    (value) => value?.title === '性能擂台' && Boolean(value.scenario),
    'the precision arena opens on its practice challenge',
  );
  if (previewServer) {
    await waitFor("[...document.querySelectorAll('.arena-standings-card')].map((card) => card.innerText).join('\\n')", (value) => value.includes('榜单暂时未连接'), 'a missing API reports leaderboard unavailability without crashing the arena');
    checks.push('isolated preview treats a non-JSON leaderboard response as unavailable and keeps the arena playable');
  }
  if (motionProbe) {
    await waitFor('window.__pcwDrawCalls', (value) => value > 0, 'the arena renders actual WebGL geometry');
    await new Promise((resolve) => setTimeout(resolve, 1500));
    const before = await evaluate('window.__pcwDrawCalls');
    await new Promise((resolve) => setTimeout(resolve, 1500));
    const after = await evaluate('window.__pcwDrawCalls');
    assert.equal(after, before, 'reduced-motion arena stops drawing while idle');
    checks.push('reduced-motion arena renders real geometry then stops drawing while idle');
    await click('.arena-answer-row button', 'select the cooling diagnosis', '散热');
    await click('.arena-card .secondary-button', 'lock the cooling diagnosis', '锁定预测');
    await waitFor("document.querySelector('.arena-locked')?.textContent", (value) => value?.includes('散热'), 'the prediction locks');
    await waitFor('window.__pcwDrawCalls', (value) => value > after, 'the arena redraws when the prediction changes');
    checks.push('reduced-motion arena redraws when the prediction lock changes');
  }
  if (sceneProbe) {
    await new Promise((resolve) => setTimeout(resolve, 5000));
    console.log('Scene probe:', await evaluate("document.querySelector('.arena-stage-shell')?.outerHTML.slice(0,3500)"));
  }
  if (!motionProbe && !sceneProbe) {
  await installSfxProbe();
  const initialHud = await waitFor(
    "({ progress: document.querySelector('.arena-objective-track')?.getAttribute('aria-valuenow'), remaining: document.querySelector('.arena-action-budget')?.getAttribute('aria-valuenow'), max: document.querySelector('.arena-action-budget')?.getAttribute('aria-valuemax'), pips: document.querySelectorAll('.arena-action-pip').length })",
    (value) => value?.progress !== undefined && value?.remaining !== undefined && value?.max !== undefined && Number(value.pips) > 0,
    'the battle HUD exposes objective progress and action budget',
  );
  assert.equal(Number(initialHud.remaining), Number(initialHud.max), 'the round begins with its full action budget');
  const mobileHudChecks = [];
  // Mobile layout remains available as a separate check. The PC release
  // walkthrough keeps the WebGL canvas at a stable desktop size.
  for (const width of process.argv.includes('--mobile-layout') ? [390, 320] : []) {
    await devtools.command('Emulation.setDeviceMetricsOverride', { width, height: 844, deviceScaleFactor: 1, mobile: true });
    const layout = await waitFor(
      "(() => { const stage = document.querySelector('.arena-stage-shell')?.getBoundingClientRect(); const hud = document.querySelector('.arena-stage-hud')?.getBoundingClientRect(); const top = document.querySelector('.arena-stage-topline')?.getBoundingClientRect(); const contract = document.querySelector('.arena-stage-contract')?.getBoundingClientRect(); const overlaps = (a,b) => a && b && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top; return { width: window.innerWidth, overflow: document.documentElement.scrollWidth > window.innerWidth, contained: Boolean(stage && hud && hud.left >= stage.left && hud.right <= stage.right), overlapsTop: overlaps(hud,top), overlapsContract: overlaps(hud,contract), actionLabel: document.querySelector('.arena-action-budget')?.getAttribute('aria-valuetext') }; })()",
      (value) => value?.width === width && value.actionLabel?.includes('剩余'),
      'the battle HUD responds at ' + width + ' px',
    );
    assert.equal(layout.overflow, false, width + ' px arena HUD must not introduce horizontal overflow');
    assert.equal(layout.contained, true, width + ' px arena HUD must remain inside the battle stage');
    assert.equal(layout.overlapsTop, false, width + ' px arena HUD must not cover the stage title');
    assert.equal(layout.overlapsContract, false, width + ' px arena HUD must not cover the objective contract');
    mobileHudChecks.push(width);
  }
  if (mobileHudChecks.length) await devtools.command('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  const desktopLayout = await evaluate("(() => { const rect = (element) => { const box = element?.getBoundingClientRect(); return box ? { left: box.left, right: box.right, top: box.top, bottom: box.bottom, width: box.width, height: box.height } : null; }; const stage = rect(document.querySelector('.arena-stage-shell')); const hud = rect(document.querySelector('.arena-stage-hud')); const contract = rect(document.querySelector('.arena-stage-contract')); const answers = [...document.querySelectorAll('.arena-answer-row button')].map((item) => rect(item)); const controls = [...document.querySelectorAll('.arena-action-grid button, .arena-submit')].map((item) => rect(item)); return { viewport: window.innerWidth, clientWidth: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth, stage, hud, contract, answers, controls }; })()");
  assert.equal(desktopLayout.viewport, 1440, 'the PC arena walkthrough uses a 1440px CSS viewport');
  assert.ok(desktopLayout.scrollWidth <= desktopLayout.clientWidth + 1, 'desktop arena must not overflow horizontally');
  assert.ok(desktopLayout.stage && desktopLayout.hud && desktopLayout.contract, 'the 2.5D arena and its gameplay HUD must be rendered');
  assert.ok(desktopLayout.hud.right < desktopLayout.contract.left || desktopLayout.contract.right < desktopLayout.hud.left || desktopLayout.hud.bottom < desktopLayout.contract.top || desktopLayout.contract.bottom < desktopLayout.hud.top, 'the 2.5D objective HUD and contract card must not overlap');
  assert.ok(desktopLayout.answers.length > 0 && desktopLayout.answers.every((item) => item.height >= 44), 'desktop diagnosis controls must remain at least 44px high');
  assert.ok(desktopLayout.controls.length > 0 && desktopLayout.controls.every((item) => item.height >= 44), 'all desktop round controls must remain at least 44px high: ' + JSON.stringify(desktopLayout.controls));
  const evidenceStamp = new Date().toISOString();
  evidenceDirectory = path.resolve('docs/evidence', evidenceStamp.slice(0, 10), 'precision-arena-pc-' + evidenceStamp.replace(/[:.]/g, '-'));
  await evaluate('window.scrollTo(0, 0)');
  await captureScreenshot('practice-arena');
  checks.push('battle HUD exposes accessible progress and action budget');
  if (mobileHudChecks.length) checks.push('390/320 px HUD layouts stay inside the scene without overlap or horizontal scroll');
  checks.push('1440×900 PC arena has no horizontal overflow or HUD overlap; diagnosis and round controls meet 44px minimum height: ' + JSON.stringify({ documentWidth: desktopLayout.scrollWidth, clientWidth: desktopLayout.clientWidth, answerButtons: desktopLayout.answers.map((item) => item.height), controls: desktopLayout.controls.map((item) => item.height) }));
  checks.push('1440×900 PC route and all arena actions use browser mouse input, not DOM-triggered button clicks');
  await click('.arena-answer-row button', 'select a practice diagnosis', '散热');
  const lockTabs = await tabUntil('.arena-card .secondary-button', 'the prediction lock control');
  assert.ok(lockTabs > 0 && lockTabs <= 20, 'Tab reaches the prediction lock through the full keyboard focus order; tab count=' + lockTabs);
  const beforeLockCue = await evaluate('window.__pcwSfxStarted');
  await pressKey('Enter');
  await waitFor("document.querySelector('.arena-locked')?.textContent.trim() ?? ''", (value) => value.includes('散热'), 'keyboard Enter locks the selected diagnosis');
  await waitFor('window.__pcwSfxStarted', (count) => count >= beforeLockCue + 1, 'locking the diagnosis schedules a quiet UI cue');
  checks.push('keyboard focus reached the prediction lock after ' + lockTabs + ' Tab key(s), and Enter locked the selected root-cause prediction');
  await captureScreenshot('diagnosis-locked');
  const tacticInputs = await evaluate(`(async () => {
    const select = document.querySelector('.arena-adjustment select');
    const input = document.querySelector('.arena-adjustment input');
    const values = [];
    for (const option of select.options) {
      select.value = option.value;
      select.dispatchEvent(new Event('change', { bubbles: true }));
      await new Promise((resolve) => setTimeout(resolve, 30));
      values.push({ name: select.value, value: Number(input.value), min: Number(input.min), max: Number(input.max),
        enabled: !document.querySelector('.arena-adjustment button').disabled });
    }
    select.value = 'fan-curve';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    return values;
  })()`);
  assert.equal(tacticInputs.length, 6);
  assert.ok(tacticInputs.every(({ value, min, max, enabled }) => value >= min && value <= max && enabled),
    'each tactic selection supplies an applicable value within simulation bounds: ' + JSON.stringify(tacticInputs));
  const invalidTactic = await evaluate(`(async () => {
    const input = document.querySelector('.arena-adjustment input');
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setValue.call(input, '101');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 50));
    const invalid = { disabled: document.querySelector('.arena-adjustment button').disabled, aria: input.getAttribute('aria-invalid') };
    setValue.call(input, '');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 50));
    const empty = document.querySelector('.arena-adjustment button').disabled;
    setValue.call(input, '90');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    return { invalid, empty };
  })()`);
  assert.deepEqual(invalidTactic, { invalid: { disabled: true, aria: 'true' }, empty: true }, 'out-of-range and empty tactics cannot be applied');
  checks.push('all six tactic selectors initialize a valid value and expose the simulation bounds without consuming an action');
  const beforeRepairCue = await evaluate('window.__pcwSfxStarted');
  if (visualProof) await evaluate('window.__pcwCaptureRequested = true');
  await pickArenaCooling();
  checks.push('after locking the prediction, a real mouse click on the 3D cooling platform selects cooling on the battle console without consuming an action');
  await captureScreenshot('scene-selection');
  if (!visualProof) {
  await click('.arena-action-grid button', 'repair the diagnosed cooling system', '维修');
  await waitFor('window.__pcwSfxStarted', (count) => count >= beforeRepairCue + 3, 'the repair action schedules its short confirmation melody');
  const progressedHud = await waitFor(
    "({ progress: Number(document.querySelector('.arena-objective-track')?.getAttribute('aria-valuenow')), remaining: Number(document.querySelector('.arena-action-budget')?.getAttribute('aria-valuenow')) })",
    (value) => Number.isFinite(value?.progress) && value.remaining === Number(initialHud.max) - 1,
    'the battle HUD updates after one repair action',
  );
  assert.ok(progressedHud.progress > 0, 'repair progress must advance toward the round target');
  const savedCheckpoint = await waitForArenaCheckpoint(
    (checkpoint) => checkpoint?.actions === 1 && checkpoint.prediction === '散热' && checkpoint.locked,
    'the locked prediction and repair action are saved in a practice checkpoint',
  );
  const beforeRefresh = await evaluate("({ status: document.querySelector('.arena-save-status')?.textContent.trim(), prediction: document.querySelector('.arena-locked')?.textContent.trim(), actions: document.querySelector('.arena-action-list')?.innerText.trim(), metric: document.querySelector('.arena-kpis')?.innerText })");
  assert.match(beforeRefresh.prediction, /散热/);
  assert.match(beforeRefresh.actions, /维修 散热/);
  await captureScreenshot('repair-in-progress');
  checks.push('the fixed-seed practice scenario, locked diagnosis, action log, and virtual machine state fingerprint are persisted');

  await reloadGame();
  await waitFor(
    "Boolean(document.querySelector('nav.game-mode-nav button[aria-controls=\"game-mode-overflow\"]:not(:disabled)'))",
    Boolean,
    'the game shell reopens after refresh', 45_000,
  );
  await installSfxProbe();
  const afterRefreshMode = await waitFor(
    "({ arena: Boolean(document.querySelector('#arena-title')), available: Boolean(document.querySelector('nav.game-mode-nav button[aria-label=\"性能擂台\"]:not(:disabled)')) })",
    (value) => value?.arena || value?.available,
    'the arena navigation becomes available after refresh',
  );
  if (!afterRefreshMode.arena) await click('nav.game-mode-nav button[aria-label="性能擂台"]', 'reopen the precision arena', '性能擂台');
  await waitFor(
    "({ status: document.querySelector('.arena-save-status')?.textContent.trim(), prediction: document.querySelector('.arena-locked')?.textContent.trim(), actions: document.querySelector('.arena-action-list')?.innerText.trim(), metric: document.querySelector('.arena-kpis')?.innerText })",
    (value) => value?.status?.includes('已恢复练习赛') && value.status.includes('1 次行动') && value.prediction?.includes('散热') && value.actions?.includes('维修 散热') && value.metric === beforeRefresh.metric,
    'the exact practice scenario, locked prediction, repair action, and hardware metrics are restored after refresh',
  );
  const restoredCheckpoint = await readArenaCheckpoint();
  assert.equal(restoredCheckpoint.fingerprint, savedCheckpoint.fingerprint, 'refresh must reconstruct the same deterministic virtual computer state');
  checks.push('reopening the game document restores the same fixed-seed challenge, action history, and deterministic hardware state fingerprint');
  await captureScreenshot('resumed-challenge');

  const beforeVictoryCue = await evaluate('window.__pcwSfxStarted');
  await click('.arena-submit', 'submit the repaired practice round', '结束本轮并复测');
  await waitFor('window.__pcwSfxStarted', (count) => count >= beforeVictoryCue + 3, 'successful arena settlement schedules its victory cue');
  const passedReview = await waitFor(
    "({ title: document.querySelector('.arena-result > strong')?.textContent, checks: [...document.querySelectorAll('.arena-result-check')].map((item) => ({ pass: item.classList.contains('arena-result-check-pass'), text: item.innerText })) })",
    (value) => value?.checks?.length === 4,
    'the successful round shows all four contract checks',
  );
  assert.match(passedReview.title, /段/);
  assert.equal(passedReview.checks.filter((item) => item.pass).length, 4, 'a correct diagnosis and repair should satisfy every review check');
  checks.push('successful settlement shows four passing checks for diagnosis, fault signals, retest, and required evidence');
  checks.push('prediction lock, repair action, and verified victory schedule their short Web Audio cues');
  await captureScreenshot('successful-review');
  assert.deepEqual(await readSharedComputerSnapshot(), sharedComputerBeforeArena, 'an isolated arena challenge must not replace the shared campaign computer');
  checks.push('settling the isolated arena challenge leaves the campaign shared-computer snapshot unchanged');

  await click('.arena-replay-row .primary-button', 'replay the same practice challenge', '再来一局');
  await waitFor("!document.querySelector('.arena-result')", Boolean, 'same-scenario replay starts a fresh round');
  await click('.arena-answer-row button', 'choose an incorrect diagnosis', 'GPU');
  await click('.arena-card .secondary-button', 'lock the intentionally incorrect diagnosis', '锁定预测');
  await pickArenaCooling();
  await click('.arena-action-grid button', 'repair the cooling fault despite the incorrect prediction', '维修');
  await click('.arena-submit', 'submit the intentionally incorrect diagnosis', '结束本轮并复测');
  const failedReview = await waitFor(
    "({ title: document.querySelector('.arena-result > strong')?.textContent, recovery: document.querySelector('.arena-recovery-summary')?.innerText, replay: document.querySelector('.arena-recovery-summary button')?.innerText, checks: [...document.querySelectorAll('.arena-result-check')].map((item) => ({ pass: item.classList.contains('arena-result-check-pass'), text: item.innerText })) })",
    (value) => value?.checks?.length === 4,
    'the failed round shows all four contract checks',
  );
  assert.match(failedReview.title, /性能已恢复.*首判失误/);
  assert.equal(failedReview.checks.filter((item) => !item.pass).length, 1, 'only the incorrect root prediction should fail after the correct repair');
  assert.match(failedReview.checks.find((item) => item.text.includes('根因判断'))?.text ?? '', /你的判断：GPU.*正确根因：散热/);
  assert.match(failedReview.recovery, /维修复测[\s\S]*帧率 120 FPS/);
  assert.match(failedReview.recovery, /GPU → 散热/);
  assert.match(failedReview.recovery, /运行一段时间后频率下降/);
  assert.match(failedReview.replay, /同题再战/);
  checks.push('failed settlement isolates the incorrect root prediction while confirming the repair, retest, and evidence checks passed');
  checks.push('the recovery debrief makes repaired FPS, the wrong GPU-to-cooling prediction, field evidence, and same-scenario replay visible together');
  await captureScreenshot('failed-review');

  await click('.arena-recovery-summary button', 'replay the recovered cooling scenario', '同题再战');
  await waitFor("!document.querySelector('.arena-result')", Boolean, 'same-scenario recovery replay starts a fresh round');
  await click('.arena-answer-row button', 'repeat the intentionally incorrect diagnosis', 'GPU');
  await click('.arena-card .secondary-button', 'lock the repeated incorrect diagnosis', '锁定预测');
  await pickArenaCooling();
  await click('.arena-action-grid button', 'repeat the cooling repair', '维修');
  await click('.arena-submit', 'settle the repeated cooling round', '结束本轮并复测');
  await waitFor("document.querySelector('.arena-recovery-summary button')?.textContent.includes('同题再战')", Boolean, 'same-scenario replay remains available after a repeated recovery round');

  const beforeVariant = await readArenaChallenge();
  await click('.arena-replay-row .secondary-button', 'draw a new practice variant', '随机变式挑战');
  const variant = await waitFor(
    "(() => { const selects = [...document.querySelectorAll('.arena-select-row select')]; const seedText = document.querySelector('.arena-stage-contract span')?.textContent ?? ''; return { scenarioId: selects[0]?.value, targetPercent: Number(selects[1]?.value), seed: Number(seedText.split('seed').at(-1)?.trim()), result: Boolean(document.querySelector('.arena-result')) }; })()",
    (value) => value && !value.result && Number.isSafeInteger(value.seed) &&
      (value.scenarioId !== beforeVariant.scenarioId || value.targetPercent !== beforeVariant.targetPercent),
    'the random practice variant changes the scenario or difficulty',
  );
  assert.notDeepEqual(variant, beforeVariant, 'the random variant must differ from the completed round');
  await click('.arena-answer-row button', 'lock a prediction for the new variant', 'CPU');
  await click('.arena-card .secondary-button', 'lock the new variant prediction', '锁定预测');
  await waitFor("document.querySelector('.arena-locked')?.textContent ?? ''", (value) => value.includes('CPU'), 'the new variant prediction locks');
  const variantCheckpoint = await waitForArenaCheckpoint(
    (checkpoint) => checkpoint?.scenarioId === variant.scenarioId && checkpoint.targetPercent === variant.targetPercent &&
      checkpoint.seed === variant.seed && checkpoint.prediction === 'CPU' && checkpoint.locked,
    'the selected random scenario, difficulty, and seed are saved in the practice checkpoint',
  );
  await reloadGame();
  const variantAfterRefreshMode = await waitFor(
    "({ arena: Boolean(document.querySelector('#arena-title')), available: Boolean(document.querySelector('nav.game-mode-nav button[aria-label=\"性能擂台\"]:not(:disabled)')) })",
    (value) => value?.arena || value?.available,
    'the arena navigation becomes available after the random variant refresh',
    45_000,
  );
  if (!variantAfterRefreshMode.arena) await click('nav.game-mode-nav button[aria-label="性能擂台"]', 'reopen the precision arena after the random variant refresh', '性能擂台');
  const variantAfterRefresh = await waitFor(
    "({ status: document.querySelector('.arena-save-status')?.textContent.trim(), prediction: document.querySelector('.arena-locked')?.textContent.trim(), scenarioId: document.querySelectorAll('.arena-select-row select')[0]?.value, targetPercent: Number(document.querySelectorAll('.arena-select-row select')[1]?.value), seedText: document.querySelector('.arena-stage-contract span')?.textContent ?? '' })",
    (value) => value?.status?.includes('已恢复练习赛') && value.status.includes('0 次行动') && value.prediction?.includes('CPU'),
    'the random practice challenge returns after refresh',
  );
  const restoredSeed = Number(variantAfterRefresh.seedText.split('seed').at(-1)?.trim());
  assert.equal(variantAfterRefresh.scenarioId, variant.scenarioId);
  assert.equal(variantAfterRefresh.targetPercent, variant.targetPercent);
  assert.equal(restoredSeed, variant.seed);
  assert.equal((await readArenaCheckpoint()).fingerprint, variantCheckpoint.fingerprint, 'refresh must restore the random variant initial state exactly');
  checks.push('random practice scenario, target, seed, locked diagnosis, and deterministic machine state survive document reopening');
  }
  }
  const report = { status: 'passed', checks, uiOnly, motionProbe, noScreenshots, visualProof, reducedMotion: process.argv.includes('--reduced-motion'), evidenceDirectory: uiOnly || motionProbe ? null : evidenceDirectory };
  if (report.evidenceDirectory) {
    await mkdir(evidenceDirectory, { recursive: true });
    await writeFile(path.join(evidenceDirectory, 'report.json'), JSON.stringify(report, null, 2) + '\n');
    await writeFile(path.join(evidenceDirectory, 'README.md'), '# 性能擂台 PC 浏览器验收\n\n' +
      '运行 `pnpm e2e:precision-arena-resume-browser --isolated-preview' + (report.reducedMotion ? ' --reduced-motion' : '') + (visualProof ? ' --visual-proof' : '') + '`，需先执行 `pnpm build`。\n\n' +
      checks.map((check) => '- ' + check).join('\n') + '\n\n' + (visualProof ? '本次仅保存选中机台的 WebGL 画布，不包含页面 HUD。' : '截图覆盖机台点选、判断、维修、续玩和结算。') + '隔离预览没有 API。浏览器音频探针仅验证排程，真人听感和实体设备性能仍需验收。\n');
  }
  console.log(JSON.stringify(report, null, 2));
} catch (error) {
  console.error('Arena browser verification failed:', error, 'Completed checks:', checks, 'Browser errors:', browserErrors.slice(-8));
  throw error;
} finally {
  if (devtools?.socket.readyState === WebSocket.OPEN) {
    await Promise.race([devtools.command('Browser.close').catch(() => {}), new Promise((resolve) => setTimeout(resolve, 1500))]);
  }
  if (devtools?.socket.readyState === WebSocket.OPEN) devtools.socket.close();
  if (browserProcess && browserProcess.exitCode === null) {
    browserProcess.kill();
    await Promise.race([
      new Promise((resolve) => browserProcess.once('close', resolve)),
      new Promise((resolve) => setTimeout(resolve, 3_000)),
    ]);
  }
  if (previewServer) {
    const previewHttpServer = previewServer.httpServer;
    const closed = new Promise((resolve) => previewHttpServer.close(resolve));
    previewHttpServer.closeAllConnections?.();
    await closed;
  }
  if (profile) {
    const tempRoot = path.resolve(os.tmpdir());
    if (!profile.startsWith(tempRoot + path.sep)) cleanupError = new Error('Refusing to remove browser profile outside the system temporary directory.');
    else {
      try { await rm(profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }); }
      catch (error) { console.warn('Browser profile cleanup deferred:', profile, error.message); }
    }
  }
}
if (cleanupError) throw cleanupError;
