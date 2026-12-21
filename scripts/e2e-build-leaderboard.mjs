import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import pg from 'pg';
import {
  buildChallenges,
  laptopFieldOpsChallenge,
  caseAirflowChallenge,
  graduationChallenge,
  powerCablingChallenge,
  sffBuildChallenge,
  ssdThermalChallenge,
  vrmSustainedChallenge,
  pcieExpansionChallenge,
  storageTopologyChallenge,
  networkUplinkChallenge,
  vramSurvivalChallenge,
  getDefaultBuildSelection,
  CURRENT_HARDWARE_CATALOG_VERSION,
  hardwareCategories,
  selectBuildParts,
} from '../src/content/hardware.ts';
import { evaluateBuild } from '../src/simulation/build-compatibility.ts';

const { Pool } = pg;
const baseUrl = process.env.PCW_E2E_BASE_URL ?? 'http://127.0.0.1:5174';
const origin = process.env.PCW_E2E_ORIGIN ?? 'http://localhost:5174';
const host = new URL(origin).host;
const suffix = randomUUID();
const email = 'pcworld-build-' + suffix + '@example.test';
const password = 'E2e!' + randomUUID() + 'Aa9';
const nickname = '装机验收';
const pool = new Pool({
  connectionString: process.env.DATABASE_URL ?? 'postgresql://pcworld:pcworld-dev-only@127.0.0.1:5432/pcworld',
});
const matchIds = [];
let userId = null;
let cookie = '';

async function request(path, init = {}) {
  let response;
  for (let retry = 0; ; retry += 1) {
    response = await fetch(baseUrl + path, {
      ...init,
      headers: {
        host,
        origin,
        ...(cookie ? { cookie } : {}),
        ...(init.body ? { 'content-type': 'application/json' } : {}),
        ...init.headers,
      },
    });
    // This suite intentionally submits many distinct builds. Honor the real
    // endpoint limit instead of treating an explicit rate-limit response as a
    // failed compatibility assertion. Fastify rejects these requests before
    // the submission handler runs, so retrying the same body after reset is safe.
    if (path === '/api/build-submissions' && response.status === 429 && retry < 3) {
      const retryAfter = Number(response.headers.get('retry-after'));
      const waitMs = Number.isFinite(retryAfter) && retryAfter > 0
        ? Math.ceil(retryAfter * 1000) + 250
        : 60_250;
      await new Promise((resolve) => setTimeout(resolve, waitMs));
      continue;
    }
    break;
  }
  const body = await response.json().catch(() => ({}));
  return { response, body };
}

async function cleanup() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    if (matchIds.length) await client.query('DELETE FROM matches WHERE id = ANY($1::uuid[])', [matchIds]);
    if (userId) await client.query('DELETE FROM users WHERE id = $1', [userId]);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

async function checkArchivedBuild({ releaseVersion, challengeId, catalogVersion, selection, metrics }, keepReadable = false) {
  const archive = new URL(`../content/${releaseVersion}/worlds/builder/${challengeId.toLowerCase()}.json`, import.meta.url);
  const { challenge } = JSON.parse(await readFile(archive, 'utf8'));
  assert.equal(challenge.id, challengeId);
  const archivedSelection = selectBuildParts(challenge, selection);
  const evaluation = evaluateBuild(archivedSelection, challenge, catalogVersion);
  assert.equal(evaluation.passed, true, `archived V${catalogVersion} selection must pass: ${JSON.stringify(evaluation.issues)}`);
  for (const [name, expected] of Object.entries(metrics)) {
    assert.equal(evaluation[name], expected, `archived V${catalogVersion} ${name}`);
  }
  assert.equal(evaluateBuild(archivedSelection, challenge, catalogVersion - 1).passed, false,
    `V${catalogVersion - 1} must reject parts introduced in V${catalogVersion}`);

  const contentVersion = `${releaseVersion}-hw${catalogVersion}`;
  const rulesVersion = `pcw-build-v${catalogVersion}`;
  const stored = { mode: 'build', verified: true, challengeId, contentVersion, hardwareCatalogVersion: catalogVersion, selection: archivedSelection, evaluation };
  const replayHash = createHash('sha256').update(JSON.stringify(stored)).digest('hex');
  const match = await pool.query(
    "INSERT INTO matches (mode, status, rules_version, content_version, seed, initial_state_json, result_json, winner_user_id, started_at, finished_at) " +
    "VALUES ('build', 'completed', $1, $2, 0, $3, $4, $5, now(), now()) RETURNING id",
    [rulesVersion, contentVersion, { challengeId, challenge }, { ...stored, replayHash }, userId],
  );
  const matchId = match.rows[0].id;
  matchIds.push(matchId);
  await pool.query("INSERT INTO match_players (match_id, user_id, side, score, outcome) VALUES ($1, $2, 1, $3, 'win')", [matchId, userId, evaluation.score]);
  await pool.query('INSERT INTO match_commands (match_id, sequence, user_id, tick, command_json, accepted) VALUES ($1, 0, $2, 0, $3, true)',
    [matchId, userId, { type: 'submit-build', ...stored, replayHash }]);
  const { response, body } = await request('/api/matches/' + matchId + '/replay');
  assert.equal(response.status, 200, `archived V${catalogVersion} replay rejected: ${JSON.stringify(body)}`);
  assert.deepEqual(body.replay.selection, archivedSelection);
  assert.deepEqual(body.replay.challenge, challenge);
  assert.deepEqual(body.replay.evaluation, evaluation);
  assert.deepEqual(body.verification, { valid: true, score: metrics.score, hardwareCatalogVersion: catalogVersion });
  assert.equal(body.replayEnvelope.rulesVersion, rulesVersion);
  assert.equal(body.replayEnvelope.contentVersion, contentVersion);
  assert.equal(body.replayEnvelope.score, metrics.score);
  assert.deepEqual(body.replayEnvelope.payload, body.replay);

  if (keepReadable) return { matchId, catalogVersion, contentVersion, title: challenge.title, ...metrics };
  const mismatchedRules = `pcw-build-v${catalogVersion - 1}`;
  await pool.query('UPDATE matches SET rules_version = $2 WHERE id = $1', [matchId, mismatchedRules]);
  const mismatch = await request('/api/matches/' + matchId + '/replay');
  assert.equal(mismatch.response.status, 409, 'the replay must reject a mismatch between stored rules and catalog');
  assert.equal(mismatch.body.error, 'replay_verification_failed');
  return { catalogVersion, challengeId, contentVersion, ...metrics };
}

