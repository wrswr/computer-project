import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer as createTcpServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';
import { createServer as createViteServer } from 'vite';

const desktop = process.argv.includes('--desktop');
const keyboard = process.argv.includes('--keyboard');
const webOrigin = process.env.PCWORLD_BROWSER_TEST_WEB ?? (desktop ? 'http://127.0.0.1:5174' : 'http://127.0.0.1:5173');
const edgePath = [
  process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
  process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
].filter(Boolean).find(existsSync);
assert.ok(edgePath, 'Microsoft Edge is required for the isolated cache challenge walkthrough.');

let edge;
let devtools;
let profile;
let testError;
let cleanupError;
const checks = [];
let evidenceDirectory;
let vite;
const focusTrace = [];

async function reservePort() {
  const server = createTcpServer();
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not allocate an Edge debugging port.');
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  return address.port;
}

function connect(endpoint) {
  const socket = new WebSocket(endpoint);
  let nextId = 0;
  const pending = new Map();
  const ready = new Promise((resolve, reject) => { socket.once('open', resolve); socket.once('error', reject); });
  socket.on('message', (raw) => {
    const item = JSON.parse(raw.toString());
    if (!pending.has(item.id)) return;
    const current = pending.get(item.id);
    pending.delete(item.id);
    if (item.error) current.reject(new Error(item.error.message));
    else current.resolve(item.result);
  });
  return {
    socket,
    ready,
    command(method, params = {}) {
      const id = ++nextId;
      return new Promise((resolve, reject) => { pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params })); });
    },
  };
}

