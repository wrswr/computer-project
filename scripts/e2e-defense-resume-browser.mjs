import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer as createTcpServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';

const webOrigin = process.env.PCWORLD_BROWSER_TEST_WEB ?? 'http://127.0.0.1:5174';
const desktopOnly = process.argv.includes('--desktop');
const edgePath = [
  process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Google', 'Chrome', 'Application', 'chrome.exe'),
  process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
  process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
].filter(Boolean).find(existsSync);
if (!edgePath) throw new Error('Chrome or Microsoft Edge is required for the isolated defense resume check.');

let edge;
let devtools;
let profile;
let cleanupError;
const checks = [];
const browserErrors = [];
const evidenceDirectory = path.resolve('docs/evidence', new Date().toISOString().slice(0, 10), `hardware-defense-${new Date().toISOString().replaceAll(':', '-').replaceAll('.', '-')}`);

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
    } else if (message.method === 'Network.loadingFailed' && !message.params.canceled && message.params.errorText !== 'net::ERR_ABORTED') {
      browserErrors.push(`network ${message.params.requestId}: ${message.params.errorText} (failed)`);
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

async function waitFor(expression, predicate, label, timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs;
  let value;
  while (Date.now() < deadline) {
    value = await evaluate(expression);
    if (predicate(value)) return value;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  const tail = await evaluate("document.body?.innerText.slice(-1000) ?? ''").catch(() => '');
  throw new Error(label + ' timed out; last state: ' + JSON.stringify(value) + '; page tail: ' + JSON.stringify(tail) + '; browser errors: ' + JSON.stringify(browserErrors.slice(-12)));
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

async function readCheckpointCommandCount() {
  return evaluate(`(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('pc-world');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try { return await new Promise((resolve, reject) => {
      const tx = db.transaction('player-progress', 'readonly');
      const request = tx.objectStore('player-progress').get('local-player');
      request.onsuccess = () => resolve(request.result?.towerDefenseCheckpoint?.commands?.length ?? 0);
      request.onerror = () => reject(request.error);
    }); } finally { db.close(); }
  })()`);
}

async function waitForCheckpointCommandCount(expected, label) {
  const deadline = Date.now() + 20_000;
  let count;
  while (Date.now() < deadline) {
    count = await readCheckpointCommandCount();
    if (count === expected) return count;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(label + ' timed out; last command count: ' + count);
}

async function readSharedComputerSnapshot() {
  return evaluate("(async () => { const db = await new Promise((resolve, reject) => { const request = indexedDB.open('pc-world'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); }); const value = await new Promise((resolve, reject) => { const request = db.transaction('player-progress', 'readonly').objectStore('player-progress').get('local-player'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); }); db.close(); return value?.sharedComputer ?? null; })()");
}
async function waitForSharedComputerSnapshot() {
  const deadline = Date.now() + 20_000;
  let snapshot;
  while (Date.now() < deadline) {
    snapshot = await readSharedComputerSnapshot();
    if (snapshot?.components?.cooling?.health === 55) return snapshot;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('the isolated game profile did not persist its authoritative campaign computer');
}
async function startEdge() {
  const port = await reserveLoopbackPort();
  profile = await mkdtemp(path.join(path.resolve(os.tmpdir()), 'pcw-defense-resume-'));
  edge = spawn(edgePath, [
    '--headless=new', '--edge-skip-compat-layer-relaunch', '--no-first-run', '--disable-extensions', '--disable-background-mode',
    '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader',
    '--disable-breakpad', '--disable-crash-reporter', '--disable-features=Crashpad',
    '--remote-debugging-port=' + port,
    '--user-data-dir=' + profile,
    'about:blank',
  ], { windowsHide: true, stdio: 'ignore' });
  for (let attempt = 0; attempt < 600; attempt += 1) {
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
          await devtools.command('Network.enable');
          return;
        }
      }
    } catch { /* Edge is still starting. */ }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('Isolated Edge debugging endpoint did not become ready.');
}

async function saveEvidence(name, selector) {
  await evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({ block: 'center', behavior: 'instant' })`);
  const bounds = await evaluate(`(() => {
    const { x, y, width, height } = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
    return { x: x + window.scrollX, y: y + window.scrollY, width, height, scale: 1 };
  })()`);
  const screenshot = await devtools.command('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: bounds });
  await mkdir(evidenceDirectory, { recursive: true });
  await writeFile(path.join(evidenceDirectory, name), Buffer.from(screenshot.data, 'base64'));
}

async function touch(selector) {
  const rect = await evaluate(`(() => {
    const element = document.querySelector(${JSON.stringify(selector)});
    if (!element || element.disabled) return null;
    element.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
    const rect = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    const x = rect.x + rect.width / 2;
    const y = rect.y + rect.height / 2;
    const hit = document.elementFromPoint(x, y);
    return {
      x, y, width: rect.width, height: rect.height,
      visible: style.visibility === 'visible' && Number(style.opacity) > 0 && style.pointerEvents !== 'none',
      inViewport: rect.left >= 0 && rect.top >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight,
      hitTarget: Boolean(hit && (element === hit || element.contains(hit))),
    };
  })()`);
  assert.ok(rect?.width >= 44 && rect?.height >= 44, `the touch control must be available and at least 44 px: ${selector} ${JSON.stringify(rect)}`);
  assert.equal(rect.visible, true, `the touch control must be visibly rendered: ${selector} ${JSON.stringify(rect)}`);
  assert.equal(rect.inViewport, true, `the touch control must fit inside the viewport: ${selector} ${JSON.stringify(rect)}`);
  assert.equal(rect.hitTarget, true, `the touch control must receive a center hit: ${selector} ${JSON.stringify(rect)}`);
  await devtools.command('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: rect.x, y: rect.y }] });
  await devtools.command('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

async function playWave(number, finished = false) {
  await click('.tower-resolve', `resolve wave ${number}`, `迎击第 ${number} 波`);
  if (finished) {
    await waitFor('document.querySelector(".tower-wave-card")?.innerText ?? ""', (value) => value.includes('整机稳定性耗尽') || value.includes('防线守住了'), `wave ${number} ends the battle`, 45_000);
    await waitFor(`(() => {
      const value = Number(document.querySelector('.tower-core-health strong')?.textContent.replace('%', ''));
      const track = document.querySelector('.tower-core-health i');
      const fill = document.querySelector('.tower-core-health i b');
      return track && fill ? { value, fill: track.clientWidth ? fill.getBoundingClientRect().width / track.clientWidth * 100 : 0, declared: fill.style.width, computed: getComputedStyle(fill).width, trackWidth: track.clientWidth } : null;
    })()`, (state) => state && Math.abs(state.value - state.fill) < 1.5, 'the core integrity bar settles to its displayed value');
  } else {
    await waitFor('document.querySelector(".tower-resolve")?.textContent.trim()', (value) => value?.includes(`迎击第 ${number + 1} 波`), `wave ${number} settles`, 45_000);
  }
}

try {
  const health = await fetch(webOrigin, { signal: AbortSignal.timeout(5_000) });
  assert.equal(health.ok, true, 'local game page is unavailable');
  await startEdge();
  await devtools.command('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await devtools.command('Page.addScriptToEvaluateOnNewDocument', {
    source: `if (location.origin === ${JSON.stringify(new URL(webOrigin).origin)}) localStorage.setItem('pc-world.render-quality.v1', 'performance');`,
  });
  await devtools.command('Page.navigate', { url: webOrigin + '/' });
  await waitFor(
    "Boolean(document.querySelector('nav.game-mode-nav button[aria-label=\"硬件防线\"]:not(:disabled)'))",
    Boolean,
    'the game profile finishes loading', 60_000,
  );
  await evaluate(`(() => {
    window.__pcwSfxStarted = 0;
    const originalCreate = window.AudioContext.prototype.createOscillator;
    window.AudioContext.prototype.createOscillator = function () {
      const oscillator = originalCreate.call(this);
      const originalStart = oscillator.start.bind(oscillator);
      oscillator.start = (...args) => { window.__pcwSfxStarted += 1; return originalStart(...args); };
      return oscillator;
    };
    return true;
  })()`);
  await click('.audio-toggle-button', 'mute game audio', '音效 · 开');
  assert.equal(await evaluate('document.querySelector(".audio-toggle-button")?.getAttribute("aria-pressed")'), 'false', 'audio toggle must expose muted state');
  await click('.audio-toggle-button', 'enable game audio', '音效 · 关');
  await waitFor('window.__pcwSfxStarted', (count) => count >= 1, 'enabling game audio plays a short confirmation cue');
  assert.equal(await evaluate('document.querySelector(".audio-toggle-button")?.getAttribute("aria-pressed")'), 'true', 'audio toggle must expose enabled state');
  checks.push('desktop audio toggle visibly switches mute state and the synthesized UI cue reaches Web Audio');
  await click('nav.game-mode-nav button[aria-controls="game-mode-overflow"]', 'open more modes');
  await click('#game-mode-overflow button', 'enter free lab', '自由实验室');
  await waitFor('document.querySelector("#free-lab-title")?.textContent.trim()', (value) => value === '自由实验室', 'free lab loads before the practice battle');
  await click('button', 'create a distinct campaign baseline', '降低健康度 45%');
  const campaignComputerBeforeDefense = await waitForSharedComputerSnapshot();
  assert.ok(campaignComputerBeforeDefense?.rulesVersion, 'the isolated profile has an authoritative campaign computer');
  await click('nav.game-mode-nav button[aria-label="硬件防线"]', 'open hardware defense', '硬件防线');
  await waitFor(
    "({ title: document.querySelector('#tower-title')?.textContent.trim(), coach: Boolean(document.querySelector('.tower-coach-opening button')) })",
    (value) => value?.title?.startsWith('硬件防线') && value.coach,
    'hardware defense opens with a clean practice setup',
  );
  const background = await waitFor(
    "getComputedStyle(document.querySelector('.tower-battlefield')).backgroundImage",
    (value) => value?.includes('defense-archipelago-at-dusk.webp'),
    'the defense battlefield selects its local scene art',
  );
  const decodedArt = await evaluate(`(async () => {
    const image = new Image();
    image.src = '/art/defense-archipelago-at-dusk.webp';
    await image.decode();
    return { width: image.naturalWidth, height: image.naturalHeight, complete: image.complete };
  })()`);
  assert.deepEqual(decodedArt, { width: 1672, height: 941, complete: true }, 'the battlefield background must decode at its manifest dimensions');
  await saveEvidence('hardware-defense-scene.png', '.tower-battlefield');
  checks.push('the 2.5D defense scene art is requested, decoded at full resolution, and captured for visual review: ' + background);
  const bossPreloaded = await evaluate("performance.getEntriesByType('resource').some((entry) => entry.name.endsWith('/art/pcw-glitch-leviathan.glb'))");
  assert.equal(bossPreloaded, false, 'the 3D final-wave boss must stay out of the opening battle download');
  await click('.tower-season-summary', 'expand the season leaderboard', '展开赛季榜');
  await waitFor('Boolean(document.querySelector(".tower-season-details")?.open)', Boolean, 'the in-game leaderboard opens from its chase card');
  await waitFor('!document.querySelector(".tower-season-heading button")?.disabled', Boolean, 'the season board is ready for a server refresh');
  await click('.tower-season-heading button', 'refresh the season leaderboard', '刷新');
  await waitFor('document.querySelector(".tower-season-heading button")?.textContent.trim()', (value) => value === '↻ 刷新', 'the server leaderboard refresh completes');
  await waitFor('document.querySelector(".tower-season-entries")?.textContent.trim()', (value) => Boolean(value), 'the season board renders its verified entries or empty state');
  await saveEvidence('hardware-defense-leaderboard-1440.png', '.tower-season-details');
  const desktopLeaderboard = await evaluate('({ open: document.querySelector(".tower-season-details")?.open, width: document.documentElement.scrollWidth, content: document.querySelector(".tower-season-entries")?.textContent.trim() })');
  assert.ok(desktopLeaderboard.open && desktopLeaderboard.width === 1440 && desktopLeaderboard.content, 'desktop leaderboard summary and server result must be visible');
  if (!desktopOnly) {
    await devtools.command('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    const mobileLeaderboard = await evaluate('(() => { const rect = document.querySelector(".tower-season-details").getBoundingClientRect(); return { open: document.querySelector(".tower-season-details").open, page: document.documentElement.scrollWidth, left: rect.left, right: rect.right }; })()');
    assert.ok(mobileLeaderboard.open && mobileLeaderboard.page <= 390 && mobileLeaderboard.left >= 0 && mobileLeaderboard.right <= 390, 'expanded leaderboard must fit a 390px viewport');
    await saveEvidence('hardware-defense-leaderboard-390.png', '.tower-season-details');
    await devtools.command('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    checks.push(`season leaderboard opened and refreshed in-game at desktop and 390px without horizontal overflow: ${desktopLeaderboard.content}`);
  } else checks.push(`season leaderboard opened and refreshed in-game at 1440px: ${desktopLeaderboard.content}`);
  await click('.tower-coach-opening button', 'deploy the recommended formation', '使用教官推荐开局');
  await waitForCheckpointCommandCount(3, 'the deployment checkpoint is saved');
  checks.push('three-node deployment is written as a deterministic local checkpoint');

  const sfxCountBeforeFirstWave = await evaluate('window.__pcwSfxStarted');
  await click('.tower-resolve', 'resolve the first wave', '迎击第 1 波');
  await waitFor('window.__pcwSfxStarted', (count) => count >= sfxCountBeforeFirstWave + 2, 'the first wave cue reaches Web Audio');
  await waitFor(
    "({ wave: document.querySelector('.tower-wave-card h2')?.textContent.trim(), integrity: document.querySelector('.tower-integrity')?.textContent.trim() })",
    (value) => value?.wave?.includes('第 2 /') && value.integrity === '完整度 93%',
    'the first wave settles at 93% integrity',
  );
  await waitForCheckpointCommandCount(4, 'the resolved wave checkpoint is saved');
  await waitFor('window.__pcwSfxStarted', (count) => count >= sfxCountBeforeFirstWave + 3, 'the intercepted-wave result cue reaches Web Audio');
  const persistedCommandCount = await readCheckpointCommandCount();
  assert.equal(persistedCommandCount, 4, 'the saved checkpoint must contain the three deployments and first wave');
  assert.deepEqual(await readSharedComputerSnapshot(), campaignComputerBeforeDefense, 'tower defense deployment and wave resolution must not mutate the campaign computer');
  checks.push('the fixed defense challenge leaves the campaign shared-computer snapshot byte-for-byte unchanged after deployment and its first wave');
  checks.push('the first wave and its integrity are persisted before leaving the page');
  checks.push('the incoming wave and intercepted result both schedule synthesized sound without changing deterministic checkpoints');

  await evaluate('globalThis.__pcwDefenseBeforeReload = true');
  await devtools.command('Page.reload');
  await waitFor(
    `(() => {
      const nav = document.querySelector('nav.game-mode-nav');
      const defense = nav?.querySelector('button[aria-label="硬件防线"]');
      return {
        reloaded: !globalThis.__pcwDefenseBeforeReload,
        nav: Boolean(nav),
        defenseButton: Boolean(defense),
        defenseEnabled: Boolean(defense && !defense.disabled),
        saveStatus: document.querySelector('.game-save-status, .cloud-save-status, .tower-save-status')?.textContent?.trim() ?? null,
      };
    })()`,
    (value) => value?.reloaded && value.nav && value.defenseEnabled,
    'the game shell and enabled mode navigation reopen after refresh', 60_000,
  );
  await click('nav.game-mode-nav button[aria-label="硬件防线"]', 'reopen defense after refresh', '硬件防线');
  const resumed = await waitFor(
    "({ status: document.querySelector('.tower-save-status')?.textContent.trim(), wave: document.querySelector('.tower-wave-card h2')?.textContent.trim(), integrity: document.querySelector('.tower-integrity')?.textContent.trim(), next: document.querySelector('.tower-resolve')?.textContent.trim() })",
    (value) => value?.status?.includes('上次战局已恢复') && value.wave?.includes('第 2 /') && value.integrity === '完整度 93%' && value.next?.includes('迎击第 2 波'),
    'the exact in-progress wave is restored after refresh',
  );
  assert.match(resumed.status, /第 2 波前的战术状态/);
  assert.deepEqual(await readSharedComputerSnapshot(), campaignComputerBeforeDefense, 'refreshing the saved defense checkpoint must not replace the campaign computer');
  checks.push('refresh restores the same active wave, core integrity, and next action from verified commands');
  for (const number of [2, 3, 4]) await playWave(number);
  await playWave(5, true);
  const bossAsset = await waitFor(
    "(() => { const item = performance.getEntriesByType('resource').find((entry) => entry.name.endsWith('/art/pcw-glitch-leviathan.glb')); return item ? { name: item.name, bytes: item.decodedBodySize, status: item.responseStatus } : null; })()",
    (value) => value?.bytes > 0,
    'the 3D final-wave boss model loads when its wave appears',
  );
  assert.equal(bossAsset.status, 200, 'the 3D boss asset must be served successfully');
  assert.match(await evaluate('document.querySelector(".tower-boss-brief")?.textContent ?? ""'), /功率尖峰.*CPU 与 GPU 同时受压.*电源余量是上游瓶颈/, 'final boss entry must state its cause and the upstream countermeasure');
  await saveEvidence('hardware-defense-boss-1440.png', '.tower-battlefield');
  checks.push(`the low-poly 3D boss loads on the final wave only, its GLB response is HTTP ${bossAsset.status} (${bossAsset.bytes} decoded bytes), and the battle scene is captured`);
  assert.match(await evaluate('document.querySelector(".tower-wave-card").innerText'), /整机稳定性耗尽/);
  assert.match(await evaluate('document.querySelector(".tower-rematch-contract").innerText'), /最大漏防 · 第 [1-5] 波/);
  await click('.tower-replay-actions button', 'verify lost battle', '复算整场操作');
  assert.match(await evaluate('document.querySelector(".tower-replay-status").innerText'), /回放校验通过.*状态指纹一致/);
  await saveEvidence('hardware-defense-loss-1440.png', '.tower-wave-card');
  const refits = [[1, '升级节点'], [0, '改装为GPU 渲染'], [2, '改装为散热风道'], [2, '改装为电源余量']];
  if (desktopOnly) {
    const lostScore = Number(await evaluate('document.querySelector(".tower-result-score b").textContent'));
    await saveEvidence('hardware-defense-loss-1440.png', '.tower-wave-card');
    await click('.tower-review-waves button', 'review the first wave report', '1');
    assert.match(await evaluate('document.querySelector(".tower-outcome-heading").innerText'), /第 1 波因果报告/);
    assert.equal(await evaluate('Boolean(document.querySelector(`.sr-only[aria-label^="功率尖峰首领"]`))'), false, 'reviewing wave one must hide the fifth-wave boss');
    assert.equal(await evaluate('Boolean(document.querySelector(".tower-boss-brief"))'), false, 'wave-one review must also hide the final boss briefing');
    await saveEvidence('hardware-defense-review-wave-1-1440.png', '.tower-battlefield');
    await click('.tower-review-waves button', 'review the fifth wave report', '5');
    await waitFor('Boolean(document.querySelector(`.sr-only[aria-label^="功率尖峰首领"]`))', Boolean, 'reviewing wave five restores its boss model');
    await waitFor('Boolean(document.querySelector(".tower-boss-brief"))', Boolean, 'reviewing wave five restores its tactical boss briefing');
    checks.push('reviewing wave one hides the fifth-wave boss; reviewing wave five shows it again');
    await click('.tower-replay-actions .primary-button', 'start a desktop rematch', '沿用原阵型再战');
    await waitFor('document.querySelector(".tower-resolve")?.textContent.trim()', (value) => value === '迎击第 1 波', 'the rematch restores the original opening');
    await waitForCheckpointCommandCount(3, 'the replacement battle saves all three starting deployments');
    assert.deepEqual(await evaluate('[...document.querySelectorAll(".tower-map-slot strong")].map((node) => node.textContent)'), ['内存缓冲', '存储队列', 'CPU 调度']);
    await playWave(1);
    assert.match(await evaluate('document.querySelector(".tower-outcome .tower-rematch-comparison").textContent'), /上一局损伤 7 → 本局 7/);
    for (const [index, [slot, action]] of refits.entries()) {
      await evaluate('document.querySelector(".tower-battlefield").scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" })');
      await click('.tower-map-slot-nav button', `open desktop maintenance for slot ${slot}`, `0${slot + 1}`);
      const menuState = await waitFor(`(() => {
        const menu = document.querySelector('.tower-slot-action-bubble');
        const first = menu?.querySelector('button:not(:disabled)');
        if (!menu || !first) return null;
        const rect = menu.getBoundingClientRect();
        const field = document.querySelector('.tower-battlefield').getBoundingClientRect();
        return { visible: getComputedStyle(menu).visibility === 'visible', focused: document.activeElement === first,
          inBattlefield: rect.left >= field.left && rect.top >= field.top && rect.right <= field.right && rect.bottom <= field.bottom,
          inViewport: rect.left >= 0 && rect.top >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight,
          bounds: { x: rect.x, y: rect.y, width: rect.width, height: rect.height } };
      })()`, (value) => value?.visible && value.inBattlefield && value.inViewport, 'desktop maintenance menu is visible, in-bounds, and on-screen');
      if (index === refits.length - 1) await saveEvidence('hardware-defense-maintenance-menu-1440.png', '.tower-battlefield');
      const control = action === '升级节点' ? '.tower-slot-upgrade' : `.tower-slot-action-bubble button[aria-label$="${action}"]`;
      await click(control, `apply desktop maintenance to slot ${slot}`, action);
      await waitFor('document.querySelector(".tower-maintenance-prompt strong")?.textContent', (value) => value?.includes('机会已用'), 'only one maintenance action can be used this wave');
      checks.push(`1440px slot ${slot + 1} maintenance menu is visible and within the battlefield; focus-at-open=${menuState.focused}`);
      await playWave(index + 2, index === refits.length - 1);
    }
    assert.match(await evaluate('document.querySelector(".tower-wave-card").innerText'), /防线守住了/);
    assert.match(await evaluate('document.querySelector(".tower-result .tower-rematch-comparison").textContent'), /复仇成功/);
    const wonScore = Number(await evaluate('document.querySelector(".tower-result-score b").textContent'));
    const wonIntegrity = Number((await evaluate('document.querySelector(".tower-core-health strong").textContent')).replace('%', ''));
    assert.equal(wonScore, 70, 'the rematch contract must score exactly 70 points');
    assert.equal(wonIntegrity, 9, 'the rematch contract must finish with exactly 9% core integrity');
    await click('.tower-replay-actions button', 'verify successful desktop rematch', '复算整场操作');
    assert.match(await evaluate('document.querySelector(".tower-replay-status").innerText'), /回放校验通过/);
    assert.deepEqual(await readSharedComputerSnapshot(), campaignComputerBeforeDefense, 'loss and rematch must preserve the campaign computer');
    await saveEvidence('hardware-defense-rematch-1440.png', '.tower-wave-card');
    const desktopWidth = await evaluate('({ viewport: innerWidth, document: document.documentElement.scrollWidth })');
    assert.ok(desktopWidth.document <= desktopWidth.viewport, `the desktop rematch result must not overflow horizontally: ${JSON.stringify(desktopWidth)}`);
    checks.push(`desktop loss ${lostScore} → verified wave report and replay → rematch win ${wonScore}, ${wonIntegrity}% integrity, isolated save, no overflow`);
  } else {
    await devtools.command('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await devtools.command('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
    await touch('.tower-review-waves button:nth-child(2)');
    assert.match(await evaluate('document.querySelector(".tower-outcome-heading").innerText'), /第 1 波因果报告/);
    const lostScore = Number(await evaluate('document.querySelector(".tower-result-score b").textContent'));
    await touch('.tower-replay-actions .primary-button');
    await waitFor('document.querySelector(".tower-resolve")?.textContent.trim()', (value) => value === '迎击第 1 波', 'the rematch restores the original opening');
    await waitFor('document.activeElement?.classList.contains("tower-resolve")', Boolean, 'focus returns to the next battle action');
    await waitForCheckpointCommandCount(3, 'the replacement battle saves all three starting deployments');
    assert.deepEqual(await evaluate('[...document.querySelectorAll(".tower-map-slot strong")].map((node) => node.textContent)'), ['内存缓冲', '存储队列', 'CPU 调度']);
    await playWave(1);
    assert.match(await evaluate('document.querySelector(".tower-outcome .tower-rematch-comparison").textContent'), /上一局损伤 7 → 本局 7/);
    for (const [index, [slot, action]] of refits.entries()) {
      if (index === 1) await devtools.command('Emulation.setDeviceMetricsOverride', { width: 320, height: 844, deviceScaleFactor: 1, mobile: true });
      await evaluate('document.querySelector(".tower-battlefield").scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" })');
      await click('.tower-map-slot-nav button', `open maintenance for slot ${slot}`, `0${slot + 1}`);
      const menuState = await waitFor(`(() => {
        const menu = document.querySelector('.tower-slot-action-bubble');
        const first = menu?.querySelector('button:not(:disabled)');
        if (!menu || !first) return null;
        const style = getComputedStyle(menu);
        const rect = menu.getBoundingClientRect();
        const field = document.querySelector('.tower-battlefield').getBoundingClientRect();
        return { visible: style.visibility === 'visible' && Number(style.opacity) > 0 && style.pointerEvents !== 'none',
          inBattlefield: rect.left >= field.left && rect.top >= field.top && rect.right <= field.right && rect.bottom <= field.bottom,
          focused: document.activeElement === first, placement: menu.dataset.placement,
          bounds: { x: rect.x, y: rect.y, width: rect.width, height: rect.height, battlefield: { x: field.x, y: field.y, width: field.width, height: field.height } } };
      })()`, (value) => value?.visible && value.inBattlefield && value.focused, 'projected maintenance menu is visible, in-bounds, and keyboard-focused');
      if (index === 1) {
        const narrowLayout = await evaluate('({ viewport: innerWidth, page: document.documentElement.scrollWidth })');
        assert.deepEqual(narrowLayout, { viewport: 320, page: 320 }, 'the narrow defense battlefield must not overflow at 320px');
        await saveEvidence('hardware-defense-maintenance-320.png', '.tower-battlefield');
        checks.push(`slot ${slot + 1} maintenance menu remains inside the battlefield at 320px with no horizontal overflow: ${JSON.stringify(menuState)}`);
      }
      if (index === 0) {
        await saveEvidence('hardware-defense-maintenance-390.png', '.tower-battlefield');
        await devtools.command('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
        await devtools.command('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
        await waitFor('({ menu: Boolean(document.querySelector(".tower-slot-action-bubble")), slotFocus: document.activeElement?.classList.contains("tower-map-slot-active") })', (value) => !value?.menu && value.slotFocus, 'Escape closes maintenance and restores focus to the selected slot');
        await click('.tower-map-slot-nav button', 'reopen maintenance after keyboard dismissal', '02');
        await waitFor('({ visible: getComputedStyle(document.querySelector(".tower-slot-action-bubble"))?.visibility === "visible", focused: document.activeElement?.matches(".tower-slot-action-bubble button:not(:disabled)") })', (value) => value?.visible && value.focused, 'reopened maintenance restores focus to its first available action');
      }
      const maintenanceViewport = await evaluate('innerWidth');
      checks.push(`slot ${slot + 1} maintenance menu projects inside the ${maintenanceViewport}px viewport and focuses its first action: ${JSON.stringify(menuState)}`);
      const control = action === '升级节点' ? '.tower-slot-upgrade' : `.tower-slot-action-bubble button[aria-label$="${action}"]`;
      await touch(control);
      await waitFor('document.querySelector(".tower-maintenance-prompt strong")?.textContent', (value) => value?.includes('机会已用'), 'only one maintenance action can be used this wave');
      if (index === 1) {
        await devtools.command('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
        await waitFor('({ viewport: innerWidth, page: document.documentElement.scrollWidth })', (value) => value?.viewport === 390 && value.page <= 390, 'the 390px rematch layout is restored after its 320px touch check');
      }
      await playWave(index + 2, index === refits.length - 1);
    }
    assert.match(await evaluate('document.querySelector(".tower-wave-card").innerText'), /防线守住了/);
    assert.match(await evaluate('document.querySelector(".tower-result .tower-rematch-comparison").textContent'), /复仇成功/);
    const wonScore = Number(await evaluate('document.querySelector(".tower-result-score b").textContent'));
    const wonIntegrity = Number((await evaluate('document.querySelector(".tower-core-health strong").textContent')).replace('%', ''));
    assert.equal(wonScore, 70, 'the rematch contract must score exactly 70 points');
    assert.equal(wonIntegrity, 9, 'the rematch contract must finish with exactly 9% core integrity');
    await click('.tower-replay-actions button', 'verify successful rematch', '复算整场操作');
    assert.match(await evaluate('document.querySelector(".tower-replay-status").innerText'), /回放校验通过/);
    assert.deepEqual(await readSharedComputerSnapshot(), campaignComputerBeforeDefense, 'loss and rematch must preserve the campaign computer');
    assert.equal(await evaluate('document.documentElement.scrollWidth'), 390, 'the 390px rematch result must not overflow horizontally');
    await saveEvidence('hardware-defense-rematch-390.png', '.tower-wave-card');
    checks.push(`lost at ${lostScore}, verified replay, reviewed wave one by touch, and won at ${wonScore} with the same opening and changed refits`);
  }
  assert.deepEqual(browserErrors, [], 'the complete defense flow must have no browser or network errors');
  console.log(JSON.stringify({ status: 'passed', evidenceDirectory, checks }, null, 2));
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
if (cleanupError) throw cleanupError;
