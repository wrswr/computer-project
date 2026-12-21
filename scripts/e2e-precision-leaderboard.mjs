import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { execFile, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer as createTcpServer } from 'node:net';
import { promisify } from 'node:util';
import path from 'node:path';
import pg from 'pg';
import WebSocket from 'ws';
import {
  createDailyPrecisionChallenge,
  createPrecisionChallenge,
  BUILTIN_PRECISION_CONTENT_VERSION,
  dailyPrecisionParameters,
  getPrecisionScenario,
  parsePrecisionScenarioDocument,
  PRECISION_RULES_VERSION,
  verifyPrecisionRun,
} from '../src/game/precision-challenge.ts';

const { Pool } = pg;
const apiOnly = process.argv.includes('--api-only');
const execFileAsync = promisify(execFile);
const baseUrl = process.env.PCW_E2E_BASE_URL ?? 'http://127.0.0.1:5174';
const origin = process.env.PCW_E2E_ORIGIN ?? 'http://localhost:5174';
const host = new URL(origin).host;
const browserPath = [
  process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Google', 'Chrome', 'Application', 'chrome.exe'),
  process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'Google', 'Chrome', 'Application', 'chrome.exe'),
  process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
  process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
].filter(Boolean).find(existsSync);
const suffix = randomUUID();
const email = 'pcworld-precision-' + suffix + '@example.test';
const password = 'E2e!' + randomUUID() + 'Aa9';
const uiRegistrationEmail = 'pcworld-precision-ui-' + suffix + '@example.test';
const uiRegistrationPassword = 'UiE2e!' + randomUUID() + 'Aa9';
const uiRegistrationNickname = '擂台新手';
const nickname = '擂台验收';
const pool = new Pool({ connectionString: process.env.DATABASE_URL ?? 'postgresql://pcworld:pcworld-dev-only@127.0.0.1:5432/pcworld' });
let userId = null;
const runIds = [];
const fixtureUserIds = [];
let cookie = '';