function archivedBuildFixtures(laptopSelection, sffSelection) {
  return [
    { releaseVersion: 'campaign-1.5.50', challengeId: laptopFieldOpsChallenge.id, catalogVersion: 3,
      selection: laptopSelection, metrics: { score: 77, batteryRuntimeMinutes: 70, estimatedSystemPowerW: 160 } },
    { releaseVersion: 'campaign-1.5.61', challengeId: caseAirflowChallenge.id, catalogVersion: 4,
      selection: { ...getDefaultBuildSelection(caseAirflowChallenge.id), caseCooling: 'case-fans-120-3pack-pwm' },
      metrics: { score: 85, caseAirflowCfm: 132, estimatedSystemPowerW: 330 } },
    { releaseVersion: 'campaign-1.5.64', challengeId: sffBuildChallenge.id, catalogVersion: 6,
      selection: sffSelection, metrics: { score: 87, estimatedSystemPowerW: 280 } },
    { releaseVersion: 'campaign-1.5.92', challengeId: 'BUILD-DISPLAY-001', catalogVersion: 8,
      selection: { ...getDefaultBuildSelection('BUILD-DISPLAY-001'), monitor: 'monitor-arena-qhd-165', videoCable: 'video-cable-displayport-arena' },
      metrics: { score: 91, displayWidthPx: 2560, displayHeightPx: 1440, displayRefreshHz: 165 } },
    { releaseVersion: 'campaign-1.5.96', challengeId: networkUplinkChallenge.id, catalogVersion: 12,
      selection: { ...getDefaultBuildSelection(networkUplinkChallenge.id), networkAntenna: 'network-antenna-dual' },
      metrics: { score: 97, networkThroughputMbps: 1600, networkLatencyMs: 8, estimatedSystemPowerW: 330 } },
  ];
}

