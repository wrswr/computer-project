import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer as createTcpServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';

const webOrigin = process.env.PCWORLD_BROWSER_TEST_WEB ?? 'http://127.0.0.1:5174';
const edgePath = [
  process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
  process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
].filter(Boolean).find(existsSync);
assert.ok(edgePath, 'Microsoft Edge is required for the isolated clinic process walkthrough.');

let edge;
let devtools;
let profile;
let cleanupError;
const checks = [];
const browserErrors = [];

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
  if (response.exceptionDetails) throw new Error(response.exceptionDetails.exception?.description ?? response.exceptionDetails.text);
  return response.result?.value;
}

async function installSfxProbe() {
  await evaluate(`(() => {
    window.__pcwSfxStarted = 0;
    const originalCreate = window.AudioContext.prototype.createOscillator;
    window.AudioContext.prototype.createOscillator = function () {
      const oscillator = originalCreate.call(this);
      const originalStart = oscillator.start.bind(oscillator);
      oscillator.start = (...args) => { window.__pcwSfxStarted += 1; return originalStart(...args); };
      return oscillator;
    };
  })()`);
}

async function waitFor(expression, predicate, label, timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs;
  let value;
  while (Date.now() < deadline) {
    value = await evaluate(expression);
    if (predicate(value)) return value;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  const tail = await evaluate("document.body?.innerText.slice(-900) ?? ''").catch(() => '');
  throw new Error(`${label} timed out; last state: ${JSON.stringify(value)}; page tail: ${JSON.stringify(tail)}; browser errors: ${JSON.stringify(browserErrors.slice(-8))}`);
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

async function seedClinicCases(caseIds) {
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
      progress.lastCaseId = 'PC-155';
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

async function readSharedComputer() {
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
    return progress?.sharedComputer ?? null;
  })()`);
}

async function selectClinicCase(caseId) {
  const available = await waitFor(
    "[...document.querySelector('#case-picker')?.options ?? []].map((option) => option.value)",
    (ids) => ids.includes(caseId),
    `${caseId} appears in the software repair filter`,
  );
  assert.ok(available.includes(caseId));
  await evaluate(`(() => { const picker = document.querySelector('#case-picker'); picker.value = ${JSON.stringify(caseId)}; picker.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await waitFor(
    "({ id: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim() })",
    (state) => state?.id?.includes(caseId) && state.phase?.includes('扫描设备'),
    `${caseId} opens at the evidence scan stage`,
  );
}

async function readReport(caseId) {
  return waitFor(`(async () => {
    const db = await new Promise((resolve, reject) => { const request = indexedDB.open('pc-world'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
    const progress = await new Promise((resolve, reject) => { const request = db.transaction('player-progress', 'readonly').objectStore('player-progress').get('local-player'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
    db.close();
    const record = progress?.clinicCaseRecords?.find((item) => item.caseId === ${JSON.stringify(caseId)});
    return record ? { metrics: record.metrics, parts: record.parts, score: record.score, wrongGuesses: record.wrongGuesses } : null;
  })()`, Boolean, `${caseId} persists its repair report`);
}

async function diagnoseAndRepair({ caseId, diagnosis, wrongAction, wrongFeedback, correctAction, initialReading, repairedReading, rootComponent = 'operatingSystem', beforeFps, afterFps }) {
  await selectClinicCase(caseId);
  const beforeScan = await evaluate(`({ graph: document.querySelector('.process-wait-graph')?.innerText ?? '', queue: document.querySelector('.process-scheduler-queue')?.innerText ?? '', parts: [...document.querySelectorAll('.part-row')].map((item) => item.innerText).join('\\n'), labels: [...document.querySelectorAll('.metric-card')].map((item) => item.innerText).join('\\n') })`);
  assert.ok(beforeScan.labels.includes(initialReading), `${caseId} must show its seeded performance baseline`);
  if (caseId === 'PC-155') {
    assert.match(beforeScan.graph, /A → B → A|A 等待 B/);
    assert.match(beforeScan.graph, /2 阻塞|2\s*阻塞/);
    assert.equal(beforeScan.queue, '', 'deadlock must be shown as a lock wait cycle, not scheduler starvation');
  } else if (caseId === 'PC-156') {
    assert.match(beforeScan.queue, /480\s*ms/);
    assert.match(beforeScan.queue, /18%/);
    assert.equal(beforeScan.graph, '', 'starvation must not be shown as a lock wait cycle');
  } else {
    assert.equal(beforeScan.graph, '', 'a peripheral driver delay must not be presented as an OS lock cycle');
    assert.equal(beforeScan.queue, '', 'the peripheral case must be evidenced by its device trace, not process starvation UI');
    const driverSelected = await evaluate("(() => { const row = [...document.querySelectorAll('.part-row')].find((item) => item.innerText.includes('驱动与平台软件')); if (!row) return false; row.click(); return true; })()");
    assert.equal(driverSelected, true, 'the player must be able to focus the external-device driver evidence');
    const driverDossier = await waitFor("document.querySelector('.part-dossier')?.innerText ?? ''", (text) => text.includes('DPC 队列 72 ms'), 'the driver dossier must expose the long interrupt queue');
    assert.match(driverDossier, /更新到 4\.2\.0 教学驱动/);
    const cableSelected = await evaluate("(() => { const row = [...document.querySelectorAll('.part-row')].find((item) => item.innerText.includes('USB 数据线')); if (!row) return false; row.click(); return true; })()");
    assert.equal(cableSelected, true, 'the player must be able to focus the physical USB cable control');
    const cableDossier = await waitFor("document.querySelector('.part-dossier')?.innerText ?? ''", (text) => text.includes('USB 3.2 链路稳定'), 'the cable dossier must expose the healthy physical link');
    assert.match(cableDossier, /数据重试 0\.1%/);
  }

  await click('.action-card button.primary-button', `capture ${caseId} process evidence`, '完成扫描');
  const diagnosisCueStart = await evaluate('window.__pcwSfxStarted');
  await click('.choice-block .choice-button', `diagnose the operating-system cause for ${caseId}`, diagnosis);
  await waitFor('window.__pcwSfxStarted', (count) => count >= diagnosisCueStart + 2, `${caseId} correct diagnosis schedules a positive cue`);
  const console = await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), actions: document.querySelector('.maintenance-action-list')?.innerText ?? '' })",
    (state) => state?.phase?.includes('执行修复') && state.actions.length > 0,
    `${caseId} diagnosis opens the isolated virtual maintenance console`,
  );
  assert.match(console.actions, /仅|只|不要|保存|证据/);

  await click('.maintenance-action', `select the tempting unsupported action in ${caseId}`, wrongAction);
  const blockedCueStart = await evaluate('window.__pcwSfxStarted');
  await click('.repair-card button.primary-button', `submit the unsupported action for ${caseId}`, '执行所选处置并复测');
  await waitFor('window.__pcwSfxStarted', (count) => count >= blockedCueStart + 2, `${caseId} rejected maintenance schedules a blocked cue`);
  const rejected = await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), notice: document.querySelector('.notice-box')?.textContent.trim() })",
    (state) => state?.phase?.includes('执行修复') && state.notice?.length > 0,
    `${caseId} explains why the broad hardware action cannot repair the process fault`,
  );
  assert.ok(rejected.notice.includes(wrongFeedback), `${caseId} feedback should explain the failed causal hypothesis`);

  await click('.maintenance-action', `select the evidence-backed scoped repair for ${caseId}`, correctAction);
  const repairCueStart = await evaluate('window.__pcwSfxStarted');
  await click('.repair-card button.primary-button', `apply the isolated software repair for ${caseId}`, '执行所选处置并复测');
  await waitFor('window.__pcwSfxStarted', (count) => count >= repairCueStart + 3, `${caseId} maintenance schedules a repair cue`);
  await waitFor("document.querySelector('.phase-tag')?.textContent.trim() ?? ''", (value) => value.includes('运行复测'), `${caseId} advances to the same-load retest`);
  const retestCueStart = await evaluate('window.__pcwSfxStarted');
  await click('.primary-button', `run the fixed workload retest for ${caseId}`, '开始复测');
  await waitFor('window.__pcwSfxStarted', (count) => count >= retestCueStart + 3, `${caseId} successful retest schedules a victory cue`);
  const after = await waitFor(
    "({ phase: document.querySelector('.phase-tag')?.textContent.trim(), result: document.querySelector('.completion-score')?.innerText ?? document.querySelector('.completion-card')?.innerText ?? '', graph: document.querySelector('.process-wait-graph')?.innerText ?? '', queue: document.querySelector('.process-scheduler-queue')?.innerText ?? '', labels: [...document.querySelectorAll('.metric-card')].map((item) => item.innerText).join('\\n') })",
    (state) => state?.phase?.includes('诊断完成') && state.labels.includes(repairedReading),
    `${caseId} clears the modeled process signal and reaches its repaired target`,
  );
  if (caseId === 'PC-155') assert.match(after.graph, /等待环已解除/);
  else if (caseId === 'PC-156') assert.match(after.queue, /72%|18 ms|18\s*ms/);
  else assert.match(after.labels + after.result, /DPC 队列 9 ms|118\.6 FPS/);

  const report = await readReport(caseId);
  assert.equal(report.parts.find((part) => part.condition === 'root')?.id, rootComponent);
  assert.equal(report.metrics.before.fps, beforeFps ?? (caseId === 'PC-155' ? 12.1 : 29.9));
  assert.equal(report.metrics.after.fps, afterFps ?? (caseId === 'PC-155' ? 121.2 : 119.8));
  if (caseId === 'PC-162') {
    assert.equal(report.metrics.before.processSchedulerQueueDelayMs, 72);
    assert.equal(report.metrics.after.processSchedulerQueueDelayMs, 9);
    assert.ok(report.parts.find(({ id }) => id === 'usbCable')?.afterReading.includes('数据重试 0.1%'), 'the cable must remain an unchanged normal control');
  }
  assert.equal(report.wrongGuesses, 1, 'the report should preserve the single rejected maintenance action');
  const causeLabel = caseId === 'PC-155'
    ? 'a two-thread lock deadlock'
    : caseId === 'PC-156'
      ? 'ready-queue starvation'
      : 'USB peripheral driver DPC latency';
  checks.push(`${caseId} distinguishes ${causeLabel} from hardware failure, rejects broad CPU replacement, and records fixed-load software repair telemetry`);
}

