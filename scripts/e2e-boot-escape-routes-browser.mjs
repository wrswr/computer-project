import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer as createTcpServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';

const webOrigin = process.env.PCWORLD_BROWSER_TEST_WEB ?? 'http://127.0.0.1:5174';
const desktopWalkthrough = process.argv.includes('--desktop');
const visualOnly = process.argv.includes('--visual-only');
const browserPath = [
  process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Google', 'Chrome', 'Application', 'chrome.exe'),
  process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'Google', 'Chrome', 'Application', 'chrome.exe'),
  process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
  process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
].filter(Boolean).find(existsSync);
assert.ok(browserPath, 'Chrome or Microsoft Edge is required for the isolated startup-route walkthrough.');

let edge;
let devtools;
let profile;
let cleanupError;
const browserErrors = [];
const checks = [];
let desktopEvidenceDirectory;

async function reservePort() {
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
  function command(method, params = {}) {
    const id = ++nextId;
    return new Promise((resolve, reject) => { pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params })); });
  }
  return { socket, ready, command };
}

async function evaluate(expression) {
  const response = await devtools.command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
  if (response.exceptionDetails) throw new Error(response.exceptionDetails.exception?.description ?? response.exceptionDetails.text);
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
      if (!/Execution context was destroyed|Cannot find context|Inspected target navigated/i.test(String(error))) throw error;
      await new Promise((resolve) => setTimeout(resolve, 100));
      continue;
    }
    if (predicate(value)) return value;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  const tail = await evaluate("document.body?.innerText.slice(-1100) ?? ''").catch(() => '');
  throw new Error(label + ' timed out; state=' + JSON.stringify(value) + '; page=' + JSON.stringify(tail) + '; browserErrors=' + JSON.stringify(browserErrors.slice(-8)));
}

async function click(selector, label, text = '') {
  if (desktopWalkthrough) {
    const target = await evaluate("(() => { const button = [...document.querySelectorAll(" + JSON.stringify(selector) + ")].find((item) => !item.disabled && (item.textContent.includes(" + JSON.stringify(text) + ") || (item.getAttribute('aria-label') || '').includes(" + JSON.stringify(text) + "))); if (!button) return null; button.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' }); const rect = button.getBoundingClientRect(); return rect.width > 0 && rect.height > 0 ? { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom } : null; })()");
    assert.ok(target, 'button unavailable or not visible: ' + label);
    assert.ok(target.left >= -1 && target.right <= 1441 && target.top >= -1 && target.bottom <= 901, 'mouse target must be inside the 1440×900 viewport: ' + label + ' ' + JSON.stringify(target));
    await devtools.command('Input.dispatchMouseEvent', { type: 'mouseMoved', x: target.x, y: target.y });
    await devtools.command('Input.dispatchMouseEvent', { type: 'mousePressed', x: target.x, y: target.y, button: 'left', clickCount: 1 });
    await devtools.command('Input.dispatchMouseEvent', { type: 'mouseReleased', x: target.x, y: target.y, button: 'left', clickCount: 1 });
    return;
  }
  const expression = "(() => { const button = [...document.querySelectorAll(" + JSON.stringify(selector) + ")].find((item) => !item.disabled && (item.textContent.includes(" + JSON.stringify(text) + ") || (item.getAttribute('aria-label') || '').includes(" + JSON.stringify(text) + "))); if (!button) return false; button.click(); return true; })()";
  assert.equal(await evaluate(expression), true, 'button unavailable: ' + label);
}

