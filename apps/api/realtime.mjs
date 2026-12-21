import { createHash, randomInt } from 'node:crypto';
import { WebSocketServer, WebSocket } from 'ws';
import { z } from 'zod';

const MATCH_RULES_V1 = 'pc-world-match-1';
const MATCH_CONTENT_V1 = 'pc-world-content-v1';
const RULES_VERSION = MATCH_RULES_V1;
const CONTENT_VERSION = MATCH_CONTENT_V1;
const REQUIRE_VERIFIED_EMAIL = process.env.NODE_ENV === 'production' || process.env.REQUIRE_VERIFIED_EMAIL === 'true';
const SOCKET_PATH = '/realtime';
const PLAYER_GRACE_MS = process.env.NODE_ENV === 'test'
  ? Math.max(1, Number(process.env.PCWORLD_TEST_PLAYER_GRACE_MS) || 30_000)
  : 30_000;
const ROUND_LIMIT_MS = process.env.NODE_ENV === 'test'
  ? Math.max(1, Number(process.env.PCWORLD_TEST_ROUND_LIMIT_MS) || 90_000)
  : 90_000;
const ROOM_WAIT_MS = 10 * 60_000;
const SPECTATOR_LIMIT = 20;
const ROOM_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const componentChoices = [
  { id: 'cpu', label: 'CPU' }, { id: 'gpu', label: 'GPU' }, { id: 'memory', label: '内存' },
  { id: 'storage', label: '存储' }, { id: 'cooling', label: '散热' }, { id: 'psu', label: '电源' },
];
const componentIds = new Set(componentChoices.map((choice) => choice.id));

// Immutable v1 scenario catalog: add a new version when these scenarios or
// scoring rules change; persisted replays continue to use this snapshot.
const scenarioTemplatesV1 = [
  {
    id: 'cpu-gpu-wait', title: '高端显卡为何在空等？',
    clue: '游戏帧率不稳，CPU 占用接近满载，GPU 使用率只有六成；温度与供电正常。',
    rootCause: 'cpu', correctActionId: 'match-cpu-capacity',
    actionOptions: [
      { id: 'match-cpu-capacity', label: '检查 CPU 能力与游戏提交负载是否匹配' },
      { id: 'replace-gpu', label: '直接更换更高档 GPU' },
      { id: 'increase-refresh', label: '强制提高显示器刷新率' },
    ],
  },
  {
    id: 'memory-paging', title: '应用切换时为何停顿？',
    clue: '工作集超过物理内存容量，内存占用持续满载，存储活动随切换任务显著上升。',
    rootCause: 'memory', correctActionId: 'reduce-memory-pressure',
    actionOptions: [
      { id: 'reduce-memory-pressure', label: '减少并发工作集或扩充兼容内存容量' },
      { id: 'replace-storage', label: '只更换更快的系统盘' },
      { id: 'lower-display-refresh', label: '降低显示器刷新率' },
    ],
  },
  {
    id: 'disk-full', title: '保存失败，内存也像故障？',
    clue: '系统盘只剩不到 1 GB；保存请求失败，同时分页写入等待，内存样症状随之出现。',
    rootCause: 'storage', correctActionId: 'restore-storage-space',
    actionOptions: [
      { id: 'restore-storage-space', label: '安全释放系统盘空间并复测分页与保存' },
      { id: 'replace-memory', label: '只更换内存条' },
      { id: 'increase-gpu', label: '提高 GPU 算力' },
    ],
  },
  {
    id: 'thermal-throttle', title: '负载升高后速度持续下降',
    clue: 'CPU 温度越过保护阈值，时钟频率下降；机箱风道堵塞，功率余量仍然充足。',
    rootCause: 'cooling', correctActionId: 'restore-airflow',
    actionOptions: [
      { id: 'restore-airflow', label: '清理散热通道并恢复有效风扇曲线' },
      { id: 'replace-psu', label: '只提高电源额定功率' },
      { id: 'replace-gpu', label: '只升级显卡' },
    ],
  },
  {
    id: 'psu-limit', title: 'CPU 和 GPU 同时受到限制',
    clue: 'CPU 与 GPU 负载同时升高时，功率限制信号一起出现；温度正常，电源余量不足。',
    rootCause: 'psu', correctActionId: 'restore-power-headroom',
    actionOptions: [
      { id: 'restore-power-headroom', label: '验证供电接口与整机余量，换用兼容电源' },
      { id: 'replace-cooling', label: '只更换 CPU 散热器' },
      { id: 'reduce-memory', label: '减少一半系统内存' },
    ],
  },
  {
    id: 'vram-pressure', title: '高纹理场景出现间歇卡顿',
    clue: '纹理工作集超过显存容量，系统内存压力随显存占用上升，磁盘分页也在增加。',
    rootCause: 'gpu', correctActionId: 'reduce-vram-workload',
    actionOptions: [
      { id: 'reduce-vram-workload', label: '降低纹理工作集或选择显存容量合适的 GPU' },
      { id: 'replace-psu', label: '只提高电源额定功率' },
      { id: 'increase-refresh', label: '提高显示器刷新率' },
    ],
  },
];

const clientMessageSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('quick_match') }).strict(),
  z.object({ type: z.literal('create_room') }).strict(),
  z.object({ type: z.literal('join_room'), roomCode: z.string().regex(/^[2-9A-HJ-NP-Z]{6}$/) }).strict(),
  z.object({ type: z.literal('watch_room'), roomCode: z.string().regex(/^[2-9A-HJ-NP-Z]{6}$/) }).strict(),
  z.object({ type: z.literal('start_match') }).strict(),
  z.object({ type: z.literal('submit_action'), roundIndex: z.number().int().min(0).max(19), component: z.string().min(1).max(24), repairActionId: z.string().min(1).max(64).optional() }).strict(),
  z.object({ type: z.literal('audience_vote'), roundIndex: z.number().int().min(0).max(19), side: z.union([z.literal(1), z.literal(2)]) }).strict(),
  z.object({ type: z.literal('leave_room') }).strict(),
]);

function sha256(value) {
  return createHash('sha256').update(value).digest('hex');
}

function sessionToken(request) {
  const authorization = request.headers.authorization;
  if (typeof authorization === 'string' && authorization.startsWith('Bearer ')) return authorization.slice(7).trim();
  const cookieHeader = request.headers.cookie;
  if (typeof cookieHeader !== 'string') return '';
  const cookie = cookieHeader.split(';').map((part) => part.trim()).find((part) => part.startsWith('pcw_session='));
  if (!cookie) return '';
  try { return decodeURIComponent(cookie.slice('pcw_session='.length)); } catch { return ''; }
}

async function authenticateUpgrade(request, pool) {
  const token = sessionToken(request);
  if (token.length < 32 || token.length > 128) return null;
  const result = await pool.query(
    'SELECT u.id, p.nickname ' +
    'FROM sessions s JOIN users u ON u.id = s.user_id JOIN player_profiles p ON p.user_id = u.id ' +
    "WHERE s.token_hash = $1 AND s.expires_at > now() AND u.status = 'active' AND ($2::boolean = false OR u.email_verified_at IS NOT NULL)",
    [sha256(token), REQUIRE_VERIFIED_EMAIL],
  );
  return result.rows[0] ? { ...result.rows[0], sessionHash: sha256(token) } : null;
}

