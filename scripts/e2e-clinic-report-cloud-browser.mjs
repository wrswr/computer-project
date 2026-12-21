import assert from 'node:assert/strict';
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
const clinicCaseIds = ['PC-158', 'PC-159', 'PC-160'];
const passwordFor = () => 'PcWorld-' + randomUUID() + '-test';
const accountContextHeader = (userId) => ({ 'x-pcw-account-context': userId });
const edgePath = [
  process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
  process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
].filter(Boolean).find(existsSync);
assert.ok(edgePath, 'Microsoft Edge is required for clinic report cloud verification.');

async function reserveLoopbackPort() {
  const server = createTcpServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  assert.ok(address && typeof address !== 'string', 'Could not allocate an isolated Edge debug port.');
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  return address.port;
}

function connectDevTools(endpoint, errors) {
  const socket = new WebSocket(endpoint.replace('localhost', '127.0.0.1'));
  let nextId = 0;
  const pending = new Map();
  const ready = new Promise((resolve, reject) => {
    socket.once('open', resolve);
    socket.once('error', reject);
  });
  socket.on('message', (raw) => {
    const message = JSON.parse(raw.toString());
    if (message.method === 'Network.responseReceived') {
      const response = message.params.response;
      if (response.status >= 400) {
        const pathname = new URL(response.url).pathname;
        const expectedNotFound = response.status === 404 &&
          (pathname === '/favicon.ico' || pathname === '/api/cloud-save');
        if (!expectedNotFound) errors.push('HTTP ' + response.status + ' ' + response.url);
      }
    }
    if (message.method === 'Runtime.exceptionThrown') {
      errors.push(message.params.exceptionDetails?.exception?.description ?? message.params.exceptionDetails?.text ?? 'uncaught browser exception');
    }
    if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
      const detail = message.params.args?.map((item) => item.value ?? item.description ?? '').join(' ');
      if (!/Failed to load resource: the server responded with a status of 404 \(Not Found\)/i.test(detail)) errors.push(detail);
    }
    if (message.method === 'Log.entryAdded' && message.params.entry?.level === 'error') {
      const detail = message.params.entry.text ?? 'browser log error';
      if (!/Failed to load resource: the server responded with a status of 404 \(Not Found\)/i.test(detail)) errors.push(detail);
    }
    if (!pending.has(message.id)) return;
    const item = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) item.reject(new Error(message.error.message));
    else item.resolve(message.result);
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
  return fetch(apiOrigin + route, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(cookie ? { cookie } : {}),
      ...(context ? accountContextHeader(context) : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(10_000),
  });
}

const accounts = [];
async function registerTemporaryAccount(label) {
  const password = passwordFor();
  const email = 'pcw-clinic-cloud-' + randomUUID() + '@example.test';
  const response = await apiRequest('/api/auth/register', {
    method: 'POST',
    body: { email, password, nickname: '云档病例' + label },
  });
  const result = await response.json().catch(() => ({}));
  if (response.status !== 201 || !result.user?.id) {
    throw new Error('Temporary account creation failed; expected HTTP 201, received ' + response.status + ': ' + JSON.stringify(result));
  }
  const account = { userId: result.user.id, email, password, cookie: '' };
  accounts.push(account);
  if (!/^[0-9a-f-]{36}$/i.test(account.userId)) throw new Error('Temporary account returned an invalid ID.');
  const cookieHeaders = response.headers.getSetCookie?.() ?? [response.headers.get('set-cookie') ?? ''];
  const cookieMatch = cookieHeaders.join(';').match(/(?:^|;\s*)pcw_session=([^;]+)/);
  if (!cookieMatch) throw new Error('Temporary account registration did not return a session cookie.');
  account.cookie = 'pcw_session=' + cookieMatch[1];
  return account;
}

async function readCloudSave(account) {
  const response = await apiRequest('/api/cloud-save', { cookie: account.cookie, context: account.userId });
  if (!response.ok) throw new Error('Cloud save read failed: ' + response.status + ' ' + await response.text());
  const body = await response.json();
  const save = body.save;
  return {
    revision: save.revision,
    schemaVersion: save.schema_version ?? save.schemaVersion,
    progress: save.payload_json ?? save.payloadJson,
  };
}

async function writeCloudSave(account, progress, revision, schemaVersion) {
  const response = await apiRequest('/api/cloud-save', {
    method: 'PUT',
    cookie: account.cookie,
    context: account.userId,
    body: {
      schemaVersion,
      contentVersion: 'pc-world-content-v1',
      simulationVersion: 'pc-world-simulation-v2',
      revision,
      payload: progress,
    },
  });
  if (!response.ok) throw new Error('Cloud save write failed: ' + response.status + ' ' + await response.text());
  return response.json();
}

async function waitForDevTools(port, processHandle) {
  for (let attempt = 0; attempt < 240; attempt += 1) {
    if (processHandle.exitCode !== null) throw new Error('Isolated Edge exited before its debug endpoint was ready.');
    try {
      const response = await fetch('http://127.0.0.1:' + port + '/json/version');
      if (response.ok) return;
    } catch { /* Edge may need a moment to bind its loopback debug port. */ }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('Isolated Edge DevTools endpoint did not become ready.');
}

async function evaluate(browser, expression, label = 'browser evaluation') {
  const response = await browser.devtools.command('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true,
    userGesture: true,
  });
  if (response.exceptionDetails) {
    throw new Error(label + ': ' + (response.exceptionDetails.exception?.description ?? response.exceptionDetails.text));
  }
  return response.result?.value;
}

