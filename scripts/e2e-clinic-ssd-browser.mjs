import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer as createTcpServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';

const webOrigin = process.env.PCWORLD_BROWSER_TEST_WEB ?? 'http://127.0.0.1:5174';
const caseId = 'PC-157';
const edgePath = [
  process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
  process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
].filter(Boolean).find(existsSync);
assert.ok(edgePath, 'Microsoft Edge is required for the isolated PC-157 walkthrough.');
let edge;
let devtools;
let profile;
let cleanupError;
const errors = [];
const checks = [];

async function reserveLoopbackPort() {
  const server = createTcpServer();
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not allocate an Edge debugging port.');
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  return address.port;
}

function connectDevTools(endpoint) {
  const socket = new WebSocket(endpoint);
  let nextId = 0;
  const pending = new Map();
  const ready = new Promise((resolve, reject) => { socket.once('open', resolve); socket.once('error', reject); });
  socket.on('message', (raw) => {
    const message = JSON.parse(raw.toString());
    if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails?.exception?.description ?? message.params.exceptionDetails?.text ?? 'uncaught browser exception');
    if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') errors.push(message.params.args?.map((item) => item.value ?? item.description ?? '').join(' '));
    if (!pending.has(message.id)) return;
    const item = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) item.reject(new Error(message.error.message));
    else item.resolve(message.result);
  });
  function command(method, params = {}) {
    const id = ++nextId;
    return new Promise((resolve, reject) => { pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params })); });
  }
  return { socket, ready, command };
}

async function evaluate(expression) {
  const response = await devtools.command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
  if (response.exceptionDetails) throw new Error(response.exceptionDetails.exception?.description ?? response.exceptionDetails.text);
  return response.result?.value;
}

async function waitFor(expression, predicate, label, timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs;
  let value;
  while (Date.now() < deadline) {
    value = await evaluate(expression);
    if (predicate(value)) return value;
    await new Promise((resolve) => setTimeout(resolve, 120));
  }
  const tail = await evaluate("document.body?.innerText.slice(-900) ?? ''").catch(() => '');
  throw new Error(label + ' timed out; last state: ' + JSON.stringify(value) + '; page tail: ' + JSON.stringify(tail) + '; browser errors: ' + JSON.stringify(errors.slice(-8)));
}

async function click(selector, label, text) {
  const expression = "(() => { const button = [...document.querySelectorAll(" + JSON.stringify(selector) + ")].find((item) => !item.disabled && item.textContent.includes(" + JSON.stringify(text) + ")); if (!button) return false; button.click(); return true; })()";
  assert.equal(await evaluate(expression), true, 'button unavailable: ' + label);
}

async function selectValue(selector, value) {
  const expression = "(() => { const select = document.querySelector(" + JSON.stringify(selector) + "); if (!select || ![...select.options].some((option) => option.value === " + JSON.stringify(value) + ")) return false; select.value = " + JSON.stringify(value) + "; select.dispatchEvent(new Event('change', { bubbles: true })); return true; })()";
  return evaluate(expression);
}

async function readProgress(project = 'progress') {
  const expression = "(async () => { const db = await new Promise((resolve, reject) => { const request = indexedDB.open('pc-world'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); }); const progress = await new Promise((resolve, reject) => { const request = db.transaction('player-progress', 'readonly').objectStore('player-progress').get('local-player'); request.onsuccess = () => resolve(request.result ?? null); request.onerror = () => reject(request.error); }); db.close(); return progress ? (" + project + ") : null; })()";
  return evaluate(expression);
}

async function seedClinicCases(caseIds) {
  const expression = "(async () => { const db = await new Promise((resolve, reject) => { const request = indexedDB.open('pc-world'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); }); const tx = db.transaction('player-progress', 'readwrite'); const store = tx.objectStore('player-progress'); const request = store.get('local-player'); request.onsuccess = () => { const progress = request.result; progress.completedCaseIds = [...new Set([...(progress.completedCaseIds ?? []), ..." + JSON.stringify(caseIds) + "])]; progress.lastCaseId = " + JSON.stringify(caseId) + "; progress.clinicCheckpoint = null; store.put(progress, 'local-player'); }; await new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error); }); db.close(); return true; })()";
  return evaluate(expression);
}

