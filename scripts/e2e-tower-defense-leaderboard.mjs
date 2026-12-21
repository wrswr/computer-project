import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import pg from 'pg';
import {
  createTowerDefenseReplay,
  createTowerDefenseState,
  normalizeDefenseRelease,
  BUILTIN_DEFENSE_CONTENT_VERSION,
  defenseLanes,
  reconfigureDefenseNode,
  resolveTowerDefenseWave,
  setInitialDefenseNode,
  TOWER_DEFENSE_RULES_VERSION,
} from '../src/simulation/tower-defense.ts';

const { Pool } = pg;
const baseUrl = process.env.PCW_E2E_BASE_URL ?? 'http://127.0.0.1:5174';
const origin = process.env.PCW_E2E_ORIGIN ?? 'http://localhost:5174';
const host = new URL(origin).host;
const suffix = randomUUID();
const email = 'pcworld-defense-' + suffix + '@example.test';
const password = 'Defense!' + randomUUID() + 'Aa9';
const nickname = '防线验收';
const defaultDatabaseUrl = existsSync('/.dockerenv')
  ? 'postgresql://pcworld:pcworld-dev-only@db:5432/pcworld'
  : 'postgresql://pcworld:pcworld-dev-only@127.0.0.1:5432/pcworld';
const pool = new Pool({ connectionString: process.env.DATABASE_URL ?? defaultDatabaseUrl });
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