async function clickSceneAt(xRatio, yRatio, label) {
  const canvas = await evaluate("(() => { const element = document.querySelector('.boot-scene-wrap canvas'); const rect = element?.getBoundingClientRect(); return rect ? { left: rect.left, top: rect.top, width: rect.width, height: rect.height } : null; })()");
  assert.ok(canvas && canvas.width > 400 && canvas.height > 200, 'scene canvas must be present for direct beacon test');
  const x = canvas.left + canvas.width * xRatio;
  const y = canvas.top + canvas.height * yRatio;
  await devtools.command('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await devtools.command('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await devtools.command('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  checks.push('Direct 3D beacon click: ' + label + ' at ' + Math.round(xRatio * 100) + '% × ' + Math.round(yRatio * 100) + '%.');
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

async function captureDesktopScreenshot(name) {
  if (!desktopWalkthrough) return null;
  await mkdir(desktopEvidenceDirectory, { recursive: true });
  const screenshot = await devtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
  const filePath = path.join(desktopEvidenceDirectory, name + '.png');
  await writeFile(filePath, Buffer.from(screenshot.data, 'base64'));
  return filePath;
}

async function readProgress(project = 'progress') {
  const expression = "(async () => { const db = await new Promise((resolve, reject) => { const request = indexedDB.open('pc-world'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); }); const progress = await new Promise((resolve, reject) => { const request = db.transaction('player-progress', 'readonly').objectStore('player-progress').get('local-player'); request.onsuccess = () => resolve(request.result ?? null); request.onerror = () => reject(request.error); }); db.close(); return progress ? (" + project + ") : null; })()";
  return evaluate(expression);
}

async function readCheckpoint() {
  return readProgress("progress.bootEscapeCheckpoint ? { scenarioId: progress.bootEscapeCheckpoint.scenarioId, actions: progress.bootEscapeCheckpoint.actions } : null");
}

async function waitCheckpointActionCount(count, label) {
  return waitFor("(async () => { const db = await new Promise((resolve, reject) => { const request = indexedDB.open('pc-world'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); }); const progress = await new Promise((resolve, reject) => { const request = db.transaction('player-progress', 'readonly').objectStore('player-progress').get('local-player'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); }); db.close(); return progress?.bootEscapeCheckpoint?.actions?.length ?? 0; })()", (value) => value === count, label);
}

async function fetchPublishedRoutes() {
  const latestResponse = await fetch(webOrigin + '/api/content/latest', { signal: AbortSignal.timeout(15_000), headers: { Accept: 'application/json' }, cache: 'no-store' });
  assert.equal(latestResponse.ok, true, 'published content API is required to derive correct answers');
  const latest = await latestResponse.json();
  const release = latest?.release;
  assert.ok(release && typeof release.content_version === 'string' && release.manifest_json?.contentVersion === release.content_version, 'latest published manifest must be versioned');
  assert.equal(release.manifest_json.simulationVersion, 'pc-world-sim-2', 'published boot routes must use the active simulation rules');
  const worlds = release.manifest_json.worlds.filter((world) => world.type === 'boot-escape');
  assert.equal(worlds.length, 3, 'latest published release must contain exactly three startup routes');
  const routes = await Promise.all(worlds.map(async (world) => {
    const response = await fetch(webOrigin + '/api/content/' + encodeURIComponent(release.content_version) + '/worlds/' + encodeURIComponent(world.id), { signal: AbortSignal.timeout(15_000), headers: { Accept: 'application/json' }, cache: 'no-store' });
    assert.equal(response.ok, true, 'published route document unavailable: ' + world.id);
    const body = await response.json();
    assert.equal(body.contentVersion, release.content_version);
    assert.equal(body.worldId, world.id);
    assert.equal(body.contentHash, world.sha256, 'published route document hash must match the current manifest');
    const scenario = body.document?.scenario;
    assert.equal(body.document?.worldId, world.id);
    assert.ok(scenario && 'boot-' + scenario.id === world.id, 'published document must parse as the referenced boot route');
    assert.equal(scenario.steps?.length, 6, scenario.id + ' must contain six startup stages');
    for (const step of scenario.steps) {
      assert.ok(step.options.some((option) => option.id === step.correctOptionId), step.id + ' correctOptionId must point to a published option');
    }
    return { ...scenario, contentVersion: release.content_version };
  }));
  return { version: release.content_version, routes };
}

async function startEdge() {
  const port = await reservePort();
  profile = await mkdtemp(path.join(path.resolve(os.tmpdir()), 'pcw-boot-routes-'));
  edge = spawn(browserPath, [
    '--headless=new', '--no-first-run', '--disable-extensions', '--disable-background-mode',
    '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader',
    '--disable-breakpad', '--disable-crash-reporter', '--disable-features=Crashpad',
    '--remote-debugging-port=' + port, '--user-data-dir=' + profile, 'about:blank',
  ], { windowsHide: true, stdio: 'ignore' });
  for (let attempt = 0; attempt < 300; attempt += 1) {
    if (edge.exitCode !== null) throw new Error('Isolated Edge exited before DevTools was ready.');
    try {
      const response = await fetch('http://127.0.0.1:' + port + '/json/list');
      if (response.ok) {
        const targets = await response.json();
        const target = targets.find((item) => item.type === 'page' && item.webSocketDebuggerUrl);
        if (target) {
          devtools = connectDevTools(target.webSocketDebuggerUrl.replace('localhost', '127.0.0.1'));
          await devtools.ready;
          await devtools.command('Runtime.enable');
          await devtools.command('Page.enable');
          return;
        }
      }
    } catch { /* Edge is still starting. */ }
    await new Promise((resolve) => setTimeout(resolve, 60));
  }
  throw new Error('Isolated Edge DevTools endpoint did not become ready.');
}

async function reloadDocument() {
  const previousTime = await evaluate('performance.timeOrigin');
  await devtools.command('Page.reload', { ignoreCache: true });
  await waitFor('performance.timeOrigin', (value) => value !== previousTime, 'new document after reload', 60_000);
}

async function waitGameShell() {
  await waitFor("Boolean(document.querySelector('nav.game-mode-nav button[aria-controls=\"game-mode-overflow\"]:not(:disabled)'))", Boolean, 'game shell loads', 60_000);
}

async function openBootEscape() {
  if (!(await evaluate("Boolean(document.querySelector('.boot-page'))"))) {
    const expanded = await evaluate("document.querySelector('.game-mode-more-toggle')?.getAttribute('aria-expanded') === 'true'");
    if (!expanded) {
      await waitFor("Boolean(document.querySelector('.game-mode-more-toggle:not(:disabled)'))", Boolean, 'more game modes becomes available', 60_000);
      await click('.game-mode-more-toggle', 'open more game modes', '更多');
    }
    const selected = await evaluate("(() => { const item = [...document.querySelectorAll('#game-mode-overflow button')].find((button) => !button.disabled && button.textContent.includes('启动密室')); if (!item) return false; item.click(); return true; })()");
    assert.equal(selected, true, 'startup escape must be available in the expanded game-mode drawer');
  }
  await waitFor("document.querySelectorAll('.boot-route-option').length", (count) => count === 3, 'three startup route cards render', 30_000);
}

async function ensureRoutePanelOpen() {
  const isOpen = await evaluate("document.querySelector('.boot-meta-toggle')?.open === true");
  if (!isOpen) await click('.boot-meta-toggle > summary', 'open the route and save panel', '航线控制台');
}

async function routeUi() {
  return evaluate("({ title: document.querySelector('#boot-title')?.innerText.trim() ?? '', stage: document.querySelector('.boot-puzzle-card h2')?.textContent.trim() ?? '', routes: [...document.querySelectorAll('.boot-route-option')].map((button) => ({ text: button.textContent.trim(), pressed: button.getAttribute('aria-pressed'), disabled: button.disabled })), phaseCount: document.querySelectorAll('.boot-chain-step').length })");
}

async function selectRoute(route) {
  const title = route.title.split(' · ')[0];
  await ensureRoutePanelOpen();
  await click('.boot-route-option', 'select route ' + route.id, title);
  const state = await waitFor("({ title: document.querySelector('#boot-title')?.innerText.trim() ?? '', stage: document.querySelector('.boot-puzzle-card h2')?.textContent.trim() ?? '', selected: [...document.querySelectorAll('.boot-route-option')].find((button) => button.getAttribute('aria-pressed') === 'true')?.textContent.trim() ?? '' })", (value) => value?.title.includes(title) && value.stage === route.steps[0].title && value.selected.includes(title), 'UI selects route ' + route.id);
  return state;
}

async function assertNarrowBootViewport(width, route) {
  await devtools.command('Emulation.setDeviceMetricsOverride', {
    width, height: 900, deviceScaleFactor: 1, mobile: true,
  });
  await selectRoute(route);
  await ensureRoutePanelOpen();
  const layout = await evaluate("(() => { const page = document.querySelector('.boot-page'); const boxes = [...document.querySelectorAll('.boot-route-option')].map((element) => { const rect = element.getBoundingClientRect(); return { left: rect.left, right: rect.right, height: rect.height, clientWidth: element.clientWidth, scrollWidth: element.scrollWidth }; }); const choices = [...document.querySelectorAll('.boot-options button')].map((element) => { const rect = element.getBoundingClientRect(); return { left: rect.left, right: rect.right, height: rect.height, clientWidth: element.clientWidth, scrollWidth: element.scrollWidth }; }); return { viewport: window.innerWidth, pageWidth: page?.clientWidth ?? 0, pageScrollWidth: page?.scrollWidth ?? 0, phaseCount: document.querySelectorAll('.boot-chain-step').length, routeTitle: document.querySelector('#boot-title')?.textContent.trim() ?? '', boxes, choices }; })()");
  assert.equal(layout.viewport, width, 'mobile emulation must use the requested CSS viewport');
  assert.equal(layout.phaseCount, 6, 'all startup phases must remain visible in the narrow layout');
  assert.ok(layout.pageWidth > 0 && layout.pageScrollWidth <= layout.pageWidth + 1, width + 'px startup page must not overflow horizontally');
  assert.ok(layout.boxes.length === 3 && layout.boxes.every((box) => box.left >= -1 && box.right <= width + 1 && box.height >= 44 && box.scrollWidth <= box.clientWidth + 1), width + 'px route cards must fit, wrap their copy, and remain touch-sized: ' + JSON.stringify(layout.boxes));
  assert.ok(layout.choices.length >= 2 && layout.choices.every((box) => box.left >= -1 && box.right <= width + 1 && box.height >= 44 && box.scrollWidth <= box.clientWidth + 1), width + 'px diagnostic answers must fit and remain touch-sized: ' + JSON.stringify(layout.choices));
  assert.ok(layout.routeTitle.includes(route.title.split(' · ')[0]), width + 'px view must still identify the selected route');
  await click('.boot-meta-toggle > summary', 'collapse route and save panel', '航线控制台');
  return layout;
}

async function assertDesktopBootViewport(route) {
  await devtools.command('Emulation.setDeviceMetricsOverride', {
    width: 1440, height: 900, deviceScaleFactor: 1, mobile: false,
  });
  await evaluate('window.scrollTo(0, 0)');
  await selectRoute(route);
  await ensureRoutePanelOpen();
  const routeCards = await evaluate("[...document.querySelectorAll('.boot-route-option')].map((element) => { const rect = element.getBoundingClientRect(); return { left: rect.left, right: rect.right, height: rect.height, clientWidth: element.clientWidth, scrollWidth: element.scrollWidth }; })");
  await click('.boot-meta-toggle > summary', 'collapse route and save panel', '航线控制台');
  const layout = await evaluate("(() => { const page = document.querySelector('.boot-page'); const bounds = (selector) => [...document.querySelectorAll(selector)].map((element) => { const rect = element.getBoundingClientRect(); const style = getComputedStyle(element); return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, width: rect.width, height: rect.height, scrollWidth: element.scrollWidth, clientWidth: element.clientWidth, fontSize: style.fontSize }; }); const chain = document.querySelector('.boot-chain'); const chainRect = chain?.getBoundingClientRect(); return { viewport: window.innerWidth, pageWidth: page?.clientWidth ?? 0, pageScrollWidth: page?.scrollWidth ?? 0, routeCards: bounds('.boot-route-option'), routeDesk: bounds('.boot-route-desk')[0] ?? null, scene: bounds('.boot-scene-wrap')[0] ?? null, canvas: bounds('.boot-scene-wrap canvas')[0] ?? null, puzzle: bounds('.boot-puzzle-card')[0] ?? null, evidence: bounds('.boot-evidence')[0] ?? null, chain: chainRect ? { left: chainRect.left, right: chainRect.right, top: chainRect.top, bottom: chainRect.bottom, width: chainRect.width, count: chain.querySelectorAll('.boot-chain-step').length } : null, options: bounds('.boot-options button'), title: document.querySelector('#boot-title')?.textContent.trim() ?? '' }; })()");
  assert.equal(layout.viewport, 1440, 'desktop emulation must use a 1440px CSS viewport');
  assert.ok(layout.pageWidth > 0 && layout.pageScrollWidth <= layout.pageWidth + 1, '1440px startup page must not overflow horizontally');
  assert.ok(routeCards.length === 3 && routeCards.every((card) => card.left >= -1 && card.right <= 1441 && card.height >= 44 && card.scrollWidth <= card.clientWidth + 1), 'all collapsed route cards can expand and fit without clipped text: ' + JSON.stringify(routeCards));
  assert.ok(layout.chain && layout.chain.count === 6 && layout.chain.left >= -1 && layout.chain.right <= 1441, 'all six startup stages fit in the desktop chain: ' + JSON.stringify(layout.chain));
  assert.ok(layout.options.length >= 2 && layout.options.every((option) => option.left >= -1 && option.right <= 1441 && option.height >= 44 && option.scrollWidth <= option.clientWidth + 1), 'desktop diagnostic answers remain visible and mouse-sized: ' + JSON.stringify(layout.options));
  assert.ok(layout.canvas && layout.canvas.width > 400 && layout.canvas.height > 200, 'desktop 2.5D canvas must have a full-size drawing surface: ' + JSON.stringify(layout.canvas));
  assert.ok(layout.scene && layout.puzzle && layout.evidence && layout.scene.top >= 0 && layout.evidence.bottom <= 900 && layout.options.every((option) => option.bottom <= 900), 'first diagnosis evidence and action remain on the same 1440×900 view without scrolling: ' + JSON.stringify({ scene: layout.scene, puzzle: layout.puzzle, evidence: layout.evidence, options: layout.options }));
  assert.ok(layout.title.includes(route.title.split(' · ')[0]), 'desktop view identifies the selected route');
  return layout;
}

async function assertNotebookBootViewport(route) {
  await devtools.command('Emulation.setDeviceMetricsOverride', {
    width: 1366, height: 768, deviceScaleFactor: 1, mobile: false,
  });
  await evaluate('window.scrollTo(0, 0)');
  const layout = await evaluate("(() => { const rect = (selector) => { const element = document.querySelector(selector); if (!element) return null; const box = element.getBoundingClientRect(); return { left: box.left, right: box.right, top: box.top, bottom: box.bottom, width: box.width, height: box.height }; }; return { viewport: { width: innerWidth, height: innerHeight }, pageWidth: document.querySelector('.boot-page')?.clientWidth ?? 0, pageScrollWidth: document.querySelector('.boot-page')?.scrollWidth ?? 0, scrollY, routePanelOpen: document.querySelector('.boot-meta-toggle')?.open ?? null, scene: rect('.boot-scene-wrap'), rail: rect('.boot-node-rail'), integrity: rect('.boot-integrity-row'), puzzle: rect('.boot-puzzle-card'), evidence: rect('.boot-evidence'), options: [...document.querySelectorAll('.boot-options button')].map((button) => { const box = button.getBoundingClientRect(); return { top: box.top, bottom: box.bottom, height: box.height }; }), routeTitle: document.querySelector('#boot-title')?.textContent.trim() ?? '' }; })()");
  assert.equal(layout.viewport.width, 1366);
  assert.equal(layout.viewport.height, 768);
  assert.equal(layout.routePanelOpen, false, 'notebook first-screen check starts with the route/save drawer collapsed');
  assert.equal(layout.scrollY, 0, 'notebook screenshot captures the actual first screen');
  assert.ok(layout.scene && layout.scene.width > 400 && layout.scene.height >= 300 && layout.rail?.bottom <= 768 && layout.integrity?.bottom <= 768, 'notebook first screen must show the full 2.5D station, all six node buttons, and stability HUD: ' + JSON.stringify({ scene: layout.scene, rail: layout.rail, integrity: layout.integrity }));
  assert.ok(layout.pageWidth > 0 && layout.pageScrollWidth <= layout.pageWidth + 1, '1366×768 notebook startup view must not overflow horizontally');
  assert.ok(layout.scene && layout.puzzle && layout.evidence && layout.evidence.bottom <= 768 && layout.options.length >= 2 && layout.options.every((option) => option.height >= 44 && option.bottom <= 768), 'notebook first screen must show the 2.5D station, live evidence, and mouse-sized actions without scrolling: ' + JSON.stringify(layout));
  assert.ok(layout.routeTitle.includes(route.title.split(' · ')[0]));
  await captureDesktopScreenshot('startup-step-notebook-1366x768');
  await devtools.command('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await evaluate('window.scrollTo(0, 0)');
  return layout;
}
async function inspectCurrentStep(step) {
  const view = await evaluate("({ title: document.querySelector('.boot-puzzle-card h2')?.textContent.trim() ?? '', phase: document.querySelector('.boot-puzzle-top .card-kicker')?.textContent.trim() ?? '', evidence: document.querySelector('.boot-evidence p')?.textContent.trim() ?? '', question: document.querySelector('.boot-puzzle-card h3')?.textContent.trim() ?? '', options: [...document.querySelectorAll('.boot-options button strong')].map((item) => item.textContent.trim()) })");
  assert.equal(view.title, step.title, 'UI stage title must match published route step ' + step.id);
  assert.ok(view.phase.includes(step.phase), 'UI phase label must match published stage ' + step.phase);
  assert.equal(view.evidence, step.evidence, 'UI evidence must match current published content at ' + step.id);
  assert.equal(view.question, step.question, 'UI question must match current published content at ' + step.id);
  assert.deepEqual(view.options, step.options.map((option) => option.label), 'UI options must match published route rules at ' + step.id);
  return view;
}

async function answer(step, correct, routeId) {
  await inspectCurrentStep(step);
  const beforeCue = await evaluate('window.__pcwSfxStarted');
  const option = correct
    ? step.options.find((item) => item.id === step.correctOptionId)
    : step.options.find((item) => item.id !== step.correctOptionId);
  assert.ok(option, step.id + ' needs an answer option');
  await click('.boot-options button', 'choose published option ' + option.id, option.label);
  if (correct) {
    const feedback = await waitFor("({ title: document.querySelector('.boot-feedback strong')?.textContent.trim() ?? '', text: document.querySelector('.boot-feedback span')?.textContent.trim() ?? '' })", (value) => value.title === '故障已排除', 'correct answer is accepted for ' + routeId + '/' + step.id);
    assert.equal(feedback.text, step.explanation, 'success feedback must match published rule explanation');
  } else {
    await waitFor("document.querySelector('.boot-feedback strong')?.textContent.trim() ?? ''", (value) => value === '路径不匹配', 'wrong answer is rejected for ' + routeId + '/' + step.id);
  }
  await waitFor('window.__pcwSfxStarted', (count) => count >= beforeCue + 2, 'answer feedback schedules a ' + (correct ? 'correct' : 'blocked') + ' cue for ' + routeId + '/' + step.id);
}

async function advanceStep(step, route, isFinal) {
  const beforeCue = await evaluate('window.__pcwSfxStarted');
  await click('.boot-actions button.primary-button', 'apply and advance repair for ' + step.id, isFinal ? '接通主控' : '接通下一节点');
  if (isFinal) {
    await waitFor("Boolean(document.querySelector('.boot-complete-card'))", Boolean, route.id + ' completes all six stages');
    await waitFor('window.__pcwSfxStarted', (count) => count >= beforeCue + 3, 'route completion schedules its victory cue');
    return;
  }
  const next = route.steps[route.steps.indexOf(step) + 1];
  await waitFor("document.querySelector('.boot-puzzle-card h2')?.textContent.trim() ?? ''", (title) => title === next.title, route.id + ' advances to ' + next.id);
  await waitFor('window.__pcwSfxStarted', (count) => count >= beforeCue + 3, 'repaired startup stage schedules its cue');
}

async function completeRoute(route, wrongFirst = 0, startIndex = 0) {
  const runStartedAt = Date.now();
  for (let index = startIndex; index < route.steps.length; index += 1) {
    const step = route.steps[index];
    for (let mistake = 0; mistake < (index === 0 ? wrongFirst : 0); mistake += 1) {
      await answer(step, false, route.id);
      const attempt = await evaluate("document.querySelector('.boot-attempts')?.textContent.trim() ?? ''");
      assert.match(attempt, new RegExp('误判 ' + (mistake + 1)));
    }
    await answer(step, true, route.id);
    await advanceStep(step, route, index === route.steps.length - 1);
  }
  const record = await waitFor("(async () => { const db = await new Promise((resolve, reject) => { const request = indexedDB.open('pc-world'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); }); const progress = await new Promise((resolve, reject) => { const request = db.transaction('player-progress', 'readonly').objectStore('player-progress').get('local-player'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); }); db.close(); const runs = progress?.bootEscapeRuns ?? []; return runs.filter((item) => item.scenarioId === " + JSON.stringify(route.id) + " && item.createdAt >= " + runStartedAt + ").sort((a, b) => b.createdAt - a.createdAt)[0] ?? null; })()", Boolean, route.id + ' completion is saved');
  assert.equal(record.score, Math.max(40, 100 - record.wrongAnswers * 7 - record.hintsUsed * 3));
  assert.equal(record.actions.filter((item) => item.kind === 'answer' && item.correct).length, 6, route.id + ' record must include six correct stage repairs');
  if (record.contentVersion !== undefined) {
    assert.equal(record.contentVersion, route.contentVersion, route.id + ' persisted content version');
    assert.equal(record.scenarioSnapshot?.steps?.length, 6, route.id + ' published replay snapshot');
  }
  return record;
}

async function nextRoute() {
  await click('.boot-complete-card button.primary-button', 'restart after completed startup route', '挑战下一条航线');
  await waitFor("Boolean(document.querySelector('.boot-puzzle-card h2')) && [...document.querySelectorAll('.boot-route-option')].every((button) => !button.disabled)", Boolean, 'route board unlocks for another run');
}

try {
  const published = await fetchPublishedRoutes();
  const routes = published.routes;
  const byId = new Map(routes.map((route) => [route.id, route]));
  for (const id of ['blackout-boot', 'silent-override', 'rollback-relay']) assert.ok(byId.has(id), 'published routes include ' + id);
  const route1 = byId.get('blackout-boot');
  const route2 = byId.get('silent-override');
  const route3 = byId.get('rollback-relay');

  const health = await fetch(webOrigin, { signal: AbortSignal.timeout(10_000) });
  assert.equal(health.ok, true, 'local game web is unavailable at ' + webOrigin);
  await startEdge();
  await devtools.command('Page.navigate', { url: webOrigin + '/' });
  await waitGameShell();
  await installSfxProbe();
  await openBootEscape();

  const initialBoard = await routeUi();
  assert.equal(initialBoard.phaseCount, 6, 'route desk displays the six-stage chain');
  assert.ok(initialBoard.routes.every((item) => !item.disabled), 'all routes should be selectable before a run starts');
  if (desktopWalkthrough) {
    desktopEvidenceDirectory = path.resolve('docs/evidence', new Date().toISOString().slice(0, 10), 'boot-escape-pc-' + new Date().toISOString().replace(/[:.]/g, '-'));
    const desktopLayout = await assertDesktopBootViewport(route1);
    await evaluate('window.scrollTo(0, 0)');
    await captureDesktopScreenshot('route-board');
    await selectRoute(route1);
    await ensureRoutePanelOpen();
    await evaluate("document.querySelector('.boot-meta-toggle > summary')?.focus()");
    await pressKey('Tab');
    await pressKey('Tab');
    const keyboardFocus = await evaluate("({ text: document.activeElement?.innerText.trim() ?? '', isRoute: document.activeElement?.classList.contains('boot-route-option') ?? false })");
    assert.equal(keyboardFocus.isRoute, true, 'keyboard Tab from the selected route moves to another route card: ' + JSON.stringify(keyboardFocus));
    assert.ok(keyboardFocus.text.includes(route2.title.split(' · ')[0]), 'Tab must focus the next route, not only keep focus on the active one: ' + JSON.stringify(keyboardFocus));
    await pressKey('Enter');
    await waitFor("document.querySelector('#boot-title')?.innerText.trim() ?? ''", (title) => title.includes(route2.title.split(' · ')[0]), 'keyboard Enter selects the focused startup route');
    await selectRoute(route1);
    await captureDesktopScreenshot('startup-step');
    await clickSceneAt(0.455, 0.47, 'node 03');
    await waitFor("document.querySelector('.boot-puzzle-top .card-kicker')?.textContent ?? ''", (label) => label.includes('节点 03'), 'clicking the third 3D beacon opens its locked signal detail');
    assert.equal(await evaluate("document.querySelector('.boot-puzzle-card h2')?.textContent.trim() ?? ''"), '前序信号尚未接通', 'scene beacon inspection must not skip locked stages');
    await click('.boot-chain-step', 'return to the active POST beacon', 'POST');
    await waitFor("document.querySelector('.boot-puzzle-top .card-kicker')?.textContent ?? ''", (label) => label.includes('节点 01'), 'six-node rail returns to the active stage');
    const notebookLayout = await assertNotebookBootViewport(route1);
    checks.push('1440×900 desktop route board has three readable cards and a six-stage chain; actual mouse clicks select routes, and Tab/Enter selects the next route. Evidence: ' + desktopEvidenceDirectory);
    checks.push('PC first screen measurements: ' + JSON.stringify({ desktop: { scene: desktopLayout.scene, puzzle: desktopLayout.puzzle, evidence: desktopLayout.evidence, stageCount: desktopLayout.chain.count, answerCount: desktopLayout.options.length, documentWidth: desktopLayout.pageScrollWidth }, notebook: notebookLayout }));
  } else {
    const narrow390 = await assertNarrowBootViewport(390, route2);
    assert.ok(narrow390.choices.length > 0);
    const narrow320 = await assertNarrowBootViewport(320, route3);
    assert.ok(narrow320.choices.length > 0);
    await devtools.command('Emulation.clearDeviceMetricsOverride');
    checks.push('At 390px and 320px, alternate routes retain all six stages, route cards and diagnosis choices fit without horizontal overflow, and touch targets remain at least 44px.');
  }
  if (visualOnly) {
    assert.deepEqual(browserErrors, [], 'browser exceptions/errors: ' + browserErrors.join(' | '));
    console.log(JSON.stringify({ status: 'visual-passed', contentVersion: published.version, checks, evidenceDirectory: desktopEvidenceDirectory }, null, 2));
  } else {
  for (const route of routes) {
    await selectRoute(route);
  }
  await selectRoute(route1);
  checks.push('All three current published route cards can be selected in the UI; each exposes its six published stages and evidence.');

  const firstStep = route1.steps[0];
  await inspectCurrentStep(firstStep);
  assert.equal(await evaluate("document.querySelectorAll('.boot-options small').length"), 0, 'answer explanations stay hidden until the player answers or asks for a hint');
  const wrongOptions = firstStep.options.filter((item) => item.id !== firstStep.correctOptionId);
  for (let attempt = 0; attempt < 3; attempt += 1) {
    await click('.boot-options button', 'consume one integrity point with a wrong answer', wrongOptions[attempt % wrongOptions.length].label);
    if (attempt < 2) {
      await waitFor("document.querySelectorAll('.boot-options small').length", (count) => count === firstStep.options.length, 'answer explanations unlock after a diagnosis attempt');
    }
    if (attempt < 2) {
      const state = await waitFor("({ feedback: document.querySelector('.boot-feedback strong')?.textContent.trim() ?? '', attempts: document.querySelector('.boot-attempts')?.textContent.trim() ?? '' })", (value) => value.feedback === '路径不匹配', 'wrong answer ' + (attempt + 1) + ' is recorded');
      assert.match(state.attempts, new RegExp('当前段 ' + (attempt + 1) + '/3'));
    } else {
      await waitFor("({ fail: document.querySelector('.boot-fail-card')?.innerText ?? '', integrity: document.querySelector('.boot-integrity')?.getAttribute('aria-label') ?? '' })", (value) => value.fail.includes('检查点熔断'), 'third wrong answer trips checkpoint protection');
    }
    await waitCheckpointActionCount(attempt + 1, 'failed-route answer is persisted');
  }
  await captureDesktopScreenshot('checkpoint-failed');
  const failedActions = await readCheckpoint();
  assert.equal(failedActions.scenarioId, route1.id);
  assert.equal(failedActions.actions.filter((item) => item.kind === 'answer' && !item.correct).length, 3);
  await click('.boot-fail-card button.primary-button', 'reset the failed startup checkpoint', '复位当前检查点');
  const resetUi = await waitFor("({ title: document.querySelector('.boot-puzzle-card h2')?.textContent.trim() ?? '', attempts: document.querySelector('.boot-attempts')?.textContent.trim() ?? '', status: document.querySelector('.boot-meta-toggle > summary')?.innerText ?? '' })", (value) => value.title === firstStep.title && value.attempts.includes('误判 3') && value.attempts.includes('当前段 0/3'), 'checkpoint reset preserves total mistakes and restores the local stage');
  assert.match(resetUi.status, /进度已保存|自动保存|战术状态已恢复/);
  await waitCheckpointActionCount(4, 'checkpoint retry action is saved');
  await captureDesktopScreenshot('checkpoint-reset');
  await reloadDocument();
  await waitGameShell();
  await installSfxProbe();
  await openBootEscape();
  const restored = await waitFor("({ title: document.querySelector('.boot-puzzle-card h2')?.textContent.trim() ?? '', attempts: document.querySelector('.boot-attempts')?.textContent.trim() ?? '', status: document.querySelector('.boot-meta-toggle > summary')?.innerText ?? '', enabledRoutes: [...document.querySelectorAll('.boot-route-option')].filter((button) => !button.disabled).length })", (value) => value.title === firstStep.title && value.attempts.includes('误判 3') && value.attempts.includes('当前段 0/3') && value.status.includes('战术状态已恢复'), 'refresh restores the reset checkpoint and error count', 40_000);
  assert.equal(restored.enabledRoutes, 0, 'route choice is locked while resuming the active checkpoint');
  checks.push('Three wrong answers tripped the checkpoint fuse; resetting and refreshing restored the same stage with 3 total mistakes and 0 current-stage mistakes.');

  await answer(firstStep, true, route1.id);
  await captureDesktopScreenshot('correct-diagnosis');
  await advanceStep(firstStep, route1, false);
  const firstRouteRun = await completeRoute(route1, 0, 1);
  assert.equal(firstRouteRun.score, 79);
  assert.equal(firstRouteRun.wrongAnswers, 3);
  checks.push('The first route completes all six published stages and retains the 79-point, three-mistake run.');

  await nextRoute();
  await selectRoute(route1);
  const route1Perfect = await completeRoute(route1, 0);
  assert.equal(route1Perfect.wrongAnswers, 0);
  assert.equal(route1Perfect.score, 100);
  let savedRoute1 = await readProgress("({ runs: progress.bootEscapeRuns, completions: progress.bootEscapeCompletions, best: progress.bootEscapeBestScore })");
  let route1Records = savedRoute1.runs.filter((run) => run.scenarioId === route1.id);
  assert.equal(route1Records.length, 2);
  assert.deepEqual(route1Records.map((run) => run.score).sort((a, b) => a - b), [79, 100]);

  await nextRoute();
  await selectRoute(route2);
  const route2Run = await completeRoute(route2, 1);
  assert.equal(route2Run.wrongAnswers, 1);
  assert.equal(route2Run.score, 93);

  await nextRoute();
  await selectRoute(route3);
  const route3Run = await completeRoute(route3, 0);
  assert.equal(route3Run.wrongAnswers, 0);
  assert.equal(route3Run.score, 100);
  checks.push('Route-specific scoring differs as expected: blackout-boot 79/100, silent-override 93, rollback-relay 100.');

  await reloadDocument();
  await waitGameShell();
  await openBootEscape();
  const saved = await readProgress("({ runs: progress.bootEscapeRuns, completions: progress.bootEscapeCompletions, best: progress.bootEscapeBestScore })");
  assert.equal(saved.completions, 4);
  assert.equal(saved.best, 100);
  const expected = [
    { route: route1, count: 2, best: 100 },
    { route: route2, count: 1, best: 93 },
    { route: route3, count: 1, best: 100 },
  ];
  const routeCards = await evaluate("[...document.querySelectorAll('.boot-route-option')].map((button) => ({ text: button.textContent.trim() }))");
  const perRoute = expected.map(({ route, count, best }) => {
    const routeRuns = saved.runs.filter((run) => run.scenarioId === route.id);
    assert.equal(routeRuns.length, count, route.id + ' record count remains route-specific after refresh');
    assert.equal(Math.max(...routeRuns.map((run) => run.score)), best, route.id + ' best score remains route-specific after refresh');
    const card = routeCards.find((item) => item.text.includes(route.title.split(' · ')[0]));
    return { route: route.id, cardText: card?.text ?? '', recordCount: routeRuns.length, scores: routeRuns.map((run) => run.score).sort((a, b) => a - b), best: Math.max(...routeRuns.map((run) => run.score)) };
  });
  for (const result of perRoute) {
    assert.ok(result.cardText.includes('保留记录 ' + result.recordCount + ' 场'));
    assert.ok(result.cardText.includes('最佳 ' + result.best + ' 分'));
  }
  await ensureRoutePanelOpen();
  await captureDesktopScreenshot('saved-route-records');
  await click('.boot-meta-toggle > summary', 'collapse the route archive panel', '航线控制台');
  await click('.boot-node-archive > summary', 'open the startup replay archive', '启动链手册与复盘');
  await click('.boot-replay-row', 'open the latest published route replay', '100');
  const replayUi = await waitFor("({ title: document.querySelector('.boot-replay-detail > div strong')?.textContent.trim() ?? '', actionCount: document.querySelectorAll('.boot-replay-detail ol li').length, summary: document.querySelector('.boot-replay-detail > div small')?.textContent.trim() ?? '' })", (value) => value?.actionCount === 6 && value.title.includes(route3.title.split(' · ')[0]), 'latest 100-point route replay opens with six actions');
  assert.match(replayUi.summary, /6 条操作记录/);
  await evaluate("document.querySelector('.boot-replay-detail')?.scrollIntoView({ block: 'start', behavior: 'instant' })");
  await captureDesktopScreenshot('replay-expanded');
  checks.push('Latest route replay opens from the saved record list and shows all six ordered actions for the 100-point rollback-rescue run.');
  assert.deepEqual(browserErrors, [], 'browser exceptions/errors: ' + browserErrors.join(' | '));
  checks.push('Refresh preserved all route records and each route card displays its own run count and best score.');
  console.log(JSON.stringify({ status: 'passed', contentVersion: published.version, checks, evidenceDirectory: desktopEvidenceDirectory, perRoute, records: saved.runs.filter((run) => [route1.id, route2.id, route3.id].includes(run.scenarioId)).map((run) => ({ route: run.scenarioId, score: run.score, wrongAnswers: run.wrongAnswers, answerCount: run.actions.filter((action) => action.kind === 'answer' && action.correct).length })) }, null, 2));
  }
} finally {
  if (devtools?.socket.readyState === WebSocket.OPEN) devtools.socket.close();
  if (edge?.pid && process.platform === 'win32') {
    await new Promise((resolve) => {
      const killer = spawn('taskkill.exe', ['/PID', String(edge.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
      const timeout = setTimeout(resolve, 5_000);
      killer.once('close', () => { clearTimeout(timeout); resolve(); });
      killer.once('error', () => { clearTimeout(timeout); resolve(); });
    });
  }
  if (edge && edge.exitCode === null) {
    edge.kill();
    await Promise.race([new Promise((resolve) => edge.once('close', resolve)), new Promise((resolve) => setTimeout(resolve, 3_000))]);
  }
  if (profile) {
    const tempRoot = path.resolve(os.tmpdir());
    if (!profile.startsWith(tempRoot + path.sep)) cleanupError = new Error('Refusing to remove Edge profile outside temp.');
    else {
      try { await rm(profile, { recursive: true, force: true, maxRetries: 6, retryDelay: 200 }); }
      catch (error) { cleanupError = error; }
    }
  }
}
if (cleanupError) throw cleanupError;