function newRoomCode() {
  return Array.from({ length: 6 }, () => ROOM_ALPHABET[randomInt(ROOM_ALPHABET.length)]).join('');
}

function shuffleScenarios(seed, templates = scenarioTemplatesV1) {
  const result = templates.map((scenario) => ({ ...scenario, actionOptions: scenario.actionOptions.map((action) => ({ ...action })) }));
  let state = seed >>> 0;
  for (let index = result.length - 1; index > 0; index -= 1) {
    state = (Math.imul(state ^ (state >>> 15), 1 | state) + 0x6d2b79f5) >>> 0;
    const target = state % (index + 1);
    [result[index], result[target]] = [result[target], result[index]];
  }
  return result;
}

function verifyMatchReplayV1(result, templates) {
  if (!result || result.rulesVersion !== MATCH_RULES_V1 || !['all-rounds-resolved', 'forfeit'].includes(result.reason)) return false;
  if (!Number.isInteger(result.seed) || !Array.isArray(result.scenarioIds) || !Array.isArray(result.rounds)) return false;
  const scenarios = shuffleScenarios(result.seed, templates);
  if (result.scenarioIds.length !== scenarios.length || result.rounds.length > scenarios.length) return false;
  if (result.reason === 'all-rounds-resolved' && result.rounds.length !== scenarios.length) return false;
  if (result.reason === 'forfeit' && result.winnerSide !== 1 && result.winnerSide !== 2) return false;
  if (!scenarios.every((scenario, index) => result.scenarioIds[index] === scenario.id)) return false;
  const scores = { 1: 0, 2: 0 };
  for (let index = 0; index < result.rounds.length; index += 1) {
    const scenario = scenarios[index];
    const round = result.rounds[index];
    if (!round || round.roundIndex !== index || round.scenarioId !== scenario.id) return false;
    const engineerSide = index % 2 === 0 ? 1 : 2;
    const auditorSide = engineerSide === 1 ? 2 : 1;
    if (round.engineerSide !== engineerSide || round.auditorSide !== auditorSide || round.rootCause !== scenario.rootCause) return false;
    if (!componentIds.has(round.engineer?.component) || !componentIds.has(round.auditor?.component)) return false;
    const engineerCauseCorrect = round.engineer.component === scenario.rootCause;
    if (!scenario.actionOptions.some((action) => action.id === round.engineer.repairActionId)) return false;
    const engineerTreatmentCorrect = engineerCauseCorrect && round.engineer.repairActionId === scenario.correctActionId;
    const auditorCauseCorrect = round.auditor.component === scenario.rootCause;
    const engineerPoints = engineerCauseCorrect ? 70 + (engineerTreatmentCorrect ? 30 : 0) : 0;
    const auditorPoints = auditorCauseCorrect ? 100 : 0;
    if (
      round.correctActionId !== scenario.correctActionId ||
      round.engineer.causeCorrect !== engineerCauseCorrect ||
      round.engineer.treatmentCorrect !== engineerTreatmentCorrect ||
      round.engineer.points !== engineerPoints ||
      round.auditor.causeCorrect !== auditorCauseCorrect ||
      round.auditor.points !== auditorPoints
    ) return false;
    scores[engineerSide] += engineerPoints;
    scores[auditorSide] += auditorPoints;
  }
  if (
    !result.finalScores ||
    result.finalScores[1] !== scores[1] ||
    result.finalScores[2] !== scores[2]
  ) return false;
  if (result.reason === 'forfeit') return true;
  const winnerSide = scores[1] === scores[2] ? null : scores[1] > scores[2] ? 1 : 2;
  return result.winnerSide === winnerSide;
}

const matchReplayCatalogs = new Map([
  [MATCH_RULES_V1, new Map([[MATCH_CONTENT_V1, scenarioTemplatesV1]])],
]);
const matchReplayRules = new Map([
  [MATCH_RULES_V1, verifyMatchReplayV1],
]);

/** Select frozen rules/content for old ranked multiplayer match verification. */
export function verifyMatchReplay(result) {
  if (!result || typeof result !== 'object' || Array.isArray(result)) return false;
  const templates = matchReplayCatalogs.get(result.rulesVersion)?.get(result.contentVersion);
  const verifier = matchReplayRules.get(result.rulesVersion);
  return Boolean(templates && verifier?.(result, templates));
}

/** Return a defensive copy of an archived deterministic scenario order. */
export function getMatchReplayScenarios(seed, rulesVersion, contentVersion) {
  const templates = matchReplayCatalogs.get(rulesVersion)?.get(contentVersion);
  if (!Number.isInteger(seed) || !templates) return null;
  return shuffleScenarios(seed, templates);
}

function createRoomObject({ id, roomCode, seed, host, quickMatch = false, scenarios = shuffleScenarios(seed) }) {
  return {
    id, roomCode, seed, status: 'waiting', hostUserId: host.userId, quickMatch,
    players: {
      1: { userId: host.userId, nickname: host.nickname, side: 1, connected: true, ws: null },
      2: null,
    },
    spectators: new Map(), scenarios, roundIndex: 0, roundDeadlineAt: null,
    submissions: { 1: null, 2: null }, scores: { 1: 0, 2: 0 }, history: [],
    lastRoundResult: null, voteCounts: {}, commandSequence: 0, winnerSide: null,
    finalReason: null, finalResult: null, createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + ROOM_WAIT_MS).toISOString(), finalized: false,
    queue: Promise.resolve(),
  };
}

function persistenceState(room) {
  return {
    realtimeVersion: 1, roomCode: room.roomCode, seed: room.seed, status: room.status, quickMatch: room.quickMatch,
    hostUserId: room.hostUserId,
    players: {
      1: room.players[1] ? { userId: room.players[1].userId, nickname: room.players[1].nickname, side: 1 } : null,
      2: room.players[2] ? { userId: room.players[2].userId, nickname: room.players[2].nickname, side: 2 } : null,
    },
    scenarioIds: room.scenarios.map((scenario) => scenario.id), roundIndex: room.roundIndex,
    roundDeadlineAt: room.roundDeadlineAt, submissions: room.submissions, scores: room.scores,
    history: room.history, lastRoundResult: room.lastRoundResult, voteCounts: room.voteCounts,
    commandSequence: room.commandSequence, winnerSide: room.winnerSide,
    finalReason: room.finalReason, finalResult: room.finalResult,
    createdAt: room.createdAt, expiresAt: room.expiresAt,
  };
}