async function checkRemainingCurrentBuilds(release, contentVersion, { pcieOnly = false, networkOnly = false } = {}) {
  const reference = getDefaultBuildSelection(graduationChallenge.id);
  const creator = { ...reference, cpu: 'cpu-r5-7500f', motherboard: 'board-b650m-d5', memory: 'memory-ddr5-32',
    gpu: 'gpu-rtx-3050', storage: 'storage-nvme-2tb', cooler: 'cooler-stock', psu: 'psu-650', case: 'case-mid-tower' };
  const vram = { ...creator, storage: 'storage-nvme-1tb', gpu: 'gpu-virtual-12gb' };
  const airflow = getDefaultBuildSelection(caseAirflowChallenge.id);
  const results = [];
  const fixtures = [
    { challenge: vramSurvivalChallenge, belowTarget: { ...vram, gpu: 'gpu-rtx-4060' }, passing: [vram] },
    { challenge: graduationChallenge, belowTarget: { ...creator, storage: 'storage-nvme-1tb' }, passing: [creator] },
    { challenge: caseAirflowChallenge, belowTarget: airflow, passing: [
      { ...airflow, caseCooling: 'case-fans-120-3pack-pwm' },
      { ...airflow, caseCooling: 'case-fans-140-2pack-pwm' },
    ] },
    { challenge: vrmSustainedChallenge, belowTarget: getDefaultBuildSelection(vrmSustainedChallenge.id), passing: [
      { ...getDefaultBuildSelection(vrmSustainedChallenge.id), motherboard: 'board-training-b650m-vrm-heatsink' },
      { ...getDefaultBuildSelection(vrmSustainedChallenge.id), motherboard: 'board-training-x870-vrm-atx' },
    ] },
    { challenge: pcieExpansionChallenge, belowTarget: getDefaultBuildSelection(pcieExpansionChallenge.id), passing: [
      { ...getDefaultBuildSelection(pcieExpansionChallenge.id), motherboard: 'board-training-x870-pcie-independent' },
      { ...getDefaultBuildSelection(pcieExpansionChallenge.id), motherboard: 'board-training-x870-pcie-independent', captureCard: 'capture-card-x4-pro' },
    ] },
    { challenge: storageTopologyChallenge, belowTarget: getDefaultBuildSelection(storageTopologyChallenge.id), passing: [
      { ...getDefaultBuildSelection(storageTopologyChallenge.id), motherboard: 'board-training-b650m-storage-independent' },
      { ...getDefaultBuildSelection(storageTopologyChallenge.id), motherboard: 'board-training-x870-storage-independent' },
    ] },
    { challenge: networkUplinkChallenge, belowTarget: getDefaultBuildSelection(networkUplinkChallenge.id), passing: [
      { ...getDefaultBuildSelection(networkUplinkChallenge.id), networkAntenna: 'network-antenna-dual' },
      { ...getDefaultBuildSelection(networkUplinkChallenge.id), networkAdapter: 'network-adapter-25gbe', networkAntenna: 'network-antenna-none' },
    ] },
  ];
  const storageOnly = process.argv.includes('--storage-only');
  const selectedFixtures = pcieOnly
    ? fixtures.filter(({ challenge }) => challenge.id === pcieExpansionChallenge.id)
    : storageOnly ? fixtures.filter(({ challenge }) => challenge.id === storageTopologyChallenge.id)
      : networkOnly ? fixtures.filter(({ challenge }) => challenge.id === networkUplinkChallenge.id) : fixtures;
  for (const fixture of selectedFixtures) {
    const challengeId = fixture.challenge.id;
    let challenge = fixture.challenge;
    if (release) {
      const document = await request(`/api/content/${encodeURIComponent(release.content_version)}/worlds/${challengeId.toLowerCase()}`);
      assert.equal(document.response.status, 200, `published challenge ${challengeId}`);
      challenge = document.body.document.challenge;
    }
    const submit = (selection) => request('/api/build-submissions', {
      method: 'POST', body: JSON.stringify({ challengeId, contentVersion, selection }),
    });
    const rejected = await submit(fixture.belowTarget);
    assert.equal(rejected.response.status, 422, `${challengeId} must reject a build below requirements`);
    assert.equal(rejected.body.error, 'build_requirements_not_met');
    let best;
    const verifiedScores = [];
    for (const selection of fixture.passing) {
      const evaluation = evaluateBuild(selection, challenge, CURRENT_HARDWARE_CATALOG_VERSION);
      assert.equal(evaluation.passed, true, `${challengeId} reference build: ${JSON.stringify(evaluation.issues)}`);
      const { response, body } = await submit(selection);
      if (body.replayId) matchIds.push(body.replayId);
      assert.equal(response.status, 200, `${challengeId} ranked submission: ${JSON.stringify(body)}`);
      assert.equal(body.score, evaluation.score);
      const improved = !best || evaluation.score > best.score;
      assert.equal(body.personalBest, improved);
      if (improved) best = body;
      const replay = await request(`/api/matches/${body.replayId}/replay`);
      assert.equal(replay.response.status, 200, `${challengeId} replay: ${JSON.stringify(replay.body)}`);
      assert.deepEqual(replay.body.replay.selection, selectBuildParts(challenge, selection));
      assert.deepEqual(replay.body.replay.evaluation, evaluation);
      assert.equal(replay.body.replayEnvelope.contentVersion, contentVersion);
      verifiedScores.push({ score: evaluation.score, ...(evaluation.caseAirflowCfm === undefined ? {} : { caseAirflowCfm: evaluation.caseAirflowCfm }) });
    }
    const board = await request(`/api/leaderboards?mode=build&challengeId=${challengeId}&limit=20`);
    assert.equal(board.response.status, 200);
    assert.ok(board.body.entries.some((entry) => entry.nickname === nickname && entry.replay_id === best.replayId && Number(entry.best_score) === best.score),
      `${challengeId} personal best must point to the winning replay`);
    results.push({ challengeId, rejectedBelowTarget: true, verifiedScores });
  }
  return results;
}

