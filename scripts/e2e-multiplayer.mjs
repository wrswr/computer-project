import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createServer as createTcpServer } from 'node:net';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import WebSocket from 'ws';

const { Pool } = pg;
const outcomeFixtures = JSON.parse(await readFile(new URL('./fixtures/multiplayer-match-v1-outcomes.json', import.meta.url), 'utf8'));
const runningInCompose = Boolean(process.env.DATABASE_URL);
const baseUrl = process.env.PCW_E2E_BASE_URL ?? (runningInCompose ? 'http://api:3000' : 'http://127.0.0.1:3000');
const externalSocketUrl = process.env.PCW_E2E_SOCKET_URL ?? '';
let socketUrl = externalSocketUrl || '';
const origin = process.env.PCW_E2E_ORIGIN ?? 'http://localhost:5175';
const host = new URL(origin).host;
const suffix = randomUUID();
const accounts = [
  { email: `pcworld-e2e-${suffix}-a@example.test`, nickname: '验收甲' },
  { email: `pcworld-e2e-${suffix}-b@example.test`, nickname: '验收乙' },
  { email: `pcworld-e2e-${suffix}-spectator@example.test`, nickname: '验收观众' },
];
const rootCauseByScenario = {
  'cpu-gpu-wait': 'cpu',
  'memory-paging': 'memory',
  'disk-full': 'storage',
  'thermal-throttle': 'cooling',
  'psu-limit': 'psu',
  'vram-pressure': 'gpu',
};
const sockets = [];
const databaseUrl = process.env.DATABASE_URL ?? 'postgresql://pcworld:pcworld-dev-only@127.0.0.1:5432/pcworld';
const pool = new Pool({ connectionString: databaseUrl });
let createdUsers = [];
let managedRealtimeProcess = null;
let managedRealtimePort = 0;
let managedRealtimeLogs = '';

async function reserveLoopbackPort() {
  const listener = createTcpServer();
  await new Promise((resolve, reject) => {
    listener.once('error', reject);
    listener.listen(0, '127.0.0.1', resolve);
  });
  const address = listener.address();
  if (!address || typeof address === 'string') throw new Error('could not reserve a realtime port');
  await new Promise((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()));
  return address.port;
}

async function startManagedRealtime() {
  if (externalSocketUrl) return;
  managedRealtimePort ||= await reserveLoopbackPort();
  socketUrl = `ws://127.0.0.1:${managedRealtimePort}/realtime`;
  managedRealtimeLogs = '';
  const child = spawn(process.execPath, ['apps/realtime/server.mjs'], {
    cwd: process.cwd(),
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      NODE_ENV: 'test',
      PORT: String(managedRealtimePort),
      DATABASE_URL: databaseUrl,
      WEB_ORIGIN: origin,
      WEB_ORIGINS: origin,
      REQUIRE_VERIFIED_EMAIL: 'false',
      PCWORLD_TEST_PLAYER_GRACE_MS: '5000',
      PCWORLD_TEST_ROUND_LIMIT_MS: '12000',
    },
  });
  for (const stream of [child.stdout, child.stderr]) {
    stream.setEncoding('utf8');
    stream.on('data', (chunk) => { managedRealtimeLogs = (managedRealtimeLogs + chunk).slice(-12_000); });
  }
  managedRealtimeProcess = child;
  for (let attempt = 0; attempt < 150; attempt += 1) {
    if (child.exitCode !== null) throw new Error(`isolated realtime process exited before health became ready (${child.exitCode}): ${managedRealtimeLogs.slice(-3000)}`);
    try {
      const response = await fetch(`http://127.0.0.1:${managedRealtimePort}/health`, { signal: AbortSignal.timeout(500) });
      if (response.ok) return;
    } catch { /* The isolated process is still starting. */ }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('isolated realtime process did not become healthy');
}

async function assertSecondRealtimeRejected() {
  const port = await reserveLoopbackPort();
  const child = spawn(process.execPath, ['apps/realtime/server.mjs'], {
    cwd: process.cwd(),
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      NODE_ENV: 'development',
      PORT: String(port),
      DATABASE_URL: databaseUrl,
      WEB_ORIGIN: origin,
      WEB_ORIGINS: origin,
      REQUIRE_VERIFIED_EMAIL: 'false',
    },
  });
  let output = '';
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stdout.on('data', (chunk) => { output += chunk; });
  child.stderr.on('data', (chunk) => { output += chunk; });
  const exited = new Promise((resolve) => child.once('exit', (code, signal) => resolve({ code, signal })));
  let becameHealthy = false;
  for (let attempt = 0; attempt < 50; attempt += 1) {
    if (child.exitCode !== null) break;
    try {
      const response = await fetch(`http://127.0.0.1:${port}/health`, { signal: AbortSignal.timeout(250) });
      if (response.ok) { becameHealthy = true; break; }
    } catch { /* The second process should exit before accepting HTTP traffic. */ }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  if (becameHealthy) {
    child.kill('SIGTERM');
    await Promise.race([exited, new Promise((resolve) => setTimeout(resolve, 3_000))]);
    if (child.exitCode === null) child.kill('SIGKILL');
    throw new Error('second realtime instance became healthy while the primary held authority');
  }
  let exit = child.exitCode === null ? await Promise.race([
    exited,
    new Promise((resolve) => setTimeout(() => resolve(null), 3_000)),
  ]) : { code: child.exitCode, signal: child.signalCode };
  if (!exit) {
    child.kill('SIGKILL');
    exit = await Promise.race([exited, new Promise((resolve) => setTimeout(() => resolve(null), 3_000))]);
  }
  assert(exit && exit.code !== 0, `second realtime instance did not fail closed: ${output.slice(-1_000)}`);
  assert(output.includes('realtime_instance_already_running'), `second realtime instance exited without the singleton-lock reason: ${output.slice(-1_000)}`);
}