function buildWinningReplay(release) {
  let state = createTowerDefenseState(release);
  function apply(result, message) {
    assert.equal(result.accepted, true, message + ': ' + (result.reason ?? 'rejected'));
    state = result.state;
  }
  for (const [slot, lane] of ['memory', 'storage', 'cpu'].entries()) {
    apply(setInitialDefenseNode(state, slot, lane), 'opening deployment failed');
  }
  apply(resolveTowerDefenseWave(state), 'wave one failed');
  apply(reconfigureDefenseNode(state, 0, { type: 'replace', lane: 'gpu' }), 'wave two refit failed');
  apply(resolveTowerDefenseWave(state), 'wave two failed');
  apply(reconfigureDefenseNode(state, 0, { type: 'upgrade' }), 'wave three upgrade failed');
  apply(resolveTowerDefenseWave(state), 'wave three failed');
  apply(reconfigureDefenseNode(state, 1, { type: 'replace', lane: 'cooling' }), 'wave four refit failed');
  apply(resolveTowerDefenseWave(state), 'wave four failed');
  apply(reconfigureDefenseNode(state, 1, { type: 'replace', lane: 'psu' }), 'wave five refit failed');
  apply(resolveTowerDefenseWave(state), 'wave five failed');
  assert.equal(state.won, true, 'reference route did not win');
  return { replay: createTowerDefenseReplay(state), state };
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
  const latest = await request('/api/content/latest');
  assert.equal(latest.response.ok, true, 'published manifest could not be read');
  const stable = latest.body.release;
  const hasDefenseRelease = stable?.manifest_json?.worlds?.some((world) => world.type === 'tower-defense' && world.id === 'hardware-defense');
  const anonymous = await request('/api/tower-defense-runs', { method: 'POST', body: '{}' });
  assert.equal(anonymous.response.status, 401, 'anonymous ranked challenge creation must be rejected');

  const registered = await request('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ email, password, nickname }),
  });
  assert.equal(registered.response.status, 201, 'temporary account registration failed: ' + JSON.stringify(registered.body));
  userId = registered.body.user.id;
  cookie = (registered.response.headers.get('set-cookie') ?? '').split(';', 1)[0];
  assertCondition(cookie.startsWith('pcw_session='), 'registration did not issue an authenticated session');

  const profile = await request('/api/profile', { method: 'PATCH', body: JSON.stringify({ leaderboardPublic: true }) });
  assert.equal(profile.response.ok, true, 'could not enable temporary leaderboard visibility');

  const created = await request('/api/tower-defense-runs', { method: 'POST', body: '{}' });
  assert.equal(created.response.status, 200, 'ranked challenge creation failed: ' + JSON.stringify(created.body));
  const run = created.body.run;
  runIds.push(run.id);
  assert.equal(run.rulesVersion, TOWER_DEFENSE_RULES_VERSION, 'server rules version mismatch');
  assert.equal(run.contentVersion, hasDefenseRelease ? stable.content_version : BUILTIN_DEFENSE_CONTENT_VERSION, 'server content version mismatch');
  if (hasDefenseRelease) {
    const content = await request('/api/content/' + encodeURIComponent(run.contentVersion) + '/worlds/hardware-defense');
    assert.equal(content.response.ok, true);
    assert.deepEqual(run.release, { contentVersion: run.contentVersion, challenge: content.body.document.challenge });
    const stored = await pool.query('SELECT initial_state_json FROM matches WHERE id = $1', [run.id]);
    assert.deepEqual(stored.rows[0].initial_state_json.release, run.release, 'ranked match must persist the issued snapshot');
  }
  assertCondition(Number.isSafeInteger(run.seed) && run.seed > 0, 'server run seed is invalid');

  const { replay, state } = buildWinningReplay(run.release);
  assert.equal(state.score, 100, 'canonical winning route did not reach the expected score');
  assert.equal(replay.commands.length, 12, 'canonical replay command count changed');
  const invalidReplay = { ...replay, finalFingerprint: 'forged' };
  const rejected = await request('/api/tower-defense-runs/' + run.id + '/complete', {
    method: 'POST',
    body: JSON.stringify({ replay: invalidReplay }),
  });
  assert.equal(rejected.response.status, 422, 'forged final state fingerprint was accepted');
  if (run.release) {
    const otherVersion = buildWinningReplay({ ...run.release, contentVersion: 'different-release' }).replay;
    const mismatch = await request('/api/tower-defense-runs/' + run.id + '/complete', {
      method: 'POST', body: JSON.stringify({ replay: otherVersion }),
    });
    assert.equal(mismatch.response.status, 422);
    assert.equal(mismatch.body.error, 'tower_defense_content_mismatch');
    const otherChallenge = { ...run.release.challenge, title: 'Different snapshot' };
    const otherSnapshot = buildWinningReplay({ ...run.release, challenge: otherChallenge }).replay;
    const snapshotMismatch = await request('/api/tower-defense-runs/' + run.id + '/complete', {
      method: 'POST', body: JSON.stringify({ replay: otherSnapshot }),
    });
    assert.equal(snapshotMismatch.body.error, 'tower_defense_content_mismatch');
  }

  const completed = await request('/api/tower-defense-runs/' + run.id + '/complete', {
    method: 'POST',
    body: JSON.stringify({ replay }),
  });
  assert.equal(completed.response.ok, true, 'server settlement failed: ' + JSON.stringify(completed.body));
  assert.equal(completed.body.verified, true, 'server did not mark route verified');
  assert.equal(completed.body.won, true, 'server did not recognize the win');
  assert.equal(completed.body.score, state.score, 'server/client score mismatch');
  assert.deepEqual(JSON.parse(completed.body.finalFingerprint), JSON.parse(replay.finalFingerprint), 'server/client fingerprint mismatch');

  const duplicate = await request('/api/tower-defense-runs/' + run.id + '/complete', {
    method: 'POST',
    body: JSON.stringify({ replay }),
  });
  assert.equal(duplicate.response.ok, true, 'idempotent retry failed');
  assert.equal(duplicate.body.replayed, true, 'identical retry was not idempotent');

  await pool.query(
    "INSERT INTO leaderboard_entries (season_id, user_id, mode, best_score, verified_match_id, content_version) " +
    "SELECT season_id, user_id, mode, 101, verified_match_id, 'historical-e2e' FROM leaderboard_entries WHERE verified_match_id = $1",
    [run.id],
  );
  const board = await request('/api/leaderboards?mode=tower-defense&limit=20');
  assert.equal(board.response.ok, true, 'tower-defense leaderboard query failed');
  const boardEntry = board.body.entries.find((entry) => entry.nickname === nickname && Number(entry.best_score) === state.score);
  assertCondition(boardEntry, 'verified win is missing from the season leaderboard');
  assert.equal(boardEntry.replay_id, run.id, 'tower-defense leaderboard must link the win to its verified replay');
  assert.equal(board.body.entries.some((entry) => entry.nickname === nickname && Number(entry.best_score) === 101), false);

  const persisted = await pool.query(
    "SELECT m.status, m.result_json->>'verified' AS verified, COUNT(mc.sequence)::int AS commands " +
    'FROM matches m LEFT JOIN match_commands mc ON mc.match_id = m.id WHERE m.id = $1 GROUP BY m.id',
    [run.id],
  );
  assert.equal(persisted.rows[0]?.status, 'completed', 'verified run was not persisted as completed');
  assert.equal(persisted.rows[0]?.verified, 'true', 'run is missing the verified marker');
  assert.equal(persisted.rows[0]?.commands, replay.commands.length, 'command log was not persisted');

  const publicReplay = await request('/api/matches/' + run.id + '/replay');
  assert.equal(publicReplay.response.ok, true, 'public replay could not be reverified: ' + JSON.stringify(publicReplay.body));
  assert.equal(publicReplay.body.verification.valid, true, 'replay endpoint did not verify the match');
  assert.equal(publicReplay.body.replay.score, state.score, 'public replay score mismatch');
  assert.equal(publicReplay.body.replayEnvelope?.mode, 'tower-defense', 'tower-defense replay response is missing its common envelope');
  assert.deepEqual(publicReplay.body.replayEnvelope?.payload?.commands, publicReplay.body.replay.commands, 'tower-defense replay envelope payload mismatch');
  assert.match(publicReplay.body.replayEnvelope?.initialFingerprint ?? '', /^[a-f0-9]{64}$/, 'tower-defense replay envelope is missing its initial snapshot fingerprint');
  assert.match(publicReplay.body.replayEnvelope?.finalFingerprint ?? '', /^[a-f0-9]{64}$/, 'tower-defense replay envelope is missing its final snapshot fingerprint');
  assert.deepEqual(publicReplay.body.replay.release, run.release, 'public replay must carry the original snapshot');

  const historicalContentVersion = 'campaign-1.5.75';
  const archivedDefense = await pool.query(
    `SELECT r.manifest_json, d.content_sha256, d.document_json
     FROM content_releases r JOIN content_world_documents d ON d.content_version = r.content_version
     WHERE r.content_version = $1 AND d.world_id = 'hardware-defense'`,
    [historicalContentVersion],
  );
  assert.equal(archivedDefense.rowCount, 1, 'historical tower-defense release is missing');
  const archivedEntry = archivedDefense.rows[0].manifest_json.worlds.find((item) => item.id === 'hardware-defense' && item.type === 'tower-defense');
  assert.equal(archivedEntry?.sha256, archivedDefense.rows[0].content_sha256, 'historical tower-defense hash does not match its release manifest');
  const historicalRelease = normalizeDefenseRelease({
    contentVersion: historicalContentVersion,
    challenge: archivedDefense.rows[0].document_json.challenge,
  });
  assertCondition(historicalRelease, 'historical tower-defense content failed schema validation');
  const historicalState = createTowerDefenseState(historicalRelease);
  const historicalSeed = Number.parseInt(randomUUID().replaceAll('-', '').slice(0, 8), 16) || 1;
  const activeSeason = await pool.query("SELECT slug FROM seasons WHERE status = 'active' ORDER BY starts_at DESC LIMIT 1");
  assertCondition(activeSeason.rows[0]?.slug, 'no active season is available for archived defense replay');
  const historicalMeta = { seasonSlug: activeSeason.rows[0].slug, dateKey: new Date().toISOString().slice(0, 10) };
  const historicalMatch = await pool.query(
    `INSERT INTO matches (mode, status, rules_version, content_version, seed, initial_state_json, result_json, started_at, expires_at)
     VALUES ('tower-defense', 'running', $1, $2, $3, $4, $5, now(), $6) RETURNING id`,
    [TOWER_DEFENSE_RULES_VERSION, historicalContentVersion, historicalSeed, historicalState,
      { challenge: historicalMeta }, new Date(Date.now() + 60 * 60 * 1000).toISOString()],
  );
  const historicalId = historicalMatch.rows[0].id;
  runIds.push(historicalId);
  await pool.query('INSERT INTO match_players (match_id, user_id, side) VALUES ($1, $2, 1)', [historicalId, userId]);
  const historicalRun = await request('/api/tower-defense-runs/' + historicalId + '/complete', {
    method: 'POST', body: JSON.stringify({ replay: buildWinningReplay(historicalRelease).replay }),
  });
  assert.equal(historicalRun.response.ok, true, 'archived tower-defense settlement failed: ' + JSON.stringify(historicalRun.body));
  const historicalReplay = await request('/api/matches/' + historicalId + '/replay');
  assert.equal(historicalReplay.response.ok, true, 'archived tower-defense replay failed: ' + JSON.stringify(historicalReplay.body));
  assert.equal(historicalReplay.body.replay.contentVersion, historicalContentVersion);
  assert.deepEqual(historicalReplay.body.replay.release, historicalRelease);
  await pool.query(
    "UPDATE matches SET initial_state_json = jsonb_set(initial_state_json, '{release,challenge,title}', $2::jsonb) WHERE id = $1",
    [historicalId, JSON.stringify('tampered archived defense')],
  );
  const tamperedHistoricalReplay = await request('/api/matches/' + historicalId + '/replay');
  assert.equal(tamperedHistoricalReplay.response.status, 409, 'replay accepted an initial defense snapshot that differs from its immutable release');

  await pool.query('UPDATE match_commands SET tick = tick + 1 WHERE match_id = $1 AND sequence = 0', [run.id]);
  const corruptedReplay = await request('/api/matches/' + run.id + '/replay');
  assert.equal(corruptedReplay.response.status, 409, 'tampered replay log was not rejected');
  assert.equal(corruptedReplay.body.error, 'replay_verification_failed', 'tampered replay returned the wrong error');

  console.log(JSON.stringify({
    passed: true,
    rulesVersion: run.rulesVersion,
    score: completed.body.score,
    verifiedLeaderboardEntry: true,
    commandCount: replay.commands.length,
    publicReplayReverified: true,
    historicalArchivedReleaseReverified: true,
    historicalReleaseTamperRejected: true,
    tamperedReplayRejected: true,
    idempotentRetry: true,
    lanes: defenseLanes.length,
  }));
} finally {
  await cleanup();
}
