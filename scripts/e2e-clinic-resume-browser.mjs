import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer as createTcpServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';

const webOrigin = process.env.PCWORLD_BROWSER_TEST_WEB ?? 'http://127.0.0.1:5174';
const allClinicCaseIds = JSON.parse(await readFile(new URL('../src/content/cases-data.json', import.meta.url), 'utf8')).cases.map(({ id }) => id);
const edgePath = [
  process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
  process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
].filter(Boolean).find(existsSync);
  if (!edgePath) throw new Error('Microsoft Edge is required for the isolated clinic resume check.');

let edge;
let devtools;
let profile;
let cleanupError;
const checks = [];
const browserErrors = [];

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
    if (message.method === 'Runtime.exceptionThrown') browserErrors.push(message.params.exceptionDetails?.exception?.description ?? message.params.exceptionDetails?.text ?? 'uncaught browser exception');
    if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') browserErrors.push(message.params.args?.map((argument) => argument.value ?? argument.description ?? '').join(' '));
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
  if (response.exceptionDetails) throw new Error(JSON.stringify({
    text: response.exceptionDetails.text,
    exception: response.exceptionDetails.exception?.description,
    source: response.exceptionDetails.url,
    line: response.exceptionDetails.lineNumber,
  }));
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
  const browserContext = await evaluate("({ href: location.href, readyState: document.readyState, title: document.title, body: Boolean(document.body) })").catch((error) => ({ evaluationError: error.message }));
  throw new Error(label + ' timed out; last state: ' + JSON.stringify(value) + '; page: ' + JSON.stringify(browserContext) + '; page tail: ' + JSON.stringify(tail) + '; browser errors: ' + JSON.stringify(browserErrors.slice(-8)));
}

