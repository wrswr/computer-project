import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, readdir, rm, rmdir } from 'node:fs/promises';
import { createServer as createTcpServer } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { preview } from 'vite';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tempRoot = path.join(projectRoot, 'tmp');
const edgePath = [
  process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
  process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
].filter(Boolean).find(existsSync);
assert.ok(edgePath, 'Microsoft Edge is required for lazy clinic bundle verification.');

let tempRootExisted = existsSync(tempRoot);
let tempSession;
let scratchPath;
let previewServer;
let edge;
let edgeExit;
let browserCloseAcknowledged = false;
let browserDevtools;
let devtools;
let primaryError;
let phase = 'setup';
const requests = [];
const browserErrors = [];

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function reservePort() {
  const server = createTcpServer();
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string', 'Could not reserve Edge DevTools port.');
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  return address.port;
}

function connectDevTools(endpoint) {
  const socket = new WebSocket(endpoint.replace('localhost', '127.0.0.1'));
  let nextId = 0;
  const pending = new Map();
  const ready = new Promise((resolve, reject) => {
    socket.once('open', resolve);
    socket.once('error', reject);
  });
  socket.on('message', (raw) => {
    const message = JSON.parse(raw.toString());
    if (message.method === 'Network.requestWillBeSent') requests.push(message.params.request.url);
    if (message.method === 'Runtime.exceptionThrown') {
      browserErrors.push(message.params.exceptionDetails?.exception?.description ?? message.params.exceptionDetails?.text ?? 'uncaught exception');
    }
    if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
      const detail = message.params.args?.map((item) => item.value ?? item.description ?? '').join(' ');
      if (!/Failed to load resource: the server responded with a status of 404 \(Not Found\)/i.test(detail)) browserErrors.push(detail);
    }
    if (!pending.has(message.id)) return;
    const entry = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) entry.reject(new Error(message.error.message));
    else entry.resolve(message.result);
  });
  const command = (method, params = {}) => {
    const id = ++nextId;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });
  };
  return { socket, ready, command };
}

async function evaluate(expression) {
  const result = await devtools.command('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true,
    userGesture: true,
  });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
  return result.result?.value;
}

async function waitFor(expression, predicate, label, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  let value;
  while (Date.now() < deadline) {
    value = await evaluate(expression);
    if (predicate(value)) return value;
    await sleep(100);
  }
  const tail = await evaluate('document.body?.innerText.slice(-800) ?? ""').catch(() => '');
  const activeMode = await evaluate('[...document.querySelectorAll("nav.game-mode-nav button[aria-current=page]")].map((button) => button.textContent.trim())').catch(() => []);
  throw new Error(`${label} timed out; last state: ${JSON.stringify(value)}; activeMode=${JSON.stringify(activeMode)}; page=${JSON.stringify(tail)}; browserErrors=${JSON.stringify(browserErrors.slice(-8))}; phase=${phase}`);
}

async function click(selector) {
  const rect = await evaluate(`(() => {
    const button = document.querySelector(${JSON.stringify(selector)});
    if (!button || button.disabled) return null;
    button.scrollIntoView({ block: 'center', inline: 'nearest' });
    const box = button.getBoundingClientRect();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  })()`);
  assert.ok(rect, `button is unavailable: ${selector}`);
  await devtools.command('Input.dispatchMouseEvent', { type: 'mousePressed', x: rect.x, y: rect.y, button: 'left', clickCount: 1 });
  await devtools.command('Input.dispatchMouseEvent', { type: 'mouseReleased', x: rect.x, y: rect.y, button: 'left', clickCount: 1 });
}

async function clickText(selector, text) {
  const clicked = await evaluate(`(() => {
    const button = [...document.querySelectorAll(${JSON.stringify(selector)})].find((item) => !item.disabled && item.textContent.includes(${JSON.stringify(text)}));
    if (!button) return false;
    button.click();
    return true;
  })()`);
  assert.equal(clicked, true, `button containing ${text} is unavailable in ${selector}`);
}

function clinicChunkUrls() {
  return [...new Set(requests.filter((url) => /\/assets\/(?:cases|clinic-scenarios)-[^/]+\.js(?:\?|$)/.test(new URL(url).pathname)))];
}

