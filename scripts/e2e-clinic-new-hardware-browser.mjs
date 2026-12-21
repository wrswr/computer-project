import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile, rm, mkdtemp } from 'node:fs/promises';
import { createServer as createTcpServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';

const webOrigin = process.env.PCWORLD_BROWSER_TEST_WEB ?? 'http://127.0.0.1:5173';
const catalog = JSON.parse(await readFile(new URL('../src/content/cases-data.json', import.meta.url), 'utf8'));
const edgePath = [
  process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
  process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
].filter(Boolean).find(existsSync);
assert.ok(edgePath, 'Microsoft Edge is required for the clinic hardware case walkthrough.');

let edge;
let devtools;
let profile;
let testError;
let cleanupError;
const checks = [];
let expectedClinicContentVersion = null;
let retiredClinicReport = null;

async function reservePort() {
  const server = createTcpServer();
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not allocate an Edge debugging port.');
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  return address.port;
}

function connect(endpoint) {
  const socket = new WebSocket(endpoint);
  let nextId = 0;
  const pending = new Map();
  const ready = new Promise((resolve, reject) => { socket.once('open', resolve); socket.once('error', reject); });
  socket.on('message', (raw) => {
    const message = JSON.parse(raw.toString());
    if (!pending.has(message.id)) return;
    const item = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) item.reject(new Error(message.error.message));
    else item.resolve(message.result);
  });
  return {
    socket,
    ready,
    command(method, params = {}) {
      const id = ++nextId;
      return new Promise((resolve, reject) => { pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params })); });
    },
  };
}

async function evaluate(expression) {
  const result = await devtools.command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
  return result.result?.value;
}