async function waitFor(browser, expression, predicate, label, timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs;
  let value;
  while (Date.now() < deadline) {
    value = await evaluate(browser, expression, label);
    if (predicate(value)) return value;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  const tail = await evaluate(browser, 'document.body?.innerText.slice(-600) ?? ""').catch(() => '');
  throw new Error(label + ' timed out; last state: ' + JSON.stringify(value) + '; page tail: ' + JSON.stringify(tail));
}

function clickButtonExpression(text) {
  return `(() => { const button = [...document.querySelectorAll('button')].find((item) => !item.disabled && item.textContent.includes(${JSON.stringify(text)})); if (!button) return false; button.click(); return true; })()`;
}

async function clickButton(browser, text) {
  const result = await evaluate(browser, clickButtonExpression(text), 'click ' + text);
  assert.equal(result, true, 'Could not find an enabled button containing ' + text);
}

async function createBrowser(webOrigin, account, tempRoot, profiles) {
  const profile = await mkdtemp(path.join(tempRoot, 'pcw-clinic-report-cloud-'));
  const resolvedProfile = path.resolve(profile);
  assert.ok(resolvedProfile.startsWith(tempRoot + path.sep), 'Refusing to create an Edge profile outside the system temp directory.');
  profiles.push(resolvedProfile);
  const errors = [];
  const port = await reserveLoopbackPort();
  const processHandle = spawn(edgePath, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--disable-extensions', '--disable-background-mode',
    '--disable-breakpad', '--disable-crash-reporter', '--disable-features=Crashpad',
    '--remote-debugging-port=' + port,
    '--user-data-dir=' + resolvedProfile,
    'about:blank',
  ], { windowsHide: true, stdio: 'ignore' });
  await waitForDevTools(port, processHandle);
  const targets = await fetch('http://127.0.0.1:' + port + '/json/list').then((response) => response.json());
  const target = targets.find((item) => item.type === 'page' && item.webSocketDebuggerUrl);
  assert.ok(target, 'Isolated Edge page target is unavailable.');
  const devtools = connectDevTools(target.webSocketDebuggerUrl, errors);
  await devtools.ready;
  const browser = { profile: resolvedProfile, processHandle, devtools, errors };
  await devtools.command('Runtime.enable');
  await devtools.command('Page.enable');
  await devtools.command('Network.enable');
  await devtools.command('Log.enable');
  const cookie = await devtools.command('Network.setCookie', {
    name: 'pcw_session',
    value: account.cookie.slice('pcw_session='.length),
    url: webOrigin,
    path: '/',
    httpOnly: true,
    sameSite: 'Lax',
  });
  assert.equal(cookie.success, true, 'Could not seed the temporary account session in the isolated profile.');
  await devtools.command('Page.navigate', { url: webOrigin + '/scripts/e2e-cloud-save-panel.html' });
  await waitFor(browser,
    `(() => ({ ready: document.querySelector('#cloud-panel-harness')?.dataset.status, email: document.querySelector('.account-profile-card')?.innerText, state: document.querySelector('.account-sync-state')?.textContent.trim() }))()`,
    (value) => value?.ready === 'ready' && value.email?.includes(account.email) && value.state !== '读取中',
    'temporary account and cloud panel load',
  );
  return browser;
}

async function closeBrowser(browser) {
  if (browser.devtools.socket.readyState === WebSocket.OPEN) {
    await Promise.race([
      browser.devtools.command('Browser.close').catch(() => undefined),
      new Promise((resolve) => setTimeout(resolve, 2_000)),
    ]);
    browser.devtools.socket.close();
  }
  const waitForExit = () => new Promise((resolve) => {
    if (browser.processHandle.exitCode !== null || browser.processHandle.signalCode !== null) return resolve(true);
    const timeout = setTimeout(() => resolve(false), 2_500);
    browser.processHandle.once('close', () => { clearTimeout(timeout); resolve(true); });
  });
  if (!await waitForExit()) {
    try {
      execFileSync('taskkill', ['/PID', String(browser.processHandle.pid), '/T', '/F'], { stdio: 'ignore' });
    } catch { /* Browser.close is preferred; taskkill is a last resort for this owned Edge tree. */ }
    if (!await waitForExit()) throw new Error('Could not close the isolated Edge process tree.');
  }
}