async function click(selector, label, text = '') {
  const deadline = Date.now() + 5_000;
  let clicked = false;
  while (!clicked && Date.now() < deadline) {
    clicked = await evaluate(`(() => {
      const button = [...document.querySelectorAll(${JSON.stringify(selector)})]
        .find((item) => !item.disabled && (
          item.textContent.includes(${JSON.stringify(text)}) ||
          item.getAttribute('aria-label')?.includes(${JSON.stringify(text)})
        ));
      if (!button) return false;
      button.click();
      return true;
    })()`);
    if (!clicked) await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.equal(clicked, true, 'button unavailable: ' + label);
}

async function readClinicCheckpoint() {
  return evaluate(`(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('pc-world');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const checkpoint = await new Promise((resolve, reject) => {
      const tx = db.transaction('player-progress', 'readonly');
      const request = tx.objectStore('player-progress').get('local-player');
      request.onsuccess = () => {
        const checkpoint = request.result?.clinicCheckpoint;
        resolve(checkpoint ? {
          caseId: checkpoint.gameCase?.id,
          phase: checkpoint.phase,
          selected: checkpoint.selected,
          wrongGuesses: checkpoint.wrongGuesses,
          maintenanceActionId: checkpoint.maintenanceActionId,
          partRemoved: checkpoint.partRemoved,
          completedPreRepairCheckIds: checkpoint.completedPreRepairCheckIds ?? [],
          notice: checkpoint.notice,
        } : null);
      };
      request.onerror = () => reject(request.error);
    });
    db.close();
    return checkpoint;
  })()`);
}

async function seedClinicProgressThrough(caseIds, lastCaseId) {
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
      progress.completedCaseIds = [...new Set([...(progress.completedCaseIds ?? []), ...${JSON.stringify(caseIds)}])];
      progress.lastCaseId = ${JSON.stringify(lastCaseId)};
      progress.clinicCheckpoint = null;
      store.put(progress, 'local-player');
    };
    await new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
    const verify = db.transaction('player-progress', 'readonly').objectStore('player-progress').get('local-player');
    const saved = await new Promise((resolve, reject) => {
      verify.onsuccess = () => resolve(verify.result);
      verify.onerror = () => reject(verify.error);
    });
    db.close();
    return { lastCaseId: saved?.lastCaseId, completedCaseIds: saved?.completedCaseIds ?? [] };
  })()`);
}

async function waitForClinicCheckpoint(predicate, label) {
  const deadline = Date.now() + 20_000;
  let checkpoint;
  while (Date.now() < deadline) {
    checkpoint = await readClinicCheckpoint();
    if (predicate(checkpoint)) return checkpoint;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  const pageState = await evaluate("(async () => ({ case: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), save: document.querySelector('.progress-caption')?.innerText.trim(), hydrated: document.querySelector('.workspace')?.dataset.clinicProgressHydrated, checkpointInMemory: document.querySelector('.workspace')?.dataset.clinicCheckpointPresent, checkpointCandidate: document.querySelector('.workspace')?.dataset.clinicCheckpointCandidate, repair: document.querySelector('.repair-card')?.innerText.trim(), notice: document.querySelector('.notice-box')?.textContent.trim(), db: await (async () => { const db = await new Promise((resolve, reject) => { const request = indexedDB.open('pc-world'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); }); const result = await new Promise((resolve, reject) => { const request = db.transaction('player-progress', 'readonly').objectStore('player-progress').get('local-player'); request.onsuccess = () => resolve(request.result ? { schemaVersion: request.result.schemaVersion, lastCaseId: request.result.lastCaseId, clinicCheckpoint: request.result.clinicCheckpoint } : null); request.onerror = () => reject(request.error); }); db.close(); return result; })() }))()").catch((error) => ({ evaluationError: error.message }));
  throw new Error(label + ' timed out; last checkpoint: ' + JSON.stringify(checkpoint) + '; page: ' + JSON.stringify(pageState) + '; browser errors: ' + JSON.stringify(browserErrors.slice(-10)));
}

async function waitForClinicReport(caseId, label) {
  const deadline = Date.now() + 20_000;
  let report;
  while (Date.now() < deadline) {
    report = await evaluate(`(async () => {
      const db = await new Promise((resolve, reject) => { const request = indexedDB.open('pc-world'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
      const progress = await new Promise((resolve, reject) => { const request = db.transaction('player-progress', 'readonly').objectStore('player-progress').get('local-player'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
      db.close();
      const record = progress?.clinicCaseRecords?.find((item) => item.caseId === ${JSON.stringify(caseId)});
      return record ? { metrics: record.metrics, parts: record.parts, score: record.score, wrongGuesses: record.wrongGuesses } : null;
    })()`);
    if (report) return report;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(label + ' timed out while waiting for the IndexedDB report write; last value: ' + JSON.stringify(report));
}

async function startEdge() {
  const port = await reserveLoopbackPort();
  profile = await mkdtemp(path.join(path.resolve(os.tmpdir()), 'pcw-clinic-resume-'));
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
          return;
        }
      }
    } catch { /* Edge is still starting. */ }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('Isolated Edge debugging endpoint did not become ready.');
}

try {
  const health = await fetch(webOrigin, { signal: AbortSignal.timeout(15_000) });
  assert.equal(health.ok, true, 'local game page is unavailable');
  await startEdge();
  if (['PC-139', 'PC-140', 'PC-141', 'PC-142', 'PC-143', 'PC-161'].includes(process.env.PCWORLD_BROWSER_TEST_FOCUS)) {
    await devtools.command('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  }
  await devtools.command('Page.navigate', { url: webOrigin + '/' });
  await waitFor(
    "Boolean(document.querySelector('nav.game-mode-nav button[aria-label=\"硬件防线\"]:not(:disabled)'))",
    Boolean,
    'the game profile finishes loading',
  );
  await click('nav.game-mode-nav button[aria-controls="game-mode-overflow"]', 'open more game modes', '更多');
  await click('#game-mode-overflow button', 'initialize the isolated local profile through a real academy lesson', '硬件图鉴');
  await waitFor("document.querySelectorAll('.lesson-answer:not(:disabled)').length", (count) => count > 0, 'the first hardware lesson is ready in the isolated profile');
  const lessonAnswerCount = await evaluate("document.querySelectorAll('.lesson-answer:not(:disabled)').length");
  let lessonSaved = false;
  for (let index = 0; index < lessonAnswerCount; index += 1) {
    await evaluate(`document.querySelectorAll('.lesson-answer:not(:disabled)')[${index}]?.click(); true`);
    lessonSaved = await waitFor("Boolean(document.querySelector('.lesson-answer.answer-correct'))", Boolean, 'the first hardware lesson accepts a correct answer', 2_000).catch(() => false);
    if (lessonSaved) break;
  }
  assert.equal(lessonSaved, true, 'the isolated test profile must complete the first lesson before progress seeding');
  await waitFor(
    "(async () => { const db = await new Promise((resolve, reject) => { const request = indexedDB.open('pc-world'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); }); const saved = await new Promise((resolve, reject) => { const request = db.transaction('player-progress', 'readonly').objectStore('player-progress').get('local-player'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); }); db.close(); return saved?.schemaVersion >= 26 && saved.completedLessonIds?.length > 0; })()",
    Boolean,
    'the lesson creates a durable v25 profile before the test fixtures are seeded',
  );
  await click('nav.game-mode-nav button[aria-controls="game-mode-overflow"]', 'open more game modes after profile initialization', '更多');
  await click('#game-mode-overflow button', 'open the computer clinic', '电脑门诊');
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim() })",
    (value) => value?.caseId?.includes('PC-014') && value.phase?.includes('扫描设备'),
    'the computer clinic opens on its first available case',
  );
  await click('.clinic-domain-filter', 'filter the clinic to software repair cases', '软件');
  const softwareClinicFilter = await waitFor(
    "({ selected: document.querySelector('.clinic-domain-filter[aria-pressed=\"true\"]')?.textContent.trim(), cases: [...document.querySelector('#case-picker').options].map((option) => option.value) })",
    (value) => value?.selected?.startsWith('软件') && value.cases.includes('PC-032') && value.cases.includes('PC-014') && value.cases.includes('PC-109') && value.cases.includes('PC-110'),
    'the software filter lists software cases while preserving the active case',
  );
  assert.ok(softwareClinicFilter.cases.includes('PC-088'));
  const focusedCaseId = process.env.PCWORLD_BROWSER_TEST_FOCUS;
  const deferFirmwareFocus = focusedCaseId === 'PC-161';
  await click('.clinic-domain-filter', 'return the clinic case list to all hardware cases', '硬件');
  const hardwareBadge = await waitFor(
    "({ selected: document.querySelector('.clinic-domain-filter[aria-pressed=\"true\"]')?.textContent.trim(), badge: document.querySelector('.clinic-domain-badge')?.textContent.trim(), cases: [...document.querySelector('#case-picker').options].map((option) => option.value) })",
    (value) => value?.selected?.startsWith('硬件') && value.badge === '硬件维修' && value.cases.includes('PC-014'),
    'hardware cases expose the repair discipline in the clinic picker and active case',
  );
  assert.ok(hardwareBadge.cases.includes('PC-102'));
  checks.push('hardware, software, firmware, and configuration repair domains are explicit and the case picker filters by discipline');

  const clinicFixtureFrame = await devtools.command('Page.getFrameTree');
  await devtools.command('Page.setDocumentContent', {
    frameId: clinicFixtureFrame.frameTree.frame.id,
    html: '<!doctype html><html><body></body></html>',
  });
  // Let pending writes from the just-unmounted clinic settle before we seed the independent resume fixture.
  await new Promise((resolve) => setTimeout(resolve, 250));
  const seededClinicProgress = await seedClinicProgressThrough([
    'PC-014', 'PC-021', 'PC-032', 'PC-091', 'PC-044', 'PC-057', 'PC-088', 'PC-089', 'PC-078',
    'PC-066', 'PC-083', 'PC-101', 'PC-102', 'PC-103', 'PC-104', 'PC-105', 'PC-106', 'PC-107', 'PC-108',
    ...allClinicCaseIds,
    ...(focusedCaseId ? [focusedCaseId] : []),
  ], ['PC-129', 'PC-130', 'PC-131', 'PC-132', 'PC-133', 'PC-134', 'PC-135', 'PC-136', 'PC-137', 'PC-138', 'PC-139', 'PC-140', 'PC-141', 'PC-142', 'PC-143', 'PC-144', 'PC-145', 'PC-146'].includes(focusedCaseId) ? focusedCaseId : 'PC-109');
  if (focusedCaseId) {
    assert.ok(seededClinicProgress.completedCaseIds.includes(focusedCaseId), 'the focused clinic case must be unlocked in the resume fixture: ' + JSON.stringify({ focusedCaseId, lastCaseId: seededClinicProgress.lastCaseId, completedCount: seededClinicProgress.completedCaseIds.length, completedTail: seededClinicProgress.completedCaseIds.slice(-8) }));
  }
  await devtools.command('Page.reload', { ignoreCache: true });
  await waitFor(
    "Boolean(document.querySelector('nav.game-mode-nav button[aria-controls=\"game-mode-overflow\"]:not(:disabled)'))",
    Boolean,
    'the game shell reopens after seeding the clinic unlock fixture',
    60_000,
  );
  await click('nav.game-mode-nav button[aria-controls="game-mode-overflow"]', 'open more game modes after fixture reload', '更多');
  await click('#game-mode-overflow button', 'reopen the clinic after fixture reload', '电脑门诊');
  if (focusedCaseId && !deferFirmwareFocus) {
    await waitFor(
      "({ caseId: document.querySelector('.case-id')?.textContent.trim(), disabled: document.querySelector('#case-picker')?.disabled ?? true })",
      (value) => value?.caseId?.includes(focusedCaseId) && value.disabled === false,
      `${focusedCaseId} detail and picker are ready before the UI selection`,
    );
    await waitFor(
      "[...(document.querySelector('#case-picker')?.options ?? [])].map((option) => option.value)",
      (options) => options.includes(focusedCaseId),
      `${focusedCaseId} is available after the clinic picker hydrates`,
    );
    const selectedFocusedCase = await evaluate(`(() => { const picker = document.querySelector('#case-picker'); if (!picker || ![...picker.options].some((option) => option.value === ${JSON.stringify(focusedCaseId)})) return false; const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set; setter.call(picker, ${JSON.stringify(focusedCaseId)}); picker.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
    assert.equal(selectedFocusedCase, true, `${focusedCaseId} picker selection must dispatch through the clinic UI`);
  }
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim() })",
    (value) => value?.caseId?.includes(deferFirmwareFocus ? 'PC-109' : (focusedCaseId ?? 'PC-109')) && value.phase?.includes('扫描设备'),
    'the software filesystem case opens from its unlocked campaign checkpoint',
  );
  if (focusedCaseId && !deferFirmwareFocus) {
    const persistedFocusedCase = await waitFor(
      "(async () => { const db = await new Promise((resolve, reject) => { const request = indexedDB.open('pc-world'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); }); const saved = await new Promise((resolve, reject) => { const request = db.transaction('player-progress', 'readonly').objectStore('player-progress').get('local-player'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); }); db.close(); return saved?.lastCaseId; })()",
      (lastCaseId) => lastCaseId === focusedCaseId,
      `${focusedCaseId} selection persists through the game UI`,
    );
    assert.equal(persistedFocusedCase, focusedCaseId);
  }
  let filesystemReport;
  if (!['PC-129', 'PC-130', 'PC-131', 'PC-132', 'PC-133', 'PC-134', 'PC-135', 'PC-136', 'PC-137', 'PC-138', 'PC-139', 'PC-140', 'PC-141', 'PC-142', 'PC-143', 'PC-144', 'PC-145', 'PC-146'].includes(focusedCaseId)) {
  await click('.action-card button.primary-button', 'finish the filesystem evidence scan', '完成扫描');
  await click('.choice-block .choice-button', 'diagnose the read-only filesystem from its logs', '文件系统元数据异常');
  await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), maintenance: document.querySelector('.maintenance-action-list')?.innerText })",
    (value) => value?.phase?.includes('执行修复') && value.maintenance?.includes('备份后检查并修复文件系统元数据'),
    'the software diagnosis opens the virtual filesystem maintenance station',
  );
  await click('.maintenance-action', 'choose the tempting but incorrect drive replacement', '直接更换健康的 NVMe');
  await click('.repair-card button.primary-button', 'submit the incorrect drive replacement', '执行所选处置并复测');
  const softwareWrongAction = await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), notice: document.querySelector('.notice-box')?.textContent.trim() })",
    (value) => value?.phase?.includes('执行修复') && value.notice?.includes('换盘没有修复文件系统元数据'),
    'an unsupported physical repair receives software-specific evidence feedback',
  );
  assert.match(softwareWrongAction.notice, /文件系统元数据/);
  await waitForClinicCheckpoint(
    (checkpoint) => checkpoint?.caseId === 'PC-109' && checkpoint.wrongGuesses === 1,
    'the rejected software repair is saved as a mistake in the clinic checkpoint',
  );
  await click('.maintenance-action', 'choose the log-supported filesystem repair', '备份后检查并修复文件系统元数据');
  await click('.repair-card button.primary-button', 'apply the virtual filesystem repair', '执行所选处置并复测');
  await waitFor(
    "document.querySelector('.phase-tag')?.textContent.trim() ?? ''",
    (value) => value.includes('运行复测'),
    'the correct software maintenance action advances to the fixed retest',
  );
  await click('.primary-button', 'run the same filesystem and game workload again', '开始复测');
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), result: document.querySelector('.result-card')?.innerText ?? document.querySelector('.completion-card')?.innerText ?? document.body.innerText.slice(-1600) })",
    (value) => value?.caseId?.includes('PC-109') && value.phase?.includes('诊断完成') && /120\.3|120 FPS|写入成功/.test(value.result ?? ''),
    'the filesystem repair passes the fixed workload retest and closes a case report',
  );
  filesystemReport = await waitForClinicReport('PC-109', 'the filesystem repair report is saved');
  const filesystemMetrics = {
    beforeWriteFailure: filesystemReport.metrics.before.writeFailure,
    afterWriteFailure: filesystemReport.metrics.after.writeFailure,
    beforeStorageActivity: filesystemReport.metrics.before.storageActivity,
    afterStorageActivity: filesystemReport.metrics.after.storageActivity,
  };
  assert.deepEqual(filesystemMetrics, { beforeWriteFailure: true, afterWriteFailure: false, beforeStorageActivity: 100, afterStorageActivity: 34.6 }, 'the saved report must preserve before/after filesystem and storage evidence');
  checks.push('PC-109 software repair shows system logs, rejects a hardware swap with feedback, restores writes and persists fixed-workload before/after metrics');

  await click('.clinic-domain-filter', 'show the complete clinic list again for the background service case', '全部');
  await evaluate(`(() => { const picker = document.querySelector('#case-picker'); picker.value = 'PC-110'; picker.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim() })",
    (value) => value?.caseId?.includes('PC-110') && value.phase?.includes('扫描设备'),
    'the background service case unlocks after filesystem recovery',
  );
  await click('.action-card button.primary-button', 'scan background process and startup evidence', '完成扫描');
  await click('.choice-block .choice-button', 'diagnose the startup service using process and login evidence', '异常自启动后台服务');
  await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), maintenance: document.querySelector('.maintenance-action-list')?.innerText })",
    (value) => value?.phase?.includes('执行修复') && value.maintenance?.includes('检查服务来源后停止进程并停用其自启动'),
    'the service diagnosis opens the virtual process and startup maintenance station',
  );
  await click('.maintenance-action', 'choose the incorrect CPU replacement for a software load', '更换处理器');
  await click('.repair-card button.primary-button', 'submit the incorrect CPU replacement', '执行所选处置并复测');
  const serviceWrongAction = await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), notice: document.querySelector('.notice-box')?.textContent.trim() })",
    (value) => value?.phase?.includes('执行修复') && value.notice?.includes('更换 CPU 没有停止自动启动的服务'),
    'an unnecessary hardware replacement receives service-specific feedback',
  );
  assert.match(serviceWrongAction.notice, /后台|服务/);
  await waitForClinicCheckpoint(
    (checkpoint) => checkpoint?.caseId === 'PC-110' && checkpoint.wrongGuesses === 1,
    'the rejected hardware replacement is saved in the service case checkpoint',
  );
  await click('.maintenance-action', 'stop the service and disable its startup entry', '检查服务来源后停止进程并停用其自启动');
  await click('.repair-card button.primary-button', 'apply the log-supported software repair', '执行所选处置并复测');
  await waitFor(
    "document.querySelector('.phase-tag')?.textContent.trim() ?? ''",
    (value) => value.includes('运行复测'),
    'the software service repair advances to the fixed workload retest',
  );
  await click('.primary-button', 'run the same game workload after stopping the service', '开始复测');
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), result: document.querySelector('.result-card')?.innerText ?? document.querySelector('.completion-card')?.innerText ?? document.body.innerText.slice(-1600) })",
    (value) => value?.caseId?.includes('PC-110') && value.phase?.includes('诊断完成') && /118\.4|118 FPS|后台服务已停用/.test(value.result ?? ''),
    'the software service repair passes and closes a clinic report',
  );
  const serviceReport = await waitForClinicReport('PC-110', 'the background service repair report is saved');
  const serviceMetrics = {
    beforeCpu: serviceReport.metrics.before.cpuUtilization,
    afterCpu: serviceReport.metrics.after.cpuUtilization,
    beforeMemory: serviceReport.metrics.before.memoryUtilization,
    afterMemory: serviceReport.metrics.after.memoryUtilization,
    beforeStorage: serviceReport.metrics.before.storageActivity,
    afterStorage: serviceReport.metrics.after.storageActivity,
  };
  assert.deepEqual(serviceMetrics, { beforeCpu: 100, afterCpu: 76.9, beforeMemory: 100, afterMemory: 75, beforeStorage: 71.2, afterStorage: 34.6 }, 'the saved report must show CPU, memory, and paging changes after disabling the service');
  checks.push('PC-110 background service repair rejects a hardware swap, clears startup load and persists fixed-workload CPU/memory/paging metrics');

  await click('.clinic-domain-filter', 'show all clinic cases for thermal interface diagnosis', '全部');
  await evaluate(`(() => { const picker = document.querySelector('#case-picker'); picker.value = 'PC-111'; picker.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim() })",
    (value) => value?.caseId?.includes('PC-111') && value.phase?.includes('扫描设备'),
    'the thermal interface hardware case unlocks after the software service case',
  );
  await click('.action-card button.primary-button', 'scan thermal interface, temperature and fan readings', '完成扫描');
  await click('.choice-block .choice-button', 'identify the degraded thermal interface with a healthy fan', '导热膏干裂');
  await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), notice: document.querySelector('.notice-box')?.textContent.trim() })",
    (value) => value?.phase?.includes('执行修复') && value.notice?.includes('根因确认'),
    'the thermal interface diagnosis locks the cooling transfer cause',
  );
  await click('.repair-card button.primary-button', 'remove the cooler to service its thermal contact', '拆下并检查病因部件');
  await waitFor(
    "document.querySelector('.missing-part-notice')?.innerText ?? ''",
    (value) => value.includes('缺件占位'),
    'the cooler is removed and the missing-part placeholder appears',
  );
  await click('.repair-card button.primary-button', 'clean and reapply thermal compound', '完成维护并装回');
  await waitFor(
    "document.querySelector('.phase-tag')?.textContent.trim() ?? ''",
    (value) => value.includes('运行复测'),
    'the thermal interface service advances to the same-workload retest',
  );
  await click('.primary-button', 'retest the CPU thermal transfer under load', '开始复测');
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), result: document.querySelector('.result-card')?.innerText ?? document.querySelector('.completion-card')?.innerText ?? document.body.innerText.slice(-1600) })",
    (value) => value?.caseId?.includes('PC-111') && value.phase?.includes('诊断完成') && /121\.8|121 FPS/.test(value.result ?? ''),
    'the thermal interface repair clears throttling and completes the retest',
  );
  const thermalReport = await waitForClinicReport('PC-111', 'the thermal interface repair report is saved');
  assert.equal(thermalReport.metrics.before.fanRpm, 2000, 'the thermal case must preserve the normal fan speed as evidence');
  assert.equal(thermalReport.metrics.before.cpuThrottle, 80, 'the thermal interface case must record CPU throttling before repair');
  assert.equal(thermalReport.metrics.after.cpuThrottle, 0, 'reapplying thermal material must clear CPU throttling');
  checks.push('PC-111 thermal interface repair distinguishes healthy fan RPM from failed heat transfer and saves before/after temperature performance');

  await click('.clinic-domain-filter', 'show all clinic cases for motherboard VRM service', '全部');
  await evaluate(`(() => { const picker = document.querySelector('#case-picker'); picker.value = 'PC-112'; picker.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), reading: document.querySelector('.scene-focus-card')?.innerText })",
    (value) => value?.caseId?.includes('PC-112') && value.phase?.includes('扫描设备') && value.reading?.includes('VRM'),
    'the motherboard VRM case exposes its thermal and CPU power limit readings',
  );
  await click('.action-card button.primary-button', 'scan motherboard VRM temperature and power signals', '完成扫描');
  await click('.choice-block .choice-button', 'diagnose the motherboard VRM thermal protection', '主板 VRM 散热垫接触异常');
  await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), notice: document.querySelector('.notice-box')?.textContent.trim() })",
    (value) => value?.phase?.includes('执行修复') && value.notice?.includes('根因确认'),
    'the motherboard diagnosis identifies the VRM supply protection root cause',
  );
  await click('.repair-card button.primary-button', 'remove the motherboard for a VRM thermal-pad inspection', '拆下并检查病因部件');
  await waitFor(
    "document.querySelector('.missing-part-notice')?.innerText ?? ''",
    (value) => value.includes('缺件占位'),
    'the motherboard is removed and its bench placeholder is shown',
  );
  await click('.repair-card button.primary-button', 'replace the VRM thermal pad and reinstall the board', '完成维护并装回');
  await waitFor(
    "document.querySelector('.phase-tag')?.textContent.trim() ?? ''",
    (value) => value.includes('运行复测'),
    'the VRM thermal-pad repair advances to the same-workload retest',
  );
  await click('.primary-button', 'retest CPU power delivery under sustained game load', '开始复测');
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), result: document.querySelector('.result-card')?.innerText ?? document.querySelector('.completion-card')?.innerText ?? document.body.innerText.slice(-1600) })",
    (value) => value?.caseId?.includes('PC-112') && value.phase?.includes('诊断完成') && /118\.7|118 FPS/.test(value.result ?? ''),
    'the VRM service clears power limits and passes the workload retest',
  );
  const vrmReport = await waitForClinicReport('PC-112', 'the motherboard VRM report is saved');
  assert.ok(vrmReport.metrics.before.vrmTemperatureC >= 150 && vrmReport.metrics.before.vrmPowerLimitPercent >= 70, 'the report must preserve VRM over-temperature evidence');
  assert.ok(vrmReport.metrics.before.cpuTemperature < 90 && vrmReport.metrics.before.gpuPowerLimit === 0, 'the report must distinguish CPU temperature and PSU headroom from VRM failure');
  assert.equal(vrmReport.metrics.after.vrmPowerLimitPercent, 0, 'the report must show restored CPU power delivery after service');
  checks.push('PC-112 VRM repair separates motherboard power-stage heat from CPU cooling and PSU capacity, then persists same-workload recovery');

  await click('.clinic-domain-filter', 'show all clinic cases for CMOS backup-cell service', '全部');
  await evaluate(`(() => { const picker = document.querySelector('#case-picker'); picker.value = 'PC-113'; picker.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), reading: document.querySelector('.scene-focus-card')?.innerText })",
    (value) => value?.caseId?.includes('PC-113') && value.phase?.includes('扫描设备') && value.reading?.includes('1.26 V'),
    'the CMOS case exposes the weak coin-cell voltage and lost boot-order evidence',
  );
  await click('.action-card button.primary-button', 'scan RTC voltage, firmware history, and boot-device enumeration', '完成扫描');
  await click('.choice-block .choice-button', 'diagnose the motherboard RTC backup battery', 'RTC/CMOS 备用电池失效');
  await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), notice: document.querySelector('.notice-box')?.textContent.trim() })",
    (value) => value?.phase?.includes('执行修复') && value.notice?.includes('根因确认'),
    'the diagnosis distinguishes the weak RTC battery from firmware, system, and NVMe faults',
  );
  await click('.repair-card button.primary-button', 'remove the CMOS coin cell without removing the healthy motherboard', '拆下并检查病因部件');
  await waitFor(
    "document.querySelector('.missing-part-notice')?.innerText ?? ''",
    (value) => value.includes('缺件占位'),
    'the CMOS coin cell is removed and the motherboard remains installed',
  );
  await click('.repair-card button.primary-button', 'install the CMOS coin cell and restore UEFI date and boot order', '完成维护并装回');
  await waitFor(
    "document.querySelector('.phase-tag')?.textContent.trim() ?? ''",
    (value) => value.includes('运行复测'),
    'CMOS service advances to the full power-off boot-order retest',
  );
  await click('.primary-button', 'retest retained RTC settings and the original boot drive', '开始复测');
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), result: document.querySelector('.result-card')?.innerText ?? document.querySelector('.completion-card')?.innerText ?? document.body.innerText.slice(-1600) })",
    (value) => value?.caseId?.includes('PC-113') && value.phase?.includes('诊断完成'),
    'the CMOS repair retains the firmware setup and restores the boot workload',
  );
  const cmosReport = await waitForClinicReport('PC-113', 'the CMOS battery repair report is saved');
  assert.equal(cmosReport.parts.find((part) => part.condition === 'root')?.id, 'cmosBattery', 'the report must classify the separately repaired coin cell as the root part');
  assert.equal(cmosReport.parts.find((part) => part.id === 'motherboard')?.condition, 'normal', 'the report must preserve the healthy motherboard as a control');
  assert.equal(cmosReport.metrics.before.cmosBatteryVoltageV, 1.26, 'the report must retain the depleted coin-cell voltage');
  assert.equal(cmosReport.metrics.before.firmwareSettingsRetained, false, 'the report must retain failed settings after power-off');
  assert.equal(cmosReport.metrics.before.bootStatus, '启动顺序丢失', 'the report must preserve the original boot-order failure');
  assert.equal(cmosReport.metrics.after.cmosBatteryVoltageV, 3, 'the report must record the replacement coin-cell voltage');
  assert.equal(cmosReport.metrics.after.firmwareSettingsRetained, true, 'the report must show retained settings after repair');
  checks.push('PC-113 CMOS repair restores RTC and boot settings without attributing a false game-FPS uplift, then saves the power-cycle retest');

  await click('.clinic-domain-filter', 'show all clinic cases for Ethernet cable service', '全部');
  await evaluate(`(() => { const picker = document.querySelector('#case-picker'); picker.value = 'PC-114'; picker.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), reading: document.querySelector('.scene-focus-card')?.innerText })",
    (value) => value?.caseId?.includes('PC-114') && value.phase?.includes('扫描设备') && value.reading?.includes('100 Mbps'),
    'the Ethernet case exposes the cable-limited link while keeping the NIC healthy',
  );
  await click('.action-card button.primary-button', 'scan RJ45 link negotiation, packet loss, and physical error estimates', '完成扫描');
  await click('.choice-block .choice-button', 'diagnose the damaged Ethernet cable and RJ45 physical link', '网线线芯或 RJ45 接触异常');
  await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), notice: document.querySelector('.notice-box')?.textContent.trim() })",
    (value) => value?.phase?.includes('执行修复') && value.notice?.includes('根因确认'),
    'the diagnosis separates the cable from the healthy NIC, driver, and operating system',
  );
  await click('.repair-card button.primary-button', 'remove the damaged Ethernet cable for bench inspection', '拆下并检查病因部件');
  await waitFor(
    "document.querySelector('.missing-part-notice')?.innerText ?? ''",
    (value) => value.includes('RJ45 网线') && value.includes('缺件占位'),
    'the physical cable is removed and its connector slot shows a replacement placeholder',
  );
  await click('.repair-card button.primary-button', 'install a known-good Cat5e cable and seat both RJ45 connectors', '完成维护并装回');
  await waitFor(
    "document.querySelector('.phase-tag')?.textContent.trim() ?? ''",
    (value) => value.includes('运行复测'),
    'Ethernet cable replacement advances to same-load network retest',
  );
  await click('.primary-button', 'retest the original network server and traffic load', '开始复测');
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), result: document.querySelector('.result-card')?.innerText ?? document.querySelector('.completion-card')?.innerText ?? document.body.innerText.slice(-1600) })",
    (value) => value?.caseId?.includes('PC-114') && value.phase?.includes('诊断完成'),
    'the repaired gigabit cable passes the original network workload',
  );
  const cableReport = await waitForClinicReport('PC-114', 'the RJ45 cable repair report is saved');
  assert.equal(cableReport.parts.find((part) => part.condition === 'root')?.id, 'networkCable', 'the report must classify the cable as the physical root part');
  assert.equal(cableReport.parts.find((part) => part.id === 'network')?.condition, 'normal', 'the report must preserve the healthy NIC as a control');
  assert.equal(cableReport.metrics.before.networkLinkSpeedMbps, 100, 'the report must preserve the link speed before repair');
  assert.equal(cableReport.metrics.before.networkLinkErrorsPercent, 6.5, 'the report must preserve the estimated physical-link errors');
  assert.equal(cableReport.metrics.after.networkLinkSpeedMbps, 1000, 'the report must show gigabit negotiation after repair');
  assert.equal(cableReport.metrics.after.networkLinkErrorsPercent, 0, 'the report must show physical-link errors cleared after repair');
  assert.equal(cableReport.metrics.after.packetLossPercent, 0, 'the report must show the original workload no longer drops packets');
  checks.push('PC-114 RJ45 cable replacement preserves healthy NIC/driver controls and saves gigabit, error-rate, latency, and packet-loss retest metrics');

  await click('.clinic-domain-filter', 'show all clinic cases for video cable service', '全部');
  await evaluate(`(() => { const picker = document.querySelector('#case-picker'); picker.value = 'PC-115'; picker.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), reading: document.querySelector('.scene-focus-card')?.innerText })",
    (value) => value?.caseId?.includes('PC-115') && value.phase?.includes('扫描设备') && value.reading?.includes('60 Hz'),
    'the display case shows a 60 Hz cable limit beside the healthy high-refresh monitor',
  );
  await click('.action-card button.primary-button', 'scan GPU render FPS, system display mode, and monitor OSD readings', '完成扫描');
  await click('.choice-block .choice-button', 'diagnose the low-bandwidth display cable', '视频线带宽不足');
  await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), notice: document.querySelector('.notice-box')?.textContent.trim() })",
    (value) => value?.phase?.includes('执行修复') && value.notice?.includes('根因确认'),
    'the diagnosis separates cable bandwidth from a healthy monitor, GPU, and driver',
  );
  await click('.repair-card button.primary-button', 'remove the bandwidth-limited video cable', '拆下并检查病因部件');
  await waitFor(
    "document.querySelector('.missing-part-notice')?.innerText ?? ''",
    (value) => value.includes('DP/HDMI 视频线') && value.includes('缺件占位'),
    'the display cable is removed and the connection shows a replacement placeholder',
  );
  await click('.repair-card button.primary-button', 'install a video cable rated for the current resolution and 144 Hz mode', '完成维护并装回');
  await waitFor(
    "document.querySelector('.phase-tag')?.textContent.trim() ?? ''",
    (value) => value.includes('运行复测'),
    'the display-link repair advances to same-workload retesting',
  );
  await click('.primary-button', 'retest GPU rendering and display output refresh separately', '开始复测');
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim() })",
    (value) => value?.caseId?.includes('PC-115') && value.phase?.includes('诊断完成'),
    'the video-cable repair restores the screen output mode without changing rendered FPS',
  );
  const displayReport = await waitForClinicReport('PC-115', 'the display-link repair report is saved');
  assert.equal(displayReport.parts.find((part) => part.condition === 'root')?.id, 'displayCable', 'the report must identify the video cable as the root component');
  assert.equal(displayReport.parts.find((part) => part.id === 'display')?.condition, 'normal', 'the report must preserve the healthy monitor as a control');
  assert.equal(displayReport.metrics.before.displayRefreshHz, 60, 'the report must preserve the limited display refresh before repair');
  assert.equal(displayReport.metrics.after.displayRefreshHz, 144, 'the report must show restored 144 Hz output after repair');
  assert.equal(displayReport.metrics.before.fps, displayReport.metrics.after.fps, 'the report must keep rendered FPS unchanged after cable service');
  checks.push('PC-115 display cable service separates GPU-rendered FPS from screen output Hz and saves the same-load 60→144 Hz retest');

  await click('.clinic-domain-filter', 'show hardware cases for the wireless antenna repair', '硬件');
  await evaluate(`(() => { const picker = document.querySelector('#case-picker'); picker.value = 'PC-116'; picker.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), reading: document.querySelector('.scene-focus-card')?.innerText })",
    (value) => value?.caseId?.includes('PC-116') && value.phase?.includes('扫描设备') && value.reading?.includes('-83.7 dBm'),
    'the Wi-Fi case exposes weak signal strength alongside the connected but healthy adapter',
  );
  await click('.action-card button.primary-button', 'scan Wi-Fi signal, negotiated rate, driver log, and wired control', '完成扫描');
  await click('.choice-block .choice-button', 'diagnose the loose Wi-Fi antenna feed connection', '天线馈线或外置天线接头松脱');
  await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), notice: document.querySelector('.notice-box')?.textContent.trim() })",
    (value) => value?.phase?.includes('执行修复') && value.notice?.includes('根因确认'),
    'the diagnosis identifies the antenna instead of the healthy adapter, driver, or operating system',
  );
  await click('.repair-card button.primary-button', 'remove the detached Wi-Fi antenna assembly', '拆下并检查病因部件');
  await waitFor(
    "document.querySelector('.missing-part-notice')?.innerText ?? ''",
    (value) => value.includes('Wi-Fi 天线') && value.includes('缺件占位'),
    'the Wi-Fi antenna is removed and its two connectors show a replacement placeholder',
  );
  await click('.repair-card button.primary-button', 'reseat both antenna leads and reinstall the wireless antenna assembly', '完成维护并装回');
  await waitFor(
    "document.querySelector('.phase-tag')?.textContent.trim() ?? ''",
    (value) => value.includes('运行复测'),
    'the antenna service advances to the same access point and traffic retest',
  );
  await click('.primary-button', 'retest Wi-Fi signal and latency on the original 240 Mbps load', '开始复测');
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim() })",
    (value) => value?.caseId?.includes('PC-116') && value.phase?.includes('诊断完成'),
    'the Wi-Fi antenna service passes the fixed wireless workload retest',
  );
  const wifiReport = await waitForClinicReport('PC-116', 'the wireless antenna repair report is saved');
  assert.equal(wifiReport.parts.find((part) => part.condition === 'root')?.id, 'wifiAntenna', 'the report must identify the antenna as the physical root part');
  assert.equal(wifiReport.parts.find((part) => part.id === 'network')?.condition, 'normal', 'the report must preserve the healthy wireless adapter as a control');
  assert.equal(wifiReport.metrics.before.wifiSignalDbm, -83.7, 'the report must preserve the weak signal reading');
  assert.equal(wifiReport.metrics.after.wifiSignalDbm, -55, 'the report must record restored signal strength');
  assert.equal(wifiReport.metrics.before.wifiNegotiatedSpeedMbps, 111, 'the report must preserve the limited wireless rate');
  assert.equal(wifiReport.metrics.after.wifiNegotiatedSpeedMbps, 300, 'the report must show the restored training-model rate');
  assert.equal(wifiReport.metrics.before.networkLatencyMs, 178.7, 'the report must preserve the same-load latency before repair');
  assert.equal(wifiReport.metrics.after.networkLatencyMs, 22.7, 'the report must show reduced same-load latency after repair');
  assert.equal(wifiReport.metrics.after.packetLossPercent, 0, 'the report must show that same-load packet loss cleared');
  assert.equal(wifiReport.metrics.before.fps, wifiReport.metrics.after.fps, 'the Wi-Fi antenna repair must not invent a game FPS change');
  checks.push('PC-116 Wi-Fi antenna repair preserves healthy adapter/driver controls and saves fixed-access-point signal, rate, latency, packet-loss, and FPS metrics');

  await click('.clinic-domain-filter', 'show hardware cases for the M.2 link-width repair', '硬件');
  await evaluate(`(() => { const picker = document.querySelector('#case-picker'); picker.value = 'PC-117'; picker.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), reading: document.querySelector('.scene-focus-card')?.innerText })",
    (value) => value?.caseId?.includes('PC-117') && value.phase?.includes('扫描设备') && value.reading?.includes('x1') && value.reading?.includes('300 MB/s'),
    'the M.2 case exposes an x1 link limit alongside a healthy SSD',
  );
  await click('.action-card button.primary-button', 'scan link width, storage queue, SMART state, and slot configuration', '完成扫描');
  await click('.choice-block .choice-button', 'diagnose the M.2 SSD link negotiating at x1', 'M.2 SSD 链路只协商到 PCIe x1');
  await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), notice: document.querySelector('.notice-box')?.textContent.trim() })",
    (value) => value?.phase?.includes('执行修复') && value.notice?.includes('根因确认'),
    'the diagnosis separates the healthy SSD media from its low-width PCIe connection',
  );
  await click('.repair-card button.primary-button', 'power down the virtual workstation and remove the original M.2 SSD', '拆下并检查病因部件');
  await waitFor(
    "document.querySelector('.missing-part-notice')?.innerText ?? ''",
    (value) => value.includes('M.2 PCIe 链路') && value.includes('缺件占位'),
    'the M.2 module is removed and its slot shows a service placeholder',
  );
  await click('.repair-card button.primary-button', 'reseat the same M.2 SSD without replacing its healthy media', '完成维护并装回');
  await waitFor(
    "document.querySelector('.phase-tag')?.textContent.trim() ?? ''",
    (value) => value.includes('运行复测'),
    'the M.2 repair advances to a fixed-workload retest',
  );
  await click('.primary-button', 'retest the original 4K asset-streaming workload', '开始复测');
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim() })",
    (value) => value?.caseId?.includes('PC-117') && value.phase?.includes('诊断完成'),
    'the reseated M.2 link passes the same-load performance retest',
  );
  const storageLinkReport = await waitForClinicReport('PC-117', 'the M.2 link repair report is saved');
  assert.equal(storageLinkReport.parts.find((part) => part.condition === 'root')?.id, 'storageLink', 'the report must identify the M.2 link as the root cause');
  assert.equal(storageLinkReport.parts.find((part) => part.id === 'storage')?.condition, 'normal', 'the report must preserve the healthy SSD as a control');
  assert.equal(storageLinkReport.metrics.before.storageLinkMaxReadMbps, 300, 'the report must preserve the x1 training-link limit');
  assert.equal(storageLinkReport.metrics.after.storageLinkMaxReadMbps, 1200, 'the report must record the x4 training-link capacity');
  assert.equal(storageLinkReport.metrics.before.storageActivity, 100, 'the report must show the saturated queue before service');
  assert.equal(storageLinkReport.metrics.after.storageActivity, 51.7, 'the report must show the queue recovery under the same workload');
  assert.equal(storageLinkReport.metrics.after.fps, 59.6, 'the report must show restored preview FPS under the same workload');
  checks.push('PC-117 M.2 link service reseats the healthy SSD, restores modeled x4 capacity and saves same-load queue/FPS evidence');

  await click('.clinic-domain-filter', 'show OS and software repair cases for DNS diagnosis', '软件');
  await evaluate(`(() => { const picker = document.querySelector('#case-picker'); picker.value = 'PC-118'; picker.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), reading: document.querySelector('.scene-focus-card')?.innerText })",
    (value) => value?.caseId?.includes('PC-118') && value.phase?.includes('扫描设备') && value.reading?.includes('1800 ms') && value.reading?.includes('不可达'),
    'the DNS case separates server-name failure from the healthy network link',
  );
  await click('.action-card button.primary-button', 'scan the network interface, route, driver and resolver logs', '完成扫描');
  await click('.choice-block .choice-button', 'diagnose the missing operating-system resolver configuration', '操作系统 DNS 解析器缺失或配置失效');
  await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), notice: document.querySelector('.notice-box')?.textContent.trim() })",
    (value) => value?.phase?.includes('执行修复') && value.notice?.includes('根因确认'),
    'the diagnosis opens the virtual network-stack maintenance console',
  );
  await click('.maintenance-action', 'reject an unverified DNS override that may violate local policy', '直接填入未核实的公共 DNS 地址');
  await click('.repair-card button.primary-button', 'submit the unverified DNS override for evidence-based feedback', '执行所选处置并复测');
  await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), notice: document.querySelector('.notice-box')?.textContent.trim() })",
    (value) => value?.phase?.includes('执行修复') && value.notice?.includes('网络策略'),
    'an unapproved resolver is rejected without hiding the maintenance guidance',
  );
  await click('.maintenance-action', 'restore the policy-approved resolver and clear stale cache', '恢复批准的 DNS 解析器并清理旧缓存');
  await click('.repair-card button.primary-button', 'apply the approved resolver configuration', '执行所选处置并复测');
  await waitFor(
    "document.querySelector('.phase-tag')?.textContent.trim() ?? ''",
    (value) => value.includes('运行复测'),
    'the DNS configuration repair advances to the same-host retest',
  );
  await click('.primary-button', 'resolve the same game server hostname after repair', '开始复测');
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), metrics: document.querySelector('.metric-card.metric-fps')?.innerText ?? '' })",
    (value) => value?.caseId?.includes('PC-118') && value.phase?.includes('诊断完成') && value.metrics.includes('已连接') && value.metrics.includes('延迟 22.7 ms') && value.metrics.includes('复测通过'),
    'the original game server name resolves, latency recovers, and the software case closes',
  );
  const dnsReport = await waitForClinicReport('PC-118', 'the DNS software repair report is saved');
  assert.equal(dnsReport.parts.find((part) => part.condition === 'root')?.id, 'operatingSystem', 'the report must identify the operating-system network stack as the root');
  assert.equal(dnsReport.parts.find((part) => part.id === 'network')?.condition, 'normal', 'the report must preserve the healthy NIC as a control');
  assert.equal(dnsReport.metrics.before.networkLinkSpeedMbps, 1000, 'the report must preserve the healthy gigabit link');
  assert.equal(dnsReport.metrics.before.dnsResolutionMs, 1800, 'the report must preserve the DNS timeout');
  assert.equal(dnsReport.metrics.after.dnsResolutionMs, 18, 'the report must show the repaired DNS response');
  assert.equal(dnsReport.metrics.before.networkServerReachable, false, 'the game hostname must be unavailable before repair');
  assert.equal(dnsReport.metrics.after.networkServerReachable, true, 'the game hostname must resolve after repair');
  assert.equal(dnsReport.wrongGuesses, 1, 'the report must preserve the rejected unsafe resolver choice');
  checks.push('PC-118 DNS software repair rejects an unapproved resolver, restores the approved network stack and saves same-host DNS/link evidence');

  await evaluate(`(() => { const picker = document.querySelector('#case-picker'); picker.value = 'PC-119'; picker.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), reading: document.querySelector('.scene-focus-card')?.innerText })",
    (value) => value?.caseId?.includes('PC-119') && value.phase?.includes('扫描设备') && value.reading?.includes('45%') && value.reading?.includes('69.7 FPS'),
    'the update regression case exposes the OS performance cap and fixed-load baseline',
  );
  await click('.action-card button.primary-button', 'scan update history, performance policy, thermals and firmware controls', '完成扫描');
  await click('.choice-block .choice-button', 'reject replacing the healthy saturated processor', 'CPU 硅片老化或核心损坏');
  await waitFor(
    "document.querySelector('.notice-box')?.textContent.trim() ?? ''",
    (value) => value.includes('更换处理器没有依据') || value.includes('换 CPU 没有依据'),
    'normal thermals and update evidence explain why CPU replacement is unsupported',
  );
  await click('.choice-block .choice-button', 'identify the operating-system update performance regression', '系统兼容性更新造成 CPU 性能策略回归');
  await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), notice: document.querySelector('.notice-box')?.textContent.trim() })",
    (value) => value?.phase?.includes('执行修复') && value.notice?.includes('根因确认'),
    'the correct software diagnosis opens the virtual update maintenance console',
  );
  await click('.maintenance-action', 'reject the unsafe option that disables all updates and security', '关闭所有系统更新和安全防护');
  await click('.repair-card button.primary-button', 'submit the unsafe blanket shutdown for safety-aware feedback', '执行所选处置并复测');
  await waitFor(
    "document.querySelector('.notice-box')?.textContent.trim() ?? ''",
    (value) => value.includes('安全风险') && value.includes('单个回归更新'),
    'the clinic explains why the blanket security shutdown is unsafe and imprecise',
  );
  await click('.maintenance-action', 'roll back only the verified regressed update and retain security protection', '回滚单个兼容性更新到已验证的系统还原点');
  await click('.repair-card button.primary-button', 'apply the single-update rollback without changing hardware or workload', '执行所选处置并复测');
  await waitFor(
    "document.querySelector('.phase-tag')?.textContent.trim() ?? ''",
    (value) => value.includes('运行复测'),
    'the update rollback advances to a same-load performance retest',
  );
  await click('.primary-button', 'retest the original game workload after the update rollback', '开始复测');
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), metrics: document.querySelector('.metric-card.metric-fps')?.innerText ?? '' })",
    (value) => value?.caseId?.includes('PC-119') && value.phase?.includes('诊断完成') && /119(?:\.\d)?\s*FPS/.test(value.metrics),
    'the original game workload recovers above the 95 FPS objective and closes the software case',
  );
  const updateReport = await waitForClinicReport('PC-119', 'the operating-system update repair report is saved');
  assert.equal(updateReport.parts.find((part) => part.condition === 'root')?.id, 'operatingSystem', 'the report must identify the OS update policy as the root cause');
  assert.equal(updateReport.parts.find((part) => part.id === 'cpu')?.condition, 'complication', 'the report must keep the healthy CPU as a downstream complication rather than a failed part');
  assert.equal(updateReport.metrics.before.osCpuPerformanceLimitPercent, 45, 'the report must preserve the regressed OS performance cap');
  assert.equal(updateReport.metrics.after.osCpuPerformanceLimitPercent, 100, 'the report must show the restored OS performance policy');
  assert.equal(updateReport.metrics.before.fps, 69.7, 'the report must preserve the same-load baseline before rollback');
  assert.equal(updateReport.metrics.after.fps, 119.2, 'the report must record the same-load FPS after rollback');
  assert.equal(updateReport.wrongGuesses, 2, 'the report must preserve both rejected replacement and unsafe security-shutdown choices');
  checks.push('PC-119 update rollback rejects CPU replacement and blanket security shutdown, restores the OS cap, and saves same-load FPS evidence');

  await click('.clinic-domain-filter', 'show hardware connection and cable repairs', '硬件');
  await evaluate(`(() => { const picker = document.querySelector('#case-picker'); picker.value = 'PC-120'; picker.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), reading: document.querySelector('.scene-focus-card')?.innerText, canvas: Boolean(document.querySelector('.scene-object canvas')) })",
    (value) => value?.caseId?.includes('PC-120') && value.phase?.includes('扫描设备') && value.reading?.includes('35 MB/s') && value.reading?.includes('100%') && value.canvas,
    'the USB case displays the low-speed external storage link beside the opened 3D repair scene',
  );
  await click('.hotspot-usbCable', 'inspect the clickable USB-C data cable in the 3D case scene', 'USB-C 外接 SSD 数据线');
  await click('.action-card button.primary-button', 'scan USB negotiation, external SSD health, host port, controller and load metrics', '完成扫描');
  await click('.choice-block .choice-button', 'reject replacing the healthy external SSD', '外置 SSD 闪存磨损或主控故障');
  await waitFor(
    "document.querySelector('.notice-box')?.textContent.trim() ?? ''",
    (value) => value.includes('SMART') && value.includes('USB 2.0'),
    'disk health evidence explains why the external SSD should be kept',
  );
  await click('.choice-block .choice-button', 'diagnose the low-spec USB-C data cable', 'USB-C 数据线规格不足，链路回落至 USB 2.0');
  await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), notice: document.querySelector('.notice-box')?.textContent.trim() })",
    (value) => value?.phase?.includes('执行修复') && value.notice?.includes('根因确认'),
    'the diagnosis identifies the replaceable data cable instead of the SSD, motherboard or driver',
  );
  await click('.repair-card button.primary-button', 'remove the USB-C cable for the physical repair', '拆下并检查病因部件');
  await waitFor(
    "document.querySelector('.missing-part-notice')?.innerText ?? ''",
    (value) => value.includes('USB-C 外接 SSD 数据线') && value.includes('缺件占位'),
    'the low-speed cable is removed and a service placeholder appears at the connection',
  );
  await click('.repair-card button.primary-button', 'install a certified USB 3.2 Gen 2 data cable on the same port', '完成维护并装回');
  await waitFor(
    "document.querySelector('.phase-tag')?.textContent.trim() ?? ''",
    (value) => value.includes('运行复测'),
    'the external storage repair advances to same-map, same-device retesting',
  );
  await click('.primary-button', 'retest the original game map and external SSD data stream', '开始复测');
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), fps: document.querySelector('.metric-card.metric-fps')?.innerText ?? '' })",
    (value) => value?.caseId?.includes('PC-120') && value.phase?.includes('诊断完成') && /121(?:\.0)?\s*FPS/.test(value.fps),
    'the repaired external data link restores the game workload above the 100 FPS target',
  );
  const usbReport = await waitForClinicReport('PC-120', 'the USB storage-link repair report is saved');
  assert.equal(usbReport.parts.find((part) => part.condition === 'root')?.id, 'usbCable', 'the report must identify the data cable as the hardware root');
  assert.equal(usbReport.parts.find((part) => part.id === 'storage')?.condition, 'normal', 'the report must preserve the healthy SSD as a control');
  assert.equal(usbReport.metrics.before.usbStorageLinkMaxReadMbps, 35, 'the report must preserve the USB 2.0 read cap');
  assert.equal(usbReport.metrics.after.usbStorageLinkMaxReadMbps, 1200, 'the report must record restored high-speed USB throughput');
  assert.equal(usbReport.metrics.before.storageActivity, 100, 'the report must show the saturated queue before cable replacement');
  assert.equal(usbReport.metrics.after.storageActivity, 15, 'the report must show queue recovery under the same game load');
  assert.equal(usbReport.metrics.before.fps, 23.5, 'the report must preserve the original low-FPS baseline');
  assert.equal(usbReport.metrics.after.fps, 121, 'the report must record the recovered FPS after cable replacement');
  assert.equal(usbReport.wrongGuesses, 1, 'the report must preserve the rejected unnecessary SSD replacement');
  checks.push('PC-120 USB-C cable service rejects an SSD swap, replaces the low-speed cable, and saves same-map throughput/FPS evidence');

  await click('.clinic-domain-filter', 'show software and operating-system repairs', '软件');
  await evaluate(`(() => { const picker = document.querySelector('#case-picker'); picker.value = 'PC-121'; picker.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), reading: document.querySelector('.scene-focus-card')?.innerText })",
    (value) => value?.caseId?.includes('PC-121') && value.phase?.includes('扫描设备') && value.reading?.includes('DNS 正常') && value.reading?.includes('防火墙拦截'),
    'the firewall case proves DNS and physical networking are healthy before diagnosis',
  );
  await click('.action-card button.primary-button', 'scan the target service, DNS, link and firewall audit evidence', '完成扫描');
  await click('.choice-block .choice-button', 'diagnose the single overbroad outbound firewall rule', '系统防火墙单条出站规则误拦截资源服务');
  await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), maintenance: document.querySelector('.maintenance-action-list')?.innerText })",
    (value) => value?.phase?.includes('执行修复') && value.maintenance?.includes('关闭整个防火墙'),
    'the software diagnosis opens the virtual firewall policy station with safe and unsafe actions',
  );
  await click('.maintenance-action', 'reject disabling all system firewall protection', '关闭整个防火墙');
  await click('.repair-card button.primary-button', 'submit the unsafe blanket firewall shutdown for feedback', '执行所选处置并复测');
  await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), notice: document.querySelector('.notice-box')?.textContent.trim() })",
    (value) => value?.phase?.includes('执行修复') && value.notice?.includes('关闭整套防火墙'),
    'the case explains why disabling all protection is unsafe and imprecise',
  );
  await click('.maintenance-action', 'restore only the verified game resource service permission', '修正单条已核实的资源服务规则');
  await click('.repair-card button.primary-button', 'apply the least-privilege firewall rule repair', '执行所选处置并复测');
  await waitFor(
    "document.querySelector('.phase-tag')?.textContent.trim() ?? ''",
    (value) => value.includes('运行复测'),
    'the scoped system policy repair advances to same-endpoint resource retesting',
  );
  await click('.primary-button', 'retest the same map service while preserving firewall protection', '开始复测');
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), metrics: document.querySelector('.metric-card.metric-fps')?.innerText ?? '' })",
    (value) => value?.caseId?.includes('PC-121') && value.phase?.includes('诊断完成') && value.metrics.includes('已连接') && value.metrics.includes('延迟 22.7 ms') && value.metrics.includes('复测通过'),
    'the same game service becomes reachable while DNS and link conditions remain fixed',
  );
  const firewallReport = await waitForClinicReport('PC-121', 'the firewall policy repair report is saved');
  assert.equal(firewallReport.parts.find((part) => part.condition === 'root')?.id, 'operatingSystem', 'the report must identify OS policy as the root cause');
  assert.equal(firewallReport.metrics.before.dnsResolutionMs, 18, 'the report must prove DNS was healthy before repair');
  assert.equal(firewallReport.metrics.before.networkPolicyAllowsGameService, false, 'the report must record the initial scoped service block');
  assert.equal(firewallReport.metrics.after.networkPolicyAllowsGameService, true, 'the report must record the repaired least-privilege allowance');
  assert.equal(firewallReport.metrics.before.networkServerReachable, false, 'the same endpoint must begin blocked');
  assert.equal(firewallReport.metrics.after.networkServerReachable, true, 'the same endpoint must become reachable after repair');
  assert.equal(firewallReport.wrongGuesses, 1, 'the report must retain the rejected blanket security shutdown');
  checks.push('PC-121 firewall repair rejects disabling system protection, scopes one outbound rule, and saves same-endpoint DNS/policy evidence');

  await click('.clinic-domain-filter', 'show laptop and desktop hardware repairs', '硬件');
  await evaluate(`(() => { const picker = document.querySelector('#case-picker'); picker.value = 'PC-122'; picker.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), reading: document.querySelector('.scene-focus-card')?.innerText })",
    (value) => value?.caseId?.includes('PC-122') && value.phase?.includes('扫描设备') && value.reading?.includes('10%') && value.reading?.includes('24 W'),
    'the laptop DC-in case exposes the connector loss while the adapter supplies full rated output',
  );
  await click('.action-card button.primary-button', 'scan the adapter output, DC-in port, battery and platform power evidence', '完成扫描');
  await click('.choice-block .choice-button', 'reject the healthy 240 W laptop adapter', '适配器额定功率不足或输出不稳定');
  await waitFor(
    "document.querySelector('.notice-box')?.textContent.trim() ?? ''",
    (value) => value.includes('适配器输出端稳定') && value.includes('240 W'),
    'the adapter output reading shows the connector is downstream of the healthy power brick',
  );
  await click('.choice-block .choice-button', 'diagnose the damaged laptop DC-in connector', 'DC-in 电源插孔接触不良，输入功率在接口处损失');
  await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), notice: document.querySelector('.notice-box')?.textContent.trim() })",
    (value) => value?.phase?.includes('执行修复') && value.notice?.includes('根因确认'),
    'the diagnosis identifies the DC-in connector rather than the adapter or battery',
  );
  await click('.repair-card button.primary-button', 'remove the damaged DC-in connector from the laptop chassis', '拆下并检查病因部件');
  await waitFor(
    "document.querySelector('.missing-part-notice')?.innerText ?? ''",
    (value) => value.includes('笔记本 DC-in 电源插孔') && value.includes('缺件占位'),
    'the laptop DC-in port is shown as a removed physical component',
  );
  await click('.repair-card button.primary-button', 'install and secure a compatible laptop DC-in connector assembly', '完成维护并装回');
  await waitFor(
    "document.querySelector('.phase-tag')?.textContent.trim() ?? ''",
    (value) => value.includes('运行复测'),
    'the physical connector service advances to same-load laptop power retesting',
  );
  await click('.primary-button', 'retest the same game load with the original adapter and full battery', '开始复测');
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), fps: document.querySelector('.metric-card.metric-fps')?.innerText ?? '' })",
    (value) => value?.caseId?.includes('PC-122') && value.phase?.includes('诊断完成') && /120(?:\.7)?\s*FPS/.test(value.fps),
    'the fixed laptop input connector restores the original game workload above target',
  );
  const dcJackReport = await waitForClinicReport('PC-122', 'the DC-in hardware repair report is saved');
  assert.equal(dcJackReport.parts.find((part) => part.condition === 'root')?.id, 'dcJack', 'the report must identify the DC-in connector as the root');
  assert.equal(dcJackReport.parts.find((part) => part.id === 'adapter')?.condition, 'normal', 'the report must preserve the healthy adapter as an upstream control');
  assert.equal(dcJackReport.parts.find((part) => part.id === 'battery')?.condition, 'normal', 'the report must preserve the healthy full battery as a control');
  assert.equal(dcJackReport.metrics.before.adapterAvailablePowerW, 240, 'the report must preserve full adapter-side output before repair');
  assert.equal(dcJackReport.metrics.before.dcInputAvailablePowerW, 24, 'the report must preserve the connector input loss');
  assert.equal(dcJackReport.metrics.after.dcInputAvailablePowerW, 240, 'the report must record full DC input after connector replacement');
  assert.equal(dcJackReport.metrics.before.portablePowerLimited, true, 'the report must show platform power limiting before repair');
  assert.equal(dcJackReport.metrics.after.portablePowerLimited, false, 'the report must show platform power recovery');
  assert.equal(dcJackReport.wrongGuesses, 1, 'the report must retain the rejected healthy-adapter replacement');
  checks.push('PC-122 laptop DC-in service rejects replacing the healthy adapter, replaces the physical jack, and saves adapter/input/power/FPS evidence');

  await evaluate(`(() => { const picker = document.querySelector('#case-picker'); picker.value = 'PC-123'; picker.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), reading: document.querySelector('.scene-focus-card')?.innerText })",
    (value) => value?.caseId?.includes('PC-123') && value.phase?.includes('扫描设备') && value.reading?.includes('150 MB/s') && value.reading?.includes('队列 100%'),
    'the SATA case exposes the low-speed data link while its SSD remains healthy',
  );
  await click('.action-card button.primary-button', 'scan SSD health, SATA negotiation, controller and driver evidence', '完成扫描');
  await click('.choice-block .choice-button', 'reject replacing the healthy SATA SSD', 'SSD 闪存或主控老化，盘体持续掉速');
  await waitFor(
    "document.querySelector('.notice-box')?.textContent.trim() ?? ''",
    (value) => value.includes('SMART') && value.includes('数据线'),
    'the case explains why the SSD should stay as a healthy control',
  );
  await click('.choice-block .choice-button', 'diagnose the damaged SATA data cable', 'SATA 数据线接触不良，链路降到 1.5 Gbps');
  await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), notice: document.querySelector('.notice-box')?.textContent.trim() })",
    (value) => value?.phase?.includes('执行修复') && value.notice?.includes('根因确认'),
    'the diagnosis identifies the physical SATA cable rather than the SSD or controller',
  );
  await click('.repair-card button.primary-button', 'remove the damaged SATA data cable from the open computer', '拆下并检查病因部件');
  await waitFor(
    "document.querySelector('.missing-part-notice')?.innerText ?? ''",
    (value) => value.includes('SATA SSD 数据线') && value.includes('缺件占位'),
    'the SATA cable is shown removed from the 2.5D hardware scene',
  );
  await click('.repair-card button.primary-button', 'install and route a reliable SATA 6 Gbps data cable', '完成维护并装回');
  await waitFor("document.querySelector('.phase-tag')?.textContent.trim() ?? ''", (value) => value.includes('运行复测'), 'the cable replacement advances to same-load retesting');
  await click('.primary-button', 'retest the same 1080p map load with the original SSD and SATA port', '开始复测');
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), fps: document.querySelector('.metric-card.metric-fps')?.innerText ?? '' })",
    (value) => value?.caseId?.includes('PC-123') && value.phase?.includes('诊断完成') && /119(?:\.8)?\s*FPS/.test(value.fps),
    'the same game workload crosses its frame target after SATA link recovery',
  );
  const sataReport = await waitForClinicReport('PC-123', 'the SATA cable hardware repair report is saved');
  assert.equal(sataReport.parts.find((part) => part.condition === 'root')?.id, 'sataCable', 'the report must identify the SATA data cable as the physical root');
  assert.equal(sataReport.parts.find((part) => part.id === 'storage')?.condition, 'normal', 'the report must preserve the original SSD as a healthy control');
  assert.equal(sataReport.metrics.before.sataStorageLinkMaxReadMbps, 150, 'the report must save the slow initial SATA negotiation');
  assert.equal(sataReport.metrics.after.sataStorageLinkMaxReadMbps, 550, 'the report must save the recovered SATA throughput');
  assert.equal(sataReport.metrics.before.storageActivity, 100, 'the report must record initial queue saturation');
  assert.equal(sataReport.metrics.after.storageActivity, 32.7, 'the report must record queue recovery after cable replacement');
  assert.equal(sataReport.metrics.before.fps, 99.8, 'the report must preserve the same-load baseline below target');
  assert.equal(sataReport.metrics.after.fps, 119.8, 'the report must preserve the same-load repaired FPS');
  checks.push('PC-123 SATA cable service keeps the healthy SSD, changes the physical cable, and saves same-workload link/queue/FPS evidence');

  await click('.clinic-domain-filter', 'show software and operating-system repairs', '软件');
  await evaluate(`(() => { const picker = document.querySelector('#case-picker'); picker.value = 'PC-124'; picker.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), reading: document.querySelector('.scene-focus-card')?.innerText })",
    (value) => value?.caseId?.includes('PC-124') && value.phase?.includes('扫描设备') && value.reading?.includes('DMA') && value.reading?.includes('550 MB/s'),
    'the software case distinguishes its disabled-DMA path from the healthy full-speed SATA link',
  );
  await click('.action-card button.primary-button', 'scan the SSD, link, controller driver and system event evidence', '完成扫描');
  await click('.choice-block .choice-button', 'diagnose the storage controller PIO fallback', '存储控制器驱动回退到 PIO，DMA 被关闭');
  await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), maintenance: document.querySelector('.maintenance-action-list')?.innerText })",
    (value) => value?.phase?.includes('执行修复') && value.maintenance?.includes('恢复签名控制器驱动的 DMA 模式'),
    'the evidence-backed software diagnosis opens the virtual controller maintenance station',
  );
  await click('.maintenance-action', 'reject replacing the healthy SSD', '更换健康 SSD 并重装系统');
  await click('.repair-card button.primary-button', 'submit the unnecessary drive replacement for feedback', '执行所选处置并复测');
  await waitFor(
    "document.querySelector('.notice-box')?.textContent.trim() ?? ''",
    (value) => value.includes('更换 SSD 不会启用 DMA'),
    'the case explains why replacing the SSD cannot repair a software transfer-mode fallback',
  );
  await click('.maintenance-action', 'restore DMA after confirming healthy link and clean controller logs', '恢复签名控制器驱动的 DMA 模式');
  await click('.repair-card button.primary-button', 'apply the precise virtual driver maintenance action', '执行所选处置并复测');
  await waitFor("document.querySelector('.phase-tag')?.textContent.trim() ?? ''", (value) => value.includes('运行复测'), 'the DMA repair advances to the same-map performance retest');
  await click('.primary-button', 'retest the same game load while keeping SSD, cable and port unchanged', '开始复测');
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), fps: document.querySelector('.metric-card.metric-fps')?.innerText ?? '' })",
    (value) => value?.caseId?.includes('PC-124') && value.phase?.includes('诊断完成') && /120(?:\.6)?\s*FPS/.test(value.fps),
    'the software-only DMA repair crosses its fixed game-load frame target without a hardware swap',
  );
  const driverReport = await waitForClinicReport('PC-124', 'the storage-controller software repair report is saved');
  assert.equal(driverReport.parts.find((part) => part.condition === 'root')?.id, 'driver', 'the report must identify the storage controller driver as the root');
  assert.equal(driverReport.parts.find((part) => part.id === 'storage')?.condition, 'normal', 'the report must preserve the healthy SSD');
  assert.equal(driverReport.parts.find((part) => part.id === 'sataCable')?.condition, 'normal', 'the report must preserve the healthy cable');
  assert.equal(driverReport.metrics.before.sataStorageLinkMaxReadMbps, 550, 'the report must prove that the physical SATA link was already healthy');
  assert.equal(driverReport.metrics.before.storageDriverReadCapacityMbps, 150, 'the report must save the initial PIO software limit');
  assert.equal(driverReport.metrics.after.storageDriverReadCapacityMbps, 550, 'the report must save recovered DMA throughput');
  assert.equal(driverReport.metrics.before.storageDriverDmaEnabled, false, 'the report must record DMA disabled before maintenance');
  assert.equal(driverReport.metrics.after.storageDriverDmaEnabled, true, 'the report must record DMA enabled after maintenance');
  assert.equal(driverReport.wrongGuesses, 1, 'the software repair report must retain the rejected drive replacement');
  checks.push('PC-124 system-console repair rejects a healthy SSD swap, restores DMA in the virtual driver, and saves link/mode/queue/FPS evidence');

  await click('.clinic-domain-filter', 'show hardware repairs for the GPU auxiliary power case', '硬件');
  await evaluate(`(() => { const picker = document.querySelector('#case-picker'); picker.value = 'PC-125'; picker.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), hotspot: document.querySelector('.hotspot-gpuPowerCable')?.innerText, reading: document.querySelector('.scene-focus-card')?.innerText })",
    (value) => value?.caseId?.includes('PC-125') && value.phase?.includes('扫描设备') && value.hotspot?.includes('显卡 PCIe 供电线束') && value.reading?.includes('35%'),
    'the hardware case exposes a separate clickable GPU auxiliary-power cable and its contact reading',
  );
  await click('.hotspot-gpuPowerCable', 'inspect the GPU auxiliary power cable in the 2.5D scene', '显卡 PCIe 供电线束');
  await click('.action-card button.primary-button', 'scan the PSU, graphics card, driver and connector evidence', '完成扫描');
  await click('.choice-block .choice-button', 'reject replacing the healthy 850-watt power supply', '整机电源额定功率不足，负载超出电源能力');
  await waitFor(
    "document.querySelector('.notice-box')?.textContent.trim() ?? ''",
    (value) => value.includes('850 W 电源自检通过') && value.includes('插头锁止'),
    'the case explains why a healthy high-capacity PSU cannot repair a loose GPU power lead',
  );
  await click('.choice-block .choice-button', 'diagnose the partially seated GPU auxiliary power lead', '显卡 PCIe 辅助供电线接触不良，GPU 触发供电保护');
  await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), notice: document.querySelector('.notice-box')?.textContent.trim() })",
    (value) => value?.phase?.includes('执行修复') && value.notice?.includes('根因确认'),
    'the diagnosis identifies the physical GPU power lead instead of the PSU, GPU or driver',
  );
  await click('.repair-card button.primary-button', 'remove the GPU power lead after isolating AC power', '拆下并检查病因部件');
  await waitFor(
    "document.querySelector('.missing-part-notice')?.innerText ?? ''",
    (value) => value.includes('显卡 PCIe 供电线束') && value.includes('缺件占位'),
    'the separate auxiliary cable is shown removed from the 2.5D hardware scene',
  );
  await click('.repair-card button.primary-button', 'restore and lock the compatible GPU auxiliary power lead', '完成维护并装回');
  await waitFor("document.querySelector('.phase-tag')?.textContent.trim() ?? ''", (value) => value.includes('运行复测'), 'the physical cable repair advances to same-load retesting');
  await click('.primary-button', 'retest the same 1080p game load with the original PSU, GPU and driver', '开始复测');
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), fps: document.querySelector('.metric-card.metric-fps')?.innerText ?? '' })",
    (value) => value?.caseId?.includes('PC-125') && value.phase?.includes('诊断完成') && /119\.2\s*FPS/.test(value.fps),
    'the same game workload clears its frame target after auxiliary power contact is restored',
  );
  const gpuPowerReport = await waitForClinicReport('PC-125', 'the GPU auxiliary power hardware repair report is saved');
  assert.equal(gpuPowerReport.parts.find((part) => part.condition === 'root')?.id, 'gpuPowerCable', 'the report must identify the GPU power lead as the root');
  assert.equal(gpuPowerReport.parts.find((part) => part.id === 'psu')?.condition, 'normal', 'the report must preserve the healthy 850 W PSU');
  assert.equal(gpuPowerReport.parts.find((part) => part.id === 'gpu')?.condition, 'normal', 'the report must preserve the healthy GPU');
  assert.equal(gpuPowerReport.metrics.before.gpuPowerConnectorIntegrityPercent, 35, 'the report must record poor GPU connector contact');
  assert.equal(gpuPowerReport.metrics.after.gpuPowerConnectorIntegrityPercent, 100, 'the report must record restored GPU connector contact');
  assert.equal(gpuPowerReport.metrics.before.gpuPowerLimit, 0, 'the cable fault must not be reported as a PSU capacity fault');
  assert.equal(gpuPowerReport.metrics.before.fps, 88.3, 'the report must save the initial same-load frame rate');
  assert.equal(gpuPowerReport.metrics.after.fps, 119.2, 'the report must save the repaired same-load frame rate');
  checks.push('PC-125 repairs the GPU PCIe auxiliary lead in the 2.5D scene while retaining the healthy PSU/GPU and saving contact/FPS evidence');

  await click('.clinic-domain-filter', 'show software repairs for the network driver compatibility case', '软件');
  await evaluate(`(() => { const picker = document.querySelector('#case-picker'); picker.value = 'PC-126'; picker.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), hotspot: document.querySelector('.hotspot-networkDriver')?.innerText, reading: document.querySelector('.scene-focus-card')?.innerText, metrics: document.querySelector('.metric-card.metric-fps')?.innerText })",
    (value) => value?.caseId?.includes('PC-126') && value.phase?.includes('扫描设备') && value.hotspot?.includes('10%') && value.reading?.includes('706.7 ms') && value.metrics?.includes('链路拥塞'),
    'the 2.5D network driver scene exposes its legacy path, while DNS, firewall and gigabit link remain healthy',
  );
  await click('.hotspot-networkDriver', 'inspect the selectable network adapter driver module', '网卡驱动与卸载路径');
  await click('.action-card button.primary-button', 'scan the network driver, NIC, Ethernet cable, OS policy and event log', '完成扫描');
  await click('.choice-block .choice-button', 'reject replacing the healthy network adapter', '网卡控制器硬件损坏，无法稳定收发');
  await waitFor(
    "document.querySelector('.notice-box')?.textContent.trim() ?? ''",
    (value) => value.includes('切换到匹配驱动后同一网卡') && value.includes('不应先换卡'),
    'the software case rejects an unsupported hardware replacement using the known-good NIC evidence',
  );
  await click('.choice-block .choice-button', 'diagnose the compatibility driver fallback and disabled offload path', '网卡驱动回退到兼容轮询模式，硬件卸载被关闭');
  await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), maintenance: document.querySelector('.maintenance-action-list')?.innerText })",
    (value) => value?.phase?.includes('执行修复') && value.maintenance?.includes('安装匹配的厂商签名驱动并恢复受支持的硬件卸载'),
    'the evidence-backed diagnosis opens the virtual network driver maintenance console',
  );
  await click('.maintenance-action', 'reject disabling all host firewall protection', '关闭整台电脑的防火墙');
  await click('.repair-card button.primary-button', 'apply the unsafe firewall action to reveal corrective feedback', '执行所选处置并复测');
  await waitFor(
    "document.querySelector('.notice-box')?.textContent.trim() ?? ''",
    (value) => value.includes('关闭全部防护会扩大攻击面') && value.includes('不会恢复网卡驱动卸载'),
    'the maintenance console explains why disabling the firewall is unsafe and unrelated to the driver fault',
  );
  await click('.maintenance-action', 'install the matching signed driver and supported offload features', '安装匹配的厂商签名驱动并恢复受支持的硬件卸载');
  await click('.repair-card button.primary-button', 'apply the evidence-backed virtual driver maintenance action', '执行所选处置并复测');
  await waitFor("document.querySelector('.phase-tag')?.textContent.trim() ?? ''", (value) => value.includes('运行复测'), 'the software repair advances to the fixed network-load retest');
  await click('.primary-button', 'retest the same game service, gigabit link, and network workload', '开始复测');
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), network: document.querySelector('.metric-card.metric-fps')?.innerText ?? '' })",
    (value) => value?.caseId?.includes('PC-126') && value.phase?.includes('诊断完成') && value.network.includes('22.7 ms') && value.network.includes('0%'),
    'the driver-only repair meets the latency and packet-loss goals under the same network load',
  );
  const networkDriverReport = await waitForClinicReport('PC-126', 'the network driver software maintenance report is saved');
  assert.equal(networkDriverReport.parts.find((part) => part.condition === 'root')?.id, 'networkDriver', 'the report must identify the network driver path as the root');
  assert.equal(networkDriverReport.parts.find((part) => part.id === 'network')?.condition, 'normal', 'the report must retain the healthy NIC as a control');
  assert.equal(networkDriverReport.parts.find((part) => part.id === 'networkCable')?.condition, 'normal', 'the report must retain the healthy cable as a control');
  assert.equal(networkDriverReport.parts.find((part) => part.id === 'operatingSystem')?.condition, 'normal', 'the report must retain DNS/routing/firewall configuration as a control');
  assert.equal(networkDriverReport.metrics.before.networkDriverCapacityPercent, 10, 'the report must save the legacy driver processing path');
  assert.equal(networkDriverReport.metrics.after.networkDriverCapacityPercent, 100, 'the report must save the restored hardware offload path');
  assert.equal(networkDriverReport.metrics.before.networkLinkSpeedMbps, 1000, 'the report must prove the physical link was already gigabit');
  assert.equal(networkDriverReport.metrics.before.dnsResolutionMs, 18, 'the report must prove name resolution was already healthy');
  assert.equal(networkDriverReport.metrics.before.packetLossPercent, 60, 'the report must record baseline network packet loss');
  assert.equal(networkDriverReport.metrics.after.packetLossPercent, 0, 'the report must record cleared packet loss after repair');
  assert.ok(networkDriverReport.metrics.before.networkLatencyMs > 40 && networkDriverReport.metrics.after.networkLatencyMs <= 40, 'the report must show the same-load latency target crossing');
  assert.ok(networkDriverReport.wrongGuesses >= 2, 'the software repair report must retain rejected hardware/firewall actions');
  checks.push('PC-126 repairs a network driver rollback in the virtual system console, rejects a NIC swap/firewall shutdown, and persists same-load latency/loss evidence');

  await click('.clinic-domain-filter', 'show hardware repairs for the physical network adapter case', '硬件');
  await evaluate(`(() => { const picker = document.querySelector('#case-picker'); picker.value = 'PC-127'; picker.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), hotspot: document.querySelector('.hotspot-network')?.innerText, reading: document.querySelector('.scene-focus-card')?.innerText })",
    (value) => value?.caseId?.includes('PC-127') && value.phase?.includes('扫描设备') && value.hotspot?.includes('网卡') && value.reading?.includes('网卡健康 35%') && value.reading.includes('163.8 ms') && value.reading.includes('38%'),
    'the 2.5D hardware scene exposes a degraded NIC separately from the healthy network cable and driver',
  );
  await click('.hotspot-network', 'inspect the selectable physical network controller module', '网卡');
  await click('.action-card button.primary-button', 'scan the NIC controller, Ethernet cable, driver, DNS, routing and firewall evidence', '完成扫描');
  await click('.choice-block .choice-button', 'reject replacing the known-good gigabit Ethernet cable', 'RJ45 网线或交换机端口的物理链路故障');
  await waitFor(
    "document.querySelector('.notice-box')?.textContent.trim() ?? ''",
    (value) => value.includes('1000 Mbps') && value.includes('0%') && value.includes('网卡模块'),
    'the diagnostic feedback rejects a cable swap using clean link counters and points to the controller module',
  );
  await click('.choice-block .choice-button', 'diagnose the physical network adapter controller contact fault', '网卡控制器模块/插槽接触不稳并发生硬件复位');
  await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), action: document.querySelector('.repair-card')?.innerText })",
    (value) => value?.phase?.includes('执行修复') && value.action?.includes('断电检修并重新固定网卡控制器模块'),
    'the physical diagnosis opens the hardware bench service workflow',
  );
  await click('.repair-card button.primary-button', 'isolate power and remove the NIC module for inspection', '拆下并检查病因部件');
  await waitFor(
    "document.querySelector('.missing-part-notice')?.innerText ?? ''",
    (value) => value.includes('网卡'),
    'the removed network adapter occupies its physical slot during service',
  );
  await click('.repair-card button.primary-button', 'clean the serviceable contacts and reinstall the same secured NIC module', '完成维护并装回');
  await waitFor("document.querySelector('.phase-tag')?.textContent.trim() ?? ''", (value) => value.includes('运行复测'), 'the restored adapter advances to the fixed-load network retest');
  await click('.primary-button', 'retest the original server, gigabit link and network load without changing driver or OS policy', '开始复测');
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), network: document.querySelector('.metric-card.metric-fps')?.innerText ?? '' })",
    (value) => value?.caseId?.includes('PC-127') && value.phase?.includes('诊断完成') && value.network.includes('22.7 ms') && value.network.includes('0%'),
    'hardware service meets the same-load latency and packet-loss goals',
  );
  const networkAdapterReport = await waitForClinicReport('PC-127', 'the physical network adapter maintenance report is saved');
  assert.equal(networkAdapterReport.parts.find((part) => part.condition === 'root')?.id, 'network', 'the report must identify the network controller as the root');
  assert.equal(networkAdapterReport.parts.find((part) => part.id === 'networkDriver')?.condition, 'normal', 'the report must retain the healthy network driver as a control');
  assert.equal(networkAdapterReport.parts.find((part) => part.id === 'networkCable')?.condition, 'normal', 'the report must retain the clean gigabit cable as a control');
  assert.equal(networkAdapterReport.parts.find((part) => part.id === 'operatingSystem')?.condition, 'normal', 'the report must retain healthy DNS/routing/firewall configuration');
  assert.equal(networkAdapterReport.metrics.before.networkDriverCapacityPercent, 100, 'the report must prove hardware offload was already healthy');
  assert.equal(networkAdapterReport.metrics.before.networkLinkSpeedMbps, 1000, 'the report must prove the physical cable negotiated at gigabit');
  assert.equal(networkAdapterReport.metrics.before.networkLinkErrorsPercent, 0, 'the report must prove the cable had no modeled physical errors');
  assert.equal(networkAdapterReport.metrics.before.packetLossPercent, 38, 'the report must retain the NIC failure packet loss');
  assert.equal(networkAdapterReport.metrics.after.packetLossPercent, 0, 'the report must save cleared packet loss after hardware service');
  assert.ok(networkAdapterReport.metrics.before.networkLatencyMs > 40 && networkAdapterReport.metrics.after.networkLatencyMs <= 40, 'the report must show the same-load latency goal crossing');
  assert.ok(networkAdapterReport.wrongGuesses >= 1, 'the hardware service report must retain the rejected cable diagnosis');
  checks.push('PC-127 repairs an unstable NIC controller on the physical bench, rejects a cable swap, and persists same-load network evidence');

  await click('.clinic-domain-filter', 'continue with the laptop USB-C hardware repair case', '硬件');
  await evaluate(`(() => { const picker = document.querySelector('#case-picker'); picker.value = 'PC-128'; picker.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), hotspot: document.querySelector('.hotspot-usbPdController')?.innerText, reading: document.querySelector('.scene-focus-card')?.innerText })",
    (value) => value?.caseId?.includes('PC-128') && value.phase?.includes('扫描设备') && value.hotspot?.includes('15 W') && value.reading?.includes('控制器健康 35%') && value.reading.includes('协商 15 W') && value.reading.includes('主机输入 15 W'),
    'the laptop 2.5D scene exposes the USB-C PD controller fallback separately from the healthy adapter and rated cable',
  );
  await click('.hotspot-usbPdController', 'inspect the physical laptop USB-C PD controller module', 'USB-C PD 控制器');
  await click('.action-card button.primary-button', 'scan the adapter, E-Marker cable, controller logs, battery, DC jack and shared platform power', '完成扫描');
  await click('.choice-block .choice-button', 'reject replacing the known-good 100 W E-Marker cable', 'USB-C 供电线不支持高电流或 E-Marker 识别失败');
  await waitFor(
    "document.querySelector('.notice-box')?.textContent.trim() ?? ''",
    (value) => value.includes('5 A/100 W') && value.includes('15 W') && value.includes('控制器'),
    'diagnostic feedback uses the cable E-Marker and PD event to reject an unsupported cable fault',
  );
  await click('.choice-block .choice-button', 'diagnose the laptop USB-C PD controller negotiation failure', '笔记本 USB-C PD 控制器故障，只建立 15 W 安全合同');
  await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), action: document.querySelector('.repair-card')?.innerText })",
    (value) => value?.phase?.includes('执行修复') && value.action?.includes('断电检修 USB-C PD 控制器小板'),
    'the evidence-backed diagnosis opens the laptop USB-C controller hardware-bench workflow',
  );
  await click('.repair-card button.primary-button', 'power down and isolate the laptop before removing the PD controller board', '拆下并检查病因部件');
  await waitFor(
    "document.querySelector('.missing-part-notice')?.innerText ?? ''",
    (value) => value.includes('USB-C PD 控制器'),
    'the removed controller board leaves a visible missing-part placeholder during laptop service',
  );
  await click('.repair-card button.primary-button', 'service and reinstall the controller board without changing adapter, cable or battery', '完成维护并装回');
  await waitFor("document.querySelector('.phase-tag')?.textContent.trim() ?? ''", (value) => value.includes('运行复测'), 'the serviced controller advances to the same-load laptop power retest');
  await click('.primary-button', 'retest the original 100 W adapter, 5 A cable, battery level and 1080p game load', '开始复测');
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), fps: document.querySelector('.metric-card.metric-fps')?.innerText ?? '' })",
    (value) => value?.caseId?.includes('PC-128') && value.phase?.includes('诊断完成') && value.fps.includes('121.4 FPS'),
    'the restored 100 W PD contract passes the same fixed laptop game load',
  );
  const usbPdReport = await waitForClinicReport('PC-128', 'the laptop USB-C PD controller repair report is saved');
  assert.equal(usbPdReport.parts.find((part) => part.condition === 'root')?.id, 'usbPdController', 'the report must identify the PD controller as the root');
  assert.equal(usbPdReport.parts.find((part) => part.id === 'adapter')?.condition, 'normal', 'the report must preserve the healthy 100 W source adapter');
  assert.equal(usbPdReport.parts.find((part) => part.id === 'usbPdCable')?.condition, 'normal', 'the report must preserve the rated E-Marker cable');
  assert.equal(usbPdReport.parts.find((part) => part.id === 'battery')?.condition, 'normal', 'the report must preserve the healthy zero-charge battery control');
  assert.equal(usbPdReport.metrics.before.adapterAvailablePowerW, 100, 'the report must retain the adapter source capability');
  assert.equal(usbPdReport.metrics.before.usbPdCableRatedPowerW, 100, 'the report must retain the cable rating');
  assert.equal(usbPdReport.metrics.before.usbPdNegotiatedPowerW, 15, 'the report must record the safe fallback contract');
  assert.equal(usbPdReport.metrics.after.usbPdNegotiatedPowerW, 100, 'the report must record the restored PD contract');
  assert.equal(usbPdReport.metrics.before.dcInputAvailablePowerW, 15, 'the report must save low host-side power before service');
  assert.equal(usbPdReport.metrics.after.dcInputAvailablePowerW, 100, 'the report must save full negotiated power after service');
  assert.equal(usbPdReport.metrics.before.fps, 39.7, 'the report must save the constrained baseline game frame rate');
  assert.equal(usbPdReport.metrics.after.fps, 121.4, 'the report must save same-load performance after service');
  assert.ok(usbPdReport.wrongGuesses >= 1, 'the report must retain the rejected cable diagnosis');
  checks.push('PC-128 repairs a laptop USB-C PD controller, rejects a good cable swap, and persists source/cable/contract/power/FPS evidence');
  }

  if (!['PC-130', 'PC-131', 'PC-132', 'PC-133', 'PC-134', 'PC-135', 'PC-136', 'PC-137', 'PC-138', 'PC-139', 'PC-140', 'PC-141', 'PC-142', 'PC-143', 'PC-144', 'PC-145', 'PC-146'].includes(focusedCaseId)) {
  await click('.clinic-domain-filter', 'continue into virtual operating system maintenance', '软件');
  await evaluate(`(() => { const picker = document.querySelector('#case-picker'); picker.value = 'PC-129'; picker.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), reading: document.querySelector('.scene-focus-card')?.innerText })",
    (value) => value?.caseId?.includes('PC-129') && value.phase?.includes('扫描设备') && value.reading?.includes('存档目录权限') && value.reading.includes('拒绝') && value.reading.includes('120 GB'),
    'the software case distinguishes a writable volume from the denied game save-folder ACL',
  );
  await click('.action-card button.primary-button', 'scan application identity, effective ACL, volume, disk and system logs', '完成扫描');
  await click('.choice-block .choice-button', 'diagnose the game-folder access-control denial', '游戏存档目录 ACL 拒绝当前游戏进程写入');
  await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), maintenance: document.querySelector('.maintenance-action-list')?.innerText })",
    (value) => value?.phase?.includes('执行修复') && value.maintenance?.includes('核对进程身份后，仅恢复游戏存档目录的最小写入权限'),
    'the evidence-backed diagnosis opens the virtual application-permission station',
  );
  await click('.maintenance-action', 'reject granting every user full control over the entire system drive', '给所有用户授予整块系统盘完全控制');
  await click('.repair-card button.primary-button', 'submit the overbroad permission change', '执行所选处置并复测');
  const aclWrongAction = await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), notice: document.querySelector('.notice-box')?.textContent.trim() })",
    (value) => value?.phase?.includes('执行修复') && value.notice?.includes('过宽授权会破坏系统与用户数据的权限边界'),
    'the virtual maintenance station rejects an unsafe broad ACL change with specific feedback',
  );
  assert.match(aclWrongAction.notice, /最小权限/);
  await waitForClinicCheckpoint(
    (checkpoint) => checkpoint?.caseId === 'PC-129' && checkpoint.wrongGuesses === 1,
    'the rejected permission change is saved in the software repair checkpoint',
  );
  await click('.maintenance-action', 'grant only the game service identity the required save-directory permission', '核对进程身份后，仅恢复游戏存档目录的最小写入权限');
  await click('.repair-card button.primary-button', 'apply the least-privilege virtual ACL repair', '执行所选处置并复测');
  await waitFor("document.querySelector('.phase-tag')?.textContent.trim() ?? ''", (value) => value.includes('运行复测'), 'the corrected folder ACL advances to fixed-load retesting');
  await click('.primary-button', 'retest the same map and save workload without changing the disk or volume', '开始复测');
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), result: document.querySelector('.result-card')?.innerText ?? document.querySelector('.completion-card')?.innerText ?? document.body.innerText.slice(-1600) })",
    (value) => value?.caseId?.includes('PC-129') && value.phase?.includes('诊断完成') && /120\.3|120 FPS|写入成功/.test(value.result ?? ''),
    'the least-privilege repair restores writes and passes the same game workload',
  );
  const aclReport = await waitForClinicReport('PC-129', 'the application-folder permission repair report is saved');
  assert.equal(aclReport.parts.find((part) => part.condition === 'root')?.id, 'operatingSystem', 'the report must identify the OS access control as root');
  assert.equal(aclReport.parts.find((part) => part.id === 'storage')?.condition, 'normal', 'the report must preserve the healthy NVMe and filesystem');
  assert.equal(aclReport.metrics.before.applicationWriteAllowed, false, 'the report must save the denied game-folder permission');
  assert.equal(aclReport.metrics.after.applicationWriteAllowed, true, 'the report must save the restored minimum write permission');
  assert.equal(aclReport.metrics.before.storageFreeSpaceGb, 120, 'the report must prove the failure was not caused by low disk space');
  assert.equal(aclReport.metrics.before.writeFailure, true, 'the report must preserve the failed save before repair');
  assert.equal(aclReport.metrics.after.writeFailure, false, 'the report must preserve successful saves after repair');
  if (focusedCaseId === 'PC-129') {
    assert.equal(aclReport.metrics.before.fps, 89.4, 'the ACL repair must use the fixed seeded baseline workload');
    assert.equal(aclReport.metrics.after.fps, 120.3, 'the ACL repair must meet the fixed seeded restored workload');
  } else {
    assert.equal(aclReport.metrics.before.fps, filesystemReport.metrics.before.fps, 'the ACL and read-only cases must use the same seeded workload baseline');
    assert.equal(aclReport.metrics.after.fps, filesystemReport.metrics.after.fps, 'the ACL and read-only cases must use the same seeded restored workload');
  }
  assert.ok(aclReport.wrongGuesses >= 1, 'the report must preserve the rejected overbroad permission action');
  checks.push('PC-129 repairs only the game save-folder ACL, rejects overbroad access, and persists same-seed write/performance evidence');
  }

  if (!['PC-129', 'PC-131', 'PC-132', 'PC-133', 'PC-134', 'PC-135', 'PC-136', 'PC-137', 'PC-138', 'PC-139', 'PC-140', 'PC-141', 'PC-142', 'PC-143', 'PC-144', 'PC-145', 'PC-146', 'PC-161'].includes(focusedCaseId)) {
  await click('.clinic-domain-filter', 'open laptop hardware repair cases', '硬件');
  await evaluate(`(() => { const picker = document.querySelector('#case-picker'); picker.value = 'PC-130'; picker.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), reading: document.querySelector('.scene-focus-card')?.innerText })",
    (value) => value?.caseId?.includes('PC-130') && value.phase?.includes('扫描设备') && value.reading?.includes('放电许可') && value.reading.includes('25%'),
    'the laptop case presents the restricted BMS discharge permission in the interactive scene',
  );
  await click('.action-card button.primary-button', 'scan battery cells, BMS discharge authorization, adapter, and power policy', '完成扫描');
  await click('.choice-block .choice-button', 'reject replacing the healthy laptop battery cells', '电池电芯容量衰减或压差过大');
  const bmsWrongDiagnosis = await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), notice: document.querySelector('.notice-box')?.textContent.trim() })",
    (value) => value?.phase?.includes('定位病根') && value.notice?.includes('98%') && value.notice.includes('25%'),
    'the game explains why the healthy battery should not be replaced',
  );
  assert.match(bmsWrongDiagnosis.notice, /电芯健康/);
  await click('.choice-block .choice-button', 'diagnose the BMS discharge permission board', '电池管理控制器错误限制持续放电功率');
  await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), selected: document.querySelector('.scene-focus-card strong')?.textContent.trim(), action: document.querySelector('.repair-card')?.innerText })",
    (value) => value?.phase?.includes('执行修复') && value.selected?.includes('电池管理') && value.action?.includes('可维修训练电池包'),
    'the BMS diagnosis selects the physical battery-pack control board repair workflow',
  );
  await click('.repair-card button.primary-button', 'isolate the battery pack before removing the BMS control board', '拆下并检查病因部件');
  await waitFor(
    "document.querySelector('.missing-part-notice')?.innerText ?? ''",
    (value) => value.includes('电池管理'),
    'the BMS control board leaves a visible part placeholder in the laptop scene',
  );
  await click('.repair-card button.primary-button', 'replace the matched training BMS board and preserve its safety protection', '完成维护并装回');
  await waitFor("document.querySelector('.phase-tag')?.textContent.trim() ?? ''", (value) => value.includes('运行复测'), 'the repaired laptop enters fixed-load battery retesting');
  await click('.primary-button', 'retest the same unplugged game load with the same healthy battery pack', '开始复测');
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), result: document.querySelector('.result-card')?.innerText ?? document.querySelector('.completion-card')?.innerText ?? document.body.innerText.slice(-1600) })",
    (value) => value?.caseId?.includes('PC-130') && value.phase?.includes('诊断完成') && /119\.7|120 FPS/.test(value.result ?? ''),
    'the repaired BMS passes the same unplugged game workload',
  );
  const bmsReport = await waitForClinicReport('PC-130', 'the BMS board repair report is saved');
  assert.equal(bmsReport.parts.find((part) => part.condition === 'root')?.id, 'batteryManagement', 'the report must identify the BMS control board as the hardware root');
  assert.equal(bmsReport.parts.find((part) => part.id === 'battery')?.condition, 'normal', 'the BMS repair must preserve the healthy battery cells');
  assert.equal(bmsReport.parts.find((part) => part.id === 'adapter')?.condition, 'normal', 'the BMS repair must preserve the healthy but disconnected adapter');
  assert.equal(bmsReport.metrics.before.batteryManagementCapacityPercent, 25, 'the report must preserve the original BMS discharge limit');
  assert.equal(bmsReport.metrics.after.batteryManagementCapacityPercent, 100, 'the report must preserve restored BMS authorization');
  assert.equal(bmsReport.metrics.before.batteryRuntimeMinutes, 8.8, 'the report must save the constrained battery runtime');
  assert.equal(bmsReport.metrics.after.batteryRuntimeMinutes, 35, 'the report must save the repaired battery runtime');
  assert.equal(bmsReport.metrics.before.fps, 65.2, 'the report must save the fixed unplugged performance baseline');
  assert.equal(bmsReport.metrics.after.fps, 119.7, 'the report must save same-load performance after BMS service');
  assert.ok(bmsReport.wrongGuesses >= 1, 'the report must retain the rejected battery-cell diagnosis');
  checks.push('PC-130 repairs the BMS board, preserves healthy cells and adapter, and records discharge/FPS/runtime evidence');
  }

  if (!['PC-129', 'PC-130', 'PC-132', 'PC-133', 'PC-134', 'PC-135', 'PC-136', 'PC-137', 'PC-138', 'PC-139', 'PC-140', 'PC-141', 'PC-142', 'PC-143', 'PC-144', 'PC-145', 'PC-146', 'PC-161'].includes(focusedCaseId)) {
  await click('.clinic-domain-filter', 'open the desktop water-cooling hardware cases', '硬件');
  await evaluate(`(() => { const picker = document.querySelector('#case-picker'); picker.value = 'PC-131'; picker.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), reading: document.querySelector('.scene-focus-card')?.innerText })",
    (value) => value?.caseId?.includes('PC-131') && value.phase?.includes('扫描设备') && value.reading?.includes('水冷泵'),
    'the 3D water-cooling case opens with a selectable pump and independent coolant-flow telemetry',
  );
  await click('.action-card button.primary-button', 'scan the pump, radiator fan, cooling loop, CPU temperature, and sustained-load telemetry', '完成扫描');
  await click('.choice-block .choice-button', 'reject replacing the radiator fan that already spins at 2000 RPM', '冷排风扇转速不足');
  const pumpWrongDiagnosis = await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), notice: document.querySelector('.notice-box')?.textContent.trim() })",
    (value) => value?.phase?.includes('定位病根') && value.notice?.includes('2000 RPM') && value.notice.includes('540 RPM') && value.notice.includes('18%'),
    'diagnostic feedback distinguishes normal fan airflow from the stalled coolant circuit',
  );
  assert.match(pumpWrongDiagnosis.notice, /流量/);
  await click('.choice-block .choice-button', 'identify the water-pump circulation failure', '水冷泵循环不足');
  await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), selected: document.querySelector('.scene-focus-card strong')?.textContent.trim(), action: document.querySelector('.repair-card')?.innerText })",
    (value) => value?.phase?.includes('执行修复') && value.selected?.includes('水冷泵') && value.action?.includes('水冷泵'),
    'the correct diagnosis selects the pump as the single removable hardware root',
  );
  await click('.repair-card button.primary-button', 'power down and remove the matched water pump while retaining the healthy radiator and fan', '拆下并检查病因部件');
  await waitFor(
    "document.querySelector('.missing-part-notice')?.innerText ?? ''",
    (value) => value.includes('水冷泵'),
    'the removed pump leaves a visible placeholder in the 3D repair scene',
  );
  await click('.repair-card button.primary-button', 'install the matched training pump, purge air, and restore liquid circulation', '完成维护并装回');
  await waitFor("document.querySelector('.phase-tag')?.textContent.trim() ?? ''", (value) => value.includes('运行复测'), 'the pump replacement advances to fixed-load thermal retesting');
  await click('.primary-button', 'retest the same sustained game load without replacing the healthy fan or radiator', '开始复测');
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), result: document.querySelector('.result-card')?.innerText ?? document.querySelector('.completion-card')?.innerText ?? document.body.innerText.slice(-1600) })",
    (value) => value?.caseId?.includes('PC-131') && value.phase?.includes('诊断完成') && /119\.7|120 FPS/.test(value.result ?? ''),
    'the replacement pump restores coolant flow and passes the same-load FPS goal',
  );
  const pumpReport = await waitForClinicReport('PC-131', 'the water-pump repair report is saved with before/after telemetry');
  assert.equal(pumpReport.parts.find((part) => part.condition === 'root')?.id, 'waterPump', 'the report must identify the pump as the hardware root');
  assert.equal(pumpReport.parts.find((part) => part.id === 'fan')?.condition, 'normal', 'the pump repair must retain the healthy radiator fan');
  assert.equal(pumpReport.parts.find((part) => part.id === 'cooling')?.condition, 'normal', 'the pump repair must retain the healthy radiator and thermal interface');
  assert.equal(pumpReport.metrics.before.fanRpm, 2000, 'the report must preserve the normal fan speed before service');
  assert.equal(pumpReport.metrics.after.fanRpm, 2000, 'the report must preserve the same fan speed after pump service');
  assert.equal(pumpReport.metrics.before.waterPumpRpm, 540, 'the report must preserve the under-speed pump reading');
  assert.equal(pumpReport.metrics.after.waterPumpRpm, 3000, 'the report must preserve restored pump speed');
  assert.equal(pumpReport.metrics.before.coolantFlowPercent, 18, 'the report must preserve restricted coolant flow');
  assert.equal(pumpReport.metrics.after.coolantFlowPercent, 100, 'the report must preserve restored coolant flow');
  assert.equal(pumpReport.metrics.before.fps, 83, 'the report must preserve the fixed-load baseline FPS');
  assert.equal(pumpReport.metrics.after.fps, 119.7, 'the report must preserve the repaired fixed-load FPS');
  assert.ok(pumpReport.wrongGuesses >= 1, 'the report must retain the rejected fan diagnosis');
  checks.push('PC-131 repairs the water pump, rejects the healthy fan diagnosis, preserves the radiator, and records flow/thermal/FPS telemetry');
  }

  if (focusedCaseId === 'PC-133') {
  await click('.clinic-domain-filter', 'open the CPU heat-pipe transfer case', '硬件');
  await evaluate(`(() => { const picker = document.querySelector('#case-picker'); picker.value = 'PC-133'; picker.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), reading: document.querySelector('.scene-focus-card')?.innerText })",
    (value) => value?.caseId?.includes('PC-133') && value.phase?.includes('扫描设备') && value.reading?.includes('热管传热效率') && value.reading.includes('15%'),
    'the clinic presents low heat-pipe transfer beside the interactive CPU cooler',
  );
  await devtools.command('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await waitFor('document.documentElement.clientWidth', (width) => width === 390, 'PC-133 enters its mobile layout before scanning');
  const initialViewport = await evaluate("({ width: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth, canvas: Boolean(document.querySelector('.scene-object canvas')) })");
  assert.equal(initialViewport.width, 390, 'PC-133 must exercise the actual 390 px mobile layout');
  assert.ok(initialViewport.scrollWidth <= initialViewport.width, 'PC-133 scan must not overflow at 390 px');
  assert.equal(initialViewport.canvas, true, 'the responsive clinic scene must retain its interactive 2.5D canvas');
  await click('.action-card button.primary-button', 'scan CPU thermal path and fan telemetry', '完成扫描');
  await click('.choice-block .choice-button', 'reject the healthy fan diagnosis', '散热风扇');
  const heatPipeWrongDiagnosis = await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), notice: document.querySelector('.notice-box')?.textContent.trim() })",
    (value) => value?.phase?.includes('定位病根') && value.notice?.includes('2,000 RPM') && value.notice.includes('热管'),
    'diagnostic feedback separates normal fan airflow from failed heat transfer',
  );
  assert.match(heatPipeWrongDiagnosis.notice, /风扇.*正常|风扇保持/);
  await click('.choice-block .choice-button', 'diagnose the heat-pipe transfer fault', '处理器散热热管');
  await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), selected: document.querySelector('.scene-focus-card strong')?.textContent.trim(), action: document.querySelector('.repair-card')?.innerText })",
    (value) => value?.phase?.includes('执行修复') && value.selected?.includes('热管') && value.action?.includes('热管'),
    'the correct diagnosis selects the heat pipe for physical inspection',
  );
  await click('.repair-card button.primary-button', 'power down and remove the faulty heat-pipe assembly', '拆下并检查病因部件');
  await waitFor('document.querySelector(\'.missing-part-notice\')?.innerText ?? \'\'', (value) => value.includes('热管'), 'the repair scene shows the cooler with its heat pipe removed');
  await devtools.command('Emulation.setDeviceMetricsOverride', { width: 320, height: 844, deviceScaleFactor: 1, mobile: true });
  const repairViewport = await evaluate("(() => { const root = document.documentElement; const button = [...document.querySelectorAll('.repair-card button.primary-button')].find((item) => item.textContent.includes('完成维护并装回')); const bounds = button?.getBoundingClientRect(); return { width: root.clientWidth, scrollWidth: root.scrollWidth, button: bounds ? { left: bounds.left, right: bounds.right, height: bounds.height } : null }; })()");
  assert.equal(repairViewport.width, 320, 'PC-133 repair must exercise the actual 320 px mobile layout');
  assert.ok(repairViewport.scrollWidth <= repairViewport.width, 'PC-133 repair must not overflow at 320 px');
  assert.ok(repairViewport.button && repairViewport.button.left >= -1 && repairViewport.button.right <= 321 && repairViewport.button.height >= 44,
    'PC-133 repair control must fit the 320 px layout and keep a 44 px touch target');
  await click('.repair-card button.primary-button', 'install and evenly secure the replacement heat pipe', '完成维护并装回');
  await waitFor("document.querySelector('.phase-tag')?.textContent.trim() ?? ''", (value) => value.includes('运行复测'), 'the repaired thermal path advances to fixed-load retesting');
  await devtools.command('Emulation.setDeviceMetricsOverride', { width: 1440, height: 960, deviceScaleFactor: 1, mobile: false });
  await click('.primary-button', 'retest the same sustained game workload', '开始复测');
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), result: document.querySelector('.result-card')?.innerText ?? document.querySelector('.completion-card')?.innerText ?? document.body.innerText.slice(-1600) })",
    (value) => value?.caseId?.includes('PC-133') && value.phase?.includes('诊断完成') && /119\.6|120 FPS/.test(value.result ?? ''),
    'the replacement heat pipe restores the same-load FPS goal',
  );
  const heatPipeReport = await waitForClinicReport('PC-133', 'the heat-pipe repair report stores before/after thermal telemetry');
  await evaluate("document.querySelector('.clinic-record-replay summary')?.click(); true");
  const visibleHeatPipeReport = await waitFor("document.querySelector('.clinic-case-record')?.innerText ?? ''", (text) => text.includes('热管传热效率'), 'the player can expand the saved heat-pipe before/after telemetry');
  assert.ok(visibleHeatPipeReport.includes('15%') && visibleHeatPipeReport.includes('100%') && visibleHeatPipeReport.includes('110.4°C') && visibleHeatPipeReport.includes('50.6°C'),
    'the expanded report must visibly explain heat transfer and CPU temperature recovery');
  assert.equal(heatPipeReport.parts.find((part) => part.condition === 'root')?.id, 'heatPipe', 'the report must identify the heat pipe as root');
  assert.equal(heatPipeReport.parts.find((part) => part.id === 'cpu')?.condition, 'complication', 'the report must distinguish thermal throttling from a failed CPU');
  assert.equal(heatPipeReport.parts.find((part) => part.id === 'fan')?.condition, 'normal', 'the report must preserve the healthy fan');
  assert.equal(heatPipeReport.parts.find((part) => part.id === 'cooling')?.condition, 'normal', 'the report must preserve the rest of the cooler');
  assert.equal(heatPipeReport.metrics.before.heatPipeTransferEfficiencyPercent, 15, 'the report must save the low heat-pipe transfer efficiency');
  assert.equal(heatPipeReport.metrics.after.heatPipeTransferEfficiencyPercent, 100, 'the report must save restored heat-pipe transfer efficiency');
  assert.equal(heatPipeReport.metrics.before.fanRpm, 2000, 'the report must preserve healthy fan RPM before repair');
  assert.equal(heatPipeReport.metrics.after.fanRpm, 2000, 'the report must prove fan RPM did not change after repair');
  assert.equal(heatPipeReport.metrics.before.fps, 46.6, 'the report must save the seeded thermal-throttle FPS');
  assert.equal(heatPipeReport.metrics.after.fps, 119.6, 'the report must save the same-load repaired FPS');
  assert.ok(heatPipeReport.wrongGuesses >= 1, 'the report must preserve the rejected fan diagnosis');
  checks.push('PC-133 replaces only the failed heat-pipe assembly, rejects a healthy-fan diagnosis, and records thermal/FPS telemetry');
  }

  if (focusedCaseId === 'PC-134') {
  await click('.clinic-domain-filter', 'open the DIMM channel training case', '硬件');
  await evaluate(`(() => { const picker = document.querySelector('#case-picker'); picker.value = 'PC-134'; picker.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), reading: document.querySelector('.scene-focus-card')?.innerText, canvas: Boolean(document.querySelector('.scene-object canvas')) })",
    (value) => value?.caseId?.includes('PC-134') && value.phase?.includes('扫描设备') && value.reading?.includes('内存通道 1') && value.reading.includes('24/36 GB/s') && value.canvas,
    'the clinic presents a 32 GB system with a bandwidth-limited DIMM channel beside the interactive motherboard',
  );
  await click('.action-card button.primary-button', 'scan capacity, bandwidth, channel training and healthy CPU/GPU readings', '完成扫描');
  await click('.choice-block .choice-button', 'reject an unnecessary memory-capacity replacement', '内存容量或模块');
  const dimmWrongDiagnosis = await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), notice: document.querySelector('.notice-box')?.textContent.trim() })",
    (value) => value?.phase?.includes('定位病根') && value.notice?.includes('32 GB') && value.notice.includes('37.5%') && value.notice.includes('通道'),
    'diagnostic feedback separates healthy capacity from the under-trained channel',
  );
  assert.match(dimmWrongDiagnosis.notice, /没有换页|容量/);
  await click('.choice-block .choice-button', 'diagnose the DIMM slot and channel-training path', 'DIMM 插槽与内存通道');
  await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), selected: document.querySelector('.scene-focus-card strong')?.textContent.trim(), action: document.querySelector('.repair-card')?.innerText })",
    (value) => value?.phase?.includes('执行修复') && value.selected?.includes('DIMM') && value.action?.includes('DIMM'),
    'the correct diagnosis selects the DIMM channel path for physical service',
  );
  await click('.repair-card button.primary-button', 'power down and remove the DIMMs for slot inspection', '拆下并检查病因部件');
  await waitFor('document.querySelector(\'.missing-part-notice\')?.innerText ?? \'\'', (value) => value.includes('DIMM'), 'the repair scene shows a DIMM slot service placeholder');
  await click('.repair-card button.primary-button', 'reseat the modules in the recommended A2/B2 channel positions', '完成维护并装回');
  await waitFor("document.querySelector('.phase-tag')?.textContent.trim() ?? ''", (value) => value.includes('运行复测'), 'the restored channel training advances to fixed-load retesting');
  await click('.primary-button', 'retest the same game workload without changing memory capacity', '开始复测');
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), result: document.querySelector('.result-card')?.innerText ?? document.querySelector('.completion-card')?.innerText ?? document.body.innerText.slice(-1600) })",
    (value) => value?.caseId?.includes('PC-134') && value.phase?.includes('诊断完成') && /121\.1|120 FPS/.test(value.result ?? ''),
    'dual-channel training restores same-load performance above the target',
  );
  const dimmReport = await waitForClinicReport('PC-134', 'the DIMM channel repair report saves before/after bandwidth and FPS');
  assert.equal(dimmReport.parts.find((part) => part.condition === 'root')?.id, 'dimmChannel', 'the report must identify the DIMM channel path as root');
  assert.equal(dimmReport.parts.find((part) => part.id === 'memory')?.condition, 'normal', 'the report must preserve healthy RAM modules and capacity');
  assert.equal(dimmReport.metrics.before.memoryUtilization, 37.5, 'the report must prove capacity was not exhausted');
  assert.equal(dimmReport.metrics.after.memoryUtilization, 37.5, 'the repair must not change capacity or working set');
  assert.equal(dimmReport.metrics.before.memoryChannelCount, 1, 'the report must save single-channel training');
  assert.equal(dimmReport.metrics.after.memoryChannelCount, 2, 'the report must save restored dual-channel training');
  assert.equal(dimmReport.metrics.before.memoryBandwidthCapacityGbps, 24, 'the report must save the constrained bandwidth');
  assert.equal(dimmReport.metrics.after.memoryBandwidthCapacityGbps, 48, 'the report must save restored bandwidth');
  assert.equal(dimmReport.metrics.before.memoryBandwidthDemandGbps, dimmReport.metrics.after.memoryBandwidthDemandGbps, 'the report must preserve the same workload demand');
  assert.equal(dimmReport.metrics.before.fps, 80.7, 'the report must save the fixed-seed constrained FPS');
  assert.equal(dimmReport.metrics.after.fps, 121.1, 'the report must save the fixed-seed repaired FPS');
  assert.ok(dimmReport.wrongGuesses >= 1, 'the report must retain the rejected capacity diagnosis');
  checks.push('PC-134 rejects a healthy-memory capacity diagnosis, restores DIMM dual-channel training, and records same-load bandwidth/FPS telemetry');
  }

  if (focusedCaseId === 'PC-135') {
  await click('.clinic-domain-filter', 'open the radiator fin dust blockage case', '硬件');
  await evaluate(`(() => { const picker = document.querySelector('#case-picker'); picker.value = 'PC-135'; picker.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), reading: document.querySelector('.scene-focus-card')?.innerText, canvas: Boolean(document.querySelector('.scene-object canvas')) })",
    (value) => value?.caseId?.includes('PC-135') && value.phase?.includes('扫描设备') && value.reading?.includes('鳍片换热效率 15%') && value.reading.includes('2000 RPM') && value.canvas,
    'the clinic presents dust-blocked radiator fins beside the interactive cooler assembly',
  );
  await click('.action-card button.primary-button', 'scan fin efficiency, fan speed, heat-pipe transfer and CPU temperature', '完成扫描');
  await click('.choice-block .choice-button', 'reject replacing the healthy cooling fan', '散热风扇');
  const finWrongDiagnosis = await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), notice: document.querySelector('.notice-box')?.textContent.trim() })",
    (value) => value?.phase?.includes('定位病根') && /2,?000 RPM/.test(value.notice ?? '') && value.notice.includes('鳍片'),
    'diagnostic feedback separates normal fan speed from blocked heat-exchange fins',
  );
  assert.match(finWrongDiagnosis.notice, /风扇转动不等于|鳍片/);
  await click('.choice-block .choice-button', 'diagnose the dust-blocked radiator fins and filter', '散热鳍片与防尘网');
  await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), selected: document.querySelector('.scene-focus-card strong')?.textContent.trim(), action: document.querySelector('.repair-card')?.innerText })",
    (value) => value?.phase?.includes('执行修复') && value.selected?.includes('鳍片') && value.action?.includes('清洁散热鳍片并恢复气流'),
    'the correct diagnosis opens the physical radiator-cleaning workflow',
  );
  await click('.repair-card button.primary-button', 'power down and remove the cooler for fin and dust-filter cleaning', '拆下并检查病因部件');
  await waitFor('document.querySelector(\'.missing-part-notice\')?.innerText ?? \'\'', (value) => value.includes('鳍片'), 'the repair scene shows the radiator service placeholder');
  await click('.repair-card button.primary-button', 'clean the fins while preserving the original fan curve and heat pipe', '完成维护并装回');
  await waitFor("document.querySelector('.phase-tag')?.textContent.trim() ?? ''", (value) => value.includes('运行复测'), 'the restored heat-exchange path advances to fixed-load retesting');
  await click('.primary-button', 'retest the same sustained game workload at unchanged fan speed', '开始复测');
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), result: document.querySelector('.result-card')?.innerText ?? document.querySelector('.completion-card')?.innerText ?? document.body.innerText.slice(-1600) })",
    (value) => value?.caseId?.includes('PC-135') && value.phase?.includes('诊断完成') && /121\.3|120 FPS/.test(value.result ?? ''),
    'cleaned fins restore same-load performance above the target without changing fan speed',
  );
  const radiatorReport = await waitForClinicReport('PC-135', 'the radiator fin cleaning report saves thermal efficiency and FPS telemetry');
  assert.equal(radiatorReport.parts.find((part) => part.condition === 'root')?.id, 'radiatorFins', 'the report must identify the radiator fins as root');
  assert.equal(radiatorReport.parts.find((part) => part.id === 'fan')?.condition, 'normal', 'the report must preserve the healthy fan');
  assert.equal(radiatorReport.parts.find((part) => part.id === 'heatPipe')?.condition, 'normal', 'the report must preserve the healthy heat pipe');
  assert.equal(radiatorReport.metrics.before.heatsinkEfficiencyPercent, 15, 'the report must save low radiator heat-exchange efficiency');
  assert.equal(radiatorReport.metrics.after.heatsinkEfficiencyPercent, 100, 'the report must save restored radiator heat-exchange efficiency');
  assert.equal(radiatorReport.metrics.before.fanRpm, 2000, 'the report must save the unchanged fan speed before repair');
  assert.equal(radiatorReport.metrics.after.fanRpm, 2000, 'the report must prove fan speed did not change after repair');
  assert.equal(radiatorReport.metrics.before.fps, 47.3, 'the report must save the fixed-seed dusty-fin FPS');
  assert.equal(radiatorReport.metrics.after.fps, 121.3, 'the report must save same-load FPS after cleaning');
  assert.equal(radiatorReport.metrics.before.cpuTemperature, 110.4, 'the report must save the pre-repair thermal limit');
  assert.equal(radiatorReport.metrics.after.cpuTemperature, 50.6, 'the report must save the post-repair CPU temperature');
  assert.ok(radiatorReport.wrongGuesses >= 1, 'the report must retain the rejected healthy-fan diagnosis');
  checks.push('PC-135 rejects a healthy-fan diagnosis, cleans only blocked fins, and records same-load thermal/FPS telemetry');
  }

  if (focusedCaseId === 'PC-136') {
  await click('.clinic-domain-filter', 'open the case intake-filter blockage mission', '硬件');
  await evaluate(`(() => { const picker = document.querySelector('#case-picker'); picker.value = 'PC-136'; picker.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), reading: document.querySelector('.scene-focus-card')?.innerText, canvas: Boolean(document.querySelector('.scene-object canvas')) })",
    (value) => value?.caseId?.includes('PC-136') && value.phase?.includes('扫描设备') && value.reading?.includes('机箱进风量 15%') && value.reading.includes('鳍片换热 100%') && value.reading.includes('2000 RPM') && value.canvas,
    'the clinic presents a blocked intake filter alongside healthy fins and a running fan in the 3D case scene',
  );
  await click('.action-card button.primary-button', 'scan filter airflow, fan RPM, fin exchange, heat-pipe transfer and CPU telemetry', '完成扫描');
  await click('.choice-block .choice-button', 'reject replacing the healthy cooling fan', '散热风扇');
  const intakeWrongDiagnosis = await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), notice: document.querySelector('.notice-box')?.textContent.trim() })",
    (value) => value?.phase?.includes('定位病根') && /2,?000 RPM/.test(value.notice ?? '') && /进气量|滤网/.test(value.notice ?? ''),
    'diagnostic feedback separates normal fan RPM from the clogged upstream filter',
  );
  assert.match(intakeWrongDiagnosis.notice, /风扇.*正常|进气量/);
  await click('.choice-block .choice-button', 'diagnose the clogged case intake filter', '机箱进风防尘网');
  await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), selected: document.querySelector('.scene-focus-card strong')?.textContent.trim(), action: document.querySelector('.repair-card')?.innerText })",
    (value) => value?.phase?.includes('执行修复') && value.selected?.includes('防尘网') && value.action?.includes('清洁并晾干机箱进风滤网'),
    'the correct diagnosis opens a distinct removable-filter cleaning workflow',
  );
  await click('.repair-card button.primary-button', 'power down and remove the blocked front intake filter', '拆下并检查病因部件');
  await waitFor('document.querySelector(\'.missing-part-notice\')?.innerText ?? \'\'', (value) => value.includes('防尘网'), 'the 3D repair scene exposes the removed-filter placeholder');
  const intakeCheckpoint = await waitForClinicCheckpoint(
    (checkpoint) => checkpoint?.caseId === 'PC-136' && checkpoint.phase === 'repair' && checkpoint.selected === 'dustFilter' && checkpoint.partRemoved && checkpoint.wrongGuesses === 1,
    'the intake-filter repair, selected part, removal state and wrong diagnosis are checkpointed',
  );
  await devtools.command('Page.reload', { ignoreCache: true });
  await waitFor(
    "Boolean(document.querySelector('nav.game-mode-nav button[aria-controls=\"game-mode-overflow\"]:not(:disabled)'))",
    Boolean,
    'the game shell reopens during the intake-filter repair',
    60_000,
  );
  const intakeRestored = await waitFor(
    "(async () => { const db = await new Promise((resolve, reject) => { const request = indexedDB.open('pc-world'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); }); const saved = await new Promise((resolve, reject) => { const request = db.transaction('player-progress', 'readonly').objectStore('player-progress').get('local-player'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); }); db.close(); const checkpoint = saved?.clinicCheckpoint; return { caseId: document.querySelector('.case-id')?.textContent.trim(), status: document.querySelector('.clinic-save-status')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), missing: document.querySelector('.missing-part-notice')?.textContent.trim(), selected: document.querySelector('.scene-focus-card strong')?.textContent.trim(), storedCheckpoint: checkpoint ? { caseId: checkpoint.gameCase?.id, phase: checkpoint.phase, selected: checkpoint.selected, partRemoved: checkpoint.partRemoved, wrongGuesses: checkpoint.wrongGuesses } : null }; })()",
    (value) => value?.caseId?.includes('PC-136') && value.status?.includes('已恢复未结案病例') && value.phase?.includes('执行修复') && value.missing?.includes('防尘网') && value.selected?.includes('防尘网'),
    'refresh restores the exact incomplete intake-filter repair and missing-part state',
  );
  assert.ok(intakeRestored);
  assert.deepEqual(await readClinicCheckpoint(), intakeCheckpoint, 'refresh must restore the exact PC-136 intake-filter checkpoint');
  await click('.repair-card button.primary-button', 'clean and fully dry the removable filter, then reinstall it', '完成维护并装回');
  await waitFor("document.querySelector('.phase-tag')?.textContent.trim() ?? ''", (value) => value.includes('运行复测'), 'the cleaned filter advances to same-load retesting');
  await click('.primary-button', 'retest the original sustained game workload without changing fan speed or radiator parts', '开始复测');
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), result: document.querySelector('.result-card')?.innerText ?? document.querySelector('.completion-card')?.innerText ?? document.body.innerText.slice(-1600) })",
    (value) => value?.caseId?.includes('PC-136') && value.phase?.includes('诊断完成') && /119\.7|120 FPS/.test(value.result ?? ''),
    'restored intake airflow passes the same-load FPS target without replacing healthy cooling components',
  );
  const intakeReport = await waitForClinicReport('PC-136', 'the intake-filter repair report saves airflow and thermal telemetry');
  assert.equal(intakeReport.parts.find((part) => part.condition === 'root')?.id, 'dustFilter', 'the report must identify the filter as the root cause');
  assert.equal(intakeReport.parts.find((part) => part.id === 'radiatorFins')?.condition, 'normal', 'the repair must preserve healthy radiator fins');
  assert.equal(intakeReport.parts.find((part) => part.id === 'fan')?.condition, 'normal', 'the repair must preserve the healthy fan');
  assert.equal(intakeReport.metrics.before.intakeAirflowEfficiencyPercent, 15, 'the report must save restricted intake airflow');
  assert.equal(intakeReport.metrics.after.intakeAirflowEfficiencyPercent, 100, 'the report must save restored intake airflow');
  assert.equal(intakeReport.metrics.before.heatsinkEfficiencyPercent, 100, 'the report must prove radiator fin efficiency was already healthy');
  assert.equal(intakeReport.metrics.after.heatsinkEfficiencyPercent, 100, 'the repair must not change radiator fin efficiency');
  assert.equal(intakeReport.metrics.before.fanRpm, 2000, 'the report must save the original fan speed');
  assert.equal(intakeReport.metrics.after.fanRpm, 2000, 'the report must prove fan speed did not change');
  assert.equal(intakeReport.metrics.before.fps, 46.7, 'the report must save the fixed-seed restricted-airflow FPS');
  assert.equal(intakeReport.metrics.after.fps, 119.7, 'the report must save same-load FPS after filter service');
  assert.equal(intakeReport.metrics.before.cpuTemperature, 110.4, 'the report must save the pre-repair thermal limit');
  assert.equal(intakeReport.metrics.after.cpuTemperature, 50.6, 'the report must save the post-repair CPU temperature');
  assert.ok(intakeReport.wrongGuesses >= 1, 'the report must preserve the rejected healthy-fan diagnosis');
  checks.push('PC-136 rejects a healthy-fan diagnosis, physically services only the intake filter, restores from a mid-repair refresh, and records same-load airflow/thermal/FPS telemetry');
  }

  if (focusedCaseId === 'PC-137') {
  await click('.clinic-domain-filter', 'open the USB-C display-dock bandwidth mission', '硬件');
  await evaluate(`(() => { const picker = document.querySelector('#case-picker'); picker.value = 'PC-137'; picker.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), reading: document.querySelector('.scene-focus-card')?.innerText, canvas: Boolean(document.querySelector('.scene-object canvas')) })",
    (value) => value?.caseId?.includes('PC-137') && value.phase?.includes('扫描设备') && value.reading?.includes('扩展坞输出上限 60 Hz') && value.reading.includes('视频线 144 Hz') && value.canvas,
    'the 3D clinic scene exposes the dock cap separately from the healthy cable and GPU',
  );
  await click('.action-card button.primary-button', 'scan dock model, cable capacity, monitor mode, GPU rendering and direct-connect evidence', '完成扫描');
  await click('.choice-block .choice-button', 'reject replacing the healthy display cable', '视频线带宽不足');
  await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), notice: document.querySelector('.notice-box')?.textContent.trim() })",
    (value) => value?.phase?.includes('定位病根') && value.notice?.includes('扩展坞') && value.notice.includes('144 Hz'),
    'wrong-diagnosis feedback identifies the dock while preserving the adequate cable control',
  );
  await click('.choice-block .choice-button', 'diagnose the USB-C dock display-path limit', 'USB-C 扩展坞显示通道上限不足');
  await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), selected: document.querySelector('.scene-focus-card strong')?.textContent.trim(), action: document.querySelector('.repair-card')?.innerText })",
    (value) => value?.phase?.includes('执行修复') && value.selected?.includes('扩展坞') && value.action?.includes('更换支持目标显示模式的 USB-C 扩展坞'),
    'the correct diagnosis opens the dock replacement workflow',
  );
  await click('.repair-card button.primary-button', 'remove the dock whose modeled output mode is limited to 60 Hz', '拆下并检查病因部件');
  await waitFor('document.querySelector(\'.missing-part-notice\')?.innerText ?? \'\'', (value) => value.includes('显示扩展坞'), 'the 3D bench exposes the removed dock placeholder');
  const dockCheckpoint = await waitForClinicCheckpoint(
    (checkpoint) => checkpoint?.caseId === 'PC-137' && checkpoint.phase === 'repair' && checkpoint.selected === 'displayDock' && checkpoint.partRemoved && checkpoint.wrongGuesses === 1,
    'the dock diagnosis, rejected cable guess, and removed part are checkpointed',
  );
  await devtools.command('Page.reload', { ignoreCache: true });
  await waitFor(
    "Boolean(document.querySelector('nav.game-mode-nav button[aria-controls=\"game-mode-overflow\"]:not(:disabled)'))",
    Boolean,
    'the game shell reopens during the dock repair',
    60_000,
  );
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), status: document.querySelector('.clinic-save-status')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), missing: document.querySelector('.missing-part-notice')?.textContent.trim(), selected: document.querySelector('.scene-focus-card strong')?.textContent.trim() })",
    (value) => value?.caseId?.includes('PC-137') && value.status?.includes('已恢复未结案病例') && value.phase?.includes('执行修复') && value.missing?.includes('显示扩展坞') && value.selected?.includes('扩展坞'),
    'refresh restores the exact incomplete dock repair and missing-part state',
  );
  assert.deepEqual(await readClinicCheckpoint(), dockCheckpoint, 'refresh must restore the exact PC-137 display-dock checkpoint');
  await click('.repair-card button.primary-button', 'install a dock rated for the selected display resolution and refresh mode', '完成维护并装回');
  await waitFor("document.querySelector('.phase-tag')?.textContent.trim() ?? ''", (value) => value.includes('运行复测'), 'the replacement dock advances to same-load retesting');
  await click('.primary-button', 'retest rendered FPS and display output separately with the same workload', '开始复测');
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), result: document.querySelector('.result-card')?.innerText ?? document.querySelector('.completion-card')?.innerText ?? document.body.innerText.slice(-1600) })",
    (value) => value?.caseId?.includes('PC-137') && value.phase?.includes('诊断完成') && /144 Hz/.test(value.result ?? ''),
    'the replacement dock restores the screen mode while leaving rendered FPS unchanged',
  );
  const dockReport = await waitForClinicReport('PC-137', 'the dock repair report saves link capacity and output telemetry');
  assert.equal(dockReport.parts.find((part) => part.condition === 'root')?.id, 'displayDock', 'the report must identify the display dock as the root cause');
  assert.equal(dockReport.parts.find((part) => part.id === 'displayCable')?.condition, 'normal', 'the report must preserve the healthy video cable');
  assert.equal(dockReport.parts.find((part) => part.id === 'display')?.condition, 'normal', 'the report must preserve the healthy display');
  assert.equal(dockReport.metrics.before.displayDockMaxRefreshHz, 60, 'the report must save the original dock output limit');
  assert.equal(dockReport.metrics.after.displayDockMaxRefreshHz, 144, 'the report must save the replacement dock capacity');
  assert.equal(dockReport.metrics.before.displayRefreshHz, 60, 'the report must save the original output refresh');
  assert.equal(dockReport.metrics.after.displayRefreshHz, 144, 'the report must save restored output refresh');
  assert.equal(dockReport.metrics.before.fps, dockReport.metrics.after.fps, 'the report must prove GPU-render FPS did not change');
  assert.ok(dockReport.wrongGuesses >= 1, 'the report must preserve the rejected cable diagnosis');
  checks.push('PC-137 separates dock output capacity from cable bandwidth, survives mid-repair refresh, and saves same-load display/GPU telemetry');
  }

  if (focusedCaseId === 'PC-138') {
  await click('.clinic-domain-filter', 'open the laptop internal eDP cable case', '硬件');
  await evaluate(`(() => { const picker = document.querySelector('#case-picker'); picker.value = 'PC-138'; picker.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), reading: document.querySelector('.scene-focus-card')?.innerText, canvas: Boolean(document.querySelector('.scene-object canvas')) })",
    (value) => value?.caseId?.includes('PC-138') && value.phase?.includes('扫描设备') && value.reading?.includes('内屏 eDP 排线能力 60 Hz') && /GPU 120(?:\.2)? FPS/.test(value.reading) && value.canvas,
    'the laptop 3D scene separates its internal eDP path, panel mode and GPU frame rate',
  );
  await click('.action-card button.primary-button', 'scan the internal panel, eDP path, external display and GPU readings', '完成扫描');
  await click('.choice-block .choice-button', 'reject the healthy external DP or HDMI cable', '外接视频线带宽不足');
  const externalCableWrongDiagnosis = await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), notice: document.querySelector('.notice-box')?.textContent.trim() })",
    (value) => value?.phase?.includes('定位病根') && value.notice?.includes('不在内屏信号路径') && value.notice.includes('eDP 排线'),
    'wrong-diagnosis feedback explains that an external cable cannot limit the laptop internal panel',
  );
  assert.match(externalCableWrongDiagnosis.notice, /外接 DP\/HDMI 线不在内屏信号路径/);
  await click('.choice-block .choice-button', 'diagnose the laptop internal display eDP channel limit', '笔记本内屏 eDP 排线通道受限');
  await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), selected: document.querySelector('.scene-focus-card strong')?.textContent.trim(), action: document.querySelector('.repair-card')?.innerText })",
    (value) => value?.phase?.includes('执行修复') && value.selected?.includes('eDP') && value.action?.includes('检查并复装笔记本 eDP 内屏排线'),
    'the correct diagnosis opens a battery-disconnected internal display cable service workflow',
  );
  await click('.repair-card button.primary-button', 'disconnect and remove the laptop eDP cable for inspection', '拆下并检查病因部件');
  await waitFor('document.querySelector(\'.missing-part-notice\')?.innerText ?? \'\'', (value) => value.includes('eDP'), 'the 3D laptop bench shows the removed eDP cable state');
  const edpCheckpoint = await waitForClinicCheckpoint(
    (checkpoint) => checkpoint?.caseId === 'PC-138' && checkpoint.phase === 'repair' && checkpoint.selected === 'displayPanelCable' && checkpoint.partRemoved && checkpoint.wrongGuesses === 1,
    'the eDP diagnosis, rejected external cable guess, and removed part are checkpointed',
  );
  await devtools.command('Page.reload', { ignoreCache: true });
  await waitFor(
    "Boolean(document.querySelector('nav.game-mode-nav button[aria-controls=\"game-mode-overflow\"]:not(:disabled)'))",
    Boolean,
    'the game shell reopens during the eDP cable repair',
    60_000,
  );
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), status: document.querySelector('.clinic-save-status')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), missing: document.querySelector('.missing-part-notice')?.textContent.trim(), selected: document.querySelector('.scene-focus-card strong')?.textContent.trim() })",
    (value) => value?.caseId?.includes('PC-138') && value.status?.includes('已恢复未结案病例') && value.phase?.includes('执行修复') && value.missing?.includes('eDP') && value.selected?.includes('eDP'),
    'refresh restores the exact incomplete eDP cable repair and removed-part state',
  );
  assert.deepEqual(await readClinicCheckpoint(), edpCheckpoint, 'refresh must restore the exact PC-138 eDP cable checkpoint');
  await click('.repair-card button.primary-button', 'inspect, reconnect and reinstall the laptop eDP cable', '完成维护并装回');
  await waitFor("document.querySelector('.phase-tag')?.textContent.trim() ?? ''", (value) => value.includes('运行复测'), 'the repaired eDP path advances to same-load retesting');
  await click('.primary-button', 'retest internal-panel refresh and GPU rendering separately', '开始复测');
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), result: document.querySelector('.result-card')?.innerText ?? document.querySelector('.completion-card')?.innerText ?? document.body.innerText.slice(-1600) })",
    (value) => value?.caseId?.includes('PC-138') && value.phase?.includes('诊断完成') && /144 Hz/.test(value.result ?? ''),
    'the repaired internal panel receives 144 Hz while GPU frame rate stays fixed',
  );
  const edpReport = await waitForClinicReport('PC-138', 'the eDP repair report saves link capacity and panel/GPU telemetry');
  assert.equal(edpReport.parts.find((part) => part.condition === 'root')?.id, 'displayPanelCable', 'the report must identify the internal eDP cable as the root cause');
  assert.equal(edpReport.parts.find((part) => part.id === 'display')?.condition, 'normal', 'the repair must preserve the healthy internal panel');
  assert.equal(edpReport.parts.find((part) => part.id === 'displayCable')?.condition, 'normal', 'the repair must preserve the independent external display cable');
  assert.equal(edpReport.metrics.before.displayCableMaxRefreshHz, 60, 'the report must save the original eDP path limit');
  assert.equal(edpReport.metrics.after.displayCableMaxRefreshHz, 144, 'the report must save the restored eDP path capacity');
  assert.equal(edpReport.metrics.before.displayRefreshHz, 60, 'the report must save the original internal panel mode');
  assert.equal(edpReport.metrics.after.displayRefreshHz, 144, 'the report must save the restored internal panel mode');
  assert.equal(edpReport.metrics.before.fps, edpReport.metrics.after.fps, 'the report must prove GPU-render FPS did not change');
  assert.ok(edpReport.wrongGuesses >= 1, 'the report must preserve the rejected external cable diagnosis');
  checks.push('PC-138 separates laptop eDP capacity from the healthy panel, external cable and GPU, survives mid-repair refresh, and saves same-load display/GPU telemetry');
  }

  if (focusedCaseId === 'PC-140') {
  await click('.clinic-domain-filter', 'open the SSD cooling hardware case', '硬件');
  await evaluate(`(() => { const picker = document.querySelector('#case-picker'); picker.value = 'PC-140'; picker.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), reading: document.querySelector('.scene-focus-card')?.innerText, metrics: [...document.querySelectorAll('.metric-card')].map((card) => card.innerText).join('\\n'), canvas: Boolean(document.querySelector('.scene-object canvas')) })",
    (value) => value?.caseId?.includes('PC-140') && value.phase?.includes('扫描设备') && value.reading?.includes('103.4°C') && value.metrics?.includes('SSD CONTROLLER') && value.metrics.includes('SSD THERMAL THROTTLE') && value.canvas,
    'the case exposes the M.2 heatsink mesh, 103.4 C controller telemetry and throttle HUD',
  );
  await click('.action-card button.primary-button', 'scan NVMe health, PCIe link, controller temperature and sustained-load telemetry', '完成扫描');
  await click('.choice-block .choice-button', 'reject replacing the healthy NVMe media', 'NVMe SSD 闪存介质已经损坏');
  await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), notice: document.querySelector('.notice-box')?.textContent.trim() })",
    (value) => value?.phase?.includes('定位病根') && value.notice?.includes('SMART 健康度 100%') && value.notice.includes('散热路径'),
    'wrong-diagnosis feedback preserves the healthy SSD and points at heat telemetry',
  );
  await click('.choice-block .choice-button', 'diagnose the poorly coupled M.2 heatsink and thermal pad', 'M.2 散热片/导热垫未与控制器贴合');
  await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), selected: document.querySelector('.scene-focus-card strong')?.textContent.trim(), action: document.querySelector('.repair-card')?.innerText })",
    (value) => value?.phase?.includes('执行修复') && value.selected?.includes('M.2 SSD 散热片') && value.action?.includes('重新贴合导热垫并复装 M.2 散热片'),
    'the correct diagnosis opens a physical heatsink and thermal-pad repair',
  );
  await devtools.command('Emulation.setDeviceMetricsOverride', { width: 320, height: 780, deviceScaleFactor: 1, mobile: true });
  const mobile320 = await waitFor(
    "({ width: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth })",
    (value) => value?.width === 320,
    'the narrow 320 px viewport is applied before touch-width repair actions',
  );
  assert.ok(mobile320.scrollWidth <= mobile320.width, 'the PC-140 repair interface must not overflow at 320 px');
  await click('.repair-card button.primary-button', 'power down and remove the M.2 heatsink while retaining the SSD', '拆下并检查病因部件');
  await waitFor('document.querySelector(\'.missing-part-notice\')?.innerText ?? \'\'', (value) => value.includes('M.2 SSD 散热片'), 'the 3D repair scene shows the removed heatsink and its mounting footprint');
  const ssdThermalCheckpoint = await waitForClinicCheckpoint(
    (checkpoint) => checkpoint?.caseId === 'PC-140' && checkpoint.phase === 'repair' && checkpoint.selected === 'storageHeatsink' && checkpoint.partRemoved && checkpoint.wrongGuesses === 1,
    'the rejected SSD diagnosis and removed heatsink state are saved for resume',
  );
  await devtools.command('Page.reload', { ignoreCache: true });
  await waitFor(
    "Boolean(document.querySelector('nav.game-mode-nav button[aria-controls=\"game-mode-overflow\"]:not(:disabled)'))",
    Boolean,
    'the clinic shell reopens during the SSD heatsink repair',
    60_000,
  );
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), status: document.querySelector('.clinic-save-status')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), missing: document.querySelector('.missing-part-notice')?.textContent.trim(), selected: document.querySelector('.scene-focus-card strong')?.textContent.trim() })",
    (value) => value?.caseId?.includes('PC-140') && value.status?.includes('已恢复未结案病例') && value.phase?.includes('执行修复') && value.missing?.includes('M.2 SSD 散热片') && value.selected?.includes('M.2 SSD 散热片'),
    'refresh restores the exact SSD heatsink removal state and repair stage',
  );
  assert.deepEqual(await readClinicCheckpoint(), ssdThermalCheckpoint, 'refresh must restore the exact PC-140 repair checkpoint');
  await click('.repair-card button.primary-button', 'install the matched thermal pad and reseat the heatsink without changing the SSD or PCIe link', '完成维护并装回');
  await waitFor("document.querySelector('.phase-tag')?.textContent.trim() ?? ''", (value) => value.includes('运行复测'), 'the heatsink service advances to same-load thermal retesting');
  await click('.primary-button', 'retest SSD temperature, thermal throttle, PCIe link and preview FPS under the same load', '开始复测');
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), result: document.querySelector('.result-card')?.innerText ?? document.querySelector('.completion-card')?.innerText ?? document.body.innerText.slice(-1600), metrics: [...document.querySelectorAll('.metric-card')].map((card) => card.innerText).join('\\n') })",
    (value) => value?.caseId?.includes('PC-140') && value.phase?.includes('诊断完成') && value.result?.includes('59.3') && value.metrics?.includes('SSD CONTROLLER') && value.metrics.includes('65°C') && value.metrics.includes('SSD THERMAL THROTTLE') && value.metrics.includes('0%'),
    'the fixed-load retest clears SSD thermal throttling and restores preview performance',
  );
  const ssdThermalReport = await waitForClinicReport('PC-140', 'the SSD cooling repair report saves before/after telemetry');
  assert.equal(ssdThermalReport.parts.find((part) => part.condition === 'root')?.id, 'storageHeatsink', 'the report must identify the heatsink as the root cause');
  assert.equal(ssdThermalReport.parts.find((part) => part.id === 'storage')?.condition, 'normal', 'the report must preserve the healthy SSD media');
  assert.equal(ssdThermalReport.parts.find((part) => part.id === 'storageLink')?.condition, 'normal', 'the report must preserve the healthy PCIe link');
  assert.equal(ssdThermalReport.metrics.before.storageControllerTemperatureC, 103.4, 'the report must retain the overheated controller reading');
  assert.equal(ssdThermalReport.metrics.after.storageControllerTemperatureC, 65, 'the report must retain the repaired controller temperature');
  assert.equal(ssdThermalReport.metrics.before.storageThermalThrottlePercent, 68.2, 'the report must retain initial thermal throttling');
  assert.equal(ssdThermalReport.metrics.after.storageThermalThrottlePercent, 0, 'the report must record the cleared thermal throttle');
  assert.equal(ssdThermalReport.metrics.before.storageLinkMaxReadMbps, ssdThermalReport.metrics.after.storageLinkMaxReadMbps, 'the report must prove the PCIe x4 link remained unchanged');
  assert.ok(ssdThermalReport.metrics.before.fps < ssdThermalReport.metrics.after.fps, 'the report must show recovered same-load preview performance');
  assert.ok(ssdThermalReport.wrongGuesses >= 1, 'the report must preserve the rejected SSD replacement diagnosis');
  checks.push('PC-140 separates an overheated SSD controller from healthy media and PCIe link, repairs the physical heatsink, survives refresh, and records same-load thermal telemetry');
  }

  if (focusedCaseId === 'PC-142') {
  await click('.clinic-domain-filter', 'filter the clinic to physical GPU repair cases', '硬件');
  await evaluate(`(() => { const picker = document.querySelector('#case-picker'); picker.value = 'PC-142'; picker.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  const gpuVrmInitial = await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), reading: document.querySelector('.scene-focus-card')?.innerText, metrics: [...document.querySelectorAll('.metric-card')].map((card) => card.innerText).join('\\n'), canvas: Boolean(document.querySelector('.scene-object canvas')), width: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth })",
    (value) => value?.caseId?.includes('PC-142') && value.phase?.includes('扫描设备') && value.reading?.includes('114.4°C') && value.reading.includes('43.1%') && value.metrics?.includes('GPU VRM') && value.canvas,
    'the graphics-card 3D scene separates hot board VRM telemetry from core and system power',
  );
  assert.ok(gpuVrmInitial.scrollWidth <= gpuVrmInitial.width, 'the GPU VRM diagnosis must fit the 390 px viewport');
  await click('.action-card button.primary-button', 'scan GPU core, VRM, auxiliary power, PSU, motherboard and cooling controls', '完成扫描');
  await click('.choice-block .choice-button', 'reject replacing the healthy GPU core', 'GPU 核心或显存已经损坏');
  const gpuCoreWrongDiagnosis = await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), notice: document.querySelector('.notice-box')?.textContent.trim() })",
    (value) => value?.phase?.includes('定位病根') && value.notice?.includes('GPU 核心自检') && value.notice.includes('VRM'),
    'the diagnosis feedback rejects the healthy core replacement and points to the separate VRM path',
  );
  assert.match(gpuCoreWrongDiagnosis.notice, /核心自检和显存均正常/);
  await click('.choice-block .choice-button', 'diagnose the graphics-card VRM thermal transfer fault', '显卡板载 VRM 导热垫或散热片接触不良');
  const gpuVrmRepair = await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), selected: document.querySelector('.scene-focus-card strong')?.textContent.trim(), action: document.querySelector('.repair-card')?.innerText })",
    (value) => value?.phase?.includes('执行修复') && value.selected?.includes('GPU 板载') && value.selected.includes('VRM') && value.action?.includes('复核 VRM 导热垫接触'),
    'the correct diagnosis selects the GPU VRM thermal pad on the physical repair bench',
  );
  assert.match(gpuVrmRepair.action, /不拆焊元件/);
  await devtools.command('Emulation.setDeviceMetricsOverride', { width: 320, height: 780, deviceScaleFactor: 1, mobile: true });
  const gpuVrmMobile = await waitFor(
    "({ width: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth })",
    (value) => value?.width === 320,
    'the narrow 320 px viewport is applied before GPU board repair actions',
  );
  assert.ok(gpuVrmMobile.scrollWidth <= gpuVrmMobile.width, 'the GPU VRM repair interface must not overflow at 320 px');
  await click('.repair-card button.primary-button', 'power down and remove the GPU VRM heatsink for inspection', '拆下并检查病因部件');
  await waitFor('document.querySelector(\'.missing-part-notice\')?.innerText ?? \'\'', (value) => value.includes('VRM'), 'the 3D graphics card shows the removed VRM heatsink');
  const gpuVrmCheckpoint = await waitForClinicCheckpoint(
    (checkpoint) => checkpoint?.caseId === 'PC-142' && checkpoint.phase === 'repair' && checkpoint.selected === 'gpuVrm' && checkpoint.partRemoved && checkpoint.wrongGuesses === 1,
    'the rejected core diagnosis and removed VRM heatsink are persisted as a resumable repair',
  );
  await devtools.command('Page.reload', { ignoreCache: true });
  await waitFor(
    "Boolean(document.querySelector('nav.game-mode-nav button[aria-controls=\\\"game-mode-overflow\\\"]:not(:disabled)'))",
    Boolean,
    'the game shell reopens during the GPU VRM repair',
    60_000,
  );
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), status: document.querySelector('.clinic-save-status')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), missing: document.querySelector('.missing-part-notice')?.textContent.trim(), selected: document.querySelector('.scene-focus-card strong')?.textContent.trim() })",
    (value) => value?.caseId?.includes('PC-142') && value.status?.includes('已恢复未结案病例') && value.phase?.includes('执行修复') && value.missing?.includes('VRM') && value.selected?.includes('GPU 板载') && value.selected.includes('VRM'),
    'refresh restores the selected GPU VRM, missing heatsink, and exact repair checkpoint',
  );
  assert.deepEqual(await readClinicCheckpoint(), gpuVrmCheckpoint, 'refresh must preserve the exact PC-142 service checkpoint');
  await click('.repair-card button.primary-button', 'inspect VRM pad contact and reinstall the graphics-card heatsink', '完成维护并装回');
  await waitFor("document.querySelector('.phase-tag')?.textContent.trim() ?? ''", (value) => value.includes('运行复测'), 'VRM thermal service advances to same-load retesting');
  await click('.primary-button', 'retest GPU core, VRM protection, PSU headroom and frame rate under the same load', '开始复测');
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), result: document.querySelector('.result-card')?.innerText ?? document.querySelector('.completion-card')?.innerText ?? document.body.innerText.slice(-1600), metrics: [...document.querySelectorAll('.metric-card')].map((card) => card.innerText).join('\\n') })",
    (value) => value?.caseId?.includes('PC-142') && value.phase?.includes('诊断完成') && value.result?.includes('121.2') && value.metrics?.includes('GPU VRM') && value.metrics.includes('64.8°C') && value.metrics.includes('0%'),
    'the same-load repair clears GPU VRM protection and restores the frame target',
  );
  const gpuVrmReport = await waitForClinicReport('PC-142', 'the GPU VRM repair report saves before/after telemetry');
  assert.equal(gpuVrmReport.parts.find((part) => part.condition === 'root')?.id, 'gpuVrm', 'the report must identify board VRM as the root cause');
  for (const id of ['gpu', 'gpuPowerCable', 'psu', 'motherboard', 'cooling']) {
    assert.equal(gpuVrmReport.parts.find((part) => part.id === id)?.condition, 'normal', `the report must preserve ${id} as a healthy control`);
  }
  assert.equal(gpuVrmReport.metrics.before.gpuVrmTemperatureC, 114.4, 'the report must retain initial GPU VRM temperature');
  assert.equal(gpuVrmReport.metrics.before.gpuVrmPowerLimitPercent, 43.1, 'the report must retain the initial VRM protection limit');
  assert.equal(gpuVrmReport.metrics.after.gpuVrmTemperatureC, 64.8, 'the report must retain repaired GPU VRM temperature');
  assert.equal(gpuVrmReport.metrics.after.gpuVrmPowerLimitPercent, 0, 'the report must record the cleared VRM limit');
  assert.equal(gpuVrmReport.metrics.before.gpuPowerLimit, 0, 'the report must distinguish card VRM protection from a system PSU limit');
  assert.equal(gpuVrmReport.metrics.before.cpuThrottle, 0, 'the report must distinguish GPU VRM protection from CPU thermal throttling');
  assert.equal(gpuVrmReport.metrics.after.fps, 121.2, 'the report must save the same-load repaired frame rate');
  assert.ok(gpuVrmReport.wrongGuesses >= 1, 'the report must retain the rejected GPU core diagnosis');
  checks.push('PC-142 separates GPU board VRM thermal protection from the core, cable, PSU and motherboard; survives 320 px mid-repair refresh and saves same-load telemetry');
  }

  if (focusedCaseId === 'PC-143') {
  await click('.clinic-domain-filter', 'filter the clinic to physical GPU memory repair cases', '硬件');
  await evaluate(`(() => { const picker = document.querySelector('#case-picker'); picker.value = 'PC-143'; picker.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  const gpuMemoryInitial = await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), reading: document.querySelector('.scene-focus-card')?.innerText, metrics: [...document.querySelectorAll('.metric-card')].map((card) => card.innerText).join('\\n'), canvas: Boolean(document.querySelector('.scene-object canvas')), width: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth })",
    (value) => value?.caseId?.includes('PC-143') && value.phase?.includes('扫描设备') && value.reading?.includes('132°C') && value.reading.includes('64.7%') && value.reading.includes('95.8%') && value.canvas,
    'the GPU memory scene shows synthetic thermal retry while 12 GB capacity remains sufficient',
  );
  assert.ok(gpuMemoryInitial.scrollWidth <= gpuMemoryInitial.width, 'the GPU memory diagnosis must fit the 390 px viewport');
  assert.match(gpuMemoryInitial.reading, /95\.8%/);
  await click('.action-card button.primary-button', 'scan GPU memory chips, board VRM, core self-test, system memory and PSU controls', '完成扫描');
  await click('.choice-block .choice-button', 'reject replacing the healthy GPU core and memory package', 'GPU 核心或显存封装已经损坏');
  const gpuMemoryWrongDiagnosis = await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), notice: document.querySelector('.notice-box')?.textContent.trim() })",
    (value) => value?.phase?.includes('定位病根') && value.notice?.includes('核心自检和驱动正常') && value.notice.includes('显存'),
    'diagnosis feedback distinguishes localized memory heat from a failed GPU core or package',
  );
  assert.match(gpuMemoryWrongDiagnosis.notice, /核心自检和驱动正常/);
  await click('.choice-block .choice-button', 'diagnose the GPU memory thermal pad contact problem', 'GPU 显存芯片局部散热垫接触不良');
  const gpuMemoryRepair = await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), selected: document.querySelector('.scene-focus-card strong')?.textContent.trim(), action: document.querySelector('.repair-card')?.innerText })",
    (value) => value?.phase?.includes('执行修复') && value.selected?.includes('显存') && value.action?.includes('显存导热垫'),
    'the correct diagnosis selects the memory chip thermal path at the physical service bench',
  );
  assert.match(gpuMemoryRepair.action, /不得拆焊显存封装/);
  await devtools.command('Emulation.setDeviceMetricsOverride', { width: 320, height: 780, deviceScaleFactor: 1, mobile: true });
  const gpuMemoryMobile = await waitFor(
    "({ width: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth })",
    (value) => value?.width === 320,
    'the narrow 320 px viewport is applied before GPU memory service actions',
  );
  assert.ok(gpuMemoryMobile.scrollWidth <= gpuMemoryMobile.width, 'GPU memory service controls must not overflow at 320 px');
  await click('.repair-card button.primary-button', 'power down and remove the memory cooling assembly for inspection', '拆下并检查病因部件');
  await waitFor('document.querySelector(\'.missing-part-notice\')?.innerText ?? \'\'', (value) => value.includes('显存'), 'the 3D graphics card shows the removed GPU memory cooling assembly');
  const gpuMemoryCheckpoint = await waitForClinicCheckpoint(
    (checkpoint) => checkpoint?.caseId === 'PC-143' && checkpoint.phase === 'repair' && checkpoint.selected === 'gpuMemory' && checkpoint.partRemoved && checkpoint.wrongGuesses === 1,
    'the rejected GPU-core diagnosis and removed memory heatsink are saved as a resumable checkpoint',
  );
  await devtools.command('Page.reload', { ignoreCache: true });
  await waitFor(
    "Boolean(document.querySelector('nav.game-mode-nav button[aria-controls=\\\"game-mode-overflow\\\"]:not(:disabled)'))",
    Boolean,
    'the game shell reopens during GPU memory service',
    60_000,
  );
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), status: document.querySelector('.clinic-save-status')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), missing: document.querySelector('.missing-part-notice')?.textContent.trim(), selected: document.querySelector('.scene-focus-card strong')?.textContent.trim() })",
    (value) => value?.caseId?.includes('PC-143') && value.status?.includes('已恢复未结案病例') && value.phase?.includes('执行修复') && value.missing?.includes('显存') && value.selected?.includes('显存'),
    'refresh restores the selected GPU memory chip path and exact repair checkpoint',
  );
  assert.deepEqual(await readClinicCheckpoint(), gpuMemoryCheckpoint, 'refresh must preserve the exact PC-143 service checkpoint');
  await click('.repair-card button.primary-button', 'inspect memory pad coverage and reinstall the training card cooling assembly', '完成维护并装回');
  await waitFor("document.querySelector('.phase-tag')?.textContent.trim() ?? ''", (value) => value.includes('运行复测'), 'GPU memory service advances to same-load retesting');
  await click('.primary-button', 'retest GPU memory retry estimate, frame waits, capacity and frame rate under the same load', '开始复测');
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), reading: document.querySelector('.scene-focus-card')?.innerText, result: document.querySelector('.result-card')?.innerText ?? document.querySelector('.completion-card')?.innerText ?? document.body.innerText.slice(-1600), metrics: [...document.querySelectorAll('.metric-card')].map((card) => card.innerText).join('\\n') })",
    (value) => value?.caseId?.includes('PC-143') && value.phase?.includes('诊断完成') && value.result?.includes('118.2') && value.reading?.includes('77.6°C') && value.reading.includes('重试估计 0%'),
    'the same-load repair clears modeled retry/frame waits while keeping the VRAM capacity unchanged',
  );
  const gpuMemoryReport = await waitForClinicReport('PC-143', 'the GPU memory thermal repair report saves before/after telemetry');
  assert.equal(gpuMemoryReport.parts.find((part) => part.condition === 'root')?.id, 'gpuMemory', 'the report must identify GPU memory thermal contact as the root cause');
  for (const id of ['gpu', 'gpuVrm', 'memory', 'cooling', 'psu']) {
    assert.equal(gpuMemoryReport.parts.find((part) => part.id === id)?.condition, 'normal', `the report must preserve ${id} as a healthy control`);
  }
  assert.equal(gpuMemoryReport.metrics.before.vramUtilization, 95.8, 'the report must retain near-full but non-overflowing VRAM occupancy');
  assert.equal(gpuMemoryReport.metrics.before.gpuMemoryOverflowGb, 0, 'the report must distinguish heat from capacity overflow');
  assert.equal(gpuMemoryReport.metrics.before.gpuMemoryTemperatureC, 132, 'the report must retain the synthetic initial memory temperature');
  assert.equal(gpuMemoryReport.metrics.before.gpuMemoryRetryPercent, 64.7, 'the report must retain the synthetic retry estimate');
  assert.equal(gpuMemoryReport.metrics.after.gpuMemoryRetryPercent, 0, 'the report must record cleared synthetic retry estimates');
  assert.equal(gpuMemoryReport.metrics.after.gpuMemoryStallPercent, 0, 'the report must record cleared modeled frame waits');
  assert.equal(gpuMemoryReport.metrics.after.fps, 118.2, 'the report must preserve same-load repaired frame rate');
  assert.ok(gpuMemoryReport.wrongGuesses >= 1, 'the report must preserve the rejected GPU-core diagnosis');
  checks.push('PC-143 distinguishes GPU memory thermal instability from capacity overflow/core/VRM/system memory, survives 320 px refresh mid-repair, and saves same-load telemetry');
  }

  if (focusedCaseId === 'PC-144') {
  await click('.clinic-domain-filter', 'filter to virtual platform-driver repair cases', '软件');
  const chipsetCatalog = await evaluate("[...document.querySelector('#case-picker').options].map((option) => option.value)");
  assert.ok(chipsetCatalog.includes('PC-144'), 'the software filter must expose the platform-driver case');
  await evaluate(`(() => { const picker = document.querySelector('#case-picker'); picker.value = 'PC-144'; picker.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await devtools.command('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  const chipsetInitial = await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), reading: document.querySelector('.scene-focus-card')?.innerText, evidence: document.querySelector('.maintenance-evidence')?.innerText, metrics: [...document.querySelectorAll('.metric-card')].map((card) => card.innerText).join('\\n'), width: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth })",
    (value) => value?.caseId?.includes('PC-144') && value.phase?.includes('扫描设备') && value.reading?.includes('45%') && value.evidence?.includes('通用兼容电源配置'),
    'PC-144 exposes the virtual platform-policy cap, signed driver package and healthy hardware evidence',
  );
  assert.equal(chipsetInitial.width, 390, 'PC-144 must exercise a mobile clinic viewport');
  assert.ok(chipsetInitial.scrollWidth <= chipsetInitial.width, 'PC-144 initial software evidence must fit the 390 px viewport');
  assert.ok(chipsetInitial.metrics.includes('88.8 FPS'), 'the HUD must show the constrained same-load baseline');
  await click('.action-card button.primary-button', 'scan driver package, platform policy and healthy hardware readings', '完成扫描');
  await click('.choice-block .choice-button', 'reject replacing the healthy CPU', 'CPU 硬件算力不足');
  const chipsetWrongDiagnosis = await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), notice: document.querySelector('.notice-box')?.textContent.trim() })",
    (value) => value?.phase?.includes('定位病根') && value.notice?.includes('CPU 健康度') && value.notice.includes('平台驱动'),
    'wrong-diagnosis feedback separates high CPU occupancy from physical CPU failure',
  );
  assert.match(chipsetWrongDiagnosis.notice, /占用高并不等于芯片坏了/);
  await click('.choice-block .choice-button', 'diagnose the signed chipset package and platform policy fallback', '芯片组驱动/平台电源策略回退');
  const chipsetRepair = await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), selected: document.querySelector('.scene-focus-card strong')?.textContent.trim(), actions: document.querySelector('.maintenance-action-list')?.innerText })",
    (value) => value?.phase?.includes('执行修复') && value.selected?.includes('驱动与平台软件') && value.actions?.includes('匹配型号的签名芯片组驱动'),
    'the correct diagnosis opens the isolated platform-driver recovery station',
  );
  assert.match(chipsetRepair.actions, /创建恢复点/);
  await devtools.command('Emulation.setDeviceMetricsOverride', { width: 320, height: 780, deviceScaleFactor: 1, mobile: true });
  const chipsetMobile = await waitFor(
    "({ width: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth })",
    (value) => value?.width === 320,
    'the 320 px viewport is applied before the software maintenance actions',
  );
  assert.ok(chipsetMobile.scrollWidth <= chipsetMobile.width, 'PC-144 maintenance actions must not overflow at 320 px');
  await click('.maintenance-action', 'reject flashing an unsupported beta BIOS', '刷入测试版 BIOS 并重置全部设置');
  await click('.repair-card button.primary-button', 'submit the unsupported firmware action', '执行所选处置并复测');
  const chipsetWrongAction = await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), notice: document.querySelector('.notice-box')?.textContent.trim() })",
    (value) => value?.phase?.includes('执行修复') && value.notice?.includes('本案 POST 与固件日志正常'),
    'the maintenance station rejects unnecessary BIOS flashing and preserves the repair phase',
  );
  assert.match(chipsetWrongAction.notice, /没有刷写固件的证据/);
  const chipsetCheckpoint = await waitForClinicCheckpoint(
    (checkpoint) => checkpoint?.caseId === 'PC-144' && checkpoint.phase === 'repair' && checkpoint.wrongGuesses === 2 && checkpoint.maintenanceActionId === 'flash-beta-bios',
    'the rejected firmware action is saved in the platform-driver repair checkpoint',
  );
  await devtools.command('Page.reload', { ignoreCache: true });
  await waitFor(
    "Boolean(document.querySelector('nav.game-mode-nav button[aria-controls=\"game-mode-overflow\"]:not(:disabled)'))",
    Boolean,
    'the game shell reopens during the platform-driver repair',
    60_000,
  );
  const restoredChipset = await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), status: document.querySelector('.clinic-save-status')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), action: [...document.querySelectorAll('.maintenance-action')].find((item) => item.getAttribute('aria-pressed') === 'true')?.innerText })",
    (value) => value?.caseId?.includes('PC-144') && value.status?.includes('已恢复未结案病例') && value.phase?.includes('执行修复') && value.action?.includes('测试版 BIOS'),
    'refresh restores the exact platform-driver repair stage and rejected action at 320 px',
  );
  assert.ok(restoredChipset.action);
  assert.deepEqual(await readClinicCheckpoint(), chipsetCheckpoint, 'refresh must preserve the exact platform-driver checkpoint');
  await click('.maintenance-action', 'choose the signed chipset package matched to this training motherboard', '创建恢复点并还原匹配型号的签名芯片组驱动与平衡策略');
  await click('.repair-card button.primary-button', 'apply the evidence-backed platform-driver and balanced power-policy repair', '执行所选处置并复测');
  await waitFor("document.querySelector('.phase-tag')?.textContent.trim() ?? ''", (value) => value.includes('运行复测'), 'the platform-driver recovery advances to same-load retesting');
  await click('.primary-button', 'retest the same virtual game workload with hardware and protections unchanged', '开始复测');
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), result: document.querySelector('.result-card')?.innerText ?? document.querySelector('.completion-card')?.innerText ?? document.body.innerText.slice(-1600), reading: document.querySelector('.scene-focus-card')?.innerText, metrics: [...document.querySelectorAll('.metric-card')].map((card) => card.innerText).join('\\n') })",
    (value) => value?.caseId?.includes('PC-144') && value.phase?.includes('诊断完成') && value.result?.includes('118.4') && value.reading?.includes('CPU 策略上限 100%'),
    'the matched signed driver restores the platform CPU policy and same-load game target',
  );
  const chipsetReport = await waitForClinicReport('PC-144', 'the driver repair report saves platform policy and same-load telemetry');
  assert.equal(chipsetReport.parts.find((part) => part.condition === 'root')?.id, 'driver', 'the report must identify the chipset/platform driver as root');
  assert.equal(chipsetReport.parts.find((part) => part.id === 'cpu')?.condition, 'complication', 'the report must classify CPU saturation as a downstream symptom');
  assert.equal(chipsetReport.parts.find((part) => part.id === 'motherboard')?.condition, 'normal', 'the report must preserve the healthy motherboard');
  assert.equal(chipsetReport.metrics.before.chipsetDriverCpuLimitPercent, 45, 'the report must save the constrained platform policy');
  assert.equal(chipsetReport.metrics.after.chipsetDriverCpuLimitPercent, 100, 'the report must save the restored platform policy');
  assert.equal(chipsetReport.metrics.before.fps, 88.8, 'the report must save the fixed same-load baseline');
  assert.equal(chipsetReport.metrics.after.fps, 118.4, 'the report must save the recovered same-load FPS');
  assert.ok(chipsetReport.wrongGuesses >= 2, 'the report must preserve the CPU misdiagnosis and BIOS action rejection');
  checks.push('PC-144 distinguishes a signed platform-driver policy fallback from healthy CPU/board hardware, rejects beta BIOS flashing, survives 320 px refresh, and saves same-load telemetry');
  }

  if (focusedCaseId === 'PC-145') {
  await click('.clinic-domain-filter', 'open the desktop CPU EPS cable case', '硬件');
  await evaluate(`(() => { const picker = document.querySelector('#case-picker'); picker.value = 'PC-145'; picker.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await devtools.command('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  const epsInitial = await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), reading: document.querySelector('.scene-focus-card')?.innerText, canvas: Boolean(document.querySelector('.scene-object canvas')), width: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth })",
    (value) => value?.caseId?.includes('PC-145') && value.phase?.includes('扫描设备') && value.reading?.includes('42%') && value.reading.includes('EPS') && value.canvas,
    'the 3D training PC exposes its simulated EPS contact fault alongside the healthy PSU and motherboard',
  );
  assert.ok(epsInitial.scrollWidth <= epsInitial.width, 'PC-145 initial repair scene must fit the 390 px viewport');
  await click('.action-card button.primary-button', 'scan CPU/EPS identity, CPU temperature, VRM state and PSU headroom', '完成扫描');
  await click('.choice-block .choice-button', 'reject replacing the healthy CPU', 'CPU 核心损坏或算力不足');
  const epsCpuFeedback = await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), notice: document.querySelector('.notice-box')?.textContent.trim() })",
    (value) => value?.phase?.includes('定位病根') && value.notice?.includes('CPU 核心健康') && value.notice.includes('供电链路'),
    'diagnosis feedback separates CPU utilization from a failed processor',
  );
  assert.match(epsCpuFeedback.notice, /高占用.*下游表现/);
  await click('.choice-block .choice-button', 'reject replacing the healthy 850 W PSU', '整机 PSU 额定功率不足');
  const epsPsuFeedback = await waitFor(
    "document.querySelector('.notice-box')?.textContent.trim() ?? ''",
    (notice) => notice.includes('850 W') && notice.includes('更换整机 PSU'),
    'diagnosis feedback distinguishes a loose EPS connector from insufficient PSU capacity',
  );
  assert.match(epsPsuFeedback, /850 W 额定能力充足/);
  await click('.choice-block .choice-button', 'diagnose the CPU/EPS connector rather than the PSU or CPU', 'CPU/EPS 8-pin 供电线插头接触异常');
  await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), selected: document.querySelector('.scene-focus-card strong')?.textContent.trim(), action: document.querySelector('.repair-card')?.innerText })",
    (value) => value?.phase?.includes('执行修复') && value.selected?.includes('CPU EPS 8-pin') && value.action?.includes('断电后检查'),
    'the evidence-backed diagnosis opens the power-isolated EPS cable repair',
  );
  await click('.repair-card button.primary-button', 'remove the simulated EPS lead for inspection', '拆下并检查病因部件');
  await waitFor('document.querySelector(\'.missing-part-notice\')?.innerText ?? \'\'', (value) => value.includes('CPU EPS 8-pin'), 'the removed cable appears in the virtual repair scene');
  const safetyChecks = await evaluate("[...document.querySelectorAll('.pre-repair-checks input[type=checkbox]')].map((input) => ({ checked: input.checked, label: input.closest('label')?.innerText.trim() }))");
  assert.equal(safetyChecks.length, 2, 'EPS repair must require power isolation and compatible cable identification');
  assert.match(safetyChecks[0].label, /断开交流电.*待机指示灯熄灭/);
  assert.match(safetyChecks[1].label, /CPU_PWR\/EPS.*PSU.*未混用 PCIe\/GPU/);
  await click('.repair-card button.primary-button', 'attempt service without completing the power-isolation gate', '完成维护并装回');
  const blockedEpsService = await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), notice: document.querySelector('.notice-box')?.textContent.trim(), missing: document.querySelector('.missing-part-notice')?.innerText })",
    (value) => value?.phase?.includes('执行修复') && value.notice?.includes('继续维修前，请完成安全步骤') && value.missing?.includes('CPU EPS 8-pin'),
    'the repair bench blocks cable work until the first safety check is complete',
  );
  assert.match(blockedEpsService.notice, /断开交流电/);
  await evaluate("document.querySelector('.pre-repair-checks input[type=checkbox]')?.click(); true");
  const epsSafetyCheckpoint = await waitForClinicCheckpoint(
    (checkpoint) => checkpoint?.caseId === 'PC-145' && checkpoint.phase === 'repair' && checkpoint.partRemoved && checkpoint.completedPreRepairCheckIds?.length === 1 && checkpoint.completedPreRepairCheckIds[0] === 'cpu-eps-power-isolation',
    'the power-isolation check and removed cable are saved before the PSU compatibility check',
  );
  await devtools.command('Emulation.setDeviceMetricsOverride', { width: 320, height: 780, deviceScaleFactor: 1, mobile: true });
  const epsMobile = await waitFor(
    "({ width: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth })",
    (value) => value?.width === 320,
    'the 320 px viewport is applied before the remaining safety step',
  );
  assert.ok(epsMobile.scrollWidth <= epsMobile.width, 'PC-145 safety instructions must fit the 320 px viewport');
  await devtools.command('Page.reload', { ignoreCache: true });
  await waitFor(
    "Boolean(document.querySelector('nav.game-mode-nav button[aria-controls=\"game-mode-overflow\"]:not(:disabled)'))",
    Boolean,
    'the game shell reopens during the CPU/EPS safety inspection',
    60_000,
  );
  const restoredEpsSafety = await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), status: document.querySelector('.clinic-save-status')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), checks: [...document.querySelectorAll('.pre-repair-checks input[type=checkbox]')].map((input) => input.checked), missing: document.querySelector('.missing-part-notice')?.innerText })",
    (value) => value?.caseId?.includes('PC-145') && value.status?.includes('已恢复未结案病例') && value.phase?.includes('执行修复') && value.checks?.length === 2 && value.checks[0] && !value.checks[1] && value.missing?.includes('CPU EPS 8-pin'),
    'refresh restores the removed EPS lead and only the completed power-isolation check',
  );
  assert.ok(restoredEpsSafety.checks[0] && !restoredEpsSafety.checks[1]);
  assert.deepEqual(await readClinicCheckpoint(), epsSafetyCheckpoint, 'refresh must preserve the exact partial EPS safety checkpoint');
  await evaluate("document.querySelectorAll('.pre-repair-checks input[type=checkbox]')[1]?.click(); true");
  const completedEpsSafety = await readClinicCheckpoint();
  assert.deepEqual(completedEpsSafety.completedPreRepairCheckIds, ['cpu-eps-power-isolation', 'cpu-eps-cable-compatibility'], 'both cable-specific safety checks must be checkpointed before service');
  const installBounds = await evaluate("(() => { const button = [...document.querySelectorAll('.repair-card button.primary-button')].find((item) => item.textContent.includes('完成维护并装回')); const bounds = button?.getBoundingClientRect(); return bounds ? { left: bounds.left, right: bounds.right, height: bounds.height } : null; })()");
  assert.ok(installBounds && installBounds.left >= -1 && installBounds.right <= 321 && installBounds.height >= 44,
    'the EPS installation control must remain visible and at least 44 px tall on a 320 px screen');
  await click('.repair-card button.primary-button', 'reconnect the original correctly labeled CPU/EPS cable after both safety checks', '完成维护并装回');
  await waitFor("document.querySelector('.phase-tag')?.textContent.trim() ?? ''", (value) => value.includes('运行复测'), 'the safely reconnected EPS lead advances to same-load retesting');
  await click('.primary-button', 'retest the same workload with CPU, motherboard, GPU and PSU unchanged', '开始复测');
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), result: document.querySelector('.result-card')?.innerText ?? document.querySelector('.completion-card')?.innerText ?? document.body.innerText.slice(-1600) })",
    (value) => value?.caseId?.includes('PC-145') && value.phase?.includes('诊断完成') && value.result?.includes('121.1'),
    'the compatible EPS connector service restores the fixed-load game target',
  );
  const epsReport = await waitForClinicReport('PC-145', 'the EPS service report saves connector, CPU and same-load readings');
  assert.equal(epsReport.parts.find((part) => part.condition === 'root')?.id, 'cpuPowerCable', 'the report must identify the EPS lead as root');
  assert.equal(epsReport.parts.find((part) => part.id === 'psu')?.condition, 'normal', 'the report must preserve the healthy PSU');
  assert.equal(epsReport.parts.find((part) => part.id === 'motherboard')?.condition, 'normal', 'the report must preserve the healthy motherboard');
  assert.equal(epsReport.metrics.before.cpuPowerConnectorIntegrityPercent, 42, 'the report must save the constrained EPS contact reading');
  assert.equal(epsReport.metrics.after.cpuPowerConnectorIntegrityPercent, 100, 'the report must save restored EPS contact');
  assert.equal(epsReport.metrics.before.fps, 110.2, 'the report must save the fixed-load EPS baseline');
  assert.equal(epsReport.metrics.after.fps, 121.1, 'the report must save the same-load repaired frame rate');
  assert.ok(epsReport.wrongGuesses >= 2, 'the report must preserve CPU and PSU misdiagnoses');
  checks.push('PC-145 gates CPU/EPS cable service on power isolation and exact PSU/cable identity, blocks bypass, survives 320 px refresh, and saves same-load telemetry');
  }

  if (focusedCaseId === 'PC-146') {
  await click('.clinic-domain-filter', 'open the ATX 24-pin main-power case', '硬件');
  await evaluate(`(() => { const picker = document.querySelector('#case-picker'); picker.value = 'PC-146'; picker.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await devtools.command('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  const atxInitial = await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), reading: document.querySelector('.scene-focus-card')?.innerText, canvas: Boolean(document.querySelector('.scene-object canvas')), width: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth })",
    (value) => value?.caseId?.includes('PC-146') && value.phase?.includes('扫描设备') && value.reading?.includes('35%') && value.reading.includes('POST') && value.canvas,
    'the 3D desktop scene exposes the simulated ATX contact fault and failed POST',
  );
  assert.ok(atxInitial.scrollWidth <= atxInitial.width, 'PC-146 initial scene must fit the 390 px viewport');
  await click('.action-card button.primary-button', 'scan POST evidence, 24-pin contact state, PSU output and motherboard status', '完成扫描');
  await click('.choice-block .choice-button', 'reject replacing the healthy PSU', 'PSU 输出或整机电源能力故障');
  const atxPsuFeedback = await waitFor("document.querySelector('.notice-box')?.textContent.trim() ?? ''", (notice) => notice.includes('PSU 输出自检通过') && notice.includes('24-pin'), 'diagnosis feedback separates PSU output from its main cable');
  await click('.choice-block .choice-button', 'reject replacing the healthy motherboard', '主板或板载供电电路损坏');
  const atxBoardFeedback = await waitFor("document.querySelector('.notice-box')?.textContent.trim() ?? ''", (notice) => notice.includes('恢复供电连接后原板通过 POST'), 'diagnosis feedback preserves the healthy motherboard control');
  assert.ok(atxPsuFeedback.includes('24-pin') && atxBoardFeedback.includes('原板通过 POST'));
  await click('.choice-block .choice-button', 'diagnose the ATX 24-pin lead instead of the PSU or motherboard', 'ATX 24-pin 主板主供电线连接不良');
  await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), selected: document.querySelector('.scene-focus-card strong')?.textContent.trim(), action: document.querySelector('.repair-card')?.innerText })",
    (value) => value?.phase?.includes('执行修复') && value.selected?.includes('ATX 24-pin') && value.action?.includes('断电'),
    'evidence-based diagnosis opens the ATX main-power cable repair',
  );
  await click('.repair-card button.primary-button', 'remove the simulated ATX lead for inspection', '拆下并检查病因部件');
  await waitFor("document.querySelector('.missing-part-notice')?.innerText ?? ''", (value) => value.includes('ATX 24-pin'), 'the removed ATX lead appears in the repair scene');
  const atxSafetyChecks = await evaluate("[...document.querySelectorAll('.pre-repair-checks input[type=checkbox]')].map((input) => ({ checked: input.checked, label: input.closest('label')?.innerText.trim() }))");
  assert.equal(atxSafetyChecks.length, 2, 'ATX repair must require isolation and cable identity checks');
  assert.match(atxSafetyChecks[0].label, /断开交流电.*待机指示灯熄灭/);
  assert.match(atxSafetyChecks[1].label, /PSU 型号.*ATX 24-pin.*未混用 EPS\/PCIe/);
  await click('.repair-card button.primary-button', 'attempt ATX service without completing either safety gate', '完成维护并装回');
  const blockedAtxService = await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), notice: document.querySelector('.notice-box')?.textContent.trim(), missing: document.querySelector('.missing-part-notice')?.innerText })",
    (value) => value?.phase?.includes('执行修复') && value.notice?.includes('继续维修前，请完成安全步骤') && value.missing?.includes('ATX 24-pin'),
    'the repair bench blocks ATX cable work before power isolation',
  );
  assert.match(blockedAtxService.notice, /断开交流电/);
  await evaluate("document.querySelector('.pre-repair-checks input[type=checkbox]')?.click(); true");
  const atxSafetyCheckpoint = await waitForClinicCheckpoint(
    (checkpoint) => checkpoint?.caseId === 'PC-146' && checkpoint.phase === 'repair' && checkpoint.partRemoved && checkpoint.completedPreRepairCheckIds?.length === 1 && checkpoint.completedPreRepairCheckIds[0] === 'atx-power-isolation',
    'the first isolation gate and removed ATX cable are checkpointed',
  );
  await devtools.command('Emulation.setDeviceMetricsOverride', { width: 320, height: 780, deviceScaleFactor: 1, mobile: true });
  const atxMobile = await waitFor("({ width: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth })", (value) => value?.width === 320, 'the 320 px repair viewport is applied');
  assert.ok(atxMobile.scrollWidth <= atxMobile.width, 'PC-146 safety steps must fit the 320 px viewport');
  await devtools.command('Page.reload', { ignoreCache: true });
  await waitFor("Boolean(document.querySelector('nav.game-mode-nav button[aria-controls=\"game-mode-overflow\"]:not(:disabled)'))", Boolean, 'the game shell reopens during the ATX safety inspection', 60_000);
  const restoredAtxSafety = await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), status: document.querySelector('.clinic-save-status')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), checks: [...document.querySelectorAll('.pre-repair-checks input[type=checkbox]')].map((input) => input.checked), missing: document.querySelector('.missing-part-notice')?.innerText })",
    (value) => value?.caseId?.includes('PC-146') && value.status?.includes('已恢复未结案病例') && value.phase?.includes('执行修复') && value.checks?.length === 2 && value.checks[0] && !value.checks[1] && value.missing?.includes('ATX 24-pin'),
    'refresh restores the missing ATX lead and the partial safety checkpoint',
  );
  assert.ok(restoredAtxSafety.checks[0] && !restoredAtxSafety.checks[1]);
  assert.deepEqual(await readClinicCheckpoint(), atxSafetyCheckpoint, 'refresh must preserve the exact partial ATX checkpoint');
  await evaluate("document.querySelectorAll('.pre-repair-checks input[type=checkbox]')[1]?.click(); true");
  const completedAtxSafety = await readClinicCheckpoint();
  assert.deepEqual(completedAtxSafety.completedPreRepairCheckIds, ['atx-power-isolation', 'atx-cable-compatibility']);
  const atxInstallBounds = await evaluate("(() => { const button = [...document.querySelectorAll('.repair-card button.primary-button')].find((item) => item.textContent.includes('完成维护并装回')); const bounds = button?.getBoundingClientRect(); return bounds ? { left: bounds.left, right: bounds.right, height: bounds.height } : null; })()");
  assert.ok(atxInstallBounds && atxInstallBounds.left >= -1 && atxInstallBounds.right <= 321 && atxInstallBounds.height >= 44, 'the ATX installation control must remain usable at 320 px');
  await click('.repair-card button.primary-button', 'reconnect the manufacturer-compatible ATX 24-pin cable after both checks', '完成维护并装回');
  await waitFor("document.querySelector('.phase-tag')?.textContent.trim() ?? ''", (value) => value.includes('运行复测'), 'the repaired ATX path advances to POST retesting');
  await click('.primary-button', 'retest POST with the original PSU, motherboard, CPU and memory', '开始复测');
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), result: document.querySelector('.result-card')?.innerText ?? document.querySelector('.completion-card')?.innerText ?? document.body.innerText.slice(-1600) })",
    (value) => value?.caseId?.includes('PC-146') && value.phase?.includes('诊断完成') && value.result?.includes('29.6'),
    'the compatible ATX connection restores POST on the same platform',
  );
  const atxReport = await waitForClinicReport('PC-146', 'the ATX repair report saves connector, POST and same-platform readings');
  assert.equal(atxReport.parts.find((part) => part.condition === 'root')?.id, 'atxPowerCable');
  assert.equal(atxReport.parts.find((part) => part.id === 'psu')?.condition, 'normal');
  assert.equal(atxReport.parts.find((part) => part.id === 'motherboard')?.condition, 'normal');
  assert.equal(atxReport.metrics.before.atxMainPowerIntegrityPercent, 35);
  assert.equal(atxReport.metrics.after.atxMainPowerIntegrityPercent, 100);
  assert.equal(atxReport.metrics.before.bootStatus, '主板自检失败');
  assert.equal(atxReport.metrics.after.bootStatus, '就绪');
  assert.ok(atxReport.wrongGuesses >= 2, 'the report must preserve the rejected PSU and motherboard diagnoses');
  checks.push('PC-146 gates ATX 24-pin service on isolation and PSU cable identity, blocks bypass, survives 320 px refresh, and saves same-platform POST evidence');
  }

  if (focusedCaseId === 'PC-141') {
  await click('.clinic-domain-filter', 'filter to the virtual software repair case', '软件');
  const affinityCatalog = await evaluate("[...document.querySelector('#case-picker').options].map((option) => option.value)");
  assert.ok(affinityCatalog.includes('PC-141'), 'the software filter must expose the process-affinity case');
  await evaluate(`(() => { const picker = document.querySelector('#case-picker'); picker.value = 'PC-141'; picker.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  const affinityInitial = await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), reading: document.querySelector('.scene-focus-card')?.innerText, evidence: document.querySelector('.maintenance-evidence')?.innerText, metrics: [...document.querySelectorAll('.metric-card')].map((card) => card.innerText).join('\\n'), width: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth })",
    (value) => value?.caseId?.includes('PC-141') && value.phase?.includes('扫描设备') && value.reading?.includes('2/16') && value.evidence?.includes('0x0003'),
    'PC-141 exposes the scoped 2/16 processor mask, normal thermal readings, and virtual launcher evidence',
  );
  assert.ok(affinityInitial.metrics.includes('36 FPS'), 'the game HUD must display the restricted-process baseline');
  assert.ok(affinityInitial.metrics.includes('74.4'), 'the game HUD must show normal CPU temperature');
  assert.ok(affinityInitial.metrics.includes('CPU LOAD'), 'the game HUD must retain CPU telemetry');
  assert.ok(affinityInitial.scrollWidth <= affinityInitial.width, 'PC-141 must fit the initial 390 px viewport');
  await click('.action-card button.primary-button', 'scan launcher history, process processor set and hardware telemetry', '完成扫描');
  await click('.choice-block .choice-button', 'reject replacing the healthy CPU', 'CPU 核心老化或损坏');
  const affinityWrongDiagnosis = await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), notice: document.querySelector('.notice-box')?.textContent.trim() })",
    (value) => value?.phase?.includes('定位病根') && value.notice?.includes('2/16 个逻辑处理器'),
    'the CPU misdiagnosis feedback separates physical CPU health from the process scheduling mask',
  );
  assert.match(affinityWrongDiagnosis.notice, /74\.4°C/);
  await click('.choice-block .choice-button', 'diagnose the launcher-saved process affinity override', '启动器给游戏进程留下过窄的亲和性掩码');
  const affinityDiagnosis = await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), reading: document.querySelector('.scene-focus-card')?.innerText, maintenance: document.querySelector('.maintenance-action-list')?.innerText })",
    (value) => value?.phase?.includes('执行修复') && value.reading?.includes('2/16') && value.maintenance?.includes('恢复默认调度'),
    'the evidence-backed diagnosis opens the isolated process-scheduling maintenance station',
  );
  assert.match(affinityDiagnosis.maintenance, /不改全局策略/);
  await devtools.command('Emulation.setDeviceMetricsOverride', { width: 320, height: 780, deviceScaleFactor: 1, mobile: true });
  const affinityMobile = await waitFor(
    "({ width: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth })",
    (value) => value?.width === 320,
    'the 320 px repair viewport is applied before maintenance actions',
  );
  assert.ok(affinityMobile.scrollWidth <= affinityMobile.width, 'PC-141 maintenance actions must not overflow at 320 px');
  await click('.maintenance-action', 'reject changing game process priority to real time', '把游戏进程优先级调成实时');
  await click('.repair-card button.primary-button', 'submit the unsupported real-time-priority action', '执行所选处置并复测');
  const affinityWrongAction = await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), notice: document.querySelector('.notice-box')?.textContent.trim() })",
    (value) => value?.phase?.includes('执行修复') && value.notice?.includes('优先级不能清除 2/16'),
    'the maintenance station rejects a priority change that leaves the affinity mask intact',
  );
  assert.match(affinityWrongAction.notice, /挤压其他关键任务/);
  const affinityCheckpoint = await waitForClinicCheckpoint(
    (checkpoint) => checkpoint?.caseId === 'PC-141' && checkpoint.phase === 'repair' && checkpoint.wrongGuesses === 2 && checkpoint.maintenanceActionId === 'set-realtime-priority',
    'the diagnosis mistake and rejected maintenance action are saved in the virtual repair checkpoint',
  );
  await devtools.command('Page.reload', { ignoreCache: true });
  await waitFor(
    "Boolean(document.querySelector('nav.game-mode-nav button[aria-controls=\"game-mode-overflow\"]:not(:disabled)'))",
    Boolean,
    'the clinic shell reopens during the process-affinity repair',
    60_000,
  );
  const restoredAffinity = await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), status: document.querySelector('.clinic-save-status')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), action: [...document.querySelectorAll('.maintenance-action')].find((item) => item.getAttribute('aria-pressed') === 'true')?.innerText })",
    (value) => value?.caseId?.includes('PC-141') && value.status?.includes('已恢复未结案病例') && value.phase?.includes('执行修复') && value.action?.includes('实时'),
    'refresh restores the wrong-action selection, software-repair phase, and two mistakes on the narrow viewport',
  );
  assert.ok(restoredAffinity.action);
  assert.deepEqual(await readClinicCheckpoint(), affinityCheckpoint, 'refresh must preserve the exact process-affinity maintenance checkpoint');
  await click('.maintenance-action', 'clear only this training game process old mask and restore default scheduling', '移除游戏专属旧亲和性覆盖并恢复默认调度');
  await click('.repair-card button.primary-button', 'apply the evidence-backed scoped process-affinity repair', '执行所选处置并复测');
  await waitFor("document.querySelector('.phase-tag')?.textContent.trim() ?? ''", (value) => value.includes('运行复测'), 'the scoped scheduler repair advances to same-load retesting');
  await click('.primary-button', 'retest the same seed, virtual machine, and 1080p game workload', '开始复测');
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), result: document.querySelector('.result-card')?.innerText ?? document.querySelector('.completion-card')?.innerText ?? document.body.innerText.slice(-1600), metrics: [...document.querySelectorAll('.metric-card')].map((card) => card.innerText).join('\\n') })",
    (value) => value?.caseId?.includes('PC-141') && value.phase?.includes('诊断完成') && value.result?.includes('119.3') && value.metrics?.includes('119.3 FPS'),
    'the fixed workload restores the game target after the process mask returns to the default set',
  );
  const affinityReport = await waitForClinicReport('PC-141', 'the process-affinity repair report is saved with before/after telemetry');
  assert.equal(affinityReport.parts.find((part) => part.condition === 'root')?.id, 'operatingSystem', 'the report must identify the launcher process setting as the root');
  assert.equal(affinityReport.parts.find((part) => part.id === 'cpu')?.condition, 'complication', 'the report must distinguish CPU saturation from CPU damage');
  assert.equal(affinityReport.parts.find((part) => part.id === 'driver')?.condition, 'normal', 'the repair must preserve the healthy graphics driver');
  assert.equal(affinityReport.parts.find((part) => part.id === 'cooling')?.condition, 'normal', 'the repair must preserve the healthy cooling system');
  assert.equal(affinityReport.metrics.before.processAffinityAllowedLogicalProcessors, 2, 'the report must save the original 2-processor process mask');
  assert.equal(affinityReport.metrics.before.processAffinitySystemLogicalProcessors, 16, 'the report must save the 16-processor training machine');
  assert.equal(affinityReport.metrics.after.processAffinityAllowedLogicalProcessors, 16, 'the report must save the restored process set');
  assert.equal(affinityReport.metrics.after.processAffinitySystemLogicalProcessors, 16, 'the repair must preserve total logical processors');
  assert.equal(affinityReport.metrics.before.fps, 36, 'the report must save the restricted same-load baseline');
  assert.equal(affinityReport.metrics.after.fps, 119.3, 'the report must save the repaired same-load result');
  assert.equal(affinityReport.metrics.before.cpuThrottle, 0, 'the report must prove thermal throttling was not the root');
  assert.equal(affinityReport.metrics.after.cpuThrottle, 0, 'the repair must leave thermal throttling unchanged');
  assert.ok(affinityReport.wrongGuesses >= 2, 'the report must preserve both the wrong CPU diagnosis and wrong priority action');
  assert.ok(affinityReport.metrics.before.cpuTemperature === 74.4, 'the saved report must preserve the normal pre-repair CPU temperature');
  checks.push('PC-141 separates process affinity from CPU, cooling and driver faults; rejects real-time priority, survives 320 px refresh, and saves 2/16→16/16 same-load telemetry');
  }

  if (focusedCaseId === 'PC-139') {
  await click('.clinic-domain-filter', 'open the laptop internal display panel case', '硬件');
  await evaluate(`(() => { const picker = document.querySelector('#case-picker'); picker.value = 'PC-139'; picker.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), reading: document.querySelector('.scene-focus-card')?.innerText, metrics: [...document.querySelectorAll('.metric-card')].map((card) => card.innerText).join('\\n'), canvas: Boolean(document.querySelector('.scene-object canvas')) })",
    (value) => value?.caseId?.includes('PC-139') && value.phase?.includes('扫描设备') && value.reading?.includes('屏幕输出 57.6 Hz') && value.metrics?.includes('GPU RENDER') && value.metrics?.includes('PANEL OUTPUT') && value.metrics?.includes('121.6 FPS') && value.canvas,
    'the laptop panel mesh reports 121.6 rendered FPS and 57.6 Hz panel output separately',
  );
  const mobile390 = await evaluate("({ width: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth })");
  assert.equal(mobile390.width, 390, 'the PC-139 browser walkthrough must run at a 390 px mobile viewport');
  assert.ok(mobile390.scrollWidth <= mobile390.width, 'the PC-139 clinic screen must not overflow horizontally at 390 px');
  await devtools.command('Emulation.setDeviceMetricsOverride', { width: 320, height: 780, deviceScaleFactor: 1, mobile: true });
  const mobile320 = await waitFor(
    "({ width: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth })",
    (value) => value?.width === 320,
    'the narrow 320 px viewport is applied before touch-width repair actions',
  );
  assert.ok(mobile320.scrollWidth <= mobile320.width, 'the PC-139 clinic screen must not overflow horizontally at 320 px');
  await click('.action-card button.primary-button', 'scan panel self-test, eDP capacity, external display and GPU readings', '完成扫描');
  await click('.choice-block .choice-button', 'reject replacing the healthy internal eDP cable', '内屏 eDP 排线通道受限');
  const healthyCableWrongDiagnosis = await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), notice: document.querySelector('.notice-box')?.textContent.trim() })",
    (value) => value?.phase?.includes('定位病根') && value.notice?.includes('排线能力达到 144 Hz') && value.notice.includes('面板自检上限'),
    'wrong-diagnosis feedback separates panel degradation from a full-capacity eDP cable',
  );
  assert.match(healthyCableWrongDiagnosis.notice, /eDP 排线能力达到 144 Hz/);
  await click('.choice-block .choice-button', 'diagnose the laptop internal display panel self-test limit', '笔记本内屏面板时序控制器退化');
  await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), selected: document.querySelector('.scene-focus-card strong')?.textContent.trim(), action: document.querySelector('.repair-card')?.innerText })",
    (value) => value?.phase?.includes('执行修复') && value.selected?.includes('显示器') && value.action?.includes('检修并更换笔记本内屏面板'),
    'the panel diagnosis opens a physical compatible-screen replacement workflow',
  );
  await click('.repair-card button.primary-button', 'power down and remove the degraded laptop panel', '拆下并检查病因部件');
  await waitFor('document.querySelector(\'.missing-part-notice\')?.innerText ?? \'\'', (value) => value.includes('显示器'), 'the 3D laptop screen shows the removed panel state');
  const panelCheckpoint = await waitForClinicCheckpoint(
    (checkpoint) => checkpoint?.caseId === 'PC-139' && checkpoint.phase === 'repair' && checkpoint.selected === 'display' && checkpoint.partRemoved && checkpoint.wrongGuesses === 1,
    'the panel diagnosis, rejected healthy cable guess, and removed panel are checkpointed',
  );
  await devtools.command('Page.reload', { ignoreCache: true });
  await waitFor(
    "Boolean(document.querySelector('nav.game-mode-nav button[aria-controls=\"game-mode-overflow\"]:not(:disabled)'))",
    Boolean,
    'the game shell reopens during the internal display panel repair',
    60_000,
  );
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), status: document.querySelector('.clinic-save-status')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), missing: document.querySelector('.missing-part-notice')?.textContent.trim(), selected: document.querySelector('.scene-focus-card strong')?.textContent.trim() })",
    (value) => value?.caseId?.includes('PC-139') && value.status?.includes('已恢复未结案病例') && value.phase?.includes('执行修复') && value.missing?.includes('显示器') && value.selected?.includes('显示器'),
    'refresh restores the exact removed-panel state and incomplete repair stage',
  );
  assert.deepEqual(await readClinicCheckpoint(), panelCheckpoint, 'refresh must restore the exact PC-139 display panel checkpoint');
  await click('.repair-card button.primary-button', 'install a compatible laptop panel and reconnect its healthy eDP cable', '完成维护并装回');
  await waitFor("document.querySelector('.phase-tag')?.textContent.trim() ?? ''", (value) => value.includes('运行复测'), 'the replacement panel advances to same-load retesting');
  await click('.primary-button', 'retest panel refresh and GPU rendering as separate metrics', '开始复测');
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), result: document.querySelector('.result-card')?.innerText ?? document.querySelector('.completion-card')?.innerText ?? document.body.innerText.slice(-1600), metrics: [...document.querySelectorAll('.metric-card')].map((card) => card.innerText).join('\\n') })",
    (value) => value?.caseId?.includes('PC-139') && value.phase?.includes('诊断完成') && /144 Hz/.test(value.result ?? '') && value.metrics?.includes('PANEL OUTPUT') && value.metrics.includes('144 Hz') && value.metrics.includes('121.6 FPS'),
    'the replacement panel supports 144 Hz while the GPU render rate stays unchanged',
  );
  const panelReport = await waitForClinicReport('PC-139', 'the panel replacement report stores panel/eDP/GPU readings');
  assert.equal(panelReport.parts.find((part) => part.condition === 'root')?.id, 'display', 'the report must identify the laptop display panel as the root cause');
  assert.equal(panelReport.parts.find((part) => part.id === 'displayPanelCable')?.condition, 'normal', 'the report must preserve the healthy internal eDP cable');
  assert.equal(panelReport.parts.find((part) => part.id === 'displayCable')?.condition, 'normal', 'the report must preserve the independent external video path');
  assert.equal(panelReport.metrics.before.displayRefreshHz, 57.6, 'the report must save the degraded panel output');
  assert.equal(panelReport.metrics.after.displayRefreshHz, 144, 'the report must save restored panel output');
  assert.equal(panelReport.metrics.before.displayCableMaxRefreshHz, 144, 'the report must show full eDP capacity before repair');
  assert.equal(panelReport.metrics.after.displayCableMaxRefreshHz, 144, 'the report must show eDP unchanged after panel replacement');
  assert.equal(panelReport.metrics.before.gpuRenderFps, panelReport.metrics.after.gpuRenderFps, 'the report must prove panel replacement did not change GPU render FPS');
  assert.ok(panelReport.metrics.before.fps < panelReport.metrics.after.fps, 'the report must show restored effective game frame rate after panel service');
  assert.ok(panelReport.wrongGuesses >= 1, 'the report must preserve the rejected eDP diagnosis');
  checks.push('PC-139 separates a degraded laptop panel from the healthy eDP cable, external display and GPU; survives mid-repair refresh and records same-load panel/GPU telemetry');
  }

  if (focusedCaseId === 'PC-161') {
  await click('.clinic-domain-filter', 'open the virtual firmware recovery case', '固件');
  await evaluate(`(() => { const picker = document.querySelector('#case-picker'); picker.value = 'PC-161'; picker.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  const firmwareInitial = await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), log: document.querySelector('.maintenance-evidence')?.innerText, width: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth })",
    (value) => value?.caseId?.includes('PC-161') && value.phase?.includes('扫描设备') && value.log?.includes('映像校验失败'),
    'the firmware recovery case loads its interrupted update log',
  );
  assert.equal(firmwareInitial.width, 390, 'PC-161 must exercise the 390 px virtual maintenance screen');
  assert.ok(firmwareInitial.scrollWidth <= firmwareInitial.width, 'PC-161 initial firmware evidence must fit 390 px');
  await click('.action-card button.primary-button', 'scan firmware validation, platform ID, and POST evidence', '完成扫描');
  await click('.choice-block .choice-button', 'reject a healthy motherboard recovery-controller diagnosis', '主板恢复控制器或插槽损坏');
  const healthyBoardFeedback = await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), notice: document.querySelector('.notice-box')?.textContent.trim() })",
    (value) => value?.phase?.includes('定位病根') && value.notice?.includes('恢复控制器') && value.notice?.includes('映像校验失败'),
    'wrong hardware diagnosis feedback points back to the firmware checksum evidence',
  );
  assert.match(healthyBoardFeedback.notice, /映像校验失败/);
  await click('.choice-block .choice-button', 'diagnose the interrupted firmware image', '中断更新造成固件映像校验失败');
  await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), root: document.querySelector('.scene-focus-card strong')?.textContent.trim(), actions: document.querySelectorAll('.maintenance-action').length })",
    (value) => value?.phase?.includes('执行修复') && value.root?.includes('固件') && value.actions === 4,
    'the firmware diagnosis opens the model-matched virtual recovery console',
  );
  await click('.maintenance-action', 'attempt a neighboring board firmware image', '刷入接口相同的另一款主板固件');
  await click('.repair-card button.primary-button', 'submit the mismatched board image for validation', '执行所选处置并复测');
  const mismatchedImage = await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), notice: document.querySelector('.notice-box')?.textContent.trim() })",
    (value) => value?.phase?.includes('执行修复') && value.notice?.includes('映像与板型/修订不匹配'),
    'the virtual recovery console rejects an image from a merely similar board',
  );
  assert.match(mismatchedImage.notice, /不能执行/);
  await click('.maintenance-action', 'select the platform-matched, validated recovery image', '核对板型/修订与映像校验');
  await devtools.command('Emulation.setDeviceMetricsOverride', { width: 320, height: 780, deviceScaleFactor: 1, mobile: true });
  const firmwareRepairViewport = await waitFor(
    "(() => { const root = document.documentElement; const button = [...document.querySelectorAll('.maintenance-action')].find((item) => item.textContent.includes('核对板型/修订')); const bounds = button?.getBoundingClientRect(); return { width: root.clientWidth, scrollWidth: root.scrollWidth, button: bounds ? { left: bounds.left, right: bounds.right, height: bounds.height } : null }; })()",
    (value) => value?.width === 320 && value.button,
    'the matched firmware repair action fits the 320 px touch layout',
  );
  assert.ok(firmwareRepairViewport.scrollWidth <= firmwareRepairViewport.width, 'PC-161 repair actions must not overflow at 320 px');
  assert.ok(firmwareRepairViewport.button.left >= -1 && firmwareRepairViewport.button.right <= 321 && firmwareRepairViewport.button.height >= 44,
    'the PC-161 firmware recovery action must fit and retain a 44 px touch target');
  const firmwareCheckpoint = await waitForClinicCheckpoint(
    (checkpoint) => checkpoint?.caseId === 'PC-161' && checkpoint.phase === 'repair' && checkpoint.maintenanceActionId === 'restore-verified-firmware-image' && checkpoint.wrongGuesses === 2,
    'the wrong diagnosis, rejected mismatched image, and safe action are checkpointed',
  );
  await devtools.command('Page.reload', { ignoreCache: true });
  await waitFor(
    "Boolean(document.querySelector('nav.game-mode-nav button[aria-controls=\"game-mode-overflow\"]:not(:disabled)'))",
    Boolean,
    'the game shell reloads during the virtual firmware recovery',
    60_000,
  );
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), status: document.querySelector('.clinic-save-status')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), selected: document.querySelector('.maintenance-action-selected')?.textContent.trim() })",
    (value) => value?.caseId?.includes('PC-161') && value.status?.includes('已恢复未结案病例') && value.phase?.includes('执行修复') && value.selected?.includes('核对板型/修订'),
    'refresh restores the selected matched firmware recovery action and incomplete stage',
  );
  assert.deepEqual(await readClinicCheckpoint(), firmwareCheckpoint, 'refresh must restore the exact PC-161 maintenance checkpoint');
  await click('.repair-card button.primary-button', 'apply the verified firmware recovery without interrupting it', '执行所选处置并复测');
  await waitFor("document.querySelector('.phase-tag')?.textContent.trim() ?? ''", (value) => value.includes('运行复测'), 'firmware recovery advances to same-platform POST retesting');
  await click('.primary-button', 'retest the same virtual motherboard boot chain', '开始复测');
  const firmwareResult = await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), result: document.querySelector('.result-card')?.innerText ?? document.querySelector('.completion-card')?.innerText ?? document.body.innerText.slice(-1200), metrics: [...document.querySelectorAll('.metric-card')].map((card) => card.innerText).join('\\n') })",
    (value) => value?.caseId?.includes('PC-161') && value.phase?.includes('诊断完成') && value.metrics?.includes('就绪'),
    'the repaired firmware image passes the same-platform boot check',
  );
  assert.match(firmwareResult.metrics, /SYSTEM POST\s+就绪/, 'the successful retest must show a ready POST state');
  assert.match(firmwareResult.result, /启动链|固件|POST/);
  const firmwareReport = await waitForClinicReport('PC-161', 'the firmware recovery report saves the before/after boot state');
  assert.equal(firmwareReport.parts.find((part) => part.condition === 'root')?.id, 'firmware', 'the saved report must identify firmware as root');
  assert.equal(firmwareReport.parts.find((part) => part.id === 'motherboard')?.condition, 'normal', 'the report must retain the healthy recovery controller and board');
  assert.equal(firmwareReport.parts.find((part) => part.id === 'memory')?.condition, 'normal', 'the report must retain the healthy DIMM control');
  assert.equal(firmwareReport.metrics.before.bootStatus, '固件检查失败', 'the report must save the original firmware-stage failure');
  assert.equal(firmwareReport.metrics.after.bootStatus, '就绪', 'the report must save successful boot-chain handoff');
  assert.ok(firmwareReport.wrongGuesses >= 2, 'the report must preserve wrong hardware diagnosis and mismatched-image attempt');
  checks.push('PC-161 separates interrupted firmware-image recovery from healthy board/RAM/OS controls, rejects mismatched images, resumes after refresh, and passes same-platform POST at 320 px');
  }

  // The full clinic catalog 320 px scene and diagnosis audit runs once with the PC-139 matrix pass.
  if (['PC-139', 'PC-140', 'PC-141', 'PC-142', 'PC-143'].includes(focusedCaseId) &&
      (focusedCaseId === 'PC-139' || process.env.PCWORLD_BROWSER_TEST_FULL_MOBILE_MATRIX === 'true')) {
  await click('.clinic-domain-filter', 'show the full clinic catalog for the narrow-screen case audit', '全部');
  const catalogIds = await evaluate("[...document.querySelector('#case-picker').options].map((option) => option.value)");
  assert.deepEqual(catalogIds.sort(), [...allClinicCaseIds].sort(), 'all released clinic cases must be selectable in the complete catalog');
  for (const caseId of allClinicCaseIds) {
    await evaluate(`(() => { const picker = document.querySelector('#case-picker'); picker.value = ${JSON.stringify(caseId)}; picker.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
    const state = await waitFor(
      "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), title: document.querySelector('.case-title')?.textContent.trim(), reading: document.querySelector('.scene-focus-card')?.innerText, canvas: Boolean(document.querySelector('.scene-object canvas')), width: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth })",
      (value) => value?.caseId?.includes(caseId) && value.phase?.includes('扫描设备') && value.canvas,
      `clinic case ${caseId} loads its initial scene at a 320 px viewport`,
    );
    assert.equal(state.width, 320, `${caseId}: the narrow viewport must remain 320 px`);
    assert.ok(state.scrollWidth <= state.width, `${caseId}: the initial clinic screen must not overflow horizontally`);
    assert.ok(state.title || state.reading, `${caseId}: the loaded clinic screen must expose case context`);
    await click('.action-card button.primary-button', `scan ${caseId} before checking its diagnostic layout`, '完成扫描');
    const diagnosisState = await waitFor(
      "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), choices: document.querySelectorAll('.choice-block .choice-button').length, width: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth })",
      (value) => value?.caseId?.includes(caseId) && value.phase?.includes('定位病根') && value.choices > 0,
      `clinic case ${caseId} exposes diagnosis choices at a 320 px viewport`,
    );
    assert.equal(diagnosisState.width, 320, `${caseId}: the diagnosis viewport must remain 320 px`);
    assert.ok(diagnosisState.scrollWidth <= diagnosisState.width, `${caseId}: the diagnosis screen must not overflow horizontally`);
    await click('.icon-button[aria-label="重新开始当前病例"]', `reset the isolated ${caseId} diagnostic after the layout check`, '');
    await waitFor(
      "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim() })",
      (value) => value?.caseId?.includes(caseId) && value.phase?.includes('扫描设备'),
      `clinic case ${caseId} returns to its scan stage after the isolated layout check`,
    );
  }
  checks.push(`all ${allClinicCaseIds.length} clinic cases load their scene and expose diagnostic choices without horizontal overflow at 320 px`);
  }

  if (focusedCaseId === 'PC-132') {
  await click('.clinic-domain-filter', 'open the graphics-card PCIe slot case', '硬件');
  await evaluate(`(() => { const picker = document.querySelector('#case-picker'); picker.value = 'PC-132'; picker.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), reading: document.querySelector('.scene-focus-card')?.innerText })",
    (value) => value?.caseId?.includes('PC-132') && value.phase?.includes('扫描设备') && value.reading?.includes('Gen 3 ×4') && value.reading.includes('4 GB/s'),
    'the clinic presents the reduced GPU PCIe link beside the interactive slot',
  );
  await click('.action-card button.primary-button', 'scan GPU health, power, driver and PCIe training', '完成扫描');
  await click('.choice-block .choice-button', 'reject replacing the healthy GPU core', '显卡核心或显存损坏');
  const gpuWrongDiagnosis = await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), notice: document.querySelector('.notice-box')?.textContent.trim() })",
    (value) => value?.phase?.includes('定位病根') && value.notice?.includes('PCIe') && value.notice.includes('供数'),
    'diagnostic feedback separates a healthy GPU core from the under-trained data link',
  );
  assert.match(gpuWrongDiagnosis.notice, /PCIe 链路供数不足/);
  await click('.choice-block .choice-button', 'diagnose the GPU PCIe slot contact fault', '显卡 PCIe 插槽 / 通道训练不足');
  await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), selected: document.querySelector('.scene-focus-card strong')?.textContent.trim(), action: document.querySelector('.repair-card')?.innerText })",
    (value) => value?.phase?.includes('执行修复') && value.selected?.includes('PCIe') && value.action?.includes('插槽'),
    'the correct diagnosis selects the PCIe slot for physical inspection',
  );
  await click('.repair-card button.primary-button', 'power down and remove the GPU for slot inspection', '拆下并检查病因部件');
  await waitFor('document.querySelector(\'.missing-part-notice\')?.innerText ?? \'\'', (value) => value.includes('PCIe'), 'the slot repair scene shows the GPU link inspection state');
  await click('.repair-card button.primary-button', 'reseat and lock the healthy GPU in its PCIe slot', '完成维护并装回');
  await waitFor("document.querySelector('.phase-tag')?.textContent.trim() ?? ''", (value) => value.includes('运行复测'), 'the repaired PCIe link advances to fixed-load retesting');
  await click('.primary-button', 'retest the same high-detail game workload', '开始复测');
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), result: document.querySelector('.result-card')?.innerText ?? document.querySelector('.completion-card')?.innerText ?? document.body.innerText.slice(-1600) })",
    (value) => value?.caseId?.includes('PC-132') && value.phase?.includes('诊断完成') && /120\.8|120 FPS/.test(value.result ?? ''),
    'the reseated GPU restores the same-load FPS goal',
  );
  const gpuPcieReport = await waitForClinicReport('PC-132', 'the PCIe repair report stores link training and performance readings');
  assert.equal(gpuPcieReport.parts.find((part) => part.condition === 'root')?.id, 'gpuPcieSlot', 'the report must identify the GPU slot as root');
  assert.equal(gpuPcieReport.parts.find((part) => part.id === 'gpu')?.condition, 'complication', 'the report must distinguish the starved GPU from damaged silicon');
  assert.equal(gpuPcieReport.parts.find((part) => part.id === 'gpuPowerCable')?.condition, 'normal', 'the report must preserve the healthy GPU power lead');
  assert.equal(gpuPcieReport.metrics.before.gpuPcieGeneration, 3, 'the report must save the lower trained generation');
  assert.equal(gpuPcieReport.metrics.after.gpuPcieGeneration, 4, 'the report must save the restored generation');
  assert.equal(gpuPcieReport.metrics.before.gpuPcieLaneCount, 4, 'the report must save the reduced lane count');
  assert.equal(gpuPcieReport.metrics.after.gpuPcieLaneCount, 16, 'the report must save the restored lane count');
  assert.equal(gpuPcieReport.metrics.before.gpuPcieLinkCapacityGbps, 4, 'the report must save the constrained training-model capacity');
  assert.equal(gpuPcieReport.metrics.after.gpuPcieLinkCapacityGbps, 32, 'the report must save the repaired training-model capacity');
  assert.equal(gpuPcieReport.metrics.before.fps, 68.1, 'the report must save the seeded low-link FPS');
  assert.equal(gpuPcieReport.metrics.after.fps, 120.8, 'the report must save the same-load repaired FPS');
  assert.ok(gpuPcieReport.wrongGuesses >= 1, 'the report must preserve the rejected GPU-core diagnosis');
  checks.push('PC-132 repairs a GPU PCIe slot contact fault, preserves healthy GPU/power/driver parts, and records training/FPS telemetry');
  }

  await click('.clinic-domain-filter', 'show the complete clinic list again', '全部');
  await evaluate(`(() => { const picker = document.querySelector('#case-picker'); picker.value = 'PC-014'; picker.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim() })",
    (value) => value?.caseId?.includes('PC-014') && value.phase?.includes('扫描设备'),
    'the original hardware checkpoint scenario can be reopened after the software report is saved',
  );
  await click('.action-card button.primary-button', 'finish the initial scan', '完成扫描');
  await click('.choice-block .choice-button', 'record one incorrect root cause', 'CPU');
  await click('.choice-block .choice-button', 'identify the upstream cooling cause', '散热');
  await click('.repair-card button.primary-button', 'remove the faulty cooler', '拆下并检查病因部件');
  const savedCheckpoint = await waitForClinicCheckpoint(
    (checkpoint) => checkpoint?.caseId === 'PC-014' && checkpoint.phase === 'repair' && checkpoint.wrongGuesses === 1 && checkpoint.partRemoved,
    'the clinic case phase, one failed guess, and removed component are checkpointed',
  );
  const beforeRefresh = await evaluate("({ caseId: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), notice: document.querySelector('.notice-box')?.textContent.trim(), missing: document.querySelector('.missing-part-notice')?.textContent.trim() })");
  assert.match(beforeRefresh.phase, /执行修复/);
  assert.match(beforeRefresh.missing, /缺件占位/);
  checks.push('the current case, repair stage, mistake count, selected root cause, and physical removal state are persisted');

  await devtools.command('Page.reload', { ignoreCache: true });
  await waitFor(
    "Boolean(document.querySelector('nav.game-mode-nav button[aria-controls=\"game-mode-overflow\"]:not(:disabled)'))",
    Boolean,
    'the game shell reopens after refresh',
    60_000,
  );
  await waitFor(
    "({ caseId: document.querySelector('.case-id')?.textContent.trim(), status: document.querySelector('.clinic-save-status')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), missing: document.querySelector('.missing-part-notice')?.textContent.trim(), selected: document.querySelector('.scene-focus-card strong')?.textContent.trim() })",
    (value) => value?.caseId?.includes(savedCheckpoint.caseId) && value.status?.includes('已恢复未结案病例') && value.phase?.includes('执行修复') && value.missing?.includes('缺件占位') && value.selected === '散热系统',
    'the exact incomplete clinic case, repair stage, selected component, and removed-part state are restored after refresh',
  );
  const restoredCheckpoint = await readClinicCheckpoint();
  assert.deepEqual(restoredCheckpoint, savedCheckpoint, 'refresh must restore the same clinic checkpoint state');
  checks.push('refresh restores the pinned case snapshot, mistake count, repair status, and notice');
  console.log(JSON.stringify({ status: 'passed', checks }, null, 2));
} finally {
  if (devtools?.socket.readyState === WebSocket.OPEN) devtools.socket.close();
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
      try {
        await rm(profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 });
      } catch (error) {
        cleanupError = error;
      }
    }
  }
}
if (cleanupError) throw cleanupError;
