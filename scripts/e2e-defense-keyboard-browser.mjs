import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer as createTcpServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';

const webOrigin = process.env.PCWORLD_BROWSER_TEST_WEB ?? 'http://127.0.0.1:4173';
const browserPath = [
  process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Google', 'Chrome', 'Application', 'chrome.exe'),
  process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
  process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
].filter(Boolean).find(existsSync);
if (!browserPath) throw new Error('Chrome or Microsoft Edge is required for the isolated keyboard-flow check.');

let browser;
let devtools;
let profile;
let cleanupError;
const checks = [];
const errors = [];
const evidenceDirectory = path.resolve('docs/evidence', new Date().toISOString().slice(0, 10), `hardware-defense-keyboard-${new Date().toISOString().replaceAll(':', '-').replaceAll('.', '-')}`);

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
    if (message.method === 'Runtime.exceptionThrown') {
      errors.push(message.params.exceptionDetails?.exception?.description ?? message.params.exceptionDetails?.text ?? 'uncaught browser exception');
    } else if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
      errors.push(message.params.args?.map((argument) => argument.value ?? argument.description ?? '').join(' '));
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
  if (response.exceptionDetails) throw new Error(JSON.stringify(response.exceptionDetails, null, 2));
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
  throw new Error(`${label} timed out; last state: ${JSON.stringify(value)}; page tail: ${JSON.stringify(tail)}; browser errors: ${JSON.stringify(errors.slice(-8))}; checks: ${JSON.stringify(checks)}`);
}

async function press(key, code, virtualKeyCode, modifiers = 0) {
  const text = key === 'Enter' ? '\r' : key === ' ' ? ' ' : undefined;
  const event = { key, code, windowsVirtualKeyCode: virtualKeyCode, nativeVirtualKeyCode: virtualKeyCode, modifiers, ...(text ? { text, unmodifiedText: text } : {}) };
  await devtools.command('Input.dispatchKeyEvent', { type: 'keyDown', ...event });
  await devtools.command('Input.dispatchKeyEvent', { type: 'keyUp', ...event });
}

async function tabUntil(selector, label, maxTabs = 160) {
  for (let count = 0; count <= maxTabs; count += 1) {
    if (await evaluate(`document.activeElement?.matches(${JSON.stringify(selector)}) ?? false`)) return count;
    await press('Tab', 'Tab', 9);
  }
  const focused = await evaluate("document.activeElement?.outerHTML?.slice(0, 240) ?? 'no active element'");
  throw new Error(`Keyboard Tab could not reach ${label}; last focus: ${focused}`);
}

async function activate(selector, label) {
  const tabs = await tabUntil(selector, label);
  await press('Enter', 'Enter', 13);
  return tabs;
}