try {
  const health = await fetch(webOrigin, { signal: AbortSignal.timeout(15_000) });
  assert.equal(health.ok, true, 'local game page is unavailable');
  const port = await reserveLoopbackPort();
  profile = await mkdtemp(path.join(path.resolve(os.tmpdir()), 'pcw-clinic-process-'));
  edge = spawn(edgePath, [
    '--headless=new', '--no-first-run', '--disable-extensions', '--disable-background-mode',
    '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader',
    '--disable-breakpad', '--disable-crash-reporter', '--disable-features=Crashpad',
    `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, 'about:blank',
  ], { windowsHide: true, stdio: 'ignore' });

  let target;
  for (let attempt = 0; attempt < 600; attempt += 1) {
    if (edge.exitCode !== null) throw new Error('Isolated Edge exited before its debugging endpoint was ready.');
    try {
      const tabs = await fetch(`http://127.0.0.1:${port}/json/list`).then((response) => response.json());
      target = tabs.find((tab) => tab.type === 'page');
      if (target?.webSocketDebuggerUrl) break;
    } catch { /* Edge is still starting. */ }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert.ok(target?.webSocketDebuggerUrl, 'Isolated Edge debugging endpoint did not become ready.');
  devtools = connectDevTools(target.webSocketDebuggerUrl);
  await devtools.ready;
  await devtools.command('Runtime.enable');
  await devtools.command('Page.enable');
  await devtools.command('Page.navigate', { url: `${webOrigin}/` });
  await waitFor('Boolean(document.querySelector("nav.game-mode-nav button[aria-controls=\\"game-mode-overflow\\"]:not(:disabled)"))', Boolean, 'the game shell loads');
  await click('nav.game-mode-nav button[aria-controls="game-mode-overflow"]', 'open additional modes', '更多');
  await click('#game-mode-overflow button', 'open the hardware lesson to initialize a clean local profile', '硬件图鉴');
  await waitFor('document.querySelectorAll(".lesson-answer:not(:disabled)").length', (count) => count > 0, 'the first academy lesson becomes interactive');
  const answerCount = await evaluate('document.querySelectorAll(".lesson-answer:not(:disabled)").length');
  let savedLesson = false;
  for (let index = 0; index < answerCount; index += 1) {
    await evaluate(`document.querySelectorAll('.lesson-answer:not(:disabled)')[${index}]?.click(); true`);
    savedLesson = await waitFor('Boolean(document.querySelector(".lesson-answer.answer-correct"))', Boolean, 'a correct hardware lesson initializes the profile', 2_000).catch(() => false);
    if (savedLesson) break;
  }
  assert.equal(savedLesson, true, 'the isolated local profile must be initialized through gameplay');
  const source = JSON.parse(await readFile(new URL('../src/content/cases-data.json', import.meta.url), 'utf8'));
  await seedClinicCases(source.cases.map(({ id }) => id));
  await devtools.command('Page.reload', { ignoreCache: true });
  await waitFor('Boolean(document.querySelector("nav.game-mode-nav button[aria-controls=\\"game-mode-overflow\\"]:not(:disabled)"))', Boolean, 'the profile reloads with the clinic cases unlocked', 60_000);
  await click('nav.game-mode-nav button[aria-controls="game-mode-overflow"]', 'open additional modes after the local profile reloads', '更多');
  await click('#game-mode-overflow button', 'open the computer clinic', '电脑门诊');
  await waitFor("Boolean(document.querySelector('#case-picker option[value=\"PC-155\"]'))", Boolean, 'the campaign clinic catalog loads');
  await installSfxProbe();
  const campaignComputerBeforeRepairs = await readSharedComputer();
  assert.ok(campaignComputerBeforeRepairs, 'the initialized profile must contain a campaign computer snapshot');

  await diagnoseAndRepair({
    caseId: 'PC-155',
    diagnosis: '虚拟应用等待链与插件版本',
    wrongAction: '更换更多核心的 CPU',
    wrongFeedback: '更多空闲核心不会释放循环中被持有的锁',
    correctAction: '保存等待链并回滚引入冲突的覆盖层版本',
    initialReading: '12.1 FPS',
    repairedReading: '121.2 FPS',
  });
  assert.deepEqual(await readSharedComputer(), campaignComputerBeforeRepairs, 'a fixed-seed software case must not overwrite the campaign computer');
  await diagnoseAndRepair({
    caseId: 'PC-156',
    diagnosis: '虚拟系统调度队列与进程优先级',
    wrongAction: '换成更高核心数 CPU',
    wrongFeedback: '增加核心不会自动改变高优先级后台任务持续抢占的调度关系',
    correctAction: '保存追踪并将采集服务调回普通优先级',
    initialReading: '29.9 FPS',
    repairedReading: '119.8 FPS',
  });
  assert.deepEqual(await readSharedComputer(), campaignComputerBeforeRepairs, 'a second fixed-seed software case must not overwrite the campaign computer');
  await diagnoseAndRepair({
    caseId: 'PC-162',
    diagnosis: 'USB 采集设备驱动中断延迟',
    wrongAction: '拆机更换 USB 线缆',
    wrongFeedback: '更换后链路指标没有变化；驱动队列仍高',
    correctAction: '回退至签名稳定版 3.8.4 并重建过滤器',
    initialReading: '47.5 FPS',
    repairedReading: '118.6 FPS',
    rootComponent: 'driver',
    beforeFps: 47.5,
    afterFps: 118.6,
  });
  assert.deepEqual(await readSharedComputer(), campaignComputerBeforeRepairs, 'the peripheral driver repair must not overwrite the campaign computer');

  assert.deepEqual(browserErrors, [], `browser must not emit runtime errors: ${browserErrors.join(' | ')}`);
  console.log(JSON.stringify({ status: 'passed', checks }, null, 2));
} finally {
  if (devtools?.socket.readyState === WebSocket.OPEN) devtools.socket.close();
  if (edge && edge.exitCode === null) {
    edge.kill();
    await Promise.race([new Promise((resolve) => edge.once('close', resolve)), new Promise((resolve) => setTimeout(resolve, 3_000))]);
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
