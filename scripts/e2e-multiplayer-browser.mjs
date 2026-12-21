import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer as createTcpServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import WebSocket from 'ws';
import { build, preview } from 'vite';

const { Pool } = pg;
const apiOrigin = process.env.PCWORLD_BROWSER_TEST_API ?? 'http://127.0.0.1:3000';
const disableWebgl = process.env.PCWORLD_BROWSER_DISABLE_WEBGL === '1';
const testPassword = 'multiplayer-ui-test-password-2026';
const suffix = randomUUID();
const accounts = [
  { email: `pcw-multiplayer-ui-${suffix}-a@example.test`, nickname: '维修员甲' },
  { email: `pcw-multiplayer-ui-${suffix}-b@example.test`, nickname: '审核员乙' },
  { email: `pcw-multiplayer-ui-${suffix}-viewer@example.test`, nickname: '观众丙' },
  { email: `pcw-multiplayer-ui-${suffix}-late-viewer@example.test`, nickname: '记录员丁' },
];
const browserCandidates = [
  process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Google', 'Chrome', 'Application', 'chrome.exe'),
  process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'Google', 'Chrome', 'Application', 'chrome.exe'),
  process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
  process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
].filter(Boolean);
const browserPath = browserCandidates.find(existsSync);
if (!browserPath) throw new Error('Chrome or Microsoft Edge is required for this isolated browser verification.');

const pool = new Pool({ connectionString: process.env.DATABASE_URL ?? 'postgresql://pcworld:pcworld-dev-only@127.0.0.1:5432/pcworld' });
const createdUsers = [];
let browserProcess;
const cleanupErrors = [];
const checks = [];
let primaryError;
let vite;
let previewDirectory;
let webOrigin = '';

async function apiRequest(route, { method = 'GET', body } = {}) {
  return fetch(apiOrigin + route, {
    method,
    ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(10_000),
  });
}

async function registerTemporaryAccount(account) {
  const response = await apiRequest('/api/auth/register', {
    method: 'POST',
    body: { ...account, password: testPassword },
  });
  const result = await response.json().catch(() => ({}));
  assert.equal(response.status, 201, 'temporary player account creation failed: ' + JSON.stringify(result));
  assert.match(result.user?.id ?? '', /^[0-9a-f-]{36}$/i, 'account response did not contain a UUID');
  createdUsers.push(result.user.id);
  const cookieHeaders = response.headers.getSetCookie?.() ?? [response.headers.get('set-cookie') ?? ''];
  const cookieMatch = cookieHeaders.join(';').match(/(?:^|;\s*)pcw_session=([^;]+)/);
  assert.ok(cookieMatch, 'account registration did not return a session cookie');
  return { id: result.user.id, cookie: cookieMatch[1] };
}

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
    if (!pending.has(message.id)) return;
    const { resolve, reject, timeout } = pending.get(message.id);
    pending.delete(message.id);
    clearTimeout(timeout);
    if (message.error) reject(new Error(message.error.message));
    else resolve(message.result);
  });
  socket.on('close', () => {
    for (const { reject, timeout } of pending.values()) {
      clearTimeout(timeout);
      reject(new Error('Browser DevTools connection closed.'));
    }
    pending.clear();
  });
  function command(method, params = {}, sessionId) {
    const id = ++nextId;
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`Browser DevTools command timed out: ${method}`));
      }, 45_000);
      pending.set(id, { resolve, reject, timeout });
      socket.send(JSON.stringify({ id, method, params, sessionId }), (error) => {
        if (!error) return;
        clearTimeout(timeout);
        pending.delete(id);
        reject(error);
      });
    });
  }
  return { socket, ready, command };
}

async function waitForDevTools(port, processHandle) {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (processHandle && processHandle.exitCode !== null && processHandle.exitCode !== 0) {
      throw new Error('The isolated browser exited before its debug endpoint was ready (' + processHandle.exitCode + ').');
    }
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(1000) });
      if (response.ok) {
        const { webSocketDebuggerUrl } = await response.json();
        if (webSocketDebuggerUrl) return webSocketDebuggerUrl.replace('localhost', '127.0.0.1');
      }
    } catch { /* The browser may need a moment to bind to the loopback port. */ }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('The isolated browser debug endpoint did not become ready.');
}