function clinicCaseRecordUrls() {
  return [...new Set(requests.filter((url) => /(?:\/clinic-cases\/pc-\d{3}\.json|\/worlds\/pc-\d{3})$/i.test(new URL(url).pathname)))];
}

const onDemandGameChunkPrefixes = ['BuilderChallenge', 'PrecisionArena', 'TowerDefense', 'BootEscape', 'FreeLab', 'MultiplayerRoom'];
const auxiliaryChunkPrefixes = ['AccountPanel', 'NewPlayerGuide', 'ReplayLibraryPanel', 'LearningPath'];

function gameModeChunkUrl(prefix) {
  return requests.find((url) => new RegExp(`/assets/${prefix}-[^/]+\\.js$`).test(new URL(url).pathname));
}

function eagerlyLoadedGameModeChunks() {
  return onDemandGameChunkPrefixes.flatMap((prefix) => {
    const url = gameModeChunkUrl(prefix);
    return url ? [{ prefix, url }] : [];
  });
}

async function waitForGameModeChunk(prefix, label, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  let url;
  while (Date.now() < deadline) {
    url = gameModeChunkUrl(prefix);
    if (url) return url;
    await sleep(100);
  }
  throw new Error(`${label} did not request its dedicated game chunk; requested modules: ${JSON.stringify(requests.filter((item) => item.includes('/assets/')))}`);
}

