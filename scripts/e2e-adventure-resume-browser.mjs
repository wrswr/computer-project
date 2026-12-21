import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer as createTcpServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';

const webOrigin = process.env.PCWORLD_BROWSER_TEST_WEB ?? 'http://127.0.0.1:5174';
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
const screenshotDirectory = path.resolve('docs/evidence', new Date().toISOString().slice(0, 10), `adventure-resume-${new Date().toISOString().replaceAll(':', '-').replaceAll('.', '-')}`);
const screenshotFiles = [];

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
    value = await evaluate(expression);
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

async function pressKey(key, code = key) {
  const virtualKeys = { Enter: 13, ArrowUp: 38, ArrowDown: 40, ArrowLeft: 37, ArrowRight: 39 };
  const text = key === 'Enter' ? '\r' : undefined;
  const event = { key, code, windowsVirtualKeyCode: virtualKeys[key], nativeVirtualKeyCode: virtualKeys[key], ...(text ? { text, unmodifiedText: text } : {}) };
  await devtools.command('Input.dispatchKeyEvent', { type: 'keyDown', ...event });
  await devtools.command('Input.dispatchKeyEvent', { type: 'keyUp', ...event });
}

async function activateByKeyboard(selector, label, text) {
  const focused = await evaluate(`(() => {
    const button = [...document.querySelectorAll(${JSON.stringify(selector)})].find((item) => !item.disabled &&
      (item.textContent.includes(${JSON.stringify(text)}) || item.getAttribute('aria-label')?.includes(${JSON.stringify(text)})));
    button?.focus();
    return !!button && document.activeElement === button;
  })()`);
  assert.equal(focused, true, 'button cannot receive keyboard focus: ' + label);
  await pressKey('Enter');
}