async function run() {
  const registered = await request('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ email, password, nickname }),
  });
  assert.equal(registered.response.status, 201, 'temporary build account registration failed: ' + JSON.stringify(registered.body));
  userId = registered.body.user.id;
  cookie = (registered.response.headers.get('set-cookie') ?? '').split(';', 1)[0];
  assert.ok(cookie.startsWith('pcw_session='), 'registration did not issue a session cookie');

  const profile = await request('/api/profile', { method: 'PATCH', body: JSON.stringify({ leaderboardPublic: true }) });
  assert.equal(profile.response.ok, true, 'could not enable temporary test leaderboard visibility');

  const latest = await request('/api/content/latest');
  const release = latest.body.release ?? null;
  const contentVersion = release
    ? release.content_version + '-hw' + CURRENT_HARDWARE_CATALOG_VERSION
    : 'builtin-build-v' + CURRENT_HARDWARE_CATALOG_VERSION;
  if (process.argv.includes('--remaining-current') || process.argv.includes('--pcie-only') || process.argv.includes('--storage-only') || process.argv.includes('--network-only')) {
    const currentBuilds = await checkRemainingCurrentBuilds(release, contentVersion, { pcieOnly: process.argv.includes('--pcie-only'), networkOnly: process.argv.includes('--network-only') });
    console.log(JSON.stringify({ passed: true, contentVersion, currentBuilds }));
    return;
  }
  let challenge = buildChallenges[0];
  if (release) {
    const worldId = buildChallenges[0].id.toLowerCase();
    const document = await request('/api/content/' + encodeURIComponent(release.content_version) + '/worlds/' + worldId);
    assert.equal(document.response.ok, true, 'released build challenge could not be read');
    challenge = document.body.document.challenge;
  }

  const selection = {
    cpu: 'cpu-r5-7500f',
    motherboard: 'board-b650m-d5',
    memory: 'memory-ddr5-32',
    gpu: 'gpu-rtx-4060',
    storage: 'storage-nvme-2tb',
    cooler: 'cooler-tower',
    psu: 'psu-650',
    case: 'case-mid-tower',
    operatingSystem: 'os-training-64',
  };
  const laptopSelection = {
    ...selection,
    laptopPlatform: 'laptop-gaming-16',
    laptopMemory: 'laptop-memory-ddr5-16',
    storage: 'storage-nvme-1tb',
    battery: 'battery-gaming-80-new',
    adapter: 'adapter-gaming-180',
  };
  const sffSelection = getDefaultBuildSelection(sffBuildChallenge.id);
  if (process.argv.includes('--browser-archive')) {
    const archived = [];
    for (const fixture of archivedBuildFixtures(laptopSelection, sffSelection)) archived.push(await checkArchivedBuild(fixture, true));
    await new Promise((resolve, reject) => {
      const child = spawn(process.execPath, ['scripts/e2e-builder-viewport-browser.mjs'], {
        env: { ...process.env, PCWORLD_BUILD_ARCHIVE_MATCHES: JSON.stringify(archived) }, stdio: 'inherit', windowsHide: true,
      });
      child.once('error', reject);
      child.once('exit', (code) => code === 0 ? resolve() : reject(new Error(`Archived build browser checks exited with ${code}`)));
    });
    return;
  }
  const localEvaluation = evaluateBuild(selection, challenge, CURRENT_HARDWARE_CATALOG_VERSION);
  assert.equal(localEvaluation.passed, true, 'E2E reference build does not meet the current challenge');
  const submitStarter = () => request('/api/build-submissions', {
    method: 'POST',
    body: JSON.stringify({ challengeId: challenge.id, contentVersion, selection }),
  });
  const concurrentSubmissions = await Promise.all([submitStarter(), submitStarter()]);
  for (const { response, body } of concurrentSubmissions) {
    if (body.replayId) matchIds.push(body.replayId);
    assert.equal(response.status, 200, 'server build verification failed: ' + JSON.stringify(body));
    assert.equal(body.verified, true, 'server did not verify build submission');
    assert.equal(body.score, localEvaluation.score, 'client and server build scores differ');
  }
  assert.equal(new Set(concurrentSubmissions.map(({ body }) => body.replayId)).size, 2, 'each verified submission must retain its own replay');
  assert.deepEqual(concurrentSubmissions.map(({ body }) => body.personalBest).sort(), [false, true],
    'only one equal-scoring first submission can claim the personal best');
  const submitted = concurrentSubmissions.find(({ body }) => body.personalBest);

  const board = await request('/api/leaderboards?mode=build&challengeId=' + encodeURIComponent(challenge.id) + '&limit=20');
  assert.equal(board.response.ok, true, 'build leaderboard could not be read');
  const boardEntry = board.body.entries.find((entry) => entry.nickname === nickname && Number(entry.best_score) === localEvaluation.score);
  assert.ok(boardEntry, 'verified score is missing from the versioned build leaderboard');
  assert.equal(boardEntry.replay_id, submitted.body.replayId, 'build leaderboard must link the score to its verified replay');

  const currentReplay = await request('/api/matches/' + submitted.body.replayId + '/replay');
  assert.equal(currentReplay.response.ok, true, 'new V10 catalog build replay could not be verified: ' + JSON.stringify(currentReplay.body));
  assert.equal(currentReplay.body.replayEnvelope?.mode, 'build', 'build replay response is missing its common envelope');
  assert.equal(currentReplay.body.replayEnvelope?.payload?.challengeId, currentReplay.body.replay.challengeId, 'build replay envelope payload mismatch');
  assert.match(currentReplay.body.replayEnvelope?.initialFingerprint ?? '', /^[a-f0-9]{64}$/, 'build replay envelope is missing its initial snapshot fingerprint');
  assert.match(currentReplay.body.replayEnvelope?.finalFingerprint ?? '', /^[a-f0-9]{64}$/, 'build replay envelope is missing its final snapshot fingerprint');
  assert.equal(currentReplay.body.verification.hardwareCatalogVersion, CURRENT_HARDWARE_CATALOG_VERSION);
  assert.equal(currentReplay.body.replay.score, localEvaluation.score);
  assert.equal(currentReplay.body.replay.contentVersion, contentVersion);

  let laptopChallenge = laptopFieldOpsChallenge;
  if (release) {
    const laptopDocument = await request('/api/content/' + encodeURIComponent(release.content_version) + '/worlds/' + encodeURIComponent(laptopFieldOpsChallenge.id.toLowerCase()));
    assert.equal(laptopDocument.response.ok, true, 'released laptop build challenge could not be read');
    laptopChallenge = laptopDocument.body.document.challenge;
  }
  assert.equal(laptopChallenge.deviceFormFactor, 'laptop', 'published field-operation challenge must retain its laptop form factor');
  const localLaptopEvaluation = evaluateBuild(laptopSelection, laptopChallenge, CURRENT_HARDWARE_CATALOG_VERSION);
  assert.equal(localLaptopEvaluation.passed, true, 'reference laptop assembly should meet the published mission: ' + JSON.stringify(localLaptopEvaluation.issues));
  const laptopSubmission = await request('/api/build-submissions', {
    method: 'POST',
    body: JSON.stringify({ challengeId: laptopChallenge.id, contentVersion, selection: laptopSelection }),
  });
  assert.equal(laptopSubmission.response.status, 200, 'server laptop compatibility verification failed: ' + JSON.stringify(laptopSubmission.body));
  assert.equal(laptopSubmission.body.score, localLaptopEvaluation.score, 'server and local laptop scores must match');
  matchIds.push(laptopSubmission.body.replayId);
  const laptopReplay = await request('/api/matches/' + laptopSubmission.body.replayId + '/replay');
  assert.equal(laptopReplay.response.ok, true, 'versioned laptop replay must be independently verified: ' + JSON.stringify(laptopReplay.body));
  assert.equal(laptopReplay.body.replay.evaluation.batteryRuntimeMinutes, 70, 'server replay must retain the battery runtime calculation');
  assert.deepEqual(Object.keys(laptopReplay.body.replay.selection), ['laptopPlatform', 'laptopMemory', 'storage', 'battery', 'adapter', 'operatingSystem'], 'laptop replay must store its challenge-specific component selection');
  const wrongLaptopPower = await request('/api/build-submissions', {
    method: 'POST',
    body: JSON.stringify({ challengeId: laptopChallenge.id, contentVersion, selection: { ...laptopSelection, battery: 'battery-gaming-80-worn', adapter: 'adapter-usbc-100' } }),
  });
  assert.equal(wrongLaptopPower.response.status, 422, 'server must reject incompatible or underpowered laptop service parts');

  let publishedPowerChallenge = powerCablingChallenge;
  if (release) {
    const powerDocument = await request('/api/content/' + encodeURIComponent(release.content_version) + '/worlds/' + encodeURIComponent(powerCablingChallenge.id.toLowerCase()));
    assert.equal(powerDocument.response.ok, true, 'released power-cabling challenge could not be read');
    publishedPowerChallenge = powerDocument.body.document.challenge;
  }
  const powerCablingSelection = {
    ...selection,
    gpu: 'gpu-rtx-4060',
    psu: 'psu-650',
    powerCabling: 'power-cables-650-complete',
  };
  const localPowerEvaluation = evaluateBuild(powerCablingSelection, publishedPowerChallenge, CURRENT_HARDWARE_CATALOG_VERSION);
  assert.equal(localPowerEvaluation.passed, true, 'reference cable harness must pass the published mission: ' + JSON.stringify(localPowerEvaluation.issues));
  const powerSubmission = await request('/api/build-submissions', {
    method: 'POST',
    body: JSON.stringify({ challengeId: publishedPowerChallenge.id, contentVersion, selection: powerCablingSelection }),
  });
  assert.equal(powerSubmission.response.status, 200, 'server rejected a valid current-catalog power-cabling build: ' + JSON.stringify(powerSubmission.body));
  assert.equal(powerSubmission.body.score, localPowerEvaluation.score, 'server and local current-catalog cable scores must match');
  matchIds.push(powerSubmission.body.replayId);
  const powerReplay = await request('/api/matches/' + powerSubmission.body.replayId + '/replay');
  assert.equal(powerReplay.response.ok, true, 'current-catalog cable replay must independently verify: ' + JSON.stringify(powerReplay.body));
  assert.equal(powerReplay.body.verification.hardwareCatalogVersion, CURRENT_HARDWARE_CATALOG_VERSION, 'power challenge replay must pin the current hardware catalog');
  assert.equal(powerReplay.body.replay.evaluation.powerCableIntegrityPercent, 100, 'server replay must persist the cable contact metric');
  assert.ok(powerReplay.body.replay.evaluation.insights.some(({ id }) => id === 'power-cabling-roles-verified'), 'ranked replay must retain the contextual power-lead learning feedback');
  assert.equal(powerReplay.body.replay.selection.powerCabling, 'power-cables-650-complete', 'server replay must retain the selected harness');
  const mixedCableSubmission = await request('/api/build-submissions', {
    method: 'POST',
    body: JSON.stringify({ challengeId: publishedPowerChallenge.id, contentVersion, selection: { ...powerCablingSelection, powerCabling: 'power-cables-cross-family' } }),
  });
  assert.equal(mixedCableSubmission.response.status, 422, 'server must reject a modular cable from another PSU family');
  const powerBoard = await request('/api/leaderboards?mode=build&challengeId=' + encodeURIComponent(publishedPowerChallenge.id) + '&limit=20');
  assert.ok(powerBoard.body.entries.some((entry) => entry.nickname === nickname && Number(entry.best_score) === localPowerEvaluation.score),
    'verified power-cabling score must appear on the challenge-specific leaderboard');

  let publishedSffChallenge = sffBuildChallenge;
  if (release) {
    const sffDocument = await request('/api/content/' + encodeURIComponent(release.content_version) + '/worlds/' + encodeURIComponent(sffBuildChallenge.id.toLowerCase()));
    assert.equal(sffDocument.response.ok, true, 'released SFF build challenge could not be read');
    publishedSffChallenge = sffDocument.body.document.challenge;
  }
  const localSffEvaluation = evaluateBuild(sffSelection, publishedSffChallenge, CURRENT_HARDWARE_CATALOG_VERSION);
  assert.equal(localSffEvaluation.passed, true, 'reference Mini-ITX / SFX build must pass the released compact-build mission: ' + JSON.stringify(localSffEvaluation.issues));
  const sffSubmission = await request('/api/build-submissions', {
    method: 'POST',
    body: JSON.stringify({ challengeId: publishedSffChallenge.id, contentVersion, selection: sffSelection }),
  });
  assert.equal(sffSubmission.response.status, 200, 'server rejected the valid Mini-ITX / SFX build: ' + JSON.stringify(sffSubmission.body));
  assert.equal(sffSubmission.body.score, localSffEvaluation.score, 'server and local SFF challenge scores must match');
  matchIds.push(sffSubmission.body.replayId);
  const sffReplay = await request('/api/matches/' + sffSubmission.body.replayId + '/replay');
  assert.equal(sffReplay.response.ok, true, 'current-catalog SFF replay must independently verify: ' + JSON.stringify(sffReplay.body));
  assert.equal(sffReplay.body.verification.hardwareCatalogVersion, CURRENT_HARDWARE_CATALOG_VERSION, 'SFF replay must pin the current hardware rules');
  assert.equal(sffReplay.body.replay.selection.motherboard, 'board-b650i-d5');
  assert.equal(sffReplay.body.replay.selection.psu, 'psu-sfx-650');
  const sffBoard = await request('/api/leaderboards?mode=build&challengeId=' + encodeURIComponent(publishedSffChallenge.id) + '&limit=20');
  assert.equal(sffBoard.response.ok, true, 'SFF leaderboard could not be read');
  assert.ok(sffBoard.body.entries.some((entry) => entry.nickname === nickname && Number(entry.best_score) === localSffEvaluation.score),
    'verified SFF score must appear in the challenge-specific leaderboard');
  const wrongSffParts = await request('/api/build-submissions', {
    method: 'POST',
    body: JSON.stringify({ challengeId: publishedSffChallenge.id, contentVersion, selection: { ...sffSelection, psu: 'psu-650', cooler: 'cooler-tower' } }),
  });
  assert.equal(wrongSffParts.response.status, 422, 'server must reject full-size PSU and cooler parts that cannot fit in the SFF case');

  let publishedSsdChallenge = ssdThermalChallenge;
  if (release) {
    const ssdDocument = await request('/api/content/' + encodeURIComponent(release.content_version) + '/worlds/' + encodeURIComponent(ssdThermalChallenge.id.toLowerCase()));
    assert.equal(ssdDocument.response.ok, true, 'released SSD thermal challenge could not be read');
    publishedSsdChallenge = ssdDocument.body.document.challenge;
  }
  const ssdSelection = getDefaultBuildSelection(ssdThermalChallenge.id);
  const localSsdEvaluation = evaluateBuild(ssdSelection, publishedSsdChallenge, CURRENT_HARDWARE_CATALOG_VERSION);
  assert.equal(localSsdEvaluation.passed, true, 'reference NVMe cooling build must pass the SSD thermal challenge: ' + JSON.stringify(localSsdEvaluation.issues));
  const ssdSubmission = await request('/api/build-submissions', {
    method: 'POST',
    body: JSON.stringify({ challengeId: publishedSsdChallenge.id, contentVersion, selection: ssdSelection }),
  });
  assert.equal(ssdSubmission.response.status, 200, 'server rejected the correctly cooled NVMe build: ' + JSON.stringify(ssdSubmission.body));
  assert.equal(ssdSubmission.body.score, localSsdEvaluation.score, 'server and local SSD thermal scores must match');
  matchIds.push(ssdSubmission.body.replayId);
  const ssdReplay = await request('/api/matches/' + ssdSubmission.body.replayId + '/replay');
  assert.equal(ssdReplay.response.ok, true, 'current-catalog SSD thermal replay must independently verify: ' + JSON.stringify(ssdReplay.body));
  assert.equal(ssdReplay.body.verification.hardwareCatalogVersion, CURRENT_HARDWARE_CATALOG_VERSION, 'SSD thermal replay must pin the current hardware catalog');
  assert.equal(ssdReplay.body.replay.selection.ssdCooling, 'ssd-cooling-board-heatsink', 'server replay must preserve the selected M.2 cooler');
  assert.equal(ssdReplay.body.replay.evaluation.storageHeatsinkEfficiencyPercent, 90, 'server replay must retain the heatsink teaching parameter');
  assert.equal(ssdReplay.body.replay.evaluation.storageThermallyLimitedReadMbps, localSsdEvaluation.storageThermallyLimitedReadMbps, 'server replay must retain thermally limited throughput');
  const wrongSsdCooling = await request('/api/build-submissions', {
    method: 'POST',
    body: JSON.stringify({ challengeId: publishedSsdChallenge.id, contentVersion, selection: { ...ssdSelection, ssdCooling: 'ssd-cooling-misaligned-pad' } }),
  });
  assert.equal(wrongSsdCooling.response.status, 422, 'server must reject a heatsink with inadequate controller contact and sustained throughput');
  const ssdBoard = await request('/api/leaderboards?mode=build&challengeId=' + encodeURIComponent(publishedSsdChallenge.id) + '&limit=20');
  assert.equal(ssdBoard.response.ok, true, 'SSD thermal leaderboard could not be read');
  assert.ok(ssdBoard.body.entries.some((entry) => entry.nickname === nickname && Number(entry.best_score) === localSsdEvaluation.score),
    'verified SSD thermal score must appear on the challenge-specific leaderboard');
  await new Promise((resolve) => setTimeout(resolve, 61_000));

  let publishedDisplayChallenge = buildChallenges.find(({ id }) => id === 'BUILD-DISPLAY-001');
  if (release) {
    const displayDocument = await request('/api/content/' + encodeURIComponent(release.content_version) + '/worlds/' + encodeURIComponent('build-display-001'));
    assert.equal(displayDocument.response.ok, true, 'released display signal challenge could not be read');
    publishedDisplayChallenge = displayDocument.body.document.challenge;
  }
  assert.ok(publishedDisplayChallenge, 'display signal challenge is present in the ranked content');
  const displaySelection = { ...getDefaultBuildSelection('BUILD-DISPLAY-001'), monitor: 'monitor-arena-qhd-165', videoCable: 'video-cable-displayport-arena' };
  const localDisplayEvaluation = evaluateBuild(displaySelection, publishedDisplayChallenge, CURRENT_HARDWARE_CATALOG_VERSION);
  assert.equal(localDisplayEvaluation.passed, true, 'reference QHD high-refresh signal chain must pass: ' + JSON.stringify(localDisplayEvaluation.issues));
  const displaySubmission = await request('/api/build-submissions', {
    method: 'POST',
    body: JSON.stringify({ challengeId: publishedDisplayChallenge.id, contentVersion, selection: displaySelection }),
  });
  assert.equal(displaySubmission.response.status, 200, 'server rejected the correct QHD / DisplayPort build: ' + JSON.stringify(displaySubmission.body));
  assert.equal(displaySubmission.body.score, localDisplayEvaluation.score, 'server and local display challenge scores must match');
  matchIds.push(displaySubmission.body.replayId);
  const displayReplay = await request('/api/matches/' + displaySubmission.body.replayId + '/replay');
  assert.equal(displayReplay.response.ok, true, 'current-catalog display signal replay must independently verify: ' + JSON.stringify(displayReplay.body));
  assert.equal(displayReplay.body.verification.hardwareCatalogVersion, CURRENT_HARDWARE_CATALOG_VERSION, 'current display replay must pin the current catalog');
  assert.deepEqual([displayReplay.body.replay.selection.monitor, displayReplay.body.replay.selection.videoCable], ['monitor-arena-qhd-165', 'video-cable-displayport-arena']);
  assert.deepEqual([displayReplay.body.replay.evaluation.displayWidthPx, displayReplay.body.replay.evaluation.displayHeightPx, displayReplay.body.replay.evaluation.displayRefreshHz], [2560, 1440, 165]);
  const wrongDisplayCable = await request('/api/build-submissions', {
    method: 'POST',
    body: JSON.stringify({ challengeId: publishedDisplayChallenge.id, contentVersion, selection: { ...displaySelection, videoCable: 'video-cable-hdmi-basic' } }),
  });
  assert.equal(wrongDisplayCable.response.status, 422, 'server must reject a cable unable to carry the selected QHD mode');
  const displayBoard = await request('/api/leaderboards?mode=build&challengeId=' + encodeURIComponent(publishedDisplayChallenge.id) + '&limit=20');
  assert.equal(displayBoard.response.ok, true, 'display signal leaderboard could not be read');
  assert.ok(displayBoard.body.entries.some((entry) => entry.nickname === nickname && Number(entry.best_score) === localDisplayEvaluation.score),
    'server verified display score must appear on its challenge-specific leaderboard');

  const legacySelection = {
    cpu: 'cpu-r5-7500f',
    motherboard: 'board-b650m-d5',
    memory: 'memory-ddr5-32',
    gpu: 'gpu-rtx-3050',
    storage: 'storage-nvme-2tb',
    cooler: 'cooler-stock',
    psu: 'psu-450',
    case: 'case-mid-tower',
    operatingSystem: 'os-training-64',
  };
  const legacyEvaluation = evaluateBuild(legacySelection, graduationChallenge, 1);
  assert.equal(legacyEvaluation.passed, true, 'legacy reference build should pass its V1 rules');
  const legacyReplay = {
    mode: 'build',
    verified: true,
    challengeId: graduationChallenge.id,
    contentVersion: 'campaign-1.5.1',
    selection: Object.fromEntries(hardwareCategories.map(({ id }) => [id, legacySelection[id]])),
    evaluation: legacyEvaluation,
  };
  const replayHash = createHash('sha256').update(JSON.stringify(legacyReplay)).digest('hex');
  const legacyMatch = await pool.query(
    "INSERT INTO matches (mode, status, rules_version, content_version, seed, initial_state_json, result_json, winner_user_id, started_at, finished_at) " +
    "VALUES ('build', 'completed', 'pcw-build-v1', $1, 0, $2, $3, $4, now(), now()) RETURNING id",
    [legacyReplay.contentVersion, { challengeId: graduationChallenge.id, challenge: graduationChallenge },
      { ...legacyReplay, replayHash }, userId],
  );
  const legacyMatchId = legacyMatch.rows[0].id;
  matchIds.push(legacyMatchId);
  await pool.query(
    "INSERT INTO match_players (match_id, user_id, side, score, outcome) VALUES ($1, $2, 1, $3, 'win')",
    [legacyMatchId, userId, legacyEvaluation.score],
  );
  await pool.query(
    'INSERT INTO match_commands (match_id, sequence, user_id, tick, command_json, accepted) VALUES ($1, 0, $2, 0, $3, true)',
    [legacyMatchId, userId, { type: 'submit-build', ...legacyReplay, replayHash }],
  );
  const verifiedLegacyReplay = await request('/api/matches/' + legacyMatchId + '/replay');
  assert.equal(verifiedLegacyReplay.response.ok, true, 'historical V1 build replay could not be verified: ' + JSON.stringify(verifiedLegacyReplay.body));
  assert.equal(verifiedLegacyReplay.body.verification.hardwareCatalogVersion, 1);
  assert.equal(verifiedLegacyReplay.body.replay.score, legacyEvaluation.score);

  const v2Selection = { ...legacySelection, psu: 'psu-650' };
  const v2Evaluation = evaluateBuild(v2Selection, graduationChallenge, 2);
  assert.equal(v2Evaluation.passed, true, 'V2 reference build must pass its historical vendor power requirement');
  const v2Replay = {
    mode: 'build', verified: true, challengeId: graduationChallenge.id,
    contentVersion: 'campaign-1.5.1-hw2', hardwareCatalogVersion: 2,
    selection: Object.fromEntries(hardwareCategories.map(({ id }) => [id, v2Selection[id]])),
    evaluation: v2Evaluation,
  };
  const v2ReplayHash = createHash('sha256').update(JSON.stringify(v2Replay)).digest('hex');
  const v2Match = await pool.query(
    "INSERT INTO matches (mode, status, rules_version, content_version, seed, initial_state_json, result_json, winner_user_id, started_at, finished_at) " +
    "VALUES ('build', 'completed', 'pcw-build-v2', $1, 0, $2, $3, $4, now(), now()) RETURNING id",
    [v2Replay.contentVersion, { challengeId: graduationChallenge.id, challenge: graduationChallenge }, { ...v2Replay, replayHash: v2ReplayHash }, userId],
  );
  const v2MatchId = v2Match.rows[0].id;
  matchIds.push(v2MatchId);
  await pool.query(
    "INSERT INTO match_players (match_id, user_id, side, score, outcome) VALUES ($1, $2, 1, $3, 'win')",
    [v2MatchId, userId, v2Evaluation.score],
  );
  await pool.query(
    'INSERT INTO match_commands (match_id, sequence, user_id, tick, command_json, accepted) VALUES ($1, 0, $2, 0, $3, true)',
    [v2MatchId, userId, { type: 'submit-build', ...v2Replay, replayHash: v2ReplayHash }],
  );
  const verifiedV2Replay = await request('/api/matches/' + v2MatchId + '/replay');
  assert.equal(verifiedV2Replay.response.ok, true, 'historical V2 build replay could not be verified: ' + JSON.stringify(verifiedV2Replay.body));
  assert.equal(verifiedV2Replay.body.verification.hardwareCatalogVersion, 2);
  assert.equal(verifiedV2Replay.body.replay.score, v2Evaluation.score);

  const v5Evaluation = evaluateBuild(powerCablingSelection, powerCablingChallenge, 5);
  assert.equal(v5Evaluation.passed, true, 'V5 cable rules must still accept their historical reference build');
  const v5Replay = {
    mode: 'build', verified: true, challengeId: powerCablingChallenge.id,
    contentVersion: 'campaign-1.5.63-hw5', hardwareCatalogVersion: 5,
    selection: Object.fromEntries([...hardwareCategories, { id: 'powerCabling' }].map(({ id }) => [id, powerCablingSelection[id]])),
    evaluation: v5Evaluation,
  };
  const v5ReplayHash = createHash('sha256').update(JSON.stringify(v5Replay)).digest('hex');
  const v5Match = await pool.query(
    "INSERT INTO matches (mode, status, rules_version, content_version, seed, initial_state_json, result_json, winner_user_id, started_at, finished_at) " +
    "VALUES ('build', 'completed', 'pcw-build-v5', $1, 0, $2, $3, $4, now(), now()) RETURNING id",
    [v5Replay.contentVersion, { challengeId: powerCablingChallenge.id, challenge: powerCablingChallenge }, { ...v5Replay, replayHash: v5ReplayHash }, userId],
  );
  const v5MatchId = v5Match.rows[0].id;
  matchIds.push(v5MatchId);
  await pool.query("INSERT INTO match_players (match_id, user_id, side, score, outcome) VALUES ($1, $2, 1, $3, 'win')", [v5MatchId, userId, v5Evaluation.score]);
  await pool.query('INSERT INTO match_commands (match_id, sequence, user_id, tick, command_json, accepted) VALUES ($1, 0, $2, 0, $3, true)', [v5MatchId, userId, { type: 'submit-build', ...v5Replay, replayHash: v5ReplayHash }]);
  const verifiedV5Replay = await request('/api/matches/' + v5MatchId + '/replay');
  assert.equal(verifiedV5Replay.response.ok, true, 'historical V5 cable replay could not be verified after V9: ' + JSON.stringify(verifiedV5Replay.body));
  assert.equal(verifiedV5Replay.body.verification.hardwareCatalogVersion, 5);
  assert.equal(verifiedV5Replay.body.replay.evaluation.powerCableIntegrityPercent, 100);

  const archivedBuilds = [];
  for (const fixture of archivedBuildFixtures(laptopSelection, sffSelection)) {
    archivedBuilds.push(await checkArchivedBuild(fixture));
  }

  await pool.query("UPDATE match_commands SET accepted = false WHERE match_id = $1", [submitted.body.replayId]);
  const tampered = await request('/api/matches/' + submitted.body.replayId + '/replay');
  assert.equal(tampered.response.status, 409, 'tampered build replay was not rejected');
  assert.equal(tampered.body.error, 'replay_verification_failed');

  console.log(JSON.stringify({
    passed: true,
    contentVersion,
    newRules: 'V10 catalog server verification, PCIe/VRM/display leaderboards, and current desktop/laptop/SFF/thermal challenges verified',
    legacyRules: 'V1–V8 replay compatibility verified',
    archivedBuilds,
    concurrentPersonalBestVerified: true,
    tamperedReplayRejected: true,
  }));
}

try {
  await run();
} finally {
  await cleanup();
}
