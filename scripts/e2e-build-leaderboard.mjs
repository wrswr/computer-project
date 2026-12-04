import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import pg from 'pg';
import {
  buildChallenges,
  graduationChallenge,
  CURRENT_HARDWARE_CATALOG_VERSION,
  hardwareCategories,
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

try {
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
  const localEvaluation = evaluateBuild(selection, challenge, CURRENT_HARDWARE_CATALOG_VERSION);
  assert.equal(localEvaluation.passed, true, 'E2E reference build does not meet the current challenge');
  const submitted = await request('/api/build-submissions', {
    method: 'POST',
    body: JSON.stringify({ challengeId: challenge.id, contentVersion, selection }),
  });
  assert.equal(submitted.response.status, 200, 'server build verification failed: ' + JSON.stringify(submitted.body));
  assert.equal(submitted.body.verified, true, 'server did not verify build submission');
  assert.equal(submitted.body.score, localEvaluation.score, 'client and server build scores differ');
  matchIds.push(submitted.body.replayId);

  const board = await request('/api/leaderboards?mode=build&challengeId=' + encodeURIComponent(challenge.id) + '&limit=20');
  assert.equal(board.response.ok, true, 'build leaderboard could not be read');
  assert.ok(board.body.entries.some((entry) => entry.nickname === nickname && Number(entry.best_score) === localEvaluation.score),
    'verified score is missing from the versioned build leaderboard');

  const currentReplay = await request('/api/matches/' + submitted.body.replayId + '/replay');
  assert.equal(currentReplay.response.ok, true, 'new V2 build replay could not be verified: ' + JSON.stringify(currentReplay.body));
  assert.equal(currentReplay.body.verification.hardwareCatalogVersion, CURRENT_HARDWARE_CATALOG_VERSION);
  assert.equal(currentReplay.body.replay.score, localEvaluation.score);
  assert.equal(currentReplay.body.replay.contentVersion, contentVersion);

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

  await pool.query("UPDATE match_commands SET accepted = false WHERE match_id = $1", [submitted.body.replayId]);
  const tampered = await request('/api/matches/' + submitted.body.replayId + '/replay');
  assert.equal(tampered.response.status, 409, 'tampered build replay was not rejected');
  assert.equal(tampered.body.error, 'replay_verification_failed');

  console.log(JSON.stringify({
    passed: true,
    contentVersion,
    newRules: 'V2 score + leaderboard + replay verified',
    legacyRules: 'V1 replay verified',
    tamperedReplayRejected: true,
  }));
} finally {
  await cleanup();
}