function makeClinicReports(vite, contentVersion) {
  return Promise.all([
    vite.ssrLoadModule('/src/content/campaign.ts'),
    vite.ssrLoadModule('/src/simulation/clinic-scenarios.ts'),
    vite.ssrLoadModule('/src/game/clinic-record.ts'),
    vite.ssrLoadModule('/src/content/hardware.ts'),
  ]).then(([campaign, clinic, clinicRecords, hardware]) => {
    const reports = [];
    for (const [index, caseId] of clinicCaseIds.entries()) {
      const gameCase = campaign.campaignCases.find((candidate) => candidate.id === caseId);
      assert.ok(gameCase, caseId + ' must be published into the campaign before cloud restore is tested.');
      const replacementId = gameCase.replacementPlan?.compatiblePartIds[0];
      const before = clinic.createClinicSimulation(gameCase);
      const after = clinic.createClinicSimulation(gameCase, true, replacementId);
      if (caseId === 'PC-160') {
        assert.deepEqual(before.gameRuntimeProfile, { rulesVersion: 'game-runtime-profile-v1', fpsLimitFps: 30 }, 'PC-160 must begin with its versioned single-game 30 FPS profile.');
        assert.deepEqual(after.gameRuntimeProfile, { rulesVersion: 'game-runtime-profile-v1', fpsLimitFps: null }, 'the authoritative repaired simulation must remove only the single-game cap.');
      }
      const parts = [...new Set(gameCase.choices.map(({ id }) => id))].map((id) => {
        const reading = gameCase.partReadings[id];
        assert.ok(reading, caseId + '/' + id + ' must have authored report content.');
        return {
          id,
          condition: gameCase.componentConditions[id] ?? 'normal',
          role: reading.role,
          beforeReading: clinic.readClinicPart(gameCase, id, before).initial,
          afterReading: clinic.readClinicPart(gameCase, id, after, replacementId).repaired,
          explanation: reading.causeExplanation,
        };
      });
      const installedPart = gameCase.replacementPlan && replacementId
        ? hardware.hardwareCatalog[gameCase.replacementPlan.category].find(({ id }) => id === replacementId)
        : undefined;
      if (gameCase.replacementPlan) assert.ok(installedPart, caseId + ' must resolve an actual replacement part.');
      reports.push(clinicRecords.createClinicCaseRecord({
        gameCase,
        contentVersion,
        parts,
        before: before.metrics,
        after: after.metrics,
        score: 96 - index,
        wrongGuesses: index,
        ...(installedPart ? { installedPart: { id: installedPart.id, name: installedPart.name, summary: installedPart.summary } } : {}),
        completedAt: 1_796_000_000_000 + index,
      }));
    }
    return reports;
  });
}