async function clickScenePoint(x, y) {
  await devtools.command('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await devtools.command('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await devtools.command('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
}

async function setViewport(width, height, mobile) {
  await devtools.command('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
  await new Promise((resolve) => setTimeout(resolve, 900));
}

async function saveScreenshot(fileName) {
  await mkdir(screenshotDirectory, { recursive: true });
  const image = await devtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true, captureBeyondViewport: false });
  await writeFile(path.join(screenshotDirectory, fileName), Buffer.from(image.data, 'base64'));
  screenshotFiles.push(fileName);
}

async function waitForProjectedMapAnchors(label) {
  return waitFor(`(() => {
    const markers = [...document.querySelectorAll('.adventure-map-marker')];
    const visible = markers.filter((marker) => getComputedStyle(marker).visibility === 'visible');
    const selected = markers.find((marker) => marker.classList.contains('adventure-map-marker-active'));
    return { count: markers.length, visible: visible.length, selectedVisibility: selected ? getComputedStyle(selected).visibility : null };
  })()`, (state) => state?.count === 13 && state.visible >= 8 && state.selectedVisibility === 'visible', label);
}

async function readCheckpoint() {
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
        request.onsuccess = () => resolve(request.result?.adventureCheckpoint ?? null);
        request.onerror = () => reject(request.error);
      });
    } finally { db.close(); }
  })()`);
}

async function readStoredResumeSummary() {
  return evaluate(`(async () => {
    const db = await new Promise((resolve, reject) => { const request = indexedDB.open('pc-world'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
    try {
      const progress = await new Promise((resolve, reject) => { const request = db.transaction('player-progress', 'readonly').objectStore('player-progress').get('local-player'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
      const checkpoint = progress?.adventureCheckpoint;
      const computer = progress?.sharedComputer;
      return { checkpoint: checkpoint ? { missionId: checkpoint.missionId, scans: checkpoint.scanReceipts?.length, wrong: checkpoint.wrongPredictionCount,
        finalTick: checkpoint.finalTick, fingerprintLength: checkpoint.computerFingerprint?.length, commandCount: checkpoint.commands?.length, actionCount: checkpoint.actions?.length } : null,
        computer: computer ? { seed: computer.seed, tick: computer.tick, rulesVersion: computer.rulesVersion, workloadId: computer.workloadId } : null };
    } finally { db.close(); }
  })()`);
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

try {
  assert.equal((await fetch(webOrigin, { signal: AbortSignal.timeout(5_000) })).ok, true, 'local game page is unavailable');
  await startEdge();
  await devtools.command('Page.addScriptToEvaluateOnNewDocument', {
    source: `if (location.origin === ${JSON.stringify(new URL(webOrigin).origin)}) localStorage.setItem('pc-world.render-quality.v1', 'performance');`,
  });
  await setViewport(1440, 900, false);
  await devtools.command('Page.navigate', { url: webOrigin + '/' });
  await waitFor("({ title: document.querySelector('#adventure-title')?.textContent.trim(), deploy: document.querySelector('.adventure-map-objective button.primary-button')?.textContent.trim() })",
    (value) => value?.title === '主板群岛' && value.deploy?.includes('开始任务'), 'fresh save opens the CPU campaign');
  await installSfxProbe();
  await waitForProjectedMapAnchors('3D projected island labels become visible on desktop');
  const desktopObjective = await evaluate("(() => { const card = document.querySelector('.adventure-map-objective'); return card ? { overflow: getComputedStyle(card).overflowY, height: Math.round(card.getBoundingClientRect().height) } : null; })()");
  assert.ok(desktopObjective && !['auto', 'scroll'].includes(desktopObjective.overflow), 'desktop mission card must not show an internal scrollbar');
  await saveScreenshot('adventure-ui-desktop-map.png');
  for (const width of [1104, 833]) {
    await setViewport(width, 844, false);
    await waitForProjectedMapAnchors(`3D projected island labels remain visible at ${width}px`);
    const layout = await evaluate(`(() => {
      const label = document.querySelector('.adventure-map-marker-active');
      const canvas = document.querySelector('.adventure-map-art canvas');
      if (!label || !canvas) return null;
      const marker = label.querySelector('span').getBoundingClientRect();
      const scene = canvas.getBoundingClientRect();
      const x = (marker.left + marker.right) / 2;
      const y = (marker.top + marker.bottom) / 2;
      return { viewport: innerWidth, page: document.documentElement.scrollWidth,
        anchorInsideScene: x >= scene.left && x <= scene.right && y >= scene.top && y <= scene.bottom,
        anchorReceivesClicks: label.contains(document.elementFromPoint(x, y)) };
    })()`);
    assert.ok(layout?.viewport === width && layout.page <= width && layout.anchorInsideScene && layout.anchorReceivesClicks,
      `the ${width}px map must fit the viewport and keep its active island clickable: ${JSON.stringify(layout)}`);
    await saveScreenshot(`adventure-ui-${width}-map.png`);
  }
  for (const width of [390, 320]) {
    await setViewport(width, 844, true);
    await waitForProjectedMapAnchors(`3D projected island labels remain visible at ${width}px`);
    const mobileMap = await evaluate(`(() => {
      const card = document.querySelector('.adventure-map-objective');
      const hardware = card?.querySelector('.adventure-objective-hardware');
      const title = card?.querySelector('.adventure-objective-heading h2');
      const radio = card?.querySelector('.adventure-radio-comms p');
      const button = card?.querySelector('button.primary-button');
      const dock = document.querySelector('.game-mode-nav-hud');
      const cardRect = card?.getBoundingClientRect();
      const buttonRect = button?.getBoundingClientRect();
      const dockRect = dock?.getBoundingClientRect();
      return { viewport: innerWidth, page: document.documentElement.scrollWidth,
        hardware: hardware?.textContent.trim() ?? '', hardwareVisible: !!hardware && hardware.getBoundingClientRect().height > 0,
        title: title?.textContent.trim() ?? '', radio: radio?.textContent.trim() ?? '',
        radioVisible: !!radio && radio.getBoundingClientRect().height > 0,
        radioFullyReadable: !!radio && radio.scrollHeight <= radio.clientHeight + 1 && getComputedStyle(radio).webkitLineClamp !== '1',
        buttonHeight: buttonRect ? Math.round(buttonRect.height) : 0,
        dockClearance: cardRect && dockRect ? Math.round(dockRect.top - cardRect.bottom) : null };
    })()`);
    assert.ok(mobileMap.viewport === width && mobileMap.page <= width, `the ${width}px adventure map must not scroll horizontally`);
    assert.ok(mobileMap.hardwareVisible && mobileMap.hardware.includes('CPU') && mobileMap.title,
      `${width}px mission HUD must identify CPU before its title: ${JSON.stringify(mobileMap)}`);
    assert.ok(mobileMap.radioVisible && mobileMap.radio.includes('点亮CPU信标') && mobileMap.radio.includes('扫描故障线索') && mobileMap.radioFullyReadable,
      `${width}px radio must show the complete first CPU action without opening intel: ${JSON.stringify(mobileMap)}`);
    assert.ok(mobileMap.buttonHeight >= 44 && mobileMap.dockClearance !== null && mobileMap.dockClearance >= 0,
      `${width}px start button must be at least 44px and the objective must clear the mode dock: ${JSON.stringify(mobileMap)}`);
    await saveScreenshot(`adventure-ui-${width}-map.png`);
  }
  await devtools.command('Emulation.setEmulatedMedia', { media: 'screen', features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  const reducedMotion = await evaluate("({ enabled: matchMedia('(prefers-reduced-motion: reduce)').matches, activeIslandAnimation: getComputedStyle(document.querySelector('.adventure-map-marker-active'), '::after').animationName })");
  assert.deepEqual(reducedMotion, { enabled: true, activeIslandAnimation: 'none' }, 'the selected island beacon must stop animating for reduced-motion users');
  await saveScreenshot('adventure-ui-390-map-reduced-motion.png');
  await devtools.command('Emulation.setEmulatedMedia', { media: 'screen', features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
  await setViewport(1440, 900, false);
  await activateByKeyboard('.adventure-map-objective button.primary-button', 'deploy the CPU mission with Enter', '开始任务');
  await waitFor("document.querySelector('.adventure-required-scan button')?.textContent.trim()", (value) => value?.includes('扫描CPU'), 'keyboard deployment starts the CPU scan objective');
  await activateByKeyboard('.adventure-combat-hud details summary', 'expand manual drone controls with Enter', '手动驾驶');
  await waitFor("Boolean(document.querySelector('.adventure-drone-controls [role=\"status\"]')?.getBoundingClientRect().height)", Boolean, 'manual drone distance status becomes visible');
  const droneGroup = await evaluate("(() => { const group = document.querySelector('.adventure-drone-controls'); return { role: group?.getAttribute('role'), label: group?.getAttribute('aria-label'), controls: group?.querySelectorAll('button').length ?? 0 }; })()");
  assert.deepEqual(droneGroup, { role: 'group', label: '维修无人机移动控制', controls: 4 }, 'manual drone controls must be exposed as a named keyboard group');
  const droneBeforeKeyboard = await evaluate("document.querySelector('.adventure-drone-controls [role=\"status\"]')?.textContent.trim() ?? ''");
  await pressKey('ArrowUp');
  const droneAfterKeyboard = await waitFor("document.querySelector('.adventure-drone-controls [role=\"status\"]')?.textContent.trim() ?? ''",
    (value) => value && value !== droneBeforeKeyboard, 'ArrowUp moves the maintenance drone');
  assert.ok(droneAfterKeyboard.includes('距扫描点') || droneAfterKeyboard.includes('已到达扫描点'),
    'keyboard movement must update the visible drone-to-beacon distance');
  await saveScreenshot('adventure-ui-desktop-keyboard-drone.png');
  await click('.adventure-header .text-button', 'reset the isolated keyboard smoke run', '重整初始战区');
  await waitFor("document.querySelector('.adventure-map-objective button.primary-button')?.textContent.trim()", (value) => value?.includes('开始任务'), 'keyboard smoke run resets before the campaign regression');
  await click('.adventure-map-objective button.primary-button', 'deploy the CPU mission', '开始任务');
  await waitFor("document.querySelector('.adventure-required-scan button')?.textContent.trim()", (value) => value?.includes('扫描CPU'), 'CPU scan objective becomes available');
  const initialCache = await evaluate(`(() => {
    const panel = document.querySelector('.adventure-cache-telemetry');
    const hit = Number(panel?.querySelector('.adventure-cache-telemetry-head > strong')?.textContent.match(/([\\d.]+)%/)?.[1]);
    const latency = Number(panel?.querySelector('.adventure-cache-telemetry-values b')?.textContent.match(/([\\d.]+)/)?.[1]);
    return { visible: !!panel && panel.getBoundingClientRect().height > 0, text: panel?.textContent.trim() ?? '', hit, latency };
  })()`);
  assert.ok(initialCache.visible && initialCache.text.includes('随机访问') && initialCache.text.includes('主存容量正常') &&
    initialCache.text.includes('CPU 等待数据') && initialCache.hit <= 10 && initialCache.latency >= 80,
    'the CPU encounter must present a visible low-hit, high-latency random-access signal: ' + JSON.stringify(initialCache));
  await saveScreenshot('adventure-ui-desktop-cpu-cache-telemetry.png');
  await saveScreenshot('adventure-ui-desktop-combat.png');
  await setViewport(390, 844, true);
  const mobileCombat = await evaluate("(() => { const visible = (element) => { const rect = element.getBoundingClientRect(); const style = getComputedStyle(element); return rect.width > 0 && rect.height > 0 && style.visibility !== 'hidden' && style.display !== 'none'; }; const timer = document.querySelector('[data-testid=\"adventure-remaining-time\"]'); const extraCountdowns = [...document.querySelectorAll('body *')].filter((element) => visible(element) && element !== timer && !element.classList.contains('adventure-combat-window-note') && element.children.length === 0 && /\\d+\\s*秒/.test(element.textContent ?? '')).map((element) => ({ tag: element.tagName, className: String(element.className), text: element.textContent.trim() })); const panel = document.querySelector('.adventure-combat-hud')?.getBoundingClientRect(); const topStep = document.querySelector('.adventure-tactical-mission > small'); const consoleStep = document.querySelector('.adventure-console-heading strong'); return { viewport: innerWidth, page: document.documentElement.scrollWidth, panel: panel ? { left: panel.left, right: panel.right, top: panel.top, bottom: panel.bottom } : null, timerCount: document.querySelectorAll('[data-testid=\"adventure-remaining-time\"]').length, timerText: timer?.textContent.trim() ?? '', extraCountdowns, visibleInitialBudget: [...document.querySelectorAll('.adventure-window-total')].some(visible), repeatedStepVisible: visible(topStep) && visible(consoleStep) && topStep.textContent.trim() === consoleStep.textContent.trim(), topStepVisible: visible(topStep), consoleStepVisible: visible(consoleStep) }; })()");
  assert.ok(mobileCombat.viewport === 390 && mobileCombat.page <= 390, 'the 390px combat HUD must not scroll horizontally');
  assert.ok(mobileCombat.panel && mobileCombat.panel.left >= 0 && mobileCombat.panel.right <= 390 && mobileCombat.panel.bottom <= 844, 'the mobile combat HUD must remain inside the viewport');
  assert.ok(mobileCombat.timerCount === 1 && mobileCombat.timerText && mobileCombat.extraCountdowns.length === 0 && !mobileCombat.visibleInitialBudget,
    `the combat HUD must show one changing countdown and keep the initial budget in explanatory copy: ${JSON.stringify(mobileCombat)}`);
  assert.ok(!mobileCombat.topStepVisible && mobileCombat.consoleStepVisible && !mobileCombat.repeatedStepVisible,
    `the 390px combat HUD must keep the current step in the action cabin without repeating it in the top bar: ${JSON.stringify(mobileCombat)}`);
  await saveScreenshot('adventure-ui-390-combat.png');
  await devtools.command('Emulation.setEmulatedMedia', { media: 'screen', features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  const reducedMotionUrgency = await evaluate(`(() => {
    const windowPanel = document.querySelector('.adventure-combat-window');
    const timer = document.querySelector('[data-testid="adventure-remaining-time"]');
    const normalColor = timer ? getComputedStyle(timer).color : null;
    windowPanel?.classList.add('adventure-combat-window-urgent');
    const result = { enabled: matchMedia('(prefers-reduced-motion: reduce)').matches,
      animation: timer ? getComputedStyle(timer).animationName : null,
      color: timer ? getComputedStyle(timer).color : null,
      normalColor };
    windowPanel?.classList.remove('adventure-combat-window-urgent');
    return result;
  })()`);
  assert.equal(reducedMotionUrgency.enabled, true, 'reduced-motion preference must be active for the urgent timer check');
  assert.equal(reducedMotionUrgency.animation, 'none', 'the urgent two-second warning must not pulse when reduced motion is requested');
  assert.ok(reducedMotionUrgency.color && reducedMotionUrgency.color !== reducedMotionUrgency.normalColor, 'the low-time warning must retain its color cue without animation');
  await saveScreenshot('adventure-ui-390-combat-reduced-motion.png');
  await devtools.command('Emulation.setEmulatedMedia', { media: 'screen', features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
  await setViewport(1440, 900, false);
  await new Promise((resolve) => setTimeout(resolve, 1_200));
  const beaconPoint = await (async () => {
    for (const y of [290, 306, 322, 338, 354, 370, 386, 402, 418]) {
      for (const x of [548, 564, 580, 596, 612, 628, 644, 660, 676, 692]) {
        await devtools.command('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
        if (await evaluate("document.querySelector('.adventure-map-art canvas')?.style.cursor !== 'pointer'")) continue;
        await clickScenePoint(x, y);
        await new Promise((resolve) => setTimeout(resolve, 100));
        if (await evaluate("document.querySelector('.adventure-tactical-signal small')?.textContent.trim() === '1 / 2 证据'")) return { x, y };
      }
    }
    return null;
  })();
  assert.ok(beaconPoint, 'the visible CPU 3D beacon must be pointer-targetable and dispatch a scan');
  await waitFor("document.querySelector('.adventure-tactical-signal small')?.textContent.trim()", (value) => value === '1 / 2 证据', 'clicking the 3D beacon sends the drone to scan the CPU');
  await waitFor('window.__pcwSfxStarted', (count) => count >= 2, 'the first scan schedules its synthesized cue');
  await click('.adventure-required-scan button', 'scan the second CPU mission beacon', '扫描');
  await waitFor("document.querySelectorAll('.adventure-combat-options button').length", (count) => count >= 4, 'diagnosis candidates appear after the scan feedback');
  const diagnosisGroup = await evaluate("(() => { const group = document.querySelector('.adventure-combat-options'); return { role: group?.getAttribute('role'), label: group?.getAttribute('aria-label'), choices: group?.querySelectorAll('button').length ?? 0 }; })()");
  assert.ok(diagnosisGroup.role === 'group' && diagnosisGroup.label === '选择故障部件' && diagnosisGroup.choices >= 4,
    `diagnosis choices must be exposed as a named group: ${JSON.stringify(diagnosisGroup)}`);
  await waitFor('window.__pcwSfxStarted', (count) => count >= 4, 'the second scan schedules its synthesized cue');
  const wrongChoice = await evaluate(`(() => [...document.querySelectorAll('.adventure-combat-options button')]
    .map((button) => button.querySelectorAll('span')[1]?.textContent.trim() ?? '').find((label) => label && label !== 'CPU') ?? '' )()`);
  assert.ok(wrongChoice, 'CPU mission must expose at least one wrong diagnosis for resume verification');
  await click('.adventure-combat-options button', 'record an incorrect prediction', wrongChoice);
  await waitFor('window.__pcwSfxStarted', (count) => count >= 6, 'a wrong diagnosis schedules restrained blocked feedback');
  const before = await waitFor(`(async () => {
    const db = await new Promise((resolve, reject) => { const request = indexedDB.open('pc-world'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
    try {
      const progress = await new Promise((resolve, reject) => { const tx = db.transaction('player-progress', 'readonly'); const request = tx.objectStore('player-progress').get('local-player'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
      const checkpoint = progress?.adventureCheckpoint;
      return checkpoint && { missionId: checkpoint.missionId, wrong: checkpoint.wrongPredictionCount, scans: checkpoint.scanReceipts?.length,
        prediction: checkpoint.prediction, locked: checkpoint.predictionLocked, tick: checkpoint.finalTick,
        computerTick: progress.sharedComputer?.tick, fingerprint: checkpoint.computerFingerprint };
    } finally { db.close(); }
  })()`, (value) => value?.missionId === 'cpu' && value.wrong === 1 && value.scans === 2 && !value.locked && value.computerTick === value.tick, 'the shared computer and campaign checkpoint record the same turn');
  assert.ok(before.fingerprint?.length > 100, 'the checkpoint must contain a full deterministic machine fingerprint');
  const beforeUi = await evaluate("({ mission: document.querySelector('.adventure-map-objective h2')?.textContent.trim(), feedback: document.querySelector('.adventure-combat-feedback')?.textContent.trim(), selected: document.querySelector('.adventure-combat-options button[aria-pressed=\"true\"]')?.textContent.trim() })");
  assert.match(beforeUi.feedback ?? '', /判断不匹配/);
  console.log('active campaign save before refresh', JSON.stringify(await readStoredResumeSummary()));

  await devtools.command('Page.reload', { ignoreCache: false });
  await new Promise((resolve) => setTimeout(resolve, 500));
  console.log('active campaign save after refresh', JSON.stringify(await readStoredResumeSummary()));
  await waitFor("Boolean(document.querySelector('.adventure-save-status'))", Boolean, 'campaign checkpoint restores after refresh');
  await installSfxProbe();
  const afterUi = await waitFor("({ banner: document.querySelector('.adventure-save-status')?.textContent.trim(), mission: document.querySelector('.adventure-map-objective h2')?.textContent.trim(), feedback: document.querySelector('.adventure-combat-feedback')?.textContent.trim(), selected: document.querySelector('.adventure-combat-options button[aria-pressed=\"true\"]')?.textContent.trim() })",
    (value) => value?.banner?.includes('战役进度已恢复') && Boolean(value.mission) && value.selected === beforeUi.selected, 'mission snapshot and diagnosis selection return');
  assert.match(afterUi.feedback ?? '', /判断不匹配/);
  const after = await readCheckpoint();
  assert.equal(after.computerFingerprint, before.fingerprint, 'refresh must replay to the exact saved machine fingerprint');
  assert.equal(after.finalTick, before.tick, 'refresh must preserve the mission action window');
  assert.equal(after.wrongPredictionCount, 1, 'refresh must preserve the recorded failed prediction');
  assert.equal(after.scanReceipts.length, 2, 'refresh must preserve both required beacon scans');
  await evaluate(`(() => {
    window.__pcwAdventureScoreSamples = [];
    const sample = () => {
      const value = document.querySelector('.adventure-score-countup > span')?.textContent;
      if (value !== undefined && window.__pcwAdventureScoreSamples.at(-1) !== value) window.__pcwAdventureScoreSamples.push(value);
    };
    new MutationObserver(sample).observe(document.body, { subtree: true, childList: true, characterData: true });
    sample();
  })()`);
  await click('.adventure-combat-options button', 'lock the correct CPU diagnosis after the replayed wrong guess', 'CPU');
  await waitFor("document.querySelector('.adventure-combat-feedback-good')?.textContent.trim()", (value) => value?.includes('目标锁定'), 'correct diagnosis unlocks the repair phase');
  const repairPlans = await evaluate("(() => [...document.querySelectorAll('.adventure-repair-plan')].map((button) => ({ text: button.textContent.trim(), selected: button.getAttribute('aria-pressed') === 'true' })))()");
  assert.ok(repairPlans.length === 2 && repairPlans.some((plan) => plan.text.includes('完整画质') && plan.text.includes('不扣分')) &&
    repairPlans.some((plan) => plan.text.includes('缩小热点工作集') && plan.text.includes('−8 分')),
    'the repair choices must explain preserved workload versus speed and scoring tradeoff: ' + JSON.stringify(repairPlans));
  await click('.adventure-repair-plan[aria-pressed="false"]', 'choose the fast cache repair after comparing its tradeoff', '快速维修');
  await waitFor("document.querySelector('.adventure-repair-plan[aria-pressed=\"true\"]')?.textContent.trim()", (value) => value?.includes('缩小热点工作集'), 'fast repair plan is selected');
  await waitFor('window.__pcwSfxStarted', (count) => count >= 2, 'the correct diagnosis schedules its synthesized cue');
  await click('.adventure-combat-actions button', 'repair and retest the CPU mission', '执行快速维修并复测');
  await waitFor("document.querySelector('.adventure-clear-result')?.textContent.trim()", (value) => value?.includes('区域突破'), 'the CPU island is restored after retest');
  await waitFor('window.__pcwSfxStarted', (count) => count >= 5, 'successful repair and retest schedule their completion cue');
  const repairedCache = await waitFor(`(async () => {
    const db = await new Promise((resolve, reject) => { const request = indexedDB.open('pc-world'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
    try {
      const progress = await new Promise((resolve, reject) => { const request = db.transaction('player-progress', 'readonly').objectStore('player-progress').get('local-player'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
      const computer = progress?.sharedComputer;
      return computer?.cpuCache ? { cache: computer.cpuCache, metrics: computer.metrics, workloadId: computer.workloadId } : null;
    } finally { db.close(); }
  })()`, (value) => value?.cache?.rulesVersion === 'cpu-cache-v2' && value.cache.workingSetMb === 128 &&
    value.cache.cacheCapacityMb === 8 && value.cache.accessPattern === 'repeated' && Number(value.metrics?.cpuCacheHitRatePercent) >= 80,
    'fast cache repair is persisted in the local machine snapshot');
  assert.ok(repairedCache.metrics.cpuCacheHitRatePercent > initialCache.hit &&
    repairedCache.metrics.cpuCacheAverageAccessNs < initialCache.latency &&
    repairedCache.metrics.cpuCacheAverageAccessNs <= 30,
    'the repaired cache must raise hit rate and lower average access latency: ' + JSON.stringify({ initialCache, repairedCache }));
  console.log('CPU cache repair telemetry', JSON.stringify({
    before: { hitRatePercent: initialCache.hit, averageAccessNs: initialCache.latency },
    after: { hitRatePercent: repairedCache.metrics.cpuCacheHitRatePercent, averageAccessNs: repairedCache.metrics.cpuCacheAverageAccessNs },
    configuration: repairedCache.cache,
  }));
  await new Promise((resolve) => setTimeout(resolve, 120));
  await saveScreenshot('adventure-ui-desktop-clear-pulse.png');
  const clearResult = await waitFor("(() => ({ rolling: Number(document.querySelector('.adventure-score-countup > span')?.textContent), expected: Number(document.querySelector('.adventure-clear-result .sr-only')?.textContent.match(/\\d+/)?.[0]) }))()",
    (value) => Number.isFinite(value?.rolling) && Number.isFinite(value?.expected) && value.rolling === value.expected, 'the final score count-up settles');
  assert.equal(clearResult.expected, 68, 'CPU fast repair score must include the documented 8-point tradeoff alongside one misdiagnosis and one extra prediction');
  console.log('CPU fast-repair score', clearResult.expected);  const scoreSamples = await evaluate('window.__pcwAdventureScoreSamples ?? []');
  assert.ok(scoreSamples.length >= 2 && Number(scoreSamples[0]) === 0 && Number(scoreSamples.at(-1)) === clearResult.expected, 'the 400ms score roll must move from zero to the verified local result');
  await saveScreenshot('adventure-ui-desktop-clear-result.png');
  await click('.adventure-clear-scroll .adventure-tactical-goals summary', 'open tactical goals', '本局战术目标');
  const tacticalResult = await evaluate(`(() => {
    const details = document.querySelector('.adventure-clear-scroll .adventure-tactical-goals');
    return { open: details?.open, summary: details?.querySelector('summary')?.textContent, goals: [...(details?.querySelectorAll('p strong') ?? [])].map((item) => item.textContent) };
  })()`);
  assert.equal(tacticalResult.open, true);
  assert.match(tacticalResult.summary, /2 \/ 5/);
  assert.ok(tacticalResult.goals.some((goal) => goal.includes('✓ 抢时突破')));
  assert.ok(tacticalResult.goals.some((goal) => goal.includes('○ 首次判对')));
  await click('.adventure-clear-scroll .adventure-tactical-goals summary', 'close tactical goals', '本局战术目标');
  await waitFor(`(async () => {
    const db = await new Promise((resolve, reject) => { const request = indexedDB.open('pc-world'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
    try {
      const progress = await new Promise((resolve, reject) => { const request = db.transaction('player-progress', 'readonly').objectStore('player-progress').get('local-player'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
      return progress?.completionCounts?.['adventure-tactical:cpu:tempo'] ?? 0;
    } finally { db.close(); }
  })()`, (value) => value === 1, 'completed tactical goal is stored locally');
  await click('.adventure-clear-result .adventure-replay-trigger', 'open the saved best-run replay', '回放最佳成绩');
  await waitFor('Boolean(document.querySelector(".adventure-replay-shade"))', Boolean, 'saved CPU replay opens');
  const speedOptions = await evaluate(`(() => {
    const select = document.querySelector('.adventure-replay-speed select');
    if (!select) return null;
    const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
    const options = [...select.options].map((option) => option.value);
    setter.call(select, '0.25'); select.dispatchEvent(new Event('change', { bubbles: true }));
    return options;
  })()`);
  assert.deepEqual(speedOptions, ['0.25', '0.5', '1', '2'], 'replay exposes all playback speeds');
  await waitFor('document.querySelector(".adventure-replay-speed select")?.value', (value) => value === '0.25', 'slow playback selection persists');
  await evaluate(`(() => {
    const select = document.querySelector('.adventure-replay-speed select');
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, '1');
    select.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  const openingTick = await evaluate('Number(document.querySelector(".adventure-replay-timeline input")?.value)');
  await click('.adventure-replay-events button', 'jump to next key action', '下一关键行动');
  await waitFor('Number(document.querySelector(".adventure-replay-timeline input")?.value)', (value) => value > openingTick, 'next key action advances the timeline');
  await click('.adventure-replay-events button', 'jump to previous key action', '上一关键行动');
  await waitFor('Number(document.querySelector(".adventure-replay-timeline input")?.value)', (value) => value === openingTick, 'previous key action returns to opening');
  const replayStart = await evaluate('Number(document.querySelector(".adventure-replay-timeline input")?.value)');
  const replayFinalTick = await evaluate('Number(document.querySelector(".adventure-replay-timeline input")?.max)');
  assert.ok(Number.isFinite(replayStart) && replayStart < replayFinalTick, `replay must open before its final tick: ${replayStart} / ${replayFinalTick}`);
  await evaluate("Object.defineProperty(document, 'hidden', { configurable: true, value: true }); document.dispatchEvent(new Event('visibilitychange')); true");
  await waitFor('document.hidden', Boolean, 'hidden-state emulation is enabled');
  await click('.adventure-replay-actions .primary-button', 'start replay playback while hidden', '继续播放');
  const hiddenReplayTick = await evaluate('Number(document.querySelector(".adventure-replay-timeline input")?.value)');
  assert.ok(hiddenReplayTick < replayFinalTick, `replay must still be active when the hidden-state check begins: ${hiddenReplayTick} / ${replayFinalTick}`);
  assert.equal(hiddenReplayTick, replayStart, 'starting a replay while hidden must not advance the timeline');
  await new Promise((resolve) => setTimeout(resolve, 1_300));
  const backgroundReplayTick = await evaluate('Number(document.querySelector(".adventure-replay-timeline input")?.value)');
  assert.equal(backgroundReplayTick, hiddenReplayTick, 'backgrounding the browser must freeze the visual replay timeline');
  await evaluate("delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); true");
  await waitFor('!document.hidden', Boolean, 'hidden-state emulation is cleared');
  await waitFor('Number(document.querySelector(".adventure-replay-timeline input")?.value)', (tick) => tick > hiddenReplayTick,
    'replay resumes after the browser becomes visible');
  await click('.adventure-replay-panel > header button', 'close replay after visibility verification', '关闭回放');
  await waitFor('!document.querySelector(".adventure-replay-shade")', Boolean, 'replay closes after background playback check');
  await setViewport(390, 844, true);
  const mobileClear = await evaluate(`(() => {
    const rectOf = (element) => { const rect = element?.getBoundingClientRect(); return rect ? { top: Math.round(rect.top), left: Math.round(rect.left), right: Math.round(rect.right), bottom: Math.round(rect.bottom), height: Math.round(rect.height) } : null; };
    return { viewport: innerWidth, page: document.documentElement.scrollWidth,
      result: rectOf(document.querySelector('.adventure-clear-result')),
      card: rectOf(document.querySelector('.adventure-map-objective-clear')),
      dock: rectOf(document.querySelector('.game-mode-nav-hud')),
      replay: rectOf(document.querySelector('.adventure-clear-result .adventure-replay-trigger')),
      debrief: rectOf(document.querySelector('.adventure-debrief > summary')),
      followUp: rectOf(document.querySelector('.adventure-follow-up-list > summary')) };
  })()`);
  assert.ok(mobileClear.viewport === 390 && mobileClear.page <= 390 && mobileClear.result?.left >= 0 && mobileClear.result?.right <= 390, 'the mobile mission result must fit within the 390px viewport');
  assert.ok(mobileClear.replay?.height >= 44 && mobileClear.debrief?.height >= 44 && mobileClear.followUp?.height >= 44,
    `the mobile result replay and both disclosures must provide at least 44px touch targets: ${JSON.stringify(mobileClear)}`);
  assert.ok(mobileClear.dock && mobileClear.card && mobileClear.card.bottom <= mobileClear.dock.top,
    `the mobile mission result must remain above the mode dock: ${JSON.stringify(mobileClear)}`);
  await saveScreenshot('adventure-ui-390-clear-result.png');
  console.log(JSON.stringify({ status: 'passed', screenshotDirectory, checks: [
    'clicking the 3D CPU beacon dispatches the drone and saves valid scan evidence',
    'CPU mission deployment, both required scans, and failed prediction are saved as an active campaign checkpoint',
    'refresh restores the mission snapshot, scan evidence, wrong guess, selected prediction, and action window',
    'whitelisted command replay reproduces the identical machine fingerprint',
    'desktop CPU cache telemetry shows low random-access hit rate and high latency before repair',
    'fast repair applies the documented 8-point score tradeoff, shrinks the modeled working set, and improves saved cache hit rate and latency',
    'correct repair and fixed-seed retest restore the CPU island after refresh-resumed play',
    'the two scans, wrong/correct diagnosis, and successful repair schedule muted-aware Web Audio cues without changing the replay fingerprint or score',
    'the 400ms score animation rolls from zero to the final result; desktop and 390px clear screenshots captured',
    'a hidden document flag freezes the replay timeline; playback resumes when the visible state returns',
    'map anchors checked at 1440, 1104, 833, 390, and 320px; 320/390px CPU label, full first-action clue, 44px start control, and Dock clearance asserted',
    '390px combat HUD has exactly one dynamic countdown; the initial budget is explanatory text',
    '390px combat HUD shows the step guide once in the action cabin rather than repeating it in the top bar',
    '390px urgent ≤2-second timer retains a color warning and disables pulsing under reduced motion',
    'PC keyboard Enter deploys the CPU mission, expands manual controls, and ArrowUp visibly moves the maintenance drone; the isolated smoke run is reset before scoring',
    'manual drone controls and CPU diagnosis candidates expose named semantic groups to assistive technology',
    '390px replay and both result disclosures measure at least 44px and remain above the mode dock',
    'desktop and mobile combat HUD captured',
    '390px reduced-motion preference removes the active island beacon animation',
  ], screenshots: screenshotFiles }, null, 2));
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
}
if (cleanupError) throw cleanupError;
