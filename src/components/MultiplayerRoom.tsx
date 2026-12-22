import { useCallback, useEffect, useRef, useState } from 'react';
import { getCurrentAccount } from '../storage/cloud-progress';
import './MultiplayerRoomRecovery.css';

type RoomPlayer = { side: number; nickname: string; connected: boolean };
type RoomScenario = {
  id: string;
  title: string;
  clue: string;
  choices: Array<{ id: string; label: string }>;
  actionOptions: Array<{ id: string; label: string }>;
};
type RoundResult = {
  roundIndex: number;
  title: string;
  rootCause: string;
  engineerSide: number;
  auditorSide: number;
  engineer: { component: string; repairActionId?: string; causeCorrect: boolean; treatmentCorrect: boolean; points: number };
  auditor: { component: string; causeCorrect: boolean; points: number };
  audienceVotes: { 1: number; 2: number };
};
type RoomState = {
  roomCode: string;
  matchId: string;
  status: 'waiting' | 'running' | 'completed' | 'void' | 'abandoned';
  quickMatch: boolean;
  role: 'player' | 'spectator';
  side: number | null;
  host: boolean;
  players: RoomPlayer[];
  spectatorCount: number;
  rulesVersion: string;
  totalRounds: number;
  roundIndex: number;
  roundDeadlineAt: string | null;
  scores: { 1: number; 2: number };
  submitted: { 1: boolean; 2: boolean };
  currentRole: 'engineer' | 'auditor' | 'spectator';
  scenario: RoomScenario | null;
  voteCounts: { 1: number; 2: number };
  lastRoundResult: RoundResult | null;
  history: RoundResult[];
  result: { winnerSide: number | null; reason: string; finalScores: { 1: number; 2: number }; seed: number; rulesVersion: string } | null;
};
type RoundOperationType = 'submit_action' | 'audience_vote';
type RoundReceipt = {
  key: string;
  matchId: string;
  roundIndex: number;
  type: RoundOperationType;
  state: 'sending' | 'uncertain' | 'not-confirmed' | 'confirmed' | 'expired';
  detail: string;
};

const errorLabels: Record<string, string> = {
  invalid_json: '消息格式错误。', invalid_message: '这条操作不符合房间规则。',
  room_not_found: '找不到该房间号。', room_closed: '这间房已结束。',
  room_full: '房间已经有两名玩家。', match_already_started: '比赛已经开始，可使用观战入口。',
  already_in_match: '该账号已在另一场未结束的比赛中。', need_second_player: '需要另一名玩家加入后才能开始。',
  both_players_must_be_online: '两名玩家都需要在线才能开始。',
  host_only: '只有房主可以启动比赛。', players_only: '这项操作仅限参赛玩家。',
  spectators_only: '只有观众可以投票。', stale_round: '本轮状态已更新，请按最新线索操作。',
  action_already_submitted: '你已经提交了本轮答案。', repair_action_required: '维修员需要同时提交根因与处置动作。',
  auditor_cannot_repair: '审核员本轮只需提交根因判断。', repair_action_not_allowed: '处置动作不在本轮允许范围内。',
  component_not_allowed: '部件选择不在允许范围内。', vote_already_cast: '你已经投过本轮票。',
  spectator_limit_reached: '观众席已满。', players_should_rejoin: '参赛玩家应从玩家入口重新加入。',
  leave_current_room_first: '请先离开当前房间。', join_room_first: '请先创建或加入房间。',
  not_in_room: '当前没有加入房间。', action_persist_failed: '服务器未能保存本次操作，请重试。',
  vote_persist_failed: '服务器未能保存这次投票，请重试。',
};

function readRememberedRoom(): { roomCode: string; role: 'player' | 'spectator' } | null {
  try {
    const value = localStorage.getItem('pc-world-multiplayer-room');
    if (!value) return null;
    const parsed = JSON.parse(value) as { roomCode?: unknown; role?: unknown };
    if (typeof parsed.roomCode !== 'string' || !/^[2-9A-HJ-NP-Z]{6}$/i.test(parsed.roomCode)) return null;
    return { roomCode: parsed.roomCode.toUpperCase(), role: parsed.role === 'spectator' ? 'spectator' : 'player' };
  } catch {
    return null;
  }
}

function rememberRoom(roomCode: string, role: 'player' | 'spectator') {
  try {
    localStorage.setItem('pc-world-multiplayer-room', JSON.stringify({ roomCode, role }));
  } catch {
    // Room play and live recovery remain available when browser storage is blocked.
  }
}

function forgetRememberedRoom(roomCode?: string) {
  try {
    if (roomCode && readRememberedRoom()?.roomCode !== roomCode) return;
    localStorage.removeItem('pc-world-multiplayer-room');
  } catch {
    // The current in-memory room view must still be cleared on storage failure.
  }
}