const checkpointExpression = "(async () => { const db = await new Promise((resolve, reject) => { const request = indexedDB.open('pc-world'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); }); const progress = await new Promise((resolve, reject) => { const request = db.transaction('player-progress', 'readonly').objectStore('player-progress').get('local-player'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); }); db.close(); const item = progress?.clinicCheckpoint; return item ? { caseId: item.gameCase?.id, phase: item.phase, replacementPartId: item.replacementPartId, wrongGuesses: item.wrongGuesses, completedPreRepairCheckIds: item.completedPreRepairCheckIds ?? [] } : null; })()";
async function waitCheckpoint(phase, predicate = () => true) {
  return waitFor(checkpointExpression, (value) => value?.caseId === caseId && value.phase === phase && predicate(value), 'PC-157 ' + phase + ' checkpoint');
}
async function readReport() {
  const expression = "(async () => { const db = await new Promise((resolve, reject) => { const request = indexedDB.open('pc-world'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); }); const progress = await new Promise((resolve, reject) => { const request = db.transaction('player-progress', 'readonly').objectStore('player-progress').get('local-player'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); }); db.close(); return progress?.clinicCaseRecords?.filter((item) => item.caseId === 'PC-157').sort((a, b) => b.completedAt - a.completedAt)[0] ?? null; })()";
  return waitFor(expression, Boolean, 'PC-157 saved report');
}
async function waitClinicShell() {
  await waitFor("Boolean(document.querySelector('nav.game-mode-nav button[aria-controls=\"game-mode-overflow\"]:not(:disabled)'))", Boolean, 'game shell loads', 60_000);
}

