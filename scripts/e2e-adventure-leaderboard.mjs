import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import pg from 'pg';
import { createAdventureChallenge } from '../apps/api/adventure-run-verifier.mjs';
import { advanceSimulation, applySimulationCommand, simulationFingerprint } from '../src/simulation/engine.ts';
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
      if (runId) await client.query('DELETE FROM matches WHERE id = $1', [runId]);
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
  assert(board.body.entries.some((entry) => entry.nickname === nickname && Number(entry.best_score) === 100), 'verified result is missing from the adventure leaderboard');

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
  assert(replay.body.replay.worldId === 'cpu' && replay.body.replay.score === completed.body.score, 'server replay metadata does not match the verified result');
  assert(replay.body.replay.contentVersion === created.body.run.contentVersion &&
    isDeepStrictEqual(replay.body.replay.mission, created.body.run.mission), 'public replay must return the exact frozen mission version and configuration');

  const corrupted = structuredClone(replay.body.replay.actions);
  corrupted.find((action) => action.kind === 'scan').reading += '伪造';
  await pool.query("UPDATE matches SET result_json = jsonb_set(result_json, '{actions}', $2::jsonb) WHERE id = $1", [runId, JSON.stringify(corrupted)]);
  const corruptedReplay = await request('/api/matches/' + runId + '/replay');
  assert(corruptedReplay.response.status === 409 && corruptedReplay.body.error === 'replay_verification_failed', 'tampered stored replay was not rejected');

  console.log(JSON.stringify({ passed: true, challengeCreated: true, invalidEvidenceRejected: true, verifiedScore: completed.body.score, leaderboard: true, replayCommands: actions.length, replayReverified: true, tamperedReplayRejected: true, idempotentRetry: true }));
} finally {
  await cleanup();
}
