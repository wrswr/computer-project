import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { createServer as createTcpServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';

let webOrigin = process.env.PCWORLD_BROWSER_TEST_WEB ?? 'http://127.0.0.1:5174';
const keyboardScreenshotPath = process.env.PCWORLD_ADVENTURE_KEYBOARD_SCREENSHOT ?? '';
const sceneCapturePath = process.env.PCWORLD_ADVENTURE_SCENE_CAPTURE ?? '';
const captureClear = process.env.PCWORLD_ADVENTURE_CAPTURE_CLEAR === '1';
const clearCta = process.argv.includes('--clear-cta');
const keyboardReplayControls = process.argv.includes('--keyboard-tab-replay-controls');
const realVisibility = process.argv.includes('--real-visibility');
const crossCheckCampaign = process.argv.includes('--cross-check-campaign');
const crossCheckTest = process.argv.includes('--cross-check') || crossCheckCampaign;
const singleMission = process.argv.includes('--single-mission');
const missionThrough = process.argv.find((arg) => arg.startsWith('--through='))?.slice('--through='.length);
const noScreenshots = process.argv.includes('--no-screenshots');
const keyboardTabCpuOnly = process.argv.includes('--keyboard-tab-cpu') || keyboardReplayControls || realVisibility || (crossCheckTest && !crossCheckCampaign);
const keyboardTabCampaign = process.argv.includes('--keyboard-tab-campaign');
const keyboardTabFirstTwo = process.argv.includes('--keyboard-tab-first-two');
const naturalKeyboard = keyboardTabCpuOnly || keyboardTabCampaign || keyboardTabFirstTwo;
const keyboardCampaignEvidenceDir = path.resolve(process.env.PCWORLD_ADVENTURE_KEYBOARD_EVIDENCE_DIR ?? (crossCheckTest
  ? 'docs/evidence/2026-12-18/adventure-cross-check' : 'docs/evidence/2026-12-15/adventure-keyboard-campaign'));
const sceneViewportMatch = (process.env.PCWORLD_ADVENTURE_VIEWPORT ?? '1440x900').match(/^(\d{3,4})x(\d{3,4})$/);
if (!sceneViewportMatch) throw new Error('PCWORLD_ADVENTURE_VIEWPORT must use WIDTHxHEIGHT, for example 390x844.');
const sceneViewport = { width: Number(sceneViewportMatch[1]), height: Number(sceneViewportMatch[2]) };
const componentNames = {
  cooling: '散热', cpu: 'CPU', gpu: 'GPU', memory: '内存', storage: '存储', psu: '电源',
  motherboard: '主板', case: '机箱', network: '网络', firmware: 'BIOS/UEFI',
  operatingSystem: '操作系统', driver: '驱动', display: '显示器',
};
if (process.env.PCWORLD_BROWSER_EXECUTABLE && !existsSync(process.env.PCWORLD_BROWSER_EXECUTABLE)) {
  throw new Error('PCWORLD_BROWSER_EXECUTABLE must name an existing browser executable.');
}
const edgePath = [
  process.env.PCWORLD_BROWSER_EXECUTABLE,
  process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
  process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
].filter(Boolean).find(existsSync);
if (!edgePath) throw new Error('Microsoft Edge or Chrome is required for the isolated adventure browser verification.');

let edge;
let edgeSpawnError;
let devtools;
let viteServer;
let previewServer;
let profile;
let cleanupError;
let keyboardScreenshotCaptured = false;
let keyboardFocusScreenshotCaptured = false;
let keyboardFocusScreenshotPath = '';
const checks = [];
const projectedMarkerResults = [];
const crossCheckResults = [];
const browserErrors = [];
let keyboardActionCount = 0;
let keyboardTabCount = 0;
let reverseNavigationProbed = false;
const keyboardFocusTrace = [];
const keyboardStageFocus = [];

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
      const details = message.params?.exceptionDetails;
      browserErrors.push({ type: 'exception', text: details?.text ?? '', description: details?.exception?.description ?? '' });
      return;
    }
    if (message.method === 'Log.entryAdded' && message.params?.entry?.level === 'error') {
      browserErrors.push({ type: 'console', text: message.params.entry.text ?? '' });
      return;
    }
    if (!pending.has(message.id)) return;
    const { resolve, reject } = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) reject(new Error(message.error.message));
    else resolve(message.result);
  });
  const rejectPending = (reason) => {
    for (const { reject } of pending.values()) reject(reason);
    pending.clear();
  };
  socket.on('close', () => rejectPending(new Error('Isolated browser debugging connection closed.')));
  socket.on('error', (error) => rejectPending(error));
  function command(method, params = {}) {
    if (socket.readyState !== WebSocket.OPEN) return Promise.reject(new Error('Browser debugging connection is closed.'));
    const id = ++nextId;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error('Browser debugging command timed out: ' + method));
      }, 45_000);
      pending.set(id, {
        resolve: (value) => { clearTimeout(timer); resolve(value); },
        reject: (error) => { clearTimeout(timer); reject(error); },
      });
      socket.send(JSON.stringify({ id, method, params }));
    });
  }
  return { socket, ready, command };
}

async function evaluate(expression) {
  const response = await devtools.command('Runtime.evaluate', {
    expression, returnByValue: true, awaitPromise: true, userGesture: true,
  });
  if (response.exceptionDetails) {
    const details = response.exceptionDetails.exception?.description;
    throw new Error(details && details !== response.exceptionDetails.text
      ? response.exceptionDetails.text + ': ' + details
      : response.exceptionDetails.text);
  }
  return response.result?.value;
}

function savedCampaignProgressExpression() {
  return `(async () => {
    const database = await new Promise((resolve, reject) => {
      const request = indexedDB.open('pc-world');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const saved = await new Promise((resolve, reject) => {
      const request = database.transaction('player-progress', 'readonly').objectStore('player-progress').get('local-player');
      request.onsuccess = () => {
        const progress = request.result;
        resolve({
          completed: progress?.completedWorldMissionIds?.length ?? 0,
          replayCount: Object.keys(progress?.worldMissionReplays ?? {}).length,
          checkpoint: progress?.adventureCheckpoint ?? null,
        });
      };
      request.onerror = () => reject(request.error);
    });
    database.close();
    return saved;
  })()`;
}

async function waitFor(expression, predicate, label, timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs;
  let value;
  while (Date.now() < deadline) {
    try { value = await evaluate(expression); }
    catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (/Inspected target navigated or closed|Execution context was destroyed|Cannot find context/i.test(message)) {
        await new Promise((resolve) => setTimeout(resolve, 150));
        continue;
      }
      throw new Error(label + ' probe failed: ' + message);
    }
    if (predicate(value)) return value;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  const tail = await evaluate("document.body?.innerText.slice(-1000) ?? ''").catch(() => '');
  throw new Error(label + ' timed out; last state: ' + JSON.stringify(value) + '; page tail: ' + JSON.stringify(tail));
}

async function click(selector, label, text = '') {
  const clicked = await evaluate(`(() => {
    const button = [...document.querySelectorAll(${JSON.stringify(selector)})]
      .find((item) => !item.disabled && (
        item.textContent.includes(${JSON.stringify(text)}) ||
        item.getAttribute('aria-label')?.includes(${JSON.stringify(text)})
      ));
    if (!button) return false;
    button.click();
    return true;
  })()`);
  assert.equal(clicked, true, 'button unavailable: ' + label);
}

async function activateByKeyboard(selector, label, text = '') {
  if (naturalKeyboard) return activateByNaturalTab(selector, label, text);
  const target = await evaluate(`(() => {
    const candidates = [...document.querySelectorAll(${JSON.stringify(selector)})]
      .filter((item) => !item.disabled && (
        item.textContent.includes(${JSON.stringify(text)}) ||
        item.getAttribute('aria-label')?.includes(${JSON.stringify(text)})
      ));
    const button = candidates.find((item) => {
      const style = getComputedStyle(item);
      const rect = item.getBoundingClientRect();
      return style.display !== 'none' && style.visibility === 'visible' && rect.width > 0 && rect.height > 0;
    });
    if (!button) return {
      viewport: { width: innerWidth, height: innerHeight },
      candidates: candidates.map((item) => {
        const style = getComputedStyle(item);
        const rect = item.getBoundingClientRect();
        return { name: item.getAttribute('aria-label') || item.innerText.trim(), display: style.display,
          visibility: style.visibility, width: rect.width, height: rect.height,
          parent: item.parentElement?.className?.toString() ?? '' };
      }),
    };
    button.focus();
    return {
      focused: document.activeElement === button,
      name: button.getAttribute('aria-label') || button.innerText.trim(),
      visible: button.getBoundingClientRect().width > 0 && button.getBoundingClientRect().height > 0 && getComputedStyle(button).visibility === 'visible',
      disabled: button.disabled,
      viewport: { width: innerWidth, height: innerHeight },
    };
  })()`);
  assert.ok(target?.focused && target.visible && !target.disabled && target.name,
    `keyboard target is missing, hidden, disabled or unnamed: ${label} ${JSON.stringify(target)}`);
  await pressKey('Enter');
  keyboardActionCount += 1;
  return target;
}

async function pressKey(key) {
  const keyCodes = { Tab: 9, Enter: 13, End: 35, Home: 36, Escape: 27 };
  const normalizedKey = key === 'Shift+Tab' ? 'Tab' : key;
  const windowsVirtualKeyCode = keyCodes[normalizedKey];
  assert.ok(windowsVirtualKeyCode, 'unsupported keyboard key: ' + key);
  const text = normalizedKey === 'Enter' ? '\r' : undefined;
  const event = { key: normalizedKey, code: normalizedKey, windowsVirtualKeyCode, nativeVirtualKeyCode: windowsVirtualKeyCode,
    ...(key === 'Shift+Tab' ? { modifiers: 8 } : {}), ...(text ? { text, unmodifiedText: text } : {}) };
  await devtools.command('Input.dispatchKeyEvent', { type: 'keyDown', ...event });
  await devtools.command('Input.dispatchKeyEvent', { type: 'keyUp', ...event });
}