async function startIsolatedBrowser() {
  const port = await reserveLoopbackPort();
  const profile = await mkdtemp(path.join(path.resolve(os.tmpdir()), 'pcw-multiplayer-ui-'));
  const child = spawn(browserPath, [
    '--headless=new', '--edge-skip-compat-layer-relaunch', '--no-first-run', '--disable-extensions', '--disable-background-mode',
    ...(disableWebgl ? ['--disable-webgl'] : ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader']),
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
    '--disable-breakpad', '--disable-crash-reporter', '--disable-features=Crashpad',
    '--remote-debugging-port=' + port,
    '--user-data-dir=' + profile,
    'about:blank',
  ], { windowsHide: true, stdio: 'ignore' });
  browserProcess = { child, port, profile, devtools: null };
  browserProcess.devtools = connectDevTools(await waitForDevTools(port, child));
  await browserProcess.devtools.ready;
}

async function startBrowser(account) {
  const { devtools } = browserProcess;
  const { browserContextId } = await devtools.command('Target.createBrowserContext', { disposeOnDetach: true });
  await devtools.command('Storage.setCookies', {
    browserContextId,
    cookies: [{ name: 'pcw_session', value: account.cookie, url: webOrigin, path: '/', httpOnly: true, sameSite: 'Lax' }],
  });
  const { targetId } = await devtools.command('Target.createTarget', { url: 'about:blank', browserContextId });
  const { sessionId } = await devtools.command('Target.attachToTarget', { targetId, flatten: true });
  const command = (method, params) => devtools.command(method, params, sessionId);
  await command('Runtime.enable');
  await command('Page.enable');
  await command('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await command('Page.addScriptToEvaluateOnNewDocument', {
    source: `if (location.origin === ${JSON.stringify(new URL(webOrigin).origin)}) localStorage.setItem('pc-world.render-quality.v1', 'performance');`,
  });
  await command('Page.navigate', { url: webOrigin + '/' });
  return { command };
}

async function evaluate(browser, expression) {
  let response;
  try {
    response = await browser.command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  } catch (error) {
    throw new Error(error.message + ' while evaluating ' + expression.slice(0, 140), { cause: error });
  }
  if (response.exceptionDetails) throw new Error(response.exceptionDetails.text);
  return response.result?.value;
}

