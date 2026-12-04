import { execFileSync, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer as createTcpServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';
import { createServer } from 'vite';

const apiOrigin = process.env.PCWORLD_BROWSER_TEST_API ?? 'http://127.0.0.1:3000';
const testEmail = `pcw-cloud-ui-${randomUUID()}@example.test`;
const testPassword = 'cloud-ui-test-password-2026';
const accountContextHeader = (userId) => ({ 'x-pcw-account-context': userId });
const edgeCandidates = [
  process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
  process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
].filter(Boolean);
const edgePath = edgeCandidates.find(existsSync);
if (!edgePath) throw new Error('Microsoft Edge is required for this isolated browser verification.');

async function reserveLoopbackPort() {
  const listener = createTcpServer();
  await new Promise((resolve, reject) => {
    listener.once('error', reject);
    listener.listen(0, '127.0.0.1', resolve);
  });
  const address = listener.address();
  if (!address || typeof address === 'string') throw new Error('Could not allocate the isolated Edge debug port.');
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

async function apiRequest(route, { method = 'GET', cookie = '', context = '', body } = {}) {
  const response = await fetch(apiOrigin + route, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(cookie ? { cookie } : {}),
      ...(context ? accountContextHeader(context) : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(10_000),
  });
  return response;
}

async function readCloudSave(cookie, userId) {
  const response = await apiRequest('/api/cloud-save', { cookie, context: userId });
  if (!response.ok) throw new Error('Cloud save read failed: ' + response.status + ' ' + await response.text());
  const body = await response.json();
  const save = body.save;
  return {
    revision: save.revision,
    progress: save.payload_json ?? save.payloadJson,
  };
}

async function writeCloudSave(cookie, userId, progress, revision) {
  const response = await apiRequest('/api/cloud-save', {
    method: 'PUT', cookie, context: userId,
    body: { schemaVersion: 19, contentVersion: 'pc-world-content-v1', simulationVersion: 'pc-world-simulation-v1', revision, payload: progress },
  });
  if (!response.ok) throw new Error('Cloud save write failed: ' + response.status + ' ' + await response.text());
  return response.json();
}

async function registerTemporaryAccount() {
  const response = await apiRequest('/api/auth/register', {
    method: 'POST',
    body: { email: testEmail, password: testPassword, nickname: '云档验收' },
  });
  const result = await response.json().catch(() => ({}));
  if (response.status !== 201 || !result.user?.id) {
    throw new Error('Temporary browser account could not be created; expected development registration HTTP 201, received ' + response.status + ': ' + JSON.stringify(result));
  }
  const cookieHeaders = response.headers.getSetCookie?.() ?? [response.headers.get('set-cookie') ?? ''];
  const cookieMatch = cookieHeaders.join(';').match(/(?:^|;\s*)pcw_session=([^;]+)/);
  if (!cookieMatch) throw new Error('Account registration did not return a session cookie.');
  return { userId: result.user.id, cookie: 'pcw_session=' + cookieMatch[1] };
}

async function waitForDevTools(port, processHandle) {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    if (processHandle.exitCode !== null) throw new Error('Isolated Edge exited before its debug endpoint was ready.');
    try {
      const response = await fetch('http://127.0.0.1:' + port + '/json/version');
      if (response.ok) return;
    } catch { /* Edge may need a moment to bind to the reserved loopback port. */ }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('Isolated Edge debug endpoint did not become ready.');
}

async function waitFor(command, expression, predicate, label, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs;
  let value;
  while (Date.now() < deadline) {
    const evaluation = await command('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (evaluation.exceptionDetails) throw new Error(label + ': ' + evaluation.exceptionDetails.text);
    value = evaluation.result?.value;
    if (predicate(value)) return value;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(label + ' timed out; last state: ' + JSON.stringify(value));
}

function clickButtonExpression(text) {
  return `(() => { const button = [...document.querySelectorAll('button')].find((item) => item.textContent.includes(${JSON.stringify(text)})); if (!button) return false; button.click(); return true; })()`;
}

const tempRoot = path.resolve(os.tmpdir());
const userDataDirectory = await mkdtemp(path.join(tempRoot, 'pcworld-cloud-ui-'));
if (!userDataDirectory.startsWith(tempRoot + path.sep)) throw new Error('Refusing to use an Edge profile outside the system temp directory.');
const vite = await createServer({ server: { host: '127.0.0.1', port: 0, strictPort: true }, appType: 'mpa' });
let webOrigin = '';
let account;
let browserProcess;
let devtools;
let primaryError;
const cleanupErrors = [];
const checks = [];

try {
  await vite.listen();
  webOrigin = vite.resolvedUrls?.local?.[0] ?? '';
  if (!webOrigin) throw new Error('The isolated Vite server did not expose a local URL.');
  const health = await fetch(apiOrigin + '/api/health', { signal: AbortSignal.timeout(5_000) });
  if (!health.ok) throw new Error('API health check failed at ' + apiOrigin);
  const harness = await fetch(webOrigin + '/scripts/e2e-cloud-save-panel.html', { signal: AbortSignal.timeout(5_000) });
  if (!harness.ok) throw new Error('Vite did not serve the cloud panel harness at ' + webOrigin);
  account = await registerTemporaryAccount();

  const port = await reserveLoopbackPort();
  browserProcess = spawn(edgePath, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--disable-extensions', '--disable-background-mode',
    '--remote-debugging-port=' + port,
    '--user-data-dir=' + userDataDirectory,
    'about:blank',
  ], { windowsHide: true, stdio: 'ignore' });
  await waitForDevTools(port, browserProcess);
  const targetResponse = await fetch('http://127.0.0.1:' + port + '/json/list');
  const target = (await targetResponse.json()).find((item) => item.type === 'page' && item.webSocketDebuggerUrl);
  if (!target) throw new Error('Isolated Edge page target is unavailable.');
  devtools = connectDevTools(target.webSocketDebuggerUrl.replace('localhost', '127.0.0.1'));
  await devtools.ready;
  const command = devtools.command;
  await command('Runtime.enable');
  await command('Page.enable');
  await command('Network.enable');
  const cookieResult = await command('Network.setCookie', {
    name: 'pcw_session',
    value: account.cookie.slice('pcw_session='.length),
    url: webOrigin,
    path: '/',
    httpOnly: true,
    sameSite: 'Lax',
  });
  if (!cookieResult.success) throw new Error('Could not set the temporary account session in isolated Edge.');
  await command('Page.navigate', { url: webOrigin + '/scripts/e2e-cloud-save-panel.html' });

  await waitFor(command,
    "(() => ({ harness: document.querySelector('#cloud-panel-harness')?.dataset.status, account: document.querySelector('.account-profile-card')?.innerText, state: document.querySelector('.account-sync-state')?.textContent.trim() }))()",
    (value) => value?.harness === 'ready' && value?.state === '待选择',
    'account session and initial local/cloud choice');
  const emptyProgress = await waitFor(command, 'window.__pcwReadLocalProgress()', (value) => value?.schemaVersion === 19, 'initial local v19 profile');
  if (emptyProgress.completedWorldMissionIds.length !== 0) throw new Error('The isolated browser did not start with an empty local profile.');
  checks.push('temporary account opens the real cloud panel with an explicit first save choice');

  await command('Runtime.evaluate', { expression: "window.__pcwAddLocalWorld('cpu'); true", returnByValue: true });
  const migratedLocal = await waitFor(command,
    'window.__pcwReadLocalProgress()',
    (value) => value?.completedWorldMissionIds?.includes('cpu'),
    'anonymous local progress before account migration');
  if (migratedLocal.completedWorldMissionIds.length !== 1) throw new Error('Expected one anonymous mission before first cloud upload.');
  checks.push('anonymous local progress remains available until the player explicitly chooses its first cloud upload');

  if (!await (async () => (await command('Runtime.evaluate', { expression: clickButtonExpression('上传本机进度'), returnByValue: true })).result?.value)()) {
    throw new Error('Could not find the initial upload action.');
  }
  await waitFor(command, "document.querySelector('.account-sync-state')?.textContent.trim()", (value) => value === '已同步', 'initial upload UI completion');
  let cloud = await readCloudSave(account.cookie, account.userId);
  if (cloud.revision !== 1 || cloud.progress.schemaVersion !== 19 || !cloud.progress.completedWorldMissionIds.includes('cpu')) throw new Error('Initial UI upload did not migrate the anonymous profile to cloud revision 1.');
  checks.push('player choice migrates the anonymous local profile to cloud revision 1 without losing progress');

  const click = async (text) => {
    const findButton = `(() => { const button = [...document.querySelectorAll('button')].find((item) => item.textContent.includes(${JSON.stringify(text)})); return button ? { disabled: button.disabled } : null; })()`;
    await waitFor(command, findButton, (value) => value && !value.disabled, 'button becomes available: ' + text);
    const result = await command('Runtime.evaluate', { expression: clickButtonExpression(text), returnByValue: true });
    if (!result.result?.value) throw new Error('Could not find the button: ' + text);
  };

  await command('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0, connectionType: 'none' });
  const addLocalWorld = await command('Runtime.evaluate', { expression: "window.__pcwAddLocalWorld('gpu'); true", returnByValue: true });
  if (addLocalWorld.result?.value !== true) throw new Error('Could not trigger a local progress update while offline.');
  await waitFor(command,
    "(() => ({ state: document.querySelector('.account-sync-state')?.textContent.trim(), note: document.body.innerText.includes('联网后会自动重试云端同步') }))()",
    (value) => value?.state === '连接失败' && value.note,
    'offline state preserves local progress');
  const offlineProgress = await waitFor(command, 'window.__pcwReadLocalProgress()', (value) => value?.completedWorldMissionIds?.includes('gpu'), 'offline IndexedDB save');
  if (!offlineProgress.completedWorldMissionIds.includes('gpu')) throw new Error('The offline local progress was not persisted.');
  checks.push('offline progress is written to local IndexedDB and the panel explains automatic retry');

  await command('Network.setBlockedURLs', { urls: [new URL('/api/*', webOrigin).href] });
  await command('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1, connectionType: 'wifi' });
  await command('Page.reload', { ignoreCache: true });
  await waitFor(command,
    "(() => ({ harness: document.querySelector('#cloud-panel-harness')?.dataset.status, login: Boolean(document.querySelector('.account-login-layout')), offline: Boolean(document.querySelector('.account-login-error')) }))()",
    (value) => value?.harness === 'ready' && value.login && value.offline,
    'reopened game keeps local progress while offline');
  const afterOfflineReload = await waitFor(command,
    'window.__pcwReadLocalProgress()',
    (value) => value?.completedWorldMissionIds?.includes('gpu'),
    'offline progress after page reload');
  if (!afterOfflineReload.completedWorldMissionIds.includes('cpu') || !afterOfflineReload.completedWorldMissionIds.includes('gpu')) {
    throw new Error('Reloading offline did not preserve both the migrated profile and the new local progress.');
  }
  checks.push('reopening the game while the cloud API is unavailable preserves progress in IndexedDB');

  await command('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0, connectionType: 'none' });
  await command('Network.setBlockedURLs', { urls: [] });
  await command('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1, connectionType: 'wifi' });
  cloud = await waitFor(command,
    "document.querySelector('.account-sync-state')?.textContent.trim()",
    (value) => value === '已同步',
    'online event retries the pending local progress',
    20_000);
  cloud = await readCloudSave(account.cookie, account.userId);
  if (!cloud.progress.completedWorldMissionIds.includes('cpu') || !cloud.progress.completedWorldMissionIds.includes('gpu') || cloud.revision !== 2) throw new Error('Online retry did not upload the offline local progress as revision 2.');
  checks.push('reopening while offline and reconnecting automatically retries the saved change');

  const remoteConflict = { ...cloud.progress, completedWorldMissionIds: ['cpu', 'gpu', 'memory'] };
  const remoteWrite = await writeCloudSave(account.cookie, account.userId, remoteConflict, cloud.revision);
  await click('立即同步本机进度');
  const conflictSnapshot = await waitFor(command,
    "(() => ({ state: document.querySelector('.account-sync-state')?.textContent.trim(), cards: [...document.querySelectorAll('.account-conflict-card .account-save-summary')].map((card) => card.innerText) }))()",
    (value) => value?.state === '版本冲突' && value.cards?.length === 2,
    '409 conflict shows both save copies');
  if (!conflictSnapshot.cards.some((text) => text.includes('区域 2/13')) || !conflictSnapshot.cards.some((text) => text.includes('区域 3/13'))) {
    throw new Error('Conflict UI did not distinguish the local and remote copies: ' + JSON.stringify(conflictSnapshot.cards));
  }
  checks.push('a second-device update triggers CAS conflict and shows distinct local/cloud summaries');

  await click('采用本机副本');
  await waitFor(command, "document.querySelector('.account-sync-state')?.textContent.trim()", (value) => value === '已同步', 'player explicitly keeps the local copy');
  cloud = await readCloudSave(account.cookie, account.userId);
  if (cloud.revision !== remoteWrite.revision + 1 || cloud.progress.completedWorldMissionIds.length !== 2 || !cloud.progress.completedWorldMissionIds.includes('cpu') || !cloud.progress.completedWorldMissionIds.includes('gpu')) {
    throw new Error('Choosing the local copy did not write the selected profile at the latest revision.');
  }
  checks.push('choosing the local copy advances CAS from the latest server revision without merging');

  const newestRemote = { ...cloud.progress, completedWorldMissionIds: ['cpu', 'gpu', 'memory', 'storage'] };
  const newestRemoteWrite = await writeCloudSave(account.cookie, account.userId, newestRemote, cloud.revision);
  await click('立即同步本机进度');
  await waitFor(command, "document.querySelector('.account-sync-state')?.textContent.trim()", (value) => value === '版本冲突', 'a new remote update creates a second conflict');
  await click('采用云端副本');
  await waitFor(command, "document.querySelector('.account-sync-state')?.textContent.trim()", (value) => value === '已同步', 'player explicitly restores the latest cloud copy');
  const restored = await waitFor(command,
    'window.__pcwReadLocalProgress()',
    (value) => value?.completedWorldMissionIds?.length === 4 && value.completedWorldMissionIds.includes('storage'),
    'cloud selection persists into local IndexedDB');
  cloud = await readCloudSave(account.cookie, account.userId);
  if (cloud.revision !== newestRemoteWrite.revision || restored.completedWorldMissionIds.length !== 4) {
    throw new Error('Choosing the cloud copy must preserve the latest revision and restore all local progress.');
  }
  checks.push('choosing the cloud copy restores the latest remote revision into the browser without an extra write');
  console.log(JSON.stringify({ status: 'passed', checks }, null, 2));
} catch (error) {
  primaryError = error;
} finally {
  if (account) {
    if (!/^[0-9a-f-]{36}$/i.test(account.userId)) {
      cleanupErrors.push(new Error('Temporary account ID is invalid; refusing database cleanup.'));
    } else try {
      execFileSync('docker', [
        'compose', 'exec', '-T', 'db', 'psql', '-v', 'ON_ERROR_STOP=1', '-U', 'pcworld', '-d', 'pcworld',
        '-c', `DELETE FROM users WHERE id = '${account.userId}'`,
      ], { stdio: 'ignore' });
      console.log('Temporary cloud-save account deleted.');
    } catch (error) { cleanupErrors.push(error); }
  }
  if (devtools?.socket.readyState === WebSocket.OPEN) devtools.socket.close();
  if (browserProcess && browserProcess.exitCode === null) {
    browserProcess.kill();
    await Promise.race([
      new Promise((resolve) => browserProcess.once('close', resolve)),
      new Promise((resolve) => setTimeout(resolve, 3000)),
    ]);
  }
  await vite.close();
  await rm(userDataDirectory, { recursive: true, force: true });
}

if (primaryError) throw primaryError;
if (cleanupErrors.length) throw new AggregateError(cleanupErrors, 'Cloud-save browser verification ran, but test data cleanup failed.');