async function reserveBrowserPort() {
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

function connectBrowserDevtools(endpoint) {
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

async function seedLeaderboardCompetitors(contentVersion) {
  const activeSeason = await pool.query("SELECT id FROM seasons WHERE status = 'active' ORDER BY starts_at DESC LIMIT 1");
  assertCondition(activeSeason.rows[0]?.id, 'no active season is available for the personal ranking fixture');
  for (let index = 0; index < 6; index += 1) {
    const competitor = await pool.query(
      "INSERT INTO users (email, password_hash) VALUES ($1, '!test-fixture-not-authenticatable!') RETURNING id",
      [`pcworld-board-rival-${suffix}-${index}@example.test`],
    );
    const competitorId = competitor.rows[0].id;
    fixtureUserIds.push(competitorId);
    await pool.query(
      'INSERT INTO player_profiles (user_id, nickname, leaderboard_public) VALUES ($1, $2, true)',
      [competitorId, `擂台对手${String(index + 1).padStart(2, '0')}`],
    );
    const match = await pool.query(
      `INSERT INTO matches (mode, status, rules_version, content_version, seed, initial_state_json, result_json, started_at, finished_at)
       VALUES ('precision', 'completed', $1, $2, $3, '{}'::jsonb, '{"verified":true,"score":100}'::jsonb, now() - interval '1 year', now())
       RETURNING id`,
      [PRECISION_RULES_VERSION, contentVersion, 800_000 + index],
    );
    const matchId = match.rows[0].id;
    runIds.push(matchId);
    await pool.query('INSERT INTO match_players (match_id, user_id, side, score, outcome) VALUES ($1, $2, 1, 100, \'win\')', [matchId, competitorId]);
    await pool.query(
      `INSERT INTO leaderboard_entries (season_id, user_id, mode, best_score, verified_match_id, content_version, achieved_at)
       VALUES ($1, $2, 'precision', 100, $3, $4, now() - interval '1 year')`,
      [activeSeason.rows[0].id, competitorId, matchId, contentVersion],
    );
  }
}

async function verifyPublicLeaderboardInBrowser(expectedNickname, expectedScore, scenarioId, contentVersion) {
  if (!browserPath) throw new Error('Chrome or Microsoft Edge is required for the PC leaderboard UI check.');
  const tempRoot = path.resolve('E:/computerstudy/tmp');
  await mkdir(tempRoot, { recursive: true });
  const profile = await mkdtemp(path.join(tempRoot, 'pcw-precision-board-'));
  if (!profile.startsWith(tempRoot + path.sep)) {
    await rm(profile, { recursive: true, force: true });
    throw new Error('Refusing to use a browser profile outside E:/computerstudy/tmp.');
  }
  const evidenceDirectory = path.resolve('docs/evidence/2026-12-14/precision-arena-ranked-pc');
  const browserPort = await reserveBrowserPort();
  let browser;
  let devtools;
  try {
    browser = spawn(browserPath, [
      '--headless=new', ...(browserPath.toLowerCase().includes('msedge.exe') ? ['--edge-skip-compat-layer-relaunch'] : []),
      '--no-first-run', '--disable-extensions', '--disable-background-mode',
      '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader',
      '--disable-breakpad', '--disable-crash-reporter', '--disable-features=Crashpad',
      '--remote-debugging-port=' + browserPort,
      '--user-data-dir=' + profile,
      'about:blank',
    ], { windowsHide: true, stdio: 'ignore' });
    for (let attempt = 0; attempt < 200; attempt += 1) {
      if (browser.exitCode !== null) throw new Error('Isolated browser exited before its debugging endpoint was ready.');
      try {
        const response = await fetch(`http://127.0.0.1:${browserPort}/json/list`);
        if (response.ok) {
          const targets = await response.json();
          const target = targets.find((item) => item.type === 'page' && item.webSocketDebuggerUrl);
          if (target) {
            devtools = connectBrowserDevtools(target.webSocketDebuggerUrl.replace('localhost', '127.0.0.1'));
            await devtools.ready;
            await devtools.command('Runtime.enable');
            await devtools.command('Page.enable');
            break;
          }
        }
      } catch { /* Wait for the isolated browser to finish starting. */ }
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    if (!devtools) throw new Error('Isolated Chrome/Edge debugging endpoint did not become ready.');
    await devtools.command('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await devtools.command('Page.navigate', { url: baseUrl + '/' });

    async function evaluate(expression) {
      const response = await devtools.command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
      if (response.exceptionDetails) throw new Error(response.exceptionDetails.text);
      return response.result?.value;
    }

    async function waitFor(expression, predicate, label, timeoutMs = 45_000) {
      const deadline = Date.now() + timeoutMs;
      let value;
      while (Date.now() < deadline) {
        value = await evaluate(expression);
        if (predicate(value)) return value;
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      const tail = await evaluate("document.body?.innerText.slice(-1000) ?? ''").catch(() => '');
      throw new Error(label + ' timed out; state=' + JSON.stringify(value) + '; page tail=' + JSON.stringify(tail));
    }

    async function click(selector, label, text) {
      const point = await evaluate(`(() => {
        const button = [...document.querySelectorAll(${JSON.stringify(selector)})].find((item) => !item.disabled && item.textContent.includes(${JSON.stringify(text)}));
        if (!button) return null;
        button.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
        const rect = button.getBoundingClientRect();
        return rect.width && rect.height ? { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, width: window.innerWidth, height: window.innerHeight } : null;
      })()`);
      assert.ok(point, 'PC leaderboard control is not visible: ' + label);
      assert.ok(point.left >= -1 && point.right <= point.width + 1 && point.top >= -1 && point.bottom <= point.height + 1,
        'PC leaderboard mouse target must be in the viewport: ' + label + ' ' + JSON.stringify(point));
      await devtools.command('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x, y: point.y });
      await devtools.command('Input.dispatchMouseEvent', { type: 'mousePressed', x: point.x, y: point.y, button: 'left', clickCount: 1 });
      await devtools.command('Input.dispatchMouseEvent', { type: 'mouseReleased', x: point.x, y: point.y, button: 'left', clickCount: 1 });
    }

    async function setInput(selector, value) {
      const result = await evaluate(`(() => {
        const input = document.querySelector(${JSON.stringify(selector)});
        if (!input) return null;
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, ${JSON.stringify(value)});
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
        return input.value;
      })()`);
      assert.equal(result, value, 'could not enter text in ' + selector);
    }

    await waitFor('Boolean(document.querySelector(\'nav.game-mode-nav button[aria-label="性能擂台"]:not(:disabled)\'))', Boolean, 'the game profile finishes loading');
    await click('nav.game-mode-nav button[aria-label="性能擂台"]', 'open the PC precision arena', '性能擂台');
    await waitFor('Boolean(document.querySelector(\'#arena-title\'))', Boolean, 'the PC precision arena opens');
    const visibleEntry = await waitFor(`(() => {
      const row = [...document.querySelectorAll('.arena-standings-list li')].find((item) => item.querySelector('.arena-standings-name')?.textContent.trim() === ${JSON.stringify(expectedNickname)});
      return row ? { nickname: row.querySelector('.arena-standings-name')?.textContent.trim(), score: Number.parseInt(row.querySelector('strong')?.textContent ?? '', 10), rank: row.querySelector('.arena-standings-rank')?.textContent.trim() } : null;
    })()`, Boolean, 'the verified public result appears in the PC season standings');
    assert.equal(visibleEntry.score, expectedScore, 'the PC standings must show the server-verified best score');
    await mkdir(evidenceDirectory, { recursive: true });
    await evaluate('window.scrollTo(0, 0)');
    const arenaScreenshot = await devtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
    await writeFile(path.join(evidenceDirectory, 'arena-top-1440.png'), Buffer.from(arenaScreenshot.data, 'base64'));
    await evaluate("document.querySelector('.arena-standings-card')?.scrollIntoView({ block: 'center', behavior: 'instant' })");
    const visibleBounds = await evaluate(`(() => {
      const row = [...document.querySelectorAll('.arena-standings-list li')].find((item) => item.querySelector('.arena-standings-name')?.textContent.trim() === ${JSON.stringify(expectedNickname)});
      const rect = row?.getBoundingClientRect();
      return rect ? { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, width: window.innerWidth, height: window.innerHeight } : null;
    })()`);
    assert.ok(visibleBounds && visibleBounds.left >= 0 && visibleBounds.right <= visibleBounds.width && visibleBounds.top >= 0 && visibleBounds.bottom <= visibleBounds.height,
      'verified score row must be visible in the 1440px leaderboard viewport: ' + JSON.stringify(visibleBounds));
    const leaderboardScreenshot = await devtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
    await writeFile(path.join(evidenceDirectory, 'leaderboard-entry-1440.png'), Buffer.from(leaderboardScreenshot.data, 'base64'));

    await seedLeaderboardCompetitors(contentVersion);
    assertCondition(cookie.startsWith('pcw_session='), 'authenticated PC challenge UI requires the temporary test session');

    await click('.account-open-button', 'open account registration from the PC game', '账号 / 云存档');
    await waitFor('Boolean(document.querySelector(\'.account-login-layout .account-form\'))', Boolean, 'the PC account credentials form opens');
    await click('.account-mode-tabs button', 'choose account registration in the game UI', '创建账号');
    await setInput('.account-form input[autocomplete="nickname"]', uiRegistrationNickname);
    await setInput('.account-form input[type="email"]', uiRegistrationEmail);
    await setInput('.account-form input[type="password"]', uiRegistrationPassword);
    await click('.account-submit', 'create a temporary account from the PC game UI', '创建账号并继续');
    const registeredNickname = await waitFor("document.querySelector('.account-profile-card strong')?.textContent.trim()", (value) => value === uiRegistrationNickname, 'the UI-created account is signed in');
    assert.equal(registeredNickname, uiRegistrationNickname, 'the PC registration form must authenticate the newly created player');
    const uiRegistrationUser = await pool.query('SELECT id FROM users WHERE email = $1', [uiRegistrationEmail]);
    assertCondition(uiRegistrationUser.rows[0]?.id, 'the PC registration form did not persist its temporary user');
    fixtureUserIds.push(uiRegistrationUser.rows[0].id);
    await waitFor("Boolean(document.querySelector('.account-logout') && !document.querySelector('.account-logout').disabled)", Boolean, 'the UI-created account finishes loading before logout');
    await click('.account-logout', 'sign out of the UI-created account', '退出');
    await waitFor('Boolean(document.querySelector(\'.account-login-layout .account-form\'))', Boolean, 'the game returns to the credentials form after logout');
    await waitFor("document.querySelector('.account-mode-tabs .account-tab-active')?.textContent.trim()", (value) => value === '登录', 'logout resets the account panel to login mode');
    await setInput('.account-form input[type="email"]', email);
    await setInput('.account-form input[type="password"]', password);
    await waitFor("Boolean(document.querySelector('.account-submit') && !document.querySelector('.account-submit').disabled)", Boolean, 'the public player login form becomes ready');
    await click('.account-submit', 'sign into the public leaderboard account in the PC game UI', '登录并读取云存档');
    const browserProfile = await waitFor("document.querySelector('.account-profile-card strong')?.textContent.trim()", (value) => value === expectedNickname, 'the UI login form opens the ranked player profile');
    assert.equal(browserProfile, expectedNickname, 'the browser must authenticate the existing public leaderboard player through the login form');
    await click('.account-close', 'return to the PC game after account login', '×');
    await waitFor('Boolean(document.querySelector(\'nav.game-mode-nav button[aria-label="性能擂台"]:not(:disabled)\'))', Boolean, 'the authenticated game profile finishes loading');
    await click('nav.game-mode-nav button[aria-label="性能擂台"]', 'open the authenticated PC precision arena', '性能擂台');
    await waitFor('Boolean(document.querySelector(\'#arena-title\'))', Boolean, 'the authenticated PC precision arena opens');
    const standingButtonSize = await evaluate("(() => { const rect = document.querySelector('.arena-standing-me')?.getBoundingClientRect(); return rect ? { width: rect.width, height: rect.height } : null; })()");
    assert.ok(standingButtonSize && standingButtonSize.width >= 44 && standingButtonSize.height >= 44,
      'the PC personal-ranking control must have a 44px minimum hit target: ' + JSON.stringify(standingButtonSize));
    await click('.arena-standing-me', 'locate the signed-in player beyond the top five', '我的名次');
    const personalStanding = await waitFor("document.querySelector('.arena-my-standing')?.textContent.trim()", (value) => value.includes('公开榜第'), 'the signed-in player rank appears on the PC leaderboard');
    const personalRank = Number(personalStanding.match(/公开榜第\s*(\d+)\s*名/)?.[1]);
    assert.ok(personalRank > 5, 'the personal ranking control must locate a player outside the public top five: ' + personalStanding);
    assert.ok(personalStanding.includes('90 分'), 'personal ranking must show the server-verified best score');
    await evaluate("document.querySelector('.arena-standings-card')?.scrollIntoView({ block: 'center', behavior: 'instant' })");
    const personalStandingScreenshot = await devtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
    await writeFile(path.join(evidenceDirectory, 'personal-standing-1440.png'), Buffer.from(personalStandingScreenshot.data, 'base64'));
    await click('.arena-rank-button', 'claim the daily ranked challenge in the game UI', '领取每日赛题');
    await waitFor("document.querySelector('.arena-stage-topline span')?.textContent.includes('今日赛季挑战')", Boolean, 'the server-issued daily challenge loads into the arena');

    async function setControl(selector, value, type) {
      const result = await evaluate(`(() => {
        const control = document.querySelector(${JSON.stringify(selector)});
        if (!control) return null;
        const prototype = ${type === 'number' ? 'HTMLInputElement' : 'HTMLSelectElement'}.prototype;
        Object.getOwnPropertyDescriptor(prototype, 'value').set.call(control, ${JSON.stringify(String(value))});
        control.dispatchEvent(new Event('input', { bubbles: true }));
        control.dispatchEvent(new Event('change', { bubbles: true }));
        return control.value;
      })()`);
      assert.equal(result, String(value), 'could not set the ranked arena control ' + selector);
    }

    await click('.arena-answer-row button', 'lock the diagnosed root cause', getPrecisionScenario(scenarioId).rootLabel);
    await click('button.secondary-button', 'commit the ranked diagnosis', '锁定预测');
    for (const command of recoveryActions(scenarioId)) {
      if (command.type === 'inspect' || command.type === 'repair-component') {
        await setControl('.arena-action-grid select', command.component, 'select');
        await click('.arena-action-grid button', 'execute the ranked hardware action', command.type === 'inspect' ? '扫描' : '维修');
      } else if (command.type === 'set-variable') {
        await setControl('.arena-adjustment select', command.variable, 'select');
        await setControl('.arena-adjustment input[type="number"]', command.value, 'number');
        await click('.arena-adjustment button', 'apply the ranked recovery tactic', '应用战术');
      }
    }
    await click('.arena-submit', 'submit the ranked round from the PC game UI', '结束本轮并复测');
    const rankedStatus = await waitFor("document.querySelector('.arena-ranked-status')?.textContent.trim()", (value) => value.includes('服务器验分通过'), 'the official ranked score is confirmed by the server');
    assert.ok(rankedStatus.includes('已计入正式赛季榜'), 'the UI must confirm that the verified result entered the season standings');
    const rankedScreenshot = await devtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
    await writeFile(path.join(evidenceDirectory, 'ranked-challenge-submit-1440.png'), Buffer.from(rankedScreenshot.data, 'base64'));
    return { visibleEntry, rankedStatus, personalStanding };
  } finally {
    if (devtools?.socket.readyState === WebSocket.OPEN) devtools.socket.close();
    if (browser?.pid && process.platform === 'win32') {
      await execFileAsync('taskkill', ['/PID', String(browser.pid), '/T', '/F'], { windowsHide: true }).catch(() => undefined);
    } else if (browser && browser.exitCode === null) {
      browser.kill();
    }
    if (browser && browser.exitCode === null) {
      await Promise.race([
        new Promise((resolve) => browser.once('close', resolve)),
        new Promise((resolve) => setTimeout(resolve, 3_000)),
      ]);
    }
    await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
}

function assertCondition(condition, message) {
  assert.equal(Boolean(condition), true, message);
}

async function request(path, init = {}) {
  const response = await fetch(baseUrl + path, {
    ...init,
    headers: {
      host,
      origin,
      ...(cookie ? { cookie } : {}),
      ...(init.body ? { 'content-type': 'application/json' } : {}),
      ...init.headers,
    },
  });
  const body = await response.json().catch(() => ({}));
  return { response, body };
}

function recoveryActions(scenarioId) {
  const commands = {
    'cpu-supply': { type: 'repair-component', component: 'cpu' },
    'gpu-render': { type: 'set-variable', variable: 'resolution-scale', value: 1 },
    'memory-pressure': { type: 'set-variable', variable: 'working-set-gb', value: 12 },
    'storage-queue': { type: 'set-variable', variable: 'storage-free-space-gb', value: 100 },
    'cooling-throttle': { type: 'repair-component', component: 'cooling' },
    'power-limit': { type: 'repair-component', component: 'psu' },
    'motherboard-post': { type: 'repair-component', component: 'motherboard' },
    'case-airflow': { type: 'repair-component', component: 'case' },
    'network-latency': { type: 'repair-component', component: 'network' },
    'firmware-check': { type: 'repair-component', component: 'firmware' },
    'os-boot': { type: 'repair-component', component: 'operatingSystem' },
    'driver-startup': { type: 'repair-component', component: 'driver' },
    'display-refresh': { type: 'repair-component', component: 'display' },
    'fan-curve-transfer': { type: 'set-variable', variable: 'fan-curve', value: 78 },
  };
  const repair = commands[scenarioId];
  return scenarioId === 'fan-curve-transfer'
    ? [{ type: 'inspect', component: 'cooling' }, { type: 'inspect', component: 'firmware' }, repair]
    : [repair];
}

async function cleanup() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const ownedRuns = userId
      ? (await client.query('SELECT match_id FROM match_players WHERE user_id = $1', [userId])).rows.map(({ match_id }) => match_id)
      : [];
    const cleanupRunIds = [...new Set([...runIds, ...ownedRuns])];
    if (cleanupRunIds.length) await client.query('DELETE FROM matches WHERE id = ANY($1::uuid[])', [cleanupRunIds]);
    const uiCreatedUser = await client.query('SELECT id FROM users WHERE email = $1', [uiRegistrationEmail]);
    const cleanupFixtureUserIds = [...new Set([...fixtureUserIds, ...uiCreatedUser.rows.map(({ id }) => id)])];
    if (cleanupFixtureUserIds.length) await client.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [cleanupFixtureUserIds]);
    if (userId) await client.query('DELETE FROM users WHERE id = $1', [userId]);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

try {
  const anonymous = await request('/api/precision-runs', { method: 'POST', body: '{}' });
  assert.equal(anonymous.response.status, 401, 'anonymous ranked challenge creation must be rejected');
  const anonymousStanding = await request('/api/leaderboards/me?mode=precision');
  assert.equal(anonymousStanding.response.status, 401, 'anonymous personal leaderboard lookup must be rejected');
  const stable = (await request('/api/content/latest')).body.release;

  const registered = await request('/api/auth/register', {
    method: 'POST', body: JSON.stringify({ email, password, nickname }),
  });
  assert.equal(registered.response.status, 201, 'temporary account registration failed: ' + JSON.stringify(registered.body));
  userId = registered.body.user.id;
  cookie = (registered.response.headers.get('set-cookie') ?? '').split(';', 1)[0];
  assertCondition(cookie.startsWith('pcw_session='), 'registration did not issue an authenticated session');

  const privateProfile = await request('/api/profile', { method: 'PATCH', body: JSON.stringify({ leaderboardPublic: false }) });
  assert.equal(privateProfile.response.ok, true, 'could not disable temporary test leaderboard visibility');
  const privateStanding = await request('/api/leaderboards/me?mode=precision');
  assert.equal(privateStanding.response.ok, true, 'private player standing should remain an account-only response');
  assert.equal(privateStanding.body.public, false, 'a private nickname must not receive a public-board position');
  const profile = await request('/api/profile', { method: 'PATCH', body: JSON.stringify({ leaderboardPublic: true }) });
  assert.equal(profile.response.ok, true, 'could not enable temporary test leaderboard visibility');

  const created = await request('/api/precision-runs', { method: 'POST', body: '{}' });
  assert.equal(created.response.status, 200, 'daily precision challenge creation failed: ' + JSON.stringify(created.body));
  const run = created.body.run;
  runIds.push(run.id);
  const dateKey = new Date().toISOString().slice(0, 10);
  const activeSeason = await pool.query("SELECT slug FROM seasons WHERE status = 'active' ORDER BY starts_at DESC LIMIT 1");
  assertCondition(activeSeason.rows[0]?.slug, 'no active season is available for the precision challenge');
  const canonicalDaily = createDailyPrecisionChallenge(activeSeason.rows[0].slug, dateKey);
  assert.equal(run.scenarioId, canonicalDaily.scenarioId, 'server daily scenario is not canonical');
  assert.equal(run.targetPercent, canonicalDaily.targetPercent, 'server target is not canonical');
  assert.equal(run.seed, canonicalDaily.seed, 'server seed is not canonical');
  assert.equal(run.rulesVersion, canonicalDaily.rulesVersion, 'server precision rules version mismatch');
  if (stable?.manifest_json?.worlds?.filter(({ type }) => type === 'arena').length === 14) {
    assert.equal(run.contentVersion, stable.content_version);
    const published = await request('/api/content/' + run.contentVersion + '/worlds/arena-' + run.scenarioId);
    assert.equal(published.response.status, 200);
    assert.deepEqual(run.scenarioSnapshot, published.body.document.scenario);
    const stored = await pool.query("SELECT result_json->'challenge'->'scenarioSnapshot' AS snapshot FROM matches WHERE id = $1", [run.id]);
    assert.deepEqual(stored.rows[0].snapshot, run.scenarioSnapshot);
  }
  const challenge = createPrecisionChallenge(run.scenarioId, run.targetPercent, run.seed, run.scenarioSnapshot);
  const scenario = run.scenarioSnapshot ?? getPrecisionScenario(run.scenarioId);
  assertCondition(scenario, 'daily scenario was not found in the client rules');

  const actions = recoveryActions(run.scenarioId).map((command) => ({ atTick: challenge.initialState.tick, command }));
  const prediction = scenario.rootLabel;
  const finalTick = challenge.initialState.tick + 10;
  const localCheck = verifyPrecisionRun({ challenge, actions, prediction, finalTick });
  assert.equal(localCheck.valid, true, 'local reference verifier rejected the generated route: ' + localCheck.reason);
  assert.equal(localCheck.passed, true, 'daily challenge route failed the mechanical contract: ' + run.scenarioId);

  const invalid = await request('/api/precision-runs/' + run.id + '/complete', {
    method: 'POST',
    body: JSON.stringify({
      prediction,
      finalTick,
      actions: [{ atTick: challenge.initialState.tick, command: { type: 'degrade-component', component: 'cpu', amount: 100 } }],
    }),
  });
  assert.equal(invalid.response.status, 422, 'unranked simulation commands must be rejected');

  const completed = await request('/api/precision-runs/' + run.id + '/complete', {
    method: 'POST', body: JSON.stringify({ actions, prediction, finalTick }),
  });
  assert.equal(completed.response.ok, true, 'server precision settlement failed: ' + JSON.stringify(completed.body));
  assert.equal(completed.body.verified, true, 'server did not verify the precision result');
  assert.equal(completed.body.passed, true, 'server result did not pass the scenario contract');
  assert.equal(completed.body.score, localCheck.score, 'client and server scores differ');
  assert.equal(completed.body.finalTick, localCheck.finalTick, 'client and server final ticks differ');
  assert.deepEqual(JSON.parse(completed.body.finalFingerprint), JSON.parse(localCheck.finalFingerprint), 'client and server simulation fingerprints differ');

  const duplicate = await request('/api/precision-runs/' + run.id + '/complete', {
    method: 'POST', body: JSON.stringify({ actions, prediction, finalTick }),
  });
  assert.equal(duplicate.response.ok, true, 'same result retry failed');
  assert.equal(duplicate.body.replayed, true, 'same submission was not idempotent');

  const board = await request('/api/leaderboards?mode=precision&limit=20');
  assert.equal(board.response.ok, true, 'precision leaderboard query failed');
  const boardEntry = board.body.entries.find((entry) => entry.nickname === nickname && Number(entry.best_score) === localCheck.score);
  assertCondition(boardEntry, 'verified precision result is missing from the leaderboard');
  assert.equal(boardEntry.replay_id, run.id, 'precision leaderboard must link the score to its verified replay');
  if (apiOnly) await seedLeaderboardCompetitors(run.contentVersion);
  const browserLeaderboard = apiOnly
    ? null
    : await verifyPublicLeaderboardInBrowser(nickname, localCheck.score, run.scenarioId, run.contentVersion);
  const personalStanding = await request('/api/leaderboards/me?mode=precision');
  assert.equal(personalStanding.response.ok, true, 'authenticated personal leaderboard lookup failed');
  assert.ok(personalStanding.body.rank > 5, 'personal leaderboard API must locate a score below the top five');
  assert.equal(personalStanding.body.bestScore, localCheck.score, 'personal leaderboard API returned a different verified best score');

  const persisted = await pool.query(
    "SELECT m.status, m.result_json->>'verified' AS verified, COUNT(mc.sequence)::int AS commands " +
    'FROM matches m LEFT JOIN match_commands mc ON mc.match_id = m.id WHERE m.id = $1 GROUP BY m.id',
    [run.id],
  );
  assert.equal(persisted.rows[0]?.status, 'completed', 'verified precision run was not persisted as completed');
  assert.equal(persisted.rows[0]?.verified, 'true', 'precision run is missing its verified marker');
  assert.equal(persisted.rows[0]?.commands, actions.length, 'precision command replay was not persisted');

  const replay = await request('/api/matches/' + run.id + '/replay');
  assert.equal(replay.response.ok, true, 'server precision replay could not be reverified: ' + JSON.stringify(replay.body));
  assert.equal(replay.body.verification.valid, true, 'precision replay endpoint did not verify the replay');
  assert.equal(replay.body.replay.score, localCheck.score, 'replay score differs from verified match');
  assert.equal(replay.body.replayEnvelope?.mode, 'precision-arena', 'precision replay response is missing its common envelope');
  assert.equal(replay.body.replayEnvelope?.payload?.scenarioId, replay.body.replay.scenarioId, 'precision replay envelope payload mismatch');
  assert.match(replay.body.replayEnvelope?.initialFingerprint ?? '', /^[a-f0-9]{64}$/, 'precision replay envelope is missing its initial snapshot fingerprint');
  assert.match(replay.body.replayEnvelope?.finalFingerprint ?? '', /^[a-f0-9]{64}$/, 'precision replay envelope is missing its final snapshot fingerprint');
  assert.deepEqual(replay.body.replay.scenarioSnapshot, run.scenarioSnapshot, 'replay must return the issued scenario');

  if (run.scenarioSnapshot) {
    const legacyChallenge = createDailyPrecisionChallenge(activeSeason.rows[0].slug, dateKey);
    const { rulesVersion, seed, initialState, scenarioId, targetPercent } = legacyChallenge;
    const legacy = await pool.query(
      "INSERT INTO matches (mode, status, rules_version, content_version, seed, initial_state_json, result_json, started_at, expires_at) " +
      "VALUES ('precision', 'running', $1, $2, $3, $4, $5, now(), $6) RETURNING id",
      [rulesVersion, BUILTIN_PRECISION_CONTENT_VERSION, seed, initialState,
        { challenge: { seasonSlug: activeSeason.rows[0].slug, dateKey, scenarioId, targetPercent } }, run.expiresAt],
    );
    const legacyId = legacy.rows[0].id;
    runIds.push(legacyId);
    await pool.query('INSERT INTO match_players (match_id, user_id, side) VALUES ($1, $2, 1)', [legacyId, userId]);
    const legacyCompleted = await request('/api/precision-runs/' + legacyId + '/complete', {
      method: 'POST', body: JSON.stringify({
        actions: recoveryActions(scenarioId).map((command) => ({ atTick: initialState.tick, command })),
        prediction: getPrecisionScenario(scenarioId).rootLabel, finalTick: initialState.tick + 10,
      }),
    });
    assert.equal(legacyCompleted.body.passed, true, 'already-issued legacy matches must still settle');
    const oldReplay = await request('/api/matches/' + legacyId + '/replay');
    assert.equal(oldReplay.body.verification?.valid, true, 'legacy replay must still verify');
    assert.equal(oldReplay.body.replay.contentVersion, BUILTIN_PRECISION_CONTENT_VERSION);

    const historicalContentVersion = 'campaign-1.5.75';
    const archivedCpu = await pool.query(
      `SELECT r.manifest_json, d.content_sha256, d.document_json
       FROM content_releases r JOIN content_world_documents d ON d.content_version = r.content_version
       WHERE r.content_version = $1 AND d.world_id = 'arena-cpu-supply'`,
      [historicalContentVersion],
    );
    assertCondition(archivedCpu.rowCount === 1, 'historical precision content fixture is missing');
    assert.equal(archivedCpu.rows[0].manifest_json.simulationVersion, 'pc-world-sim-1');
    const historicalScenario = parsePrecisionScenarioDocument(
      archivedCpu.rows[0].document_json,
      'arena-cpu-supply',
      'pc-world-sim-1',
    );
    assertCondition(historicalScenario, 'archived v1 precision scenario failed validation');
    let historicalDateKey = '';
    for (let day = 0; day < 400; day += 1) {
      const candidate = new Date(Date.UTC(2026, 0, 1 + day)).toISOString().slice(0, 10);
      if (dailyPrecisionParameters(activeSeason.rows[0].slug, candidate).scenarioId === 'cpu-supply') {
        historicalDateKey = candidate;
        break;
      }
    }
    assertCondition(historicalDateKey, 'could not find deterministic daily seed for historical CPU fixture');
    const historicalDaily = dailyPrecisionParameters(activeSeason.rows[0].slug, historicalDateKey);
    const historicalChallenge = createPrecisionChallenge(
      historicalDaily.scenarioId,
      historicalDaily.targetPercent,
      historicalDaily.seed,
      historicalScenario,
      'pc-world-sim-1',
    );
    const historicalActions = recoveryActions(historicalDaily.scenarioId).map((command) => ({
      atTick: historicalChallenge.initialState.tick,
      command,
    }));
    const historicalPrediction = historicalScenario.rootLabel;
    const historicalFinalTick = historicalChallenge.initialState.tick + 10;
    const historicalCheck = verifyPrecisionRun({
      challenge: historicalChallenge,
      actions: historicalActions,
      prediction: historicalPrediction,
      finalTick: historicalFinalTick,
    });
    assert.equal(historicalCheck.passed, true, 'historical v1 scenario route did not pass');
    const historicalMatch = await pool.query(
      `INSERT INTO matches (mode, status, rules_version, content_version, seed, initial_state_json, result_json, started_at, expires_at)
       VALUES ('precision', 'running', $1, $2, $3, $4, $5, now(), $6) RETURNING id`,
      [PRECISION_RULES_VERSION, historicalContentVersion, historicalDaily.seed, historicalChallenge.initialState,
        { challenge: {
          seasonSlug: activeSeason.rows[0].slug,
          dateKey: historicalDateKey,
          scenarioId: historicalDaily.scenarioId,
          targetPercent: historicalDaily.targetPercent,
          simulationRulesVersion: 'pc-world-sim-1',
          scenarioSnapshot: historicalScenario,
        } }, new Date(Date.now() + 60 * 60 * 1000).toISOString()],
    );
    const historicalId = historicalMatch.rows[0].id;
    runIds.push(historicalId);
    await pool.query('INSERT INTO match_players (match_id, user_id, side) VALUES ($1, $2, 1)', [historicalId, userId]);
    const historicalCompleted = await request('/api/precision-runs/' + historicalId + '/complete', {
      method: 'POST',
      body: JSON.stringify({ actions: historicalActions, prediction: historicalPrediction, finalTick: historicalFinalTick }),
    });
    assert.equal(historicalCompleted.response.ok, true, 'historical v1 precision settlement failed: ' + JSON.stringify(historicalCompleted.body));
    assert.equal(historicalCompleted.body.passed, true, 'historical v1 precision result did not pass');
    const historicalReplay = await request('/api/matches/' + historicalId + '/replay');
    assert.equal(historicalReplay.body.verification?.valid, true, 'historical v1 precision replay did not verify');
    assert.equal(historicalReplay.body.replay.contentVersion, historicalContentVersion);
    assert.equal(historicalReplay.body.replayEnvelope?.simulationRulesVersion, 'pc-world-sim-1');
    await pool.query(
      "UPDATE matches SET result_json = jsonb_set(result_json, '{challenge,scenarioSnapshot,title}', $2::jsonb) WHERE id = $1",
      [historicalId, JSON.stringify('tampered historical scenario')],
    );
    const tamperedHistory = await request('/api/matches/' + historicalId + '/replay');
    assert.equal(tamperedHistory.response.status, 409, 'replay accepted a scenario snapshot that differs from its immutable release');

    const versionRows = await pool.query("SELECT content_version FROM leaderboard_entries WHERE mode = 'precision' AND user_id = $1", [userId]);
    assert.deepEqual(new Set(versionRows.rows.map(({ content_version }) => content_version)), new Set([
      BUILTIN_PRECISION_CONTENT_VERSION,
      historicalContentVersion,
      run.contentVersion,
    ]));
    const currentBoard = await request('/api/leaderboards?mode=precision&limit=20');
    assert.equal(currentBoard.body.entries.filter((entry) => entry.nickname === nickname).length, 1, 'current board must exclude the legacy score');
  }

  await pool.query('UPDATE match_commands SET tick = tick + 1 WHERE match_id = $1 AND sequence = 0', [run.id]);
  const corruptedReplay = await request('/api/matches/' + run.id + '/replay');
  assert.equal(corruptedReplay.response.status, 409, 'tampered precision command log was not rejected');
  assert.equal(corruptedReplay.body.error, 'replay_verification_failed', 'tampered precision replay returned the wrong error');

  console.log(JSON.stringify({
    passed: true,
    scope: apiOnly ? 'API/PostgreSQL only; browser UI checks skipped' : 'API/PostgreSQL and browser UI',
    scenarioId: run.scenarioId,
    contentVersion: run.contentVersion,
    targetPercent: run.targetPercent,
    verifiedScore: completed.body.score,
    leaderboard: true,
    browserLeaderboardEntry: browserLeaderboard?.visibleEntry ?? null,
    browserPersonalStanding: browserLeaderboard?.personalStanding ?? null,
    browserRankedChallengeSubmitted: browserLeaderboard?.rankedStatus ?? null,
    replayCommands: actions.length,
    replayReverified: true,
    historicalV1Replay: true,
    historicalSnapshotTamperRejected: true,
    tamperedReplayRejected: true,
    idempotentRetry: true,
  }));
} finally {
  await cleanup();
}