async function assertRealtimeFailsClosedOnAuthorityLoss() {
  const child = managedRealtimeProcess;
  assert(child && child.exitCode === null, 'primary realtime process should still be active before the authority-loss check');
  for (const ws of sockets) {
    if (ws.readyState === WebSocket.OPEN) ws.close(1000, 'multiplayer e2e complete');
    else if (ws.readyState === WebSocket.CONNECTING) ws.terminate();
  }
  await Promise.all(sockets.map((ws) => ws.readyState === WebSocket.CLOSED ? Promise.resolve() : new Promise((resolve) => {
    const timer = setTimeout(() => { ws.terminate(); resolve(); }, 1_500);
    ws.once('close', () => { clearTimeout(timer); resolve(); });
  })));
  const lockOwner = await pool.query(
    `SELECT a.pid
       FROM pg_locks l
       JOIN pg_stat_activity a USING (pid)
      WHERE l.locktype = 'advisory'
        AND l.granted
        AND a.application_name = 'pc-world-realtime'
      ORDER BY a.backend_start
      LIMIT 1`,
  );
  assert(lockOwner.rows[0]?.pid, 'the active realtime authority lock should be visible in PostgreSQL');
  const terminated = await pool.query('SELECT pg_terminate_backend($1) AS terminated', [lockOwner.rows[0].pid]);
  assert(terminated.rows[0]?.terminated === true, 'PostgreSQL did not terminate the realtime authority session');
  const exit = child.exitCode === null ? await Promise.race([
    new Promise((resolve) => child.once('exit', (code, signal) => resolve({ code, signal }))),
    new Promise((resolve) => setTimeout(() => resolve(null), 5_000)),
  ]) : { code: child.exitCode, signal: child.signalCode };
  assert(exit && exit.code !== 0, 'realtime service did not exit after losing its database authority session');
  let healthStayedUnavailable = false;
  for (let attempt = 0; attempt < 10; attempt += 1) {
    try {
      const response = await fetch(`http://127.0.0.1:${managedRealtimePort}/health`, { signal: AbortSignal.timeout(250) });
      if (!response.ok) { healthStayedUnavailable = true; break; }
    } catch { healthStayedUnavailable = true; break; }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert(healthStayedUnavailable, 'realtime health endpoint remained ready after authority loss');
}

async function stopManagedRealtime({ crash = false } = {}) {
  const child = managedRealtimeProcess;
  if (!child || child.exitCode !== null) return;
  const exited = new Promise((resolve) => child.once('exit', resolve));
  child.kill(crash ? 'SIGKILL' : 'SIGTERM');
  await Promise.race([exited, new Promise((resolve) => setTimeout(resolve, crash ? 3_000 : 5_000))]);
  if (child.exitCode === null) child.kill('SIGKILL');
  if (managedRealtimeProcess === child) managedRealtimeProcess = null;
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function register(account) {
  const password = `E2e!${randomUUID()}Aa9`;
  let response;
  let body;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    response = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', host },
      body: JSON.stringify({ ...account, password }),
    });
    const responseText = await response.text();
    try { body = JSON.parse(responseText); } catch { throw new Error(`registration returned non-JSON (${response.status}): ${responseText.slice(0, 200)}`); }
    if (response.status !== 429 || attempt === 2) break;
    const retryAfter = Number(response.headers.get('retry-after'));
    const delayMs = Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(65_000, retryAfter * 1000 + 100) : 60_100;
    console.warn(`Temporary account registration is rate limited; retrying after ${Math.ceil(delayMs / 1000)} seconds.`);
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }
  assert(response.status === 201, `account registration failed (${response.status}): ${JSON.stringify(body)}`);
  const cookieHeader = response.headers.get('set-cookie') ?? '';
  const cookie = cookieHeader.split(';', 1)[0];
  assert(cookie.startsWith('pcw_session='), 'registration did not set a session cookie');
  createdUsers.push(body.user.id);
  return { user: body.user, token: cookie.slice('pcw_session='.length), password };
}

function createSocket(token) {
  const ws = new WebSocket(socketUrl, { headers: { Origin: origin, Cookie: `pcw_session=${token}`, Host: host } });
  ws.messages = [];
  ws.waiters = [];
  ws.on('message', (raw) => {
    let message;
    try { message = JSON.parse(raw.toString()); } catch { return; }
    ws.messages.push(message);
    for (const waiter of [...ws.waiters]) {
      if (!waiter.predicate(message)) continue;
      ws.waiters.splice(ws.waiters.indexOf(waiter), 1);
      clearTimeout(waiter.timer);
      waiter.resolve(message);
    }
  });
  sockets.push(ws);
  return ws;
}