async function waitFor(expression, predicate, label, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  let value;
  while (Date.now() < deadline) {
    value = await evaluate(expression);
    if (predicate(value)) return value;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(label + ' timed out; last value: ' + JSON.stringify(value));
}

async function click(selector, label, text = '') {
  const expression = "(() => { const items = [...document.querySelectorAll(" + JSON.stringify(selector) + ")]; const button = items.find((item) => !item.disabled && item.textContent.includes(" + JSON.stringify(text) + ")); if (!button) return { clicked: false, items: items.map((item) => ({ text: item.textContent.trim(), disabled: item.disabled })) }; button.click(); return { clicked: true }; })()";
  const result = await evaluate(expression);
  assert.equal(result?.clicked, true, 'button unavailable: ' + label + ' ' + JSON.stringify(result));
}

async function selectValue(selector, value) {
  return evaluate("(() => { const element = document.querySelector(" + JSON.stringify(selector) + "); if (!element) return false; const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set; setter.call(element, " + JSON.stringify(value) + "); element.dispatchEvent(new Event('change', { bubbles: true })); return true; })()");
}

async function seedProgress(completedCaseIds, lastCaseId) {
  return evaluate("(async () => { const db = await new Promise((resolve, reject) => { const request = indexedDB.open('pc-world'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); }); const tx = db.transaction('player-progress', 'readwrite'); const store = tx.objectStore('player-progress'); const request = store.get('local-player'); request.onsuccess = () => { const progress = request.result; progress.completedCaseIds = [...new Set([...(progress.completedCaseIds ?? []), ..." + JSON.stringify(completedCaseIds) + "])]; progress.lastCaseId = " + JSON.stringify(lastCaseId) + "; progress.clinicCheckpoint = null; store.put(progress, 'local-player'); }; await new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error); }); db.close(); return true; })()");
}

async function seedRetiredClinicReport() {
  return evaluate("(async () => { const [catalog, clinic, records] = await Promise.all([import('/src/content/clinic-case-catalog.ts'), import('/src/simulation/clinic-scenarios.ts'), import('/src/game/clinic-record.ts')]); const loaded = await catalog.fetchClinicCaseAtVersion('PC-014', 'campaign-1.5.84'); if (!loaded) throw new Error('Retired PC-014 release is unavailable.'); const gameCase = loaded.gameCase; const before = clinic.createClinicSimulation(gameCase); const after = clinic.createClinicSimulation(gameCase, true); const parts = gameCase.choices.map(({ id }) => { const reading = gameCase.partReadings[id]; const condition = gameCase.componentConditions[id] ?? 'normal'; return { id, condition, role: reading.role, beforeReading: clinic.readClinicPart(gameCase, id, before).initial, afterReading: clinic.readClinicPart(gameCase, id, after).repaired, explanation: gameCase.rootCauseExplanations?.[id] ?? reading.causeExplanation }; }); const record = records.createClinicCaseRecord({ gameCase, contentVersion: loaded.contentVersion, parts, before: before.metrics, after: after.metrics, score: 91, wrongGuesses: 1, completedAt: 1765000000000 }); const db = await new Promise((resolve, reject) => { const request = indexedDB.open('pc-world'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); }); const tx = db.transaction('player-progress', 'readwrite'); const store = tx.objectStore('player-progress'); const request = store.get('local-player'); request.onsuccess = () => { const progress = request.result; progress.clinicCaseRecords = [...(progress.clinicCaseRecords ?? []).filter((item) => item.id !== record.id), record]; progress.lastCaseId = 'PC-014'; progress.clinicCheckpoint = null; store.put(progress, 'local-player'); }; await new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error); }); db.close(); return { caseId: gameCase.id, contentVersion: loaded.contentVersion, seed: gameCase.seed, headline: gameCase.headline.join(' ') }; })()");
}

async function waitClinicShell() {
  await waitFor("Boolean(document.querySelector('nav.game-mode-nav button[aria-controls=\"game-mode-overflow\"]:not(:disabled)'))", Boolean, 'game shell loads', 60_000);
}

async function openClinic() {
  await click('nav.game-mode-nav button[aria-controls="game-mode-overflow"]', 'open more game modes', '更多');
  await click('#game-mode-overflow button', 'open the computer clinic', '电脑门诊');
  await waitFor("Boolean(document.querySelector('#case-picker option[value=\"PC-014\"]'))", Boolean, 'clinic case picker loads', 60_000);
}

async function runCase(caseId, expectedFps, options = {}) {
  const expectedVersion = options.expectedVersion ?? expectedClinicContentVersion;
  const loadedVersionedCase = options.resumeCheckpoint
    ? await evaluate("(async () => (await import('/src/content/clinic-case-catalog.ts')).fetchClinicCaseAtVersion(" + JSON.stringify(caseId) + ", " + JSON.stringify(expectedVersion) + "))()")
    : null;
  const gameCase = loadedVersionedCase?.gameCase ?? catalog.cases.find((item) => item.id === caseId);
  assert.ok(gameCase, caseId + ' exists in source catalog');
  if (options.resumeCheckpoint) {
    assert.equal(loadedVersionedCase.contentVersion, expectedVersion, caseId + ' loads the exact retired release for resumed play');
  }
  const correctChoice = gameCase.choices.find((item) => item.id === gameCase.rootCause);
  const wrongChoice = gameCase.choices.find((item) => item.id !== gameCase.rootCause);
  const replacementId = gameCase.replacementPlan?.compatiblePartIds[0];
  const wrongPartId = gameCase.replacementPlan?.optionPartIds.find((id) => !gameCase.replacementPlan.compatiblePartIds.includes(id));
  if (!options.resumeCheckpoint) {
    const completedBefore = catalog.cases.slice(0, catalog.cases.findIndex((item) => item.id === caseId)).map((item) => item.id);
    await seedProgress(completedBefore, caseId);
    const previousTime = await evaluate('performance.timeOrigin');
    await devtools.command('Page.reload', { ignoreCache: true });
    await waitFor('performance.timeOrigin', (value) => value !== previousTime, caseId + ' reloads the unlocked campaign state');
    await waitClinicShell();
    await openClinic();
    const selectedCase = await waitFor("(() => { const picker = document.querySelector('#case-picker'); return { id: document.querySelector('.case-id')?.textContent ?? '', value: picker?.value, enabled: Boolean(picker && !picker.disabled), options: [...picker?.options ?? []].map((option) => option.value) }; })()", (value) => value?.id.includes(caseId) && value.value === caseId && value.enabled && value.options.includes(caseId), caseId + ' finishes loading its saved unlocked case');
    assert.equal(selectedCase.value, caseId);
  }
  await waitFor("({ id: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim() })", (value) => value?.id?.includes(caseId) && value.phase?.includes('扫描设备'), caseId + ' starts in scan phase');

  const partCount = await evaluate("document.querySelectorAll('.part-row').length");
  assert.ok(partCount > 0, caseId + ' exposes hardware evidence rows');
  for (let index = 0; index < partCount; index += 1) {
    await evaluate("document.querySelectorAll('.part-row')[" + index + "]?.click(); true");
  }
  await click('.action-card button.primary-button', caseId + ' submit component scan', '完成扫描');
  await waitFor("document.querySelector('.phase-tag')?.textContent.trim() ?? ''", (text) => text.includes('定位病根'), caseId + ' advances to diagnosis');
  await click('.choice-block .choice-button', caseId + ' test a plausible wrong diagnosis', wrongChoice.label);
  const wrongFeedback = await waitFor("document.querySelector('.notice-box')?.textContent.trim() ?? ''", (text) => Boolean(text), caseId + ' explains the false lead');
  assert.ok(wrongFeedback.length > 5);
  await click('.choice-block .choice-button', caseId + ' select evidence-backed diagnosis', correctChoice.label);
  await waitFor("document.querySelector('.phase-tag')?.textContent.trim() ?? ''", (text) => text.includes('执行修复'), caseId + ' opens repair');

  await click('.repair-card button.primary-button', caseId + ' remove fault component', '拆下并检查病因部件');
  let checks = 0;
  if (gameCase.replacementPlan) {
    assert.equal(await selectValue('#spare-part-select', wrongPartId), true, caseId + ' offers a deliberately incompatible part');
    const rejectedPart = await waitFor("({ feedback: document.querySelector('.spare-feedback')?.textContent.trim() ?? '', disabled: document.querySelector('.repair-card button.primary-button')?.disabled })", (value) => Boolean(value.feedback), caseId + ' blocks the incompatible replacement');
    assert.equal(rejectedPart.disabled, true, caseId + ' must prevent the wrong part from installing');
    assert.equal(await selectValue('#spare-part-select', replacementId), true, caseId + ' offers the compatible replacement');
    const acceptedPart = await waitFor("({ feedback: document.querySelector('.spare-feedback')?.textContent.trim() ?? '', disabled: document.querySelector('.repair-card button.primary-button')?.disabled })", (value) => value.feedback.includes('规格符合') && value.disabled === false, caseId + ' validates the compatible replacement');
    assert.equal(acceptedPart.disabled, false);
    checks = await evaluate("[...document.querySelectorAll('.pre-repair-checks input[type=checkbox]')].length");
    if (checks > 0) await evaluate("document.querySelectorAll('.pre-repair-checks input[type=checkbox]').forEach((input) => { if (!input.checked) input.click(); }); true");
    await click('.repair-card button.primary-button', caseId + ' install after completing safety steps', '安装备件并装回');
  } else {
    await click('.repair-card button.primary-button', caseId + ' complete the virtual maintenance', '完成维护并装回');
  }
  await waitFor("document.querySelector('.phase-tag')?.textContent.trim() ?? ''", (text) => text.includes('运行复测'), caseId + ' enters retest');
  await click('.result-preview .primary-button', caseId + ' run same-load retest', '开始复测');
  const reportText = await waitFor("({ phase: document.querySelector('.phase-tag')?.textContent.trim(), report: document.querySelector('.clinic-case-record')?.innerText ?? '' })", (value) => value?.phase?.includes('诊断完成') && value.report.includes(caseId), caseId + ' creates a completed report');
  assert.ok(reportText.report.includes(caseId));
  assert.ok(reportText.report.includes('内容版本 · ' + expectedVersion), caseId + ' visibly identifies the source content release');
  const report = await waitFor("(async () => { const progress = await (async () => { const db = await new Promise((resolve, reject) => { const req = indexedDB.open('pc-world'); req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); }); const value = await new Promise((resolve, reject) => { const req = db.transaction('player-progress', 'readonly').objectStore('player-progress').get('local-player'); req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); }); db.close(); return value; })(); return progress?.clinicCaseRecords?.filter((item) => item.caseId === " + JSON.stringify(caseId) + ").at(-1) ?? null; })()", (value) => value?.contentVersion === expectedVersion, caseId + ' persists its repair report');
  assert.equal(report.contentVersion, expectedVersion, caseId + ' persists its exact source release in the report');
  if (replacementId) assert.equal(report.repair.installedPart.id, replacementId);
  if (expectedFps !== undefined) assert.ok(Math.abs(report.metrics.after.fps - expectedFps) < 0.11, caseId + ' report records the expected same-load FPS');
  let historicalCompletion;
  if (caseId === 'PC-014' && options.reopenRetiredReport !== false) {
    await click('.clinic-record-history > summary', caseId + ' open the saved retired-release report', '之前的结案档案');
    await click('.clinic-record-history-list .clinic-record-replay-action button', caseId + ' reopen the retired release from its report', '按此版本重开病例');
    const replayed = await waitFor("({ id: document.querySelector('.case-id span')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), notice: document.querySelector('.notice-box')?.textContent.trim() ?? '' })", (value) => value?.id === caseId && value.phase?.includes('扫描设备') && value.notice.includes('campaign-1.5.84'), caseId + ' reloads the retired immutable report version');
    assert.equal(replayed.id, caseId);
    const savedReplay = await waitFor("(async () => { const db = await new Promise((resolve, reject) => { const request = indexedDB.open('pc-world'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); }); const progress = await new Promise((resolve, reject) => { const request = db.transaction('player-progress', 'readonly').objectStore('player-progress').get('local-player'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); }); db.close(); return { lastCaseId: progress?.lastCaseId, checkpoint: progress?.clinicCheckpoint }; })()", (value) => value?.lastCaseId === caseId && value.checkpoint?.contentVersion === 'campaign-1.5.84', caseId + ' saves the retired-version replay checkpoint');
    assert.equal(savedReplay.checkpoint.gameCase.id, caseId);
    assert.equal(savedReplay.checkpoint.gameCase.headline.join(' '), retiredClinicReport.headline);
    const previousTime = await evaluate('performance.timeOrigin');
    await devtools.command('Page.reload', { ignoreCache: true });
    await waitFor('performance.timeOrigin', (value) => value !== previousTime, caseId + ' refreshes its retired-version checkpoint');
    const resumed = await waitFor("({ id: document.querySelector('.case-id span')?.textContent.trim(), status: document.querySelector('.clinic-save-status')?.textContent.trim() ?? '', phase: document.querySelector('.phase-tag')?.textContent.trim() ?? '' })", (value) => value?.id === caseId && value.status.includes('已恢复未结案病例') && value.phase.includes('扫描设备'), caseId + ' resumes the retired-version case after refresh');
    assert.equal(resumed.id, caseId);
    const restoredVersion = await evaluate("(async () => { const db = await new Promise((resolve, reject) => { const request = indexedDB.open('pc-world'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); }); const progress = await new Promise((resolve, reject) => { const request = db.transaction('player-progress', 'readonly').objectStore('player-progress').get('local-player'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); }); db.close(); return progress?.clinicCheckpoint?.contentVersion; })()");
    assert.equal(restoredVersion, 'campaign-1.5.84');
    historicalCompletion = await runCase(caseId, undefined, { resumeCheckpoint: true, reopenRetiredReport: false, expectedVersion: 'campaign-1.5.84' });
    assert.equal(historicalCompletion.contentVersion, 'campaign-1.5.84');
    assert.equal(historicalCompletion.seed, retiredClinicReport.seed, 'retired-version retest must keep the original report seed');
    assert.equal(historicalCompletion.beforeFps, 24.3, 'retired-version report must recalculate the original fault metrics');
    assert.equal(historicalCompletion.afterFps, 121.6, 'retired-version report must recalculate the repaired metrics');
    assert.equal(historicalCompletion.score, 85, 'the retired report is recalculated by the clinic scoring rule: 100 minus one wrong diagnosis penalty');
    assert.equal(historicalCompletion.wrongGuesses, 1);
  }
  if (caseId === 'PC-158') {
    await click('.clinic-record-replay-action button', caseId + ' reopen the report source release', '按此版本重开病例');
    const replayed = await waitFor("({ id: document.querySelector('.case-id span')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), notice: document.querySelector('.notice-box')?.textContent.trim() ?? '' })", (value) => value?.id === caseId && value.phase?.includes('扫描设备') && value.notice.includes(expectedClinicContentVersion), caseId + ' reloads the exact immutable case version');
    assert.equal(replayed.id, caseId);
    const savedReplay = await waitFor("(async () => { const db = await new Promise((resolve, reject) => { const request = indexedDB.open('pc-world'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); }); const progress = await new Promise((resolve, reject) => { const request = db.transaction('player-progress', 'readonly').objectStore('player-progress').get('local-player'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); }); db.close(); return { lastCaseId: progress?.lastCaseId, contentVersion: progress?.clinicCheckpoint?.contentVersion }; })()", (value) => value?.lastCaseId === caseId && value.contentVersion === expectedClinicContentVersion, caseId + ' saves the exact-version replay checkpoint');
    assert.equal(savedReplay.contentVersion, expectedClinicContentVersion);
  }
  return { id: caseId, diagnosis: gameCase.rootCause, replacement: replacementId ?? null, contentVersion: report.contentVersion, seed: report.seed, score: report.score, wrongGuesses: report.wrongGuesses, beforeFps: report.metrics.before.fps, afterFps: report.metrics.after.fps, wrongPartRejected: Boolean(replacementId), safetyChecks: checks, historicalCompletion };
}

try {
  const health = await fetch(webOrigin, { signal: AbortSignal.timeout(8_000) });
  assert.equal(health.ok, true, 'game dev server is unavailable at ' + webOrigin);
  const latest = await fetch('http://127.0.0.1:3000/api/content/latest', { signal: AbortSignal.timeout(8_000) });
  assert.equal(latest.ok, true, 'local content release API is unavailable');
  const latestPayload = await latest.json();
  assert.match(latestPayload.release?.content_version ?? '', /^[A-Za-z0-9][A-Za-z0-9._-]{2,99}$/, 'the active clinic release has a valid immutable version');
  expectedClinicContentVersion = latestPayload.release.content_version;
  const port = await reservePort();
  profile = await mkdtemp(path.join(path.resolve(os.tmpdir()), 'pcw-new-clinic-hardware-'));
  edge = spawn(edgePath, [
    '--headless=new', '--no-first-run', '--disable-extensions', '--disable-background-mode',
    '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader',
    '--disable-breakpad', '--disable-crash-reporter', '--disable-features=Crashpad',
    '--remote-debugging-port=' + port, '--user-data-dir=' + profile, 'about:blank',
  ], { windowsHide: true, stdio: 'ignore' });
  for (let attempt = 0; attempt < 300; attempt += 1) {
    if (edge.exitCode !== null) throw new Error('Isolated Edge exited before DevTools was ready.');
    try {
      const tabs = await fetch('http://127.0.0.1:' + port + '/json/list').then((response) => response.json());
      const target = tabs.find((item) => item.type === 'page' && item.webSocketDebuggerUrl);
      if (target) { devtools = connect(target.webSocketDebuggerUrl.replace('localhost', '127.0.0.1')); await devtools.ready; await devtools.command('Runtime.enable'); await devtools.command('Page.enable'); break; }
    } catch { /* Edge is still starting. */ }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert.ok(devtools, 'Isolated Edge DevTools did not become ready.');
  await devtools.command('Page.navigate', { url: webOrigin + '/' });
  await waitClinicShell();
  await click('nav.game-mode-nav button[aria-controls="game-mode-overflow"]', 'open more game modes', '更多');
  await click('#game-mode-overflow button', 'open Hardware Encyclopedia to initialize the test profile', '硬件图鉴');
  await waitFor('document.querySelectorAll(".lesson-answer:not(:disabled)").length', (count) => count > 0, 'hardware lesson initializes');
  const retiredClinic = await evaluate("(async () => { const catalog = await import('/src/content/clinic-case-catalog.ts'); const loaded = await catalog.fetchClinicCaseAtVersion('PC-014', 'campaign-1.5.84'); return loaded ? { caseId: loaded.gameCase.id, contentVersion: loaded.contentVersion } : null; })()");
  assert.deepEqual(retiredClinic, { caseId: 'PC-014', contentVersion: 'campaign-1.5.84' }, 'the client must load an immutable retired clinic release for historical replay');
  const answerCount = await evaluate('document.querySelectorAll(".lesson-answer:not(:disabled)").length');
  let saved = false;
  for (let index = 0; index < answerCount && !saved; index += 1) {
    await evaluate("document.querySelectorAll('.lesson-answer:not(:disabled)')[" + index + "]?.click(); true");
    saved = await waitFor("(async () => { const db = await new Promise((resolve, reject) => { const req = indexedDB.open('pc-world'); req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); }); const value = await new Promise((resolve, reject) => { const req = db.transaction('player-progress', 'readonly').objectStore('player-progress').get('local-player'); req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); }); db.close(); return value?.schemaVersion >= 26; })()", Boolean, 'local profile initializes', 3_000).catch(() => false);
  }
  assert.equal(saved, true, 'the local player profile must exist before the isolated clinic setup');
  retiredClinicReport = await seedRetiredClinicReport();
  assert.equal(retiredClinicReport.contentVersion, 'campaign-1.5.84');
  const initializedTime = await evaluate('performance.timeOrigin');
  await devtools.command('Page.reload', { ignoreCache: true });
  await waitFor('performance.timeOrigin', (value) => value !== initializedTime, 'retired report fixture persists before the playthrough');
  await waitClinicShell();
  const starter = await runCase('PC-014');
  checks.push({ ...starter, retiredReportReplay: true, retiredCheckpointRefresh: true });
  const first = await runCase('PC-158', 118.5);
  checks.push(first);
  const second = await runCase('PC-159', 120.9);
  checks.push(second);
  console.log(JSON.stringify({ status: 'passed', release: latestPayload.release.content_version, retiredClinicRelease: retiredClinic.contentVersion, retiredReportReplay: retiredClinicReport.contentVersion, checks }, null, 2));
} catch (error) {
  testError = error;
} finally {
  if (devtools?.socket.readyState === WebSocket.OPEN) devtools.socket.close();
  if (edge?.pid && process.platform === 'win32') {
    await new Promise((resolve) => {
      const killer = spawn('taskkill.exe', ['/PID', String(edge.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
      const timeout = setTimeout(resolve, 5_000);
      killer.once('close', () => { clearTimeout(timeout); resolve(); });
      killer.once('error', () => { clearTimeout(timeout); resolve(); });
    });
  }
  if (edge && edge.exitCode === null) edge.kill();
  if (profile) {
    const tempRoot = path.resolve(os.tmpdir());
    if (!profile.startsWith(tempRoot + path.sep)) cleanupError = new Error('Refusing to remove Edge profile outside the temp directory.');
    else {
      for (let attempt = 0; attempt < 6; attempt += 1) {
        try { await rm(profile, { recursive: true, force: true }); break; }
        catch (error) { if (attempt === 5) cleanupError = error; else await new Promise((resolve) => setTimeout(resolve, 200 * (attempt + 1))); }
      }
    }
  }
}
if (testError) throw testError;
if (cleanupError) throw cleanupError;
