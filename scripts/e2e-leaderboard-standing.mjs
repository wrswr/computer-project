import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { CURRENT_HARDWARE_CATALOG_VERSION } from '../src/content/hardware.ts';

// This fixture writes synthetic standings. Run only inside the disposable Compose project.
const databaseUrl = process.env.DATABASE_URL;
if (process.env.PCWORLD_ISOLATED_STANDING_TEST !== '1' || !databaseUrl || new URL(databaseUrl).hostname !== 'db') {
  throw new Error('Run with -UseCurrentWorkspace -Standing in the isolated Compose verifier.');
}
const pool = new pg.Pool({ connectionString: databaseUrl });
const api = 'http://api:3000';
const accounts = [];
async function request(route, { cookie, method = 'GET', body } = {}) {
  const response = await fetch(api + route, { method, headers: {
    origin: 'http://localhost:5174',
    ...(cookie ? { cookie } : {}),
    ...(body ? { 'content-type': 'application/json' } : {}),
  }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: response.status, body: await response.json().catch(() => ({})), cookie: response.headers.get('set-cookie')?.split(';')[0] };
}
try {
  assert.equal((await request('/api/leaderboards/me?mode=build')).status, 401);
  for (const nickname of ['排名甲', '排名乙', '私密玩家']) {
    const registered = await request('/api/auth/register', { method: 'POST', body: {
      email: randomUUID() + '@example.invalid', password: 'Isolated!' + randomUUID(), nickname,
    } });
    assert.equal(registered.status, 201, JSON.stringify(registered.body));
    assert.ok(registered.cookie);
    accounts.push({ id: registered.body.user.id, cookie: registered.cookie, nickname });
  }
  for (const account of accounts.slice(0, 2)) {
    const response = await request('/api/profile', { cookie: account.cookie, method: 'PATCH', body: { leaderboardPublic: true } });
    assert.equal(response.status, 200);
  }
  const season = (await pool.query("SELECT id, slug FROM seasons WHERE status = 'active'")).rows[0];
  assert.ok(season);
  const release = (await pool.query("SELECT content_version FROM content_releases WHERE status = 'published' ORDER BY published_at DESC NULLS LAST LIMIT 1")).rows[0]?.content_version;
  const versions = {
    precision: release ?? 'precision-arena-v1',
    'tower-defense': release ?? 'tower-defense-v1',
    adventure: release ?? 'builtin-campaign-1',
    multiplayer: '',
  };
  const buildVersion = release ? release + '-hw' + CURRENT_HARDWARE_CATALOG_VERSION : 'builtin-build-v' + CURRENT_HARDWARE_CATALOG_VERSION;
  for (const [index, account] of accounts.entries()) {
    const match = await pool.query(
      "INSERT INTO matches (mode, status, rules_version, content_version, seed, initial_state_json) VALUES ('precision', 'completed', 'fixture', 'fixture', 0, '{}') RETURNING id",
    );
    const matchId = match.rows[0].id;
    const score = [80, 95, 100][index];
    for (const [mode, version] of Object.entries(versions)) {
      await pool.query(
        'INSERT INTO leaderboard_entries (season_id, user_id, mode, best_score, verified_match_id, content_version) VALUES ($1,$2,$3,$4,$5,$6)',
        [season.id, account.id, mode, score, matchId, version],
      );
      await pool.query(
        'INSERT INTO leaderboard_entries (season_id, user_id, mode, best_score, verified_match_id, content_version) VALUES ($1,$2,$3,100,$4,$5)',
        [season.id, account.id, mode, matchId, 'obsolete-fixture'],
      );
    }
    for (const [challenge, points] of [['BUILD-1080P-001', score], ['BUILD-NETWORK-001', 70 - index * 10]]) {
      await pool.query(
        'INSERT INTO build_leaderboard_entries (season_id, user_id, challenge_id, content_version, best_score, verified_match_id) VALUES ($1,$2,$3,$4,$5,$6)',
        [season.id, account.id, challenge, buildVersion, points, matchId],
      );
    }
  }
  const cases = [...Object.keys(versions).map((mode) => ({ mode, rank: 2, score: 80 })),
    { mode: 'build', challengeId: 'BUILD-1080P-001', rank: 2, score: 80 },
    { mode: 'build', challengeId: 'BUILD-NETWORK-001', rank: 1, score: 70 }];
  for (const { mode, challengeId, rank, score } of cases) {
    const params = new URLSearchParams({ mode, ...(challengeId ? { challengeId } : {}) });
    const personal = await request('/api/leaderboards/me?' + params, { cookie: accounts[0].cookie });
    assert.equal(personal.status, 200, JSON.stringify(personal.body));
    assert.equal(personal.body.season, season.slug);
    assert.equal(personal.body.rank, rank, mode + ' rank');
    assert.equal(personal.body.bestScore, score, mode + ' score');
    assert.equal(personal.body.totalPlayers, 2, mode + ' public count');
    const board = await request('/api/leaderboards?' + params);
    assert.equal(board.status, 200);
    assert.equal(Number(board.body.entries[rank - 1].rank), rank);
    assert.equal(board.body.entries[rank - 1].nickname, accounts[0].nickname);
    assert.equal(Number(board.body.entries[rank - 1].best_score), score);
    const privateStanding = await request('/api/leaderboards/me?' + params, { cookie: accounts[2].cookie });
    assert.equal(privateStanding.body.public, false);
    assert.equal(privateStanding.body.rank, null);
  }
  assert.equal((await request('/api/leaderboards/me?mode=precision&challengeId=BUILD-1080P-001', { cookie: accounts[0].cookie })).status, 400);
  assert.equal((await request('/api/leaderboards/me?mode=build&challengeId=BUILD-UNKNOWN-001', { cookie: accounts[0].cookie })).status, 503);
  console.log(JSON.stringify({ status: 'passed', standings: cases.length, publicBoardParity: true,
    privateProfilesExcluded: true, staleVersionsExcluded: true, challengeIsolation: true }, null, 2));
} finally {
  await pool.end();
}
