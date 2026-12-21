import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer as createTcpServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';

const webOrigin = process.env.PCWORLD_BROWSER_TEST_WEB ?? 'http://127.0.0.1:5174';
const edgePath = [
  process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
  process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
].filter(Boolean).find(existsSync);
if (!edgePath) throw new Error('Microsoft Edge is required for the isolated defense resume check.');

let edge;
let devtools;
let profile;
let testError;
let cleanupError;
const checks = [];
let evidenceDirectory;
const noScreenshots = process.argv.includes('--no-screenshots');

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

async function waitFor(expression, predicate, label, timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs;
  let value;
  while (Date.now() < deadline) {
    value = await evaluate(expression);
    if (predicate(value)) return value;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  const tail = await evaluate("document.body?.innerText.slice(-1000) ?? ''").catch(() => '');
  throw new Error(label + ' timed out; last state: ' + JSON.stringify(value) + '; page tail: ' + JSON.stringify(tail));
}

async function click(selector, label, text = '') {
  const target = await evaluate(`(() => {
    const items = [...document.querySelectorAll(${JSON.stringify(selector)})];
    const button = items.find((item) => !item.disabled && (
        item.textContent.includes(${JSON.stringify(text)}) ||
        item.getAttribute('aria-label')?.includes(${JSON.stringify(text)})
      ));
    if (!button) return { clicked: false, matches: items.map((item) => ({ text: item.textContent.trim(), aria: item.getAttribute('aria-label'), disabled: item.disabled, html: item.outerHTML })) };
    button.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
    const rect = button.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0 ? { clicked: true, x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, viewportWidth: window.innerWidth, viewportHeight: window.innerHeight } : null;
  })()`);
  assert.equal(target?.clicked, true, 'button unavailable or not visible: ' + label + ' ' + JSON.stringify(target));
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

async function tabUntil(selector, label, maxTabs = 20) {
  for (let index = 0; index <= maxTabs; index += 1) {
    if (await evaluate(`document.activeElement?.matches(${JSON.stringify(selector)}) ?? false`)) return index;
    await pressKey('Tab');
  }
  const focused = await evaluate("document.activeElement?.outerHTML?.slice(0, 220) ?? 'no active element'");
  throw new Error('Keyboard could not focus ' + label + '; last focus=' + focused);
}

async function captureScreenshot(name) {
  if (!evidenceDirectory || noScreenshots) return null;
  await mkdir(evidenceDirectory, { recursive: true });
  const screenshot = await devtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
  const filePath = path.join(evidenceDirectory, name + '.png');
  await writeFile(filePath, Buffer.from(screenshot.data, 'base64'));
  return filePath;
}

async function readCheckpointSummary() {
  return evaluate(`(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('pc-world');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('player-progress', 'readonly');
      const request = tx.objectStore('player-progress').get('local-player');
      request.onsuccess = () => { db.close(); resolve({
        commands: request.result?.freeLabCheckpoint?.experimentCommands?.length ?? 0,
        seconds: request.result?.freeLabCheckpoint?.experimentSeconds ?? 0,
        sharedTick: request.result?.sharedComputer?.tick ?? null,
        checkpointTick: request.result?.freeLabCheckpoint?.computer?.tick ?? null,
      }); };
      request.onerror = () => { db.close(); reject(request.error); };
    });
  })()`);
}

async function waitForCheckpointCommandCount(expected, label) {
  const deadline = Date.now() + 20_000;
  let count;
  while (Date.now() < deadline) {
    count = (await readCheckpointSummary()).commands;
    if (count === expected) return count;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(label + ' timed out; last command count: ' + count);
}

async function startEdge() {
  const port = await reserveLoopbackPort();
  profile = await mkdtemp(path.join(path.resolve(os.tmpdir()), 'pcw-free-lab-resume-'));
  edge = spawn(edgePath, [
    '--headless=new', '--edge-skip-compat-layer-relaunch', '--no-first-run', '--disable-extensions', '--disable-background-mode',
    ...(noScreenshots ? ['--disable-webgl'] : ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader']),
    '--disable-breakpad', '--disable-crash-reporter', '--disable-features=Crashpad',
    '--remote-debugging-port=' + port,
    '--user-data-dir=' + profile,
    'about:blank',
  ], { windowsHide: true, stdio: 'ignore' });
  for (let attempt = 0; attempt < 200; attempt += 1) {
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
  const health = await fetch(webOrigin, { signal: AbortSignal.timeout(5_000) });
  assert.equal(health.ok, true, 'local game page is unavailable');
  await startEdge();
  await devtools.command('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await devtools.command('Page.navigate', { url: webOrigin + '/' });
  await waitFor(
    "Boolean(document.querySelector('nav.game-mode-nav button[aria-label=\"硬件防线\"]:not(:disabled)'))",
    Boolean,
    'the game profile finishes loading',
  );
  await click('nav.game-mode-nav button[aria-controls="game-mode-overflow"]', 'open more game modes', '更多');
  await click('#game-mode-overflow button', 'open the virtual hardware lab', '自由实验室');
  await waitFor(
    "({ title: document.querySelector('#free-lab-title')?.textContent.trim(), workload: document.querySelector('.lab-workload-list .lab-choice-active')?.textContent.trim() })",
    (value) => value?.title === '自由实验室' && value.workload === '1080p 游戏',
    'the virtual hardware lab opens on its initial workload',
  );
  evidenceDirectory = path.resolve('docs/evidence/2026-12-13/free-lab-pc-' + new Date().toISOString().replace(/[:.]/g, '-'));
  await evaluate('window.scrollTo(0, 0)');
  const desktopLayout = await evaluate("(() => ({ viewport: window.innerWidth, clientWidth: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth, telemetry: (() => { const rect = document.querySelector('.lab-metric-grid')?.getBoundingClientRect(); return rect ? { width: rect.width, height: rect.height } : null; })(), main: document.querySelector('.lab-main-column')?.getBoundingClientRect().width ?? 0, side: document.querySelector('.lab-side-column')?.getBoundingClientRect().width ?? 0 }))()");
  assert.equal(desktopLayout.viewport, 1440, 'free lab PC walkthrough uses a 1440px CSS viewport');
  assert.ok(desktopLayout.scrollWidth <= desktopLayout.clientWidth + 1, 'free lab desktop must not overflow horizontally');
  assert.ok(desktopLayout.telemetry?.width > 0 && desktopLayout.telemetry?.height > 0 && desktopLayout.main > 0 && desktopLayout.side > 0, 'desktop telemetry board and both working columns render');
  const desktopTargets = await evaluate("(() => [...document.querySelectorAll('.lab-workload-list button, .lab-world-row select, .lab-fault-controls select, .lab-fault-controls button, .lab-prediction-option, .lab-lock-button, .lab-run-actions button, .lab-ab-actions button, .lab-cache-challenge-button, .lab-scheduler-actions button')].map((item) => ({ label: item.textContent.trim() || item.getAttribute('aria-label') || item.tagName, height: Math.round(item.getBoundingClientRect().height) })))()");
  assert.ok(desktopTargets.length >= 15 && desktopTargets.every((target) => target.height >= 44), 'desktop lab controls meet the 44px target: ' + JSON.stringify(desktopTargets));
  await captureScreenshot('experiment-start');
  checks.push('1440×900 desktop workspace renders the telemetry board, lab controls, and prediction panel without horizontal overflow; all primary controls are at least 44px: ' + JSON.stringify({ ...desktopLayout, desktopTargets }));
  await click('.lab-ab-actions button', 'record the A baseline', '记录当前状态为 A');
  await click('.lab-fault-controls button', 'inject a cooling fault into B', '降低健康度 45%');
  await captureScreenshot('fault-injected');
  await click('.lab-run-actions button', 'run the first A/B second', '运行 1 秒模拟');
  await click('.lab-prediction-options button', 'lock a prediction target', 'GPU');
  const lockTabs = await tabUntil('.lab-lock-button', 'the free-lab prediction lock control');
  assert.ok(lockTabs > 0 && lockTabs <= 20, 'Tab reaches the free-lab prediction lock in the full keyboard focus order: ' + lockTabs);
  await pressKey('Enter');
  await waitFor("document.querySelector('.lab-locked-feedback')?.textContent.trim() ?? ''", (value) => value.includes('已锁定'), 'keyboard Enter locks the selected free-lab prediction');
  checks.push('Tab/Enter can reach and activate the free-lab prediction lock');
  await captureScreenshot('prediction-locked');
  await click('.lab-run-actions button', 'run the second A/B second', '运行 1 秒模拟');
  await waitForCheckpointCommandCount(1, 'the cooling command is saved in the A/B checkpoint');
  const runActionLayout = await evaluate("(() => [...document.querySelectorAll('.lab-run-actions button')].map((item) => { const rect = item.getBoundingClientRect(); return { label: item.textContent.trim(), left: Math.round(rect.left), right: Math.round(rect.right), width: Math.round(rect.width), height: Math.round(rect.height), whiteSpace: getComputedStyle(item).whiteSpace }; }))()");
  assert.equal(runActionLayout.length, 2, 'completed prediction shows run and retry actions side by side');
  assert.ok(runActionLayout[0].width >= 180 && runActionLayout[1].width >= 96 && runActionLayout.every((item) => item.height >= 44), 'run and retry actions keep usable widths and heights: ' + JSON.stringify(runActionLayout));
  assert.ok(runActionLayout[0].right < runActionLayout[1].left, 'run and retry actions do not overlap: ' + JSON.stringify(runActionLayout));
  checks.push('post-run primary and retry actions remain side-by-side, readable, and non-overlapping: ' + JSON.stringify(runActionLayout));
  const beforeRefresh = await evaluate("({ status: document.querySelector('.lab-save-status')?.textContent.trim(), heading: document.querySelector('.lab-ab-result-heading')?.textContent.trim(), proof: document.querySelector('.lab-ab-replay-proof code')?.textContent.trim(), locked: document.querySelector('.lab-locked-feedback')?.textContent.trim(), ticks: document.querySelector('#lab-world')?.parentElement?.textContent.trim(), table: document.querySelector('.lab-ab-table')?.innerText })");
  assert.match(beforeRefresh.heading, /同负载运行 2 秒/);
  assert.match(beforeRefresh.locked, /已锁定|模拟器识别到/);
  await captureScreenshot('ab-complete');
  checks.push('the A baseline, cooling intervention, two simulated seconds, and locked prediction are persisted');

  await devtools.command('Page.reload', { ignoreCache: true });
  await waitFor(
    "Boolean(document.querySelector('nav.game-mode-nav button[aria-controls=\"game-mode-overflow\"]:not(:disabled)'))",
    Boolean,
    'the game shell reopens after refresh',
  );
  await click('nav.game-mode-nav button[aria-controls="game-mode-overflow"]', 'open more game modes after refresh', '');
  await click('#game-mode-overflow button', 'reopen the virtual hardware lab', '自由实验室');
  await waitFor(
    "({ status: document.querySelector('.lab-save-status')?.textContent.trim(), heading: document.querySelector('.lab-ab-result-heading')?.textContent.trim(), proof: document.querySelector('.lab-ab-replay-proof code')?.textContent.trim(), locked: document.querySelector('.lab-locked-feedback')?.textContent.trim(), ticks: document.querySelector('#lab-world')?.parentElement?.textContent.trim(), table: document.querySelector('.lab-ab-table')?.innerText })",
    (value) => value?.status?.includes('实验状态已恢复') && value.heading?.includes('同负载运行 2 秒') && value.proof === beforeRefresh.proof && value.locked?.includes('模拟器识别到') && value.table === beforeRefresh.table,
    'the exact A/B experiment and locked prediction are restored after refresh',
  );
  await captureScreenshot('ab-resumed');
  checks.push('refresh restores the same A/B result fingerprint, telemetry table, locked prediction, and simulation duration');
  await click('.lab-run-actions button', 'unlock the prediction for a new experiment', '再次预测');
  await click('.lab-ab-actions button', 'record a new baseline for boundary testing', '记录当前状态为 A');
  const commandLimit = await evaluate(`(async () => {
    for (let index = 1; index <= 50; index++) {
      const button = document.querySelector('.lab-fault-button');
      if (!button || button.disabled) throw new Error('fault control unavailable at ' + index);
      button.click();
      for (let attempt = 0; attempt < 100 && !document.querySelector('.lab-ab-plan')?.innerText.includes(index + ' / 50'); attempt++)
        await new Promise((resolve) => setTimeout(resolve, 10));
    }
    return { disabled: document.querySelector('.lab-fault-button')?.disabled,
      warning: document.body.innerText.includes('B 方案已记录 50 条操作') };
  })()`);
  assert.deepEqual(commandLimit, { disabled: true, warning: true }, 'the command limit locks edits and explains how to continue');
  await waitForCheckpointCommandCount(50, 'the full command budget is saved before rebasing');
  await click('.lab-locked-feedback button', 'rebase after reaching the command limit', '以当前状态重新记录 A');
  const timeLimit = await evaluate(`(async () => {
    for (let second = 1; second <= 60; second++) {
      const button = document.querySelector('.lab-run-actions .primary-button');
      if (!button || button.disabled) throw new Error('run control unavailable at ' + second);
      button.click();
      for (let attempt = 0; attempt < 200 && !document.querySelector('.lab-ab-result-heading')?.innerText.includes('运行 ' + second + ' 秒'); attempt++)
        await new Promise((resolve) => setTimeout(resolve, 10));
    }
    return { disabled: document.querySelector('.lab-run-actions .primary-button')?.disabled,
      warning: document.body.innerText.includes('A/B 对照已运行 60 秒') };
  })()`);
  assert.deepEqual(timeLimit, { disabled: true, warning: true }, 'the duration limit stops safely and retains the result');
  let savedLimit;
  for (let attempt = 0; attempt < 100; attempt++) {
    savedLimit = await readCheckpointSummary();
    if (savedLimit.seconds === 60) break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.equal(savedLimit.seconds, 60, 'the full duration is saved');
  assert.equal(savedLimit.sharedTick, savedLimit.checkpointTick, 'the shared computer matches the saved lab checkpoint after resuming');
  await devtools.command('Page.navigate', { url: webOrigin + '/?lab-limit-reload=1' });
  await waitFor("location.search === '?lab-limit-reload=1' && Boolean(document.querySelector('nav.game-mode-nav button[aria-controls=\"game-mode-overflow\"]:not(:disabled)'))", Boolean, 'the shell returns after saving the duration limit');
  await click('nav.game-mode-nav button[aria-controls="game-mode-overflow"]', 'open more game modes', '');
  await click('#game-mode-overflow button', 'reopen the duration-limited lab', '自由实验室');
  await waitFor("Boolean(document.querySelector('.lab-run-actions .primary-button')?.disabled && document.body.innerText.includes('A/B 对照已运行 60 秒'))",
    Boolean, 'the saved duration limit is restored');
  await click('.lab-locked-feedback button', 'rebase after reaching the time limit', '以当前状态重新记录 A');
  assert.equal(await evaluate("document.querySelector('.lab-run-actions .primary-button')?.disabled"), false);
  checks.push('50-command and 60-second limits preserve the experiment and allow a new baseline');
  console.log(JSON.stringify({ status: 'passed', checks, noScreenshots, evidenceDirectory: noScreenshots ? null : evidenceDirectory }, null, 2));
} catch (error) {
  testError = error;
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
    await Promise.race([
      new Promise((resolve) => edge.once('close', resolve)),
      new Promise((resolve) => setTimeout(resolve, 3_000)),
    ]);
  }
  if (profile) {
    const tempRoot = path.resolve(os.tmpdir());
    if (!profile.startsWith(tempRoot + path.sep)) cleanupError = new Error('Refusing to remove Edge profile outside the temp directory.');
    else {
      for (let attempt = 0; attempt < 5; attempt += 1) {
        try {
          await rm(profile, { recursive: true, force: true });
          break;
        } catch (error) {
          if (attempt === 4) cleanupError = error;
          else await new Promise((resolve) => setTimeout(resolve, 150 * (attempt + 1)));
        }
      }
    }
  }
}
if (testError) throw testError;
if (cleanupError) throw cleanupError;
