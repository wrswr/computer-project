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
const browserCandidates = [process.env.PCWORLD_BROWSER_EXECUTABLE,
  process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Google', 'Chrome', 'Application', 'chrome.exe'),
  ...edgeCandidates].filter(Boolean);
const browserPath = browserCandidates.find(existsSync);
if (!browserPath) throw new Error('Google Chrome or Microsoft Edge is required for this isolated save recovery verification.');
const isEdge = /msedge\.exe$/i.test(browserPath);

async function reserveLoopbackPort() {
  const listener = createTcpServer();
  await new Promise((resolve, reject) => {
    listener.once('error', reject);
    listener.listen(0, '127.0.0.1', resolve);
  });
  const address = listener.address();
  if (!address || typeof address === 'string') throw new Error('Could not allocate the browser debug port.');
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
  socket.on('close', () => {
    for (const entry of pending.values()) entry.reject(new Error('DevTools connection closed.'));
    pending.clear();
  });
  function command(method, params = {}) {
    const id = ++nextId;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { pending.delete(id); reject(new Error(method + ' timed out')); }, 45_000);
      pending.set(id, {
        resolve: (value) => { clearTimeout(timer); resolve(value); },
        reject: (error) => { clearTimeout(timer); reject(error); },
      });
      socket.send(JSON.stringify({ id, method, params }));
    });
  }
  return { socket, ready, command };
}