function roleLabel(room: RoomState): string {
  if (room.role === 'spectator') return '观众席';
  return room.currentRole === 'engineer' ? '维修员 · 提交根因与处置' : '审核员 · 独立判断根因';
}

function reasonLabel(reason: string): string {
  const labels: Record<string, string> = {
    'all-rounds-resolved': '六轮题目全部完成',
    forfeit: '一名玩家超时或断线，比赛按规则判负',
    'round-timeout': '双方未在时限内完成本轮，比赛作废',
    'both-players-disconnected': '双方均断线，比赛作废',
    'room-expired': '房间等待超时',
  };
  return labels[reason] ?? reason;
}

type MultiplayerRoomProps = { onOpenAccount: () => void };

export function MultiplayerRoom({ onOpenAccount }: MultiplayerRoomProps) {
  const socketRef = useRef<WebSocket | null>(null);
  const activeRoomIdRef = useRef('');
  const activeScenarioIdRef = useRef('');
  const replayRequestIdRef = useRef('');
  const pendingRoundRef = useRef<{ key: string; matchId: string; roundIndex: number; type: RoundOperationType } | null>(null);
  const roundReceiptRef = useRef<RoundReceipt | null>(null);
  const [roundPending, setRoundPending] = useState(false);
  const [roundReceipt, setRoundReceipt] = useState<RoundReceipt | null>(null);
  const [roomReady, setRoomReady] = useState(false);
  const [restoreError, setRestoreError] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [connection, setConnection] = useState<'checking' | 'unauthenticated' | 'connecting' | 'connected' | 'reconnecting' | 'offline'>('checking');
  const [roomCode, setRoomCode] = useState('');
  const [room, setRoom] = useState<RoomState | null>(null);
  const [notice, setNotice] = useState('');
  const [connectNonce, setConnectNonce] = useState(0);
  const [selectedComponent, setSelectedComponent] = useState('');
  const [selectedActionId, setSelectedActionId] = useState('');
  const [votedRounds, setVotedRounds] = useState<string[]>([]);
  const [replayData, setReplayData] = useState<Record<string, unknown> | null>(null);
  const [replayLoading, setReplayLoading] = useState(false);
  const [replayError, setReplayError] = useState('');

  const updateRoundReceipt = useCallback((receipt: RoundReceipt | null) => {
    roundReceiptRef.current = receipt;
    setRoundReceipt(receipt);
  }, []);

  const clearRoomView = useCallback(() => {
    activeRoomIdRef.current = '';
    activeScenarioIdRef.current = '';
    replayRequestIdRef.current = '';
    pendingRoundRef.current = null;
    updateRoundReceipt(null);
    setRoundPending(false);
    setRoomReady(false);
    setSelectedComponent('');
    setSelectedActionId('');
    setReplayData(null);
    setReplayError('');
    setReplayLoading(false);
    setRoom(null);
  }, [updateRoundReceipt]);

  useEffect(() => {
    let stopped = false;
    let retryTimer: number | undefined;
    let reconnectAttempt = 0;
    let socket: WebSocket | null = null;

    const connect = async () => {
      setConnection('checking');
      try {
        const account = await getCurrentAccount();
        if (stopped) return;
        if (!account) {
          setConnection('unauthenticated');
          return;
        }
        setConnection(reconnectAttempt === 0 ? 'connecting' : 'reconnecting');
        const url = new URL('/realtime', window.location.href);
        url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
        socket = new WebSocket(url);
        let restoringRoom: { roomCode: string; role: 'player' | 'spectator' } | null = null;
        socketRef.current = socket;
        socket.onopen = () => {
          if (stopped) return;
          setRoomReady(false);
          setRestoreError(false);
          reconnectAttempt = 0;
          setConnection('connected');
          setNotice('');
          const remembered = readRememberedRoom();
          if (remembered) {
            restoringRoom = remembered;
            setRoomCode(remembered.roomCode);
            socket?.send(JSON.stringify({
              type: remembered.role === 'spectator' ? 'watch_room' : 'join_room',
              roomCode: remembered.roomCode,
            }));
          }
        };
        socket.onmessage = (event) => {
          if (stopped) return;
          let payload: Record<string, unknown>;
          try {
            payload = JSON.parse(String(event.data)) as Record<string, unknown>;
          } catch {
            setNotice('收到了无法识别的服务器消息。');
            return;
          }
          if (payload.type === 'connected') {
            setConnection('connected');
            return;
          }
          if (payload.type === 'room_joined' && typeof payload.roomCode === 'string') {
            restoringRoom = null;
            setRestoreError(false);
            const role = payload.role === 'spectator' ? 'spectator' : 'player';
            rememberRoom(payload.roomCode, role);
            setRoomCode(payload.roomCode);
            setNotice(role === 'spectator' ? '已进入观众席。投票不会改变正式结算分数。' : payload.quickMatch === true ? '已进入快速匹配队列，找到对手后自动开局。' : '已进入比赛房间。');
            return;
          }
          if (payload.type === 'room_state' && payload.room && typeof payload.room === 'object') {
            const nextRoom = payload.room as RoomState;
            const pending = pendingRoundRef.current;
            const nextKey = nextRoom.matchId + ':' + nextRoom.roundIndex;
            const receipt = roundReceiptRef.current;
            const sameReceiptRound = Boolean(receipt && receipt.matchId === nextRoom.matchId && receipt.key === nextKey && nextRoom.status === 'running');
            const ownSubmissionConfirmed = Boolean(nextRoom.side && nextRoom.submitted[nextRoom.side as 1 | 2]);
            const pendingRoundResolved = Boolean(pending && pending.type === 'submit_action' && nextRoom.matchId === pending.matchId &&
              nextRoom.history.some(result => result.roundIndex === pending.roundIndex));
            if (pending && pending.type === 'submit_action' && pending.key === nextKey && ownSubmissionConfirmed) {
              updateRoundReceipt({ ...receipt!, state: 'confirmed', detail: '服务器房间快照显示本方本轮已提交。' });
              pendingRoundRef.current = null;
              setRoundPending(false);
            } else if (pending && (pending.key !== nextKey || nextRoom.status !== 'running')) {
              updateRoundReceipt({
                key: pending.key,
                matchId: pending.matchId,
                roundIndex: pending.roundIndex,
                type: pending.type,
                state: pendingRoundResolved ? 'confirmed' : 'expired',
                detail: pendingRoundResolved
                  ? '服务器逐轮历史包含该轮裁决；该轮只有双方提交后才会推进，因此本方操作已被服务器接收。'
                  : '服务器快照已离开该轮；当前快照没有这条操作的逐项回执，无法确认它是否在断线前入账。不会自动重发。',
              });
              pendingRoundRef.current = null;
              setRoundPending(false);
            } else if (receipt && sameReceiptRound && ['sending', 'uncertain', 'not-confirmed'].includes(receipt.state) && receipt.type === 'submit_action') {
              updateRoundReceipt({ ...receipt, state: ownSubmissionConfirmed ? 'confirmed' : 'not-confirmed', detail: ownSubmissionConfirmed
                ? '服务器房间快照确认本方已提交。'
                : '服务器房间快照显示本方尚未提交。原操作未获确认，可检查当前回合后手动重新提交。' });
            } else if (receipt && sameReceiptRound && receipt.state === 'uncertain' && receipt.type === 'audience_vote') {
              updateRoundReceipt({ ...receipt, detail: '服务器恢复了当前回合快照，但观战快照只有汇总票数，不能确认本账号的票是否入账。为避免重复投票，不会自动重发。' });
            } else if (receipt && receipt.matchId === nextRoom.matchId && !sameReceiptRound &&
                ['sending', 'uncertain', 'not-confirmed'].includes(receipt.state)) {
              const resolvedSubmission = receipt.type === 'submit_action' &&
                (receipt.key === nextKey && ownSubmissionConfirmed || nextRoom.history.some(result => result.roundIndex === receipt.roundIndex));
              updateRoundReceipt({ ...receipt, state: resolvedSubmission ? 'confirmed' : 'expired', detail: resolvedSubmission
                ? '服务器逐轮历史包含该轮裁决；该轮只有双方提交后才会推进，因此本方操作已被服务器接收。'
                : '服务器已推进回合或结束比赛；这条操作没有可核对的逐项回执，不能判断是否入账。不会自动重发。' });
            }
            setRoomReady(true);
            setNow(Date.now());
            const nextScenarioId = nextRoom.matchId + ':' + nextRoom.roundIndex + ':' + (nextRoom.scenario?.id ?? '');
            if (activeScenarioIdRef.current !== nextScenarioId) {
              activeScenarioIdRef.current = nextScenarioId;
              setSelectedComponent('');
              setSelectedActionId('');
            }
            if (activeRoomIdRef.current !== nextRoom.matchId) {
              if (roundReceiptRef.current?.matchId && roundReceiptRef.current.matchId !== nextRoom.matchId) updateRoundReceipt(null);
              activeRoomIdRef.current = nextRoom.matchId;
              replayRequestIdRef.current = '';
              setReplayData(null);
              setReplayError('');
              setReplayLoading(false);
            }
            setRoom(nextRoom);
            setNotice('');
            return;
          }
          if (payload.type === 'error') {
            const pending = pendingRoundRef.current;
            const code = typeof payload.code === 'string' ? payload.code : 'server_error';
            if (restoringRoom) {
              if (code === 'room_not_found' || code === 'room_closed') {
                forgetRememberedRoom(restoringRoom.roomCode);
                restoringRoom = null;
                clearRoomView();
                setRoomCode('');
                setRestoreError(false);
                setNotice('记忆房间已失效，已返回房间列表。');
                return;
              }
              if (code === 'players_should_rejoin' && restoringRoom.role === 'spectator') {
                restoringRoom = { ...restoringRoom, role: 'player' };
                socket?.send(JSON.stringify({ type: 'join_room', roomCode: restoringRoom.roomCode }));
                return;
              }
              setRestoreError(true);
            }
            const operationErrors = pending?.type === 'submit_action'
              ? ['players_only', 'component_not_allowed', 'match_not_running', 'stale_round', 'repair_action_required', 'auditor_cannot_repair', 'repair_action_not_allowed', 'action_already_submitted', 'action_persist_failed']
              : ['spectators_only', 'match_not_running', 'stale_round', 'vote_already_cast', 'vote_persist_failed'];
            if (pending && operationErrors.includes(code)) {
              if (code === 'vote_already_cast' && pending.type === 'audience_vote') setVotedRounds(current => [...current, pending.key]);
              updateRoundReceipt({
                key: pending.key, matchId: pending.matchId, roundIndex: pending.roundIndex, type: pending.type,
                state: code === 'vote_already_cast' || code === 'action_already_submitted' ? 'confirmed'
                  : code === 'stale_round' || code === 'match_not_running' ? 'expired' : 'not-confirmed',
                detail: code === 'vote_already_cast' || code === 'action_already_submitted'
                  ? '服务器拒绝重复操作，说明本方本轮操作已存在。'
                  : code === 'stale_round' || code === 'match_not_running'
                    ? '服务器确认该操作对应的回合已经结束或失效。'
                    : '服务器返回未保存本次操作。核对当前回合后再决定是否手动提交。',
              });
              pendingRoundRef.current = null;
              setRoundPending(false);
            } else if (pending && ['server_error', 'invalid_message', 'invalid_json'].includes(code)) {
              updateRoundReceipt({
                ...pending, state: 'uncertain',
                detail: '服务器返回未关联到具体操作的错误，无法确认本次提交是否入账。不会自动重发。',
              });
              pendingRoundRef.current = null;
              setRoundPending(false);
            }
            setNotice(errorLabels[code] ?? '服务端暂时无法处理该操作。');
            return;
          }
          if (payload.type === 'room_left') {
            forgetRememberedRoom();
            clearRoomView();
            setNotice('已离开房间。');
            return;
          }
          if (payload.type === 'action_received') {
            const pending = pendingRoundRef.current;
            const receipt = roundReceiptRef.current;
            const roundIndex = typeof payload.roundIndex === 'number' ? payload.roundIndex : -1;
            const key = activeRoomIdRef.current + ':' + roundIndex;
            const source = pending?.type === 'submit_action' && pending.key === key ? pending
              : receipt?.type === 'submit_action' && receipt.key === key ? receipt : null;
            if (source) updateRoundReceipt({
              key, matchId: activeRoomIdRef.current, roundIndex, type: 'submit_action', state: 'confirmed',
              detail: '服务器已确认本轮判断。回合状态以最新房间快照为准。',
            });
            if (pending?.type === 'submit_action' && pending.key === key) {
              pendingRoundRef.current = null;
              setRoundPending(false);
            }
            setNotice('本轮操作已由服务器收录。');
          }
          if (payload.type === 'vote_received') {
            const pending = pendingRoundRef.current;
            const receipt = roundReceiptRef.current;
            const roundIndex = typeof payload.roundIndex === 'number' ? payload.roundIndex : -1;
            const key = activeRoomIdRef.current + ':' + roundIndex;
            if ((pending?.type === 'audience_vote' && pending.key === key) ||
                (receipt?.type === 'audience_vote' && receipt.key === key)) {
              setVotedRounds(current => current.includes(key) ? current : [...current, key]);
              updateRoundReceipt({ key, matchId: activeRoomIdRef.current, roundIndex, type: 'audience_vote', state: 'confirmed', detail: '服务器已确认本账号本轮投票。' });
              if (pending?.type === 'audience_vote' && pending.key === key) pendingRoundRef.current = null;
              setRoundPending(false);
            }
            setNotice('观众投票已记录。');
          }
          if (payload.type === 'match_started') setNotice('比赛已开始，双方答案会在提交前互相隐藏。');
        };
        socket.onerror = () => {
          if (!stopped) setNotice('连接异常。请检查账号会话与本机 API 服务。');
        };
        socket.onclose = (event) => {
          if (stopped) return;
          if (socketRef.current === socket) socketRef.current = null;
          setRoomReady(false);
          const pending = pendingRoundRef.current;
          if (pending) updateRoundReceipt({
            key: pending.key, matchId: pending.matchId, roundIndex: pending.roundIndex, type: pending.type, state: 'uncertain',
            detail: '提交发送后连接中断，尚未收到服务器回执。正在等待房间快照；不会自动重发。',
          });
          pendingRoundRef.current = null;
          setRoundPending(false);
          if (event.code === 4001) {
            setConnection('offline');
            setNotice('此账号已在其他窗口连接。需要在此窗口继续时，可手动重连。');
            return;
          }
          reconnectAttempt += 1;
          setConnection('reconnecting');
          retryTimer = window.setTimeout(connect, Math.min(8_000, 600 * (2 ** Math.min(reconnectAttempt, 4))));
        };
      } catch {
        if (!stopped) {
          setConnection('offline');
          setNotice('无法连接账号或实时服务。请确认 API 与数据库容器正在运行。');
        }
      }
    };

    void connect();
    return () => {
      stopped = true;
      setRoomReady(false);
      pendingRoundRef.current = null;
      setRoundPending(false);
      if (retryTimer !== undefined) window.clearTimeout(retryTimer);
      socket?.close(1000, 'mode changed');
      socketRef.current = null;
    };
  }, [connectNonce, clearRoomView, updateRoundReceipt]);

  const selectedAction = room?.scenario?.actionOptions.some((action) => action.id === selectedActionId)
    ? selectedActionId
    : room?.scenario?.actionOptions[0]?.id ?? '';
  const completedMatchId = room?.status === 'completed' ? room.matchId : '';
  const roundDeadline = room?.status === 'running' && room.roundDeadlineAt ? Date.parse(room.roundDeadlineAt) : NaN;
  useEffect(() => {
    if (!Number.isFinite(roundDeadline)) return;
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [roundDeadline]);
  const secondsLeft = Number.isFinite(roundDeadline) ? Math.max(0, Math.ceil((roundDeadline - now) / 1000)) : null;
  const uncertainCurrentVote = Boolean(room && roundReceipt && roundReceipt.matchId === room.matchId &&
    roundReceipt.roundIndex === room.roundIndex && roundReceipt.type === 'audience_vote' &&
    (roundReceipt.state === 'uncertain' || roundReceipt.state === 'sending'));
  const canSubmitRound = connection === 'connected' && roomReady && !roundPending && secondsLeft !== null && secondsLeft > 0;
  useEffect(() => {
    if (!completedMatchId || replayRequestIdRef.current === completedMatchId) return;
    replayRequestIdRef.current = completedMatchId;
    let active = true;
    setReplayData(null);
    setReplayError('');
    setReplayLoading(true);
    fetch('/api/matches/' + encodeURIComponent(completedMatchId) + '/replay', { credentials: 'include' })
      .then(async (response) => {
        const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
        if (!response.ok) throw new Error(typeof payload.error === 'string' ? payload.error : 'replay_unavailable');
        return payload.replay as Record<string, unknown>;
      })
      .then((value) => { if (active) setReplayData(value); })
      .catch(() => { if (active) setReplayError('服务端回放暂不可读；房间内的逐轮结算仍保留。'); })
      .finally(() => { if (active) setReplayLoading(false); });
    return () => { active = false; };
  }, [completedMatchId]);

  function sendMessage(payload: Record<string, unknown>) {
    const socket = socketRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      setNotice('实时连接尚未就绪。');
      return false;
    }
    try {
      socket.send(JSON.stringify(payload));
      return true;
    } catch {
      setNotice('实时操作未能发送，请等待重连。');
      return false;
    }
  }

  function sendRoundMessage(type: 'submit_action' | 'audience_vote', fields: Record<string, unknown>) {
    if (!room || room.status !== 'running' || !canSubmitRound || pendingRoundRef.current ||
        !Number.isFinite(roundDeadline) || Date.now() >= roundDeadline) {
      setNotice('连接或本轮状态尚未就绪，请等待服务器更新。');
      return;
    }
    const key = room.matchId + ':' + room.roundIndex;
    pendingRoundRef.current = { key, matchId: room.matchId, roundIndex: room.roundIndex, type };
    setRoundPending(true);
    updateRoundReceipt({ key, matchId: room.matchId, roundIndex: room.roundIndex, type, state: 'sending', detail: '已发送到实时连接，尚未收到服务器确认。' });
    if (!sendMessage({ type, roundIndex: room.roundIndex, ...fields })) {
      pendingRoundRef.current = null;
      setRoundPending(false);
      updateRoundReceipt({ key, matchId: room.matchId, roundIndex: room.roundIndex, type, state: 'not-confirmed', detail: '实时连接没有接受本次发送；服务器尚未确认。可检查连接后手动重试。' });
    }
  }

  function requestRoom(type: 'join_room' | 'watch_room') {
    const normalized = roomCode.trim().toUpperCase();
    if (!/^[2-9A-HJ-NP-Z]{6}$/.test(normalized)) {
      setNotice('请输入 6 位房间号（不含容易混淆的字符）。');
      return;
    }
    setRoomCode(normalized);
    sendMessage({ type, roomCode: normalized });
  }

  const ownSubmitted = room?.side ? room.submitted[room.side as 1 | 2] : false;
  const currentVoteKey = room ? room.matchId + ':' + room.roundIndex : '';
  const alreadyVoted = Boolean(currentVoteKey && votedRounds.includes(currentVoteKey));
  const connectionLabel: Record<typeof connection, string> = {
    checking: '检查账号', unauthenticated: '需要登录', connecting: '正在连接',
    connected: '实时服务在线', reconnecting: '断线重连中', offline: '服务不可用',
  };

  return (
    <section className="multiplayer-page" aria-labelledby="multiplayer-title">
      <header className="multiplayer-heading">
        <div>
          <div className="eyebrow"><span className="eyebrow-line" /> SERVER-AUTHORITATIVE MATCH</div>
          <h1 id="multiplayer-title">真人竞技房间</h1>
          <p>两位玩家轮流担任维修员与审核员，通过同一组硬件病例竞赛。服务端保存指令、校验答案、结算分数并生成回放。</p>
        </div>
        <div className="multiplayer-connect-actions">
          <span className={'multiplayer-connection multiplayer-connection-' + connection}>{connectionLabel[connection]}</span>
          {(connection === 'offline' || connection === 'reconnecting' || restoreError) && <button className="secondary-button" onClick={() => setConnectNonce((value) => value + 1)}>立即重连</button>}
        </div>
      </header>

      {!room ? (
        <section className="multiplayer-lobby">
          <div className="multiplayer-card multiplayer-create-card multiplayer-quick-match-card">
            <span className="card-kicker">QUICK MATCH</span>
            <h2>立即寻找对手</h2>
            <p>系统按排队先后匹配在线玩家。找到对手后自动开局，双方轮换维修与审核。</p>
            <button className="primary-button" onClick={() => sendMessage({ type: 'quick_match' })} disabled={connection !== 'connected'}>快速匹配 <span>⚡</span></button>
          </div>
          <div className="multiplayer-card multiplayer-create-card">
            <span className="card-kicker">PLAYER ROOM</span>
            <h2>创建私人房间</h2>
            <p>创建后会得到一个六位房间号。把房间号分享给另一位已登录玩家。</p>
            <button className="primary-button" onClick={() => sendMessage({ type: 'create_room' })} disabled={connection !== 'connected'}>创建房间 <span>→</span></button>
          </div>
          <div className="multiplayer-card">
            <span className="card-kicker">JOIN OR WATCH</span>
            <h2>加入房间</h2>
            <label className="multiplayer-room-entry">房间号
              <input value={roomCode} onChange={(event) => setRoomCode(event.target.value.toUpperCase().replace(/[^2-9A-HJ-NP-Z]/g, '').slice(0, 6))} placeholder="例如 7K4M2Q" maxLength={6} />
            </label>
            <div className="multiplayer-entry-actions">
              <button className="secondary-button" onClick={() => requestRoom('join_room')} disabled={connection !== 'connected'}>作为玩家加入</button>
              <button className="secondary-button" onClick={() => requestRoom('watch_room')} disabled={connection !== 'connected'}>进入观众席</button>
            </div>
          </div>
          <div className="multiplayer-card multiplayer-rules-card">
            <span className="card-kicker">MATCH RULES</span>
            <h2>六轮交替角色</h2>
            <ul>
              <li>维修员选病根并提交处置；审核员独立判断同一病根。</li>
              <li>双方提交前看不到对方答案；服务端揭晓根因并评分。</li>
              <li>观众每轮投一票，投票只作互动展示，不影响正式赛分。</li>
              <li>比赛操作和回放写入 PostgreSQL；异常断线有重连期限和判负规则。</li>
            </ul>
          </div>
        </section>
      ) : (
        <div className="multiplayer-match-grid">
          <main className="multiplayer-match-main">
            <section className="multiplayer-card multiplayer-room-card">
              <div className="multiplayer-room-top">
                <div><span className="card-kicker">ROOM CODE</span><strong className="multiplayer-room-code">{room.roomCode}</strong></div>
                <button className="text-button" disabled={connection !== 'connected' || !roomReady || roundPending} onClick={() => sendMessage({ type: 'leave_room' })}>{room.quickMatch && room.status === 'waiting' ? '取消匹配' : '离开房间'}</button>
              </div>
              <div className="multiplayer-players">
                {[1, 2].map((side) => {
                  const player = room.players.find((item) => item.side === side);
                  return <div className="multiplayer-player" key={side}><span>阵营 {side}</span><strong>{player?.nickname ?? '等待玩家加入'}</strong><i className={player?.connected ? 'multiplayer-online' : ''}>{player ? player.connected ? '在线' : '断线重连中' : '空位'}</i></div>;
                })}
              </div>
              <div className="multiplayer-match-meta"><span>{room.spectatorCount} 名观众</span><span>规则 {room.rulesVersion}</span><span>本局 {room.history.length} / {room.totalRounds} 轮</span></div>
              {room.status === 'waiting' && room.quickMatch && <p className="multiplayer-waiting multiplayer-queue-status" role="status">{room.players.length < 2 ? '正在寻找在线对手，匹配成功后自动开始。' : '已找到对手，正在建立战局。'}</p>}
              {room.status === 'waiting' && room.host && (!room.quickMatch || room.players.length === 2) && (
                <button className="primary-button multiplayer-start" onClick={() => sendMessage({ type: 'start_match' })} disabled={connection !== 'connected' || !roomReady || room.players.length < 2 || room.players.some((player) => !player.connected)}>开始比赛 <span>→</span></button>
              )}
              {room.status === 'waiting' && !room.host && !room.quickMatch && <p className="multiplayer-waiting">房主开始后进入首轮。请保持当前页面连接。</p>}
              {room.status === 'abandoned' && <p className="multiplayer-waiting">房间已过期或被房主关闭。</p>}
              {room.status === 'void' && <p className="multiplayer-waiting">本局作废：{reasonLabel(room.result?.reason ?? '比赛中断')}。</p>}
            </section>

            {room.status === 'running' && room.scenario && (
              <section className="multiplayer-card multiplayer-scenario-card">
                <div className="multiplayer-round-top"><span className="card-kicker">ROUND {String(room.roundIndex + 1).padStart(2, '0')} / {room.totalRounds}</span><span className="multiplayer-role-badge">{roleLabel(room)}</span></div>
                <p className="multiplayer-round-clock" aria-live="off">{!roomReady || connection !== 'connected'
                  ? '等待重连并同步房间状态'
                  : secondsLeft === null || secondsLeft === 0 ? '本轮时间已到，等待服务器裁决' : `本轮剩余约 ${secondsLeft} 秒 · 以服务器裁决为准`}</p>
                {roundReceipt?.matchId === room.matchId && <div className={'multiplayer-round-receipt multiplayer-round-receipt-' + roundReceipt.state} role="status" aria-live="polite">
                  <strong>{roundReceipt.state === 'sending' ? '等待服务器确认'
                    : roundReceipt.state === 'uncertain' ? '操作尚未确认'
                      : roundReceipt.state === 'not-confirmed' ? '服务器未确认本次操作'
                        : roundReceipt.state === 'confirmed' ? '服务器已确认操作' : '该轮已过期'}</strong>
                  <span>第 {roundReceipt.roundIndex + 1} 轮 · {roundReceipt.type === 'submit_action' ? '玩家提交' : '观众投票'} · {roundReceipt.detail}</span>
                </div>}
                <h2>{room.scenario.title}</h2>
                <div className="multiplayer-clue"><span>共同病例线索</span><p>{room.scenario.clue}</p></div>
                {room.role === 'player' && !ownSubmitted ? (
                  <>
                    <fieldset className="multiplayer-choice-fieldset" disabled={!canSubmitRound}>
                      <legend>{room.currentRole === 'engineer' ? '你认为最上游的病根是？' : '独立审核：你认为病根是？'}</legend>
                      <div className="multiplayer-choice-grid">
                        {room.scenario.choices.map((choice) => (
                          <button className={selectedComponent === choice.id ? 'multiplayer-choice multiplayer-choice-active' : 'multiplayer-choice'} key={choice.id} onClick={() => setSelectedComponent(choice.id)}>{choice.label}</button>
                        ))}
                      </div>
                    </fieldset>
                    {room.currentRole === 'engineer' && (
                    <label className="multiplayer-action-select">处置动作
                        <select value={selectedAction} disabled={!canSubmitRound} onChange={(event) => setSelectedActionId(event.target.value)}>
                          {room.scenario.actionOptions.map((action) => <option value={action.id} key={action.id}>{action.label}</option>)}
                        </select>
                      </label>
                    )}
                    <button className="primary-button multiplayer-submit" onClick={() => sendRoundMessage('submit_action', {
                      component: selectedComponent,
                      ...(room.currentRole === 'engineer' ? { repairActionId: selectedAction } : {}),
                    })} disabled={!canSubmitRound || !selectedComponent || (room.currentRole === 'engineer' && !selectedAction)}>{roundPending ? '等待服务器确认…' : '提交本轮判断'} <span>→</span></button>
                  </>
                ) : room.role === 'player' ? (
                  <div className="multiplayer-submitted"><strong>本轮答案已锁定</strong><span>等待另一位玩家提交。服务器不会提前泄露任何一方的选择。</span></div>
                ) : (
                  <div className="multiplayer-audience-vote">
                    <strong>观众投票 · 哪一方本轮表现更好？</strong>
                    <div><button onClick={() => {
                      sendRoundMessage('audience_vote', { side: 1 });
                    }} disabled={alreadyVoted || !canSubmitRound}>{uncertainCurrentVote ? '手动重试阵营 1' : '支持阵营 1'} · {room.voteCounts[1] ?? 0}</button><button onClick={() => {
                      sendRoundMessage('audience_vote', { side: 2 });
                    }} disabled={alreadyVoted || !canSubmitRound}>{uncertainCurrentVote ? '手动重试阵营 2' : '支持阵营 2'} · {room.voteCounts[2] ?? 0}</button></div>
                    <small>{uncertainCurrentVote ? '原投票回执未能确认，房间快照不提供逐账号票据。不会自动重发；如仍要投票，请明确手动点击一次。' : '每个账号每轮一票，投票不改变裁判分数。'}</small>
                  </div>
                )}
                <div className="multiplayer-scoreboard"><div><span>阵营 1</span><strong>{room.scores[1]}</strong></div><div><span>阵营 2</span><strong>{room.scores[2]}</strong></div></div>
                <div className="multiplayer-submit-status"><span>阵营 1：{room.submitted[1] ? '已提交' : '等待提交'}</span><span>阵营 2：{room.submitted[2] ? '已提交' : '等待提交'}</span></div>
              </section>
            )}

            {room.lastRoundResult && (
              <section className="multiplayer-card multiplayer-round-result">
                <span className="card-kicker">LATEST SERVER RULING</span>
                <h2>上一轮裁决 · 病根是{room.lastRoundResult.rootCause}</h2>
                <p>维修员阵营 {room.lastRoundResult.engineerSide}：{room.lastRoundResult.engineer.causeCorrect ? '病根正确' : '病根错误'}，{room.lastRoundResult.engineer.treatmentCorrect ? '处置匹配' : '处置未匹配'}，+{room.lastRoundResult.engineer.points} 分。</p>
                <p>审核员阵营 {room.lastRoundResult.auditorSide}：{room.lastRoundResult.auditor.causeCorrect ? '判断正确' : '判断错误'}，+{room.lastRoundResult.auditor.points} 分。</p>
              </section>
            )}

            {room.status === 'completed' && room.result && (
              <section className="multiplayer-card multiplayer-final-result">
                <span className="card-kicker">SERVER VERIFIED RESULT</span>
                <h2>{room.result.winnerSide ? '阵营 ' + room.result.winnerSide + ' 获胜' : '比赛平局'}</h2>
                <p>{reasonLabel(room.result.reason)} · 正式成绩由服务器规则计算。</p>
                <div className="multiplayer-scoreboard"><div><span>阵营 1</span><strong>{room.result.finalScores[1]}</strong></div><div><span>阵营 2</span><strong>{room.result.finalScores[2]}</strong></div></div>
                <div className="multiplayer-replay-status">{replayLoading ? '正在读取服务器回放…' : replayData ? '服务器回放已验证并读取。' : replayError || '逐轮回放保存在服务器比赛记录中。'}</div>
                {replayData && <pre className="multiplayer-replay-meta">{JSON.stringify({ id: replayData.id, seed: replayData.seed, rules_version: replayData.rules_version, rounds: room.history.length }, null, 2)}</pre>}
                <button className="secondary-button" onClick={() => sendMessage({ type: 'leave_room' })}>回到房间列表</button>
              </section>
            )}
          </main>

          <aside className="multiplayer-match-side">
            <section className="multiplayer-card">
              <span className="card-kicker">MATCH SCORE</span><h2>服务器计分板</h2>
              <div className="multiplayer-scoreboard"><div><span>阵营 1</span><strong>{room.scores[1]}</strong></div><div><span>阵营 2</span><strong>{room.scores[2]}</strong></div></div>
              <p className="multiplayer-score-note">维修员：病根 70 分，病根与处置都正确共 100 分。审核员：独立判断正确 100 分。双方角色逐轮交换。</p>
            </section>
            <section className="multiplayer-card">
              <span className="card-kicker">ROUND REPLAY</span><h2>逐轮裁决记录</h2>
              {room.history.length ? <ol className="multiplayer-history">{room.history.map((item) => <li key={item.roundIndex}><b>R{item.roundIndex + 1}</b><span>{item.title} · 病根 {item.rootCause}</span><small>维修 {item.engineer.points} / 审核 {item.auditor.points}</small></li>)}</ol> : <p className="multiplayer-empty-history">每轮双方提交后，裁判结果会在这里记录。</p>}
            </section>
            <section className="multiplayer-card multiplayer-safety-card"><span className="card-kicker">DATA & CONNECTION</span><p>房间只接收登录账号的白名单操作。断线后可用同一账号和房间号重连；超过宽限期会按比赛规则判定。</p></section>
          </aside>
        </div>
      )}

      {connection === 'unauthenticated' && (
        <div className="multiplayer-auth-gate"><strong>真人比赛需要登录账号</strong><span>登录后服务端才会创建身份、校验操作并保存正式战绩。</span><button className="primary-button" onClick={onOpenAccount}>登录或注册</button><button className="secondary-button" onClick={() => setConnectNonce((value) => value + 1)}>登录后重新连接</button></div>
      )}
      {notice && <div className="multiplayer-notice" role="status">{notice}</div>}
    </section>
  );
}
