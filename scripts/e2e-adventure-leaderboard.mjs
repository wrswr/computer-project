import { createHash, randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import pg from 'pg';
import { createAdventureChallenge, verifyAdventureActionLog } from '../apps/api/adventure-run-verifier.mjs';
import { adventureMissions } from '../src/game/adventure-mission.ts';
import { advanceSimulation, applySimulationCommand, simulationFingerprint } from '../src/simulation/engine.ts';
import * as engineV1 from '../src/simulation/engine-v1.ts';
import {
  evaluateMissionContract,
  fullRepairTicks,
  identifyMissionCause,
  missionApproachCommands,
  missionSignalsCleared,
  readMissionScan,
  scanBeaconPosition,
  scanInteractionRadius,
  startAdventureMission,
} from '../src/game/adventure-rules.ts';

const { Pool } = pg;
const baseUrl = process.env.PCW_E2E_BASE_URL ?? 'http://127.0.0.1:5174';
const origin = process.env.PCW_E2E_ORIGIN ?? 'http://localhost:5174';
const host = new URL(origin).host;
const suffix = randomUUID();
const email = 'pcworld-adventure-' + suffix + '@example.test';
const password = 'E2e!' + randomUUID() + 'Aa9';
const nickname = '排位验收';
const pool = new Pool({ connectionString: process.env.DATABASE_URL ?? 'postgresql://pcworld:pcworld-dev-only@127.0.0.1:5432/pcworld' });
let userId = null;
let runId = null;
const runIds = [];
let cookie = '';

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
async function request(path, init = {}) {
  const response = await fetch(baseUrl + path, {
    ...init,
    headers: {
      host,
      origin,
      ...(cookie ? { cookie } : {}),
      ...(init.body ? { 'content-type': 'application/json' } : {}),
      ...init.headers,
    },
  });
  const body = await response.json().catch(() => ({}));
  return { response, body };
}
function nextPosition(position, dx, dz) {
  const x = position[0] + dx * 0.13;
  const z = position[1] + dz * 0.13;
  const radius = Math.hypot(x, z);
  const scale = radius > 0.63 ? 0.63 / radius : 1;
  return [x * scale, z * scale];
}
function makeActions(challenge) {
  const { mission, baseState } = challenge;
  let state = startAdventureMission(baseState, mission);
  let position = [0, 0];
  const actions = [];
  for (const component of mission.scanRoute ?? [mission.component]) {
    const beacon = scanBeaconPosition(component);
    while (Math.hypot(position[0] - beacon[0], position[1] - beacon[1]) > scanInteractionRadius) {
      let next = null;
      let closest = Infinity;
      for (const [dx, dz] of [[0, -1], [-1, 0], [0, 1], [1, 0]]) {
        const candidate = nextPosition(position, dx, dz);
        const remaining = Math.hypot(candidate[0] - beacon[0], candidate[1] - beacon[1]);
        if (remaining < closest) { next = candidate; closest = remaining; }
      }
      if (!next) throw new Error('cannot reach signal beacon');
      state = advanceSimulation(state, 2);
      position = next;
      actions.push({ kind: 'move', atTick: state.tick, x: position[0], z: position[1] });
    }
    state = advanceSimulation(state, 10);
    const inspected = applySimulationCommand(state, { type: 'inspect', component });
    assert(inspected.accepted, 'server scenario rejected signal scan');
    state = inspected.state;
    actions.push({ kind: 'scan', atTick: state.tick, component, reading: readMissionScan(component, state) });
  }
  actions.push({ kind: 'lock', atTick: state.tick, target: mission.expected });
  state = advanceSimulation(state, 10);
  const cause = identifyMissionCause(state);
  actions.push({ kind: 'observation', atTick: state.tick, cause, correct: cause === mission.expected });
  assert(cause === mission.expected, 'server challenge did not expose its configured cause');
  actions.push({ kind: 'repair', atTick: state.tick, approach: 'full' });
  let repaired = state;
  for (const command of missionApproachCommands(mission, 'full')) repaired = applySimulationCommand(repaired, command).state;
  state = advanceSimulation(repaired, fullRepairTicks);
  assert(missionSignalsCleared(state) && evaluateMissionContract(mission, state).passed, 'generated strategy did not clear the mission');
  return { actions, finalState: state };
}

async function cleanup() {
  if (userId) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      if (runIds.length) await client.query('DELETE FROM matches WHERE id = ANY($1::uuid[])', [runIds]);
      await client.query('DELETE FROM users WHERE id = $1', [userId]);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }
  await pool.end();
}