async function readFocusedControl() {
  return evaluate(`(() => {
    const element = document.activeElement;
    if (!element) return null;
    const rect = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    const associatedLabel = [...(element.labels ?? [])].map((label) => label.innerText?.trim() || label.textContent?.trim() || '').filter(Boolean).join(' ');
    const name = element === document.body ? '' : element.getAttribute('aria-label') || element.getAttribute('title') || associatedLabel || element.innerText?.trim() || element.textContent?.trim() || '';
    return {
      tag: element.tagName,
      type: element.getAttribute('type') || '',
      name: name.replace(/\\s+/g, ' ').slice(0, 120),
      className: typeof element.className === 'string' ? element.className : '',
      id: element.id || '',
      disabled: Boolean(element.disabled),
      visible: style.display !== 'none' && style.visibility === 'visible' && rect.width > 0 && rect.height > 0,
      inViewport: rect.top >= 0 && rect.left >= 0 && rect.bottom <= innerHeight && rect.right <= innerWidth,
      focusVisible: element.matches(':focus-visible'),
      outlineWidth: Number.parseFloat(style.outlineWidth) || 0,
      outlineStyle: style.outlineStyle,
      boxShadow: style.boxShadow !== 'none',
    };
  })()`);
}

function focusMatches(selector, text) {
  return evaluate(`(() => {
    const element = document.activeElement;
    return Boolean(element && element.matches(${JSON.stringify(selector)}) && (
      !${JSON.stringify(text)} || element.textContent.includes(${JSON.stringify(text)}) ||
      element.getAttribute('aria-label')?.includes(${JSON.stringify(text)})
    ));
  })()`);
}

async function focusByNaturalTab(selector, label, text = '', maxSteps = 56) {
  for (let step = 0; step <= maxSteps; step += 1) {
    const control = await readFocusedControl();
    if (await focusMatches(selector, text)) {
      assert.ok(control?.visible && !control.disabled && control.name,
        `Tab reached an unusable control: ${label} ${JSON.stringify(control)}`);
      keyboardFocusTrace.push({ label, action: 'target', step, control });
      return control;
    }
    if (step === maxSteps) break;
    const previous = control;
    await pressKey('Tab');
    keyboardTabCount += 1;
    const next = await readFocusedControl();
    assert.ok(next?.visible, `Tab reached a hidden or non-rendered control while looking for ${label}: ${JSON.stringify(next)}`);
    assert.notDeepEqual(next, previous, `Tab did not move focus while looking for ${label}: ${JSON.stringify(next)}`);
    keyboardFocusTrace.push({ label, action: 'Tab', step: step + 1, from: previous, to: next });
  }
  throw new Error(`Natural Tab could not reach ${label} within ${maxSteps} moves: ${JSON.stringify(keyboardFocusTrace.slice(-maxSteps))}`);
}

async function activateByNaturalTab(selector, label, text = '') {
  const target = await focusByNaturalTab(selector, label, text);
  if (!reverseNavigationProbed && label.includes('scan')) {
    const focusedBeforeReverse = await readFocusedControl();
    await pressKey('Shift+Tab');
    keyboardTabCount += 1;
    const previous = await readFocusedControl();
    assert.ok(previous?.visible && (previous.id !== focusedBeforeReverse.id || previous.className !== focusedBeforeReverse.className || previous.name !== focusedBeforeReverse.name),
      `Shift+Tab did not move to a different visible control: ${JSON.stringify({ focusedBeforeReverse, previous })}`);
    keyboardFocusTrace.push({ label, action: 'Shift+Tab', from: focusedBeforeReverse, to: previous });
    await pressKey('Tab');
    keyboardTabCount += 1;
    const returned = await readFocusedControl();
    assert.equal(await focusMatches(selector, text), true,
      `Tab after Shift+Tab should return to ${label}: ${JSON.stringify(returned)}`);
    assert.ok(returned.visible && returned.focusVisible,
      `the scan target should retain a visible keyboard focus after reverse navigation: ${JSON.stringify(returned)}`);
    keyboardFocusTrace.push({ label, action: 'Tab-return', from: previous, to: returned });
    reverseNavigationProbed = true;
  }
  if (label.includes('scan') && !keyboardFocusScreenshotCaptured) {
    keyboardFocusScreenshotPath = await captureAdventureScene(`${keyboardTabCampaign ? 'campaign' : 'cpu'}-natural-tab-scan-focus`);
    keyboardFocusScreenshotCaptured = true;
  }
  await pressKey('Enter');
  keyboardActionCount += 1;
  await new Promise((resolve) => setTimeout(resolve, 80));
  const afterEnter = await readFocusedControl();
  const stageProbe = await evaluate(`(() => {
    const scan = document.querySelector('.adventure-required-scan button');
    const diagnosis = document.querySelector('.adventure-combat-options button');
    const repair = document.querySelector('.adventure-repair-plans button[aria-pressed="true"]');
    const failure = document.querySelector('.adventure-redeploy');
    const rect = (element) => element ? { width: element.getBoundingClientRect().width, height: element.getBoundingClientRect().height,
      display: getComputedStyle(element).display, visibility: getComputedStyle(element).visibility } : null;
    return { title: document.querySelector('#adventure-title')?.textContent.trim() ?? '',
      scan: scan ? { text: scan.textContent.trim(), disabled: scan.disabled, ...rect(scan) } : null,
      diagnosis: diagnosis ? { text: diagnosis.textContent.trim(), disabled: diagnosis.disabled, ...rect(diagnosis) } : null,
      repair: repair ? { text: repair.textContent.trim(), disabled: repair.disabled, ...rect(repair) } : null,
      failure: failure ? { text: failure.textContent.trim(), disabled: failure.disabled, ...rect(failure) } : null };
  })()`);
  assert.ok(afterEnter?.tag !== 'BODY' && afterEnter.visible,
    `the adventure stage change left keyboard focus without a visible control: ${label} ${JSON.stringify({ afterEnter, stageProbe })}`);
  assert.ok(afterEnter.inViewport,
    `the focused control must remain inside the viewport after keyboard activation: ${label} ${JSON.stringify(afterEnter)}`);
  keyboardStageFocus.push({ label, target, afterEnter, stageProbe, focusLostToBody: afterEnter?.tag === 'BODY' });
  return target;
}

async function tabToAndActivateIsland(previousWorld, world, label) {
  const previousFocus = await evaluate("({ world: document.activeElement?.dataset?.world ?? null, tag: document.activeElement?.tagName ?? null })");
  assert.equal(previousFocus.world, previousWorld, `the completed ${previousWorld} island should retain focus before Tab: ${JSON.stringify(previousFocus)}`);
  await pressKey('Tab');
  const focus = await waitFor(`(() => {
    const button = document.activeElement;
    return button?.matches('.adventure-map-marker') ? {
      world: button.dataset.world ?? null,
      label: button.getAttribute('aria-label') ?? '',
      outlineWidth: Number.parseFloat(getComputedStyle(button).outlineWidth) || 0,
      outlineStyle: getComputedStyle(button).outlineStyle,
      disabled: button.disabled,
    } : null;
  })()`, (value) => value?.world === world, `Tab advances from ${previousWorld} to newly unlocked ${world} (${label})`);
  assert.ok(focus && !focus.disabled && focus.label.length > 0 && focus.outlineWidth >= 2 && focus.outlineStyle !== 'none',
    `${world} must expose a named, visibly focused map button: ${JSON.stringify(focus)}`);
  if (keyboardScreenshotPath && !keyboardScreenshotCaptured) {
    await captureAdventureScene('map-keyboard-focus');
    keyboardScreenshotCaptured = true;
  }
  await pressKey('Enter');
  return focus;
}

