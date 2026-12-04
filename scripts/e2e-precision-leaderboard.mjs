import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import {
  createDailyPrecisionChallenge,
  createPrecisionChallenge,
  BUILTIN_PRECISION_CONTENT_VERSION,
  getPrecisionScenario,
  verifyPrecisionRun,
} from '../src/game/precision-challenge.ts';

const { Pool } = pg;
const baseUrl = process.env.PCW_E2E_BASE_URL ?? 'http://127.0.0.1:5174';
const origin = process.env.PCW_E2E_ORIGIN ?? 'http://localhost:5174';
const host = new URL(origin).host;
const suffix = randomUUID();
const email = 'pcworld-precision-' + suffix + '@example.test';
const password = 'E2e!' + randomUUID() + 'Aa9';
const nickname = '擂台验收';
const pool = new Pool({ connectionString: process.env.DATABASE_URL ?? 'postgresql://pcworld:pcworld-dev-only@127.0.0.1:5432/pcworld' });
let userId = null;
const runIds = [];
let cookie = '';

function assertCondition(condition, message) {
  assert.equal(Boolean(condition), true, message);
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

function recoveryAction(scenarioId) {
  const commands = {
    'cpu-supply': { type: 'repair-component', component: 'cpu' },
    'gpu-render': { type: 'set-variable', variable: 'resolution-scale', value: 1 },
    'memory-pressure': { type: 'set-variable', variable: 'working-set-gb', value: 12 },
    'storage-queue': { type: 'set-variable', variable: 'storage-free-space-gb', value: 100 },
    'cooling-throttle': { type: 'repair-component', component: 'cooling' },
    'power-limit': { type: 'repair-component', component: 'psu' },
    'motherboard-post': { type: 'repair-component', component: 'motherboard' },
    'case-airflow': { type: 'repair-component', component: 'case' },
    'network-latency': { type: 'repair-component', component: 'network' },
    'firmware-check': { type: 'repair-component', component: 'firmware' },
    'os-boot': { type: 'repair-component', component: 'operatingSystem' },
    'driver-startup': { type: 'repair-component', component: 'driver' },
    'display-refresh': { type: 'repair-component', component: 'display' },
  };
  return commands[scenarioId];
}

async function cleanup() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    if (runIds.length) await client.query('DELETE FROM matches WHERE id = ANY($1::uuid[])', [runIds]);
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

try {
  const anonymous = await request('/api/precision-runs', { method: 'POST', body: '{}' });
  assert.equal(anonymous.response.status, 401, 'anonymous ranked challenge creation must be rejected');
  const stable = (await request('/api/content/latest')).body.release;

  const registered = await request('/api/auth/register', {
    method: 'POST', body: JSON.stringify({ email, password, nickname }),
  });
  assert.equal(registered.response.status, 201, 'temporary account registration failed: ' + JSON.stringify(registered.body));
  userId = registered.body.user.id;
  cookie = (registered.response.headers.get('set-cookie') ?? '').split(';', 1)[0];
  assertCondition(cookie.startsWith('pcw_session='), 'registration did not issue an authenticated session');

  const profile = await request('/api/profile', { method: 'PATCH', body: JSON.stringify({ leaderboardPublic: true }) });
  assert.equal(profile.response.ok, true, 'could not enable temporary test leaderboard visibility');

  const created = await request('/api/precision-runs', { method: 'POST', body: '{}' });
  assert.equal(created.response.status, 200, 'daily precision challenge creation failed: ' + JSON.stringify(created.body));
  const run = created.body.run;
  runIds.push(run.id);
  const dateKey = new Date().toISOString().slice(0, 10);
  const activeSeason = await pool.query("SELECT slug FROM seasons WHERE status = 'active' ORDER BY starts_at DESC LIMIT 1");
  assertCondition(activeSeason.rows[0]?.slug, 'no active season is available for the precision challenge');
  const canonicalDaily = createDailyPrecisionChallenge(activeSeason.rows[0].slug, dateKey);
  assert.equal(run.scenarioId, canonicalDaily.scenarioId, 'server daily scenario is not canonical');
  assert.equal(run.targetPercent, canonicalDaily.targetPercent, 'server target is not canonical');
  assert.equal(run.seed, canonicalDaily.seed, 'server seed is not canonical');
  assert.equal(run.rulesVersion, canonicalDaily.rulesVersion, 'server precision rules version mismatch');
  if (stable?.manifest_json?.worlds?.filter(({ type }) => type === 'arena').length === 13) {
    assert.equal(run.contentVersion, stable.content_version);
    const published = await request('/api/content/' + run.contentVersion + '/worlds/arena-' + run.scenarioId);
    assert.equal(published.response.status, 200);
    assert.deepEqual(run.scenarioSnapshot, published.body.document.scenario);
    const stored = await pool.query("SELECT result_json->'challenge'->'scenarioSnapshot' AS snapshot FROM matches WHERE id = $1", [run.id]);
    assert.deepEqual(stored.rows[0].snapshot, run.scenarioSnapshot);
  }
  const challenge = createPrecisionChallenge(run.scenarioId, run.targetPercent, run.seed, run.scenarioSnapshot);
  const scenario = run.scenarioSnapshot ?? getPrecisionScenario(run.scenarioId);
  assertCondition(scenario, 'daily scenario was not found in the client rules');

  const actions = [{ atTick: challenge.initialState.tick, command: recoveryAction(run.scenarioId) }];
  const prediction = scenario.rootLabel;
  const finalTick = challenge.initialState.tick + 10;
  const localCheck = verifyPrecisionRun({ challenge, actions, prediction, finalTick });
  assert.equal(localCheck.valid, true, 'local reference verifier rejected the generated route: ' + localCheck.reason);
  assert.equal(localCheck.passed, true, 'daily challenge route failed the mechanical contract: ' + run.scenarioId);

  const invalid = await request('/api/precision-runs/' + run.id + '/complete', {
    method: 'POST',
    body: JSON.stringify({
      prediction,
      finalTick,
      actions: [{ atTick: challenge.initialState.tick, command: { type: 'degrade-component', component: 'cpu', amount: 100 } }],
    }),
  });
  assert.equal(invalid.response.status, 422, 'unranked simulation commands must be rejected');

  const completed = await request('/api/precision-runs/' + run.id + '/complete', {
    method: 'POST', body: JSON.stringify({ actions, prediction, finalTick }),
  });
  assert.equal(completed.response.ok, true, 'server precision settlement failed: ' + JSON.stringify(completed.body));
  assert.equal(completed.body.verified, true, 'server did not verify the precision result');
  assert.equal(completed.body.passed, true, 'server result did not pass the scenario contract');
  assert.equal(completed.body.score, localCheck.score, 'client and server scores differ');
  assert.equal(completed.body.finalTick, localCheck.finalTick, 'client and server final ticks differ');
  assert.deepEqual(JSON.parse(completed.body.finalFingerprint), JSON.parse(localCheck.finalFingerprint), 'client and server simulation fingerprints differ');

  const duplicate = await request('/api/precision-runs/' + run.id + '/complete', {
    method: 'POST', body: JSON.stringify({ actions, prediction, finalTick }),
  });
  assert.equal(duplicate.response.ok, true, 'same result retry failed');
  assert.equal(duplicate.body.replayed, true, 'same submission was not idempotent');

  const board = await request('/api/leaderboards?mode=precision&limit=20');
  assert.equal(board.response.ok, true, 'precision leaderboard query failed');
  assertCondition(board.body.entries.some((entry) => entry.nickname === nickname && Number(entry.best_score) === localCheck.score), 'verified precision result is missing from the leaderboard');

  const persisted = await pool.query(
    "SELECT m.status, m.result_json->>'verified' AS verified, COUNT(mc.sequence)::int AS commands " +
    'FROM matches m LEFT JOIN match_commands mc ON mc.match_id = m.id WHERE m.id = $1 GROUP BY m.id',
    [run.id],
  );
  assert.equal(persisted.rows[0]?.status, 'completed', 'verified precision run was not persisted as completed');
  assert.equal(persisted.rows[0]?.verified, 'true', 'precision run is missing its verified marker');
  assert.equal(persisted.rows[0]?.commands, actions.length, 'precision command replay was not persisted');

  const replay = await request('/api/matches/' + run.id + '/replay');
  assert.equal(replay.response.ok, true, 'server precision replay could not be reverified: ' + JSON.stringify(replay.body));
  assert.equal(replay.body.verification.valid, true, 'precision replay endpoint did not verify the replay');
  assert.equal(replay.body.replay.score, localCheck.score, 'replay score differs from verified match');
  assert.deepEqual(replay.body.replay.scenarioSnapshot, run.scenarioSnapshot, 'replay must return the issued scenario');

  if (run.scenarioSnapshot) {
    const legacyChallenge = createDailyPrecisionChallenge(activeSeason.rows[0].slug, dateKey);
    const { rulesVersion, seed, initialState, scenarioId, targetPercent } = legacyChallenge;
    const legacy = await pool.query(
      "INSERT INTO matches (mode, status, rules_version, content_version, seed, initial_state_json, result_json, started_at, expires_at) " +
      "VALUES ('precision', 'running', $1, $2, $3, $4, $5, now(), $6) RETURNING id",
      [rulesVersion, BUILTIN_PRECISION_CONTENT_VERSION, seed, initialState,
        { challenge: { seasonSlug: activeSeason.rows[0].slug, dateKey, scenarioId, targetPercent } }, run.expiresAt],
    );
    const legacyId = legacy.rows[0].id;
    runIds.push(legacyId);
    await pool.query('INSERT INTO match_players (match_id, user_id, side) VALUES ($1, $2, 1)', [legacyId, userId]);
    const legacyCompleted = await request('/api/precision-runs/' + legacyId + '/complete', {
      method: 'POST', body: JSON.stringify({
        actions: [{ atTick: initialState.tick, command: recoveryAction(scenarioId) }],
        prediction: getPrecisionScenario(scenarioId).rootLabel, finalTick: initialState.tick + 10,
      }),
    });
    assert.equal(legacyCompleted.body.passed, true, 'already-issued legacy matches must still settle');
    const oldReplay = await request('/api/matches/' + legacyId + '/replay');
    assert.equal(oldReplay.body.verification?.valid, true, 'legacy replay must still verify');
    assert.equal(oldReplay.body.replay.contentVersion, BUILTIN_PRECISION_CONTENT_VERSION);
    const versionRows = await pool.query("SELECT content_version FROM leaderboard_entries WHERE mode = 'precision' AND user_id = $1", [userId]);
    assert.deepEqual(new Set(versionRows.rows.map(({ content_version }) => content_version)), new Set([BUILTIN_PRECISION_CONTENT_VERSION, run.contentVersion]));
    const currentBoard = await request('/api/leaderboards?mode=precision&limit=20');
    assert.equal(currentBoard.body.entries.filter((entry) => entry.nickname === nickname).length, 1, 'current board must exclude the legacy score');
  }

  await pool.query('UPDATE match_commands SET tick = tick + 1 WHERE match_id = $1 AND sequence = 0', [run.id]);
  const corruptedReplay = await request('/api/matches/' + run.id + '/replay');
  assert.equal(corruptedReplay.response.status, 409, 'tampered precision command log was not rejected');
  assert.equal(corruptedReplay.body.error, 'replay_verification_failed', 'tampered precision replay returned the wrong error');

  console.log(JSON.stringify({
    passed: true,
    scenarioId: run.scenarioId,
    contentVersion: run.contentVersion,
    targetPercent: run.targetPercent,
    verifiedScore: completed.body.score,
    leaderboard: true,
    replayCommands: actions.length,
    replayReverified: true,
    tamperedReplayRejected: true,
    idempotentRetry: true,
  }));
} finally {
  await cleanup();
}