try {
  const anonymous = await request('/api/adventure-runs', {
    method: 'POST',
    body: JSON.stringify({ worldId: 'cpu' }),
  });
  assert(anonymous.response.status === 401, 'anonymous run creation should be rejected');

  const registered = await request('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ email, password, nickname }),
  });
  assert(registered.response.status === 201, 'temporary account registration failed: ' + JSON.stringify(registered.body));
  userId = registered.body.user.id;
  cookie = (registered.response.headers.get('set-cookie') ?? '').split(';', 1)[0];
  assert(cookie.startsWith('pcw_session='), 'registration did not issue an authenticated session');

  const profile = await request('/api/profile', {
    method: 'PATCH',
    body: JSON.stringify({ leaderboardPublic: true }),
  });
  assert(profile.response.ok, 'could not enable temporary test leaderboard visibility');

  const created = await request('/api/adventure-runs', {
    method: 'POST',
    body: JSON.stringify({ worldId: 'cpu' }),
  });
  assert(created.response.status === 200 && created.body.run?.id, 'server challenge creation failed: ' + JSON.stringify(created.body));
  assert(typeof created.body.run.contentVersion === 'string' && created.body.run.contentVersion.length > 2, 'run must identify the frozen content version');
  assert(created.body.run.mission?.world === 'cpu' && created.body.run.mission?.name, 'run must return its complete frozen mission snapshot');
  runId = created.body.run.id;
  runIds.push(runId);
  const canonical = createAdventureChallenge('cpu', created.body.run.seed);
  assert(canonical.mission.world === created.body.run.mission.world, 'challenge mission mismatch');
  assert(created.body.run.rulesVersion === canonical.rulesVersion, 'rules version mismatch');

  const { actions, finalState } = makeActions({ ...canonical, mission: created.body.run.mission });
  const tamperedActions = structuredClone(actions);
  tamperedActions.find((action) => action.kind === 'scan').reading += '伪造';
  const rejected = await request('/api/adventure-runs/' + runId + '/complete', {
    method: 'POST',
    body: JSON.stringify({ actions: tamperedActions }),
  });
  assert(rejected.response.status === 422 && rejected.body.reason === 'scan_evidence_mismatch', 'tampered replay was not rejected');

  const completed = await request('/api/adventure-runs/' + runId + '/complete', {
    method: 'POST',
    body: JSON.stringify({ actions }),
  });
  assert(completed.response.ok && completed.body.verified === true && completed.body.score === 100, 'verified run settlement failed: ' + JSON.stringify(completed.body));
  assert(completed.body.finalTick === finalState.tick, 'server final tick mismatch');
  assert(isDeepStrictEqual(JSON.parse(completed.body.finalFingerprint), JSON.parse(simulationFingerprint(finalState))), 'server final state mismatch');

  const duplicate = await request('/api/adventure-runs/' + runId + '/complete', {
    method: 'POST',
    body: JSON.stringify({ actions }),
  });
  assert(duplicate.response.ok && duplicate.body.replayed === true, 'same submission was not idempotent');

  const board = await request('/api/leaderboards?mode=adventure&limit=20');
  assert(board.response.ok, 'adventure leaderboard query failed: ' + JSON.stringify(board.body));
  const boardEntry = board.body.entries.find((entry) => entry.nickname === nickname && Number(entry.best_score) === 100);
  assert(boardEntry, 'verified result is missing from the adventure leaderboard');
  assert(runIds.includes(boardEntry.replay_id), 'adventure leaderboard must link the best score to its verified replay');

  const persisted = await pool.query(
    'SELECT m.status, m.content_version, m.result_json->>\'verified\' AS verified, ' +
    "m.result_json->'challenge'->>'contentVersion' AS snapshot_version, m.result_json->'challenge'->'mission' AS mission_snapshot, " +
    'COUNT(mc.sequence)::int AS commands ' +
    'FROM matches m LEFT JOIN match_commands mc ON mc.match_id = m.id WHERE m.id = $1 GROUP BY m.id',
    [runId],
  );
  assert(persisted.rows[0]?.status === 'completed' && persisted.rows[0]?.verified === 'true' && persisted.rows[0]?.commands === actions.length, 'match replay persistence is incomplete');
  assert(persisted.rows[0]?.content_version === created.body.run.contentVersion && persisted.rows[0]?.snapshot_version === created.body.run.contentVersion,
    'completed match must retain the run content version');
  assert(isDeepStrictEqual(persisted.rows[0]?.mission_snapshot, created.body.run.mission), 'completed match must retain the exact mission configuration');

  const replay = await request('/api/matches/' + runId + '/replay');
  assert(replay.response.ok && replay.body.verification?.valid === true && replay.body.replay?.actions?.length === actions.length, 'server replay route did not reverify the completed adventure: ' + replay.response.status + ' ' + JSON.stringify(replay.body));
  assert(replay.body.replayEnvelope?.schemaVersion === 1 && replay.body.replayEnvelope.mode === 'adventure' &&
    replay.body.replayEnvelope.payload?.worldId === replay.body.replay.worldId && /^[a-f0-9]{64}$/.test(replay.body.replayEnvelope.initialFingerprint) &&
    /^[a-f0-9]{64}$/.test(replay.body.replayEnvelope.finalFingerprint), 'adventure replay envelope is missing canonical metadata or fingerprints');
  assert(replay.body.replay.worldId === 'cpu' && replay.body.replay.score === completed.body.score, 'server replay metadata does not match the verified result');
  assert(replay.body.replay.contentVersion === created.body.run.contentVersion &&
    isDeepStrictEqual(replay.body.replay.mission, created.body.run.mission), 'public replay must return the exact frozen mission version and configuration');

  const corrupted = structuredClone(replay.body.replay.actions);
  corrupted.find((action) => action.kind === 'scan').reading += '伪造';
  await pool.query("UPDATE matches SET result_json = jsonb_set(result_json, '{actions}', $2::jsonb) WHERE id = $1", [runId, JSON.stringify(corrupted)]);
  const corruptedReplay = await request('/api/matches/' + runId + '/replay');
  assert(corruptedReplay.response.status === 409 && corruptedReplay.body.error === 'replay_verification_failed', 'tampered stored replay was not rejected');

  const osCreated = await request('/api/adventure-runs', {
    method: 'POST',
    body: JSON.stringify({ worldId: 'operatingSystem' }),
  });
  assert(osCreated.response.status === 200 && osCreated.body.run?.mission?.virtualMemory, 'published OS challenge did not return its frozen virtual-memory rules: ' + JSON.stringify(osCreated.body));
  const latestContent = await request('/api/content/latest');
  assert(latestContent.response.ok && osCreated.body.run.contentVersion === latestContent.body.release?.content_version, 'OS commit-limit encounter must come from the current published content version');
  runId = osCreated.body.run.id;
  runIds.push(runId);
  const osCanonical = createAdventureChallenge('operatingSystem', osCreated.body.run.seed);
  const osMission = osCreated.body.run.mission;
  assert(osMission.world === osCanonical.mission.world && osMission.workload === osCanonical.mission.workload &&
    osMission.component === osCanonical.mission.component && osMission.faultAmount === osCanonical.mission.faultAmount &&
    osMission.expected === osCanonical.mission.expected && isDeepStrictEqual(osMission.scanRoute, osCanonical.mission.scanRoute) &&
    isDeepStrictEqual(osMission.virtualMemory, osCanonical.mission.virtualMemory), 'API OS challenge must return the content-versioned simulation rules');
  const osOutcome = makeActions({ ...osCanonical, mission: osMission });
  assert(osOutcome.finalState.profile.memoryCapacityGb === 32, 'OS replay must distinguish 32 GB physical RAM');
  assert(osOutcome.finalState.metrics.memoryCommitChargeGb === 38, 'OS replay must retain 38 GB application commit demand');
  assert(osOutcome.finalState.metrics.memoryCommitLimitGb === 64, 'OS replay must retain the recovered 64 GB training commit limit');
  assert(osOutcome.finalState.metrics.applicationLaunchBlocked === false, 'OS replay must relaunch the game after paging-file repair');
  const osCompleted = await request('/api/adventure-runs/' + runId + '/complete', {
    method: 'POST',
    body: JSON.stringify({ actions: osOutcome.actions }),
  });
  assert(osCompleted.response.ok && osCompleted.body.verified === true && osCompleted.body.score === 100, 'server did not verify the OS virtual-memory repair route: ' + JSON.stringify(osCompleted.body));
  assert(isDeepStrictEqual(JSON.parse(osCompleted.body.finalFingerprint), JSON.parse(simulationFingerprint(osOutcome.finalState))), 'server OS commit-limit replay did not reproduce its final state');
  const osReplay = await request('/api/matches/' + runId + '/replay');
  assert(osReplay.response.ok && osReplay.body.verification?.valid === true, 'OS commit-limit public replay did not pass server reverification');
  assert(osReplay.body.replay.mission.virtualMemory?.commitChargeGb === 38 && osReplay.body.replay.mission.virtualMemory?.recoveredCapacityGb === 32, 'OS public replay lost its versioned virtual-memory rules');

  const historicalContentVersion = 'campaign-1.5.75';
  const historicalContent = await pool.query(
    "SELECT r.manifest_json, d.content_sha256, d.document_json FROM content_releases r JOIN content_world_documents d ON d.content_version = r.content_version WHERE r.content_version = $1 AND d.world_id = 'cpu'",
    [historicalContentVersion],
  );
  assert(historicalContent.rowCount === 1, 'the retired v1 campaign release must remain available for replay verification');
  const oldManifest = historicalContent.rows[0].manifest_json;
  const oldCpuEntry = oldManifest.worlds.find((entry) => entry.id === 'cpu' && entry.type === 'adventure');
  const oldCpuDocument = historicalContent.rows[0].document_json;
  assert(oldManifest.simulationVersion === engineV1.SIMULATION_RULES_VERSION && oldCpuEntry?.sha256 === historicalContent.rows[0].content_sha256,
    'the historical release must pin both its CPU document hash and pc-world-sim-1 rules');
  const { schemaVersion: _oldSchemaVersion, worldId: _oldWorldId, ...oldCpuRules } = oldCpuDocument;
  const oldCpuBaseMission = adventureMissions.find(({ world }) => world === 'cpu');
  const { patchWear: _patchWear, variable: _variable, scanRoute: _scanRoute, cpuCache: _cpuCache, virtualMemory: _virtualMemory, ...oldCpuRequiredFields } = oldCpuBaseMission;
  const oldCpuMission = { ...oldCpuRequiredFields, name: oldCpuEntry.title, focus: oldCpuEntry.objective, ...oldCpuRules };
  const historicalSeed = 157575;
  const historicalBaseState = engineV1.createComputerState(historicalSeed, 'game-1080p');
  const historicalChallenge = {
    ...createAdventureChallenge('cpu', historicalSeed, oldCpuMission),
    baseState: historicalBaseState,
  };
  const historicalOutcome = makeActions(historicalChallenge);
  const historicalVerification = verifyAdventureActionLog({
    baseState: historicalBaseState,
    mission: oldCpuMission,
    actions: historicalOutcome.actions,
  });
  assert(historicalVerification.valid && historicalVerification.score === 100, 'the frozen pc-world-sim-1 CPU campaign route must remain verifiable');
  const historicalMatchId = randomUUID();
  const historicalActionHash = createHash('sha256').update(JSON.stringify(historicalOutcome.actions)).digest('hex');
  const historicalResult = {
    verified: true,
    worldId: 'cpu',
    challenge: { worldId: 'cpu', seed: historicalSeed, contentVersion: historicalContentVersion, mission: oldCpuMission },
    score: historicalVerification.score,
    approach: historicalVerification.approach,
    finalTick: historicalVerification.finalTick,
    finalFingerprint: historicalVerification.finalFingerprint,
    scans: historicalVerification.scans,
    wrongPredictions: historicalVerification.wrongPredictions,
    observations: historicalVerification.observations,
    rulesVersion: historicalVerification.rulesVersion,
    contentVersion: historicalContentVersion,
    actionHash: historicalActionHash,
    actions: historicalOutcome.actions,
  };
  await pool.query(
    "INSERT INTO matches (id, mode, status, rules_version, content_version, seed, initial_state_json, result_json, winner_user_id, started_at, finished_at) VALUES ($1, 'adventure', 'completed', 'pc-world-adventure-1', $2, $3, $4::jsonb, $5::jsonb, $6, now(), now())",
    [historicalMatchId, historicalContentVersion, historicalSeed, JSON.stringify(historicalBaseState), JSON.stringify(historicalResult), userId],
  );
  runIds.push(historicalMatchId);
  await pool.query("INSERT INTO match_players (match_id, user_id, side, score, outcome) VALUES ($1, $2, 1, $3, 'win')", [historicalMatchId, userId, historicalVerification.score]);
  await pool.query(
    'INSERT INTO match_commands (match_id, sequence, user_id, tick, command_json, accepted) SELECT $1, item.sequence, $2, item.tick, item.command_json::jsonb, true FROM unnest($3::integer[], $4::integer[], $5::text[]) AS item(sequence, tick, command_json)',
    [historicalMatchId, userId, historicalOutcome.actions.map((_, index) => index), historicalOutcome.actions.map((action) => action.atTick), historicalOutcome.actions.map((action) => JSON.stringify(action))],
  );
  const historicalReplay = await request('/api/matches/' + historicalMatchId + '/replay');
  assert(historicalReplay.response.ok && historicalReplay.body.verification?.valid === true,
    'public replay must execute the pinned legacy simulator and archived mission: ' + historicalReplay.response.status + ' ' + JSON.stringify(historicalReplay.body));
  assert(historicalReplay.body.replayEnvelope?.simulationRulesVersion === 'pc-world-sim-1' &&
    historicalReplay.body.replayEnvelope?.contentVersion === historicalContentVersion && historicalReplay.body.replayEnvelope?.score === historicalVerification.score,
  'historical replay envelope must retain its original simulator, content release, and score');
  const tamperedHistoricalResult = structuredClone(historicalResult);
  tamperedHistoricalResult.challenge.mission.name = '伪造关卡';
  await pool.query('UPDATE matches SET result_json = $2::jsonb WHERE id = $1', [historicalMatchId, JSON.stringify(tamperedHistoricalResult)]);
  const tamperedHistoricalReplay = await request('/api/matches/' + historicalMatchId + '/replay');
  assert(tamperedHistoricalReplay.response.status === 409 && tamperedHistoricalReplay.body.error === 'replay_verification_failed',
    'historical public replay must reject a mission snapshot that diverges from its immutable release');

  console.log(JSON.stringify({ passed: true, challengeCreated: true, invalidEvidenceRejected: true, verifiedScore: completed.body.score, leaderboard: true, replayCommands: actions.length, replayReverified: true, tamperedReplayRejected: true, idempotentRetry: true, osVirtualMemoryMission: { contentVersion: osCreated.body.run.contentVersion, score: osCompleted.body.score, finalCommitLimitGb: osOutcome.finalState.metrics.memoryCommitLimitGb, applicationLaunched: !osOutcome.finalState.metrics.applicationLaunchBlocked, replayReverified: true }, historicalV1Replay: { contentVersion: historicalContentVersion, simulationRulesVersion: 'pc-world-sim-1', score: historicalVerification.score, reverified: historicalReplay.body.verification.valid, tamperedMissionRejected: true } }));
} finally {
  await cleanup();
}