async function makeModeCheckpoints(vite, clinicContentVersion) {
  const [campaign, engine, adventure, adventureRules, adventureCheckpointRules, clinicCheckpointRules, bootEscape, freeLab, precision, towerDefense] = await Promise.all([
    vite.ssrLoadModule('/src/content/campaign.ts'),
    vite.ssrLoadModule('/src/simulation/engine.ts'),
    vite.ssrLoadModule('/src/game/adventure-mission.ts'),
    vite.ssrLoadModule('/src/game/adventure-rules.ts'),
    vite.ssrLoadModule('/src/game/adventure-checkpoint.ts'),
    vite.ssrLoadModule('/src/game/clinic-checkpoint.ts'),
    vite.ssrLoadModule('/src/simulation/boot-escape.ts'),
    vite.ssrLoadModule('/src/game/free-lab-experiment.ts'),
    vite.ssrLoadModule('/src/game/precision-challenge.ts'),
    vite.ssrLoadModule('/src/simulation/tower-defense.ts'),
  ]);

  const gameCase = campaign.campaignCases.find(({ id }) => id === 'PC-014');
  assert.ok(gameCase, 'PC-014 must be available for the active cloud checkpoint fixture.');
  const clinicCheckpoint = clinicCheckpointRules.createClinicCheckpoint({
    schemaVersion: 1,
    contentVersion: clinicContentVersion,
    gameCase,
    phase: 'repair',
    selected: 'cooling',
    repaired: false,
    partRemoved: true,
    replacementPartId: '',
    wrongGuesses: 1,
    diagnosisSelection: [],
    maintenanceActionId: '',
    notice: '风道已拆下，检查积尘后再装回。',
  });
  assert.ok(clinicCheckpoint, 'An active clinic repair must pass its production checkpoint validator.');

  const mission = adventure.adventureMissions.find(({ world }) => world === 'cpu');
  assert.ok(mission, 'The CPU campaign mission must be available for its active cloud checkpoint fixture.');
  const missionBase = engine.createComputerState(70401, 'game-1080p');
  const missionBaseline = adventureRules.startAdventureMission(missionBase, mission);
  const scanned = engine.applySimulationCommand(engine.advanceSimulation(missionBaseline, 10), { type: 'inspect', component: 'cpu' });
  assert.equal(scanned.accepted, true, 'The campaign checkpoint fixture must record a valid CPU scan.');
  const current = engine.advanceSimulation(scanned.state, 10);
  const reading = adventureRules.readMissionScan('cpu', scanned.state);
  const adventureCheckpoint = adventureCheckpointRules.createAdventureCheckpoint({
    missionId: 'cpu',
    contentVersion: 'campaign-1.5.87',
    missionSnapshot: mission,
    missionBase,
    computer: current,
    commands: [{ atTick: scanned.state.tick, command: { type: 'inspect', component: 'cpu' } }],
    actions: [
      { kind: 'scan', atTick: scanned.state.tick, component: 'cpu', reading },
      { kind: 'lock', atTick: scanned.state.tick, target: 'GPU' },
      { kind: 'observation', atTick: current.tick, cause: 'CPU', correct: false },
    ],
    prediction: 'GPU',
    predictionLocked: false,
    predictionResult: 'CPU',
    repairApproach: 'full',
    scanTarget: 'gpu',
    scanReceipts: [{ component: 'cpu', health: scanned.state.components.cpu.health, tick: scanned.state.tick, reading }],
    dronePosition: [0, 0],
    observationCount: 1,
    wrongPredictionCount: 1,
    missionFailed: false,
    failureIntel: null,
    repairAttempted: false,
  });
  assert.ok(adventureCheckpoint, 'A scanned campaign mission with an incorrect observation must pass its production checkpoint validator.');
  const sharedComputer = adventureCheckpointRules.restoreAdventureCheckpoint(adventureCheckpoint)?.computer;
  assert.ok(sharedComputer, 'The cloud fixture must share the authoritative computer with its active campaign checkpoint.');

  let defenseState = towerDefense.createTowerDefenseState();
  for (const [slot, lane] of ['memory', 'storage', 'cpu'].entries()) {
    const deployed = towerDefense.setInitialDefenseNode(defenseState, slot, lane);
    assert.equal(deployed.accepted, true, 'Each defense fixture node must be a valid deployment.');
    defenseState = deployed.state;
  }
  const resolvedWave = towerDefense.resolveTowerDefenseWave(defenseState);
  assert.equal(resolvedWave.accepted, true, 'The defense fixture must resolve its first wave.');
  const towerDefenseCheckpoint = towerDefense.createTowerDefenseReplay(resolvedWave.state);
  assert.ok(towerDefense.restoreTowerDefenseCheckpoint(towerDefenseCheckpoint), 'An unfinished defense run must pass deterministic checkpoint replay.');

  const bootScenario = bootEscape.bootEscapeScenarios[0];
  const bootBase = engine.createComputerState(70501, 'game-1080p');
  const wrongOptionId = bootScenario.steps[0].options.find(({ id }) => id !== bootScenario.steps[0].correctOptionId)?.id;
  assert.ok(wrongOptionId, 'The startup scenario must include a wrong-answer branch.');
  const bootEscapeCheckpoint = bootEscape.createBootEscapeCheckpoint({
    scenario: bootScenario,
    sourceSeed: bootBase.seed,
    sourceProfile: bootBase.profile,
    sourceVariables: bootBase.variables,
    runNumber: 1,
    actions: [
      { stepId: bootScenario.steps[0].id, kind: 'answer', optionId: wrongOptionId, correct: false },
      { stepId: bootScenario.steps[0].id, kind: 'hint', optionId: null, correct: true },
    ],
  });
  assert.ok(bootEscape.restoreBootEscapeCheckpoint(bootEscapeCheckpoint), 'A startup run with a mistake and hint must pass its production checkpoint validator.');

  const freeLabBase = engine.createComputerState(51029, 'game-1080p');
  const freeLabCommand = { type: 'degrade-component', component: 'cooling', amount: 45 };
  const freeLabComparison = freeLab.replayFreeLabExperiment(freeLabBase, [freeLabCommand], 3);
  const freeLabCheckpoint = freeLab.createFreeLabCheckpoint({
    computer: freeLabComparison.candidate,
    prediction: '散热',
    lockedPrediction: '散热',
    predictionResult: freeLab.predictFreeLabBottleneck(freeLabComparison.candidate),
    baseline: freeLabBase,
    experimentBase: freeLabBase,
    experimentCommands: [freeLabCommand],
    experimentSeconds: 3,
    faultComponent: 'cooling',
  });
  assert.ok(freeLab.restoreFreeLabCheckpoint(freeLabCheckpoint)?.comparison, 'The active A/B experiment must pass its production checkpoint replay.');

  const challenge = precision.createPrecisionChallenge('cooling-throttle', 10, 35014);
  const precisionAction = { atTick: challenge.initialState.tick, command: { type: 'repair-component', component: 'cooling' } };
  const precisionApplied = engine.applySimulationCommand(challenge.initialState, precisionAction.command);
  assert.equal(precisionApplied.accepted, true, 'The precision checkpoint fixture must contain a valid repair action.');
  const precisionArenaCheckpoint = precision.createPrecisionArenaCheckpoint({
    challenge,
    actions: [precisionAction],
    prediction: '散热',
    predictionLocked: true,
    selectedPart: 'cooling',
    variable: { name: 'fan-curve', value: 90 },
    computer: precisionApplied.state,
  });
  assert.ok(precision.restorePrecisionArenaCheckpoint(precisionArenaCheckpoint), 'The live precision round must pass its production checkpoint replay.');

  return {
    checkpoints: { clinicCheckpoint, adventureCheckpoint, towerDefenseCheckpoint, bootEscapeCheckpoint, freeLabCheckpoint, precisionArenaCheckpoint },
    sharedComputer,
  };
}

function assertModeCheckpoints(progress, expected, label) {
  for (const [key, value] of Object.entries(expected)) {
    assert.deepEqual(progress[key], value, label + ': ' + key + ' must survive the cloud/profile round-trip exactly.');
  }
}