async function saveEvidence(name, selector) {
  const bounds = await evaluate(`(() => {
    const element = document.querySelector(${JSON.stringify(selector)});
    element?.scrollIntoView({ block: 'center', behavior: 'instant' });
    const rect = element.getBoundingClientRect();
    return { x: rect.x + scrollX, y: rect.y + scrollY, width: rect.width, height: rect.height, scale: 1 };
  })()`);
  const screenshot = await devtools.command('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: bounds });
  await mkdir(evidenceDirectory, { recursive: true });
  await writeFile(path.join(evidenceDirectory, name), Buffer.from(screenshot.data, 'base64'));
}

async function startBrowser() {
  const port = await reserveLoopbackPort();
  profile = await mkdtemp(path.join(path.resolve(os.tmpdir()), 'pcw-defense-keyboard-'));
  browser = spawn(browserPath, [
    '--headless=new', '--no-first-run', '--disable-extensions', '--disable-background-mode',
    '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader',
    '--disable-breakpad', '--disable-crash-reporter', '--disable-features=Crashpad',
    '--remote-debugging-port=' + port,
    '--user-data-dir=' + profile,
    'about:blank',
  ], { windowsHide: true, stdio: 'ignore' });
  for (let attempt = 0; attempt < 400; attempt += 1) {
    if (browser.exitCode !== null) throw new Error('Isolated browser exited before its debugging endpoint was ready.');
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
    } catch { /* The browser is still starting. */ }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('Isolated browser debugging endpoint did not become ready.');
}

async function resolveWave(number, final = false) {
  const selector = '.tower-resolve:not(:disabled)';
  await tabUntil(selector, `迎击第 ${number} 波`);
  await press('Enter', 'Enter', 13);
  if (final) {
    await waitFor('document.querySelector(".tower-result strong")?.textContent.trim()', (value) => value === '防线守住了', `wave ${number} ends in victory`, 45_000);
  } else {
    await waitFor('({ label: document.querySelector(".tower-resolve")?.textContent.trim(), disabled: document.querySelector(".tower-resolve")?.disabled })', (value) => value?.label === `迎击第 ${number + 1} 波` && !value.disabled, `wave ${number} settles`, 45_000);
  }
}

async function maintain(slot, actionSelector, label) {
  const slotSelector = `.tower-map-slot-nav button[data-tower-slot="${slot}"]`;
  await activate(slotSelector, `slot ${slot + 1}`);
  await waitFor('({ menu: Boolean(document.querySelector(".tower-slot-action-bubble")), focus: document.activeElement?.className })',
    (value) => value?.menu && String(value.focus).includes('tower-slot-upgrade'),
    `keyboard opens maintenance and moves focus to the first action`);
  if (slot === 1) {
    await press('Escape', 'Escape', 27);
    const dismissal = await waitFor(`({ menu: Boolean(document.querySelector(".tower-slot-action-bubble")), slotFocused: document.activeElement?.matches(${JSON.stringify(slotSelector)}) ?? false })`,
      (value) => !value?.menu && value.slotFocused,
      'Escape closes maintenance and returns focus to the selected slot');
    assert.deepEqual(dismissal, { menu: false, slotFocused: true }, 'Escape must restore keyboard focus to the selected slot');
    await activate(slotSelector, `reopen slot ${slot + 1} maintenance by keyboard`);
    await waitFor('document.activeElement?.classList.contains("tower-slot-upgrade")', Boolean, 'reopened keyboard maintenance focuses its first action');
  }
  const tabs = await tabUntil(actionSelector, label);
  await press('Enter', 'Enter', 13);
  await waitFor('document.querySelector(".tower-maintenance-prompt strong")?.textContent',
    (value) => value?.includes('机会已用'), `${label} is applied using Enter`);
  return tabs;
}

try {
  const health = await fetch(webOrigin, { signal: AbortSignal.timeout(5_000) });
  assert.equal(health.ok, true, 'the local game preview is unavailable');
  await startBrowser();
  await devtools.command('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await devtools.command('Page.addScriptToEvaluateOnNewDocument', {
    source: `if (location.origin === ${JSON.stringify(new URL(webOrigin).origin)}) localStorage.setItem('pc-world.render-quality.v1', 'performance');`,
  });
  await devtools.command('Page.navigate', { url: webOrigin + '/' });
  const defenseNavSelector = 'nav.game-mode-nav button[aria-label="硬件防线"]:not(:disabled)';
  await waitFor(`Boolean(document.querySelector(${JSON.stringify(defenseNavSelector)}))`, Boolean, 'the game profile becomes keyboard-ready', 60_000);

  const navTabs = await activate('nav.game-mode-nav button[aria-label="硬件防线"]', 'hardware defense navigation');
  await waitFor('Boolean(document.querySelector(".tower-coach-opening button"))', Boolean, 'hardware defense opens');
  checks.push(`Tab reached hardware defense from the page shell in ${navTabs} keystrokes and Enter opened the mode`);

  const openingTabs = await activate('.tower-coach-opening button', 'coach opening formation');
  await waitFor('document.querySelector(".tower-resolve")?.textContent.trim()', (value) => value === '迎击第 1 波', 'coach formation is deployed');
  await resolveWave(1);
  checks.push(`Tab/Enter deployed the coach formation (${openingTabs} tabs) and started the first wave`);

  const upgradeTabs = await maintain(1, '.tower-slot-upgrade:not(:disabled)', '升级内存节点');
  await resolveWave(2);
  const gpuTabs = await maintain(0, '.tower-slot-action-bubble button[aria-label="将机位 01 改装为GPU 渲染"]', 'GPU改装');
  await resolveWave(3);
  const coolingTabs = await maintain(2, '.tower-slot-action-bubble button[aria-label="将机位 03 改装为散热风道"]', '散热改装');
  await resolveWave(4);
  const powerTabs = await maintain(2, '.tower-slot-action-bubble button[aria-label="将机位 03 改装为电源余量"]', '电源改装');
  await resolveWave(5, true);

  const result = await evaluate('({ title: document.querySelector(".tower-result strong")?.textContent.trim(), score: Number(document.querySelector(".tower-result-score b")?.textContent), integrity: Number(document.querySelector(".tower-core-health strong")?.textContent.replace("%", "")) })');
  assert.deepEqual(result, { title: '防线守住了', score: 70, integrity: 9 }, 'the fully keyboard-played tactical sequence must match the deterministic rematch contract');
  await activate('.tower-replay-actions button', 'recompute the full replay');
  await waitFor('document.querySelector(".tower-replay-status")?.textContent.trim()', (value) => value?.includes('回放校验通过') && value.includes('状态指纹一致'), 'keyboard-triggered replay verification');
  await saveEvidence('hardware-defense-keyboard-win.png', '.tower-wave-card');
  checks.push(`five waves, one node upgrade, three refits, victory ${result.score} points / ${result.integrity}% core, and replay verification were completed with Tab/Enter`);
  checks.push(`Tab stops to tactical actions: upgrade=${upgradeTabs}, GPU=${gpuTabs}, cooling=${coolingTabs}, power=${powerTabs}`);
  assert.deepEqual(errors, [], 'no uncaught browser or console errors should occur during the keyboard flow');
  console.log(JSON.stringify({ status: 'passed', result, evidenceDirectory, checks }, null, 2));
} finally {
  if (devtools?.socket.readyState === WebSocket.OPEN) devtools.socket.close();
  if (browser?.pid && process.platform === 'win32') {
    await new Promise((resolve) => {
      const killer = spawn('taskkill.exe', ['/PID', String(browser.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
      const timeout = setTimeout(resolve, 5_000);
      killer.once('close', () => { clearTimeout(timeout); resolve(); });
      killer.once('error', () => { clearTimeout(timeout); resolve(); });
    });
  }
  if (browser && browser.exitCode === null) {
    browser.kill();
    await Promise.race([
      new Promise((resolve) => browser.once('close', resolve)),
      new Promise((resolve) => setTimeout(resolve, 3_000)),
    ]);
  }
  if (profile) {
    const tempRoot = path.resolve(os.tmpdir());
    if (!profile.startsWith(tempRoot + path.sep)) cleanupError = new Error('Refusing to remove browser profile outside the temp directory.');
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
if (cleanupError) throw cleanupError;
