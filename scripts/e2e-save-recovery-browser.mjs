import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer as createTcpServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';
import { createServer } from 'vite';

const edgeCandidates = [
  process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
  process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
].filter(Boolean);
const edgePath = edgeCandidates.find(existsSync);
if (!edgePath) throw new Error('Microsoft Edge is required for this isolated save recovery verification.');

async function reserveLoopbackPort() {
  const listener = createTcpServer();
  await new Promise((resolve, reject) => {
    listener.once('error', reject);
    listener.listen(0, '127.0.0.1', resolve);
  });
  const address = listener.address();
  if (!address || typeof address === 'string') throw new Error('Could not allocate the Edge debug port.');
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

async function waitFor(command, expression, predicate, label, timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs;
  let value;
  while (Date.now() < deadline) {
    const evaluation = await command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (evaluation.exceptionDetails) throw new Error(label + ': ' + evaluation.exceptionDetails.text);
    value = evaluation.result?.value;
    if (predicate(value)) return value;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(label + ' timed out; last state: ' + JSON.stringify(value));
}

const tempRoot = path.resolve(os.tmpdir());
const userDataDirectory = await mkdtemp(path.join(tempRoot, 'pcworld-save-recovery-'));
if (!userDataDirectory.startsWith(tempRoot + path.sep)) throw new Error('Refusing to use an Edge profile outside the system temp directory.');
const vite = await createServer({ server: { host: '127.0.0.1', port: 0, strictPort: true }, appType: 'mpa' });
let browserProcess;
let devtools;
const checks = [];

try {
  await vite.listen();
  const origin = vite.resolvedUrls?.local?.[0];
  if (!origin) throw new Error('The isolated Vite server did not expose a local URL.');
  const port = await reserveLoopbackPort();
  browserProcess = spawn(edgePath, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--disable-extensions', '--disable-background-mode',
    '--remote-debugging-port=' + port,
    '--user-data-dir=' + userDataDirectory,
    'about:blank',
  ], { windowsHide: true, stdio: 'ignore' });
  let debugReady = false;
  for (let attempt = 0; attempt < 200; attempt += 1) {
    if (browserProcess.exitCode !== null) throw new Error('Isolated Edge exited before its debug endpoint was ready.');
    try {
      const response = await fetch('http://127.0.0.1:' + port + '/json/version');
      if (response.ok) { debugReady = true; break; }
    } catch { /* Edge may need a moment to bind to the reserved loopback port. */ }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  if (!debugReady) throw new Error('Isolated Edge debug endpoint did not become ready.');
  const targets = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
  const page = targets.find((target) => target.type === 'page' && target.webSocketDebuggerUrl);
  if (!page) throw new Error('Isolated Edge page target is unavailable.');
  devtools = connectDevTools(page.webSocketDebuggerUrl.replace('localhost', '127.0.0.1'));
  await devtools.ready;
  const command = devtools.command;
  await command('Runtime.enable');
  await command('Page.enable');
  await command('Page.addScriptToEvaluateOnNewDocument', { source: `
    window.__pcwLastRecoveryDownload = null;
    Object.defineProperty(HTMLAnchorElement.prototype, 'click', {
      configurable: true,
      writable: true,
      value: function () { window.__pcwLastRecoveryDownload = { href: this.href, filename: this.download }; },
    });
  ` });
  await command('Page.navigate', { url: origin });
  await waitFor(command, "Boolean(document.querySelector('.app-shell'))", Boolean, 'game shell startup');

  const seed = await command('Runtime.evaluate', {
    expression: `new Promise((resolve, reject) => {
      const request = indexedDB.open('pc-world', 3);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const transaction = db.transaction('player-progress', 'readwrite');
        transaction.objectStore('player-progress').put({
          schemaVersion: 19,
          lastCaseId: 'PC-015',
          completedCaseIds: ['PC-015', 17],
          bestScores: { 'PC-015': 91, damaged: 'not-a-score' },
          completionCounts: null,
          completedWorldMissionIds: ['cpu', 22],
        }, 'local-player');
        transaction.oncomplete = () => { db.close(); resolve(true); };
        transaction.onerror = () => reject(transaction.error);
      };
    })`, returnByValue: true, awaitPromise: true,
  });
  if (seed.exceptionDetails || seed.result?.value !== true) throw new Error('Could not seed a malformed local profile in isolated Edge.');
  checks.push('a malformed v19 save is seeded in an isolated real Edge profile');

  await command('Page.reload', { ignoreCache: true });
  await waitFor(command,
    "document.querySelector('[role=alertdialog]')?.innerText",
    (value) => typeof value === 'string' && value.includes('发现需要修复的本机存档'),
    'save recovery dialog');
  const beforeConfirm = await waitFor(command, `new Promise((resolve, reject) => {
    const request = indexedDB.open('pc-world');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const transaction = db.transaction('player-progress', 'readonly');
      const read = transaction.objectStore('player-progress').get('local-player');
      read.onsuccess = () => resolve(read.result?.bestScores?.damaged);
      transaction.oncomplete = () => db.close();
    };
  })`, (value) => value === 'not-a-score', 'original save remains unchanged before player confirmation');
  if (beforeConfirm !== 'not-a-score') throw new Error('The malformed original changed before player confirmation.');
  checks.push('the original IndexedDB profile remains untouched while recovery awaits confirmation');

  async function exportOriginalSnapshot(expectedSnapshot) {
    const downloadButton = await command('Runtime.evaluate', {
      expression: `(() => {
        const button = [...document.querySelectorAll('.save-recovery-download')].find((item) => item.textContent.includes('下载原始存档副本'));
        if (!button) return false;
        window.__pcwLastRecoveryDownload = null;
        button.click();
        return true;
      })()`, returnByValue: true, userGesture: true,
    });
    if (downloadButton.result?.value !== true) throw new Error('The original-save download action was unavailable.');
    const exported = await waitFor(command, `(async () => {
      const download = window.__pcwLastRecoveryDownload;
      if (!download) return null;
      try { return { filename: download.filename, content: await (await fetch(download.href)).text() }; }
      catch { return null; }
    })()`, (value) => value?.filename?.startsWith('pc-world-save-recovery-') && typeof value.content === 'string', 'the game generated the original-save export');
    const parsed = JSON.parse(exported.content);
    if (JSON.stringify(parsed.originalSnapshot) !== JSON.stringify(expectedSnapshot)) throw new Error('The generated original-save copy does not match the quarantined record.');
    return parsed;
  }

  const continueBeforeExport = await command('Runtime.evaluate', {
    expression: "document.querySelector('.save-recovery-continue')?.disabled === true",
    returnByValue: true,
  });
  if (continueBeforeExport.result?.value !== true) throw new Error('Recovery continued before the original copy was downloaded.');
  const exportedMalformed = await exportOriginalSnapshot({
    schemaVersion: 19,
    lastCaseId: 'PC-015',
    completedCaseIds: ['PC-015', 17],
    bestScores: { 'PC-015': 91, damaged: 'not-a-score' },
    completionCounts: null,
    completedWorldMissionIds: ['cpu', 22],
  });
  if (exportedMalformed.format !== 'pc-world-save-recovery-v1') throw new Error('The original-save download is missing its recovery format marker.');

  const continueButton = await command('Runtime.evaluate', {
    expression: `(() => {
      const button = [...document.querySelectorAll('.save-recovery-continue')].find((item) => item.textContent.includes('保留原档并继续'));
      if (!button || button.disabled) return false;
      button.click();
      return true;
    })()`, returnByValue: true,
  });
  if (continueButton.result?.value !== true) throw new Error('The recovery confirmation button was unavailable.');
  await waitFor(command, "!document.querySelector('[role=alertdialog]')", Boolean, 'recovery confirmation completes');

  const persisted = await waitFor(command, `new Promise((resolve, reject) => {
    const request = indexedDB.open('pc-world');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const transaction = db.transaction(['player-progress', 'save-recovery'], 'readonly');
      const profileRequest = transaction.objectStore('player-progress').get('local-player');
      const backupRequest = transaction.objectStore('save-recovery').getAll();
      let profile;
      let backups;
      profileRequest.onsuccess = () => { profile = profileRequest.result; };
      backupRequest.onsuccess = () => { backups = backupRequest.result; };
      transaction.oncomplete = () => {
        db.close();
        resolve({ profile, backups });
      };
    };
  })`, (value) => value?.profile?.schemaVersion === 19 && value.profile.completedCaseIds?.includes('PC-015'), 'recovered save is committed after confirmation');
  if (persisted.profile.bestScores['PC-015'] !== 91 || persisted.profile.bestScores.damaged !== undefined) throw new Error('The recovery did not retain valid progress and discard the malformed score.');
  const backup = persisted.backups.find((item) => item.snapshot?.bestScores?.damaged === 'not-a-score');
  if (!backup || typeof backup.resolvedAt !== 'string') throw new Error('The original corrupt record was not retained as a resolved recovery backup: ' + JSON.stringify(persisted.backups));
  if (persisted.backups.filter((item) => item.snapshot?.bestScores?.damaged === 'not-a-score').length !== 1) throw new Error('Concurrent startup created duplicate recovery backups.');
  checks.push('the confirmed UI flow writes salvaged progress and retains the raw original in the recovery store');

  const seedUnrecoverable = await command('Runtime.evaluate', {
    expression: `new Promise((resolve, reject) => {
      const request = indexedDB.open('pc-world', 3);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const transaction = db.transaction('player-progress', 'readwrite');
        transaction.objectStore('player-progress').put('unreadable-profile', 'local-player');
        transaction.oncomplete = () => { db.close(); resolve(true); };
        transaction.onerror = () => reject(transaction.error);
      };
    })`, returnByValue: true, awaitPromise: true,
  });
  if (seedUnrecoverable.exceptionDetails || seedUnrecoverable.result?.value !== true) throw new Error('Could not seed an unrecoverable profile.');
  await command('Page.reload', { ignoreCache: true });
  await waitFor(command,
    "document.querySelector('[role=alertdialog]')?.innerText",
    (value) => typeof value === 'string' && value.includes('无法识别可安全恢复的进度'),
    'unrecoverable save offers a safe new-game choice');
  const unchangedUnrecoverable = await waitFor(command, `new Promise((resolve, reject) => {
    const request = indexedDB.open('pc-world');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const transaction = db.transaction('player-progress', 'readonly');
      const read = transaction.objectStore('player-progress').get('local-player');
      read.onsuccess = () => resolve(read.result);
      transaction.oncomplete = () => db.close();
    };
  })`, (value) => value === 'unreadable-profile', 'unreadable original remains unchanged before new-game confirmation');
  if (unchangedUnrecoverable !== 'unreadable-profile') throw new Error('The unreadable original changed before the player chose to start a new save.');
  await exportOriginalSnapshot('unreadable-profile');
  const newGameButton = await command('Runtime.evaluate', {
    expression: `(() => {
      const button = [...document.querySelectorAll('.save-recovery-continue')].find((item) => item.textContent.includes('保留原档并开始新档'));
      if (!button || button.disabled) return false;
      button.click();
      return true;
    })()`, returnByValue: true,
  });
  if (newGameButton.result?.value !== true) throw new Error('The safe new-game action was unavailable.');
  await waitFor(command, "!document.querySelector('[role=alertdialog]')", Boolean, 'safe new-game confirmation completes');
  const newGameState = await waitFor(command, `new Promise((resolve, reject) => {
    const request = indexedDB.open('pc-world');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const transaction = db.transaction(['player-progress', 'save-recovery'], 'readonly');
      const profileRequest = transaction.objectStore('player-progress').get('local-player');
      const backupRequest = transaction.objectStore('save-recovery').getAll();
      let profile;
      let backups;
      profileRequest.onsuccess = () => { profile = profileRequest.result; };
      backupRequest.onsuccess = () => { backups = backupRequest.result; };
      transaction.oncomplete = () => { db.close(); resolve({ profile, backups }); };
    };
  })`, (value) => value?.profile?.schemaVersion === 19 && Array.isArray(value.profile.completedCaseIds), 'new clean profile is committed');
  if (newGameState.profile.completedCaseIds.length || Object.keys(newGameState.profile.bestScores).length) throw new Error('Starting a new game unexpectedly retained corrupted progress.');
  const unrecoverableBackup = newGameState.backups.find((item) => item.snapshot === 'unreadable-profile');
  if (!unrecoverableBackup || typeof unrecoverableBackup.resolvedAt !== 'string') throw new Error('The unreadable original was not preserved after the explicit new-game choice.');
  checks.push('an unrecoverable profile stays untouched until explicit choice, then starts clean while retaining the raw backup');

  console.log(JSON.stringify({ status: 'passed', checks }, null, 2));
} finally {
  devtools?.socket.close();
  await vite.close();
  if (browserProcess && browserProcess.exitCode === null) {
    browserProcess.kill();
    await Promise.race([
      new Promise((resolve) => browserProcess.once('close', resolve)),
      new Promise((resolve) => setTimeout(resolve, 3000)),
    ]);
  }
  await rm(userDataDirectory, { recursive: true, force: true });
}