function assertPc160Report(report, label) {
  assert.ok(report, label + ': PC-160 report is missing.');
  assert.equal(report.caseId, 'PC-160', label + ': report must identify PC-160.');
  assert.equal(report.wrongGuesses, 2, label + ': both rejected attempts must remain in the report.');
  assert.equal(report.metrics.before.fps, 30, label + ': the pre-repair game output must remain 30 FPS.');
  assert.equal(report.metrics.after.fps, 118.2, label + ': the post-repair game output must remain 118.2 FPS.');
  assert.equal(report.metrics.before.gpuRenderFps, 118.2, label + ': GPU render capacity before repair must remain 118.2 FPS.');
  assert.equal(report.metrics.after.gpuRenderFps, 118.2, label + ': GPU rendering must remain unchanged after repair.');
  const parts = new Map(report.parts.map((part) => [part.id, part]));
  const runtimeProfile = parts.get('operatingSystem');
  assert.equal(runtimeProfile?.condition, 'root', label + ': the per-game runtime profile must remain the diagnosed root cause.');
  assert.match(runtimeProfile?.beforeReading ?? '', /30 FPS/);
  assert.match(runtimeProfile?.beforeReading ?? '', /GPU 渲染 118\.2 FPS/);
  assert.match(runtimeProfile?.afterReading ?? '', /无限制/);
  assert.match(runtimeProfile?.afterReading ?? '', /实际 118\.2 FPS/);
  for (const controlId of ['gpu', 'driver', 'display', 'cpu']) {
    assert.equal(parts.get(controlId)?.condition, 'normal', label + ': healthy comparison ' + controlId + ' must remain normal.');
  }
}

async function seedLocalClinicReports(browser, reports, modeCheckpoints, sharedComputer) {
  const encodedReports = JSON.stringify(reports);
  const encodedCheckpoints = JSON.stringify(modeCheckpoints);
  const encodedSharedComputer = JSON.stringify(sharedComputer);
  const completedCaseIds = JSON.stringify(clinicCaseIds);
  const bestScores = JSON.stringify(Object.fromEntries(reports.map((report) => [report.caseId, report.score])));
  const completionCounts = JSON.stringify(Object.fromEntries(reports.map((report) => [report.caseId, 1])));
  const expression = `(async () => {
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
      if (!progress) return;
      progress.clinicCaseRecords = ${encodedReports};
      Object.assign(progress, ${encodedCheckpoints});
      progress.sharedComputer = ${encodedSharedComputer};
      progress.completedCaseIds = [...new Set([...(progress.completedCaseIds ?? []), ...${completedCaseIds}])];
      progress.lastCaseId = ${JSON.stringify(clinicCaseIds.at(-1))};
      progress.bestScores = { ...progress.bestScores, ...${bestScores} };
      progress.completionCounts = { ...progress.completionCounts, ...${completionCounts} };
      store.put(progress, 'local-player');
    };
    request.onerror = () => tx.abort();
    await new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB clinic report seed was aborted.'));
    });
    db.close();
    return true;
  })()`;
  assert.equal(await evaluate(browser, expression, 'seed local clinic records'), true, 'Could not seed the three case reports into isolated IndexedDB.');
  await browser.devtools.command('Page.reload', { ignoreCache: true });
  await waitFor(browser,
    `(() => ({ ready: document.querySelector('#cloud-panel-harness')?.dataset.status, state: document.querySelector('.account-sync-state')?.textContent.trim() }))()`,
    (value) => value?.ready === 'ready' && value.state === '待选择',
    'seeded local reports are ready for explicit cloud upload',
  );
  const progress = await waitFor(browser, 'window.__pcwReadLocalProgress()', (value) => value?.clinicCaseRecords?.length === clinicCaseIds.length, 'local clinic reports loaded');
  assert.deepEqual(progress.clinicCaseRecords, reports, 'local IndexedDB must retain all exact generated clinic reports');
  return progress;
}

async function deleteTemporaryAccount(account) {
  if (account.cookie) {
    const response = await apiRequest('/api/account', {
      method: 'DELETE',
      cookie: account.cookie,
      body: { password: account.password },
    });
    if (response.status === 204) return;
    const detail = 'Temporary account deletion failed: ' + response.status + ' ' + await response.text();
    if (!/^[0-9a-f-]{36}$/i.test(account.userId)) throw new Error('Refusing database cleanup for an invalid temporary account ID. ' + detail);
    execFileSync('docker', [
      'compose', 'exec', '-T', 'db', 'psql', '-v', 'ON_ERROR_STOP=1', '-U', 'pcworld', '-d', 'pcworld',
      '-c', `DELETE FROM users WHERE id = '${account.userId}'`,
    ], { stdio: 'ignore' });
    console.log(detail + '; the test-only database cleanup removed that temporary account.');
    return;
  }
  if (!/^[0-9a-f-]{36}$/i.test(account.userId)) throw new Error('Refusing database cleanup for an invalid temporary account ID.');
  execFileSync('docker', [
    'compose', 'exec', '-T', 'db', 'psql', '-v', 'ON_ERROR_STOP=1', '-U', 'pcworld', '-d', 'pcworld',
    '-c', `DELETE FROM users WHERE id = '${account.userId}'`,
  ], { stdio: 'ignore' });
  console.log('Temporary account deleted by test-only database cleanup.');
}

const tempRoot = path.resolve(os.tmpdir());
const profiles = [];
const browsers = [];
const checks = [];
const cleanupErrors = [];
const vite = await createServer({ server: { host: '127.0.0.1', port: 0, strictPort: true }, appType: 'mpa' });
let webOrigin = '';
let primaryError;