try {
  phase = 'temporary-directory';
  await mkdir(tempRoot, { recursive: true });
  tempSession = await mkdtemp(path.join(tempRoot, 'first-load-clinic-'));
  assert.ok(path.resolve(tempSession).startsWith(path.resolve(tempRoot) + path.sep), 'Temporary Edge profile must stay inside E:\\computerstudy\\tmp.');
  scratchPath = path.join(tempSession, 'scratch');
  await mkdir(scratchPath, { recursive: true });

  phase = 'production-preview';
  previewServer = await preview({
    preview: { host: '127.0.0.1', port: 0, strictPort: false },
    logLevel: 'error',
  });
  const address = previewServer.httpServer.address();
  assert.ok(address && typeof address !== 'string', 'Production preview did not bind a local port.');
  const webOrigin = `http://127.0.0.1:${address.port}`;

  phase = 'edge-startup';
  const port = await reservePort();
  const profile = path.join(tempSession, 'edge-profile');
  edge = spawn(edgePath, [
    '--headless=new', '--no-first-run', '--disable-extensions', '--disable-background-mode',
    '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader',
    '--disable-breakpad', '--disable-crash-reporter', '--disable-features=Crashpad',
    '--remote-debugging-port=' + port,
    '--user-data-dir=' + profile,
    'about:blank',
  ], {
    windowsHide: true,
    stdio: 'ignore',
    env: { ...process.env, TEMP: scratchPath, TMP: scratchPath, TMPDIR: scratchPath },
  });
  edgeExit = new Promise((resolve) => edge.once('exit', resolve));
  let version;
  for (let attempt = 0; attempt < 300; attempt += 1) {
    if (edge.exitCode !== null) throw new Error(`Isolated Edge exited during startup (${edge.exitCode}).`);
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(1_000) });
      if (response.ok) {
        version = await response.json();
        break;
      }
    } catch { /* Edge is starting. */ }
    await sleep(60);
  }
  assert.ok(version?.webSocketDebuggerUrl, 'Edge DevTools endpoint did not become ready.');
  browserDevtools = connectDevTools(version.webSocketDebuggerUrl);
  await browserDevtools.ready;
  const target = (await fetch(`http://127.0.0.1:${port}/json/list`).then((response) => response.json()))
    .find((item) => item.type === 'page' && item.webSocketDebuggerUrl);
  assert.ok(target, 'Isolated Edge page target is unavailable.');
  devtools = connectDevTools(target.webSocketDebuggerUrl);
  await devtools.ready;
  await devtools.command('Runtime.enable');
  await devtools.command('Page.enable');
  await devtools.command('Network.enable');
  await devtools.command('Network.setCacheDisabled', { cacheDisabled: true });

  phase = 'fresh-adventure';
  await devtools.command('Page.navigate', { url: webOrigin + '/' });
  await waitFor(
    '({ adventure: Boolean(document.querySelector(".adventure-map-shell")), ready: document.querySelector("nav.game-mode-nav button[aria-label=\\"冒险世界\\"]")?.disabled === false })',
    (value) => value?.adventure && value.ready,
    'a clean profile opens the production adventure world',
    60_000,
  );
  await sleep(800);
  const beforeClinic = clinicChunkUrls();
  assert.deepEqual(beforeClinic, [], `The new-player adventure eagerly downloaded clinic bundles: ${JSON.stringify(beforeClinic)}`);
  const gameChunksBeforeEntry = eagerlyLoadedGameModeChunks();
  assert.deepEqual(gameChunksBeforeEntry, [], `The new-player adventure eagerly downloaded secondary game modes: ${JSON.stringify(gameChunksBeforeEntry)}`);
  const auxiliaryBeforeEntry = auxiliaryChunkPrefixes.filter((prefix) => gameModeChunkUrl(prefix));
  assert.deepEqual(auxiliaryBeforeEntry, [], 'fresh adventure must defer auxiliary panels');

  phase = 'auxiliary-panels';
  const auxiliaryLoaded = {};
  await click('.account-open-button');
  await waitFor('Boolean(document.querySelector(".account-dialog"))', Boolean, 'account panel opens');
  auxiliaryLoaded.AccountPanel = await waitForGameModeChunk('AccountPanel', 'account panel');
  await click('.account-close');
  await click('.guide-button');
  await waitFor('Boolean(document.querySelector(".guide-dialog"))', Boolean, 'new player guide opens');
  auxiliaryLoaded.NewPlayerGuide = await waitForGameModeChunk('NewPlayerGuide', 'new player guide');
  await evaluate(`(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      if (this.name === 'player-progress') {
        IDBObjectStore.prototype.put = put;
        throw new DOMException('Simulated storage write failure', 'QuotaExceededError');
      }
      return put.apply(this, args);
    };
    return true;
  })()`);
  await click('.guide-skip');
  await waitFor('Boolean(document.querySelector(".save-write-warning"))', Boolean, 'failed local write shows recovery actions');
  assert.equal(await evaluate('Boolean(document.querySelector(".save-write-warning button:nth-of-type(2)"))'), true, 'failed write offers a backup download');
  const downloadDir = path.join(tempSession, 'downloads');
  await mkdir(downloadDir);
  await browserDevtools.command('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloadDir });
  await click('.save-write-warning button:nth-of-type(2)');
  const backupPath = path.join(downloadDir, 'pc-world-progress-backup.json');
  for (let attempt = 0; attempt < 100 && !existsSync(backupPath); attempt += 1) await new Promise((resolve) => setTimeout(resolve, 100));
  assert.ok(existsSync(backupPath), 'the browser downloads the current progress backup');
  const backup = JSON.parse(await readFile(backupPath, 'utf8'));
  assert.equal(backup.tutorialCompleted, true, 'the backup contains the unsaved in-memory change');
  await click('.save-write-warning button');
  await waitFor('!document.querySelector(".save-write-warning")', Boolean, 'retry clears the write warning');
  const savedGuide = await waitFor(`(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('pc-world');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const result = await new Promise((resolve, reject) => {
      const request = db.transaction('player-progress', 'readonly').objectStore('player-progress').get('local-player');
      request.onsuccess = () => resolve(request.result?.tutorialCompleted);
      request.onerror = () => reject(request.error);
    });
    db.close();
    return result;
  })()`, (value) => value === true, 'retry commits the latest progress to IndexedDB');
  assert.equal(savedGuide, true, 'retry persists the latest in-memory progress');
  await click('.account-open-button');
  await waitFor('Boolean(document.querySelector(".account-backup-import input"))', Boolean, 'backup restore input opens');
  const { root } = await devtools.command('DOM.getDocument');
  const { nodeId } = await devtools.command('DOM.querySelector', { nodeId: root.nodeId, selector: '.account-backup-import input' });
  assert.ok(nodeId, 'backup restore input has a DOM node');
  await devtools.command('DOM.setFileInputFiles', { nodeId, files: [backupPath] });
  await waitFor('document.querySelector(".account-dialog")?.innerText.includes("本机存档已从备份恢复")', Boolean, 'downloaded backup restores through the account panel');
  await click('.account-close');
  await click('.game-mode-more-toggle');
  await clickText('#game-mode-overflow button', '回放档案库');
  await waitFor('Boolean(document.querySelector(".replay-library-dialog"))', Boolean, 'replay library opens');
  auxiliaryLoaded.ReplayLibraryPanel = await waitForGameModeChunk('ReplayLibraryPanel', 'replay library');
  await click('.replay-library-close');
  await click('.game-mode-more-toggle');
  await clickText('#game-mode-overflow button', '硬件图鉴');
  await waitFor('Boolean(document.querySelector(".lesson-atlas-launch"))', Boolean, 'learning path opens');
  await click('.lesson-atlas-launch');
  await waitFor('Boolean(document.querySelector(".hardware-atlas"))', Boolean, 'hardware atlas opens');
  auxiliaryLoaded.LearningPath = await waitForGameModeChunk('LearningPath', 'hardware atlas');
  await click('nav.game-mode-nav button[aria-label="冒险世界"]');
  await waitFor('Boolean(document.querySelector(".adventure-map-shell"))', Boolean, 'return to adventure');

  phase = 'open-clinic';
  await click('.game-mode-more-toggle');
  await waitFor('Boolean(document.querySelector("#game-mode-overflow"))', Boolean, 'the secondary mode menu opens');
  assert.deepEqual(clinicChunkUrls(), [], 'opening the mode menu must not fetch clinic bundles');
  assert.deepEqual(eagerlyLoadedGameModeChunks(), [], 'opening the mode menu must not fetch secondary game mode bundles');

  await clickText('#game-mode-overflow button', '电脑门诊');
  await waitFor(
    '({ workspace: Boolean(document.querySelector(".workspace")), cases: document.querySelector("#case-picker")?.options.length ?? 0 })',
    (value) => value?.workspace && value.cases >= 60,
    'clinic rules and the lightweight full case index become available',
    60_000,
  );
  await sleep(150);
  const loadedClinicChunks = clinicChunkUrls();
  const caseChunk = loadedClinicChunks.find((url) => /\/assets\/cases-[^/]+\.js/.test(new URL(url).pathname));
  const simulationChunk = loadedClinicChunks.find((url) => /\/assets\/clinic-scenarios-[^/]+\.js/.test(new URL(url).pathname));
  assert.equal(caseChunk, undefined, `Opening clinic must not download the monolithic cases bundle; got ${JSON.stringify(loadedClinicChunks)}`);
  assert.ok(simulationChunk, `Opening clinic must request the clinic simulation chunk; got ${JSON.stringify(loadedClinicChunks)}`);
  const caseCount = await evaluate('document.querySelector("#case-picker")?.options.length ?? 0');
  const sourceCatalog = JSON.parse(await readFile(path.join(projectRoot, 'src', 'content', 'cases-data.json'), 'utf8'));
  const expectedCaseIds = sourceCatalog.cases.map(({ id }) => id);
  assert.equal(caseCount, expectedCaseIds.length, 'the lightweight clinic index should contain every selectable source case.');
  const visibleCaseIds = await evaluate('Array.from(document.querySelector("#case-picker")?.options ?? [], (option) => option.value)');
  assert.equal(new Set(visibleCaseIds).size, expectedCaseIds.length, 'the production case index must not duplicate selectable cases.');
  assert.deepEqual([...visibleCaseIds].sort(), [...expectedCaseIds].sort(), 'the production case index must contain every source case while preserving its curated display order.');
  const clinicRecordUrls = clinicCaseRecordUrls();
  assert.ok(requests.some((url) => new URL(url).pathname.endsWith('/clinic-cases/index.json')), 'entering clinic must load its lightweight static index');
  assert.equal(clinicRecordUrls.length, 1, `opening one case must request only that case record; got ${JSON.stringify(clinicRecordUrls)}`);
  assert.match(new URL(clinicRecordUrls[0]).pathname, /(?:clinic-cases\/pc-014\.json|worlds\/pc-014)$/i, 'the initial detail request should be for the selected case');

  const loadedGameModeChunks = {};
  const enterMode = async ({ prefix, label, button, readyExpression, menu = false }) => {
    phase = `open-${prefix}`;
    if (menu) {
      await click('.game-mode-more-toggle');
      await waitFor('Boolean(document.querySelector("#game-mode-overflow"))', Boolean, `${label} menu opens`);
      await clickText('#game-mode-overflow button', label);
    } else {
      await click(button);
    }
    await waitFor(readyExpression, Boolean, `${label} becomes interactive`, 60_000);
    loadedGameModeChunks[prefix] = await waitForGameModeChunk(prefix, label);
  };

  await enterMode({ prefix: 'BuilderChallenge', label: '整机挑战', button: 'nav.game-mode-nav button[aria-label="整机挑战"]', readyExpression: 'Boolean(document.querySelector(".builder-layout"))' });
  await enterMode({ prefix: 'PrecisionArena', label: '性能擂台', button: 'nav.game-mode-nav button[aria-label="性能擂台"]', readyExpression: 'Boolean(document.querySelector(".arena-page"))' });
  await enterMode({ prefix: 'TowerDefense', label: '硬件防线', button: 'nav.game-mode-nav button[aria-label="硬件防线"]', readyExpression: 'Boolean(document.querySelector("#tower-title"))' });
  await enterMode({ prefix: 'BootEscape', label: '启动密室', menu: true, readyExpression: 'Boolean(document.querySelector("#boot-title"))' });
  await enterMode({ prefix: 'FreeLab', label: '自由实验室', menu: true, readyExpression: 'Boolean(document.querySelector("#free-lab-title"))' });
  await enterMode({ prefix: 'MultiplayerRoom', label: '真人竞技', menu: true, readyExpression: 'Boolean(document.querySelector("#multiplayer-title"))' });

  assert.deepEqual(browserErrors, [], `Unexpected production browser errors: ${browserErrors.join(' | ')}`);

  phase = 'recover-failed-game-chunk';
  await devtools.command('Network.setCacheDisabled', { cacheDisabled: true });
  await devtools.command('Network.setBlockedURLs', { urls: ['*AdventureWorld-*.js*'] });
  await devtools.command('Page.navigate', { url: webOrigin + '/?load-recovery-check=1' });
  await waitFor('Boolean(document.querySelector(".game-load-recovery button"))', Boolean, 'failed game chunk shows recovery', 60_000);
  await devtools.command('Network.setBlockedURLs', { urls: [] });
  await click('.game-load-recovery button');
  await waitFor('Boolean(document.querySelector(".adventure-map-shell"))', Boolean, 'reload restores adventure after the chunk becomes available', 60_000);

  phase = 'recover-isolated-mode-chunk';
  const oldDocument = await evaluate('performance.timeOrigin');
  await devtools.command('Network.setBlockedURLs', { urls: ['*BuilderChallenge-*.js*'] });
  await devtools.command('Page.navigate', { url: webOrigin + '/?mode-recovery-check=1' });
  await waitFor('performance.timeOrigin', (value) => value !== oldDocument, 'a fresh document starts', 60_000);
  await waitFor('Boolean(document.querySelector(".adventure-map-shell"))', Boolean, 'adventure remains available before opening the blocked mode', 60_000);
  const modeDocument = await evaluate('performance.timeOrigin');
  await click('nav.game-mode-nav button[aria-label="整机挑战"]');
  await waitFor('Boolean(document.querySelector(".game-mode-recovery"))', Boolean, 'a failed builder chunk stays inside the game mode', 60_000);
  assert.equal(await evaluate('Boolean(document.querySelector("nav.game-mode-nav"))'), true, 'mode navigation remains available');
  await devtools.command('Network.setBlockedURLs', { urls: [] });
  await click('.game-mode-recovery button:nth-of-type(2)');
  await waitFor('Boolean(document.querySelector(".adventure-map-shell"))', Boolean, 'return to adventure without reloading the application', 60_000);
  assert.equal(await evaluate('performance.timeOrigin'), modeDocument, 'returning to another mode should retain the current document');
  assert.equal(await evaluate(`(async () => {
    const db = await new Promise((resolve, reject) => { const r = indexedDB.open('pc-world'); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
    const profile = await new Promise((resolve, reject) => { const r = db.transaction('player-progress', 'readonly').objectStore('player-progress').get('local-player'); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
    db.close();
    return profile?.tutorialCompleted;
  })()`), true, 'recovering a mode must preserve the saved player profile');

  phase = 'recover-local-save-read';
  const saveFailureProbe = await devtools.command('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
    const open = indexedDB.open.bind(indexedDB);
    indexedDB.open = (...args) => { indexedDB.open = open; throw new DOMException('Simulated storage read failure', 'SecurityError'); };
  })()` });
  await devtools.command('Page.navigate', { url: webOrigin + '/?save-recovery-check=1' });
  await waitFor('Boolean(document.querySelector(".save-load-recovery button"))', Boolean, 'failed local save read blocks gameplay', 60_000);
  assert.equal(await evaluate('document.querySelector(\'nav.game-mode-nav button[aria-label="冒险世界"]\')?.disabled'), true, 'game navigation stays disabled until save loading succeeds');
  await devtools.command('Page.removeScriptToEvaluateOnNewDocument', { identifier: saveFailureProbe.identifier });
  await click('.save-load-recovery button');
  await waitFor('Boolean(document.querySelector(".adventure-map-shell")) && !document.querySelector(".save-load-recovery")', Boolean, 'retry reads the local save and resumes gameplay', 60_000);

  console.log(JSON.stringify({
    status: 'passed',
    production: true,
    firstMode: 'adventure',
    clinicBundlesBeforeEntry: beforeClinic,
    gameModeChunksBeforeEntry: gameChunksBeforeEntry,
    auxiliaryChunksBeforeEntry: auxiliaryBeforeEntry,
    auxiliaryLoaded,
    failedChunkReloadRecovered: true,
    failedModeIsolatedAndNavigable: true,
    failedSaveReadRecovered: true,
    failedSaveWriteRecovered: true,
    downloadedBackupRestored: true,
    clinicBundlesAfterEntry: loadedClinicChunks,
    clinicCaseRecordUrls: clinicRecordUrls,
    loadedGameModeChunks,
    caseCount,
    browserErrors,
  }, null, 2));
} catch (error) {
  primaryError = error;
} finally {
  if (devtools?.socket.readyState === WebSocket.OPEN) devtools.socket.close();
  if (browserDevtools?.socket.readyState === WebSocket.OPEN) {
    try {
      browserCloseAcknowledged = await Promise.race([
        browserDevtools.command('Browser.close').then(() => true),
        sleep(1_500).then(() => false),
      ]);
    }
    catch { /* Edge may close the endpoint before acknowledging Browser.close. */ }
    browserDevtools.socket.close();
  }
  if (edge && edge.exitCode === null && edge.signalCode === null) {
    await Promise.race([edgeExit, sleep(3_000)]);
    if (edge.exitCode === null && edge.signalCode === null) {
      await new Promise((resolve) => {
        const killer = spawn('taskkill.exe', ['/PID', String(edge.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
        const timeout = setTimeout(resolve, 3_000);
        killer.once('close', () => { clearTimeout(timeout); resolve(); });
        killer.once('error', () => { clearTimeout(timeout); resolve(); });
      });
      await Promise.race([edgeExit, sleep(1_500)]);
    }
  }
  await previewServer?.close();
  if (tempSession) {
    if (!path.resolve(tempSession).startsWith(path.resolve(tempRoot) + path.sep)) {
      primaryError ??= new Error('Refusing to remove a profile outside the dedicated temp directory.');
    } else {
      try { await rm(tempSession, { recursive: true, force: true, maxRetries: 6, retryDelay: 250 }); }
      catch (error) { primaryError ??= error; }
    }
  }
  if (!tempRootExisted) {
    try {
      if ((await readdir(tempRoot)).length === 0) await rmdir(tempRoot);
    } catch { /* Keep a temp root another process created or populated. */ }
  }
  const profileRemoved = tempSession ? !existsSync(tempSession) : true;
  if (!profileRemoved) primaryError ??= new Error('The isolated Edge profile was not removed.');
  if (edge && edge.exitCode !== 0 && !browserCloseAcknowledged) primaryError ??= new Error(`The isolated Edge did not exit cleanly (code=${edge.exitCode}, signal=${edge.signalCode}) and Browser.close was not acknowledged.`);
  console.log(JSON.stringify({ cleanup: { phase, edgeExitCode: edge?.exitCode ?? null, browserCloseAcknowledged, profileRemoved } }));
}

if (primaryError) throw primaryError;