async function waitFor(command, expression, predicate, label, timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs;
  let value;
  while (Date.now() < deadline) {
    let evaluation;
    try {
      evaluation = await command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    } catch (error) {
      // Reload can replace the execution context while a probe is in flight.
      if (!(error instanceof Error) || !/Inspected target navigated|Execution context was destroyed|Cannot find context/i.test(error.message)) throw error;
      await new Promise((resolve) => setTimeout(resolve, 100));
      continue;
    }
    if (evaluation.exceptionDetails) throw new Error(label + ': ' + evaluation.exceptionDetails.text);
    value = evaluation.result?.value;
    if (predicate(value)) return value;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  const diagnostic = await command('Runtime.evaluate', {
    expression: "(async () => ({ body: document.body?.innerText.slice(-1200), progress: await new Promise((resolve, reject) => { const request = indexedDB.open('pc-world'); request.onerror = () => reject(request.error); request.onsuccess = () => { const db = request.result; const tx = db.transaction(['player-progress', 'save-recovery'], 'readonly'); const read = tx.objectStore('player-progress').get('local-player'); const backups = tx.objectStore('save-recovery').getAll(); tx.oncomplete = () => { resolve({ profile: read.result, backups: backups.result }); db.close(); }; tx.onerror = () => reject(tx.error); }; }) }))()",
    returnByValue: true,
    awaitPromise: true,
  });
  throw new Error(label + ' timed out; last state: ' + JSON.stringify(value) + '; page: ' + JSON.stringify(diagnostic.result?.value));
}

const tempRoot = path.resolve(os.tmpdir());
const userDataDirectory = await mkdtemp(path.join(tempRoot, 'pcworld-save-recovery-'));
if (!userDataDirectory.startsWith(tempRoot + path.sep)) throw new Error('Refusing to use a browser profile outside the system temp directory.');
const vite = await createServer({ server: { host: '127.0.0.1', port: 0, strictPort: true }, appType: 'mpa' });
let browserProcess;
let devtools;
const checks = [];

try {
  await vite.listen();
  const origin = vite.resolvedUrls?.local?.[0];
  if (!origin) throw new Error('The isolated Vite server did not expose a local URL.');
  const port = await reserveLoopbackPort();
  browserProcess = spawn(browserPath, [
    '--headless=new', ...(isEdge ? ['--edge-skip-compat-layer-relaunch'] : []), '--disable-gpu', '--no-first-run', '--disable-extensions', '--disable-background-mode',
    '--remote-debugging-port=' + port,
    '--user-data-dir=' + userDataDirectory,
    'about:blank',
  ], { windowsHide: true, stdio: 'ignore' });
  let debugReady = false;
  for (let attempt = 0; attempt < 200; attempt += 1) {
    if (browserProcess.exitCode !== null) throw new Error('Isolated browser exited before its debug endpoint was ready.');
    try {
      const response = await fetch('http://127.0.0.1:' + port + '/json/version');
      if (response.ok) { debugReady = true; break; }
    } catch { /* Chromium may need a moment to bind to the reserved loopback port. */ }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  if (!debugReady) throw new Error('Isolated browser debug endpoint did not become ready.');
  const targets = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
  const page = targets.find((target) => target.type === 'page' && target.webSocketDebuggerUrl);
  if (!page) throw new Error('Isolated browser page target is unavailable.');
  devtools = connectDevTools(page.webSocketDebuggerUrl.replace('localhost', '127.0.0.1'));
  await devtools.ready;
  const command = devtools.command;
  async function seedSaveBeforeNextAppLoad(value) {
    const source = `(() => {
      const nativeOpen = indexedDB.open.bind(indexedDB);
      let seeded = false;
      indexedDB.open = function (name, version) {
        const request = nativeOpen(name, version);
        if (name === 'pc-world' && !seeded) {
          seeded = true;
          request.addEventListener('success', () => {
            const db = request.result;
            db.transaction('player-progress', 'readwrite').objectStore('player-progress').put(${JSON.stringify(value)}, 'local-player');
          }, { once: true });
        }
        return request;
      };
    })();`;
    await command('Page.addScriptToEvaluateOnNewDocument', { source });
    await command('Page.reload', { ignoreCache: true });
  }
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
  await waitFor(command, "Boolean(document.querySelector('nav.game-mode-nav button[aria-label=\"性能擂台\"]:not(:disabled)'))", Boolean, 'initial profile read completes before seeding the malformed record');

  await seedSaveBeforeNextAppLoad({
    schemaVersion: 24,
    lastCaseId: 'PC-015',
    completedCaseIds: ['PC-015', 17],
    bestScores: { 'PC-015': 91, damaged: 'not-a-score' },
    completionCounts: null,
    completedWorldMissionIds: ['cpu', 22],
  });
  checks.push('a malformed v24 save is seeded in an isolated browser profile');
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
    schemaVersion: 24,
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
  })`, (value) => value?.profile?.schemaVersion === 26 && value.profile.completedCaseIds?.includes('PC-015') && Boolean(value.profile.sharedComputer?.rulesVersion) && Boolean(value.profile.replayLibrary), 'recovered save, shared virtual computer, and replay library are committed after confirmation');
  if (persisted.profile.bestScores['PC-015'] !== 91 || persisted.profile.bestScores.damaged !== undefined) throw new Error('The recovery did not retain valid progress and discard the malformed score.');
  const backup = persisted.backups.find((item) => item.snapshot?.bestScores?.damaged === 'not-a-score');
  if (!backup || typeof backup.resolvedAt !== 'string') throw new Error('The original corrupt record was not retained as a resolved recovery backup: ' + JSON.stringify(persisted.backups));
  if (persisted.backups.filter((item) => item.snapshot?.bestScores?.damaged === 'not-a-score').length !== 1) throw new Error('Concurrent startup created duplicate recovery backups.');
  checks.push('the confirmed UI flow writes salvaged progress and retains the raw original in the recovery store');

  const damagedNestedProfile = { ...persisted.profile, freeLabCheckpoint: { stateFingerprint: 'damaged-nested-fixture' } };
  await seedSaveBeforeNextAppLoad(damagedNestedProfile);
  await waitFor(command, "document.querySelector('[role=alertdialog]')?.innerText",
    (value) => typeof value === 'string' && value.includes('自由实验断点无法验证'),
    'damaged nested checkpoint is explained in the recovery dialog', 20_000);
  const nestedExport = await exportOriginalSnapshot(damagedNestedProfile);
  if (!nestedExport.damagedSections.includes('自由实验断点')) throw new Error('Nested damage was omitted from the exported recovery metadata.');
  const nestedConfirmation = await command('Runtime.evaluate', {
    expression: "(() => { const button=document.querySelector('.save-recovery-continue'); if (!button || button.disabled) return false; button.click(); return true; })()",
    returnByValue: true,
  });
  if (!nestedConfirmation.result?.value) throw new Error('Nested recovery could not be confirmed.');
  await waitFor(command, "!document.querySelector('[role=alertdialog]')", Boolean, 'nested recovery confirmation');
  await waitFor(command, `(async () => {
    const db=await new Promise((resolve,reject)=>{const request=indexedDB.open('pc-world');request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});
    const result=await new Promise((resolve,reject)=>{const tx=db.transaction(['player-progress','save-recovery'],'readonly');
      const profile=tx.objectStore('player-progress').get('local-player'); const backups=tx.objectStore('save-recovery').getAll();
      tx.oncomplete=()=>resolve({profile:profile.result,backups:backups.result});tx.onerror=()=>reject(tx.error);});
    db.close();return result;
  })()`, (value) => value?.profile?.freeLabCheckpoint === null &&
    value.profile.bestScores?.['PC-015'] === 91 &&
    value.backups.some((item) => item.snapshot?.freeLabCheckpoint?.stateFingerprint === 'damaged-nested-fixture' && item.resolvedAt),
  'nested recovery preserves the raw backup and valid sibling progress');
  checks.push('a damaged nested checkpoint is explained, exported, and removed only after confirmation while valid progress survives');

  await seedSaveBeforeNextAppLoad('unreadable-profile');
  await waitFor(command, "Boolean(document.querySelector('.app-shell'))", Boolean, 'game shell reloads after the unreadable profile is seeded');
  await waitFor(command,
    "document.querySelector('[role=alertdialog]')?.innerText",
    (value) => typeof value === 'string' && value.includes('无法识别可安全恢复的进度'),
    'unrecoverable save offers a safe new-game choice', 20_000);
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
  })`, (value) => value?.profile?.schemaVersion === 26 && Array.isArray(value.profile.completedCaseIds) && Boolean(value.profile.sharedComputer?.rulesVersion) && Boolean(value.profile.replayLibrary), 'new clean profile, shared virtual computer, and replay library are committed');
  if (newGameState.profile.completedCaseIds.length || Object.keys(newGameState.profile.bestScores).length) throw new Error('Starting a new game unexpectedly retained corrupted progress.');
  const unrecoverableBackup = newGameState.backups.find((item) => item.snapshot === 'unreadable-profile');
  if (!unrecoverableBackup || typeof unrecoverableBackup.resolvedAt !== 'string') throw new Error('The unreadable original was not preserved after the explicit new-game choice.');
  checks.push('an unrecoverable profile stays untouched until explicit choice, then starts clean while retaining the raw backup');

  console.log(JSON.stringify({ status: 'passed', checks }, null, 2));
} finally {
  if (devtools?.socket.readyState === WebSocket.OPEN) {
    await Promise.race([
      devtools.command('Browser.close').catch(() => {}),
      new Promise((resolve) => setTimeout(resolve, 1500)),
    ]);
  }
  if (browserProcess && browserProcess.exitCode === null) {
    await Promise.race([
      new Promise((resolve) => browserProcess.once('close', resolve)),
      new Promise((resolve) => setTimeout(resolve, 5000)),
    ]);
  }
  if (browserProcess && browserProcess.exitCode === null) {
    if (process.platform === 'win32') {
      const taskkill = path.join(process.env.SystemRoot ?? process.env.WINDIR ?? 'C:\\Windows', 'System32', 'taskkill.exe');
      await new Promise((resolve) => {
        const killer = spawn(taskkill, ['/PID', String(browserProcess.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
        const timeout = setTimeout(resolve, 5000);
        killer.once('close', () => { clearTimeout(timeout); resolve(); });
        killer.once('error', () => { clearTimeout(timeout); resolve(); });
      });
    } else {
      browserProcess.kill();
      await Promise.race([
        new Promise((resolve) => browserProcess.once('close', resolve)),
        new Promise((resolve) => setTimeout(resolve, 3000)),
      ]);
    }
  }
  devtools?.socket.close();
  await vite.close();
  await rm(userDataDirectory, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 });
}