try {
  await vite.listen();
  webOrigin = vite.resolvedUrls?.local?.[0] ?? '';
  assert.ok(webOrigin, 'The isolated Vite server did not expose a local URL.');
  const apiHealth = await fetch(apiOrigin + '/api/health', { signal: AbortSignal.timeout(5_000) });
  assert.equal(apiHealth.ok, true, 'The existing API must be available at ' + apiOrigin);
  const releaseResponse = await fetch(apiOrigin + '/api/content/latest', { signal: AbortSignal.timeout(5_000) });
  assert.equal(releaseResponse.ok, true, 'The active immutable clinic content release must be available.');
  const releasePayload = await releaseResponse.json();
  const clinicContentVersion = releasePayload.release?.content_version;
  assert.match(clinicContentVersion ?? '', /^[A-Za-z0-9][A-Za-z0-9._-]{2,99}$/, 'The active clinic release must expose a valid immutable version.');
  const harness = await fetch(webOrigin + '/scripts/e2e-cloud-save-panel.html', { signal: AbortSignal.timeout(5_000) });
  assert.equal(harness.ok, true, 'The existing cloud panel harness must be served by Vite.');

  const reports = await makeClinicReports(vite, clinicContentVersion);
  const modeFixtures = await makeModeCheckpoints(vite, clinicContentVersion);
  assert.ok(reports.every((report) => report.contentVersion === clinicContentVersion), 'Every generated clinic report must identify the active published release.');
  const { checkpoints: modeCheckpoints, sharedComputer } = modeFixtures;
  const adventureCheckpointModule = await vite.ssrLoadModule('/src/game/adventure-checkpoint.ts');
  assert.ok(adventureCheckpointModule.normalizeAdventureCheckpoint(modeCheckpoints.adventureCheckpoint), 'The generated campaign checkpoint must remain valid in the shared cloud-test module context.');
  assertPc160Report(reports.find((report) => report.caseId === 'PC-160'), 'authoritative report serializer');
  const uploader = await registerTemporaryAccount('A');
  const browserA = await createBrowser(webOrigin, uploader, tempRoot, profiles);
  browsers.push(browserA);
  const initialProgress = await waitFor(browserA, 'window.__pcwReadLocalProgress()', (value) => value?.schemaVersion === 26, 'empty local v26 profile');
  assert.deepEqual(initialProgress.clinicCaseRecords, [], 'the upload profile must start without clinic reports.');
  const localProgress = await seedLocalClinicReports(browserA, reports, modeCheckpoints, sharedComputer);
  assertModeCheckpoints(localProgress, modeCheckpoints, 'local IndexedDB');
  assert.deepEqual(localProgress.sharedComputer, sharedComputer, 'The active campaign checkpoint and authoritative shared computer must start from the same state.');
  assert.ok(adventureCheckpointModule.normalizeAdventureCheckpoint(localProgress.adventureCheckpoint), 'The IndexedDB campaign checkpoint must pass the production validator.');
  assertPc160Report(localProgress.clinicCaseRecords.find((report) => report.caseId === 'PC-160'), 'local IndexedDB');
  checks.push('PC-158/PC-159/PC-160 reports and six replay-validated mode checkpoint snapshots are stored in isolated local IndexedDB');

  await clickButton(browserA, '上传本机进度');
  await waitFor(browserA, "document.querySelector('.account-sync-state')?.textContent.trim()", (value) => value === '已同步', 'local clinic report upload');
  let cloud = await readCloudSave(uploader);
  assert.equal(cloud.revision, 1, 'the report upload must create cloud revision 1.');
  assert.equal(cloud.progress.schemaVersion, 26, 'the current upload must use progress schema v26.');
  assert.deepEqual(cloud.progress.clinicCaseRecords, reports, 'the cloud payload must preserve all full clinic reports exactly.');
  assertModeCheckpoints(cloud.progress, modeCheckpoints, 'cloud schema v26 upload');
  assert.deepEqual(cloud.progress.sharedComputer, sharedComputer, 'The cloud save must preserve the computer paired with the active campaign checkpoint.');
  assert.ok(adventureCheckpointModule.normalizeAdventureCheckpoint(cloud.progress.adventureCheckpoint), 'The v26 cloud campaign checkpoint must pass the production validator after PostgreSQL JSONB storage.');
  assert.deepEqual(cloud.progress.completedCaseIds.filter((id) => clinicCaseIds.includes(id)), clinicCaseIds);
  assertPc160Report(cloud.progress.clinicCaseRecords.find((report) => report.caseId === 'PC-160'), 'cloud schema v26 upload');
  checks.push('AccountPanel UI uploads all three complete reports and six mode checkpoint snapshots to cloud-progress');
  await closeBrowser(browserA);
  browsers.splice(browsers.indexOf(browserA), 1);

  const legacyPayload = { ...cloud.progress, schemaVersion: 25 };
  delete legacyPayload.replayLibrary;
  await writeCloudSave(uploader, legacyPayload, cloud.revision, 25);
  const legacyCloud = await readCloudSave(uploader);
  assert.equal(legacyCloud.schemaVersion, 25, 'the compatibility fixture must be a v25 cloud save.');
  assert.equal(legacyCloud.progress.schemaVersion, 25, 'the legacy payload must carry schemaVersion 25.');
  assert.deepEqual(legacyCloud.progress.clinicCaseRecords, reports, 'the actual schema v25 cloud payload must retain all clinic reports introduced before v25.');
  assertModeCheckpoints(legacyCloud.progress, modeCheckpoints, 'cloud schema v25 payload');
  assert.deepEqual(legacyCloud.progress.sharedComputer, sharedComputer, 'The schema v25 payload must preserve the authoritative computer snapshot.');
  assertPc160Report(legacyCloud.progress.clinicCaseRecords.find((report) => report.caseId === 'PC-160'), 'schema v25 cloud payload');
  const progressModule = await vite.ssrLoadModule('/src/storage/local-progress.ts');
  assert.ok(adventureCheckpointModule.normalizeAdventureCheckpoint(legacyCloud.progress.adventureCheckpoint), 'The raw schema v25 adventure checkpoint must remain valid before profile migration.');
  const isolatedAdventureMigration = progressModule.normalizePlayerProgress({
    ...progressModule.createEmptyProgress('PC-014'),
    schemaVersion: 25,
    adventureCheckpoint: legacyCloud.progress.adventureCheckpoint,
  });
  assert.deepEqual(isolatedAdventureMigration?.adventureCheckpoint, modeCheckpoints.adventureCheckpoint, 'The schema v25 profile migrator must preserve an adventure checkpoint in isolation.');
  const migratedLegacy = progressModule.normalizePlayerProgress(legacyCloud.progress);
  assert.equal(migratedLegacy?.schemaVersion, 26, 'v25 cloud progress must normalize to the current local schema.');
  assert.deepEqual(migratedLegacy?.clinicCaseRecords, reports, 'normalizing v25 progress must preserve all clinic reports.');
  assertModeCheckpoints(migratedLegacy, modeCheckpoints, 'v25-to-v26 normalization');
  assert.deepEqual(migratedLegacy?.sharedComputer, sharedComputer, 'The v25-to-v26 migration must preserve the same authoritative computer state.');
  assertPc160Report(migratedLegacy?.clinicCaseRecords.find((report) => report.caseId === 'PC-160'), 'v25-to-v26 normalization');
  checks.push('schema v25 cloud payload migrates to local v26 and retains all three reports plus all six replay-validated mode checkpoint snapshots');

  const otherAccount = await registerTemporaryAccount('B');
  const ownEmpty = await apiRequest('/api/cloud-save', { cookie: otherAccount.cookie, context: otherAccount.userId });
  assert.equal(ownEmpty.status, 404, 'a separate account must not inherit the uploader cloud save.');
  const wrongAccountRead = await apiRequest('/api/cloud-save', { cookie: otherAccount.cookie, context: uploader.userId });
  assert.equal(wrongAccountRead.status, 409, 'a second account must not read cloud data with the first account context.');
  assert.equal((await wrongAccountRead.json()).error, 'cloud_account_context_changed');
  const wrongAccountWrite = await apiRequest('/api/cloud-save', {
    method: 'PUT',
    cookie: otherAccount.cookie,
    context: uploader.userId,
    body: {
      schemaVersion: 25,
      contentVersion: 'pc-world-content-v1',
      simulationVersion: 'pc-world-simulation-v2',
      revision: legacyCloud.revision,
      payload: { ...legacyCloud.progress, clinicCaseRecords: [] },
    },
  });
  assert.equal(wrongAccountWrite.status, 409, 'a second account must not overwrite the uploader cloud save.');
  assert.equal((await wrongAccountWrite.json()).error, 'cloud_account_context_changed');
  cloud = await readCloudSave(uploader);
  assert.deepEqual(cloud.progress.clinicCaseRecords, reports, 'rejected cross-account requests must leave the uploader report payload unchanged.');
  checks.push('second temporary account gets no report and mismatched account-context GET/PUT are rejected without changing the owner save');

  const browserB = await createBrowser(webOrigin, uploader, tempRoot, profiles);
  browsers.push(browserB);
  const freshProfile = await waitFor(browserB, 'window.__pcwReadLocalProgress()', (value) => value?.schemaVersion === 26, 'fresh second-profile progress');
  assert.deepEqual(freshProfile.clinicCaseRecords, [], 'the second isolated profile must not start with the uploader reports.');
  await waitFor(browserB,
    `(() => ({ state: document.querySelector('.account-sync-state')?.textContent.trim(), restore: [...document.querySelectorAll('button')].some((button) => !button.disabled && button.textContent.includes('恢复云端到本机')) }))()`,
    (value) => value?.state === '待选择' && value.restore,
    'cloud reports are offered to the second browser copy',
  );
  await clickButton(browserB, '恢复云端到本机');
  await waitFor(browserB, "document.querySelector('.account-sync-state')?.textContent.trim()", (value) => value === '已同步', 'cloud report restore');
  const restored = await waitFor(browserB, 'window.__pcwReadLocalProgress()', (value) => value?.clinicCaseRecords?.length === clinicCaseIds.length, 'restored reports in second-profile IndexedDB');
  assert.equal(restored.schemaVersion, 26, 'the restored local copy must use the current progress schema.');
  assert.deepEqual(restored.clinicCaseRecords, reports, 'the second browser profile must restore the exact three report records.');
  assertModeCheckpoints(restored, modeCheckpoints, 'second Edge profile restore');
  assert.deepEqual(restored.sharedComputer, sharedComputer, 'The second browser profile must restore the checkpoint-bound computer.');
  assert.deepEqual(restored.completedCaseIds.filter((id) => clinicCaseIds.includes(id)), clinicCaseIds);
  assertPc160Report(restored.clinicCaseRecords.find((report) => report.caseId === 'PC-160'), 'restored browser profile');
  await browserB.devtools.command('Page.reload', { ignoreCache: true });
  await waitFor(browserB,
    `document.querySelector('#cloud-panel-harness')?.dataset.status`,
    (value) => value === 'ready',
    'restored cloud profile reloads its harness',
  );
  const afterReload = await waitFor(browserB, 'window.__pcwReadLocalProgress()', (value) => value?.clinicCaseRecords?.length === clinicCaseIds.length, 'restored reports persist after refresh');
  assert.deepEqual(afterReload.clinicCaseRecords, reports, 'refresh must preserve the exact restored clinic reports.');
  assertModeCheckpoints(afterReload, modeCheckpoints, 'second Edge profile refresh');
  assert.deepEqual(afterReload.sharedComputer, sharedComputer, 'Refreshing the second profile must retain the same checkpoint-bound computer.');
  assertPc160Report(afterReload.clinicCaseRecords.find((report) => report.caseId === 'PC-160'), 'refreshed browser profile');
  const cloudAfterRestore = await readCloudSave(uploader);
  assert.deepEqual(cloudAfterRestore.progress.clinicCaseRecords, reports, 'restoring and refreshing another profile must not delete or rewrite the owner cloud reports.');
  await browserB.devtools.command('Page.navigate', { url: webOrigin + '/' });
  const resumedClinic = await waitFor(browserB,
    `(() => ({ caseId: document.querySelector('.case-id span')?.textContent.trim(), status: document.querySelector('.clinic-save-status')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim(), partRemoved: document.querySelector('.missing-part-notice')?.textContent.trim() }))()`,
    (value) => value?.caseId === 'PC-014' && value.status?.includes('已恢复未结案病例') && value.phase?.includes('执行修复') && value.partRemoved,
    'the actual clinic screen resumes the cloud-restored repair checkpoint',
    60_000,
  );
  assert.match(resumedClinic.status, /误判 1 次/);
  assert.match(resumedClinic.partRemoved, /拆下|缺件/);
  checks.push('the actual game opens the cloud-restored PC-014 repair checkpoint at its saved phase, part-removal state, and error count');
  await clickButton(browserB, '冒险世界');
  const resumedAdventure = await waitFor(browserB,
    `(() => ({ status: document.querySelector('.adventure-save-status')?.textContent.trim(), mission: document.querySelector('.adventure-map-objective h2')?.textContent.trim(), evidence: document.querySelector('.adventure-combat-evidence .adventure-evidence-chip')?.textContent.trim(), feedback: document.querySelector('.adventure-combat-feedback')?.textContent.trim() }))()`,
    (value) => value?.status?.includes('战役进度已恢复') && value.mission && value.evidence?.includes('缓存命中') && value.feedback?.includes('判断不匹配'),
    'the actual adventure screen resumes its scanned and misdiagnosed CPU encounter',
    60_000,
  );
  assert.match(resumedAdventure.feedback, /判断不匹配/);
  assert.match(resumedAdventure.evidence, /缓存命中/);
  checks.push('the actual adventure screen resumes the cloud-restored CPU encounter with its scan evidence, diagnosis feedback, and running action window');
  checks.push('a separate Edge profile restores the v25 cloud copy through the AccountPanel UI and keeps reports and all six mode checkpoint snapshots after refresh');
  assert.deepEqual(browserA?.errors ?? [], [], 'the uploader browser must not report JavaScript errors.');
  assert.deepEqual(browserB.errors, [], 'the restore browser must not report JavaScript errors.');
  console.log(JSON.stringify({
    status: 'passed',
    cases: clinicCaseIds,
    localSchema: 26,
    uploadedSchema: 26,
    restoredFromSchema: 25,
    ownerRevisionAfterRestore: cloudAfterRestore.revision,
    accountBoundary: 'separate account has no save; cross-account context read/write rejected',
    checks,
  }, null, 2));
} catch (error) {
  primaryError = error;
} finally {
  for (const browser of browsers.reverse()) {
    try { await closeBrowser(browser); }
    catch (error) { cleanupErrors.push(error); }
  }
  for (const account of accounts.reverse()) {
    try { await deleteTemporaryAccount(account); }
    catch (error) { cleanupErrors.push(error); }
  }
  try { await vite.close(); }
  catch (error) { cleanupErrors.push(error); }
  for (const profile of profiles) {
    if (!profile.startsWith(tempRoot + path.sep)) {
      cleanupErrors.push(new Error('Refusing to remove a profile outside the system temp directory: ' + profile));
      continue;
    }
    try { await rm(profile, { recursive: true, force: true }); }
    catch (error) { cleanupErrors.push(error); }
  }
}

if (primaryError) throw primaryError;
if (cleanupErrors.length) throw new AggregateError(cleanupErrors, 'Clinic report cloud browser verification ran, but cleanup failed.');