function restoreRoom(row) {
  const saved = row.room_state_json;
  if (!saved || saved.realtimeVersion !== 1 || !Array.isArray(saved.scenarioIds)) return null;
  const scenarioById = new Map(scenarioTemplatesV1.map((scenario) => [scenario.id, scenario]));
  const scenarios = saved.scenarioIds.map((id) => scenarioById.get(id)).filter(Boolean);
  if (scenarios.length !== scenarioTemplatesV1.length) return null;
  const players = { 1: null, 2: null };
  for (const side of [1, 2]) {
    const player = saved.players?.[side];
    if (player && typeof player.userId === 'string' && typeof player.nickname === 'string') {
      players[side] = { userId: player.userId, nickname: player.nickname, side, connected: false, ws: null };
    }
  }
  if (!players[1]) return null;
  return {
    id: row.id, roomCode: row.room_code, seed: Number(row.seed), status: saved.status,
    hostUserId: saved.hostUserId, quickMatch: saved.quickMatch === true, players, spectators: new Map(), scenarios,
    roundIndex: Number(saved.roundIndex) || 0, roundDeadlineAt: saved.roundDeadlineAt ?? null,
    submissions: saved.submissions ?? { 1: null, 2: null }, scores: saved.scores ?? { 1: 0, 2: 0 },
    history: Array.isArray(saved.history) ? saved.history : [], lastRoundResult: saved.lastRoundResult ?? null,
    voteCounts: saved.voteCounts ?? {}, commandSequence: Number(saved.commandSequence) || 0,
    winnerSide: saved.winnerSide ?? null, finalReason: saved.finalReason ?? null,
    finalResult: saved.finalResult ?? null, createdAt: saved.createdAt ?? row.created_at,
    expiresAt: saved.expiresAt ?? row.expires_at, finalized: ['completed', 'void'].includes(saved.status),
    queue: Promise.resolve(),
  };
}

function send(ws, message) {
  if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message));
}

function serializeRoomState(room, viewerUserId, viewerRole) {
  const side = room.players[1]?.userId === viewerUserId ? 1 : room.players[2]?.userId === viewerUserId ? 2 : null;
  const engineerSide = room.roundIndex % 2 === 0 ? 1 : 2;
  const current = room.status === 'running' ? room.scenarios[room.roundIndex] : null;
  const voteCounts = room.voteCounts[String(room.roundIndex)] ?? { 1: 0, 2: 0 };
  return {
    roomCode: room.roomCode, matchId: room.id, status: room.status, role: viewerRole, side,
    host: viewerUserId === room.hostUserId,
    quickMatch: room.quickMatch,
    players: [room.players[1], room.players[2]].filter(Boolean).map((player) => ({
      side: player.side, nickname: player.nickname, connected: player.connected,
    })),
    spectatorCount: room.spectators.size, rulesVersion: RULES_VERSION,
    totalRounds: room.scenarios.length, roundIndex: room.roundIndex,
    roundDeadlineAt: room.roundDeadlineAt, scores: room.scores,
    submitted: { 1: Boolean(room.submissions[1]), 2: Boolean(room.submissions[2]) },
    currentRole: side ? (side === engineerSide ? 'engineer' : 'auditor') : 'spectator',
    scenario: current ? {
      id: current.id, title: current.title, clue: current.clue, choices: componentChoices,
      actionOptions: side === engineerSide ? current.actionOptions : [],
    } : null,
    voteCounts, lastRoundResult: room.lastRoundResult, history: room.history, result: room.finalResult,
  };
}

function broadcastRoom(room) {
  for (const side of [1, 2]) {
    const player = room.players[side];
    if (player?.ws) send(player.ws, { type: 'room_state', room: serializeRoomState(room, player.userId, 'player') });
  }
  for (const spectator of room.spectators.values()) {
    send(spectator.ws, { type: 'room_state', room: serializeRoomState(room, spectator.userId, 'spectator') });
  }
}

function roomResult(room) {
  return {
    rulesVersion: RULES_VERSION,
    contentVersion: CONTENT_VERSION,
    seed: room.seed,
    scenarioIds: room.scenarios.map((scenario) => scenario.id),
    rounds: room.history,
    audienceVotes: room.voteCounts,
    finalScores: room.scores,
    winnerSide: room.winnerSide,
    reason: room.finalReason,
    finishedAt: new Date().toISOString(),
  };
}

async function persistRoom(room, pool, options = {}) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    if (options.joinPlayer) {
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [options.joinPlayer.userId]);
      const activeMatch = await client.query(
        "SELECT 1 FROM match_players mp JOIN matches m ON m.id = mp.match_id WHERE mp.user_id = $1 AND m.status IN ('waiting', 'running') LIMIT 1",
        [options.joinPlayer.userId],
      );
      if (activeMatch.rowCount) throw new Error('already_in_match');
      await client.query(
        'INSERT INTO match_players (match_id, user_id, side) VALUES ($1, $2, $3)',
        [room.id, options.joinPlayer.userId, options.joinPlayer.side],
      );
    }
    if (options.command) {
      await client.query(
        'INSERT INTO match_commands (match_id, sequence, user_id, tick, command_json, accepted) VALUES ($1, $2, $3, $4, $5::jsonb, true)',
        [room.id, options.command.sequence, options.command.userId, options.command.tick, JSON.stringify(options.command.payload)],
      );
    }
    if (options.vote) {
      const insertedVote = await client.query(
        'INSERT INTO audience_votes (match_id, round_index, user_id, side) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING RETURNING user_id',
        [room.id, options.vote.roundIndex, options.vote.userId, options.vote.side],
      );
      if (!insertedVote.rowCount) throw new Error('audience_vote_already_cast');
    }
    const terminal = ['completed', 'void', 'abandoned'].includes(room.status);
    const finalResult = terminal ? room.finalResult ?? roomResult(room) : null;
    await client.query(
      'UPDATE matches SET status = $2, room_state_json = $3::jsonb, expires_at = $4, ' +
      'winner_user_id = $5, result_json = CASE WHEN $6 THEN $7::jsonb ELSE result_json END, ' +
      'finished_at = CASE WHEN $6 THEN now() ELSE finished_at END WHERE id = $1',
      [
        room.id,
        room.status,
        JSON.stringify(persistenceState(room)),
        room.status === 'waiting' ? room.expiresAt : null,
        room.winnerSide ? room.players[room.winnerSide]?.userId ?? null : null,
        terminal,
        finalResult ? JSON.stringify(finalResult) : JSON.stringify({ reason: room.finalReason }),
      ],
    );
    if (['completed', 'void'].includes(room.status) && !room.finalized) {
      for (const side of [1, 2]) {
        const player = room.players[side];
        if (!player) continue;
        const outcome = room.winnerSide === null ? 'draw' : room.winnerSide === side ? 'win' : room.finalReason === 'forfeit' ? 'forfeit' : 'loss';
        await client.query(
          'UPDATE match_players SET score = $3, outcome = $4 WHERE match_id = $1 AND user_id = $2',
          [room.id, player.userId, room.scores[side], outcome],
        );
      }
      if (room.status === 'completed') {
        const activeSeason = await client.query("SELECT id FROM seasons WHERE status = 'active' ORDER BY starts_at DESC LIMIT 1");
        if (activeSeason.rowCount) {
          for (const side of [1, 2]) {
            const player = room.players[side];
            if (!player) continue;
            await client.query(
              'INSERT INTO leaderboard_entries (season_id, user_id, mode, best_score, verified_match_id) ' +
              "VALUES ($1, $2, 'multiplayer', $3, $4) " +
              'ON CONFLICT (season_id, user_id, mode, content_version) DO UPDATE ' +
              'SET best_score = GREATEST(leaderboard_entries.best_score, EXCLUDED.best_score), ' +
              'verified_match_id = CASE WHEN EXCLUDED.best_score > leaderboard_entries.best_score THEN EXCLUDED.verified_match_id ELSE leaderboard_entries.verified_match_id END, ' +
              'achieved_at = CASE WHEN EXCLUDED.best_score > leaderboard_entries.best_score THEN now() ELSE leaderboard_entries.achieved_at END',
              [activeSeason.rows[0].id, player.userId, room.scores[side], room.id],
            );
          }
        }
      }
    }
    await client.query('COMMIT');
    if (terminal) {
      room.finalResult = finalResult;
      room.finalized = true;
    }
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