async function waitFor(browser, expression, predicate, label, timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs;
  let value;
  while (Date.now() < deadline) {
    try {
      value = await evaluate(browser, expression);
    } catch (error) {
      // Reload replaces the execution context while the target remains attached.
      // Only read-only polling is retried so commands cannot be submitted twice.
      if (!/Inspected target navigated or closed|Execution context was destroyed|Cannot find context with specified id/i.test(error.message)) throw error;
      await new Promise((resolve) => setTimeout(resolve, 100));
      continue;
    }
    if (predicate(value)) return value;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(label + ' timed out; last state: ' + JSON.stringify(value));
}

async function clickButton(browser, text) {
  const expression = `(() => { const button = [...document.querySelectorAll('button')].find((item) => item.textContent.includes(${JSON.stringify(text)})); return button ? { disabled: button.disabled } : null; })()`;
  await waitFor(browser, expression, (value) => value && !value.disabled, `button ready: ${text}`);
  const clicked = await evaluate(browser, `(() => { const button = [...document.querySelectorAll('button')].find((item) => item.textContent.includes(${JSON.stringify(text)}) && !item.disabled); if (!button) return false; button.click(); return true; })()`);
  assert.equal(clicked, true, 'could not click button: ' + text);
}

async function selectFirstComponent(browser) {
  const expression = "(() => { const button = document.querySelector('.multiplayer-choice:not(:disabled)'); return Boolean(button); })()";
  await waitFor(browser, expression, Boolean, 'root-cause options become available');
  const selected = await evaluate(browser, "(() => { const button = document.querySelector('.multiplayer-choice:not(:disabled)'); if (!button) return false; button.click(); return true; })()");
  assert.equal(selected, true, 'first root-cause choice is missing');
}

async function fillRoomCode(browser, roomCode) {
  const filled = await evaluate(browser, `(() => { const input = document.querySelector('.multiplayer-room-entry input'); if (!input) return false; const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; setter.call(input, ${JSON.stringify(roomCode)}); input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  assert.equal(filled, true, 'room-code field is missing');
}

async function selectMultiplayerMode(browser) {
  await waitFor(browser,
    "(() => { const button = document.querySelector('button[aria-label=\"冒险世界\"]'); return Boolean(button) && !button.disabled; })()",
    Boolean,
    'main game shell finishes loading');
  await clickButton(browser, '更多玩法');
  await clickButton(browser, '自由实验室');
  await waitFor(browser,
    "document.querySelector('#free-lab-title')?.textContent.trim()",
    (value) => value === '自由实验室',
    'free lab opens to initialize the profile save');
  await clickButton(browser, '降低健康度 45%');
  const campaignComputer = await waitForSharedComputerSnapshot(browser, 'free lab cooling fault before multiplayer',
    (snapshot) => snapshot?.components?.cooling?.health === 55);
  const openedModes = await evaluate(browser, "(() => { const button = document.querySelector('nav.game-mode-nav button[aria-controls=\"game-mode-overflow\"]'); if (!button || button.disabled) return false; button.click(); return true; })()");
  assert.equal(openedModes, true, 'could not reopen secondary game modes');
  await clickButton(browser, '真人竞技');
  await waitFor(browser,
    "document.querySelector('.multiplayer-connection')?.textContent.trim()",
    (value) => Boolean(value),
    'main game shell mounts multiplayer mode');
  return campaignComputer;
}

async function readSharedComputerSnapshot(browser) {
  return evaluate(browser, `(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('pc-world');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const value = await new Promise((resolve, reject) => {
      const request = db.transaction('player-progress', 'readonly').objectStore('player-progress').get('local-player');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    db.close();
    return value?.sharedComputer ?? null;
  })()`);
}

async function waitForSharedComputerSnapshot(browser, label, isReady = Boolean) {
  const deadline = Date.now() + 20_000;
  let snapshot;
  while (Date.now() < deadline) {
    snapshot = await readSharedComputerSnapshot(browser);
    if (isReady(snapshot)) return snapshot;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(label + ' did not persist a campaign computer snapshot');
}

try {
  // Use the current production bundle so reloads cannot race Vite HMR or dependency optimization.
  // The isolated Compose project reserves its own allowed loopback origin.
  previewDirectory = await mkdtemp(path.join(os.tmpdir(), 'pcw-multiplayer-preview-'));
  await build({ build: { outDir: previewDirectory, emptyOutDir: true }, logLevel: 'warn' });
  vite = await preview({ build: { outDir: previewDirectory }, preview: { host: '127.0.0.1', port: Number(process.env.PCWORLD_TEST_WEB_PORT ?? 5176), strictPort: true }, logLevel: 'warn' });
  webOrigin = vite.resolvedUrls?.local?.[0] ?? '';
  assert.ok(webOrigin, 'isolated Vite server did not expose a local URL');
  const health = await fetch(apiOrigin + '/api/health', { signal: AbortSignal.timeout(5_000) });
  assert.equal(health.ok, true, 'API health check failed');
  await startIsolatedBrowser();
  const clients = [];
  const campaignComputersBeforeMatch = [];
  // Only one client loads the opening 3D world at a time on the test host.
  for (const account of accounts) {
    const browser = await startBrowser(await registerTemporaryAccount(account));
    clients.push(browser);
    campaignComputersBeforeMatch.push(await selectMultiplayerMode(browser));
    await waitFor(browser,
      "document.querySelector('.multiplayer-connection')?.textContent.trim()",
      (value) => value === '实时服务在线',
      'logged-in multiplayer client connection');
    console.log(`Multiplayer browser ${clients.length}/${accounts.length} connected.`);
  }
  const [first, second, viewer, lateViewer] = clients;
  checks.push('two player profiles and one viewer profile authenticate and connect to the real multiplayer UI');
  checks.push('the complete game shell records a campaign computer in free lab, then enters multiplayer with that baseline before matchmaking');

  await clickButton(first, '快速匹配');
  const quickMatchCode = await waitFor(first,
    "({ code: document.querySelector('.multiplayer-room-code')?.textContent.trim(), status: document.querySelector('.multiplayer-queue-status')?.textContent.trim() })",
    (value) => value?.code?.length === 6 && value.status?.includes('正在寻找在线对手'),
    'first player enters the visible quick-match queue');
  await clickButton(second, '快速匹配');
  const quickMatchPair = await Promise.all([first, second].map((browser) => waitFor(
    browser,
    "({ code: document.querySelector('.multiplayer-room-code')?.textContent.trim(), round: document.querySelector('.multiplayer-round-top .card-kicker')?.textContent.trim(), role: document.querySelector('.multiplayer-role-badge')?.textContent.trim() })",
    (value) => value?.code === quickMatchCode.code && value.round?.includes('ROUND 01') && Boolean(value.role),
    'quick-match automatically pairs and starts both browser clients',
  )));
  assert.notEqual(quickMatchPair[0].role.includes('维修员'), quickMatchPair[1].role.includes('维修员'), 'quick-match did not assign opposing roles');
  checks.push('quick-match queue finds the waiting opponent, auto-starts the same room, and assigns opposite roles');
  await clickButton(first, '离开房间');
  await waitFor(second,
    "document.querySelector('.multiplayer-final-result h2')?.textContent.trim()",
    (value) => value === '阵营 2 获胜',
    'quick-match departure settles according to the normal forfeit rules');
  await clickButton(second, '离开房间');
  await Promise.all([first, second].map((browser) => waitFor(browser,
    "Boolean(document.querySelector('.multiplayer-lobby'))",
    Boolean,
    'quick-match players return to the lobby')));

  await clickButton(first, '创建房间');
  const roomCode = await waitFor(first,
    "document.querySelector('.multiplayer-room-code')?.textContent.trim()",
    (value) => typeof value === 'string' && value.length === 6,
    'host creates a shareable room');
  await fillRoomCode(second, roomCode);
  await clickButton(second, '作为玩家加入');
  await Promise.all([first, second].map((browser) => waitFor(
    browser,
    "(() => ({ code: document.querySelector('.multiplayer-room-code')?.textContent.trim(), players: [...document.querySelectorAll('.multiplayer-player strong')].map((item) => item.textContent.trim()) }))()",
    (value) => value?.code === roomCode && value.players?.includes('维修员甲') && value.players.includes('审核员乙'),
    'both players see the same joined room',
  )));
  checks.push('host creation and second-player join synchronize the room roster in both browsers');

  await fillRoomCode(viewer, roomCode);
  await clickButton(viewer, '进入观众席');
  await waitFor(viewer,
    "(() => ({ code: document.querySelector('.multiplayer-room-code')?.textContent.trim(), meta: document.querySelector('.multiplayer-match-meta')?.textContent, remembered: JSON.parse(localStorage.getItem('pc-world-multiplayer-room') || 'null') }))()",
    (value) => value?.code === roomCode && value.meta?.includes('1 名观众') && value.remembered?.role === 'spectator',
    'third account joins as spectator');
  checks.push('a third authenticated account joins the room as a spectator');

  await clickButton(first, '开始比赛');
  const roleByBrowser = await Promise.all([first, second].map((browser) => waitFor(
    browser,
    "(() => ({ round: document.querySelector('.multiplayer-round-top .card-kicker')?.textContent.trim(), role: document.querySelector('.multiplayer-role-badge')?.textContent.trim(), activeChoices: document.querySelectorAll('.multiplayer-choice-active').length, submitDisabled: document.querySelector('.multiplayer-submit')?.disabled }))()",
    (value) => value?.round?.includes('ROUND 01') && Boolean(value.role),
    'both clients receive the first hidden-answer round',
  )));
  assert.notEqual(roleByBrowser[0].role.includes('维修员'), roleByBrowser[1].role.includes('维修员'), 'players did not receive opposite roles');
  assert.equal(roleByBrowser[0].activeChoices + roleByBrowser[1].activeChoices, 0, 'a root cause appears preselected before either player acts');
  assert.equal(roleByBrowser[0].submitDisabled, true, 'empty root-cause choice should not be submittable');
  checks.push('first round assigns opposing roles and requires an explicit root-cause choice');

  const audienceState = await waitFor(viewer,
    "(() => ({ role: document.querySelector('.multiplayer-role-badge')?.textContent.trim(), vote: Boolean(document.querySelector('.multiplayer-audience-vote')), choices: Boolean(document.querySelector('.multiplayer-choice-grid')) }))()",
    (value) => value?.role === '观众席' && value.vote,
    'spectator receives a read-only match view');
  assert.equal(audienceState.choices, false, 'spectator was given player-only diagnosis controls');
  const scoreBeforeVote = await evaluate(viewer, "[...document.querySelectorAll('.multiplayer-match-main .multiplayer-scoreboard strong')].map((item) => item.textContent.trim()).join('-')");
  await clickButton(viewer, '支持阵营 1');
  const voteState = await waitFor(viewer,
    "(() => ({ button: [...document.querySelectorAll('.multiplayer-audience-vote button')].find((item) => item.textContent.includes('支持阵营 1'))?.textContent.trim(), disabled: [...document.querySelectorAll('.multiplayer-audience-vote button')].find((item) => item.textContent.includes('支持阵营 1'))?.disabled, score: [...document.querySelectorAll('.multiplayer-match-main .multiplayer-scoreboard strong')].map((item) => item.textContent.trim()).join('-') }))()",
    (value) => value?.button?.includes('· 1') && value.disabled,
    'spectator vote persists for the current round');
  assert.equal(voteState.score, scoreBeforeVote, 'spectator vote changed the official match score');
  checks.push('spectator can vote once per round without changing either player’s score');

  const engineer = roleByBrowser[0].role.includes('维修员') ? first : second;
  const auditor = engineer === first ? second : first;
  await selectFirstComponent(engineer);
  await waitFor(engineer, "document.querySelector('.multiplayer-submit')?.disabled", (value) => value === false, 'engineer makes an explicit choice');
  await clickButton(engineer, '提交本轮判断');
  await waitFor(engineer, "document.querySelector('.multiplayer-submitted')?.innerText", (value) => value?.includes('答案已锁定'), 'engineer answer locks');
  const pendingView = await evaluate(auditor,
    "({ resultVisible: Boolean(document.querySelector('.multiplayer-round-result')), activeChoices: document.querySelectorAll('.multiplayer-choice-active').length, submitVisible: Boolean(document.querySelector('.multiplayer-submit')) })");
  assert.equal(pendingView.resultVisible, false, 'round result was disclosed before the second player submitted');
  assert.equal(pendingView.activeChoices, 0, 'the engineer selection leaked into the other browser');
  assert.equal(pendingView.submitVisible, true, 'the other player cannot independently submit their answer');
  checks.push('server waits for both hidden answers and does not leak one browser’s selection into the other');

  await selectFirstComponent(auditor);
  await clickButton(auditor, '提交本轮判断');
  await Promise.all([first, second].map((browser) => waitFor(
    browser,
    "(() => ({ ruling: document.querySelector('.multiplayer-round-result h2')?.textContent.trim(), history: document.querySelectorAll('.multiplayer-history li').length, meta: document.querySelector('.multiplayer-match-meta')?.textContent }))()",
    (value) => Boolean(value?.ruling) && value.history === 1 && value.meta?.includes('1 / 6 轮'),
    'server reveals and records the completed first round',
  )));
  checks.push('both clients receive the server ruling, score history, and next round');

  await second.command('Page.reload', { ignoreCache: true });
  const rejoined = await waitFor(second,
    "(() => ({ connection: document.querySelector('.multiplayer-connection')?.textContent.trim(), code: document.querySelector('.multiplayer-room-code')?.textContent.trim(), round: document.querySelector('.multiplayer-round-top .card-kicker')?.textContent.trim(), online: [...document.querySelectorAll('.multiplayer-player')].filter((item) => item.innerText.includes('在线')).length, activeChoices: document.querySelectorAll('.multiplayer-choice-active').length, submitDisabled: document.querySelector('.multiplayer-submit')?.disabled }))()",
    (value) => value?.connection === '实时服务在线' && value.code === roomCode && value.round?.includes('ROUND 02') && value.online === 2,
    'reloaded player automatically rejoins the active room',
  );
  assert.equal(rejoined.activeChoices, 0, 'reloaded client reused a stale root-cause selection');
  assert.equal(rejoined.submitDisabled, true, 'rejoined player should make a fresh explicit choice');
  checks.push('page refresh automatically restores the active room without carrying a stale answer');

  for (let roundIndex = 1; roundIndex < 6; roundIndex += 1) {
    const roundLabel = 'ROUND ' + String(roundIndex + 1).padStart(2, '0');
    await waitFor(first,
      "document.querySelector('.multiplayer-round-top .card-kicker')?.textContent.trim()",
      (value) => value?.includes(roundLabel),
      roundLabel + ' starts for both players');
    const firstRole = await evaluate(first, "document.querySelector('.multiplayer-role-badge')?.textContent.trim()");
    const engineer = firstRole?.includes('维修员') ? first : second;
    const auditor = engineer === first ? second : first;
    await selectFirstComponent(engineer);
    await clickButton(engineer, '提交本轮判断');
    await waitFor(engineer, "document.querySelector('.multiplayer-submitted')?.innerText", (value) => value?.includes('答案已锁定'), roundLabel + ' engineer answer locks');
    await selectFirstComponent(auditor);
    await clickButton(auditor, '提交本轮判断');
    if (roundIndex === 5) {
      await waitFor(first, "document.querySelector('.multiplayer-final-result h2')?.textContent.trim()", Boolean, 'six-round server result');
    } else {
      await waitFor(first, "document.querySelectorAll('.multiplayer-history li').length", (value) => value === roundIndex + 1, roundLabel + ' ruling is recorded');
    }
  }
  await Promise.all([first, second].map((browser) => waitFor(browser,
    "({ result: document.querySelector('.multiplayer-final-result h2')?.textContent.trim(), history: document.querySelectorAll('.multiplayer-history li').length })",
    (value) => Boolean(value?.result) && value.history === 6,
    'six-round match completes on both clients')));
  checks.push('all six alternating roles resolve and both clients receive the completed match');

  await clickButton(viewer, '离开房间');
  await waitFor(viewer, "Boolean(document.querySelector('.multiplayer-lobby'))", Boolean, 'spectator leaves the live room');
  await fillRoomCode(viewer, roomCode);
  await clickButton(viewer, '进入观众席');
  const completedSpectator = await waitFor(viewer,
    "({ result: document.querySelector('.multiplayer-final-result h2')?.textContent.trim(), replay: document.querySelector('.multiplayer-replay-status')?.textContent.trim(), history: document.querySelectorAll('.multiplayer-history li').length })",
    (value) => Boolean(value?.result) && value.history === 6 && value.replay === '服务器回放已验证并读取。',
    'late spectator opens the completed result and verified replay');
  assert.ok(completedSpectator.result, 'late spectator did not receive the match result');
  checks.push('a spectator can leave and re-enter the same completed room and reload its verified replay');

  await fillRoomCode(lateViewer, roomCode);
  await clickButton(lateViewer, '进入观众席');
  const newSpectator = await waitFor(lateViewer,
    "({ result: document.querySelector('.multiplayer-final-result h2')?.textContent.trim(), replay: document.querySelector('.multiplayer-replay-status')?.textContent.trim(), history: document.querySelectorAll('.multiplayer-history li').length })",
    (value) => Boolean(value?.result) && value.history === 6 && value.replay === '服务器回放已验证并读取。',
    'a new spectator joins the completed match and reads the verified replay');
  assert.ok(newSpectator.result, 'new spectator did not receive the completed result');
  checks.push('a new authenticated spectator can join an ended room and read its verified replay');

  await Promise.all([first, second].map(async (browser) => {
    await clickButton(browser, '回到房间列表');
    await waitFor(browser, "Boolean(document.querySelector('.multiplayer-lobby'))", Boolean, 'player returns from completed match');
  }));
  await clickButton(first, '创建房间');
  const waitingRoomCode = await waitFor(first,
    "document.querySelector('.multiplayer-room-code')?.textContent.trim()",
    (value) => typeof value === 'string' && value.length === 6,
    'host creates a waiting room');
  await clickButton(first, '离开房间');
  await waitFor(first, "Boolean(document.querySelector('.multiplayer-lobby'))", Boolean, 'host closes the waiting room');
  const abandoned = await pool.query("SELECT status, result_json->>'reason' AS reason FROM matches WHERE room_code = $1", [waitingRoomCode]);
  assert.equal(abandoned.rows[0]?.status, 'abandoned', 'explicitly leaving as host did not persist room closure');
  assert.equal(abandoned.rows[0]?.reason, 'host-left', 'closed room lost the host-left reason');
  await fillRoomCode(second, waitingRoomCode);
  await clickButton(second, '作为玩家加入');
  const closedRoomNotice = await waitFor(second,
    "document.querySelector('.multiplayer-notice')?.textContent.trim()",
    (value) => value === '这间房已结束。',
    'closed waiting room rejects a new player with a closed-room message');
  assert.equal(closedRoomNotice, '这间房已结束。');
  checks.push('host departure archives a waiting room and a later player receives the accurate closed-room state');

  await clickButton(first, '创建房间');
  const forfeitRoomCode = await waitFor(first,
    "document.querySelector('.multiplayer-room-code')?.textContent.trim()",
    (value) => typeof value === 'string' && value.length === 6,
    'host creates a second match for the forfeit path');
  await fillRoomCode(second, forfeitRoomCode);
  await clickButton(second, '作为玩家加入');
  await waitFor(second, "document.querySelector('.multiplayer-room-code')?.textContent.trim()", (value) => value === forfeitRoomCode, 'second player joins the forfeit match');
  await clickButton(first, '开始比赛');
  await waitFor(second, "document.querySelector('.multiplayer-round-top .card-kicker')?.textContent.trim()", (value) => value?.includes('ROUND 01'), 'forfeit match starts');
  await clickButton(first, '离开房间');
  const forfeitResult = await waitFor(second,
    "({ heading: document.querySelector('.multiplayer-final-result h2')?.textContent.trim(), reason: document.querySelector('.multiplayer-final-result p')?.textContent.trim(), replay: document.querySelector('.multiplayer-replay-status')?.textContent.trim() })",
    (value) => value?.heading === '阵营 2 获胜' && value.reason?.includes('按规则判负') && value.replay === '服务器回放已验证并读取。',
    'running host departure gives the connected opponent a verified forfeit result');
  assert.equal(forfeitResult.heading, '阵营 2 获胜');
  const forfeitMatch = await pool.query("SELECT status, result_json->>'reason' AS reason, result_json->>'winnerSide' AS winner_side FROM matches WHERE room_code = $1", [forfeitRoomCode]);
  assert.equal(forfeitMatch.rows[0]?.status, 'completed', 'running departure was not finalized');
  assert.equal(forfeitMatch.rows[0]?.reason, 'forfeit', 'forfeit result reason did not persist');
  assert.equal(forfeitMatch.rows[0]?.winner_side, '2', 'the connected opponent did not receive the forfeit win');
  checks.push('leaving a running match forfeits immediately, persists the opponent win, and yields a verified replay');

  await Promise.all([first, second, viewer, lateViewer].map(async (browser, index) => {
    const afterMatch = await waitForSharedComputerSnapshot(browser, 'multiplayer profile ' + (index + 1) + ' after matches');
    assert.deepEqual(afterMatch, campaignComputersBeforeMatch[index], 'multiplayer changed the local campaign computer for profile ' + (index + 1));
  }));
  checks.push('six-round match, spectator flows, quick-match forfeit, room closure, and page refresh preserve each profile’s campaign computer');

  console.log(JSON.stringify({ status: 'passed', checks }, null, 2));
} catch (error) {
  primaryError = error;
} finally {
  if (browserProcess) {
    const browser = browserProcess;
    if (!browser.devtools) {
      try {
        const response = await fetch(`http://127.0.0.1:${browser.port}/json/version`, { signal: AbortSignal.timeout(1000) });
        if (response.ok) {
          const version = await response.json();
          browser.devtools = connectDevTools(version.webSocketDebuggerUrl.replace('localhost', '127.0.0.1'));
          await browser.devtools.ready;
        }
      } catch { /* The browser may never have opened its debugging port. */ }
    }
    if (browser.devtools?.socket.readyState === WebSocket.OPEN) {
      try {
        let closeTimer;
        await Promise.race([
          browser.devtools.command('Browser.close'),
          new Promise((resolve) => { closeTimer = setTimeout(resolve, 1500); }),
        ]);
        clearTimeout(closeTimer);
      } catch { /* Continue cleanup after an isolated browser has already closed. */ }
    }
    if (browser.devtools?.socket.readyState === WebSocket.OPEN) browser.devtools.socket.close();
    if (browser.child.exitCode === null) {
      await new Promise((resolve) => {
        const timeout = setTimeout(resolve, 5000);
        browser.child.once('close', () => { clearTimeout(timeout); resolve(); });
      });
    }
    if (browser.child.exitCode === null) {
      if (process.platform === 'win32' && browser.child.pid) {
        await new Promise((resolve) => {
          const taskkill = path.join(process.env.SystemRoot ?? process.env.WINDIR ?? 'C:\\Windows', 'System32', 'taskkill.exe');
          const killer = spawn(taskkill, ['/PID', String(browser.child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
          const timeout = setTimeout(resolve, 5000);
          killer.once('close', () => { clearTimeout(timeout); resolve(); });
          killer.once('error', () => { clearTimeout(timeout); resolve(); });
        });
      } else if (process.platform !== 'win32') {
        browser.child.kill();
        await Promise.race([
          new Promise((resolve) => browser.child.once('close', resolve)),
          new Promise((resolve) => setTimeout(resolve, 3000)),
        ]);
      }
    }
  }
  if (vite) await vite.close();
  const tempRoot = path.resolve(os.tmpdir());
  if (previewDirectory?.startsWith(tempRoot + path.sep)) {
    try { await rm(previewDirectory, { recursive: true, force: true, maxRetries: 6, retryDelay: 250 }); }
    catch (error) { cleanupErrors.push(error); }
  }
  if (browserProcess) {
    const { profile } = browserProcess;
    if (!profile.startsWith(tempRoot + path.sep)) {
      cleanupErrors.push(new Error('Refusing to remove a browser profile outside the temporary directory.'));
    } else {
      try {
        await rm(profile, { recursive: true, force: true, maxRetries: 12, retryDelay: 250 });
      } catch (error) {
        cleanupErrors.push(error);
      }
    }
  }
  if (createdUsers.length) {
    try {
      await pool.query(
        'DELETE FROM matches WHERE id IN (SELECT match_id FROM match_players WHERE user_id = ANY($1::uuid[]))',
        [createdUsers],
      );
      await pool.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [createdUsers]);
      console.log('Temporary multiplayer accounts and match data deleted.');
    } catch (error) { cleanupErrors.push(error); }
  }
  await pool.end();
}

if (primaryError) throw primaryError;
if (cleanupErrors.length) throw new AggregateError(cleanupErrors, 'Multiplayer browser verification ran, but cleanup failed.');
