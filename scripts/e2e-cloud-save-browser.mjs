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
const hasCrossModeProgress = (progress) => progress?.completedCaseIds?.includes('PC-014')
  && progress.builderCompletedChallengeIds?.includes('BUILD-1080P-001')
  && progress.towerDefenseWins === 2
  && progress.bootEscapeCompletions === 1;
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
    body: { schemaVersion: 26, contentVersion: 'pc-world-content-v1', simulationVersion: 'pc-world-simulation-v2', revision, payload: progress },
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
  const emptyProgress = await waitFor(command, 'window.__pcwReadLocalProgress()', (value) => value?.schemaVersion === 26, 'initial local v26 profile');
  if (emptyProgress.completedWorldMissionIds.length !== 0) throw new Error('The isolated browser did not start with an empty local profile.');
  checks.push('temporary account opens the real cloud panel with an explicit first save choice');

  await command('Runtime.evaluate', { expression: "window.__pcwAddLocalWorld('cpu'); true", returnByValue: true });
  await command('Runtime.evaluate', { expression: "window.__pcwSetSharedWorkload('creator-4k'); true", returnByValue: true });
  await command('Runtime.evaluate', { expression: "window.__pcwSetModeProgress(); true", returnByValue: true });
  const migratedLocal = await waitFor(command,
    'window.__pcwReadLocalProgress()',
    (value) => value?.completedWorldMissionIds?.includes('cpu') && value.sharedComputer?.workloadId === 'creator-4k' && hasCrossModeProgress(value),
    'anonymous campaign and cross-mode progress before account migration');
  if (migratedLocal.completedWorldMissionIds.length !== 1) throw new Error('Expected one anonymous mission before first cloud upload.');
  const initialSharedComputer = migratedLocal.sharedComputer;
  checks.push('anonymous local progress remains available until the player explicitly chooses its first cloud upload');

  const failCheckpointWrite = `(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      if (this.name === 'cloud-sync-checkpoints') {
        IDBObjectStore.prototype.put = put;
        throw new DOMException('Simulated checkpoint write failure', 'QuotaExceededError');
      }
      return put.apply(this, args);
    };
    return true;
  })()`;
  await command('Runtime.evaluate', { expression: failCheckpointWrite, returnByValue: true });
  if (!await (async () => (await command('Runtime.evaluate', { expression: clickButtonExpression('上传本机进度'), returnByValue: true })).result?.value)()) {
    throw new Error('Could not find the initial upload action.');
  }
  await waitFor(command, "document.querySelector('.account-sync-state')?.textContent.trim()", (value) => value === '已同步', 'initial upload UI completion');
  await waitFor(command, "Boolean(document.querySelector('.account-error-box button')?.textContent.includes('重试保存检查点'))", Boolean, 'committed cloud save reports the local checkpoint failure');
  await command('Runtime.evaluate', { expression: clickButtonExpression('重试保存检查点'), returnByValue: true });
  await waitFor(command, "!document.querySelector('.account-error-box button')?.textContent.includes('重试保存检查点')", Boolean, 'checkpoint retry succeeds without another cloud upload');
  let cloud = await readCloudSave(account.cookie, account.userId);
  if (cloud.revision !== 1 || cloud.progress.schemaVersion !== 26 || cloud.progress.sharedComputer?.rulesVersion !== 'pc-world-sim-2' || cloud.progress.sharedComputer?.workloadId !== 'creator-4k' || !cloud.progress.completedWorldMissionIds.includes('cpu') || !hasCrossModeProgress(cloud.progress)) throw new Error('Initial UI upload did not preserve the anonymous campaign, cross-mode progress, and shared computer at cloud revision 1.');
  checks.push('player choice migrates campaign, clinic, builder, defense and boot-room progress with the current shared computer to cloud revision 1');
  checks.push('a failed local checkpoint after a successful cloud commit keeps the committed revision and can be retried without another upload');

  const click = async (text) => {
    const findButton = `(() => { const button = [...document.querySelectorAll('button')].find((item) => item.textContent.includes(${JSON.stringify(text)})); return button ? { disabled: button.disabled } : null; })()`;
    await waitFor(command, findButton, (value) => value && !value.disabled, 'button becomes available: ' + text);
    const result = await command('Runtime.evaluate', { expression: clickButtonExpression(text), returnByValue: true });
    if (!result.result?.value) throw new Error('Could not find the button: ' + text);
  };

  await command('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0, connectionType: 'none' });
  const addLocalWorld = await command('Runtime.evaluate', { expression: "window.__pcwAddLocalWorld('gpu'); window.__pcwSetSharedWorkload('network-lab'); true", returnByValue: true });
  if (addLocalWorld.result?.value !== true) throw new Error('Could not trigger a local progress update while offline.');
  await waitFor(command,
    "(() => ({ state: document.querySelector('.account-sync-state')?.textContent.trim(), note: document.body.innerText.includes('联网后会自动重试云端同步') }))()",
    (value) => value?.state === '连接失败' && value.note,
    'offline state preserves local progress');
  const offlineProgress = await waitFor(command, 'window.__pcwReadLocalProgress()', (value) => value?.completedWorldMissionIds?.includes('gpu') && value.sharedComputer?.workloadId === 'network-lab', 'offline IndexedDB save');
  if (!offlineProgress.completedWorldMissionIds.includes('gpu') || offlineProgress.sharedComputer.workloadId !== 'network-lab') throw new Error('The offline local progress or shared computer state was not persisted.');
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
  if (!afterOfflineReload.completedWorldMissionIds.includes('cpu') || !afterOfflineReload.completedWorldMissionIds.includes('gpu') || afterOfflineReload.sharedComputer?.workloadId !== 'network-lab') {
    throw new Error('Reloading offline did not preserve both the migrated profile and the current shared computer state.');
  }
  checks.push('reopening the game while the cloud API is unavailable preserves progress in IndexedDB');

  await command('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0, connectionType: 'none' });
  await command('Network.setBlockedURLs', { urls: [] });
  await command('Runtime.evaluate', { expression: failCheckpointWrite, returnByValue: true });
  await command('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1, connectionType: 'wifi' });
  cloud = await waitFor(command,
    "document.querySelector('.account-sync-state')?.textContent.trim()",
    (value) => value === '已同步',
    'online event retries the pending local progress',
    20_000);
  cloud = await readCloudSave(account.cookie, account.userId);
  if (!cloud.progress.completedWorldMissionIds.includes('cpu') || !cloud.progress.completedWorldMissionIds.includes('gpu') || cloud.progress.sharedComputer?.workloadId !== 'network-lab' || cloud.revision !== 2 || !hasCrossModeProgress(cloud.progress)) throw new Error('Online retry did not upload the offline campaign, cross-mode progress, and shared computer state as revision 2.');
  await waitFor(command, "Boolean(document.querySelector('.account-error-box button')?.textContent.includes('重试保存检查点'))", Boolean, 'automatic upload reports failed checkpoint');
  await command('Page.navigate', { url: webOrigin + '/scripts/e2e-cloud-save-panel.html?checkpoint-reload=1' });
  await waitFor(command,
    "({ loaded: document.querySelector('#cloud-panel-harness')?.dataset.status, state: document.querySelector('.account-sync-state')?.textContent.trim() })",
    (value) => value?.loaded === 'ready' && value.state === '已同步',
    'matching local and remote progress reconciles after reload with a stale checkpoint');
  const reconciledCloud = await readCloudSave(account.cookie, account.userId);
  if (reconciledCloud.revision !== 2) throw new Error('Reconciliation unexpectedly wrote another cloud revision.');
  checks.push('identical local and remote progress reconciles after reload despite a stale checkpoint, without a false conflict or extra upload');
  checks.push('reopening while offline and reconnecting automatically retries campaign, cross-mode progress, and shared computer state');

  const sameContentWrite = await writeCloudSave(account.cookie, account.userId, cloud.progress, cloud.revision);
  await click('立即同步本机进度');
  await waitFor(command, "document.body.innerText.includes('云端已保存相同进度，已恢复同步。')", Boolean,
    'a stale CAS with identical content reconciles without asking the player to choose');
  cloud = await readCloudSave(account.cookie, account.userId);
  if (cloud.revision !== sameContentWrite.revision) throw new Error('Identical-content reconciliation created an extra revision.');
  checks.push('a stale CAS with identical content reconciles without a false conflict or another write');

  const remoteConflict = { ...cloud.progress, sharedComputer: initialSharedComputer, completedWorldMissionIds: ['cpu', 'gpu', 'memory'] };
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
  if (cloud.revision !== remoteWrite.revision + 1 || cloud.progress.completedWorldMissionIds.length !== 2 || !cloud.progress.completedWorldMissionIds.includes('cpu') || !cloud.progress.completedWorldMissionIds.includes('gpu') || cloud.progress.sharedComputer?.workloadId !== 'network-lab' || !hasCrossModeProgress(cloud.progress)) {
    throw new Error('Choosing the local copy did not write the selected profile at the latest revision.');
  }
  checks.push('choosing the local copy advances CAS from the latest server revision without merging');

  const newestRemote = { ...cloud.progress, sharedComputer: initialSharedComputer, completedWorldMissionIds: ['cpu', 'gpu', 'memory', 'storage'] };
  const newestRemoteWrite = await writeCloudSave(account.cookie, account.userId, newestRemote, cloud.revision);
  await click('立即同步本机进度');
  await waitFor(command, "document.querySelector('.account-sync-state')?.textContent.trim()", (value) => value === '版本冲突', 'a new remote update creates a second conflict');
  await click('采用云端副本');
  await waitFor(command, "document.querySelector('.account-sync-state')?.textContent.trim()", (value) => value === '已同步', 'player explicitly restores the latest cloud copy');
  const restored = await waitFor(command,
    'window.__pcwReadLocalProgress()',
    (value) => value?.completedWorldMissionIds?.length === 4 && value.completedWorldMissionIds.includes('storage') && value.sharedComputer?.workloadId === 'creator-4k',
    'cloud selection persists into local IndexedDB');
  cloud = await readCloudSave(account.cookie, account.userId);
  if (cloud.revision !== newestRemoteWrite.revision || restored.completedWorldMissionIds.length !== 4 || restored.sharedComputer?.workloadId !== 'creator-4k' || !hasCrossModeProgress(cloud.progress) || !hasCrossModeProgress(restored)) {
    throw new Error('Choosing the cloud copy must preserve the latest revision and restore all local progress.');
  }
  checks.push('choosing the cloud copy restores the latest remote revision and cross-mode progress without an extra write');

  await command('Network.emulateNetworkConditions', { offline: false, latency: 1200, downloadThroughput: -1, uploadThroughput: -1, connectionType: 'wifi' });
  await command('Runtime.evaluate', { expression: "window.__pcwAddLocalWorld('network'); true", returnByValue: true });
  await waitFor(command, "document.querySelector('.account-sync-state')?.textContent.trim()", (value) => value === '同步中',
    'the first update is in flight on a slow connection');
  await command('Runtime.evaluate', { expression: "window.__pcwAddLocalWorld('display'); true", returnByValue: true });
  let concurrentCloud;
  for (let attempt = 0; attempt < 60; attempt += 1) {
    concurrentCloud = await readCloudSave(account.cookie, account.userId);
    if (concurrentCloud.progress.completedWorldMissionIds.includes('network') &&
        concurrentCloud.progress.completedWorldMissionIds.includes('display')) break;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  if (!concurrentCloud?.progress.completedWorldMissionIds.includes('network') ||
      !concurrentCloud.progress.completedWorldMissionIds.includes('display')) {
    throw new Error('A local update made during an in-flight upload was not eventually synchronized.');
  }
  await waitFor(command, "document.querySelector('.account-sync-state')?.textContent.trim()", (value) => value === '已同步',
    'the queued update finishes synchronizing');
  await command('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1, connectionType: 'wifi' });
  checks.push('local progress changed during an in-flight slow upload is subsequently synchronized without loss');

  for (const viewport of [{ width: 390, height: 844 }, { width: 320, height: 640 }]) {
    await command('Emulation.setDeviceMetricsOverride', {
      width: viewport.width, height: viewport.height, deviceScaleFactor: 1, mobile: true,
    });
    const layout = await waitFor(command,
      "(() => { const dialog = document.querySelector('.account-dialog'); if (!dialog) return null; const rect = dialog.getBoundingClientRect(); const controls = [...dialog.querySelectorAll('button,input,select,textarea,a')].filter((item) => item.getBoundingClientRect().width > 0); return { width: window.innerWidth, documentWidth: document.documentElement.scrollWidth, dialogLeft: rect.left, dialogRight: rect.right, dialogWidth: dialog.clientWidth, dialogScrollWidth: dialog.scrollWidth, controlLeft: Math.min(...controls.map((item) => item.getBoundingClientRect().left)), controlRight: Math.max(...controls.map((item) => item.getBoundingClientRect().right)) }; })()",
      (value) => value?.width === viewport.width,
      viewport.width + 'px cloud dialog layout',
    );
    if (layout.documentWidth > viewport.width + 1 || layout.dialogLeft < -1 || layout.dialogRight > viewport.width + 1 || layout.dialogScrollWidth > layout.dialogWidth + 1 || layout.controlLeft < layout.dialogLeft - 1 || layout.controlRight > layout.dialogRight + 1) {
      throw new Error('Cloud account panel overflows the ' + viewport.width + 'px viewport: ' + JSON.stringify(layout));
    }
    checks.push('signed-in cloud save controls fit the ' + viewport.width + 'px mobile viewport without horizontal overflow');
  }
  await click('退出');
  await waitFor(command, "Boolean(document.querySelector('.account-login-layout'))", Boolean, 'account logout returns to the credentials form');
  for (const viewport of [{ width: 390, height: 844 }, { width: 320, height: 640 }]) {
    await command('Emulation.setDeviceMetricsOverride', {
      width: viewport.width, height: viewport.height, deviceScaleFactor: 1, mobile: true,
    });
    const layout = await waitFor(command,
      "(() => { const dialog = document.querySelector('.account-dialog'); if (!dialog) return null; const rect = dialog.getBoundingClientRect(); const controls = [...dialog.querySelectorAll('button,input,select,textarea,a')].filter((item) => item.getBoundingClientRect().width > 0); return { width: window.innerWidth, documentWidth: document.documentElement.scrollWidth, dialogLeft: rect.left, dialogRight: rect.right, dialogWidth: dialog.clientWidth, dialogScrollWidth: dialog.scrollWidth, controlLeft: Math.min(...controls.map((item) => item.getBoundingClientRect().left)), controlRight: Math.max(...controls.map((item) => item.getBoundingClientRect().right)) }; })()",
      (value) => value?.width === viewport.width,
      viewport.width + 'px account credentials layout',
    );
    if (layout.documentWidth > viewport.width + 1 || layout.dialogLeft < -1 || layout.dialogRight > viewport.width + 1 || layout.dialogScrollWidth > layout.dialogWidth + 1 || layout.controlLeft < layout.dialogLeft - 1 || layout.controlRight > layout.dialogRight + 1) {
      throw new Error('Account credentials overflow the ' + viewport.width + 'px viewport: ' + JSON.stringify(layout));
    }
    checks.push('login and registration controls fit the ' + viewport.width + 'px mobile viewport without horizontal overflow');
  }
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
