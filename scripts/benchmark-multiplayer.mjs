import { execFileSync, spawn } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { performance } from 'node:perf_hooks';
import pg from 'pg';
import WebSocket from 'ws';

// This benchmark writes synthetic accounts and matches. The isolated Compose
// wrapper supplies a disposable database and removes the entire project.
const dbUrl = new URL(process.env.DATABASE_URL ?? 'postgresql://invalid');
if (process.env.PCWORLD_ISOLATED_LOAD !== '1' || dbUrl.hostname !== 'db' ||
    dbUrl.pathname !== '/pcworld' || !['postgres:', 'postgresql:'].includes(dbUrl.protocol)) {
  throw new Error('Run only through e2e-multiplayer-isolated.ps1 -LoadBenchmark');
}

const levels = [2, 8, 16];
const timeoutMs = 30_000;
// Local smoke thresholds for regression detection, not production service levels.
const localBudgets = { actionP95Ms: 500, roundP95Ms: 1500 };
const soakConfig = { durationMs: 30_000, concurrentMatches: 8, maxMatches: 240, intervalMs: 1000 };
const origin = 'http://localhost:5175';
const roots = {
  'cpu-gpu-wait': 'cpu', 'memory-paging': 'memory', 'disk-full': 'storage',
  'thermal-throttle': 'cooling', 'psu-limit': 'psu', 'vram-pressure': 'gpu',
};
const pool = new pg.Pool({ connectionString: dbUrl.href, max: 4 });
const samples = { connect: [], create: [], join: [], start: [], action: [], round: [], match: [] };
const sockets = new Set();
const stages = [];
const failures = [];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
function assert(condition, message) { if (!condition) throw new Error(message); }
function measure(kind, start) { samples[kind].push(performance.now() - start); }
function stats(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const at = (p) => sorted.length ? Number(sorted[Math.ceil(p * sorted.length) - 1].toFixed(2)) : null;
  return { count: sorted.length, p50Ms: at(0.5), p95Ms: at(0.95), p99Ms: at(0.99), maxMs: at(1) };
}

async function freePort() {
  const server = createServer();
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const port = server.address().port;
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  return port;
}

async function seedUsers(count) {
  const users = [];
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (let index = 0; index < count; index += 1) {
      const id = randomUUID();
      const token = randomBytes(32).toString('base64url');
      const hash = createHash('sha256').update(token).digest('hex');
      await client.query('INSERT INTO users (id, email, password_hash, email_verified_at) VALUES ($1, $2, $3, now())',
        [id, `load-${id}@example.test`, 'disabled-load-fixture']);
      await client.query('INSERT INTO player_profiles (user_id, nickname) VALUES ($1, $2)', [id, `Load ${index}`]);
      await client.query("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')", [hash, id]);
      users.push({ id, token });
    }
    await client.query('COMMIT');
    return users;
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}