function serializeRoom(room, work) {
  const next = room.queue.then(work, work);
  room.queue = next.then(() => undefined, () => undefined);
  return next;
}

export async function attachRealtime(app, pool, options = {}) {
  const webOrigins = new Set((Array.isArray(options.webOrigin)
    ? options.webOrigin
    : [options.webOrigin ?? 'http://localhost:5173'])
    .map((value) => new URL(value).origin));
  const rooms = new Map();
  const clientContexts = new Map();
  const timers = new Map();
  const messageRate = new WeakMap();
  let quickMatchQueue = Promise.resolve();
  const webSocketServer = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024, perMessageDeflate: false });
  let authorityHealthy = true;
  let shuttingDown = false;
  let authorityLostNotified = false;
  let revocationClientReleased = false;
  let upgradeHandler;

  function timerKey(room, key) {
    return room.id + ':' + key;
  }

  function clearTimer(key) {
    const timer = timers.get(key);
    if (timer) clearTimeout(timer);
    timers.delete(key);
  }

  function scheduleRoomTimer(room, key, delay, handler) {
    clearTimer(key);
    if (process.env.NODE_ENV === 'test') app.log.info({ key, delay, roomId: room.id }, 'test room timer scheduled');
    const timer = setTimeout(() => {
      timers.delete(key);
      if (process.env.NODE_ENV === 'test') app.log.info({ key, roomId: room.id }, 'test room timer fired');
      serializeRoom(room, handler).catch((error) => app.log.error({ err: error, matchId: room.id }, 'realtime timer failed'));
    }, Math.max(0, delay));
    timer.unref?.();
    timers.set(key, timer);
  }

  function allPlayersConnected(room) {
    return Boolean(room.players[1]?.connected && room.players[2]?.connected);
  }

  function disconnectGrace(room, side) {
    const key = timerKey(room, 'disconnect:' + side);
    scheduleRoomTimer(room, key, PLAYER_GRACE_MS, async () => {
      if (room.status !== 'running' || room.pendingFinish || room.players[side]?.connected) return;
      const otherSide = side === 1 ? 2 : 1;
      if (room.players[otherSide]?.connected) await finishRoom(room, otherSide, 'forfeit');
      else await finishRoom(room, null, 'both-players-disconnected', 'void');
      broadcastRoom(room);
    });
  }

  // Called only while holding the room queue, including from the timer.
  async function adjudicateExpiredRound(room) {
    if (room.status !== 'running') return false;
    if (room.pendingFinish) return true;
    const deadline = room.roundDeadlineAt ? Date.parse(room.roundDeadlineAt) : NaN;
    if (Number.isFinite(deadline) && deadline > Date.now()) return false;
    const missing = [1, 2].filter((side) => !room.submissions[side]);
    if (missing.length === 1) {
      await finishRoom(room, missing[0] === 1 ? 2 : 1, 'forfeit');
    } else {
      const online = [1, 2].filter((side) => room.players[side]?.connected);
      if (online.length === 1) await finishRoom(room, online[0], 'forfeit');
      else await finishRoom(room, null, 'round-timeout', 'void');
    }
    if (room.status !== 'running') broadcastRoom(room);
    return true;
  }

  function roundDeadline(room) {
    const deadline = room.roundDeadlineAt ? Date.parse(room.roundDeadlineAt) : NaN;
    const delay = Number.isFinite(deadline) ? Math.max(0, deadline - Date.now()) : 0;
    scheduleRoomTimer(room, timerKey(room, 'round'), delay, async () => {
      if (room.status !== 'running') return;
      if (!await adjudicateExpiredRound(room)) roundDeadline(room);
    });
  }

  async function finishRoom(room, winnerSide, reason, status = 'completed', retry = false) {
    if (room.status !== 'running' || (room.pendingFinish && !retry)) return false;
    const decision = room.pendingFinish ?? { winnerSide, reason, status };
    const finished = {
      ...room,
      status: decision.status,
      winnerSide: decision.winnerSide,
      finalReason: decision.reason,
      roundDeadlineAt: null,
    };
    finished.finalResult = roomResult(finished);
    try {
      await persistRoom(finished, pool);
    } catch (error) {
      // Keep the live room unchanged until the transaction commits. Retain the
      // first decision and retry later while the room queue remains authoritative.
      room.pendingFinish = decision;
      app.log.error({ err: error, matchId: room.id }, 'could not persist multiplayer finish');
      scheduleRoomTimer(room, timerKey(room, 'finish-retry'), 5000, async () => {
        if (room.status !== 'running' || !room.pendingFinish) return;
        const pending = room.pendingFinish;
        if (await finishRoom(room, pending.winnerSide, pending.reason, pending.status, true)) broadcastRoom(room);
      });
      return false;
    }
    Object.assign(room, {
      status: finished.status,
      winnerSide: finished.winnerSide,
      finalReason: finished.finalReason,
      roundDeadlineAt: null,
      finalResult: finished.finalResult,
      finalized: finished.finalized,
    });
    delete room.pendingFinish;
    clearTimer(timerKey(room, 'round'));
    clearTimer(timerKey(room, 'waiting'));
    clearTimer(timerKey(room, 'disconnect:1'));
    clearTimer(timerKey(room, 'disconnect:2'));
    clearTimer(timerKey(room, 'finish-retry'));
    return true;
  }

  function waitingTimeout(room, delay = ROOM_WAIT_MS) {
    scheduleRoomTimer(room, timerKey(room, 'waiting'), delay, async () => {
      if (room.status !== 'waiting') return;
      room.status = 'abandoned';
      room.finalReason = 'room-expired';
      room.finalResult = roomResult(room);
      await persistRoom(room, pool);
      broadcastRoom(room);
    });
  }

  function serializeQuickMatch(work) {
    const next = quickMatchQueue.then(work, work);
    quickMatchQueue = next.then(() => undefined, () => undefined);
    return next;
  }

  async function startWaitingRoom(room, requestSocket = null) {
    const report = (code) => {
      const recipients = requestSocket ? [requestSocket] : [room.players[1]?.ws, room.players[2]?.ws];
      for (const recipient of recipients) send(recipient, { type: 'error', code });
    };
    if (room.status !== 'waiting') { report('room_not_waiting'); return false; }
    if (!room.players[2]) { report('need_second_player'); return false; }
    if (!allPlayersConnected(room)) { report('both_players_must_be_online'); return false; }

    const previous = { status: room.status, expiresAt: room.expiresAt, roundDeadlineAt: room.roundDeadlineAt };
    room.status = 'running';
    room.expiresAt = null;
    room.roundDeadlineAt = new Date(Date.now() + ROUND_LIMIT_MS).toISOString();
    clearTimer(timerKey(room, 'waiting'));
    try {
      await persistRoom(room, pool);
    } catch (error) {
      Object.assign(room, previous);
      waitingTimeout(room, Math.max(0, new Date(room.expiresAt).getTime() - Date.now()));
      app.log.error({ err: error, matchId: room.id }, 'could not persist multiplayer start');
      report('match_start_persist_failed');
      return false;
    }
    roundDeadline(room);
    broadcastRoom(room);
    for (const side of [1, 2]) send(room.players[side]?.ws, { type: 'match_started' });
    return true;
  }

  async function restoreActiveRooms() {
    const result = await pool.query(
      "SELECT id, room_code, seed, room_state_json, created_at, expires_at FROM matches WHERE mode = 'multiplayer' AND (status IN ('waiting', 'running') OR (status = 'completed' AND created_at > now() - interval '1 day')) AND room_code IS NOT NULL",
    );
    for (const row of result.rows) {
      const room = restoreRoom(row);
      if (!room) {
        await pool.query("UPDATE matches SET status = 'void', result_json = $2::jsonb, finished_at = now() WHERE id = $1", [
          row.id,
          JSON.stringify({ rulesVersion: RULES_VERSION, reason: 'unsupported-room-state' }),
        ]);
        continue;
      }
      rooms.set(room.roomCode, room);
      if (room.status === 'waiting') {
        const expiresAt = new Date(row.expires_at ?? Date.now()).getTime();
        waitingTimeout(room, Math.max(0, expiresAt - Date.now()));
      } else if (room.status === 'running') {
        room.roundDeadlineAt = new Date(Date.now() + ROUND_LIMIT_MS).toISOString();
        await persistRoom(room, pool);
        roundDeadline(room);
        for (const side of [1, 2]) if (room.players[side]) disconnectGrace(room, side);
      }
    }
  }

  async function createRoom(user, ws, { quickMatch = false } = {}) {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const roomCode = newRoomCode();
      const seed = randomInt(1, 0x7fffffff);
      const client = await pool.connect();
      let room;
      try {
        await client.query('BEGIN');
        await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [user.id]);
        const activeMatch = await client.query(
          "SELECT 1 FROM match_players mp JOIN matches m ON m.id = mp.match_id WHERE mp.user_id = $1 AND m.status IN ('waiting', 'running') LIMIT 1",
          [user.id],
        );
        if (activeMatch.rowCount) throw new Error('already_in_match');
        const inserted = await client.query(
          "INSERT INTO matches (mode, status, rules_version, content_version, seed, initial_state_json, room_code, room_state_json, expires_at) " +
          "VALUES ('multiplayer', 'waiting', $1, $2, $3, $4::jsonb, $5, '{}'::jsonb, $6) RETURNING id",
          [RULES_VERSION, CONTENT_VERSION, seed, JSON.stringify({ seed, rulesVersion: RULES_VERSION }), roomCode, new Date(Date.now() + ROOM_WAIT_MS)],
        );
        room = createRoomObject({ id: inserted.rows[0].id, roomCode, seed, host: { userId: user.id, nickname: user.nickname }, quickMatch });
        await client.query(
          'INSERT INTO match_players (match_id, user_id, side) VALUES ($1, $2, 1)',
          [room.id, user.id],
        );
        await client.query('UPDATE matches SET room_state_json = $2::jsonb WHERE id = $1', [room.id, JSON.stringify(persistenceState(room))]);
        await client.query('COMMIT');
        rooms.set(roomCode, room);
        attachClientToRoom(ws, user, room, 'player', 1);
        waitingTimeout(room);
        return room;
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        if (error?.code === '23505' && attempt < 4) continue;
        throw error;
      } finally {
        client.release();
      }
    }
    throw new Error('room_code_unavailable');
  }

  function attachClientToRoom(ws, user, room, role, side = null) {
    if (role === 'player' && side) {
      const player = room.players[side];
      if (player?.ws && player.ws !== ws && player.ws.readyState === WebSocket.OPEN) {
        player.ws.close(4001, 'reconnected elsewhere');
      }
      player.ws = ws;
      player.connected = true;
      clearTimer(timerKey(room, 'disconnect:' + side));
    } else {
      const previous = room.spectators.get(user.id);
      if (previous?.ws && previous.ws !== ws && previous.ws.readyState === WebSocket.OPEN) previous.ws.close(4001, 'reconnected elsewhere');
      room.spectators.set(user.id, { userId: user.id, nickname: user.nickname, ws });
    }
    clientContexts.set(ws, { room, userId: user.id, role, side });
    send(ws, { type: 'room_joined', roomCode: room.roomCode, role, side, quickMatch: room.quickMatch });
    send(ws, { type: 'room_state', room: serializeRoomState(room, user.id, role) });
  }

  async function detachClient(ws, explicit = false) {
    const context = clientContexts.get(ws);
    if (!context) return;
    clientContexts.delete(ws);
    const { room, userId, role, side } = context;
    await serializeRoom(room, async () => {
      if (role === 'spectator') {
        const spectator = room.spectators.get(userId);
        if (spectator?.ws === ws) room.spectators.delete(userId);
        broadcastRoom(room);
        if (room.status === 'running') await persistRoom(room, pool);
        return;
      }
      const player = room.players[side];
      if (!player || player.ws !== ws) return;
      player.ws = null;
      player.connected = false;
      if (explicit && room.status === 'running') {
        const otherSide = side === 1 ? 2 : 1;
        await finishRoom(room, otherSide, 'forfeit');
      } else if (explicit && room.status === 'waiting' && side === 1) {
        room.status = 'abandoned';
        room.finalReason = 'host-left';
        room.finalResult = roomResult(room);
        await persistRoom(room, pool);
      } else if (explicit && room.status === 'waiting' && side === 2) {
        room.players[2] = null;
        await persistRoom(room, pool);
        await pool.query('DELETE FROM match_players WHERE match_id = $1 AND user_id = $2', [room.id, userId]);
      } else if (room.status === 'running') {
        await persistRoom(room, pool);
        disconnectGrace(room, side);
      } else if (room.status === 'waiting') {
        await persistRoom(room, pool);
      }
      broadcastRoom(room);
    });
  }

  async function joinRoom(ws, user, roomCode) {
    const room = rooms.get(roomCode);
    if (!room) return send(ws, { type: 'error', code: 'room_not_found' });
    if (!['waiting', 'running', 'completed', 'void', 'abandoned'].includes(room.status)) return send(ws, { type: 'error', code: 'room_closed' });
    const existingSide = [1, 2].find((side) => room.players[side]?.userId === user.id);
    if (!existingSide && room.status !== 'waiting') {
      return send(ws, { type: 'error', code: room.status === 'abandoned' ? 'room_closed' : 'match_already_started' });
    }
    if (!existingSide) {
      const active = await pool.query(
        "SELECT 1 FROM match_players mp JOIN matches m ON m.id = mp.match_id WHERE mp.user_id = $1 AND m.status IN ('waiting', 'running') LIMIT 1",
        [user.id],
      );
      if (active.rowCount) return send(ws, { type: 'error', code: 'already_in_match' });
    }
    await serializeRoom(room, async () => {
      const side = existingSide ?? 2;
      if (room.players[side] && room.players[side].userId !== user.id) return send(ws, { type: 'error', code: 'room_full' });
      if (!room.players[side]) {
        if (room.status !== 'waiting') return send(ws, { type: 'error', code: 'match_already_started' });
        room.players[side] = { userId: user.id, nickname: user.nickname, side, connected: true, ws: null };
        try {
          await persistRoom(room, pool, { joinPlayer: { userId: user.id, side } });
        } catch (error) {
          room.players[side] = null;
          if (error?.message === 'already_in_match') return send(ws, { type: 'error', code: 'already_in_match' });
          throw error;
        }
      }
      attachClientToRoom(ws, user, room, 'player', side);
      room.players[side].connected = true;
      broadcastRoom(room);
      if (room.status === 'running') {
        clearTimer(timerKey(room, 'disconnect:' + side));
        await persistRoom(room, pool);
      }
    });
    if (room.quickMatch && room.status === 'waiting' && room.players[2]) {
      await serializeRoom(room, () => startWaitingRoom(room));
    }
  }

  async function quickMatch(ws, user) {
    return serializeQuickMatch(async () => {
      if (clientContexts.has(ws)) return send(ws, { type: 'error', code: 'leave_current_room_first' });
      const active = await pool.query(
        "SELECT 1 FROM match_players mp JOIN matches m ON m.id = mp.match_id WHERE mp.user_id = $1 AND m.status IN ('waiting', 'running') LIMIT 1",
        [user.id],
      );
      if (active.rowCount) return send(ws, { type: 'error', code: 'already_in_match' });

      const now = Date.now();
      const waitingRooms = [...rooms.values()]
        .filter((room) => room.quickMatch && room.status === 'waiting' && !room.players[2] &&
          room.players[1]?.connected && room.players[1]?.ws?.readyState === WebSocket.OPEN &&
          new Date(room.expiresAt).getTime() > now && room.players[1].userId !== user.id)
        .sort((left, right) => new Date(left.createdAt).getTime() - new Date(right.createdAt).getTime());
      for (const room of waitingRooms) {
        await joinRoom(ws, user, room.roomCode);
        if (clientContexts.get(ws)?.room === room) return;
      }

      try {
        const room = await createRoom(user, ws, { quickMatch: true });
        broadcastRoom(room);
      } catch (error) {
        if (error?.message === 'already_in_match') return send(ws, { type: 'error', code: 'already_in_match' });
        throw error;
      }
    });
  }

  async function watchRoom(ws, user, roomCode) {
    const room = rooms.get(roomCode);
    if (!room) return send(ws, { type: 'error', code: 'room_not_found' });
    if (![1, 2].some((side) => room.players[side]?.userId === user.id) && room.spectators.size >= SPECTATOR_LIMIT) {
      return send(ws, { type: 'error', code: 'spectator_limit_reached' });
    }
    if ([1, 2].some((side) => room.players[side]?.userId === user.id)) {
      return send(ws, { type: 'error', code: 'players_should_rejoin' });
    }
    await serializeRoom(room, async () => {
      attachClientToRoom(ws, user, room, 'spectator');
      broadcastRoom(room);
    });
  }

  function resolveRound(room) {
    const index = room.roundIndex;
    const scenario = room.scenarios[index];
    const engineerSide = index % 2 === 0 ? 1 : 2;
    const auditorSide = engineerSide === 1 ? 2 : 1;
    const engineerAction = room.submissions[engineerSide];
    const auditorAction = room.submissions[auditorSide];
    const engineerCauseCorrect = engineerAction.component === scenario.rootCause;
    const engineerTreatmentCorrect = engineerCauseCorrect && engineerAction.repairActionId === scenario.correctActionId;
    const auditorCauseCorrect = auditorAction.component === scenario.rootCause;
    const engineerPoints = engineerCauseCorrect ? 70 + (engineerTreatmentCorrect ? 30 : 0) : 0;
    const auditorPoints = auditorCauseCorrect ? 100 : 0;
    room.scores[engineerSide] += engineerPoints;
    room.scores[auditorSide] += auditorPoints;
    const roundResult = {
      roundIndex: index,
      scenarioId: scenario.id,
      title: scenario.title,
      engineerSide,
      auditorSide,
      rootCause: scenario.rootCause,
      correctActionId: scenario.correctActionId,
      engineer: {
        component: engineerAction.component,
        repairActionId: engineerAction.repairActionId,
        causeCorrect: engineerCauseCorrect,
        treatmentCorrect: engineerTreatmentCorrect,
        points: engineerPoints,
      },
      auditor: {
        component: auditorAction.component,
        causeCorrect: auditorCauseCorrect,
        points: auditorPoints,
      },
      audienceVotes: room.voteCounts[String(index)] ?? { 1: 0, 2: 0 },
    };
    room.history.push(roundResult);
    room.lastRoundResult = roundResult;
    room.roundIndex += 1;
    room.submissions = { 1: null, 2: null };
    if (room.roundIndex >= room.scenarios.length) {
      room.status = 'completed';
      room.finalReason = 'all-rounds-resolved';
      room.winnerSide = room.scores[1] === room.scores[2] ? null : room.scores[1] > room.scores[2] ? 1 : 2;
      room.roundDeadlineAt = null;
      room.finalResult = roomResult(room);
    } else room.roundDeadlineAt = new Date(Date.now() + ROUND_LIMIT_MS).toISOString();
    return roundResult;
  }

  async function handleClientMessage(ws, user, raw) {
    let activeSession;
    try {
      activeSession = await pool.query(
        "SELECT 1 FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = $1 AND s.user_id = $2 AND s.expires_at > now() AND u.status = 'active' AND ($3::boolean = false OR u.email_verified_at IS NOT NULL)",
        [user.sessionHash, user.id, REQUIRE_VERIFIED_EMAIL],
      );
    } catch (error) {
      app.log.error({ err: error }, 'multiplayer session validation failed');
      ws.close(1011, 'session validation unavailable');
      return;
    }
    if (!activeSession.rowCount) {
      ws.close(4003, 'session revoked');
      return;
    }
    let body;
    try {
      body = JSON.parse(raw.toString());
    } catch {
      return send(ws, { type: 'error', code: 'invalid_json' });
    }
    const parsed = clientMessageSchema.safeParse(body);
    if (!parsed.success) return send(ws, { type: 'error', code: 'invalid_message' });
    const message = parsed.data;
    const context = clientContexts.get(ws);

    if (message.type === 'quick_match') {
      if (context) return send(ws, { type: 'error', code: 'leave_current_room_first' });
      return quickMatch(ws, user);
    }
    if (message.type === 'create_room') {
      if (context) return send(ws, { type: 'error', code: 'leave_current_room_first' });
      const active = await pool.query(
        "SELECT 1 FROM match_players mp JOIN matches m ON m.id = mp.match_id WHERE mp.user_id = $1 AND m.status IN ('waiting', 'running') LIMIT 1",
        [user.id],
      );
      if (active.rowCount) return send(ws, { type: 'error', code: 'already_in_match' });
      let room;
      try {
        room = await createRoom(user, ws);
      } catch (error) {
        if (error?.message === 'already_in_match') return send(ws, { type: 'error', code: 'already_in_match' });
        throw error;
      }
      broadcastRoom(room);
      return;
    }
    if (message.type === 'join_room') {
      if (context) return send(ws, { type: 'error', code: 'leave_current_room_first' });
      return joinRoom(ws, user, message.roomCode);
    }
    if (message.type === 'watch_room') {
      if (context) return send(ws, { type: 'error', code: 'leave_current_room_first' });
      return watchRoom(ws, user, message.roomCode);
    }
    if (message.type === 'leave_room') {
      if (!context) return send(ws, { type: 'error', code: 'not_in_room' });
      await detachClient(ws, true);
      send(ws, { type: 'room_left' });
      return;
    }
    if (!context) return send(ws, { type: 'error', code: 'join_room_first' });
    const room = context.room;

    if (message.type === 'start_match') {
      if (context.role !== 'player' || context.side !== 1 || user.id !== room.hostUserId) {
        return send(ws, { type: 'error', code: 'host_only' });
      }
      await serializeRoom(room, async () => {
        await startWaitingRoom(room, ws);
      });
      return;
    }

    if (message.type === 'submit_action') {
      if (context.role !== 'player' || !context.side) return send(ws, { type: 'error', code: 'players_only' });
      if (!componentIds.has(message.component)) return send(ws, { type: 'error', code: 'component_not_allowed' });
      await serializeRoom(room, async () => {
        if (room.status !== 'running' || room.pendingFinish) return send(ws, { type: 'error', code: 'match_not_running' });
        if (message.roundIndex !== room.roundIndex) return send(ws, { type: 'error', code: 'stale_round' });
        if (await adjudicateExpiredRound(room)) return send(ws, { type: 'error', code: 'stale_round' });
        const engineerSide = room.roundIndex % 2 === 0 ? 1 : 2;
        const isEngineer = context.side === engineerSide;
        const scenario = room.scenarios[room.roundIndex];
        if (isEngineer && !message.repairActionId) return send(ws, { type: 'error', code: 'repair_action_required' });
        if (!isEngineer && message.repairActionId) return send(ws, { type: 'error', code: 'auditor_cannot_repair' });
        if (isEngineer && !scenario.actionOptions.some((action) => action.id === message.repairActionId)) {
          return send(ws, { type: 'error', code: 'repair_action_not_allowed' });
        }
        if (room.submissions[context.side]) return send(ws, { type: 'error', code: 'action_already_submitted' });
        const previous = {
          roundIndex: room.roundIndex,
          roundDeadlineAt: room.roundDeadlineAt,
          submissions: structuredClone(room.submissions),
          scores: { ...room.scores },
          history: room.history.slice(),
          lastRoundResult: room.lastRoundResult,
          commandSequence: room.commandSequence,
          status: room.status,
          winnerSide: room.winnerSide,
          finalReason: room.finalReason,
          finalResult: room.finalResult,
          finalized: room.finalized,
        };
        const submitted = {
          component: message.component,
          ...(isEngineer ? { repairActionId: message.repairActionId } : {}),
        };
        room.submissions[context.side] = submitted;
        const sequence = room.commandSequence;
        room.commandSequence += 1;
        const command = {
          sequence,
          userId: user.id,
          tick: room.roundIndex,
          payload: { type: 'submit_action', side: context.side, role: isEngineer ? 'engineer' : 'auditor', ...submitted },
        };
        if (room.submissions[1] && room.submissions[2]) {
          resolveRound(room);
          if (room.status === 'completed') room.finalResult = roomResult(room);
        }
        try {
          await persistRoom(room, pool, { command });
        } catch (error) {
          Object.assign(room, previous);
          app.log.error({ err: error, matchId: room.id }, 'could not persist multiplayer action');
          return send(ws, { type: 'error', code: 'action_persist_failed' });
        }
        if (room.status === 'completed') clearTimer(timerKey(room, 'round'));
        else roundDeadline(room);
        send(ws, { type: 'action_received', roundIndex: message.roundIndex });
        broadcastRoom(room);
      });
      return;
    }

    if (message.type === 'audience_vote') {
      if (context.role !== 'spectator') return send(ws, { type: 'error', code: 'spectators_only' });
      await serializeRoom(room, async () => {
        if (room.status !== 'running' || room.pendingFinish) return send(ws, { type: 'error', code: 'match_not_running' });
        if (message.roundIndex !== room.roundIndex) return send(ws, { type: 'error', code: 'stale_round' });
        if (await adjudicateExpiredRound(room)) return send(ws, { type: 'error', code: 'stale_round' });
        const counts = room.voteCounts[String(room.roundIndex)] ?? { 1: 0, 2: 0 };
        const sequence = room.commandSequence;
        room.commandSequence += 1;
        counts[message.side] += 1;
        room.voteCounts[String(room.roundIndex)] = counts;
        try {
          await persistRoom(room, pool, {
            command: {
              sequence,
              userId: user.id,
              tick: room.roundIndex,
              payload: { type: 'audience_vote', roundIndex: room.roundIndex, side: message.side },
            },
            vote: { userId: user.id, roundIndex: room.roundIndex, side: message.side },
          });
        } catch (error) {
          counts[message.side] -= 1;
          room.commandSequence -= 1;
          if (error?.message === 'audience_vote_already_cast') return send(ws, { type: 'error', code: 'vote_already_cast' });
          app.log.error({ err: error, matchId: room.id }, 'could not persist audience vote');
          return send(ws, { type: 'error', code: 'vote_persist_failed' });
        }
        send(ws, { type: 'vote_received', roundIndex: room.roundIndex });
        broadcastRoom(room);
      });
    }
  }

  function rejectUpgrade(socket, status, reason) {
    if (socket.destroyed) return;
    socket.write('HTTP/1.1 ' + status + ' ' + reason + '\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
    socket.destroy();
  }

  const revocationClient = await pool.connect();
  let singletonLockAcquired = false;
  try {
    const lockResult = await revocationClient.query(
      "SELECT pg_try_advisory_lock(hashtextextended('pc-world-realtime-authority', 0)) AS acquired",
    );
    singletonLockAcquired = lockResult.rows[0]?.acquired === true;
    if (!singletonLockAcquired) {
      const error = new Error('realtime_instance_already_running');
      error.code = 'realtime_instance_already_running';
      throw error;
    }
    await revocationClient.query('LISTEN pcworld_session_revoked');
  } catch (error) {
    if (singletonLockAcquired) {
      await revocationClient.query(
        "SELECT pg_advisory_unlock(hashtextextended('pc-world-realtime-authority', 0))",
      ).catch(() => undefined);
    }
    revocationClient.release(error.code === 'realtime_instance_already_running' ? undefined : error);
    throw error;
  }

  function releaseRevocationClient(error) {
    if (revocationClientReleased) return;
    revocationClientReleased = true;
    try { revocationClient.release(error); }
    catch (releaseError) { app.log.warn({ err: releaseError }, 'realtime authority connection release failed'); }
  }

  function loseAuthority(error) {
    if (!authorityHealthy || shuttingDown) return;
    authorityHealthy = false;
    if (upgradeHandler) app.server.off('upgrade', upgradeHandler);
    app.log.fatal({ err: error }, 'realtime database authority connection was lost');
    for (const ws of webSocketServer.clients) ws.close(1012, 'realtime authority lost');
    if (!authorityLostNotified) {
      authorityLostNotified = true;
      try { options.onAuthorityLost?.(error); }
      catch (callbackError) { app.log.fatal({ err: callbackError }, 'realtime authority loss handler failed'); }
    }
  }

  revocationClient.on('error', (error) => {
    releaseRevocationClient(error);
    loseAuthority(error);
  });
  revocationClient.on('end', () => {
    releaseRevocationClient(new Error('realtime_authority_connection_ended'));
    loseAuthority(new Error('realtime_authority_connection_ended'));
  });
  revocationClient.on('notification', (notification) => {
    if (notification.channel !== 'pcworld_session_revoked') return;
    const [scope, value] = String(notification.payload ?? '').split(':', 2);
    if (!value || !['session', 'user', 'suspended'].includes(scope)) return;
    if (scope === 'user' || scope === 'suspended') {
      const deleted = scope === 'user';
      for (const ws of webSocketServer.clients) {
        if (ws.pcWorldUserId === value) ws.close(4003, deleted ? 'account deleted' : 'account suspended');
      }
      for (const room of rooms.values()) {
        const affectedSides = [1, 2].filter((side) => room.players[side]?.userId === value);
        if (!affectedSides.length) continue;
        if (['waiting', 'running'].includes(room.status)) {
          room.status = 'void';
          room.winnerSide = null;
          room.finalReason = deleted ? 'account-deleted' : 'account-suspended';
          room.roundDeadlineAt = null;
          room.expiresAt = null;
          room.finalResult = roomResult(room);
          room.finalized = true;
        }
        clearTimer(timerKey(room, 'waiting'));
        clearTimer(timerKey(room, 'round'));
        clearTimer(timerKey(room, 'disconnect:1'));
        clearTimer(timerKey(room, 'disconnect:2'));
        if (deleted) {
          for (const side of affectedSides) {
            room.players[side].nickname = '已删除玩家';
            room.players[side].userId = '';
          }
          if (room.hostUserId === value) room.hostUserId = '';
        }
        rooms.delete(room.roomCode);
        broadcastRoom(room);
      }
    } else {
      for (const ws of webSocketServer.clients) if (ws.pcWorldSessionHash === value) ws.close(4003, 'session revoked');
    }
  });

  upgradeHandler = (request, socket, head) => {
    if (!authorityHealthy) return rejectUpgrade(socket, 503, 'Service Unavailable');
    let pathname;
    try {
      pathname = new URL(request.url ?? '/', 'http://' + (request.headers.host ?? 'localhost')).pathname;
    } catch {
      return rejectUpgrade(socket, 400, 'Bad Request');
    }
    if (pathname !== SOCKET_PATH) return socket.destroy();
    if (!webOrigins.has(request.headers.origin)) return rejectUpgrade(socket, 403, 'Forbidden');
    socket.on('error', () => undefined);
    void authenticateUpgrade(request, pool).then((user) => {
      if (!user) return rejectUpgrade(socket, 401, 'Unauthorized');
      if (socket.destroyed) return;
      webSocketServer.handleUpgrade(request, socket, head, (ws) => {
        ws.isAlive = true;
        webSocketServer.emit('connection', ws, request, user);
      });
    }).catch((error) => {
      app.log.error({ err: error }, 'multiplayer authentication failed');
      rejectUpgrade(socket, 503, 'Service Unavailable');
    });
  };

  webSocketServer.on('connection', (ws, _request, user) => {
    ws.pcWorldUserId = user.id;
    ws.pcWorldSessionHash = user.sessionHash;
    let queue = Promise.resolve();
    send(ws, { type: 'connected', nickname: user.nickname, rulesVersion: RULES_VERSION });
    ws.on('pong', () => { ws.isAlive = true; });
    ws.on('message', (raw) => {
      const now = Date.now();
      const rate = messageRate.get(ws);
      if (!rate || now >= rate.resetAt) messageRate.set(ws, { count: 1, resetAt: now + 10_000 });
      else {
        rate.count += 1;
        if (rate.count > 40) {
          ws.close(1008, 'message rate exceeded');
          return;
        }
      }
      queue = queue.then(() => handleClientMessage(ws, user, raw)).catch((error) => {
        app.log.error({ err: error }, 'multiplayer message failed');
        send(ws, { type: 'error', code: 'server_error' });
      });
    });
    ws.on('close', () => { void detachClient(ws).catch((error) => app.log.error({ err: error }, 'multiplayer disconnect handling failed')); });
    ws.on('error', (error) => app.log.warn({ err: error }, 'multiplayer websocket error'));
  });

  const heartbeat = setInterval(() => {
    for (const ws of webSocketServer.clients) {
      if (ws.isAlive === false) {
        ws.terminate();
        continue;
      }
      ws.isAlive = false;
      ws.ping();
    }
  }, 30_000);
  heartbeat.unref?.();

  try {
    await restoreActiveRooms();
  } catch (error) {
    await revocationClient.query('UNLISTEN pcworld_session_revoked').catch(() => undefined);
    if (singletonLockAcquired) {
      await revocationClient.query(
        "SELECT pg_advisory_unlock(hashtextextended('pc-world-realtime-authority', 0))",
      ).catch(() => undefined);
    }
    releaseRevocationClient(error);
    throw error;
  }
  app.server.on('upgrade', upgradeHandler);
  return {
    isAuthorityHealthy: () => authorityHealthy && !shuttingDown && !revocationClientReleased,
    close: async () => {
      if (shuttingDown) return;
      shuttingDown = true;
      clearInterval(heartbeat);
      app.server.off('upgrade', upgradeHandler);
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
      for (const ws of webSocketServer.clients) ws.close(1001, 'server shutdown');
      await new Promise((resolve) => webSocketServer.close(() => resolve()));
      if (!revocationClientReleased) {
        let releaseError;
        try {
          await revocationClient.query('UNLISTEN pcworld_session_revoked');
          if (singletonLockAcquired) {
            const unlockResult = await revocationClient.query(
              "SELECT pg_advisory_unlock(hashtextextended('pc-world-realtime-authority', 0)) AS unlocked",
            );
            if (unlockResult.rows[0]?.unlocked !== true) {
              throw new Error('realtime_authority_lock_was_not_held_during_shutdown');
            }
          }
        } catch (error) {
          releaseError = error;
          app.log.warn({ err: error }, 'could not explicitly release realtime authority lock');
        }
        releaseRevocationClient(releaseError);
      }
    },
  };
}