function waitFor(ws, predicate, label, timeoutMs = 10_000) {
  const found = ws.messages.find(predicate);
  if (found) return Promise.resolve(found);
  return new Promise((resolve, reject) => {
    const waiter = { predicate, resolve, reject, timer: undefined };
    waiter.timer = setTimeout(() => {
      ws.waiters.splice(ws.waiters.indexOf(waiter), 1);
      reject(new Error(`timed out waiting for ${label}`));
    }, timeoutMs);
    ws.waiters.push(waiter);
  });
}

async function connect(ws, label) {
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label}: WebSocket connection timed out`)), 10_000);
    ws.once('open', () => { clearTimeout(timer); resolve(); });
    ws.once('unexpected-response', (_request, response) => {
      clearTimeout(timer);
      reject(new Error(`WebSocket rejected with HTTP ${response.statusCode}`));
    });
    ws.once('error', (error) => { clearTimeout(timer); reject(error); });
  });
  await waitFor(ws, (message) => message.type === 'connected', `${label} authenticated WebSocket handshake`);
}

function send(ws, message) {
  assert(ws.readyState === WebSocket.OPEN, 'WebSocket is not open');
  ws.send(JSON.stringify(message));
}

async function restartRoomAndReconnect(roomCode, expectedScenarioId, sessions) {
  if (externalSocketUrl) throw new Error('service restart proof requires a managed realtime process');
  await stopManagedRealtime({ crash: true });
  await startManagedRealtime();
  await assertSecondRealtimeRejected();
  const [player1, player2, audience] = sessions.map((session) => createSocket(session.token));
  await Promise.all([
    connect(player1, 'player 1 after realtime restart'),
    connect(player2, 'player 2 after realtime restart'),
    connect(audience, 'spectator after realtime restart'),
  ]);
  send(player1, { type: 'join_room', roomCode });
  send(player2, { type: 'join_room', roomCode });
  send(audience, { type: 'watch_room', roomCode });
  const restored = await Promise.all([player1, player2, audience].map((socket) => waitFor(
    socket,
    (message) => message.type === 'room_state' && message.room?.roomCode === roomCode && message.room?.status === 'running' && message.room?.roundIndex === 0 && message.room.scenario?.id === expectedScenarioId && message.room.players.length === 2 && message.room.players.every((player) => player.connected),
    'running room recovery after process restart',
  )));
  for (const message of restored) {
    const room = message.room;
    assert(room.submitted?.[1] === true && room.submitted?.[2] === false, 'in-flight answer did not survive the realtime restart');
    assert((room.voteCounts?.[1] ?? 0) + (room.voteCounts?.[2] ?? 0) === 1, 'spectator vote did not survive the realtime restart');
    assert(room.history.length === 0 && room.scores[1] === 0 && room.scores[2] === 0, 'recovered score/history changed before the round was completed');
    assert(room.players.length === 2 && room.players.every((player) => player.connected), 'recovered players were not both reconnected');
    assert(room.scenario?.id === expectedScenarioId, 'round scenario changed across the realtime process restart');
  }
  return { player1, player2, audience, room: restored[0].room };
}

async function cleanUp() {
  for (const ws of sockets) if (ws.readyState === WebSocket.OPEN) ws.close(1000, 'e2e complete');
  if (!createdUsers.length) return;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      'DELETE FROM matches WHERE id IN (SELECT match_id FROM match_players WHERE user_id = ANY($1::uuid[]))',
      [createdUsers],
    );
    await client.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [createdUsers]);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

try {
  await startManagedRealtime();
  if (!externalSocketUrl) await assertSecondRealtimeRejected();
  const first = await register(accounts[0]);
  const second = await register(accounts[1]);
  const audienceAccount = await register(accounts[2]);
  let player1 = createSocket(first.token);
  let player2 = createSocket(second.token);
  let audience = createSocket(audienceAccount.token);
  await Promise.all([
    connect(player1, 'player 1'),
    connect(player2, 'player 2'),
    connect(audience, 'spectator'),
  ]);

  const duplicateHost = createSocket(first.token);
  await connect(duplicateHost, 'same-account concurrent host connection');
  send(player1, { type: 'create_room' });
  send(duplicateHost, { type: 'create_room' });
  const [firstCreate, duplicateCreate] = await Promise.all([player1, duplicateHost].map((socket) => waitFor(
    socket,
    (message) => message.type === 'room_joined' || (message.type === 'error' && message.code === 'already_in_match'),
    'serialized concurrent room creation for one account',
  )));
  const roomHostSocket = firstCreate.type === 'room_joined' ? player1 : duplicateHost;
  const rejectedHostSocket = roomHostSocket === player1 ? duplicateHost : player1;
  const rejectedCreate = roomHostSocket === player1 ? duplicateCreate : firstCreate;
  const created = firstCreate.type === 'room_joined' ? firstCreate : duplicateCreate;
  assert(rejectedCreate.type === 'error' && rejectedCreate.code === 'already_in_match', 'same account opened two active rooms concurrently');
  rejectedHostSocket.close(1000, 'duplicate room creation rejected');
  player1 = roomHostSocket;
  assert(created.type === 'room_joined', 'serialized room creation did not return its winning host');
  const roomCode = created.roomCode;
  assert(typeof roomCode === 'string' && roomCode.length === 6, 'server returned an invalid room code');
  send(player2, { type: 'join_room', roomCode });
  await waitFor(player2, (message) => message.type === 'room_joined', 'second player joining');
  send(audience, { type: 'watch_room', roomCode });
  await waitFor(audience, (message) => message.type === 'room_joined' && message.role === 'spectator', 'audience joining');
  send(player1, { type: 'start_match' });
  await waitFor(player1, (message) => message.type === 'room_state' && message.room?.status === 'running', 'match start');
  await waitFor(player2, (message) => message.type === 'room_state' && message.room?.status === 'running', 'match start for second player');

  player2.close(1000, 'e2e reconnect check');
  await waitFor(
    player1,
    (message) => message.type === 'room_state' && message.room?.status === 'running' &&
      message.room.players.some((player) => player.side === 2 && !player.connected),
    'player disconnect state',
  );
  player2 = createSocket(second.token);
  await connect(player2, 'player 2 reconnect');
  send(player2, { type: 'join_room', roomCode });
  await waitFor(player2, (message) => message.type === 'room_joined' && message.role === 'player', 'player reconnect');
  await waitFor(
    player1,
    (message) => message.type === 'room_state' && message.room?.status === 'running' &&
      message.room.players.every((player) => player.connected),
    'player reconnected state',
  );

  for (const session of [first, second]) {
    const response = await fetch(`${baseUrl}/api/profile`, {
      method: 'PATCH',
      headers: { host, 'content-type': 'application/json', cookie: `pcw_session=${session.token}` },
      body: JSON.stringify({ leaderboardPublic: true }),
    });
    assert(response.ok, 'could not enable leaderboard visibility for a temporary test account');
  }

  let matchId = '';
  for (let roundIndex = 0; roundIndex < 6; roundIndex += 1) {
    const isEngineer = roundIndex % 2 === 0;
    const engineerSide = isEngineer ? 1 : 2;
    const auditorSide = isEngineer ? 2 : 1;
    let engineer = engineerSide === 1 ? player1 : player2;
    let auditor = auditorSide === 1 ? player1 : player2;
    const engineerStateMessage = await waitFor(
      engineer,
      (message) => message.type === 'room_state' && message.room?.status === 'running' && message.room?.roundIndex === roundIndex,
      `round ${roundIndex + 1} state for engineer`,
    );
    const room = engineerStateMessage.room;
    matchId = room.matchId;
    const rootCause = rootCauseByScenario[room.scenario?.id];
    assert(rootCause && room.scenario.choices.some((choice) => choice.id === rootCause), `unknown scenario ${room.scenario?.id}`);
    const correctAction = room.scenario.actionOptions[0]?.id;
    assert(correctAction, `engineer received no action options in round ${roundIndex + 1}`);
    const voteSide = roundIndex % 2 === 0 ? 1 : 2;
    send(audience, { type: 'audience_vote', roundIndex, side: voteSide });
    await waitFor(audience, (message) => message.type === 'vote_received' && message.roundIndex === roundIndex, `audience vote in round ${roundIndex + 1}`);
    await waitFor(
      engineer,
      (message) => message.type === 'room_state' && message.room?.roundIndex === roundIndex &&
        message.room?.voteCounts?.[voteSide] === 1,
      `audience vote broadcast in round ${roundIndex + 1}`,
    );
    if (roundIndex === 0) {
      send(audience, { type: 'audience_vote', roundIndex, side: 2 });
      const duplicateVote = await waitFor(audience, (message) => message.type === 'error' && message.code === 'vote_already_cast', 'duplicate vote rejection');
      assert(duplicateVote.code === 'vote_already_cast', 'a spectator could vote twice in the same round');
    }
    send(engineer, { type: 'submit_action', roundIndex, component: rootCause, repairActionId: correctAction });

    const partial = await waitFor(
      auditor,
      (message) => message.type === 'room_state' && message.room?.status === 'running' &&
        message.room?.roundIndex === roundIndex && message.room?.submitted?.[engineerSide] && !message.room?.submitted?.[auditorSide],
      `hidden first submission in round ${roundIndex + 1}`,
    );
    assert(!Object.hasOwn(partial.room, 'submissions'), 'private submissions leaked to the other player');
    if (roundIndex === 0 && !externalSocketUrl) {
      const recovered = await restartRoomAndReconnect(roomCode, room.scenario.id, [first, second, audienceAccount]);
      player1 = recovered.player1;
      player2 = recovered.player2;
      audience = recovered.audience;
      engineer = engineerSide === 1 ? player1 : player2;
      auditor = auditorSide === 1 ? player1 : player2;
      const durableState = await waitFor(
        auditor,
        (message) => message.type === 'room_state' && message.room?.status === 'running' && message.room?.roundIndex === 0 && message.room?.submitted?.[engineerSide],
        'saved partial submission and vote survive process restart',
      );
      assert(durableState.room.voteCounts?.[voteSide] === 1, 'restored spectator vote count differs from the vote saved before restart');
      send(engineer, { type: 'submit_action', roundIndex, component: rootCause, repairActionId: correctAction });
      const duplicateAction = await waitFor(engineer, (message) => message.type === 'error' && message.code === 'action_already_submitted', 'persisted answer rejects a duplicate after restart');
      assert(duplicateAction.code === 'action_already_submitted', 'server accepted a second answer after restart');
      send(audience, { type: 'audience_vote', roundIndex, side: voteSide === 1 ? 2 : 1 });
      const duplicateVoteAfterRestart = await waitFor(audience, (message) => message.type === 'error' && message.code === 'vote_already_cast', 'persisted vote rejects a duplicate after restart');
      assert(duplicateVoteAfterRestart.code === 'vote_already_cast', 'server accepted a second spectator vote after restart');
    }
    send(auditor, { type: 'submit_action', roundIndex, component: rootCause });

    const nextRound = roundIndex < 5
      ? (message) => message.type === 'room_state' && message.room?.status === 'running' && message.room?.roundIndex === roundIndex + 1
      : (message) => message.type === 'room_state' && message.room?.status === 'completed' && message.room?.history?.length === 6;
    await waitFor(player1, nextRound, `round ${roundIndex + 2} resolution for player 1`);
    await waitFor(player2, nextRound, `round ${roundIndex + 2} resolution for player 2`);
  }

  assert(matchId, 'match id was not received');
  const replayResponse = await fetch(`${baseUrl}/api/matches/${matchId}/replay`, { headers: { host } });
  const replay = await replayResponse.json();
  assert(replayResponse.ok && replay.verification?.valid === true, `replay verification failed (${replayResponse.status}): ${JSON.stringify(replay)}`);
  assert(replay.replayEnvelope?.mode === 'multiplayer' && replay.replayEnvelope.schemaVersion === 1 &&
    replay.replayEnvelope.rulesVersion === 'pc-world-match-1' && replay.replayEnvelope.contentVersion === 'pc-world-content-v1' &&
    replay.replayEnvelope.payload?.result_json?.reason === 'all-rounds-resolved' && /^[a-f0-9]{64}$/.test(replay.replayEnvelope.finalFingerprint),
  'multiplayer replay response is missing its immutable v1 rules/content envelope');
  assert(replay.replay.result_json?.reason === 'all-rounds-resolved', 'completed replay has the wrong outcome');
  assert(Object.keys(replay.replay.result_json?.audienceVotes ?? {}).length === 6, 'audience votes were not persisted for every round');
  const firstPersistedAction = await pool.query(
    "SELECT sequence, command_json FROM match_commands WHERE match_id = $1 AND command_json->>'type' = 'submit_action' ORDER BY sequence LIMIT 1",
    [matchId],
  );
  assert(firstPersistedAction.rowCount === 1, 'completed replay is missing persisted player commands');
  const oldAction = firstPersistedAction.rows[0].command_json;
  const changedComponent = ['cpu', 'gpu', 'memory', 'storage', 'cooling', 'psu'].find((component) => component !== oldAction.component);
  await pool.query(
    "UPDATE match_commands SET command_json = jsonb_set(command_json, '{component}', $3::jsonb) WHERE match_id = $1 AND sequence = $2",
    [matchId, firstPersistedAction.rows[0].sequence, JSON.stringify(changedComponent)],
  );
  const tamperedActionReplayResponse = await fetch(`${baseUrl}/api/matches/${matchId}/replay`, { headers: { host } });
  assert(tamperedActionReplayResponse.status === 409, 'public replay accepted a player action that differs from its persisted command log');
  await pool.query('UPDATE match_commands SET command_json = $3::jsonb WHERE match_id = $1 AND sequence = $2', [
    matchId, firstPersistedAction.rows[0].sequence, JSON.stringify(oldAction),
  ]);

  const replaySource = (await pool.query(
    'SELECT seed, rules_version, content_version, initial_state_json, result_json FROM matches WHERE id = $1', [matchId],
  )).rows[0];
  const snapshotUsers = await pool.query('SELECT side, user_id FROM match_players WHERE match_id = $1', [matchId]);
  const userBySide = new Map(snapshotUsers.rows.map((row) => [Number(row.side), row.user_id]));
  for (const snapshot of outcomeFixtures.snapshots) {
    const resultJson = structuredClone(replaySource.result_json);
    resultJson.rounds = resultJson.rounds.slice(0, snapshot.result.rounds.length);
    resultJson.rounds.forEach((round) => { round.audienceVotes = { 1: 0, 2: 0 }; });
    resultJson.audienceVotes = {};
    resultJson.finalScores = resultJson.rounds.reduce((scores, round) => {
      scores[round.engineerSide] += round.engineer.points;
      scores[round.auditorSide] += round.auditor.points;
      return scores;
    }, { 1: 0, 2: 0 });
    resultJson.winnerSide = snapshot.result.winnerSide;
    resultJson.reason = 'forfeit';
    resultJson.finishedAt = snapshot.result.finishedAt;
    assert(resultJson.rulesVersion === replaySource.rules_version && resultJson.contentVersion === replaySource.content_version &&
      resultJson.seed === Number(replaySource.seed), `fixture ${snapshot.id} does not match the source release metadata`);
    const snapshotId = randomUUID();
    await pool.query(
      "INSERT INTO matches (id, mode, status, rules_version, content_version, seed, initial_state_json, result_json, winner_user_id, started_at, finished_at) " +
      "VALUES ($1, 'multiplayer', 'completed', $2, $3, $4, $5::jsonb, $6::jsonb, $7, now(), now())",
      [snapshotId, replaySource.rules_version, replaySource.content_version, replaySource.seed,
        JSON.stringify(replaySource.initial_state_json), JSON.stringify(resultJson), userBySide.get(resultJson.winnerSide)],
    );
    const persistedActions = resultJson.rounds.length === 0 ? { rows: [] } : await pool.query(
      "SELECT user_id, tick, command_json FROM match_commands WHERE match_id = $1 AND command_json->>'type' = 'submit_action' AND tick < $2 ORDER BY sequence",
      [matchId, resultJson.rounds.length],
    );
    assert(persistedActions.rows.length === resultJson.rounds.length * 2,
      `fixture ${snapshot.id} expected two actions per resolved round`);
    for (const [sequence, row] of persistedActions.rows.entries()) {
      await pool.query(
        'INSERT INTO match_commands (match_id, sequence, user_id, tick, command_json, accepted) VALUES ($1, $2, $3, $4, $5::jsonb, true)',
        [snapshotId, sequence, row.user_id, row.tick, JSON.stringify(row.command_json)],
      );
    }
    const historicalReplayResponse = await fetch(`${baseUrl}/api/matches/${snapshotId}/replay`, { headers: { host } });
    const historicalReplay = await historicalReplayResponse.json();
    assert(historicalReplayResponse.ok && historicalReplay.verification?.valid === true &&
      historicalReplay.replay?.result_json?.reason === 'forfeit' &&
      historicalReplay.replay?.result_json?.rounds?.length === resultJson.rounds.length &&
      historicalReplay.replayEnvelope?.finalFingerprint,
    `PostgreSQL JSONB snapshot ${snapshot.id} did not survive server re-verification: ${JSON.stringify(historicalReplay)}`);
  }

  const leaderboardResponse = await fetch(`${baseUrl}/api/leaderboards?mode=multiplayer&limit=100`, { headers: { host } });
  const leaderboard = await leaderboardResponse.json();
  assert(leaderboardResponse.ok && [first.user.nickname, second.user.nickname].every((nickname) => leaderboard.entries.some((entry) => entry.nickname === nickname)), 'verified results did not reach the public leaderboard');
  assert([first.user.nickname, second.user.nickname].every((nickname) => leaderboard.entries.some((entry) => entry.nickname === nickname && entry.replay_id === matchId)),
    'multiplayer leaderboard must link both players to the verified room replay');

  let disconnectGraceForfeit = false;
  let roundTimeoutVoid = false;
  if (!externalSocketUrl) {
    send(player1, { type: 'leave_room' });
    await waitFor(player1, (message) => message.type === 'room_left', 'player 1 leaves completed match');
    send(player2, { type: 'leave_room' });
    await waitFor(player2, (message) => message.type === 'room_left', 'player 2 leaves completed match');

    send(player1, { type: 'create_room' });
    const timeoutRoom = await waitFor(player1,
      (message) => message.type === 'room_joined' && message.roomCode !== roomCode,
      'host creates a room for the round-timeout path');
    send(player2, { type: 'join_room', roomCode: timeoutRoom.roomCode });
    await waitFor(player2, (message) => message.type === 'room_joined' && message.roomCode === timeoutRoom.roomCode, 'second player joins round-timeout room');
    send(player1, { type: 'start_match' });
    const timeoutRoomStarted = await waitFor(player1,
      (message) => message.type === 'room_state' && message.room?.roomCode === timeoutRoom.roomCode && message.room.status === 'running',
      'round-timeout room starts');
    let timeoutResult;
    try {
      timeoutResult = await waitFor(player1,
        (message) => message.type === 'room_state' && message.room?.roomCode === timeoutRoom.roomCode && message.room.status === 'void' && message.room.result?.reason === 'round-timeout',
        'two connected players time out the round without submitting',
        20_000);
    } catch (error) {
      const persistedTimeout = await pool.query('SELECT status, room_state_json, result_json FROM matches WHERE id = $1', [timeoutRoomStarted.room.matchId]);
      throw new Error(`${error instanceof Error ? error.message : String(error)}; persisted=${JSON.stringify(persistedTimeout.rows[0] ?? null)}; realtimeLogs=${managedRealtimeLogs.slice(-4000)}`);
    }
    assert(timeoutResult.room.result.winnerSide === null, 'a mutual round timeout should not award either side the win');
    const timedOutMatch = await pool.query("SELECT status, result_json->>'reason' AS reason, winner_user_id FROM matches WHERE id = $1", [timeoutResult.room.matchId]);
    assert(timedOutMatch.rows[0]?.status === 'void' && timedOutMatch.rows[0]?.reason === 'round-timeout' && timedOutMatch.rows[0]?.winner_user_id === null,
      'mutual round timeout was not persisted as a void draw');
    roundTimeoutVoid = true;

    send(player1, { type: 'leave_room' });
    await waitFor(player1, (message) => message.type === 'room_left', 'player 1 leaves timed-out match');
    send(player2, { type: 'leave_room' });
    await waitFor(player2, (message) => message.type === 'room_left', 'player 2 leaves timed-out match');

    send(player1, { type: 'create_room' });
    const disconnectRoom = await waitFor(player1,
      (message) => message.type === 'room_joined' && message.roomCode !== roomCode && message.roomCode !== timeoutRoom.roomCode,
      'host creates a room for the abrupt-disconnect path');
    send(player2, { type: 'join_room', roomCode: disconnectRoom.roomCode });
    await waitFor(player2, (message) => message.type === 'room_joined' && message.roomCode === disconnectRoom.roomCode, 'second player joins abrupt-disconnect room');
    send(player1, { type: 'start_match' });
    const disconnectRoomState = await waitFor(player1,
      (message) => message.type === 'room_state' && message.room?.roomCode === disconnectRoom.roomCode && message.room.status === 'running',
      'abrupt-disconnect room starts');
    player2.terminate();
    await waitFor(player1,
      (message) => message.type === 'room_state' && message.room?.roomCode === disconnectRoom.roomCode && message.room.players.some((player) => player.side === 2 && !player.connected),
      'abrupt disconnect is reflected in connected-player state');
    const disconnectResult = await waitFor(player1,
      (message) => message.type === 'room_state' && message.room?.roomCode === disconnectRoom.roomCode && message.room.status === 'completed' && message.room.result?.reason === 'forfeit',
      'abrupt disconnect reaches a forfeit result',
      15_000);
    assert(disconnectResult.room.result.winnerSide === 1, 'connected player did not win after the 5-second test grace period');
    const disconnectReplayResponse = await fetch(`${baseUrl}/api/matches/${disconnectRoomState.room.matchId}/replay`, { headers: { host } });
    const disconnectReplay = await disconnectReplayResponse.json();
    assert(disconnectReplayResponse.ok && disconnectReplay.verification?.valid === true && disconnectReplay.replay.result_json?.winnerSide === 1,
      `abrupt-disconnect replay did not verify (${disconnectReplayResponse.status}): ${JSON.stringify(disconnectReplay)}`);
    disconnectGraceForfeit = true;
  }

  let quickMatchPersistence = false;
  let quickMatchFirst = createSocket(first.token);
  let quickMatchSecond = createSocket(second.token);
  await Promise.all([
    connect(quickMatchFirst, 'first quick-match player'),
    connect(quickMatchSecond, 'second quick-match player'),
  ]);
  send(quickMatchFirst, { type: 'quick_match' });
  const queued = await waitFor(quickMatchFirst,
    (message) => message.type === 'room_joined' && message.quickMatch === true,
    'first player enters the quick-match queue');
  const waiting = await waitFor(quickMatchFirst,
    (message) => message.type === 'room_state' && message.room?.matchId && message.room?.roomCode === queued.roomCode &&
      message.room.status === 'waiting' && message.room.quickMatch === true && message.room.players.length === 1,
    'server persists a single-player quick-match queue entry');
  const queuedRow = await pool.query('SELECT status, room_state_json->>\'quickMatch\' AS quick_match FROM matches WHERE id = $1', [waiting.room.matchId]);
  assert(queuedRow.rows[0]?.status === 'waiting' && queuedRow.rows[0]?.quick_match === 'true', 'quick-match queue was not persisted in PostgreSQL');

  if (!externalSocketUrl) {
    await stopManagedRealtime({ crash: true });
    await startManagedRealtime();
    quickMatchFirst.close(1000, 'replace socket after persisted queue recovery');
    quickMatchFirst = createSocket(first.token);
    quickMatchSecond.close(1000, 'replace socket after realtime recovery');
    quickMatchSecond = createSocket(second.token);
    await Promise.all([
      connect(quickMatchFirst, 'queued player after realtime restart'),
      connect(quickMatchSecond, 'second player after realtime restart'),
    ]);
    send(quickMatchFirst, { type: 'join_room', roomCode: queued.roomCode });
    await waitFor(quickMatchFirst,
      (message) => message.type === 'room_state' && message.room?.roomCode === queued.roomCode &&
        message.room.status === 'waiting' && message.room.quickMatch === true && message.room.players[0]?.connected,
      'waiting quick-match room restored and host reconnected after realtime restart');
    send(quickMatchSecond, { type: 'quick_match' });
    const pairedAfterRestart = await waitFor(quickMatchSecond,
      (message) => message.type === 'room_joined' && message.roomCode === queued.roomCode && message.quickMatch === true,
      'second player joins the recovered matchmaking queue');
    assert(pairedAfterRestart.roomCode === queued.roomCode, 'recovered quick-match queue generated a different room');
    quickMatchPersistence = true;
    const pairedFirstState = await waitFor(quickMatchFirst,
      (message) => message.type === 'room_state' && message.room?.roomCode === queued.roomCode && message.room.status === 'running',
      'recovered queued match auto-starts for the first player');
    const pairedSecondState = await waitFor(quickMatchSecond,
      (message) => message.type === 'room_state' && message.room?.roomCode === queued.roomCode && message.room.status === 'running',
      'recovered queued match auto-starts for the second player');
    assert(pairedFirstState.room.matchId === pairedSecondState.room.matchId && pairedFirstState.room.quickMatch && pairedFirstState.room.players.length === 2,
      'quick matchmaking did not put both players in the same authoritative match');
    assert(queued.roomCode === pairedSecondState.room.roomCode, 'quick-match recovery changed the room code');
  } else {
    send(quickMatchSecond, { type: 'quick_match' });
    const [pairedFirstState, pairedSecondState] = await Promise.all([quickMatchFirst, quickMatchSecond].map((socket) => waitFor(
      socket,
      (message) => message.type === 'room_state' && message.room?.roomCode === queued.roomCode && message.room?.status === 'running',
      'quick match pairs two online players and auto-starts',
    )));
    assert(pairedFirstState.room.matchId === pairedSecondState.room.matchId && pairedFirstState.room.quickMatch && pairedFirstState.room.players.length === 2,
      'quick matchmaking did not put both players in the same authoritative match');
  }
  send(quickMatchFirst, { type: 'leave_room' });
  await waitFor(quickMatchFirst, (message) => message.type === 'room_left', 'first quick-match player exits the recovered match');
  send(quickMatchSecond, { type: 'leave_room' });
  await waitFor(quickMatchSecond, (message) => message.type === 'room_left', 'second quick-match player exits the recovered match');
  const pairedRow = await pool.query('SELECT status, room_state_json->>\'quickMatch\' AS quick_match FROM matches WHERE room_code = $1', [queued.roomCode]);
  assert(pairedRow.rows[0]?.status === 'completed', 'matched room result was not saved by the server');
  assert(pairedRow.rows[0]?.quick_match === 'true', 'matched room lost its matchmaking mode');

  send(quickMatchFirst, { type: 'quick_match' });
  send(quickMatchSecond, { type: 'quick_match' });
  const [concurrentJoinFirst, concurrentJoinSecond] = await Promise.all([quickMatchFirst, quickMatchSecond].map((socket) => waitFor(
    socket,
    (message) => message.type === 'room_joined' && message.quickMatch === true && message.roomCode !== queued.roomCode,
    'two simultaneous quick-match requests join the same FIFO queue',
  )));
  assert(concurrentJoinFirst.roomCode === concurrentJoinSecond.roomCode, 'simultaneous quick-match requests were split into separate rooms');
  const [concurrentStateFirst, concurrentStateSecond] = await Promise.all([quickMatchFirst, quickMatchSecond].map((socket) => waitFor(
    socket,
    (message) => message.type === 'room_state' && message.room?.roomCode === concurrentJoinFirst.roomCode && message.room?.status === 'running',
    'serialized simultaneous quick-match requests auto-start one authoritative match',
  )));
  assert(concurrentStateFirst.room.matchId === concurrentStateSecond.room.matchId && concurrentStateFirst.room.players.length === 2,
    'concurrent matchmaking did not resolve to a single two-player room');
  send(quickMatchFirst, { type: 'leave_room' });
  await waitFor(quickMatchFirst, (message) => message.type === 'room_left', 'first player leaves concurrent quick-match test');
  send(quickMatchSecond, { type: 'leave_room' });
  await waitFor(quickMatchSecond, (message) => message.type === 'room_left', 'second player leaves concurrent quick-match test');

  if (!externalSocketUrl) await assertRealtimeFailsClosedOnAuthorityLoss();
  const deletedAccount = await fetch(`${baseUrl}/api/account`, {
    method: 'DELETE',
    headers: { host, 'content-type': 'application/json', cookie: `pcw_session=${first.token}` },
    body: JSON.stringify({ password: first.password }),
  });
  assert(deletedAccount.status === 204, `test account deletion failed (${deletedAccount.status})`);
  const anonymousReplayState = await pool.query(
    `SELECT m.initial_state_json, COUNT(c.sequence)::int AS commands,
            COUNT(c.sequence) FILTER (WHERE c.user_id IS NULL)::int AS anonymized_actors
     FROM matches m LEFT JOIN match_commands c ON c.match_id = m.id WHERE m.id = $1 GROUP BY m.id`,
    [matchId],
  );
  assert(anonymousReplayState.rows[0]?.initial_state_json?.seed !== undefined, 'account deletion erased the deterministic replay seed');
  assert(anonymousReplayState.rows[0]?.commands === 18 && anonymousReplayState.rows[0]?.anonymized_actors > 0,
    'account deletion did not preserve anonymized multiplayer command evidence');
  const anonymousReplayResponse = await fetch(`${baseUrl}/api/matches/${matchId}/replay`, { headers: { host } });
  const anonymousReplay = await anonymousReplayResponse.json();
  assert(anonymousReplayResponse.ok && anonymousReplay.verification?.valid === true,
    `account deletion broke anonymized public replay (${anonymousReplayResponse.status}): ${JSON.stringify(anonymousReplay)}`);
  console.log(JSON.stringify({ passed: true, rounds: 6, spectatorVotes: 6, multiplayerJsonbSnapshots: outcomeFixtures.snapshots.length, singletonGuard: !externalSocketUrl, authorityLossFailClosed: !externalSocketUrl, concurrentRoomGuard: true, reconnect: true, disconnectGraceForfeit, roundTimeoutVoid, restartRecovery: !externalSocketUrl, restartDuplicateGuards: !externalSocketUrl, quickMatch: true, quickMatchPersistence, leaderboard: true, roomCode, matchId, replayVerified: true, tamperedCommandLogRejected: true, anonymousReplayAfterDeletion: true }));
} finally {
  try { await stopManagedRealtime(); } finally {
    try { await cleanUp(); } finally { await pool.end(); }
  }
}