function clientFor(token, port) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/realtime`, {
    headers: { Origin: origin, Cookie: `pcw_session=${token}`, Host: 'localhost:5175' },
  });
  sockets.add(ws);
  const messages = [];
  const waiters = new Set();
  let closed = null;
  const fail = (error) => {
    closed = error;
    for (const waiter of waiters) { clearTimeout(waiter.timer); waiter.reject(error); }
    waiters.clear();
  };
  ws.on('error', fail);
  ws.on('close', (code) => { sockets.delete(ws); fail(new Error(`socket closed (${code})`)); });
  ws.on('message', (raw) => {
    let message;
    try { message = JSON.parse(raw.toString()); } catch { fail(new Error('invalid socket JSON')); return; }
    messages.push(message);
    for (const waiter of [...waiters]) {
      if (message.type !== 'error' && !waiter.predicate(message)) continue;
      waiters.delete(waiter);
      clearTimeout(waiter.timer);
      if (message.type === 'error') waiter.reject(new Error(`server rejected command: ${message.code}`));
      else waiter.resolve(message);
    }
  });
  return {
    ws,
    cursor: () => messages.length,
    send(message) { assert(ws.readyState === WebSocket.OPEN, 'socket not open'); ws.send(JSON.stringify(message)); },
    wait(predicate, from = 0) {
      const found = messages.slice(from).find((message) => message.type === 'error' || predicate(message));
      if (found?.type === 'error') return Promise.reject(new Error(`server rejected command: ${found.code}`));
      if (found) return Promise.resolve(found);
      if (closed) return Promise.reject(closed);
      return new Promise((resolve, reject) => {
        const waiter = { predicate, resolve, reject, timer: null };
        waiter.timer = setTimeout(() => { waiters.delete(waiter); reject(new Error('socket response timeout')); }, timeoutMs);
        waiters.add(waiter);
      });
    },
  };
}

async function playPair(first, second, port) {
  const started = performance.now();
  const pair = [clientFor(first.token, port), clientFor(second.token, port)];
  try {
    await Promise.all(pair.map((client) => client.wait((message) => message.type === 'connected')));
    measure('connect', started);
    let mark = performance.now();
    let cursor = pair[0].cursor();
    pair[0].send({ type: 'create_room' });
    const joined = await pair[0].wait((message) => message.type === 'room_joined', cursor);
    measure('create', mark);
    mark = performance.now();
    cursor = pair[1].cursor();
    pair[1].send({ type: 'join_room', roomCode: joined.roomCode });
    await pair[1].wait((message) => message.type === 'room_joined' && message.roomCode === joined.roomCode, cursor);
    measure('join', mark);
    mark = performance.now();
    const cursors = pair.map((client) => client.cursor());
    pair[0].send({ type: 'start_match' });
    let states = await Promise.all(pair.map((client, index) => client.wait(
      (message) => message.type === 'room_state' && message.room?.status === 'running' && message.room?.roundIndex === 0, cursors[index])));
    measure('start', mark);
    const matchId = states[0].room.matchId;
    assert(matchId && states[1].room.matchId === matchId, 'players entered different matches');
    for (let roundIndex = 0; roundIndex < 6; roundIndex += 1) {
      const roundStart = performance.now();
      const engineerIndex = roundIndex % 2;
      const auditorIndex = 1 - engineerIndex;
      const room = states[engineerIndex].room;
      const component = roots[room.scenario?.id];
      const repairActionId = room.scenario?.actionOptions?.[0]?.id;
      assert(component && repairActionId, 'unknown scenario or missing engineer action');
      let from = pair[auditorIndex].cursor();
      mark = performance.now();
      pair[engineerIndex].send({ type: 'submit_action', roundIndex, component, repairActionId });
      await pair[auditorIndex].wait((message) => message.type === 'room_state' && message.room?.roundIndex === roundIndex &&
        message.room?.submitted?.[engineerIndex + 1] && !message.room?.submitted?.[auditorIndex + 1], from);
      measure('action', mark);
      const next = pair.map((client) => client.cursor());
      mark = performance.now();
      pair[auditorIndex].send({ type: 'submit_action', roundIndex, component });
      states = await Promise.all(pair.map((client, index) => client.wait((message) => message.type === 'room_state' &&
        (roundIndex === 5 ? message.room?.status === 'completed' && message.room?.history?.length === 6 :
          message.room?.status === 'running' && message.room?.roundIndex === roundIndex + 1), next[index])));
      measure('action', mark);
      measure('round', roundStart);
    }
    const persisted = await pool.query("SELECT status, result_json FROM matches WHERE id = $1", [matchId]);
    assert(persisted.rows[0]?.status === 'completed' && persisted.rows[0]?.result_json?.rounds?.length === 6,
      'completed match was not durably stored');
    measure('match', started);
    return matchId;
  } finally {
    for (const client of pair) if (client.ws.readyState === WebSocket.OPEN) client.ws.close(1000, 'benchmark complete');
  }
}

async function verifyRateLimits(token, port) {
  const loginStatuses = [];
  for (let attempt = 0; attempt < 9; attempt += 1) {
    const response = await fetch('http://api:3000/api/auth/login', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(5000),
    });
    loginStatuses.push(response.status);
    await response.arrayBuffer();
  }
  assert(loginStatuses.slice(0, 8).every((status) => status >= 400 && status < 429) && loginStatuses[8] === 429,
    'login route rate limit did not reject the ninth invalid request');
  const statuses = [];
  for (let batch = 0; batch < 13; batch += 1) {
    const responses = await Promise.all(Array.from({ length: 10 }, () =>
      fetch('http://api:3000/health', { signal: AbortSignal.timeout(5000) })));
    for (const response of responses) { statuses.push(response.status); await response.arrayBuffer(); }
  }
  assert(statuses.includes(429) && statuses.every((status) => status === 200 || status === 429),
    'HTTP rate limiter did not reject the bounded request burst');
  const socket = new WebSocket(`ws://127.0.0.1:${port}/realtime`, {
    headers: { Origin: origin, Cookie: `pcw_session=${token}`, Host: 'localhost:5175' },
  });
  sockets.add(socket);
  const closeCode = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => { socket.terminate(); reject(new Error('WebSocket rate-limit test timed out')); }, 5000);
    socket.once('error', (error) => { clearTimeout(timer); reject(error); });
    socket.once('message', () => {
      for (let index = 0; index < 41; index += 1) socket.send('{"type":"invalid"}');
    });
    socket.once('close', (code) => { clearTimeout(timer); resolve(code); });
  });
  sockets.delete(socket);
  assert(closeCode === 1008, `expected WebSocket policy close 1008, received ${closeCode}`);
  return { loginStatuses, httpRequests: statuses.length, httpAccepted: statuses.filter((status) => status === 200).length,
    httpRejected429: statuses.filter((status) => status === 429).length, webSocketMessages: 41, webSocketCloseCode: closeCode };
}