try {
  const health = await fetch(webOrigin, { signal: AbortSignal.timeout(15_000) });
  assert.equal(health.ok, true, 'local game page is unavailable at ' + webOrigin);
  const port = await reserveLoopbackPort();
  profile = await mkdtemp(path.join(path.resolve(os.tmpdir()), 'pcw-clinic-ssd-'));
  edge = spawn(edgePath, [
    '--headless=new', '--no-first-run', '--disable-extensions', '--disable-background-mode',
    '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader',
    '--disable-breakpad', '--disable-crash-reporter', '--disable-features=Crashpad',
    '--remote-debugging-port=' + port, '--user-data-dir=' + profile, 'about:blank',
  ], { windowsHide: true, stdio: 'ignore' });
  let target;
  for (let attempt = 0; attempt < 600; attempt += 1) {
    if (edge.exitCode !== null) throw new Error('Isolated Edge exited before DevTools was ready.');
    try {
      const tabs = await fetch('http://127.0.0.1:' + port + '/json/list').then((response) => response.json());
      target = tabs.find((tab) => tab.type === 'page');
      if (target?.webSocketDebuggerUrl) break;
    } catch { /* Edge is starting. */ }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert.ok(target?.webSocketDebuggerUrl, 'Isolated Edge DevTools did not become ready.');
  devtools = connectDevTools(target.webSocketDebuggerUrl);
  await devtools.ready;
  await devtools.command('Runtime.enable');
  await devtools.command('Page.enable');
  await devtools.command('Page.navigate', { url: webOrigin + '/' });
  await waitClinicShell();

  await click('nav.game-mode-nav button[aria-controls="game-mode-overflow"]', 'open more game modes', '更多');
  await click('#game-mode-overflow button', 'open the hardware lesson to initialize the isolated profile', '硬件图鉴');
  await waitFor('document.querySelectorAll(".lesson-answer:not(:disabled)").length', (count) => count > 0, 'hardware lesson becomes interactive');
  const answerCount = await evaluate('document.querySelectorAll(".lesson-answer:not(:disabled)").length');
  let lessonSaved = false;
  for (let index = 0; index < answerCount; index += 1) {
    await evaluate("document.querySelectorAll('.lesson-answer:not(:disabled)')[" + index + "].click(); true");
    lessonSaved = await waitFor("Boolean(document.querySelector('.lesson-answer.answer-correct'))", Boolean, 'correct answer initializes the local profile', 2_000).catch(() => false);
    if (lessonSaved) break;
  }
  assert.equal(lessonSaved, true, 'initialize the isolated profile through gameplay');
  await waitFor("(async () => { const db = await new Promise((resolve, reject) => { const request = indexedDB.open('pc-world'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); }); const saved = await new Promise((resolve, reject) => { const request = db.transaction('player-progress', 'readonly').objectStore('player-progress').get('local-player'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); }); db.close(); return saved?.schemaVersion >= 25 && saved.completedLessonIds?.length > 0; })()", Boolean, 'the lesson saves local progress');

  const source = JSON.parse(await readFile(new URL('../src/content/cases-data.json', import.meta.url), 'utf8'));
  assert.ok(source.cases.some((item) => item.id === caseId), 'PC-157 exists in the local catalog');
  await seedClinicCases(source.cases.map(({ id }) => id));
  await devtools.command('Page.reload', { ignoreCache: true });
  await waitClinicShell();
  await click('nav.game-mode-nav button[aria-controls="game-mode-overflow"]', 'open more modes after fixture seed', '更多');
  await click('#game-mode-overflow button', 'open the clinic', '电脑门诊');
  await waitFor("Boolean(document.querySelector('#case-picker option[value=\"PC-014\"]'))", Boolean, 'clinic picker loads', 60_000);
  const campaignComputer = await readProgress('progress => progress.sharedComputer ?? null');
  assert.ok(campaignComputer, 'the initialized profile contains a campaign computer snapshot');

  await click('.clinic-domain-filter', 'filter to hardware cases', '硬件');
  const ids = await waitFor("[...document.querySelector('#case-picker')?.options ?? []].map((option) => option.value)", (items) => items.includes(caseId), 'PC-157 appears in the hardware picker');
  assert.ok(ids.includes(caseId));
  assert.equal(await selectValue('#case-picker', caseId), true);
  await waitFor("({ id: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim() })", (state) => state?.id?.includes(caseId) && state.phase?.includes('扫描设备'), 'PC-157 opens at scan');

  const scanEvidence = {};
  for (const [name, pattern] of [
    ['存储设备', /健康 22%.*读取重试 58\.5%.*373\.5 MB\/s/s],
    ['M.2 PCIe 链路', /PCIe x4.*1200 MB\/s/s],
    ['M.2 SSD 散热片', /65°C.*0%/s],
  ]) {
    await click('.part-row', 'inspect ' + name, name);
    const reading = await waitFor("document.querySelector('.focus-reading')?.textContent.trim() ?? ''", (value) => value.length > 0 && !value.includes('门诊读数载入中'), name + ' evidence appears');
    assert.match(reading, pattern, name + ' evidence');
    scanEvidence[name] = reading;
  }
  await click('.action-card button.primary-button', 'complete the evidence scan', '完成扫描');
  await waitFor('document.querySelector(".phase-tag")?.textContent.trim() ?? ""', (value) => value.includes('定位病根'), 'scan advances to diagnosis');
  checks.push('Scanned storage retry/health evidence and the normal PCIe x4 and thermal controls in the UI.');

  await click('.choice-block .choice-button', 'reject the tempting heatsink diagnosis', 'M.2 散热片接触不良');
  const wrong = await waitFor("({ phase: document.querySelector('.phase-tag')?.textContent.trim(), notice: document.querySelector('.notice-box')?.textContent.trim(), attempts: document.querySelector('.attempt-note')?.innerText.trim() })", (state) => state?.phase?.includes('定位病根'), 'heatsink hypothesis is rejected');
  assert.match(wrong.notice, /65°C.*0%.*58\.5%/s);
  assert.match(wrong.attempts, /1/);
  await click('.choice-block .choice-button', 'diagnose the degraded NVMe medium', 'NVMe 介质退化、读取重试升高');
  await waitFor('document.querySelector(".phase-tag")?.textContent.trim() ?? ""', (value) => value.includes('执行修复'), 'correct diagnosis opens repair');
  await click('.repair-card button.primary-button', 'remove the failed SSD', '拆下并检查病因部件');
  await waitFor('Boolean(document.querySelector("#spare-part-select"))', Boolean, 'spare selector appears');

  for (const [partId, pattern] of [['storage-sata-1tb', /550 MB\/s/], ['storage-nvme-512', /512 GB.*容量不足/]]) {
    assert.equal(await selectValue('#spare-part-select', partId), true, partId + ' is offered');
    const result = await waitFor("({ text: document.querySelector('.spare-feedback')?.textContent.trim() ?? '', disabled: document.querySelector('.repair-card button.primary-button')?.disabled })", (value) => value.text.length > 0, partId + ' gets rejection feedback');
    assert.match(result.text, pattern);
    assert.equal(result.disabled, true, partId + ' cannot be installed');
  }
  assert.equal(await selectValue('#spare-part-select', 'storage-nvme-1tb'), true, 'compatible NVMe option is offered');
  await waitFor("({ text: document.querySelector('.spare-feedback')?.textContent.trim(), disabled: document.querySelector('.repair-card button.primary-button')?.disabled })", (value) => value.text?.includes('规格符合') && value.disabled === false, 'compatible NVMe becomes installable');

  await click('.repair-card button.primary-button', 'attempt install before acknowledging backup', '安装备件并装回');
  const blocked = await waitFor("({ phase: document.querySelector('.phase-tag')?.textContent.trim(), notice: document.querySelector('.notice-box')?.textContent.trim() })", (value) => value.phase?.includes('执行修复') && value.notice?.includes('继续维修前，请完成安全步骤'), 'backup confirmation blocks installation');
  assert.match(blocked.notice, /重要素材已复制到安全暂存区/);
  let checkpoint = await waitCheckpoint('repair', (value) => value.replacementPartId === 'storage-nvme-1tb');
  assert.equal(checkpoint.wrongGuesses, 1);
  assert.deepEqual(checkpoint.completedPreRepairCheckIds, []);
  checks.push('Rejected SATA and undersized NVMe replacements; installation requires explicit backup confirmation.');

  assert.equal(await evaluate("(() => { const input = document.querySelector('.pre-repair-checks input[type=\"checkbox\"]'); if (!input || input.checked) return false; input.click(); return input.checked; })()"), true, 'check the safety acknowledgement in the UI');
  checkpoint = await waitCheckpoint('repair', (value) => value.completedPreRepairCheckIds.includes('verify-media-backup'));
  assert.equal(checkpoint.replacementPartId, 'storage-nvme-1tb');
  assert.equal(checkpoint.wrongGuesses, 1);

  await devtools.command('Page.reload', { ignoreCache: true });
  await waitClinicShell();
  const repairResume = await waitFor("({ id: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), restored: document.querySelector('.clinic-save-status')?.textContent.trim(), checked: document.querySelector('.pre-repair-checks input[type=\"checkbox\"]')?.checked, part: document.querySelector('#spare-part-select')?.value })", (value) => value?.id?.includes(caseId) && value.phase?.includes('执行修复') && value.restored?.includes('已恢复未结案病例'), 'refresh restores confirmed repair', 40_000);
  assert.equal(repairResume.checked, true);
  assert.equal(repairResume.part, 'storage-nvme-1tb');
  assert.match(repairResume.restored, /误判 1 次/);
  checks.push('Refresh preserved the selected part, wrong diagnosis count, and checked backup confirmation.');

  await click('.repair-card button.primary-button', 'install after backup verification', '安装备件并装回');
  await waitFor('document.querySelector(".phase-tag")?.textContent.trim() ?? ""', (value) => value.includes('运行复测'), 'repair advances to retest');
  const retestCheckpoint = await waitCheckpoint('retest');
  assert.equal(retestCheckpoint.replacementPartId, 'storage-nvme-1tb');
  assert.ok(retestCheckpoint.completedPreRepairCheckIds.includes('verify-media-backup'));

  await devtools.command('Page.reload', { ignoreCache: true });
  await waitClinicShell();
  const retestResume = await waitFor("({ id: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), restored: document.querySelector('.clinic-save-status')?.textContent.trim(), installed: document.querySelector('.scene-installed-part')?.innerText.trim() })", (value) => value?.id?.includes(caseId) && value.phase?.includes('运行复测') && value.restored?.includes('已恢复未结案病例'), 'refresh restores acknowledged retest', 40_000);
  assert.match(retestResume.installed ?? '', /NVMe/i);
  await click('.result-preview .primary-button', 'run same-seed workload retest', '开始复测');
  const done = await waitFor("({ id: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), report: document.querySelector('.clinic-case-record')?.innerText ?? '' })", (value) => value?.id?.includes(caseId) && value.phase?.includes('诊断完成') && value.report.includes(caseId), 'same-load retest creates the saved report');

  const report = await readReport();
  assert.equal(report.caseId, caseId);
  assert.equal(report.seed, 157157);
  assert.equal(report.wrongGuesses, 1);
  assert.equal(report.repair.installedPart.id, 'storage-nvme-1tb');
  assert.equal(report.metrics.before.fps, 19.1);
  assert.equal(report.metrics.after.fps, 59.9);
  assert.equal(report.metrics.before.storageMediaHealthPercent, 22);
  assert.equal(report.metrics.after.storageMediaHealthPercent, 100);
  assert.equal(report.metrics.before.storageMediaRetryPercent, 58.5);
  assert.equal(report.metrics.after.storageMediaRetryPercent, 0);
  assert.equal(report.metrics.before.storageMediaReadCapacityMbps, 373.5);
  assert.equal(report.metrics.after.storageMediaReadCapacityMbps, 5000);
  assert.equal(report.metrics.before.storageControllerTemperatureC, 65);
  assert.equal(report.metrics.after.storageControllerTemperatureC, 39.6);
  assert.equal(report.metrics.before.storageThermalThrottlePercent, 0);
  assert.equal(report.metrics.after.storageThermalThrottlePercent, 0);
  assert.equal(report.metrics.before.storageLinkMaxReadMbps, 1200);
  assert.equal(report.metrics.after.storageLinkMaxReadMbps, 1200);
  for (const id of ['storageLink', 'storageHeatsink', 'driver', 'memory']) assert.equal(report.parts.find((part) => part.id === id)?.condition, 'normal', id + ' remains a healthy control');
  assert.equal(report.parts.find((part) => part.id === 'storage')?.condition, 'root');
  assert.match(report.parts.find((part) => part.id === 'storage')?.beforeReading ?? '', /健康 22%.*读取重试 58\.5%.*373\.5 MB\/s/s);
  assert.match(report.parts.find((part) => part.id === 'storage')?.afterReading ?? '', /健康 100%.*读取重试 0%.*5000 MB\/s/s);

  await evaluate("document.querySelector('.clinic-case-record .clinic-record-replay > summary')?.click(); true");
  const reportUi = await waitFor("({ findings: document.querySelector('.clinic-case-record .clinic-record-findings')?.innerText ?? '', metrics: document.querySelector('.clinic-case-record .clinic-record-metrics')?.innerText ?? '', open: document.querySelector('.clinic-case-record .clinic-record-replay')?.open ?? false })", (value) => value.open && value.metrics.length > 0, 'saved report expands its findings and metrics');
  assert.match(reportUi.findings, /病根.*存储/s);
  assert.match(reportUi.findings, /M\.2 PCIe 链路/);
  assert.match(reportUi.findings, /M\.2 SSD 散热片/);
  assert.match(reportUi.metrics, /19\.1 FPS/);
  assert.match(reportUi.metrics, /59\.9 FPS/);
  assert.match(reportUi.metrics, /65°C/);
  assert.match(reportUi.metrics, /39\.6°C/);
  assert.match(done.report, /介质退化/);
  assert.deepEqual(await readProgress('progress => progress.sharedComputer ?? null'), campaignComputer, 'fixed-seed case must not overwrite the campaign computer');
  assert.deepEqual(errors, [], 'browser runtime errors: ' + errors.join(' | '));

  checks.push('Saved report verifies 19.1 → 59.9 FPS, health 22% → 100%, retries 58.5% → 0%, and healthy unchanged controls.');
  console.log(JSON.stringify({ status: 'passed', caseId, checks, report: {
    seed: report.seed,
    wrongGuesses: report.wrongGuesses,
    installedPart: report.repair.installedPart,
    fps: [report.metrics.before.fps, report.metrics.after.fps],
    mediaHealth: [report.metrics.before.storageMediaHealthPercent, report.metrics.after.storageMediaHealthPercent],
    retry: [report.metrics.before.storageMediaRetryPercent, report.metrics.after.storageMediaRetryPercent],
    temperatureC: [report.metrics.before.storageControllerTemperatureC, report.metrics.after.storageControllerTemperatureC],
    pcieLinkMaxReadMbps: [report.metrics.before.storageLinkMaxReadMbps, report.metrics.after.storageLinkMaxReadMbps],
    healthyControls: ['storageLink', 'storageHeatsink', 'driver', 'memory'],
  } }, null, 2));
} finally {
  if (devtools?.socket.readyState === WebSocket.OPEN) devtools.socket.close();
  if (edge && edge.exitCode === null) {
    const killed = spawnSync('taskkill', ['/PID', String(edge.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
    if (killed.error) edge.kill();
    await Promise.race([new Promise((resolve) => edge.once('close', resolve)), new Promise((resolve) => setTimeout(resolve, 5_000))]);
  }
  if (profile) {
    const tempRoot = path.resolve(os.tmpdir());
    if (!profile.startsWith(tempRoot + path.sep)) cleanupError = new Error('Refusing to remove Edge profile outside temp.');
    else {
      try { await rm(profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }); }
      catch (error) { cleanupError = error; }
    }
  }
}
if (cleanupError) throw cleanupError;
