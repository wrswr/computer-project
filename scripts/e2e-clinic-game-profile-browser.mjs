import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer as createTcpServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';

let webOrigin = process.env.PCWORLD_BROWSER_TEST_WEB;
const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const viteCli = path.join(projectRoot, 'node_modules', 'vite', 'bin', 'vite.js');
const edgePath = [
  process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
  process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
].filter(Boolean).find(existsSync);
assert.ok(edgePath, 'Microsoft Edge is required for the isolated PC-160 walkthrough.');

let edge;
let devtools;
let browserDevtools;
let webProcess;
let profile;
let edgeClose;
let webClose;
let cleanupError;
const checks = [];
const browserErrors = [];
const expectedNetworkFailures = [];
const processStillRunning = (child) => child && child.exitCode === null && child.signalCode === null;

async function reserveLoopbackPort() {
  const server = createTcpServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not allocate an Edge debugging port.');
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  return address.port;
}

function connectDevTools(endpoint, collectErrors = false) {
  const socket = new WebSocket(endpoint);
  let nextId = 0;
  const pending = new Map();
  const pendingRequests = new Map();
  const ready = new Promise((resolve, reject) => {
    socket.once('open', resolve);
    socket.once('error', reject);
  });
  socket.on('message', (raw) => {
    const message = JSON.parse(raw.toString());
    if (collectErrors && message.method === 'Network.requestWillBeSent') {
      pendingRequests.set(message.params.requestId, message.params.request.url);
    }
    if (collectErrors && message.method === 'Network.responseReceived' && message.params.response.status >= 400) {
      const url = message.params.response.url;
      const pathName = new URL(url).pathname;
      const status = message.params.response.status;
      if ((pathName === '/favicon.ico' && status === 404) || (pathName.startsWith('/api/') && [404, 502, 503].includes(status))) {
        expectedNetworkFailures.push({ status, path: pathName });
      } else {
        browserErrors.push(`HTTP ${status} ${pathName}`);
      }
    }
    if (collectErrors && message.method === 'Network.loadingFailed') {
      const url = pendingRequests.get(message.params.requestId);
      pendingRequests.delete(message.params.requestId);
      const pathName = url ? new URL(url).pathname : '';
      if (message.params.errorText !== 'net::ERR_ABORTED' && !pathName.startsWith('/api/') && pathName !== '/favicon.ico') {
        browserErrors.push(`${message.params.errorText} ${url ?? ''}`);
      }
    }
    if (collectErrors && message.method === 'Runtime.exceptionThrown') {
      browserErrors.push(message.params.exceptionDetails?.exception?.description ?? message.params.exceptionDetails?.text ?? 'uncaught browser exception');
    }
    if (collectErrors && message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
      const text = message.params.args?.map((argument) => argument.value ?? argument.description ?? '').join(' ') ?? '';
      const expectedResource404 = /^Failed to load resource: the server responded with a status of 404 \(Not Found\)$/.test(text) &&
        expectedNetworkFailures.some(({ path: pathName }) => pathName === '/favicon.ico' || pathName.startsWith('/api/'));
      if (expectedResource404) expectedNetworkFailures.push({ status: 404, path: 'browser resource log (matched API/favicon response)' });
      else browserErrors.push(text);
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
  if (response.exceptionDetails) throw new Error(response.exceptionDetails.exception?.description ?? response.exceptionDetails.text);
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
  throw new Error(`${label} timed out; last state: ${JSON.stringify(value)}; page tail: ${JSON.stringify(tail)}; browser errors: ${JSON.stringify(browserErrors.slice(-8))}`);
}

async function startVitePreview() {
  assert.ok(existsSync(viteCli), 'Vite CLI is required to serve the built UI locally.');
  const port = await reserveLoopbackPort();
  webProcess = spawn(process.execPath, [viteCli, 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
    cwd: projectRoot, windowsHide: true, stdio: 'ignore',
  });
  webClose = new Promise((resolve) => webProcess.once('exit', resolve));
  webOrigin = `http://127.0.0.1:${port}`;
  for (let attempt = 0; attempt < 300; attempt += 1) {
    if (!processStillRunning(webProcess)) throw new Error('The isolated Vite preview exited before becoming ready.');
    try {
      const response = await fetch(webOrigin, { signal: AbortSignal.timeout(1000) });
      if (response.ok) return;
    } catch { /* Vite preview is still starting. */ }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('The isolated Vite preview did not become ready within 30 seconds.');
}

async function click(selector, label, text) {
  const clicked = await evaluate(`(() => {
    const button = [...document.querySelectorAll(${JSON.stringify(selector)})]
      .find((item) => !item.disabled && item.textContent.includes(${JSON.stringify(text)}));
    if (!button) return false;
    button.click();
    return true;
  })()`);
  assert.equal(clicked, true, `button unavailable: ${label}`);
}

async function seedPrecedingCases(caseIds) {
  return evaluate(`(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('pc-world');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const tx = db.transaction('player-progress', 'readwrite');
    const store = tx.objectStore('player-progress');
    const request = store.get('local-player');
    request.onsuccess = () => {
      const progress = request.result;
      if (!progress) throw new Error('The isolated lesson did not initialize local progress.');
      progress.completedCaseIds = [...new Set([...(progress.completedCaseIds ?? []), ...${JSON.stringify(caseIds)}])];
      progress.lastCaseId = 'PC-159';
      progress.clinicCheckpoint = null;
      store.put(progress, 'local-player');
    };
    await new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
    db.close();
    return true;
  })()`);
}

async function readReport(caseId) {
  return evaluate(`(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('pc-world');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const progress = await new Promise((resolve, reject) => {
      const request = db.transaction('player-progress', 'readonly').objectStore('player-progress').get('local-player');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    db.close();
    return progress?.clinicCaseRecords?.find((record) => record.caseId === ${JSON.stringify(caseId)}) ?? null;
  })()`);
}

async function enterClinic() {
  if (await evaluate('Boolean(document.querySelector(".workspace .case-id"))')) return;
  await click('nav.game-mode-nav button[aria-controls="game-mode-overflow"]', 'open the game mode menu', '更多');
  await click('#game-mode-overflow button', 'open the computer clinic', '电脑门诊');
  await waitFor('Boolean(document.querySelector(".workspace .case-id"))', Boolean, 'the clinic workspace loads');
}

async function selectCase(gameCase) {
  await click('.clinic-domain-filter', 'filter clinic cases to software repairs', '软件');
  const caseId = gameCase.id;
  const available = await waitFor(
    "[...document.querySelector('#case-picker')?.options ?? []].map((option) => option.value)",
    (ids) => ids.includes(caseId),
    'PC-160 appears in the built-in campaign catalog',
  );
  assert.ok(available.includes(caseId));
  const currentId = await evaluate("document.querySelector('.case-id')?.textContent ?? ''");
  if (!currentId.includes(caseId)) {
    await evaluate(`(() => { const picker = document.querySelector('#case-picker'); picker.value = ${JSON.stringify(caseId)}; picker.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  }
  await waitFor(
    "({ id: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim() })",
    (state) => state?.id?.includes(caseId) && state.phase?.includes('扫描设备'),
    'PC-160 opens at its evidence scan stage',
  );
}

async function initializeIsolatedProfile(caseIds) {
  await click('nav.game-mode-nav button[aria-controls="game-mode-overflow"]', 'open additional modes', '更多');
  await click('#game-mode-overflow button', 'open the hardware lesson to initialize a local profile', '硬件图鉴');
  await waitFor('document.querySelectorAll(".lesson-answer:not(:disabled)").length', (count) => count > 0, 'a lesson becomes interactive');
  const answerCount = await evaluate('document.querySelectorAll(".lesson-answer:not(:disabled)").length');
  let savedLesson = false;
  for (let index = 0; index < answerCount; index += 1) {
    await evaluate(`document.querySelectorAll('.lesson-answer:not(:disabled)')[${index}]?.click(); true`);
    savedLesson = await waitFor('Boolean(document.querySelector(".lesson-answer.answer-correct"))', Boolean, 'a correct answer initializes the profile', 2_000).catch(() => false);
    if (savedLesson) break;
  }
  assert.equal(savedLesson, true, 'the isolated player profile must be initialized through the lesson UI');
  await seedPrecedingCases(caseIds);
  await devtools.command('Page.reload', { ignoreCache: true });
  await waitFor('Boolean(document.querySelector("nav.game-mode-nav button[aria-controls=\\"game-mode-overflow\\"]:not(:disabled)"))', Boolean, 'the isolated profile reloads with PC-160 unlocked', 60_000);
}

async function closeBrowserAndProfile() {
  if (devtools?.socket.readyState === WebSocket.OPEN) devtools.socket.close();
  if (browserDevtools?.socket.readyState === WebSocket.OPEN) {
    try {
      await Promise.race([
        browserDevtools.command('Browser.close'),
        new Promise((resolve) => setTimeout(resolve, 1_500)),
      ]);
    }
    catch { /* Edge may close the browser connection before replying. */ }
    browserDevtools.socket.close();
  }
  if (processStillRunning(edge)) {
    await Promise.race([edgeClose, new Promise((resolve) => setTimeout(resolve, 6_000))]);
    if (processStillRunning(edge)) {
      edge.kill();
      await Promise.race([edgeClose, new Promise((resolve) => setTimeout(resolve, 3_000))]);
    }
    if (processStillRunning(edge)) cleanupError = new Error('The isolated Edge process did not close after Browser.close and the direct-process fallback.');
  }
  if (processStillRunning(webProcess)) {
    webProcess.kill();
    await Promise.race([webClose, new Promise((resolve) => setTimeout(resolve, 3_000))]);
    if (processStillRunning(webProcess)) cleanupError = new Error('The isolated Vite preview process did not close.');
  }
  if (profile) {
    const tempRoot = path.resolve(os.tmpdir());
    if (!profile.startsWith(tempRoot + path.sep)) cleanupError = new Error('Refusing to remove an Edge profile outside the temp directory.');
    else {
      try { await rm(profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }); }
      catch (error) { cleanupError = error; }
    }
  }
}

try {
  if (!webOrigin) await startVitePreview();
  const health = await fetch(webOrigin, { signal: AbortSignal.timeout(15_000) });
  assert.equal(health.ok, true, 'local game page is unavailable');
  const catalog = JSON.parse(await readFile(new URL('../src/content/cases-data.json', import.meta.url), 'utf8'));
  const gameCase = catalog.cases.find((candidate) => candidate.id === 'PC-160');
  assert.ok(gameCase, 'the checked-in clinic catalog must contain PC-160');
  const wrongDiagnosis = gameCase.choices.find((choice) => choice.id === 'gpu');
  const correctDiagnosis = gameCase.choices.find((choice) => choice.id === gameCase.rootCause);
  const wrongAction = gameCase.maintenanceConsole.actions.find((action) => action.id === 'write-global-240-cap');
  const correctAction = gameCase.maintenanceConsole.actions.find((action) => action.id === 'reset-game-fps-cap');
  assert.ok(wrongDiagnosis && correctDiagnosis && wrongAction && correctAction, 'PC-160 must supply its wrong/correct UI actions from the authoritative case data');
  const previousCaseIds = catalog.cases.filter((candidate) => candidate.id !== gameCase.id).map(({ id }) => id);

  const port = await reserveLoopbackPort();
  profile = await mkdtemp(path.join(path.resolve(os.tmpdir()), 'pcw-clinic-game-profile-'));
  edge = spawn(edgePath, [
    '--headless=new', '--no-first-run', '--disable-extensions', '--disable-background-mode',
    '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader',
    '--disable-breakpad', '--disable-crash-reporter', '--disable-features=Crashpad',
    `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, 'about:blank',
  ], { windowsHide: true, stdio: 'ignore' });
  edgeClose = new Promise((resolve) => edge.once('close', resolve));

  let target;
  for (let attempt = 0; attempt < 600; attempt += 1) {
    if (!processStillRunning(edge)) throw new Error('Isolated Edge exited before its debugging endpoint was ready.');
    try {
      const tabs = await fetch(`http://127.0.0.1:${port}/json/list`).then((response) => response.json());
      target = tabs.find((tab) => tab.type === 'page');
      if (target?.webSocketDebuggerUrl) break;
    } catch { /* Edge is still starting. */ }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert.ok(target?.webSocketDebuggerUrl, 'Isolated Edge debugging endpoint did not become ready.');
  devtools = connectDevTools(target.webSocketDebuggerUrl, true);
  await devtools.ready;
  await devtools.command('Runtime.enable');
  await devtools.command('Network.enable');
  await devtools.command('Page.enable');
  const version = await fetch(`http://127.0.0.1:${port}/json/version`).then((response) => response.json());
  browserDevtools = connectDevTools(version.webSocketDebuggerUrl);
  await browserDevtools.ready;
  await devtools.command('Page.navigate', { url: `${webOrigin}/` });
  await waitFor('Boolean(document.querySelector("nav.game-mode-nav button[aria-controls=\\"game-mode-overflow\\"]:not(:disabled)"))', Boolean, 'the game shell loads');
  await initializeIsolatedProfile(previousCaseIds);

  await enterClinic();
  await selectCase(gameCase);
  const initial = await evaluate(`({
    fps: document.querySelector('.metric-fps')?.innerText ?? '',
    dossier: document.querySelector('.part-dossier')?.innerText ?? '',
  })`);
  assert.match(initial.fps, /30\s*FPS/);
  assert.match(initial.dossier, /30 FPS[\s\S]*118\.2 FPS/);
  await click('.part-row', 'scan the display control evidence', '显示器');
  const displayEvidence = await waitFor("document.querySelector('.part-dossier')?.innerText ?? ''", (text) => text.includes('144 Hz'), 'the display control confirms 144 Hz');
  assert.match(displayEvidence, /GPU 渲染 118\.2 FPS/);
  await click('.part-row', 'scan the healthy GPU driver control', '驱动与平台软件');
  const driverEvidence = await waitFor("document.querySelector('.part-dossier')?.innerText ?? ''", (text) => text.includes('显卡驱动健康度 100%'), 'the driver control confirms healthy status');
  assert.match(driverEvidence, /84\.8%/);
  await click('.part-row', 'return to the single-game profile evidence', '操作系统');
  checks.push('scan reads the single-game 30 FPS cap against 118.2 FPS GPU rendering, a healthy driver, and a 144 Hz display control');

  await click('.action-card button.primary-button', 'finish the PC-160 evidence scan', '完成扫描');
  await click('.choice-block .choice-button', 'submit the tempting GPU diagnosis from the case data', wrongDiagnosis.label);
  const rejectedDiagnosis = await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), notice: document.querySelector('.notice-box')?.textContent.trim() })",
    (state) => state?.phase?.includes('定位病根') && state.notice?.includes(gameCase.wrongFeedback.gpu),
    'the wrong GPU diagnosis is rejected with causal feedback',
  );
  assert.ok(rejectedDiagnosis.notice.includes('118.2 FPS'));
  await click('.choice-block .choice-button', 'select the single-game profile diagnosis from the case data', correctDiagnosis.label);
  await waitFor("document.querySelector('.phase-tag')?.textContent.trim() ?? ''", (phase) => phase.includes('执行修复'), 'the correct diagnosis opens the maintenance console');

  await click('.maintenance-action', 'choose the incompatible/global 240 FPS option from the case data', wrongAction.label);
  await click('.repair-card button.primary-button', 'submit the rejected maintenance action', '执行所选处置并复测');
  const rejectedAction = await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), notice: document.querySelector('.notice-box')?.textContent.trim() })",
    (state) => state?.phase?.includes('执行修复') && state.notice?.includes(wrongAction.feedback),
    'the incompatible global change is intercepted before repair',
  );
  assert.ok(rejectedAction.notice.includes('拦截'));
  assert.ok(rejectedAction.notice.includes('144 Hz'));
  await click('.maintenance-action', 'select the scoped per-game repair from the case data', correctAction.label);
  await click('.repair-card button.primary-button', 'apply the scoped software repair', '执行所选处置并复测');
  await waitFor("document.querySelector('.phase-tag')?.textContent.trim() ?? ''", (phase) => phase.includes('运行复测'), 'the same-load retest stage opens');
  await click('.primary-button', 'run the same-load PC-160 retest', '开始复测');
  const completed = await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), report: document.querySelector('.clinic-case-record')?.innerText ?? '' })",
    (state) => state?.phase?.includes('诊断完成') && state.report.includes('PC-160'),
    'the same-load repair completes and renders its saved report',
  );
  assert.match(completed.report, /GPU 渲染 118\.2 FPS/);

  const reportBeforeRefresh = await readReport(gameCase.id);
  assert.ok(reportBeforeRefresh, 'PC-160 must persist a clinic report in isolated IndexedDB');
  assert.equal(reportBeforeRefresh.metrics.before.fps, 30);
  assert.equal(reportBeforeRefresh.metrics.after.fps, 118.2);
  assert.equal(reportBeforeRefresh.metrics.before.gpuRenderFps, 118.2);
  assert.equal(reportBeforeRefresh.metrics.after.gpuRenderFps, 118.2);
  assert.equal(reportBeforeRefresh.wrongGuesses, 2, 'the report must preserve both the wrong diagnosis and the intercepted action');
  assert.equal(reportBeforeRefresh.parts.find((part) => part.condition === 'root')?.id, gameCase.rootCause);
  const visibleNormalControls = gameCase.choices
    .filter(({ id }) => id !== gameCase.rootCause && gameCase.componentConditions[id] === 'normal')
    .map(({ id }) => id);
  assert.ok(visibleNormalControls.length > 0, 'PC-160 must expose healthy controls alongside the root cause');
  for (const controlId of visibleNormalControls) {
    assert.equal(reportBeforeRefresh.parts.find((part) => part.id === controlId)?.condition, 'normal', `${controlId} must remain a normal comparison control`);
  }
  checks.push('UI rejects a wrong GPU diagnosis and intercepts an incompatible/global change before accepting the scoped game-only repair');
  checks.push('same-load report persists before/after FPS, unchanged GPU rendering, normal controls, and both rejected attempts');

  await devtools.command('Page.reload', { ignoreCache: true });
  await waitFor('Boolean(document.querySelector("nav.game-mode-nav button[aria-controls=\\"game-mode-overflow\\"]:not(:disabled)"))', Boolean, 'the isolated browser reloads after case completion', 60_000);
  const reportAfterRefresh = await readReport(gameCase.id);
  assert.deepEqual(reportAfterRefresh, reportBeforeRefresh, 'PC-160 report must be byte-for-byte equivalent after page refresh');
  await enterClinic();
  await selectCase(gameCase);
  await waitFor('Boolean(document.querySelector(".clinic-record-history .clinic-case-record"))', Boolean, 'the saved PC-160 report returns to the UI history after refresh');
  await evaluate("document.querySelector('.clinic-record-history summary')?.click(); true");
  await waitFor('Boolean(document.querySelector(".clinic-record-history .clinic-record-replay summary"))', Boolean, 'the saved report exposes its teaching replay after refresh');
  await evaluate("document.querySelector('.clinic-record-history .clinic-record-replay summary')?.click(); true");
  const restoredReportText = await waitFor(
    "document.querySelector('.clinic-record-history')?.innerText ?? ''",
    (text) => text.includes('30 FPS') && text.includes('118.2 FPS') && text.includes('有效显示帧率'),
    'the refreshed UI displays the saved before/after report and causal replay',
  );
  assert.ok(restoredReportText.includes('正常对照'));
  assert.deepEqual(browserErrors, [], `browser must not emit runtime errors: ${browserErrors.join(' | ')}`);
  checks.push('refresh restores the saved report in both IndexedDB and the clinic history UI');
  console.log(JSON.stringify({ status: 'passed', caseId: gameCase.id, checks, browserErrors, expectedOfflineResponses: expectedNetworkFailures }, null, 2));
} finally {
  await closeBrowserAndProfile();
}

if (cleanupError) throw cleanupError;
console.log(JSON.stringify({ cleanup: {
  edgeClosed: !processStillRunning(edge),
  previewClosed: !processStillRunning(webProcess),
  profileRemoved: profile ? !existsSync(profile) : true,
  accountCreated: false,
} }));