async function resourceMonitor(pid) {
  const ticksPerSecond = Number(execFileSync('getconf', ['CLK_TCK'], { encoding: 'utf8' }).trim());
  assert(ticksPerSecond > 0, 'cannot determine Linux clock tick frequency');
  const databaseSize = async () => Number((await pool.query('SELECT pg_database_size(current_database()) AS bytes')).rows[0].bytes);
  const initialDatabaseBytes = await databaseSize();
  let peakRssKiB = 0;
  let peakDatabaseConnections = 0;
  let peakActiveDatabaseConnections = 0;
  let firstTicks = null;
  let lastTicks = null;
  let count = 0;
  const errors = [];
  async function sample() {
    try {
      const [stat, status, result] = await Promise.all([
        readFile(`/proc/${pid}/stat`, 'utf8'), readFile(`/proc/${pid}/status`, 'utf8'),
        pool.query("SELECT count(*)::int AS total, count(*) FILTER (WHERE state = 'active')::int AS active FROM pg_stat_activity WHERE datname = current_database()"),
      ]);
      const fields = stat.slice(stat.lastIndexOf(')') + 2).trim().split(/\s+/);
      const ticks = Number(fields[11]) + Number(fields[12]);
      const rss = Number(status.match(/^VmRSS:\s+(\d+)\s+kB/m)?.[1] ?? 0);
      firstTicks ??= ticks;
      lastTicks = ticks;
      peakRssKiB = Math.max(peakRssKiB, rss);
      peakDatabaseConnections = Math.max(peakDatabaseConnections, result.rows[0].total);
      peakActiveDatabaseConnections = Math.max(peakActiveDatabaseConnections, result.rows[0].active);
      count += 1;
    } catch (error) { errors.push(error.message); }
  }
  await sample();
  let pending = Promise.resolve();
  let busy = false;
  const timer = setInterval(() => {
    if (busy) return;
    busy = true;
    pending = sample().finally(() => { busy = false; });
  }, 500);
  return async () => {
    clearInterval(timer);
    await pending;
    await sample();
    const finalDatabaseBytes = await databaseSize();
    return { sampleIntervalMs: 500, samples: count, realtimePeakRssKiB: peakRssKiB,
      realtimeCpuSeconds: firstTicks === null ? null : Number(((lastTicks - firstTicks) / ticksPerSecond).toFixed(3)),
      peakDatabaseConnections, peakActiveDatabaseConnections, initialDatabaseBytes, finalDatabaseBytes,
      databaseGrowthBytes: finalDatabaseBytes - initialDatabaseBytes, errors,
      scope: 'realtime process and isolated database during bursts and optional soak; database size includes indexes and storage allocation' };
  };
}

async function runSoak(users, port) {
  const start = performance.now();
  const offsets = Object.fromEntries(Object.entries(samples).map(([key, values]) => [key, values.length]));
  let completed = 0;
  let attempted = 0;
  const errors = [];
  while (performance.now() - start < soakConfig.durationMs && attempted < soakConfig.maxMatches) {
    const waveStart = performance.now();
    const count = Math.min(soakConfig.concurrentMatches, soakConfig.maxMatches - attempted);
    const results = await Promise.allSettled(Array.from({ length: count }, (_, index) =>
      playPair(users[index * 2], users[index * 2 + 1], port)));
    attempted += count;
    completed += results.filter((result) => result.status === 'fulfilled').length;
    errors.push(...results.filter((result) => result.status === 'rejected').map((result) => result.reason.message));
    if (errors.length) break;
    await sleep(Math.max(0, Math.min(soakConfig.intervalMs - (performance.now() - waveStart),
      soakConfig.durationMs - (performance.now() - start))));
  }
  const latency = Object.fromEntries(Object.entries(samples).map(([key, values]) => [key, stats(values.slice(offsets[key]))]));
  const budgetPassed = latency.action.p95Ms !== null && latency.action.p95Ms <= localBudgets.actionP95Ms &&
    latency.round.p95Ms !== null && latency.round.p95Ms <= localBudgets.roundP95Ms;
  return { ...soakConfig, elapsedMs: Number((performance.now() - start).toFixed(2)), attempted, completed,
    failed: attempted - completed, budgetPassed, latency, errors };
}