async function clickProjectedMissionMarker(world, label) {
  const selector = `.adventure-map-marker[data-world="${world}"]`;
  let point;
  try {
    point = await waitFor(`(() => {
    const button = document.querySelector(${JSON.stringify(selector)});
    const marker = button?.querySelector('span');
    const fallback = document.querySelector('.adventure-map-art .game-scene-fallback');
    const canvas = document.querySelector('.adventure-map-art canvas');
    const art = document.querySelector('.adventure-map-art');
    const camera = JSON.parse(canvas?.dataset.adventureProjection ?? 'null');
    if (!button || !marker) return null;
    const rect = marker.getBoundingClientRect();
    const x = (rect.left + rect.right) / 2;
    const y = (rect.top + rect.bottom) / 2;
    const hit = document.elementFromPoint(x, y);
    return { x, y, disabled: button.disabled, visibility: getComputedStyle(button).visibility,
      buttonRect: { x: button.getBoundingClientRect().x, y: button.getBoundingClientRect().y, width: button.getBoundingClientRect().width, height: button.getBoundingClientRect().height },
      hitReceivesClick: hit instanceof Node && button.contains(hit), hitTag: hit?.tagName ?? null,
      hitClass: hit instanceof Element ? hit.className.toString() : null, fallback: Boolean(fallback), artRect: art?.getBoundingClientRect().toJSON() ?? null,
      canvasRect: canvas?.getBoundingClientRect().toJSON() ?? null, camera };
    })()`, (value) => value && !value.disabled && value.visibility === 'visible' && value.hitReceivesClick,
      `the ${world} island's live projection settles inside the viewport (${label})`);
  } catch (error) {
    const mapDebug = await evaluate(`(() => {
      const rect = (element) => { const r = element?.getBoundingClientRect(); return r ? { x: r.x, y: r.y, width: r.width, height: r.height } : null; };
      return { viewport: { width: innerWidth, height: innerHeight }, selected: document.querySelector('.adventure-map-marker-active')?.dataset.world ?? null,
        art: rect(document.querySelector('.adventure-map-art')), canvas: rect(document.querySelector('.adventure-map-art canvas')),
        labelLayer: rect(document.querySelector('.adventure-map-label')),
        markers: [...document.querySelectorAll('.adventure-map-marker')].map((item) => ({ world: item.dataset.world, visibility: getComputedStyle(item).visibility,
          left: item.style.left, top: item.style.top, rect: rect(item), disabled: item.disabled, pointerEvents: getComputedStyle(item).pointerEvents })),
        camera: JSON.parse(document.querySelector('.adventure-map-art canvas')?.dataset.adventureProjection ?? 'null') };
    })()`).catch(() => null);
    throw new Error(`${error.message}; map projection diagnostics=${JSON.stringify(mapDebug)}`);
  }
  assert.ok(point && !point.disabled && point.visibility === 'visible' && point.hitReceivesClick,
    `the projected ${world} island marker must be visible and receive a real pointer click (${label}): ${JSON.stringify(point)}`);
  await evaluate(`(() => { window.__pcwProjectedMapClick = null; document.addEventListener('click', (event) => { if (event.target instanceof Element && event.target.closest(${JSON.stringify(selector)})) window.__pcwProjectedMapClick = ${JSON.stringify(world)}; }, { once: true, capture: true }); return true; })()`);
  await devtools.command('Input.dispatchMouseEvent', { type: 'mouseMoved', x: Math.round(point.x), y: Math.round(point.y) });
  await new Promise((resolve) => setTimeout(resolve, 120));
  const landing = await evaluate(`(() => {
    const button = document.querySelector(${JSON.stringify(selector)});
    const marker = button?.querySelector('span');
    if (!button || !marker) return null;
    const rect = marker.getBoundingClientRect();
    const x = Math.round((rect.left + rect.right) / 2);
    const y = Math.round((rect.top + rect.bottom) / 2);
    const hit = document.elementFromPoint(x, y);
    return { x, y, hitReceivesClick: hit instanceof Node && button.contains(hit),
      hitTag: hit?.tagName ?? null, hitClass: hit instanceof Element ? hit.className.toString() : null,
      camera: JSON.parse(document.querySelector('.adventure-map-art canvas')?.dataset.adventureProjection ?? 'null') };
  })()`);
  assert.ok(landing?.hitReceivesClick, `the ${world} projected marker must remain under the pointer after its live projection settles: ${JSON.stringify(landing)}`);
  const x = landing.x;
  const y = landing.y;
  await devtools.command('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await devtools.command('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  await waitFor('window.__pcwProjectedMapClick ?? null', (value) => value === world, `${label} emits a click event from the projected marker`);
  projectedMarkerResults.push({ world, label, point: { x: point.x, y: point.y }, landing,
    viewport: await evaluate('({ width: innerWidth, height: innerHeight })') });
}

function cpuBeaconScreenPoint(width, height) {
  const portraitPan = height > width * 1.35 ? Math.min(1, height / width * 0.42) : 0;
  const pan = portraitPan * Math.SQRT1_2;
  const target = [-5.2, -pan, 3 + pan];
  const camera = [-5.2, 11 - pan, 14 + pan * 2];
  const direction = [0, target[1] - camera[1], target[2] - camera[2]];
  const length = Math.hypot(direction[1], direction[2]);
  direction[1] /= length;
  direction[2] /= length;
  const up = [0, -direction[2], direction[1]];
  const zoom = Math.min(136, Math.max(portraitPan > 0 ? 80 : 96, width / 9.3));
  const beacon = [-6, 0.56 * 1.14, 3 - 0.5 * 1.14];
  return {
    x: Math.round(width / 2 + (beacon[0] - target[0]) * zoom),
    y: Math.round(height / 2 - ((beacon[1] - target[1]) * up[1] + (beacon[2] - target[2]) * up[2]) * zoom),
  };
}

async function clickCanvasAt(point) {
  await devtools.command('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x, y: point.y });
  await devtools.command('Input.dispatchMouseEvent', { type: 'mousePressed', x: point.x, y: point.y, button: 'left', clickCount: 1 });
  await devtools.command('Input.dispatchMouseEvent', { type: 'mouseReleased', x: point.x, y: point.y, button: 'left', clickCount: 1 });
}

async function clickReal(selector, text = '', noScroll = false) {
  const target = await evaluate(`(() => {
    const button = [...document.querySelectorAll(${JSON.stringify(selector)})].find(b => !b.disabled && b.textContent.includes(${JSON.stringify(text)}));
    if (!button) return null;
    if (!${JSON.stringify(noScroll)}) button.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
    const r = button.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    const hit = document.elementFromPoint(x, y);
    const status = document.querySelector('.adventure-clear-result')?.getBoundingClientRect();
    return { x, y, width: r.width, height: r.height, hit: Boolean(hit && button.contains(hit)), hitElement: hit?.className?.toString(),
      statusBottom: status?.bottom, buttonTop: r.top, inViewport: r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth };
  })()`);
  assert.ok(target?.hit && target.inViewport, 'Mouse target is obscured: ' + JSON.stringify({ selector, text, target }));
  await devtools.command('Input.dispatchMouseEvent', { type: 'mouseMoved', x: target.x, y: target.y });
  await devtools.command('Input.dispatchMouseEvent', { type: 'mousePressed', x: target.x, y: target.y, button: 'left', clickCount: 1 });
  await devtools.command('Input.dispatchMouseEvent', { type: 'mouseReleased', x: target.x, y: target.y, button: 'left', clickCount: 1 });
  return target;
}

async function verifyClearCta() {
  const directory = path.resolve('docs/evidence/bug-002', new Date().toISOString().replaceAll(':', '-').replace('.', '-'));
  await mkdir(directory, { recursive: true });
  const files = [];
  async function walk(relative = '') {
    for (const entry of await readdir(path.join('dist', relative), { withFileTypes: true })) {
      const file = path.join(relative, entry.name);
      if (entry.isDirectory()) await walk(file); else files.push(file);
    }
  }
  await walk();
  const hash = createHash('sha256');
  for (const file of files.sort()) hash.update(file.replaceAll('\\', '/') + '\0').update(await readFile(path.join('dist', file)));
  const webgl = process.argv.includes('--clear-cta-webgl');
  const report = { status: 'running', buildSha256: hash.digest('hex'), indexSha256: createHash('sha256').update(await readFile('dist/index.html')).digest('hex'),
    entry: (await readFile('dist/index.html', 'utf8')).match(/\/assets\/index-[^"']+\.js/)?.[0], webgl, runs: [] };
  if (webgl) await devtools.command('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
    try { localStorage.setItem('pc-world.render-quality.v1', 'performance'); } catch {}
    window.__pcwDrawCalls = 0;
    for (const context of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) {
      if (!context) continue;
      for (const name of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
        const original = context.prototype[name];
        if (original) context.prototype[name] = function (...args) { window.__pcwDrawCalls++; return original.apply(this, args); };
      }
    }
  })()` });
  try {
    for (const [width, height] of (webgl ? [[1536, 864]] : [[1536, 864], [1366, 768], [1440, 900]])) for (const input of ['mouse', 'keyboard']) {
      await devtools.command('Page.navigate', { url: 'about:blank' });
      await waitFor('location.href', value => value === 'about:blank', 'blank isolated page');
      await devtools.command('Storage.clearDataForOrigin', { origin: new URL(webOrigin).origin, storageTypes: 'indexeddb,local_storage,session_storage' });
      await devtools.command('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
      await devtools.command('Page.navigate', { url: webOrigin + '/' });
      await waitFor("Boolean(document.querySelector('.adventure-map-objective > button.primary-button'))", Boolean, 'CPU briefing');
      if (webgl) await waitFor('window.__pcwDrawCalls ?? 0', value => value > 0, 'real WebGL draws the adventure map', 60000);
      for (let attempt = 0; attempt < 3; attempt++) {
        await clickReal('.adventure-map-objective > button.primary-button', '开始任务');
        await new Promise(resolve => setTimeout(resolve, 500));
        if (await evaluate("Boolean(document.querySelector('.adventure-required-scan'))")) break;
      }
      for (const scan of ['扫描CPU', '扫描内存']) {
        await waitFor("Boolean(document.querySelector('.adventure-required-scan button:not(:disabled)'))", Boolean, 'scan ready');
        await clickReal('.adventure-required-scan button', scan);
      }
      await waitFor("Boolean(document.querySelector('.adventure-combat-options button:not(:disabled)'))", Boolean, 'diagnosis ready');
      await clickReal('.adventure-combat-options button', 'CPU');
      await waitFor("Boolean(document.querySelector('.adventure-combat-actions button:not(:disabled)'))", Boolean, 'repair ready');
      await clickReal('.adventure-combat-actions button', '执行标准维修并复测');
      await waitFor("Boolean(document.querySelector('.adventure-clear-actions .primary-button'))", Boolean, 'CPU settlement');
      await new Promise(resolve => setTimeout(resolve, 700));
      const hitArea = await evaluate(`(() => {
        const b = document.querySelector('.adventure-clear-actions .primary-button'), r = b.getBoundingClientRect();
        const points = [[.1,.5],[.5,.5],[.9,.5],[.5,.15],[.5,.85]];
        const dock = document.querySelector('nav.game-mode-nav')?.getBoundingClientRect();
        const panel = b.closest('.adventure-map-objective'), style = getComputedStyle(panel);
        return { top:r.top, bottom:r.bottom, left:r.left, right:r.right, width:innerWidth, height:innerHeight,
          panel:{position:style.position, top:style.top, bottom:style.bottom, rect:panel.getBoundingClientRect().toJSON()},
          overlapsDock:Boolean(dock && r.left < dock.right && r.right > dock.left && r.top < dock.bottom && r.bottom > dock.top),
          hits:points.map(([x,y]) => b.contains(document.elementFromPoint(r.left+r.width*x,r.top+r.height*y))) };
      })()`);
      assert.ok(hitArea.top >= 0 && hitArea.bottom <= height && hitArea.left >= 0 && hitArea.right <= width && !hitArea.overlapsDock && hitArea.hits.every(Boolean),
        'CTA must be fully visible and hit-testable without scrolling: ' + JSON.stringify(hitArea));
      const screenshot = await devtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
      await writeFile(path.join(directory, `${width}-${input}-clear.png`), Buffer.from(screenshot.data, 'base64'));
      let target;
      if (input === 'mouse') target = await clickReal('.adventure-clear-actions .primary-button', '追击 · 前往GPU战区', true);
      else {
        const focused = await focusByNaturalTab('.adventure-clear-actions .primary-button', 'GPU pursuit', '追击 · 前往GPU战区', 100);
        assert.ok(focused.visible && focused.focusVisible && focused.inViewport, 'CTA keyboard focus must be visible');
        target = focused;
        await pressKey('Enter');
      }
      await waitFor("({ world: document.querySelector('.adventure-map-marker-active')?.dataset.world, action: document.querySelector('.adventure-map-objective > button.primary-button')?.textContent })",
        value => value.world === 'gpu' && value.action?.includes('开始任务'), 'GPU briefing');
      report.runs.push({ width, height, input, target, hitArea, drawCalls: webgl ? await evaluate('window.__pcwDrawCalls') : null, result: 'GPU briefing' });
    }
    report.status = 'passed';
  } catch (error) { report.status = 'failed'; report.error = error.stack; throw error; }
  finally {
    report.keyboardTrace = keyboardFocusTrace;
    await writeFile(path.join(directory, 'report.json'), JSON.stringify(report, null, 2) + '\n');
    console.log(JSON.stringify({ status: report.status, directory, runs: report.runs.length, error: report.error }, null, 2));
  }
}

async function captureAdventureScene(stage) {
  if (noScreenshots) return null;
  const screenshot = await devtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
  const outputPath = stage === 'map-keyboard-focus' && keyboardScreenshotPath
    ? path.resolve(keyboardScreenshotPath)
    : naturalKeyboard
      ? path.resolve(keyboardCampaignEvidenceDir, stage + '.png')
    : captureClear
      ? path.resolve('docs/evidence/2026-12-12/adventure-ui-' + stage + '.png')
      : path.resolve(sceneCapturePath.replace(/\.png$/i, '') + '-' + stage + '.png');
  const tempRoot = path.resolve(os.tmpdir());
  const evidenceRoot = path.resolve('docs/evidence/2026-12-12') + path.sep;
  const pcEvidenceRoot = path.resolve('docs/evidence') + path.sep;
  assert.ok(outputPath.startsWith(tempRoot + path.sep) || (captureClear && outputPath.startsWith(evidenceRoot)) ||
    (naturalKeyboard && outputPath.startsWith(keyboardCampaignEvidenceDir + path.sep)) ||
    (stage === 'map-keyboard-focus' && keyboardScreenshotPath && outputPath.startsWith(pcEvidenceRoot)),
  'Refusing to write the scene review screenshot outside the temporary directory or designated evidence directory.');
  await mkdir(path.dirname(outputPath), { recursive: true });
  await writeFile(outputPath, Buffer.from(screenshot.data, 'base64'));
  return outputPath;
}

async function scanMissionRoute(mission) {
  for (const component of mission.scanRoute) {
    const buttonText = '扫描' + componentNames[component];
    await waitFor(
      "document.querySelector('.adventure-required-scan button')?.textContent.trim()",
      (value) => value?.includes(buttonText),
      mission.id + ' scan target ' + component,
    );
    await activateByKeyboard('.adventure-required-scan button', mission.id + ' scan ' + component, buttonText);
  }
  await waitFor(
    "document.querySelectorAll('.adventure-combat-options button').length",
    (value) => value >= 2,
    mission.id + ' scan route reveals diagnosis options',
  );
}

async function loadRuntimeMissions() {
  const missions = await evaluate(`(async () => {
    const response = await fetch('/api/content/latest', { cache: 'no-store' });
    if (!response.ok) return [];
    const payload = await response.json();
    const release = payload.release;
    const version = release?.content_version;
    const worlds = release?.manifest_json?.worlds?.filter((world) => world.type === 'adventure') ?? [];
    const loaded = await Promise.all(worlds.map(async (world) => {
      const result = await fetch('/api/content/' + encodeURIComponent(version) + '/worlds/' + encodeURIComponent(world.id), { cache: 'no-store' });
      if (!result.ok) return null;
      const body = await result.json();
      if (body.contentVersion !== version || body.worldId !== world.id || body.contentHash !== world.sha256) return null;
      const document = body.document;
      return {
        id: world.id === 'operating-system' ? 'operatingSystem' : world.id,
        title: world.title,
        expected: document.expected,
        scanRoute: document.scanRoute ?? [document.component],
      };
    }));
    return loaded.every(Boolean) ? loaded : [];
  })()`);
  assert.equal(missions.length, 13, 'the published campaign must contain 13 readable adventure missions');
  return missions;
}

async function startEdge() {
  const port = await reserveLoopbackPort();
  profile = await mkdtemp(path.join(path.resolve(os.tmpdir()), 'pcw-adventure-revenge-'));
  edge = spawn(edgePath, [
    '--headless=new', ...(path.basename(edgePath).toLowerCase() === 'msedge.exe' ? ['--edge-skip-compat-layer-relaunch'] : []),
    '--no-first-run', '--disable-extensions', '--disable-background-mode',
    '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader',
    ...(realVisibility || (clearCta && !process.argv.includes('--clear-cta-webgl')) ? ['--disable-webgl', '--disable-gpu'] : []),
    '--disable-breakpad', '--disable-crash-reporter', '--disable-features=Crashpad',
    '--remote-debugging-port=' + port,
    '--user-data-dir=' + profile,
    'about:blank',
  ], { windowsHide: true, stdio: 'ignore' });
  edge.once('error', (error) => { edgeSpawnError = error; });
  for (let attempt = 0; attempt < 600; attempt += 1) {
    if (edgeSpawnError) throw new Error('Could not start isolated Edge: ' + edgeSpawnError.message);
    if (edge.exitCode !== null) throw new Error('Isolated Edge exited before its debugging endpoint was ready.');
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/list`);
      if (response.ok) {
        const targets = await response.json();
        const target = targets.find((item) => item.type === 'page' && item.webSocketDebuggerUrl);
        if (target) {
          devtools = connectDevTools(target.webSocketDebuggerUrl.replace('localhost', '127.0.0.1'));
          await devtools.ready;
          await devtools.command('Runtime.enable');
          await devtools.command('Log.enable');
          await devtools.command('Page.enable');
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
    previewServer = await preview({ configFile: false, preview: {
      host: '127.0.0.1', port: 0, strictPort: true,
      proxy: { '/api': { target: process.env.API_PROXY_TARGET ?? 'http://127.0.0.1:3000', changeOrigin: true } },
    } });
    const address = previewServer.httpServer.address();
    if (!address || typeof address === 'string') throw new Error('Could not allocate the isolated preview port.');
    webOrigin = `http://127.0.0.1:${address.port}`;
  } else if (naturalKeyboard && !process.env.PCWORLD_BROWSER_TEST_WEB) {
    const { createServer } = await import('vite');
    viteServer = await createServer({ server: { host: '127.0.0.1', port: 0, strictPort: true }, appType: 'mpa' });
    await viteServer.listen();
    const address = viteServer.httpServer.address();
    if (!address || typeof address === 'string') throw new Error('Could not allocate the local Vite port.');
    webOrigin = `http://127.0.0.1:${address.port}`;
  }
  const health = await fetch(webOrigin, { signal: AbortSignal.timeout(5_000) });
  assert.equal(health.ok, true, 'local game page is unavailable');
  await startEdge();
  // Edge's isolated headless window can default to a 750x485 viewport. Always
  // apply the declared viewport so campaign, focus, and replay checks are deterministic.
  await devtools.command('Emulation.setDeviceMetricsOverride', { ...sceneViewport, deviceScaleFactor: 1, mobile: sceneViewport.width <= 620 });
  await devtools.command('Page.addScriptToEvaluateOnNewDocument', { source: `(() => { window.__pcwSaveWrites = []; const original = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function(value, key) { if (this.name === 'player-progress' && value && typeof value === 'object') window.__pcwSaveWrites.push({ key: key ?? null, completed: value.completedWorldMissionIds ?? null, best: value.bestScores?.['world:cpu'] ?? null, count: value.completionCounts?.['world:cpu'] ?? null }); return original.call(this, value, key); }; })()` });
  await devtools.command('Page.navigate', { url: webOrigin + '/' });
  await waitFor(
    "({ title: document.querySelector('#adventure-title')?.textContent.trim(), ready: document.querySelector('.adventure-map-objective button.primary-button')?.textContent.trim() })",
    (value) => value?.title === '主板群岛' && value.ready?.includes('开始任务'),
    'fresh local save opens the CPU campaign mission',
  );
  if (clearCta) {
    await verifyClearCta();
  } else {
  const loadedMissions = sceneCapturePath && !captureClear ? [{ id: 'cpu' }] : await loadRuntimeMissions();
  const defaultMissions = singleMission || keyboardTabCpuOnly ? loadedMissions.filter((mission) => mission.id === 'cpu') : keyboardTabFirstTwo ? loadedMissions.slice(0, 2) : loadedMissions;
  const throughIndex = missionThrough ? defaultMissions.findIndex((mission) => mission.id === missionThrough) : -1;
  assert.ok(!missionThrough || throughIndex >= 0, `the requested mission limit must match a campaign region: ${missionThrough}`);
  const missions = missionThrough ? defaultMissions.slice(0, throughIndex + 1) : defaultMissions;
  assert.equal(missions.length, singleMission || keyboardTabCpuOnly ? 1 : keyboardTabFirstTwo ? 2 : missionThrough ? throughIndex + 1 : (sceneCapturePath && !captureClear ? 1 : 13),
    singleMission || keyboardTabCpuOnly ? 'single-mission verification is intentionally limited to CPU' : 'the selected verification run should contain its expected missions');
  assert.equal(missions[0]?.id, 'cpu', 'the campaign starts at its CPU region');
  if (naturalKeyboard) {
    const initialFocus = await readFocusedControl();
    assert.equal(initialFocus?.tag, 'BODY', `CPU keyboard navigation must start from natural page focus: ${JSON.stringify(initialFocus)}`);
    keyboardFocusTrace.push({ label: 'fresh CPU mission page', action: 'initial', control: initialFocus });
  }
  if (sceneCapturePath) {
    await new Promise((resolve) => setTimeout(resolve, 700));
    await waitFor(
      "(() => { const element = document.querySelector('.adventure-map-marker-active'); return { left: element?.style.left ?? '', visibility: element ? getComputedStyle(element).visibility : '' }; })()",
      (value) => Boolean(value?.left) && value.visibility === 'visible',
      'the selected campaign marker receives its live Three.js camera projection inside the viewport',
      15_000,
    );
    const projectedMarkerProbe = await evaluate(`(() => {
      const read = (selector) => {
        const element = document.querySelector(selector);
        if (!element) return null;
        const rect = element.getBoundingClientRect();
        const style = getComputedStyle(element);
        return {
          world: element.dataset.world ?? null,
          visibility: style.visibility,
          display: style.display,
          opacity: style.opacity,
          inlineLeft: element.style.left,
          inlineTop: element.style.top,
          rect: { x: Math.round(rect.x), y: Math.round(rect.y), width: Math.round(rect.width), height: Math.round(rect.height) },
          onScreen: rect.right > 0 && rect.bottom > 0 && rect.left < innerWidth && rect.top < innerHeight,
        };
      };
      const active = read('.adventure-map-marker-active');
      const objective = read('.adventure-map-objective');
      const overlaps = active && objective && active.rect.x < objective.rect.x + objective.rect.width &&
        active.rect.x + active.rect.width > objective.rect.x && active.rect.y < objective.rect.y + objective.rect.height &&
        active.rect.y + active.rect.height > objective.rect.y;
      return {
        active,
        next: read('.adventure-map-marker-next-unlock'),
        objective,
        objectiveOverlapsActiveMarker: Boolean(overlaps),
      };
    })()`);
    assert.ok(projectedMarkerProbe.active?.onScreen, 'the active map beacon should remain inside the visible viewport: ' + JSON.stringify(projectedMarkerProbe));
    assert.equal(projectedMarkerProbe.objectiveOverlapsActiveMarker, false, 'the mission briefing must not cover the active map beacon: ' + JSON.stringify(projectedMarkerProbe));
    await captureAdventureScene('map');
    console.log(JSON.stringify({ projectedMarkerProbe }, null, 2));
  }
  let failCount = 0;
  let revengeClearCount = 0;
  let stableRepairCount = 0;
  let quickRepairCount = 0;
  for (let index = 0; index < missions.length; index += 1) {
    const mission = missions[index];
    if (index === 0) {
      await activateByKeyboard('.adventure-map-objective button.primary-button', mission.id + ' keyboard deploy', '开始任务');
    } else {
      await waitFor(
        `(() => { const marker = document.querySelector(${JSON.stringify(`.adventure-map-marker[data-world="${mission.id}"]`)}); return marker ? !marker.disabled : false; })()`,
        Boolean,
        mission.id + ' unlock after prior island clear',
      );
      await activateByKeyboard('.adventure-clear-actions button.primary-button', 'keyboard pursue ' + mission.id, '追击 · 前往');
      await waitFor(
        "document.querySelector('.adventure-map-objective h2')?.textContent.trim()",
        (value) => value === mission.title,
        mission.id + ' becomes the selected route',
      );
      if (!keyboardTabCampaign && !keyboardTabFirstTwo) {
        const previousMission = missions[index - 1];
        await clickProjectedMissionMarker(previousMission.id, 'return to the completed island');
        await waitFor(
          "({ title: document.querySelector('.adventure-map-objective h2')?.textContent.trim(), active: document.querySelector('.adventure-map-marker-active')?.dataset.world ?? '' })",
          (value) => value?.title === previousMission.title,
          mission.id + ' map marker returns to the completed previous island',
        );
        const keyboardFocus = await tabToAndActivateIsland(previousMission.id, mission.id, 'the next campaign island');
        await waitFor(
          "document.querySelector('.adventure-map-objective h2')?.textContent.trim()",
          (value) => value === mission.title,
          mission.id + ' keyboard marker selects the newly unlocked island',
        );
        checks.push(`${mission.id} Tab/Enter advances from the prior cleared island to a named, visibly focused unlocked route (${keyboardFocus.outlineWidth}px outline)`);
      }
      await activateByKeyboard('.adventure-map-objective button.primary-button', mission.id + ' keyboard deploy', '开始任务');
    }

    if (sceneCapturePath && !captureClear) {
      await waitFor(
        "document.querySelector('.adventure-required-scan button')?.textContent.trim()",
        (value) => value?.includes('扫描'),
        'the focused first mission deploys its 3D repair drone',
      );
      await new Promise((resolve) => setTimeout(resolve, 700));
      const outputPath = await captureAdventureScene('combat');
      checks.push('captured the 3D campaign map and the focused repair scene');
      const sceneViewport = await evaluate('({ width: innerWidth, height: innerHeight })');
      const beaconPoint = cpuBeaconScreenPoint(sceneViewport.width, sceneViewport.height);
      await clickCanvasAt(beaconPoint);
      const beaconScan = await waitFor(
        "({ evidence: document.querySelector('.adventure-combat-evidence .adventure-evidence-chip')?.textContent.trim() ?? '', progress: document.querySelector('.adventure-tactical-signal small')?.textContent.trim() ?? '' })",
        (value) => Boolean(value?.evidence) && value.progress.startsWith('1 /'),
        'directly clicking the 3D beacon auto-routes the drone and performs a legal scan',
      );
      checks.push('direct 3D beacon click auto-routes the drone and records the first scan without changing the simulation action schema');
      console.log(JSON.stringify({ status: 'captured', outputPath, viewport: sceneViewport, beaconPoint, beaconScan, checks }, null, 2));
      break;
    }

    await scanMissionRoute(mission);
    const wrongAnswer = await evaluate(`(() => {
      const labels = [...document.querySelectorAll('.adventure-combat-options button')]
        .map((button) => button.lastElementChild?.textContent.trim() ?? '');
      return labels.find((label) => label && label !== ${JSON.stringify(mission.expected)}) ?? '';
    })()`);
    assert.ok(wrongAnswer, mission.id + ' has no valid wrong diagnosis for its failure path');
    for (let attempt = 0; attempt < 10; attempt += 1) {
      if (await evaluate("Boolean(document.querySelector('.adventure-redeploy'))")) break;
      await activateByKeyboard('.adventure-combat-options button', mission.id + ' keyboard wrong ' + wrongAnswer, wrongAnswer);
      await waitFor(
        "({ failed: Boolean(document.querySelector('.adventure-redeploy')), feedback: document.querySelector('.adventure-combat-feedback')?.textContent.trim() })",
        (value) => value?.failed || value?.feedback?.includes('判断不匹配'),
        mission.id + ' wrong diagnosis consumes action time',
      );
    }
    const failure = await waitFor(
      "({ brief: document.querySelector('.adventure-revenge-brief')?.innerText, failed: document.querySelector('.adventure-map-objective')?.classList.contains('adventure-map-objective-failed'), button: document.querySelector('.adventure-redeploy')?.textContent.trim() })",
      (value) => Boolean(value?.brief) && value.failed && value.button?.includes('立即复仇'),
      mission.id + ' presents defeat intel and an immediate revenge action',
    );
    assert.match(failure.brief, /下一局目标/);
    failCount += 1;

    await activateByKeyboard('.adventure-redeploy', mission.id + ' keyboard redeploy after failure', '立即复仇');
    await waitFor(
      "({ failed: Boolean(document.querySelector('.adventure-redeploy')), scan: document.querySelector('.adventure-required-scan button')?.textContent.trim(), remaining: document.querySelector('.adventure-combat-window strong')?.textContent.trim() })",
      (value) => !value?.failed && value?.scan?.includes('扫描') && Boolean(value.remaining?.includes('秒')),
      mission.id + ' revenge resets the operation window',
    );
    await scanMissionRoute(mission);
    if (crossCheckTest) {
      const selector = '.adventure-cross-check button';
      const label = await waitFor("document.querySelector('.adventure-cross-check button')?.textContent.trim()", Boolean, `${mission.id} cross-check is offered`);
      const award = await evaluate("document.querySelector('.adventure-cross-check strong')?.textContent.trim()");
      if (label.includes('定位')) await activateByKeyboard(selector, 'locate the optional control beacon', '定位对照信标');
      await activateByKeyboard(selector, 'scan the optional control beacon', '扫描对照信标');
      const receipt = await waitFor("document.querySelector('.adventure-cross-check small')?.textContent ?? ''", (text) => text.includes('已采集'), 'control evidence is recorded');
      assert.ok(receipt.length > '✓ 已采集'.length && award, `${mission.id} control evidence and award are visible`);
      assert.equal(await evaluate("document.querySelector('.adventure-tactical-signal small')?.textContent.trim()"), `${mission.scanRoute.length} / ${mission.scanRoute.length} 证据`, 'optional scans do not inflate the required evidence count');
      if (!crossCheckCampaign) await captureAdventureScene('cpu-cross-check');
      crossCheckResults.push({ mission: mission.id, award, receipt });
      checks.push(`${mission.id}: optional control scan records evidence before diagnosis`);
    }
    await activateByKeyboard('.adventure-combat-options button', mission.id + ' keyboard correct diagnosis ' + mission.expected, mission.expected);
    await waitFor("Boolean(document.querySelector('.adventure-repair-plans'))", Boolean, mission.id + ' correct cause unlocks repairs');
    const useQuickRepair = index % 2 === 1;
    const repairScore = (useQuickRepair ? 92 : 100) - (crossCheckTest ? 5 : 0);
    if (useQuickRepair) {
      await activateByKeyboard('.adventure-repair-plans button', mission.id + ' keyboard choose the fast repair tradeoff', '快速维修');
      await waitFor(
        "document.querySelector('.adventure-repair-plans button[aria-pressed=\"true\"]')?.textContent.trim()",
        (value) => value?.includes('快速维修'),
        mission.id + ' selected the lower-cost-of-time fast repair plan',
      );
      quickRepairCount += 1;
    } else {
      stableRepairCount += 1;
    }
    const repairAction = useQuickRepair ? '执行快速维修并复测' : '执行标准维修并复测';
    if (captureClear && index === 0) {
      await evaluate(`(() => {
        window.__pcwAdventureScoreSamples = [];
        const sample = () => {
          const value = document.querySelector('.adventure-score-countup > span')?.textContent;
          if (value !== undefined && window.__pcwAdventureScoreSamples.at(-1) !== value) window.__pcwAdventureScoreSamples.push(value);
        };
        new MutationObserver(sample).observe(document.body, { subtree: true, childList: true, characterData: true });
        sample();
      })()`);
    }
    await activateByKeyboard('.adventure-combat-actions button', mission.id + ' keyboard repair and retest', repairAction);
    let clear;
    try {
      clear = await waitFor(
        "(() => { const toolbar = [...document.querySelectorAll('.adventure-map-toolbar')].find((item) => { const rect = item.getBoundingClientRect(); return rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.top < innerHeight; }); return { score: document.querySelector('.adventure-clear-result')?.innerText, campaign: toolbar?.querySelector('strong')?.textContent.trim() }; })()",
        (value) => value?.score?.includes(String(repairScore)) && value.campaign === `${index + 1} / 13 个岛屿已夺回`,
        mission.id + ' revenge repairs and unlocks the next campaign route',
      );
    } catch (error) {
      const savedCampaign = await evaluate(`(async () => {
        const db = await new Promise((resolve, reject) => { const request = indexedDB.open('pc-world'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
        try { return await new Promise((resolve, reject) => { const tx = db.transaction('player-progress', 'readonly'); const request = tx.objectStore('player-progress').get('local-player'); tx.oncomplete = () => resolve({ completedWorldMissionIds: request.result?.completedWorldMissionIds ?? null, cpuBestScore: request.result?.bestScores?.['world:cpu'] ?? null, cpuCompletionCount: request.result?.completionCounts?.['world:cpu'] ?? null }); tx.onerror = () => reject(tx.error); }); }
        finally { db.close(); }
      })()`);
      const progressDiagnostic = await evaluate(`(() => { const toolbars = [...document.querySelectorAll('.adventure-map-toolbar')].map((item) => { const rect = item.getBoundingClientRect(); const style = getComputedStyle(item); return { text: item.innerText.trim(), visible: rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.top < innerHeight && style.visibility === 'visible' && Number(style.opacity) > 0, opacity: style.opacity, ariaHidden: item.closest('[aria-hidden="true"]') !== null }; }); return { navProgress: document.querySelector('.game-mode-progress')?.textContent.trim(), saveWarning: document.querySelector('.save-write-warning')?.innerText.trim() ?? '', recoveryDialog: document.querySelector('.save-recovery-dialog')?.innerText.trim() ?? '', toolbars, writes: window.__pcwSaveWrites ?? [] }; })()`).catch(() => null);
      throw new Error(String(error.message) + '; persisted campaign after settlement: ' + JSON.stringify(savedCampaign) + '; progress diagnostic: ' + JSON.stringify(progressDiagnostic) + '; browser errors: ' + JSON.stringify(browserErrors.slice(-8)));
    }
    assert.ok(clear.score.includes(String(repairScore)), mission.id + ' should expose the expected strategy score');
    const recovery = await evaluate(`(() => {
      const panel = document.querySelector('.adventure-score-recovery');
      return { text: panel?.innerText ?? '', choices: [...(panel?.querySelectorAll('li') ?? [])].map(item => item.innerText) };
    })()`);
    assert.ok(crossCheckTest ? recovery.choices.some(choice => choice.includes('沿必需信标扫描') && choice.includes(`${useQuickRepair ? 92 : 100} 分`)) : useQuickRepair
      ? recovery.choices.some(choice => choice.includes('尝试标准维修') && choice.includes('100 分') && choice.includes('+8'))
      : recovery.text.includes('已达满分') && recovery.text.includes('抢时突破'),
    mission.id + ' shows an actionable next-run score or an alternate tactical goal');
    if (crossCheckTest) {
      await activateByKeyboard('.adventure-tactical-goals summary', 'open tactical awards', '本局战术目标');
      const award = crossCheckResults.at(-1)?.award;
      await waitFor("document.querySelector('.adventure-tactical-goals')?.innerText ?? ''", (text) => Boolean(award && text.includes('✓ ' + award)), `${mission.id} cross-check medal is earned on settlement`);
      Object.assign(crossCheckResults.at(-1), { score: repairScore, approach: useQuickRepair ? 'field-patch' : 'full' });
      if (!crossCheckCampaign) await captureAdventureScene('cpu-cross-check-award');
    }
    revengeClearCount += 1;
    if (captureClear && index === 0) {
      await new Promise((resolve) => setTimeout(resolve, 450));
      const pulseScreenshot = await captureAdventureScene('desktop-clear-pulse');
      const settled = await waitFor(`(() => ({ rolling: Number(document.querySelector('.adventure-score-countup > span')?.textContent), expected: Number(document.querySelector('.adventure-clear-result .sr-only')?.textContent.match(/\\d+/)?.[0]) }))()` ,
        (value) => Number.isFinite(value?.rolling) && Number.isFinite(value?.expected) && value.rolling === value.expected,
        'the 400ms score count-up settles at the mission result');
      const scoreSamples = await evaluate('window.__pcwAdventureScoreSamples ?? []');
      assert.ok(scoreSamples.length >= 2 && Number(scoreSamples[0]) === 0 && Number(scoreSamples.at(-1)) === settled.expected,
        'the visible score count-up should animate from zero to the final score');
      const resultScreenshot = await captureAdventureScene('desktop-clear-result');
      await devtools.command('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
      await new Promise((resolve) => setTimeout(resolve, 900));
      const mobileClear = await evaluate("(() => { const bounds = (selector) => { const rect = document.querySelector(selector)?.getBoundingClientRect(); return rect ? { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom } : null; }; return { viewport: innerWidth, page: document.documentElement.scrollWidth, card: bounds('.adventure-map-objective-clear'), result: bounds('.adventure-clear-result'), debrief: bounds('.adventure-debrief'), actions: bounds('.adventure-clear-actions'), dock: bounds('.game-mode-nav-hud') }; })()");
      assert.ok(mobileClear.viewport === 390 && mobileClear.page <= 390 && mobileClear.card?.left >= 0 && mobileClear.card?.right <= 390 &&
        mobileClear.result?.bottom <= mobileClear.debrief?.top && mobileClear.debrief?.bottom <= mobileClear.actions?.top &&
        mobileClear.actions?.bottom <= mobileClear.dock?.top,
      'the 390px victory card should fit without horizontal overflow or overlapping results, debrief, actions, or dock');
      const mobileScreenshot = await captureAdventureScene('390-clear-result');
      console.log(JSON.stringify({ status: 'clear-ui-captured', score: settled.expected, scoreSamples, mobileClear,
        screenshots: [pulseScreenshot, resultScreenshot, mobileScreenshot] }, null, 2));
      break;
    }
    await waitFor(
      savedCampaignProgressExpression(),
      (value) => value?.completed >= index + 1 && value?.replayCount >= index + 1 && value?.checkpoint === null,
      mission.id + ' completion and replay are durably saved before the next battle',
      30_000,
    );
    if (keyboardTabCampaign) {
      await mkdir(keyboardCampaignEvidenceDir, { recursive: true });
      const progress = { status: 'running', completed: index + 1, lastMission: mission.id,
        keyboardActionCount, keyboardTabCount, stages: keyboardStageFocus.length };
      await writeFile(path.join(keyboardCampaignEvidenceDir, 'campaign-natural-tab-progress.json'), JSON.stringify(progress, null, 2) + '\n');
      console.log(JSON.stringify(progress));
    }
  }
  if (!sceneCapturePath) {
    const expectedMissionCount = missions.length;
    assert.equal(failCount, expectedMissionCount, `${expectedMissionCount} tested mission${expectedMissionCount === 1 ? '' : 's'} should expose a playable failure and revenge path`);
    assert.equal(revengeClearCount, expectedMissionCount, 'every tested revenge run should clear its region after a correct diagnosis');
    checks.push(keyboardTabFirstTwo ? 'CPU and GPU expose failure, revenge and a fresh action window' : keyboardTabCpuOnly
      ? 'the CPU mission can fail from a wrong diagnosis, present revenge intel, and restart with a fresh action window'
      : `${missions.length} tested published regions can fail from a wrong diagnosis, present revenge intel, and restart with a fresh action window`);
    assert.equal(stableRepairCount, Math.ceil(missions.length / 2), 'the tested standard repairs should use the stable full repair strategy');
    assert.equal(quickRepairCount, Math.floor(missions.length / 2), 'the tested quick repairs should exercise the faster scored repair tradeoff');
    checks.push(keyboardTabFirstTwo ? 'CPU stable repair scores 100 and GPU quick repair scores 92' : keyboardTabCpuOnly
      ? `the CPU stable repair scores ${crossCheckTest ? 95 : 100} points after the keyboard-only revenge run`
      : crossCheckCampaign ? `${missions.length} cross-check runs clear: ${Math.ceil(missions.length / 2)} stable repairs score 95 and ${Math.floor(missions.length / 2)} quick repairs score 87`
        : 'all 13 revenge runs clear and unlock their regions: seven stable repairs score 100 and six quick repairs trade 8 points for time');

  const expectedPersistedMissionCount = missions.length;
  const persistedCampaign = await waitFor(
    savedCampaignProgressExpression(),
    (value) => value?.completed === expectedPersistedMissionCount && value?.replayCount === expectedPersistedMissionCount && value?.checkpoint === null,
    `${expectedPersistedMissionCount} clear${expectedPersistedMissionCount === 1 ? '' : 's'}, best replays, and the empty battle checkpoint are saved before refresh`,
    30_000,
  );
  checks.push(`local save durably contains ${persistedCampaign.completed} campaign clears and ${persistedCampaign.replayCount} best replays before refresh`);
  const lastMission = missions.at(-1);
  if (crossCheckCampaign && !singleMission && lastMission) {
    await waitFor(
      `(() => { const button = document.querySelector(${JSON.stringify(`.adventure-map-marker[data-world="${lastMission.id}"]`)}); const style = button && getComputedStyle(button); const rect = button?.getBoundingClientRect(); return Boolean(button && !button.disabled && style?.visibility === 'visible' && rect && rect.width > 0 && rect.height > 0 && rect.left >= 0 && rect.top >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight); })()`,
      Boolean,
      `${lastMission.id} final campaign marker remains visible after all regions are cleared`,
    );
    const finalMarker = await evaluate(`(() => { const button = document.querySelector(${JSON.stringify(`.adventure-map-marker[data-world="${lastMission.id}"]`)}); const rect = button?.getBoundingClientRect(); const marker = button?.querySelector('span'); const point = marker?.getBoundingClientRect(); const x = point ? (point.left + point.right) / 2 : 0; const y = point ? (point.top + point.bottom) / 2 : 0; const hit = document.elementFromPoint(x, y); return { world: button?.dataset.world, visibility: button ? getComputedStyle(button).visibility : null, rect: rect?.toJSON() ?? null, hitReceivesClick: Boolean(button && hit instanceof Node && button.contains(hit)), hitTag: hit?.tagName ?? null, x, y }; })()`);
    assert.ok(finalMarker.hitReceivesClick, `${lastMission.id} final campaign marker receives pointer hit: ${JSON.stringify(finalMarker)}`);
    projectedMarkerResults.push({ world: finalMarker.world, label: 'final cleared campaign marker', point: { x: finalMarker.x, y: finalMarker.y }, landing: finalMarker, viewport: await evaluate('({ width: innerWidth, height: innerHeight })') });
    checks.push(`${lastMission.id} final cleared marker is visible and receives a real pointer hit after full campaign completion`);
  }
  const reloadStartedAt = Date.now();
  await devtools.command('Page.reload', { ignoreCache: true });
  await waitFor("document.readyState", (value) => value !== 'loading', 'the refreshed campaign document is parsed');
  await waitFor(
    "(() => { const toolbars = [...document.querySelectorAll('.adventure-map-toolbar')]; const visibleToolbar = toolbars.find((item) => { const rect = item.getBoundingClientRect(); return rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.top < innerHeight; }); return { campaign: visibleToolbar?.querySelector('strong')?.textContent.trim(), toolbars: toolbars.map((item) => item.innerText.trim()), markers: document.querySelectorAll('.adventure-map-marker').length, replay: [...document.querySelectorAll('.adventure-replay-trigger')].map((text) => text.textContent.trim()) }; })()",
    (value) => value?.campaign === `${expectedPersistedMissionCount} / 13 个岛屿已夺回` && value.markers === 13 && value.replay?.some((text) => text.includes('回放最佳成绩')),
    'saved campaign progress and the best replay survive a page refresh',
    45_000,
  );
  checks.push(`${expectedPersistedMissionCount} tested regions and best replays became visible ${Date.now() - reloadStartedAt}ms after reload`);
  await waitFor(
    "document.querySelector('.adventure-map-marker[data-world=\"cpu\"]')?.dataset.world ?? ''",
    (value) => value === 'cpu',
    'the remounted campaign map exposes the CPU region marker after hydration',
  );
  const cpuMarkerProbe = await evaluate("(() => { const item = document.querySelector('.adventure-map-marker[data-world=\"cpu\"]'); return { world: item?.dataset.world ?? null, label: item?.getAttribute('aria-label') ?? null, text: item?.textContent.trim() ?? null, html: item?.outerHTML ?? null, count: document.querySelectorAll('.adventure-map-marker').length }; })()");
  assert.equal(cpuMarkerProbe.world, 'cpu', 'the unlocked CPU region marker must expose its stable world ID: ' + JSON.stringify(cpuMarkerProbe));
  assert.ok(cpuMarkerProbe.label, 'the unlocked CPU region marker must have an accessible label: ' + JSON.stringify(cpuMarkerProbe));
  if (keyboardTabCpuOnly) {
    await waitFor(
      "({ id: document.querySelector('.adventure-map-marker-active')?.dataset.world, label: document.querySelector('.adventure-map-marker-active')?.getAttribute('aria-label') })",
      (value) => value?.id === 'cpu' && value.label === cpuMarkerProbe.label,
      'the CPU region remains selected after refresh before opening its replay',
    );
  } else if (keyboardTabCampaign || keyboardTabFirstTwo) {
    await activateByNaturalTab('.adventure-map-marker[data-world="cpu"]', 'select saved CPU region');
    await waitFor(
      "document.querySelector('.adventure-map-marker-active')?.dataset.world",
      (value) => value === 'cpu',
      'the CPU region becomes selected with the keyboard',
    );
  } else {
    await click('.adventure-map-marker[data-world="cpu"]', 'select the CPU region replay');
    await waitFor(
      "({ id: document.querySelector('.adventure-map-marker-active')?.dataset.world, label: document.querySelector('.adventure-map-marker-active')?.getAttribute('aria-label') })",
      (value) => value?.id === 'cpu' && value.label === cpuMarkerProbe.label,
      'the CPU region becomes selected before opening its replay',
    );
  }
  await waitFor("Boolean(document.querySelector('.adventure-replay-trigger-idle'))", Boolean, 'saved best replay remains available after selecting a cleared region');
  await activateByKeyboard('.adventure-replay-trigger', 'open saved CPU replay with keyboard', '回放最佳成绩');
  await waitFor("Boolean(document.querySelector('.adventure-replay-panel'))", Boolean, 'saved mission replay opens after refresh');
  let replayRange;
  if (naturalKeyboard) {
    assert.equal(await focusMatches('.adventure-replay-shade button[aria-label="关闭回放"]', ''), true, 'replay opens with focus on its close button');
    await pressKey('Shift+Tab');
    keyboardTabCount += 1;
    assert.equal(await focusMatches('.adventure-replay-actions button:last-child', ''), true, 'Shift+Tab wraps to the last replay control');
    await pressKey('Tab');
    keyboardTabCount += 1;
    assert.equal(await focusMatches('.adventure-replay-shade button[aria-label="关闭回放"]', ''), true, 'Tab wraps back to the replay close button');
    keyboardFocusTrace.push({ label: 'replay dialog focus cycle', action: 'Shift+Tab/Tab', control: await readFocusedControl() });
    const timelineFocus = await focusByNaturalTab('.adventure-replay-timeline input', 'focus the saved replay timeline');
    await pressKey('End');
    keyboardFocusTrace.push({ label: 'saved replay timeline', action: 'End', control: timelineFocus });
    replayRange = await waitFor(
      "(() => { const input = document.querySelector('.adventure-replay-timeline input'); return input ? { value: Number(input.value), max: Number(input.max) } : null; })()",
      (value) => value && value.value === value.max,
      'End moves the keyboard-controlled replay timeline to its final state',
    );
    if (keyboardReplayControls) {
      const next = '.adventure-replay-events button:last-child';
      const previous = '.adventure-replay-events button:first-child';
      await focusByNaturalTab(next, 'focus next replay action at the end');
      const readBoundary = () => evaluate(`(() => {
        const input = document.querySelector('.adventure-replay-timeline input');
        const buttons = [...document.querySelectorAll('.adventure-replay-events button')];
        return { tick: Number(input.value), min: Number(input.min), max: Number(input.max),
          previousDisabled: buttons[0].getAttribute('aria-disabled'), nextDisabled: buttons[1].getAttribute('aria-disabled') };
      })()`);
      const end = await readBoundary();
      assert.equal(end.nextDisabled, 'true');
      await pressKey('Enter');
      assert.deepEqual(await readBoundary(), end, 'next at the end does not change the replay');
      assert.equal(await focusMatches(next, ''), true, 'unavailable next retains focus');
      await pressKey('Shift+Tab');
      assert.equal(await focusMatches(previous, ''), true);
      await pressKey('Enter');
      const earlier = await readBoundary();
      assert.ok(earlier.tick < end.tick, 'previous moves to an earlier action');
      await pressKey('Tab');
      assert.equal(await focusMatches(next, ''), true);
      for (let attempt = 0; attempt < 30; attempt += 1) {
        const boundary = await readBoundary();
        if (boundary.tick === boundary.max) break;
        await pressKey('Enter');
        assert.equal(await focusMatches(next, ''), true, 'next retains focus when it reaches the end');
      }
      const final = await readBoundary();
      assert.equal(final.tick, final.max);
      keyboardFocusTrace.push({ label: 'replay action boundaries', action: 'Enter/Shift+Tab/Tab', end, earlier, final });
      checks.push('replay action boundaries retain keyboard focus and reject unavailable jumps');
    }
  } else {
    replayRange = await evaluate(`(() => {
      const input = document.querySelector('.adventure-replay-timeline input');
      if (!input) return false;
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(input, input.max);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`);
  }
  assert.ok(naturalKeyboard
    ? replayRange && replayRange.value === replayRange.max
    : replayRange === true,
  'saved replay timeline is missing or could not be moved to its final state');
  const replayProof = await waitFor(
    "document.querySelector('.adventure-replay-verification')?.textContent.trim()",
    (value) => value?.includes('终局状态校验通过') && value.includes(crossCheckTest ? '95 分' : '100 分'),
    'saved replay reaches a verified final state',
  );
  assert.match(replayProof, /终局状态校验通过/);
  if (realVisibility) {
    const original = await devtools.command('Target.getTargetInfo');
    assert.ok(original.targetInfo?.targetId, 'the game tab has a target ID');
    const other = await devtools.command('Target.createTarget', { url: 'about:blank', background: true });
    // Use a real foreground tab to change document.visibilityState.
    await focusByNaturalTab('.adventure-replay-actions button:last-child', 'rewind replay for visibility test');
    await pressKey('Enter');
    await focusByNaturalTab('.adventure-replay-speed select', 'focus replay speed');
    await pressKey('Home');
    await waitFor("document.querySelector('.adventure-replay-speed select')?.value", value => value === '0.25', 'slow replay speed selected');
    await focusByNaturalTab('.adventure-replay-actions button:first-child', 'play replay for visibility test');
    await pressKey('Enter');
    const timeline = "Number(document.querySelector('.adventure-replay-timeline input')?.value)";
    const before = await waitFor(timeline, value => value > 0 && value < replayRange.max, 'replay advances in foreground');
    try {
      await devtools.command('Target.activateTarget', { targetId: other.targetId });
      await waitFor('document.hidden && document.visibilityState === "hidden"', Boolean, 'game tab is genuinely hidden', 10000);
      const hiddenTick = await evaluate(timeline);
      assert.ok(hiddenTick < replayRange.max, `replay must still be playing when hidden: ${JSON.stringify({ before, hiddenTick, replayRange })}`);
      await new Promise(resolve => setTimeout(resolve, 1500));
      assert.equal(await evaluate(timeline), hiddenTick, 'background playback stays paused');
      await devtools.command('Target.activateTarget', { targetId: original.targetInfo.targetId });
      await waitFor('!document.hidden && document.visibilityState === "visible"', Boolean, 'game tab is visible again', 10000);
      const resumed = await waitFor(timeline, value => value > hiddenTick, 'replay resumes after tab activation');
      assert.ok(resumed - hiddenTick < 12, `background time must not be added to playback: ${JSON.stringify({ hiddenTick, resumed })}`);
      keyboardFocusTrace.push({ label: 'real browser tab visibility', before, hiddenTick, resumed });
      checks.push('real tab backgrounding pauses replay and foreground activation resumes it');
    } finally {
      await devtools.command('Target.closeTarget', { targetId: other.targetId }).catch(() => undefined);
    }
  }
  if (naturalKeyboard) {
    await pressKey('Escape');
    await waitFor("!document.querySelector('.adventure-replay-shade')", Boolean, 'Escape closes the replay dialog');
    await waitFor("Boolean(document.activeElement?.matches('.adventure-replay-trigger'))", Boolean, 'focus returns to the replay trigger');
    keyboardFocusTrace.push({ label: 'close replay', action: 'Escape', control: await readFocusedControl() });
  }
  checks.push('after campaign refresh, a saved best-run replay reproduces its verified final state');

    checks.push(`keyboard Enter activated ${keyboardActionCount} visible mission/map/scan/diagnosis/repair/replay controls across ${expectedPersistedMissionCount === 1 ? 'the CPU mission' : keyboardTabFirstTwo ? 'the CPU and GPU missions' : 'the campaign'}`);
    if (naturalKeyboard) {
      const scope = crossCheckTest ? 'cross-check' : realVisibility ? 'real-visibility' : keyboardReplayControls ? 'replay-controls' : keyboardTabCpuOnly ? 'cpu' : keyboardTabFirstTwo ? 'first-two' : 'campaign';
      checks.push(`natural Tab/Shift+Tab reached ${scope} mission actions and replay timeline; ${keyboardTabCount} Tab moves recorded, with focus retention/loss recorded after each Enter stage`);
      const reportPath = path.join(keyboardCampaignEvidenceDir, `${scope}-natural-tab-report.json`);
      await mkdir(path.dirname(reportPath), { recursive: true });
      const report = { status: 'passed', mode: `${scope}-natural-keyboard`, viewport: sceneViewport,
        keyboardActionCount, keyboardTabCount, reverseNavigationProbed, keyboardStageFocus,
        keyboardFocusScreenshotPath: keyboardFocusScreenshotPath ? path.relative(process.cwd(), keyboardFocusScreenshotPath).replaceAll('\\', '/') : null,
        keyboardFocusTrace, checks };
      await writeFile(reportPath, JSON.stringify(report, null, 2) + '\n');
      if (keyboardTabCampaign) {
        await writeFile(path.join(keyboardCampaignEvidenceDir, 'campaign-natural-tab-progress.json'),
          JSON.stringify({ status: 'passed', completed: expectedPersistedMissionCount, report: path.basename(reportPath) }, null, 2) + '\n');
      }
      console.log(JSON.stringify({ status: 'passed', mode: `${scope}-natural-keyboard`, viewport: sceneViewport,
        keyboardActionCount, keyboardTabCount, reverseNavigationProbed, stages: keyboardStageFocus.length,
        report: path.relative(process.cwd(), reportPath).replaceAll('\\', '/'),
        focusScreenshot: report.keyboardFocusScreenshotPath, checks }, null, 2));
    } else {
      if (crossCheckCampaign && !singleMission) {
        assert.equal(crossCheckResults.length, missions.length, `${missions.length} tested regions earned their cross-check awards`);
        const directory = path.resolve('docs/evidence/2026-12-18/adventure-cross-check');
        await mkdir(directory, { recursive: true });
        const reportName = missionThrough ? `campaign-cross-check-through-${missionThrough}-report.json` : 'campaign-cross-check-report.json';
        await writeFile(path.join(directory, reportName), JSON.stringify({ status: 'passed', viewport: sceneViewport, inputMode: 'focused Enter activation', missionThrough: missionThrough ?? null, results: crossCheckResults, projectedMarkers: projectedMarkerResults }, null, 2) + '\n');
      }
      console.log(JSON.stringify({ status: 'passed', mode: crossCheckCampaign ? 'campaign-cross-check' : 'campaign-keyboard-activation', viewport: sceneViewport, keyboardActionCount, checks, projectedMarkers: projectedMarkerResults }, null, 2));
    }
  }
  }
} finally {
  if (previewServer) await new Promise((resolve) => previewServer.httpServer.close(resolve));
  if (viteServer) await viteServer.close();
  if (devtools?.socket.readyState === WebSocket.OPEN) devtools.socket.close();
  if (edge && edge.exitCode === null) {
    edge.kill();
    await Promise.race([
      new Promise((resolve) => edge.once('close', resolve)),
      new Promise((resolve) => setTimeout(resolve, 3_000)),
    ]);
  }
  if (profile) {
    const tempRoot = path.resolve(os.tmpdir());
    if (!profile.startsWith(tempRoot + path.sep)) cleanupError = new Error('Refusing to remove Edge profile outside the temp directory.');
    else {
      await new Promise((resolve) => setTimeout(resolve, 250));
      for (let attempt = 0; attempt < 8; attempt += 1) {
        try {
          await rm(profile, { recursive: true, force: true, maxRetries: 3, retryDelay: 150 });
          break;
        } catch (error) {
          if (attempt === 7 || !['EBUSY', 'EPERM'].includes(error?.code)) {
            cleanupError = error;
            break;
          }
          await new Promise((resolve) => setTimeout(resolve, 300));
        }
      }
    }
  }
}
if (cleanupError) throw cleanupError;
