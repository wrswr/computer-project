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
import { createServer } from 'vite';

const { Pool } = pg;
const apiOrigin = process.env.PCWORLD_BROWSER_TEST_API ?? 'http://127.0.0.1:3000';
const testPassword = 'multiplayer-ui-test-password-2026';
const suffix = randomUUID();
const accounts = [
  { email: `pcw-multiplayer-ui-${suffix}-a@example.test`, nickname: '维修员甲' },
  { email: `pcw-multiplayer-ui-${suffix}-b@example.test`, nickname: '审核员乙' },
  { email: `pcw-multiplayer-ui-${suffix}-viewer@example.test`, nickname: '观众丙' },
];
const edgeCandidates = [
  process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
  process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
].filter(Boolean);
const edgePath = edgeCandidates.find(existsSync);
if (!edgePath) throw new Error('Microsoft Edge is required for this isolated browser verification.');

const pool = new Pool({ connectionString: process.env.DATABASE_URL ?? 'postgresql://pcworld:pcworld-dev-only@127.0.0.1:5432/pcworld' });
const createdUsers = [];
const browsers = [];
const profiles = [];
const cleanupErrors = [];
const checks = [];
let primaryError;
let vite;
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

async function waitForDevTools(port, processHandle) {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    if (processHandle.exitCode !== null) throw new Error('Isolated Edge exited before its debug endpoint was ready.');
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (response.ok) return;
    } catch { /* Edge may need a moment to bind to the loopback port. */ }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('Isolated Edge debug endpoint did not become ready.');
}

async function startBrowser(account) {
  const port = await reserveLoopbackPort();
  const profile = await mkdtemp(path.join(path.resolve(os.tmpdir()), 'pcw-multiplayer-ui-'));
  profiles.push(profile);
  const child = spawn(edgePath, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--disable-extensions', '--disable-background-mode',
    '--remote-debugging-port=' + port,
    '--user-data-dir=' + profile,
    'about:blank',
  ], { windowsHide: true, stdio: 'ignore' });
  browsers.push({ child, devtools: null });
  await waitForDevTools(port, child);
  const targetResponse = await fetch(`http://127.0.0.1:${port}/json/list`);
  const target = (await targetResponse.json()).find((item) => item.type === 'page' && item.webSocketDebuggerUrl);
  assert.ok(target, 'isolated Edge page target is unavailable');
  const devtools = connectDevTools(target.webSocketDebuggerUrl.replace('localhost', '127.0.0.1'));
  browsers.at(-1).devtools = devtools;
  await devtools.ready;
  const command = devtools.command;
  await command('Runtime.enable');
  await command('Page.enable');
  await command('Network.enable');
  const cookie = await command('Network.setCookie', {
    name: 'pcw_session', value: account.cookie, url: webOrigin, path: '/', httpOnly: true, sameSite: 'Lax',
  });
  assert.equal(cookie.success, true, 'could not establish the isolated player session');
  await command('Page.navigate', { url: webOrigin + '/scripts/e2e-multiplayer-panel.html' });
  return { command, process: child };
}

async function evaluate(browser, expression) {
  const response = await browser.command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (response.exceptionDetails) throw new Error(response.exceptionDetails.text);
  return response.result?.value;
}

async function waitFor(browser, expression, predicate, label, timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs;
  let value;
  while (Date.now() < deadline) {
    value = await evaluate(browser, expression);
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
  const expression = "(() => { const button = document.querySelector('.multiplayer-choice'); if (!button) return false; button.click(); return true; })()";
  assert.equal(await evaluate(browser, expression), true, 'first root-cause choice is missing');
}

async function fillRoomCode(browser, roomCode) {
  const filled = await evaluate(browser, `(() => { const input = document.querySelector('.multiplayer-room-entry input'); if (!input) return false; const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; setter.call(input, ${JSON.stringify(roomCode)}); input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  assert.equal(filled, true, 'room-code field is missing');
}

try {
  // The realtime service accepts the project’s explicit local web origins, including 5176.
  vite = await createServer({ server: { host: '127.0.0.1', port: 5176, strictPort: true }, appType: 'mpa' });
  await vite.listen();
  webOrigin = vite.resolvedUrls?.local?.[0] ?? '';
  assert.ok(webOrigin, 'isolated Vite server did not expose a local URL');
  const health = await fetch(apiOrigin + '/api/health', { signal: AbortSignal.timeout(5_000) });
  assert.equal(health.ok, true, 'API health check failed');
  const harness = await fetch(webOrigin + '/scripts/e2e-multiplayer-panel.html', { signal: AbortSignal.timeout(5_000) });
  assert.equal(harness.ok, true, 'Vite did not serve the multiplayer harness');

  const [firstAccount, secondAccount, viewerAccount] = await Promise.all(accounts.map(registerTemporaryAccount));
  const [first, second, viewer] = await Promise.all([startBrowser(firstAccount), startBrowser(secondAccount), startBrowser(viewerAccount)]);
  await Promise.all([first, second, viewer].map((browser) => waitFor(
    browser,
    "({ harness: document.querySelector('#multiplayer-panel-harness')?.dataset.status, connection: document.querySelector('.multiplayer-connection')?.textContent.trim() })",
    (value) => value?.harness === 'ready' && value?.connection === '实时服务在线',
    'logged-in multiplayer client connection',
  )));
  checks.push('two player profiles and one viewer profile authenticate and connect to the real multiplayer UI');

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

  console.log(JSON.stringify({ status: 'passed', checks }, null, 2));
} catch (error) {
  primaryError = error;
} finally {
  for (const browser of browsers) {
    if (browser.devtools?.socket.readyState === WebSocket.OPEN) {
      try {
        await browser.devtools.command('Page.navigate', { url: 'about:blank' });
        await new Promise((resolve) => setTimeout(resolve, 200));
      } catch { /* Continue cleanup after a page has already closed. */ }
    }
    if (browser.devtools?.socket.readyState === WebSocket.OPEN) browser.devtools.socket.close();
    if (browser.child.exitCode === null) {
      browser.child.kill();
      await Promise.race([
        new Promise((resolve) => browser.child.once('close', resolve)),
        new Promise((resolve) => setTimeout(resolve, 3000)),
      ]);
    }
  }
  if (vite) await vite.close();
  const tempRoot = path.resolve(os.tmpdir());
  for (const profile of profiles) {
    if (!profile.startsWith(tempRoot + path.sep)) {
      cleanupErrors.push(new Error('Refusing to remove an Edge profile outside the temporary directory.'));
      continue;
    }
    await rm(profile, { recursive: true, force: true });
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