let child;
let logs = '';
try {
  const users = await seedUsers(levels.reduce((sum, count) => sum + count * 2, 0));
  const port = await freePort();
  child = spawn(process.execPath, ['apps/realtime/server.mjs'], {
    env: { ...process.env, NODE_ENV: 'test', PORT: String(port), WEB_ORIGIN: origin, WEB_ORIGINS: origin,
      REQUIRE_VERIFIED_EMAIL: 'false', PCWORLD_TEST_ROUND_LIMIT_MS: '120000' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (chunk) => { logs = (logs + chunk).slice(-6000); });
  let ready = false;
  for (let attempt = 0; attempt < 150 && child.exitCode === null; attempt += 1) {
    try { ready = (await fetch(`http://127.0.0.1:${port}/health`, { signal: AbortSignal.timeout(500) })).ok; } catch { /* starting */ }
    if (ready) break;
    await sleep(100);
  }
  assert(ready, `realtime did not start: ${logs.slice(-1500)}`);
  const stopMonitor = await resourceMonitor(child.pid);
  let offset = 0;
  for (const count of levels) {
    const start = performance.now();
    const sampleOffsets = Object.fromEntries(Object.entries(samples).map(([key, values]) => [key, values.length]));
    const results = await Promise.allSettled(Array.from({ length: count }, (_, index) =>
      playPair(users[offset + index * 2], users[offset + index * 2 + 1], port)));
    offset += count * 2;
    const rejected = results.filter((result) => result.status === 'rejected');
    failures.push(...rejected.map((result) => ({ concurrentMatches: count, reason: result.reason.message })));
    const ids = results.filter((result) => result.status === 'fulfilled').map((result) => result.value);
    assert(new Set(ids).size === ids.length, 'duplicate match IDs');
    const latency = Object.fromEntries(Object.entries(samples).map(([key, values]) => [key, stats(values.slice(sampleOffsets[key]))]));
    const budgetPassed = latency.action.p95Ms !== null && latency.action.p95Ms <= localBudgets.actionP95Ms &&
      latency.round.p95Ms !== null && latency.round.p95Ms <= localBudgets.roundP95Ms;
    if (!budgetPassed) failures.push({ concurrentMatches: count, reason: 'local latency smoke budget exceeded' });
    stages.push({ concurrentMatches: count, completed: ids.length, failed: rejected.length,
      elapsedMs: Number((performance.now() - start).toFixed(2)), budgetPassed, latency });
  }
  const soak = process.env.PCWORLD_LOAD_SOAK === '1' ? await runSoak(users, port) : null;
  if (soak && (soak.failed || !soak.budgetPassed)) failures.push({ reason: 'soak failed or exceeded local budget', details: soak.errors });
  const resources = await stopMonitor();
  if (resources.errors.length) failures.push({ reason: 'resource sampling failed', details: resources.errors });
  const rateLimits = await verifyRateLimits(users[0].token, port);
  const report = { benchmark: 'isolated-multiplayer-v1', timestamp: new Date().toISOString(),
    environment: { node: process.version, platform: process.platform, arch: process.arch, database: 'disposable Compose PostgreSQL',
      transport: 'container loopback WebSocket', syntheticAccounts: users.length, realtimeInstances: 1 },
    methodology: { roundsPerMatch: 6, levels, responseTimeoutMs: timeoutMs, percentile: 'nearest rank', localBudgets,
      loadShape: 'one burst per level, no player think time',
      excludes: ['internet latency', 'registration and password hashing', 'production infrastructure costs'] },
    stages, soak, resources, rateLimits, latency: Object.fromEntries(Object.entries(samples).map(([key, values]) => [key, stats(values)])), failures };
  console.log(`PCWORLD_MULTIPLAYER_BENCHMARK ${JSON.stringify(report)}`);
  if (failures.length) process.exitCode = 1;
} finally {
  for (const ws of sockets) ws.terminate();
  if (child && child.exitCode === null) {
    child.kill('SIGTERM');
    for (let attempt = 0; attempt < 50 && child.exitCode === null; attempt += 1) await sleep(100);
    if (child.exitCode === null) child.kill('SIGKILL');
  }
  await pool.end();
}
