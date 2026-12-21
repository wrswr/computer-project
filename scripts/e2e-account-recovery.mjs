import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { createServer } from 'vite';

const apiUrl = 'http://127.0.0.1:3000';
const mailpitUrl = process.env.PCW_E2E_MAILPIT_URL ?? `http://127.0.0.1:${process.env.PCWORLD_MAILPIT_UI_HOST_PORT ?? 8025}`;
const email = `pcw-recovery-${randomUUID()}@example.test`;
const originalEnvironment = {
  requireVerifiedEmail: process.env.REQUIRE_VERIFIED_EMAIL,
  authEmailMode: process.env.AUTH_EMAIL_MODE,
};
const results = [];
const consumedMailIds = new Set();
let sessionCookie = '';
let password = 'initial-test-password-1';
let userCreated = false;
let mailpitWasRunning = false;
let mailpitStartedForTest = false;
let vite;
let clinicCheckpoint;
let adventureCheckpoint;

function compose(args, environment = process.env) {
  return execFileSync('docker', ['compose', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: environment });
}

async function request(path, { method = 'GET', body, cookie, headers = {} } = {}) {
  return fetch(apiUrl + path, {
    method,
    headers: {
      ...(body ? { 'content-type': 'application/json' } : {}),
      ...(cookie ? { cookie } : {}),
      ...headers,
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
}

async function assertStatus(response, expected, label) {
  if (response.status !== expected) throw new Error(`${label}: expected ${expected}, received ${response.status}: ${await response.clone().text()}`);
  results.push({ step: label, status: response.status });
}

async function waitForToken(parameter) {
  const pattern = new RegExp(`${parameter}=([A-Za-z0-9_-]{40,})`);
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const query = new URLSearchParams({ query: `to:${email}`, start: '0', limit: '20' });
    const searchResponse = await fetch(`${mailpitUrl}/api/v1/search?${query}`, { signal: AbortSignal.timeout(2_000) });
    if (!searchResponse.ok) throw new Error(`Mailpit search failed (${searchResponse.status}); check the email-test profile at ${mailpitUrl}`);
    const search = await searchResponse.json();
    const summaries = (search.messages ?? []).filter((message) =>
      !consumedMailIds.has(message.ID) && message.To?.some((recipient) => recipient.Address?.toLowerCase() === email.toLowerCase()),
    );
    for (const summary of summaries) {
      const messageResponse = await fetch(`${mailpitUrl}/api/v1/message/${encodeURIComponent(summary.ID)}`, { signal: AbortSignal.timeout(2_000) });
      if (!messageResponse.ok) continue;
      const message = await messageResponse.json();
      if (!message.To?.some((recipient) => recipient.Address?.toLowerCase() === email.toLowerCase())) continue;
      const body = `${message.Text ?? ''}\n${message.HTML ?? ''}`;
      const token = body.match(pattern)?.[1];
      if (!token) continue;
      consumedMailIds.add(summary.ID);
      const expectedSubject = parameter === 'email_verify' ? '验证你的 PC WORLD 邮箱' : '重置 PC WORLD 密码';
      if (message.Subject !== expectedSubject || !body.includes('30 分钟内有效')) {
        throw new Error('delivered account email is missing its expected subject or expiry instructions');
      }
      results.push({ step: `${parameter === 'email_verify' ? 'verification' : 'password reset'} email delivered through SMTP to the requested mailbox`, status: 'verified' });
      return token;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`No ${parameter} token was found in the Mailpit inbox for ${email}`);
}

function expireToken(token) {
  const hash = createHash('sha256').update(token).digest('hex');
  compose(['exec', '-T', 'db', 'psql', '-U', 'pcworld', '-d', 'pcworld', '-c', `UPDATE account_action_tokens SET expires_at = now() - interval '1 minute' WHERE token_hash = '${hash}'`]);
}

try {
  vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', optimizeDeps: { noDiscovery: true, include: [] } });
  const [campaign, checkpointRules, adventureModule, engine, adventureRules, adventureCheckpointRules] = await Promise.all([
    vite.ssrLoadModule('/src/content/campaign.ts'),
    vite.ssrLoadModule('/src/game/clinic-checkpoint.ts'),
    vite.ssrLoadModule('/src/game/adventure-mission.ts'),
    vite.ssrLoadModule('/src/simulation/engine.ts'),
    vite.ssrLoadModule('/src/game/adventure-rules.ts'),
    vite.ssrLoadModule('/src/game/adventure-checkpoint.ts'),
  ]);
  clinicCheckpoint = checkpointRules.createClinicCheckpoint({
    schemaVersion: 1,
    gameCase: campaign.campaignCases.find(({ id }) => id === 'PC-014'),
    phase: 'repair', selected: 'cooling', repaired: false, partRemoved: true, replacementPartId: '',
    wrongGuesses: 1, diagnosisSelection: [], notice: 'E2E 云档恢复断点',
  });
  if (!clinicCheckpoint) throw new Error('Could not prepare a valid clinic checkpoint for cloud round-trip verification.');
  const mission = adventureModule.adventureMissions.find(({ world }) => world === 'cpu');
  const missionBase = engine.createComputerState(77901, 'game-1080p');
  const adventureComputer = adventureRules.startAdventureMission(missionBase, mission);
  adventureCheckpoint = adventureCheckpointRules.createAdventureCheckpoint({
    missionId: 'cpu', contentVersion: 'campaign-1.5.2', missionSnapshot: mission, missionBase, computer: adventureComputer,
    commands: [], actions: [], prediction: '', predictionLocked: false, predictionResult: null,
    repairApproach: 'full', scanTarget: 'cpu', scanReceipts: [], dronePosition: [0, 0], observationCount: 0,
    wrongPredictionCount: 0, missionFailed: false, failureIntel: null, repairAttempted: false,
  });
  if (!adventureCheckpoint) throw new Error('Could not prepare a valid adventure checkpoint for cloud round-trip verification.');
  const verifiedEnvironment = {
    ...process.env,
    REQUIRE_VERIFIED_EMAIL: 'true',
    AUTH_EMAIL_MODE: 'smtp',
    AUTH_EMAIL_FROM: 'PC WORLD <no-reply@example.test>',
    SMTP_HOST: 'mailpit',
    SMTP_PORT: '1025',
    SMTP_SECURE: 'false',
    SMTP_USER: '',
    SMTP_PASS: '',
    SMTP_REQUIRE_TLS: 'false',
  };
  const runningMailpit = compose(['--profile', 'email-test', 'ps', '--status', 'running', '--services'], process.env);
  mailpitWasRunning = runningMailpit.split(/\r?\n/).includes('mailpit');
  compose(['--profile', 'email-test', 'up', '-d', 'mailpit'], verifiedEnvironment);
  mailpitStartedForTest = !mailpitWasRunning;
  compose(['up', '-d', '--force-recreate', 'api'], verifiedEnvironment);
  let apiReady = false;
  for (let attempt = 0; attempt < 120; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 1200);
    try {
      const health = await fetch(apiUrl + '/api/health', { signal: controller.signal });
      if (health.ok) {
        apiReady = true;
        break;
      }
    } catch { /* Wait for the recreated container to start listening. */ }
    finally { clearTimeout(timeout); }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  if (!apiReady) throw new Error('recreated API did not become healthy within 120 attempts');

  const registration = await request('/api/auth/register', {
    method: 'POST',
    body: { email, password, nickname: 'Recovery QA' },
  });
  await assertStatus(registration, 202, 'production-mode registration requires email verification');
  userCreated = true;
  const initialProgressSql = "SELECT schema_version::text || ':' || (progress_json->>'schemaVersion') || ':' || (progress_json ? 'bootEscapeRuns') || ':' || (progress_json ? 'clinicCaseRecords') || ':' || (progress_json ? 'towerDefenseCheckpoint') || ':' || (progress_json ? 'bootEscapeCheckpoint') || ':' || (progress_json ? 'freeLabCheckpoint') || ':' || (progress_json ? 'precisionArenaCheckpoint') || ':' || (progress_json ? 'clinicCheckpoint') || ':' || (progress_json ? 'adventureCheckpoint') FROM player_progress WHERE user_id = (SELECT id FROM users WHERE email = '" + email + "')";
  const initialProgress = compose(['exec', '-T', 'db', 'psql', '-U', 'pcworld', '-d', 'pcworld', '-At', '-c', initialProgressSql]).trim();
  if (initialProgress !== '26:26:true:true:true:true:true:true:true:true') throw new Error('new account must begin with schema v26 and empty replay/report/checkpoint fields; received ' + initialProgress);
  results.push({ step: 'new cloud profile initializes at schema v26 with replay, report, build, adventure, hardware catalog, defense, boot, lab, arena, clinic, and adventure checkpoints', status: 'verified' });

  const blockedLogin = await request('/api/auth/login', { method: 'POST', body: { email, password } });
  await assertStatus(blockedLogin, 403, 'unverified account cannot log in');

  const expiredVerificationToken = await waitForToken('email_verify');
  expireToken(expiredVerificationToken);
  const expiredVerification = await request('/api/auth/email/confirm', { method: 'POST', body: { token: expiredVerificationToken } });
  await assertStatus(expiredVerification, 400, 'expired email verification token is rejected');
  const resend = await request('/api/auth/email/resend', { method: 'POST', body: { email } });
  await assertStatus(resend, 202, 'email verification link can be resent');
  const verificationToken = await waitForToken('email_verify');
  const verification = await request('/api/auth/email/confirm', { method: 'POST', body: { token: verificationToken } });
  await assertStatus(verification, 200, 'single-use email verification');
  sessionCookie = (verification.headers.get('set-cookie') ?? '').split(';')[0];
  if (!sessionCookie.startsWith('pcw_session=')) throw new Error('verification did not issue an authenticated session');
  const cloudAccountId = compose(['exec', '-T', 'db', 'psql', '-U', 'pcworld', '-d', 'pcworld', '-At', '-c', `SELECT id FROM users WHERE email = '${email}'`]).trim();
  if (!/^[0-9a-f-]{36}$/i.test(cloudAccountId)) throw new Error('verified account did not expose a valid cloud context ID');
  const cloudContext = { 'x-pcw-account-context': cloudAccountId };

  const reusedVerification = await request('/api/auth/email/confirm', { method: 'POST', body: { token: verificationToken } });
  await assertStatus(reusedVerification, 400, 'verification token cannot be reused');

  const missingCloudSave = await request('/api/cloud-save', { cookie: sessionCookie, headers: cloudContext });
  await assertStatus(missingCloudSave, 404, 'new account starts without an implicit cloud-save choice');
  const missingContextRead = await request('/api/cloud-save', { cookie: sessionCookie });
  await assertStatus(missingContextRead, 409, 'cloud reads require the expected account context');
  const localProgressResponse = await request('/api/progress', { cookie: sessionCookie });
  await assertStatus(localProgressResponse, 200, 'authenticated v26 profile progress is readable');
  const localProgressResult = await localProgressResponse.json();
  const bootstrappedProgress = localProgressResult.progress?.progress_json ?? localProgressResult.progress?.progressJson;
  if (!bootstrappedProgress || bootstrappedProgress.schemaVersion !== 26 || bootstrappedProgress.bootEscapeCheckpoint !== null || bootstrappedProgress.freeLabCheckpoint !== null || bootstrappedProgress.precisionArenaCheckpoint !== null || bootstrappedProgress.clinicCheckpoint !== null || bootstrappedProgress.adventureCheckpoint !== null) throw new Error('authenticated profile must expose a v26 progress payload with empty startup, lab, arena, clinic, and adventure checkpoints');

  const clinicRecord = {
    version: 1,
    id: 'PC-014-cloud-e2e-001',
    caseId: 'PC-014',
    seed: 14027,
    completedAt: 1764700000123,
    score: 92,
    wrongGuesses: 1,
    parts: [
      { id: 'cooling', condition: 'root', role: '把处理器产生的热量带离核心区域', beforeReading: 'CPU 96°C · 降频 58%', afterReading: 'CPU 72°C · 未触发降频', explanation: '风道受阻使处理器过热并触发保护性降频。' },
      { id: 'cpu', condition: 'complication', role: '处理游戏逻辑并向显卡提交画面任务', beforeReading: '96°C · 降频 58%', afterReading: '72°C · 未触发降频', explanation: 'CPU 受到散热病根影响；热降频让显卡等待任务。' },
      { id: 'gpu', condition: 'complication', role: '并行完成画面计算与渲染', beforeReading: '利用率 43% · 正在等待任务', afterReading: '利用率 86% · 任务恢复', explanation: 'GPU 利用率偏低是上游 CPU 降频造成的连带现象。' },
    ],
    causeChain: {
      initial: ['散热效率不足', 'CPU 温度升高并触发降频', 'GPU 等待 CPU 供给画面任务', '帧率下降'],
      repaired: ['风道恢复', 'CPU 持续性能恢复', 'GPU 获得连续任务', '帧率回到目标区间'],
    },
    metrics: {
      before: { fps: 38, cpuUtilization: 58, cpuTemperature: 96, cpuThrottle: 58, gpuUtilization: 43, memoryUtilization: 40, vramUtilization: 55, gpuMemoryOverflowGb: 0, storageActivity: 12, storageFreeSpaceGb: 200, writeFailure: false, gpuPowerLimit: 0, networkLatencyMs: 20, packetLossPercent: 0, systemPowerW: 310, powerHeadroomW: 140, stabilityScore: 74, bootStatus: '就绪' },
      after: { fps: 86, cpuUtilization: 64, cpuTemperature: 72, cpuThrottle: 0, gpuUtilization: 86, memoryUtilization: 42, vramUtilization: 58, gpuMemoryOverflowGb: 0, storageActivity: 14, storageFreeSpaceGb: 200, writeFailure: false, gpuPowerLimit: 0, networkLatencyMs: 20, packetLossPercent: 0, systemPowerW: 330, powerHeadroomW: 120, stabilityScore: 100, bootStatus: '就绪' },
    },
    repair: { title: '清理散热风道', detail: '移除进风口与鳍片间的积尘', confirmation: '风道已清理，冷空气可以通过散热器带走热量。' },
    completionMessage: '沿证据链找到散热问题，修复后通过相同工况复测。',
  };
  const adventureReplay = {
    missionId: 'cpu', contentVersion: 'campaign-1.3.0',
    missionSnapshot: { world: 'cpu', name: '冻结战役快照', focus: '保持本局关卡规则稳定。', workload: 'game-1080p', component: 'cpu', faultAmount: 50, expected: 'CPU' },
    score: 100, approach: 'full', initialState: {}, commands: [], actions: [], finalTick: 0,
    finalFingerprint: 'e2e-snapshot-fingerprint', createdAt: 1764700000124,
  };
  const builderChallengeSnapshot = {
    id: 'BUILD-CREATOR-002', title: '毕业挑战：配置视频剪辑工作站', brief: '为多轨 4K 视频剪辑配置电脑。', scenario: '多轨 4K 视频剪辑',
    minCpuTier: 2, minGpuTier: 2, minMemoryGb: 32, minVramGb: 8, textureWorkingSetGb: 8,
    minStorageGb: 2000, minStorageReadMb: 4000, efficiencyReferencePowerW: 270,
    minimumPowerHeadroomRatio: 1.25, minimumCoolingHeadroomRatio: 1.2,
    workloadWeights: { cpu: 0.4, gpu: 0.2, memory: 0.2, storage: 0.2 }, scoreModelVersion: 2,
  };
  const builderResult = {
    selection: { cpu: 'cpu-r5-7500f', motherboard: 'board-b650m-d5', memory: 'memory-ddr5-32', gpu: 'gpu-rtx-4060', storage: 'storage-nvme-2tb', cooler: 'cooler-tower', psu: 'psu-650', case: 'case-mid-tower', operatingSystem: 'os-training-64' },
    score: 93, performanceScore: 88, stabilityScore: 100, efficiencyScore: 96,
    estimatedSystemPowerW: 280, powerHeadroomW: 370, usableMemoryGb: 32,
    challengeSnapshot: builderChallengeSnapshot, contentVersion: 'campaign-1.4.0',
  };
  const cloudProgress = {
    ...bootstrappedProgress,
    clinicCheckpoint,
    adventureCheckpoint,
    clinicCaseRecords: [clinicRecord],
    worldMissionReplays: { cpu: adventureReplay },
    builderCompletedChallengeIds: ['BUILD-CREATOR-002'],
    builderResults: { 'BUILD-CREATOR-002': builderResult },
  };
  const firstCloudWrite = await request('/api/cloud-save', {
    method: 'PUT', cookie: sessionCookie,
    headers: cloudContext,
    body: { schemaVersion: 26, contentVersion: 'pc-world-content-v1', simulationVersion: 'pc-world-simulation-v2', revision: 0, payload: cloudProgress },
  });
  await assertStatus(firstCloudWrite, 200, 'v26 clinic history, adventure and resume checkpoints can be uploaded as the initial cloud save');
  const firstCloudWriteBody = await firstCloudWrite.json();
  if (firstCloudWriteBody.revision !== 1) throw new Error('initial cloud save must create revision 1');
  const cloudReadResponse = await request('/api/cloud-save', { cookie: sessionCookie, headers: cloudContext });
  await assertStatus(cloudReadResponse, 200, 'uploaded clinic history can be read back from cloud storage');
  const cloudRead = await cloudReadResponse.json();
  const readPayload = cloudRead.save?.payload_json ?? cloudRead.save?.payloadJson;
  if (cloudRead.save?.revision !== 1 || readPayload?.schemaVersion !== 26 || readPayload?.clinicCaseRecords?.[0]?.id !== clinicRecord.id ||
      readPayload?.clinicCheckpoint?.schemaVersion !== 1 || readPayload?.clinicCheckpoint?.phase !== 'repair' || readPayload?.clinicCheckpoint?.gameCase?.id !== 'PC-014' ||
      readPayload?.worldMissionReplays?.cpu?.missionSnapshot?.name !== adventureReplay.missionSnapshot.name ||
      readPayload?.worldMissionReplays?.cpu?.contentVersion !== adventureReplay.contentVersion ||
      readPayload?.adventureCheckpoint?.missionSnapshot?.world !== 'cpu' || readPayload?.adventureCheckpoint?.contentVersion !== 'campaign-1.5.2' ||
      readPayload?.adventureCheckpoint?.computerFingerprint !== adventureCheckpoint.computerFingerprint ||
      readPayload?.builderResults?.['BUILD-CREATOR-002']?.challengeSnapshot?.scoreModelVersion !== 2 ||
      readPayload?.builderResults?.['BUILD-CREATOR-002']?.contentVersion !== 'campaign-1.4.0') {
    throw new Error('cloud read must preserve the v21 case report, adventure replay, V2 builder rules, and initial revision');
  }
  results.push({ step: 'cloud round-trip preserves active clinic and adventure checkpoints, clinic report, versioned adventure replay, and campaign-1.4.0 builder score rules', status: 'verified' });

  const staleCloudWrite = await request('/api/cloud-save', {
    method: 'PUT', cookie: sessionCookie,
    headers: cloudContext,
    body: { schemaVersion: 26, contentVersion: 'pc-world-content-v1', simulationVersion: 'pc-world-simulation-v2', revision: 0, payload: cloudProgress },
  });
  await assertStatus(staleCloudWrite, 409, 'stale cloud revision cannot overwrite a case report');
  const updatedClinicRecord = { ...clinicRecord, score: 96, wrongGuesses: 0 };
  const updatedCloudWrite = await request('/api/cloud-save', {
    method: 'PUT', cookie: sessionCookie,
    headers: cloudContext,
    body: { schemaVersion: 26, contentVersion: 'pc-world-content-v1', simulationVersion: 'pc-world-simulation-v2', revision: 1, payload: { ...cloudProgress, clinicCaseRecords: [updatedClinicRecord] } },
  });
  await assertStatus(updatedCloudWrite, 200, 'current cloud revision can update the clinic result');
  const wrongAccountContext = { 'x-pcw-account-context': randomUUID() };
  const crossAccountRead = await request('/api/cloud-save', { cookie: sessionCookie, headers: wrongAccountContext });
  await assertStatus(crossAccountRead, 409, 'cloud read rejects a stale browser account context');
  if ((await crossAccountRead.json()).error !== 'cloud_account_context_changed') throw new Error('stale cloud read returned an unexpected error');
  const crossAccountWrite = await request('/api/cloud-save', {
    method: 'PUT', cookie: sessionCookie, headers: wrongAccountContext,
    body: { schemaVersion: 26, contentVersion: 'pc-world-content-v1', simulationVersion: 'pc-world-simulation-v2', revision: 2, payload: cloudProgress },
  });
  await assertStatus(crossAccountWrite, 409, 'cloud write rejects a stale browser account context');
  if ((await crossAccountWrite.json()).error !== 'cloud_account_context_changed') throw new Error('stale cloud write returned an unexpected error');
  const finalCloudRead = await request('/api/cloud-save', { cookie: sessionCookie, headers: cloudContext });
  await assertStatus(finalCloudRead, 200, 'updated clinic report remains readable from cloud storage');
  const finalCloudSave = await finalCloudRead.json();
  const finalPayload = finalCloudSave.save?.payload_json ?? finalCloudSave.save?.payloadJson;
  if (finalCloudSave.save?.revision !== 2 || finalPayload?.clinicCaseRecords?.[0]?.score !== 96) {
    throw new Error('cloud CAS update must keep the latest clinic score and revision');
  }
  results.push({ step: 'cloud CAS update keeps the latest clinic report after stale-write rejection', status: 'verified' });

  const resetRequest = await request('/api/auth/password/reset/request', { method: 'POST', body: { email } });
  await assertStatus(resetRequest, 202, 'password reset request');
  const expiredResetToken = await waitForToken('password_reset');
  expireToken(expiredResetToken);
  const expiredReset = await request('/api/auth/password/reset/complete', { method: 'POST', body: { token: expiredResetToken, password: 'must-not-be-accepted-1' } });
  await assertStatus(expiredReset, 400, 'expired password reset token is rejected');
  const repeatedResetRequest = await request('/api/auth/password/reset/request', { method: 'POST', body: { email } });
  await assertStatus(repeatedResetRequest, 202, 'password reset link can be requested again after expiry');
  const resetToken = await waitForToken('password_reset');
  const oldCookie = sessionCookie;
  const nextPassword = 'new-test-password-2';
  const reset = await request('/api/auth/password/reset/complete', { method: 'POST', body: { token: resetToken, password: nextPassword } });
  await assertStatus(reset, 204, 'single-use password reset');
  password = nextPassword;

  const oldSession = await request('/api/me', { cookie: oldCookie });
  await assertStatus(oldSession, 401, 'password reset revokes existing sessions');
  const reusedReset = await request('/api/auth/password/reset/complete', { method: 'POST', body: { token: resetToken, password: 'another-test-password-3' } });
  await assertStatus(reusedReset, 400, 'password reset token cannot be reused');
  const oldPassword = await request('/api/auth/login', { method: 'POST', body: { email, password: 'initial-test-password-1' } });
  await assertStatus(oldPassword, 401, 'old password is rejected');

  const newLogin = await request('/api/auth/login', { method: 'POST', body: { email, password } });
  await assertStatus(newLogin, 200, 'new password signs in');
  sessionCookie = (newLogin.headers.get('set-cookie') ?? '').split(';')[0];
  const deleted = await request('/api/account', { method: 'DELETE', body: { password }, cookie: sessionCookie });
  await assertStatus(deleted, 204, 'temporary test account cleanup');
  userCreated = false;
} finally {
  if (vite) await vite.close();
  if (userCreated) {
    try {
      execFileSync('docker', ['compose', 'exec', '-T', 'db', 'psql', '-U', 'pcworld', '-d', 'pcworld', '-c', `DELETE FROM users WHERE email = '${email}'`], { stdio: 'ignore' });
    } catch { /* Keep the test failure visible; the isolated randomized account can be cleaned up manually. */ }
  }
  const restoredEnvironment = { ...process.env };
  if (originalEnvironment.requireVerifiedEmail === undefined) delete restoredEnvironment.REQUIRE_VERIFIED_EMAIL;
  else restoredEnvironment.REQUIRE_VERIFIED_EMAIL = originalEnvironment.requireVerifiedEmail;
  if (originalEnvironment.authEmailMode === undefined) delete restoredEnvironment.AUTH_EMAIL_MODE;
  else restoredEnvironment.AUTH_EMAIL_MODE = originalEnvironment.authEmailMode;
  compose(['up', '-d', '--force-recreate', 'api'], restoredEnvironment);
  if (mailpitStartedForTest) compose(['--profile', 'email-test', 'stop', 'mailpit'], restoredEnvironment);
}

console.log(JSON.stringify({ checks: results }, null, 2));