async function evaluate(expression) {
  const result = await devtools.command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
  return result.result?.value;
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

async function waitFor(expression, predicate, label, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  let value;
  while (Date.now() < deadline) {
    value = await evaluate(expression);
    if (predicate(value)) return value;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(label + ' timed out; last value: ' + JSON.stringify(value));
}

async function click(selector, label, text) {
  if (keyboard) {
    await tabTo(selector, label, text);
    await pressKey('Enter');
    return;
  }
  const expression = "(() => { const items = [...document.querySelectorAll(" + JSON.stringify(selector) + ")]; const button = items.find((item) => !item.disabled && item.textContent.includes(" + JSON.stringify(text) + ")); if (!button) return { clicked: false, items: items.map((item) => ({ text: item.textContent.trim(), disabled: item.disabled })) }; button.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'}); const rect = button.getBoundingClientRect(); return rect.width > 0 && rect.height > 0 ? { clicked: true, x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, viewportWidth: innerWidth, viewportHeight: innerHeight } : null; })()";
  const result = await evaluate(expression);
  assert.equal(result?.clicked, true, 'button unavailable: ' + label + ' ' + JSON.stringify(result));
  if (desktop) {
    assert.ok(result.left >= -1 && result.right <= result.viewportWidth + 1 && result.top >= -1 && result.bottom <= result.viewportHeight + 1, 'mouse target must be visible: ' + label + ' ' + JSON.stringify(result));
    await devtools.command('Input.dispatchMouseEvent', { type: 'mouseMoved', x: result.x, y: result.y });
    await devtools.command('Input.dispatchMouseEvent', { type: 'mousePressed', x: result.x, y: result.y, button: 'left', clickCount: 1 });
    await devtools.command('Input.dispatchMouseEvent', { type: 'mouseReleased', x: result.x, y: result.y, button: 'left', clickCount: 1 });
  } else await evaluate("(() => { const items=[...document.querySelectorAll(" + JSON.stringify(selector) + ")]; items.find((item)=>!item.disabled && item.textContent.includes(" + JSON.stringify(text) + "))?.click(); })()");
}

async function selectValue(selector, value) {
  if (keyboard) {
    await tabTo(selector, 'access pattern');
    await pressKey('Home');
    await pressKey('Enter');
    const actual = await evaluate('document.querySelector(' + JSON.stringify(selector) + ')?.value');
    assert.equal(actual, value, 'keyboard selected the requested access pattern');
    return actual;
  }
  if (desktop) {
    const target = await evaluate("(() => { const element = document.querySelector(" + JSON.stringify(selector) + "); if (!element) return null; element.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'}); const rect = element.getBoundingClientRect(); return {x:rect.x+rect.width/2,y:rect.y+rect.height/2,left:rect.left,right:rect.right,top:rect.top,bottom:rect.bottom,width:innerWidth,height:innerHeight}; })()");
    assert.ok(target && target.left >= -1 && target.right <= target.width + 1 && target.top >= -1 && target.bottom <= target.height + 1, 'native select is visible before keyboard input: ' + JSON.stringify(target));
    await devtools.command('Input.dispatchMouseEvent', { type: 'mousePressed', x: target.x, y: target.y, button: 'left', clickCount: 1 });
    await devtools.command('Input.dispatchMouseEvent', { type: 'mouseReleased', x: target.x, y: target.y, button: 'left', clickCount: 1 });
    await pressKey('Home');
    await pressKey('Enter');
    return evaluate("document.querySelector(" + JSON.stringify(selector) + ")?.value ?? null");
  }
  return evaluate("(() => { const element = document.querySelector(" + JSON.stringify(selector) + "); if (!element) return false; const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set; setter.call(element, " + JSON.stringify(value) + "); element.dispatchEvent(new Event('change', { bubbles: true })); return true; })()");
}

async function pressKey(key) {
  const keyCodes = { Home: 36, Enter: 13, Tab: 9 };
  const windowsVirtualKeyCode = keyCodes[key];
  assert.ok(windowsVirtualKeyCode, 'unsupported browser test key: ' + key);
  const text = key === 'Enter' ? '\r' : undefined;
  const event = { key, code: key, windowsVirtualKeyCode, nativeVirtualKeyCode: windowsVirtualKeyCode, ...(text ? { text, unmodifiedText: text } : {}) };
  await devtools.command('Input.dispatchKeyEvent', { type: 'keyDown', ...event });
  await devtools.command('Input.dispatchKeyEvent', { type: 'keyUp', ...event });
}

async function tabTo(selector, label, text = '') {
  for (let count = 0; count <= 100; count++) {
    const focus = await evaluate(`(() => {
      const e = document.activeElement;
      if (!e) return null;
      const r = e.getBoundingClientRect(), style = getComputedStyle(e);
      return { tag: e.tagName, name: (e.getAttribute('aria-label') || e.innerText || e.id || '').trim().slice(0, 90),
        id: e.id, visible: r.width > 0 && r.height > 0 && style.visibility === 'visible' &&
          r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth,
        focusVisible: e.matches(':focus-visible'), outline: parseFloat(style.outlineWidth) || 0,
        target: e.matches(${JSON.stringify(selector)}) && e.textContent.includes(${JSON.stringify(text)}) };
    })()`);
    if (focus?.target) {
      assert.ok(focus.visible && focus.focusVisible && focus.outline >= 2, label + ' must have a visible focus indicator: ' + JSON.stringify(focus));
      focusTrace.push({ label, tabs: count, focus });
      return;
    }
    await pressKey('Tab');
    if (count === 100) throw Error('Natural Tab did not reach ' + label + ': ' + JSON.stringify(focus));
  }
}

async function captureScreenshot(name) {
  if (!desktop || !evidenceDirectory) return;
  await mkdir(evidenceDirectory, { recursive: true });
  const screenshot = await devtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await writeFile(path.join(evidenceDirectory, name + '.png'), Buffer.from(screenshot.data, 'base64'));
}

async function startEdge() {
  const port = await reservePort();
  profile = await mkdtemp(path.join(path.resolve(os.tmpdir()), 'pcw-cache-challenge-'));
  edge = spawn(edgePath, [
    '--headless=new', '--no-first-run', '--disable-extensions', '--disable-background-mode',
    '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader',
    '--disable-breakpad', '--disable-crash-reporter', '--disable-features=Crashpad',
    '--remote-debugging-port=' + port, '--user-data-dir=' + profile, 'about:blank',
  ], { windowsHide: true, stdio: 'ignore' });
  for (let attempt = 0; attempt < 300; attempt += 1) {
    if (edge.exitCode !== null) throw new Error('Isolated Edge exited before DevTools was ready.');
    try {
      const tabs = await fetch('http://127.0.0.1:' + port + '/json/list').then((response) => response.json());
      const tab = tabs.find((item) => item.type === 'page' && item.webSocketDebuggerUrl);
      if (tab) {
        devtools = connect(tab.webSocketDebuggerUrl.replace('localhost', '127.0.0.1'));
        await devtools.ready;
        await devtools.command('Runtime.enable');
        await devtools.command('Page.enable');
        return;
      }
    } catch { /* Edge is starting. */ }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('Isolated Edge DevTools did not become ready.');
}

try {
  if (keyboard && !process.env.PCWORLD_BROWSER_TEST_WEB) {
    const port = await reservePort();
    vite = await createViteServer({ server: { host: '127.0.0.1', port, strictPort: true } });
    await vite.listen();
    process.env.PCWORLD_BROWSER_TEST_WEB = 'http://127.0.0.1:' + port;
  }
  const effectiveOrigin = process.env.PCWORLD_BROWSER_TEST_WEB ?? webOrigin;
  const health = await fetch(effectiveOrigin, { signal: AbortSignal.timeout(8_000) });
  assert.equal(health.ok, true, 'local game page is unavailable at ' + webOrigin);
  await startEdge();
  if (desktop) await devtools.command('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await devtools.command('Page.navigate', { url: effectiveOrigin + '/' });
  await waitFor("Boolean(document.querySelector('nav.game-mode-nav button[aria-controls=\"game-mode-overflow\"]:not(:disabled)'))", Boolean, 'game shell loads', 60_000);
  await click('nav.game-mode-nav button[aria-controls="game-mode-overflow"]', 'open more game modes', '更多');
  await click('#game-mode-overflow button', 'open the free lab', '自由实验室');
  await waitFor("Boolean(document.querySelector('.lab-cache-challenge-button'))", Boolean, 'cache challenge appears in the Free Lab');
  await installSfxProbe();
  if (keyboard) {
    await click('.lab-quick-nav a', 'jump to cache challenge', '缓存挑战');
    await waitFor("document.activeElement?.id", value => value === 'lab-cache-hunt', 'native anchor moves focus to the cache challenge');
    checks.push('The keyboard shortcut moves focus to the cache challenge without traversing unrelated controls.');
  }
  if (desktop) {
    evidenceDirectory = path.resolve('docs/evidence/' + new Date().toISOString().slice(0, 10) + '/free-lab-cache-pc-' + new Date().toISOString().replace(/[:.]/g, '-'));
    const layout = await evaluate("(() => { const flow=document.querySelector('.lab-cache-flow'); const rect=flow?.getBoundingClientRect(); return {viewport:innerWidth,clientWidth:document.documentElement.clientWidth,scrollWidth:document.documentElement.scrollWidth,flow:rect?{width:Math.round(rect.width),height:Math.round(rect.height)}:null,flowLabel:flow?.getAttribute('aria-label'),challenge:document.querySelector('.lab-cache-challenge')?.getBoundingClientRect().width??0,buttonHeight:Math.round(document.querySelector('.lab-cache-challenge-button')?.getBoundingClientRect().height??0)}; })()");
    assert.equal(layout.viewport, 1440);
    assert.ok(layout.scrollWidth <= layout.clientWidth + 1, 'desktop cache challenge must not overflow horizontally: ' + JSON.stringify(layout));
    assert.ok(layout.flow?.width >= 400 && layout.flow.height >= 90 && layout.flowLabel?.includes('CPU、缓存与内存') && layout.challenge >= 380 && layout.buttonHeight >= 44, '2.5D cache path and challenge board are visible/readable: ' + JSON.stringify(layout));
    await evaluate("document.querySelector('.lab-cache-flow')?.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'})");
    await captureScreenshot('challenge-board');
    checks.push('1440×900 PC layout renders the 2.5D CPU → cache → memory path with accessible label and a 44px challenge action: ' + JSON.stringify(layout));
  }
  const beforeChallengeCue = await evaluate('window.__pcwSfxStarted');
  await click('.lab-cache-challenge-button', 'start CACHE HUNT 01', '开始挑战');
  await waitFor('window.__pcwSfxStarted', (count) => count >= beforeChallengeCue + 2, 'starting the cache hunt schedules its challenge cue');
  await captureScreenshot('challenge-started');
  await selectValue('#lab-cache-pattern', 'repeated');
  assert.equal(await evaluate("document.querySelector('#lab-cache-pattern')?.value"), 'repeated', 'keyboard changes the access pattern to repeated hotspots');
  await waitFor("document.querySelector('.lab-cache-challenge-progress')?.textContent", (value) => value?.includes('热点重复访问'), 'repeated-hotspot strategy is recorded');
  if (keyboard) {
    await click('.lab-quick-nav a', 'jump to run simulation', '运行模拟');
    await waitFor("document.activeElement?.id", value => value === 'lab-run', 'native anchor moves focus to the run action');
  }
  const beforeWinCue = await evaluate('window.__pcwSfxStarted');
  await click('.lab-run-actions button', 'run the same-seed comparison', '运行 1 秒模拟');
  const win = await waitFor("document.querySelector('.lab-cache-challenge-win')?.textContent.trim()", Boolean, 'challenge awards the cache hunter rank');
  await waitFor('window.__pcwSfxStarted', (count) => count >= beforeWinCue + 3, 'the successful cache hunt schedules its victory cue');
  assert.match(win, /时间局部性/);
  const result = await evaluate("({ grade: document.querySelector('.lab-cache-challenge-head strong')?.textContent.trim(), table: document.querySelector('.lab-ab-table')?.innerText, status: document.querySelector('.lab-cache-readout')?.innerText })");
  assert.equal(result.grade, 'S 级 · 缓存猎手');
  assert.match(result.table, /缓存命中率/);
  assert.match(result.table, /82\.6%/);
  assert.match(result.table, /26\.5 ns/);
  if (desktop) {
    await evaluate("document.querySelector('.lab-cache-challenge-win')?.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'})");
    await captureScreenshot('challenge-won');
  }
  checks.push('fixed 16 MB cache and 512 MB workload: random-access A, one locality-only B intervention, and a one-second same-load replay earns S rank');

  const previousPageTime = await evaluate('performance.timeOrigin');
  await devtools.command('Page.reload', { ignoreCache: true });
  await waitFor('performance.timeOrigin', (value) => value !== previousPageTime, 'browser finishes the reload instead of reading the previous document');
  await waitFor("Boolean(document.querySelector('#free-lab-title') || document.querySelector('nav.game-mode-nav button[aria-controls=\"game-mode-overflow\"]:not(:disabled)'))", Boolean, 'game shell reopens after refresh');
  const restoredDirectlyToLab = await evaluate("Boolean(document.querySelector('#free-lab-title'))");
  if (!restoredDirectlyToLab) {
    await click('nav.game-mode-nav button[aria-controls="game-mode-overflow"]', 'open modes after refresh', '');
    await click('#game-mode-overflow button', 'reopen the Free Lab after refresh', '自由实验室');
  }
  await waitFor("({ grade: document.querySelector('.lab-cache-challenge-head strong')?.textContent.trim(), win: document.querySelector('.lab-cache-challenge-win')?.textContent.trim(), proof: document.querySelector('.lab-ab-replay-proof code')?.textContent.trim(), table: document.querySelector('.lab-ab-table')?.innerText })", (value) => value?.grade === 'S 级 · 缓存猎手' && value.win?.includes('时间局部性') && Boolean(value.proof) && value.table === result.table, 'rank, explanation, exact A/B telemetry, and replay proof restore after refresh');
  checks.push('refresh restores the awarded rank, teaching explanation, and A/B replay proof');
  if (desktop) {
    await evaluate("document.querySelector('.lab-cache-challenge-win')?.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'})");
    await captureScreenshot('challenge-resumed');
  }
  if (keyboard) {
    const directory = path.resolve('docs/evidence/2026-12-15/free-lab-keyboard');
    await mkdir(directory, { recursive: true });
    await writeFile(path.join(directory, 'report.json'), JSON.stringify({ status: 'passed', viewport: '1440x900', checks, focusTrace }, null, 2) + '\n');
  }
  console.log(JSON.stringify({ status: 'passed', checks, evidenceDirectory, ...(keyboard ? { focusTrace } : {}) }, null, 2));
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
  if (edge && edge.exitCode === null) edge.kill();
  if (profile) {
    const tempRoot = path.resolve(os.tmpdir());
    if (!profile.startsWith(tempRoot + path.sep)) cleanupError = new Error('Refusing to remove Edge profile outside the temp directory.');
    else {
      for (let attempt = 0; attempt < 6; attempt += 1) {
        try { await rm(profile, { recursive: true, force: true }); break; }
        catch (error) {
          if (attempt === 5) cleanupError = error;
          else await new Promise((resolve) => setTimeout(resolve, 200 * (attempt + 1)));
        }
      }
    }
  }
  await vite?.close();
}
if (testError) throw testError;
if (cleanupError) throw cleanupError;
