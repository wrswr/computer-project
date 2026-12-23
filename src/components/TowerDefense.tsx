import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { fingerprintStringsMatch } from '../simulation/engine';
import {
  createTowerDefenseReplay,
  createTowerDefenseState,
  defenseLaneLabels,
  defenseLanes,
  defenseWavesFor,
  normalizeDefenseRelease,
  BUILTIN_DEFENSE_CONTENT_VERSION,
  reconfigureDefenseNode,
  resolveTowerDefenseWave,
  replayTowerDefense,
  restoreTowerDefenseCheckpoint,
  towerDefenseStateFingerprint,
  setInitialDefenseNode,
  type DefenseLane,
  type DefenseOutcome,
  type DefenseRelease,
  type DefenseChallenge,
  type TowerDefenseCommand,
  type TowerDefenseReplay,
  type TowerDefenseState,
} from '../simulation/tower-defense';
import { DefenseMapScene } from '../scene/GameStages';
import { DefenseChainReview, defaultDefenseReviewLane } from './DefenseChainReview';
import { DefenseRematchComparison } from './DefenseRematchComparison';
import { DefenseTacticalPlan, type DefensePlanAction } from './DefenseTacticalPlan';
import type { DefenseActionCue } from '../scene/DefenseFeedback';
import { playGameSfx } from '../audio/game-sfx';
import { towerDefenseWorldDocumentSchema } from '../../apps/api/tower-defense-content.mjs';
import { fetchLatestModeCatalog } from '../storage/content-release';
import './TowerDefense.css';
import {
  ApiError,
  completeTowerDefenseRun,
  createTowerDefenseRun,
  getLeaderboard,
  type RankedTowerDefenseRun,
} from '../storage/cloud-progress';

function describeDefenseCommand(command: TowerDefenseCommand, index: number, commands: TowerDefenseCommand[]) {
  if (command.type === 'deploy') return `部署 ${defenseLaneLabels[command.lane]} 至机位 0${command.slot + 1}`;
  if (command.type === 'resolve') {
    const wave = commands.slice(0, index + 1).filter((item) => item.type === 'resolve').length;
    return `迎击第 ${wave} 波`;
  }
  const lane = command.action.type === 'upgrade' ? '升级容量' : `改装为 ${defenseLaneLabels[command.action.lane]}`;
  return `机位 0${command.slot + 1} · ${lane}`;
}

type TowerDefenseProps = {
  bestScore: number;
  wins: number;
  bestReplay: TowerDefenseReplay | null;
  checkpoint: TowerDefenseReplay | null;
  autoPlaySavedReplay?: boolean;
  onAutoReplayStarted?: () => void;
  onCheckpointChange: (checkpoint: TowerDefenseReplay | null) => void;
  onComplete: (won: boolean, score: number, replay: TowerDefenseReplay) => void;
  onRequireLogin: () => void;
};

type TowerDefenseLeaderboardEntry = Awaited<ReturnType<typeof getLeaderboard>>[number];
type PendingTowerSubmission = { run: RankedTowerDefenseRun; replay: TowerDefenseReplay };

const coachOpeningLanes: DefenseLane[] = ['memory', 'storage', 'cpu'];
const trainingRivalScore = 80;
const tacticalIntel: Record<string, string> = {
  'memory-surge': '本波盯住两条链：内存先承接工作集，余量才会转成存储分页。看预演确认压力会不会连锁外泄。',
  'storage-queue': '内存缓冲只能减少重复分页；磁盘队列本身繁忙时，保存与读取仍会排队。',
  'render-rush': '显卡渲染量上升时，CPU 也要持续提交指令。两边都看一眼，别只追 GPU 算力。',
  'thermal-front': '散热余量耗尽会触发 CPU 降频，热量会继续压低整机输出。',
  'power-spike': '电源是上游瓶颈：余量不足会同时限制 CPU 和 GPU。',
};

function createCoachOpeningState(release?: DefenseRelease): TowerDefenseState {
  let state = createTowerDefenseState(release);
  for (const [slot, lane] of coachOpeningLanes.entries()) {
    state = setInitialDefenseNode(state, slot, lane).state;
  }
  return state;
}

export function TowerDefense({ bestScore, wins, bestReplay, checkpoint, autoPlaySavedReplay = false, onAutoReplayStarted, onCheckpointChange, onComplete, onRequireLogin }: TowerDefenseProps) {
  const [publishedRelease, setPublishedRelease] = useState<DefenseRelease>();
  const [pinnedGame, setGame] = useState<TowerDefenseState | null>(() => checkpoint ? restoreTowerDefenseCheckpoint(checkpoint) : null);
  const [resumedThisVisit, setResumedThisVisit] = useState(() => Boolean(checkpoint && restoreTowerDefenseCheckpoint(checkpoint)));
  const checkpointChangeRef = useRef(onCheckpointChange);
  useEffect(() => { checkpointChangeRef.current = onCheckpointChange; }, [onCheckpointChange]);
  const game = pinnedGame ?? createTowerDefenseState(publishedRelease);
  const [runStartingBestScore, setRunStartingBestScore] = useState(bestScore);
  const [replayPreview, setReplayPreview] = useState<TowerDefenseState | null>(null);
  const autoReplayStarted = useRef(false);
  useEffect(() => {
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(4000)]);
    void fetchLatestModeCatalog('tower-defense', ['hardware-defense'], (document) => {
      const parsed = towerDefenseWorldDocumentSchema.safeParse(document);
      return parsed.success ? parsed.data.challenge as DefenseChallenge : null;
    }, signal).then((release) => {
      if (!release || signal.aborted) return;
      const validated = normalizeDefenseRelease({ contentVersion: release.contentVersion, challenge: release.entries[0] });
      if (validated) setPublishedRelease(validated);
    });
    return () => controller.abort();
  }, []);
  const waveTimer = useRef<number | null>(null);
  const [engaged, setEngaged] = useState(false);
  const [battleOutcome, setBattleOutcome] = useState<DefenseOutcome | null>(null);
  useEffect(() => () => {
    if (waveTimer.current !== null) window.clearTimeout(waveTimer.current);
  }, []);
  const [slot, setSlot] = useState(0);
  const [focusedSlot, setFocusedSlot] = useState<number | null>(null);
  const [actionCue, setActionCue] = useState<DefenseActionCue | null>(null);
  const cueSequence = useRef(0);
  const cueTimer = useRef<number | null>(null);
  useEffect(() => () => { if (cueTimer.current !== null) window.clearTimeout(cueTimer.current); }, []);
  function showActionCue(slotIndex: number, kind: DefenseActionCue['kind']) {
    if (cueTimer.current !== null) window.clearTimeout(cueTimer.current);
    setActionCue({ id: ++cueSequence.current, slot: slotIndex, kind });
    cueTimer.current = window.setTimeout(() => { setActionCue(null); cueTimer.current = null; }, 700);
  }
  const [maintenanceMenuOpen, setMaintenanceMenuOpen] = useState(false);
  const [plan, setPlan] = useState<{ slot: number; waveIndex: number; action: DefensePlanAction } | null>(null);
  const maintenanceMenuRef = useRef<HTMLDivElement>(null);
  const battlefieldRef = useRef<HTMLDivElement>(null);
  const resolveButtonRef = useRef<HTMLButtonElement>(null);
  const [feedback, setFeedback] = useState('');
  const [reviewWave, setReviewWave] = useState<number | null>(null);
  const [reviewSelection, setReviewSelection] = useState<{ outcome: DefenseOutcome; lane: DefenseLane } | null>(null);
  const [rematchBaseline, setRematchBaseline] = useState<TowerDefenseState | null>(null);
  const [replayStatus, setReplayStatus] = useState('');
  const [rankedRun, setRankedRun] = useState<RankedTowerDefenseRun | null>(null);
  const [rankedBusy, setRankedBusy] = useState(false);
  const [rankedSubmitting, setRankedSubmitting] = useState(false);
  const [rankedStatus, setRankedStatus] = useState('');
  const [pendingSubmission, setPendingSubmission] = useState<PendingTowerSubmission | null>(null);
  useEffect(() => {
    if (game.commandLog.length === 0) return;
    checkpointChangeRef.current(game.finished || rankedRun ? null : createTowerDefenseReplay(game));
  }, [game, rankedRun]);
  const [leaderboardEntries, setLeaderboardEntries] = useState<TowerDefenseLeaderboardEntry[]>([]);
  const [leaderboardLoading, setLeaderboardLoading] = useState(true);
  const [leaderboardError, setLeaderboardError] = useState(false);
  useEffect(() => {
    let active = true;
    void getLeaderboard('tower-defense').then((entries) => {
      if (active) {
        setLeaderboardEntries(entries);
        setLeaderboardError(false);
      }
    }).catch(() => {
      if (active) setLeaderboardError(true);
    }).finally(() => {
      if (active) setLeaderboardLoading(false);
    });
    return () => { active = false; };
  }, []);
  const viewGame = replayPreview ?? game;
  const defenseWaves = defenseWavesFor(viewGame);
  const wave = defenseWaves[viewGame.waveIndex];
  const tacticalIntelText = wave ? tacticalIntel[wave.id] ?? wave.lesson : '';
  const forecast = !viewGame.finished && viewGame.nodes.every(Boolean)
    ? resolveTowerDefenseWave(viewGame).state.outcomes.at(-1) ?? null
    : null;
  const visibleWaveIndex = viewGame.finished && reviewWave !== null ? reviewWave : viewGame.waveIndex;
  const bossVisible = visibleWaveIndex >= defenseWaves.length - 1;
  const leaderScore = Number(leaderboardEntries[0]?.best_score ?? 0);
  const chaseScore = leaderScore || trainingRivalScore;
  const chaseName = leaderScore ? '赛季榜首' : '铁壁教官';
  const chaseLabel = leaderScore ? '赛季榜首线' : '铁壁教官训练线';
  const nextScoreTarget = bestScore < 60 ? 60 : bestScore < 75 ? 75 : bestScore < 85 ? 85 : bestScore < 95 ? 95 : bestScore < 100 ? 100 : 100;
  const chaseText = bestScore === 0
    ? '首战先守住核心拿下 60 分，再向' + chaseName + '的 ' + chaseScore + ' 分发起冲击。'
    : bestScore < chaseScore
      ? '本机最佳 ' + bestScore + ' 分 · 超越' + chaseLabel + '还差 ' + (chaseScore - bestScore) + ' 分。'
      : '已追平或超过' + chaseLabel + ' · 下一段位目标 ' + nextScoreTarget + ' 分。';
  const chaseProgress = Math.min(100, Math.round(bestScore / chaseScore * 100));
  const resultChaseText = viewGame.won
    ? (viewGame.score >= chaseScore
      ? '目标线已突破 · 本局 ' + viewGame.score + ' 分' + (viewGame.score > runStartingBestScore ? ' · 新纪录 +' + (viewGame.score - runStartingBestScore) : '') + ' · 下一目标 ' + nextScoreTarget + ' 分。'
      : '复仇目标：再提高 ' + (chaseScore - viewGame.score) + ' 分，击败' + chaseLabel + '。无损拦截会直接推高结算分。')
    : '复仇情报：' + (viewGame.outcomes.at(-1)?.lesson ?? '先读负载预警，调整最上游的硬件节点，再部署出击。');
  const nextWinBadge = wins < 1 ? 1 : wins < 3 ? 3 : wins < 5 ? 5 : wins < 10 ? 10 : Math.ceil((wins + 1) / 5) * 5;
  const setupComplete = game.nodes.every(Boolean);
  const reportIndex = reviewWave ?? viewGame.outcomes.length - 1;
  const latestOutcome = viewGame.outcomes[reportIndex];
  const reviewLane = viewGame.finished && latestOutcome
    ? (reviewSelection?.outcome === latestOutcome ? reviewSelection.lane : defaultDefenseReviewLane(latestOutcome))
    : null;
  const previousOutcome = replayPreview ? undefined : rematchBaseline?.outcomes[reportIndex];
  const lossWaveIndex = !viewGame.won && viewGame.finished ? viewGame.outcomes.reduce((worst, outcome, index, outcomes) =>
    outcome.damage > outcomes[worst].damage ? index : worst, 0) : null;
  const lossWave = lossWaveIndex === null ? undefined : viewGame.outcomes[lossWaveIndex];
  const reviewedOutcome = reviewWave === null ? undefined : latestOutcome;
  const displayedIntegrity = reviewedOutcome?.integrity ?? viewGame.integrity;
  const maintenanceMenuVisible = maintenanceMenuOpen && viewGame === game && game.waveIndex > 0 && !game.finished && !engaged;
  const selectedNode = game.nodes[slot];
  const visiblePlan = plan && plan.slot === slot && plan.waveIndex === game.waveIndex &&
    !engaged && !game.finished && viewGame === game ? plan : null;
  const proposedPlan = visiblePlan
    ? visiblePlan.action.type === 'upgrade'
      ? selectedNode ? { slot: visiblePlan.slot, lane: selectedNode.lane, kind: 'upgrade' as const } : null
      : { slot: visiblePlan.slot, lane: visiblePlan.action.lane, kind: visiblePlan.action.type }
    : null;

  useLayoutEffect(() => {
    if (!maintenanceMenuVisible) return;
    const menu = maintenanceMenuRef.current;
    const battlefield = battlefieldRef.current;
    if (!menu || !battlefield) return;

    const positionMenu = () => {
      const slotButton = battlefield.querySelector<HTMLButtonElement>(`[data-tower-slot="${slot}"]`);
      if (!slotButton) return;
      const fieldRect = battlefield.getBoundingClientRect();
      const slotRect = slotButton.getBoundingClientRect();
      const halfWidth = menu.offsetWidth / 2;
      const center = slotRect.left + slotRect.width / 2 - fieldRect.left;
      menu.style.left = `${Math.max(halfWidth + 8, Math.min(battlefield.clientWidth - halfWidth - 8, center))}px`;

      const anchorTop = slotRect.top - fieldRect.top;
      const menuHeight = menu.offsetHeight;
      const canOpenAbove = anchorTop >= menuHeight + 22;
      menu.dataset.placement = canOpenAbove ? 'above' : 'below';
      menu.style.top = `${canOpenAbove ? anchorTop - 8 : slotRect.bottom - fieldRect.top + 8}px`;
    };

    positionMenu();
    const observer = new ResizeObserver(positionMenu);
    observer.observe(battlefield);
    const firstAction = menu.querySelector<HTMLButtonElement>('button:not(:disabled)');
    firstAction?.focus({ preventScroll: true });
    return () => observer.disconnect();
  }, [maintenanceMenuVisible, slot]);

  function focusSlotNavigation(slotIndex: number) {
    window.requestAnimationFrame(() => battlefieldRef.current?.querySelector<HTMLButtonElement>(`[data-tower-slot="${slotIndex}"]`)?.focus({ preventScroll: true }));
  }

  function selectSlot(nextSlot: number) {
    setPlan(null);
    setSlot(nextSlot);
    if (game.waveIndex > 0 && !game.finished && !engaged && !replayPreview) setMaintenanceMenuOpen(true);
  }

  function propose(action: DefensePlanAction) {
    if (engaged || game.finished || replayPreview) return;
    setPlan({ slot, waveIndex: game.waveIndex, action });
    setMaintenanceMenuOpen(false);
  }

  function cancelPlan() {
    setPlan(null);
    if (game.waveIndex > 0) setMaintenanceMenuOpen(true);
    else focusSlotNavigation(slot);
  }

  function confirmPlan() {
    if (!visiblePlan) return;
    const { action, slot: plannedSlot } = visiblePlan;
    setPlan(null);
    if (action.type === 'deploy') {
      deploy(plannedSlot, action.lane);
      focusSlotNavigation(plannedSlot);
    }
    else if (action.type === 'upgrade') adjust(plannedSlot, action);
    else adjust(plannedSlot, { type: 'replace', lane: action.lane });
  }

  function deployCoachOpening() {
    if (waveTimer.current !== null) return;
    setPlan(null);
    setReplayPreview(null);
    setResumedThisVisit(false);
    setGame(createCoachOpeningState(game.release));
    setSlot(0);
    setFeedback('教官已布置内存、存储、CPU。先看第一波如何把工作集压力传进存储，再用每波预警改写防线。');
  }

  function startRematch(useCoach: boolean) {
    const previousRun = viewGame;
    const release = previousRun.release;
    restart();
    setRematchBaseline(previousRun);
    let opening = useCoach ? createCoachOpeningState(release) : createTowerDefenseState(release);
    if (!useCoach) {
      for (const [index, node] of (previousRun.outcomes[0]?.nodes ?? []).entries()) {
        if (node) opening = setInitialDefenseNode(opening, index, node.lane).state;
      }
    }
    setGame(opening);
    setFeedback(useCoach ? '教官已布置内存、存储、CPU。每波结算会和上一局对照。' : '同一战场、同一起始阵型。试着改变波间维护，再比较战损。');
    window.requestAnimationFrame(() => {
      resolveButtonRef.current?.focus();
    });
  }

  function deploy(slotIndex: number, value: string) {
    if (!value) return;
    const result = setInitialDefenseNode(game, slotIndex, value as DefenseLane);
    if (!result.accepted) {
      setFeedback(result.reason ?? '部署失败。');
      return;
    }
    setReplayPreview(null);
    setGame(result.state);
    showActionCue(slotIndex, 'deploy');
    setFeedback(`机位 0${slotIndex + 1} 已部署${defenseLaneLabels[value as DefenseLane]}。`);
    playGameSfx('ui');
  }

  function adjust(slotIndex: number, action: { type: 'upgrade' } | { type: 'replace'; lane: DefenseLane }) {
    const result = reconfigureDefenseNode(game, slotIndex, action);
    if (!result.accepted) {
      setFeedback(result.reason ?? '维护操作未执行。');
      return;
    }
    setReplayPreview(null);
    setGame(result.state);
    showActionCue(slotIndex, action.type === 'upgrade' ? 'upgrade' : 'replace');
    setMaintenanceMenuOpen(false);
    focusSlotNavigation(slotIndex);
    setFeedback(action.type === 'upgrade' ? '维护完成：节点容量已提高。' : '维护完成：节点已重新分配。');
    playGameSfx('correct');
  }

  function resolveWave() {
    if (waveTimer.current !== null) return;
    const result = resolveTowerDefenseWave(game);
    if (!result.accepted) {
      setFeedback(result.reason ?? '无法推进当前波次。');
      return;
    }
    // The wave command is accepted before the presentation delay. Persist the
    // resolved non-final state now so a refresh/unmount during the 1.8 s battle
    // animation cannot leave the previous wave as the resumable checkpoint.
    if (!result.state.finished && !rankedRun) checkpointChangeRef.current(createTowerDefenseReplay(result.state));
    setPlan(null);
    setMaintenanceMenuOpen(false);
    setBattleOutcome(result.state.outcomes.at(-1) ?? null);
    setEngaged(true);
    setFeedback('');
    playGameSfx('incoming');
    waveTimer.current = window.setTimeout(() => {
      waveTimer.current = null;
      setGame(result.state);
      setEngaged(false);
      const outcome = result.state.outcomes.at(-1);
      if (outcome) {
        setFeedback(outcome.damage ? '核心受损 −' + outcome.damage : '本波全部拦截');
        playGameSfx(outcome.damage ? 'impact' : 'blocked');
      }
      if (result.state.finished) {
        playGameSfx(result.state.won ? 'victory' : 'defeat');
        checkpointChangeRef.current(null);
        const replay = createTowerDefenseReplay(result.state);
        onComplete(result.state.won, result.state.score, replay);
        if (rankedRun) {
          const submission = { run: rankedRun, replay };
          setPendingSubmission(submission);
          void submitRankedResult(submission);
        }
      }
    }, 1800);
  }

  function replayWave() {
    if (!reviewedOutcome || !viewGame.finished || waveTimer.current !== null) return;
    setBattleOutcome(reviewedOutcome);
    setEngaged(true);
    waveTimer.current = window.setTimeout(() => {
      waveTimer.current = null;
      setEngaged(false);
    }, 1800);
  }

  function verifyReplay() {
    const result = replayTowerDefense(createTowerDefenseReplay(game));
    if (!result.accepted || !result.matchesFinalState) {
      const message = result.reason ?? '复算后的防线状态与本局记录不同。';
      setReplayStatus('回放校验失败 · ' + message);
      return null;
    }
    setReplayStatus(`回放校验通过 · ${game.commandLog.length} 条操作、${result.state.outcomes.length} 波结算，状态指纹一致。`);
    return result.state;
  }

  const playReplay = useCallback((replay: TowerDefenseReplay, bestRun = false) => {
    if (engaged || waveTimer.current !== null) return;
    const result = replayTowerDefense(replay);
    if (!result.accepted || !result.matchesFinalState || !result.state.finished) {
      setReplayStatus('回放校验失败 · ' + (result.reason ?? '回放未能重现已结束战局。'));
      return;
    }
    const replayed = result.state;
    if (bestRun) setReplayPreview(replayed);
    else setReplayStatus(`回放校验通过 · ${replay.commands.length} 条操作、${replayed.outcomes.length} 波结算，状态指纹一致。`);
    let outcomeIndex = 0;
    setReviewWave(0);
    setBattleOutcome(replayed.outcomes[0] ?? null);
    setFeedback(bestRun ? '正在播放个人最佳战绩' : '整场战术回放开始');
    const playNextWave = () => {
      const outcome = replayed.outcomes[outcomeIndex];
      if (!outcome) {
        setEngaged(false);
        return;
      }
      setReviewWave(outcomeIndex);
      setBattleOutcome(outcome);
      setEngaged(true);
      waveTimer.current = window.setTimeout(() => {
        waveTimer.current = null;
        outcomeIndex += 1;
        if (outcomeIndex >= replayed.outcomes.length) {
          setEngaged(false);
          setFeedback(bestRun ? `个人最佳战绩回放结束 · ${replayed.won ? '防线守住' : '核心失守'} · ${replayed.score} 分` : '整场战术回放结束');
          return;
        }
        playNextWave();
      }, 1200);
    };
    playNextWave();
  }, [engaged]);

  function replayFullBattle() {
    if (!game.finished) return;
    const replayed = verifyReplay();
    if (!replayed) return;
    playReplay(createTowerDefenseReplay(game));
  }

  function replayBestBattle() {
    if (!bestReplay) return;
    playReplay(bestReplay, true);
  }

  useEffect(() => {
    if (!autoPlaySavedReplay || !bestReplay || autoReplayStarted.current) return;
    autoReplayStarted.current = true;
    onAutoReplayStarted?.();
    playReplay(bestReplay, true);
  }, [autoPlaySavedReplay, bestReplay, onAutoReplayStarted, playReplay]);

  function restart() {
    setPlan(null);
    if (waveTimer.current !== null) window.clearTimeout(waveTimer.current);
    waveTimer.current = null;
    setEngaged(false);
    setBattleOutcome(null);
    setReplayPreview(null);
    setReviewWave(null);
    setReplayStatus('');
    setRematchBaseline(null);
    setRankedRun(null);
    setRankedStatus('');
    setPendingSubmission(null);
    setGame(null);
    setRunStartingBestScore(bestScore);
    setResumedThisVisit(false);
    checkpointChangeRef.current(null);
    setSlot(0);
    setMaintenanceMenuOpen(false);
    setFeedback('');
  }

  async function refreshLeaderboard() {
    setLeaderboardLoading(true);
    try {
      setLeaderboardEntries(await getLeaderboard('tower-defense'));
      setLeaderboardError(false);
    } catch {
      setLeaderboardError(true);
    } finally {
      setLeaderboardLoading(false);
    }
  }

  async function startRankedChallenge() {
    if (rankedBusy || rankedSubmitting || rankedRun || (game.commandLog.length > 0 && !game.finished)) return;
    setRankedBusy(true);
    setRankedStatus('正在向赛季服务器领取正式战局…');
    try {
      const run = await createTowerDefenseRun();
      const release = run.release === undefined ? undefined : normalizeDefenseRelease(run.release);
      if (release === null || run.rulesVersion !== game.rulesVersion ||
          run.contentVersion !== (release?.contentVersion ?? BUILTIN_DEFENSE_CONTENT_VERSION)) {
        throw new Error('服务器与本机防线规则版本不一致。');
      }
      restart();
      setGame(createTowerDefenseState(release));
      setRankedRun(run);
      setRankedStatus('正式挑战已锁定 · ' + defenseWavesFor(createTowerDefenseState(release)).length + ' 波同题 · 完成本局后由服务器复算。');
    } catch (error) {
      setRankedStatus(error instanceof ApiError && error.status === 401
        ? '正式排位需要登录账号。'
        : '无法领取正式战局：' + (error instanceof Error ? error.message : '服务暂不可用'));
      if (error instanceof ApiError && error.status === 401) onRequireLogin();
    } finally {
      setRankedBusy(false);
    }
  }

  async function submitRankedResult(submission: PendingTowerSubmission) {
    if (rankedSubmitting) return;
    setRankedSubmitting(true);
    setRankedStatus('服务器正在复算本局部署与每波维护…');
    try {
      const verified = await completeTowerDefenseRun(submission.run.id, submission.replay);
      const localReplay = replayTowerDefense(submission.replay);
      if (!verified.verified || !localReplay.accepted || !localReplay.matchesFinalState ||
          verified.won !== localReplay.state.won || verified.score !== localReplay.state.score ||
          !fingerprintStringsMatch(verified.finalFingerprint, towerDefenseStateFingerprint(localReplay.state))) {
        throw new Error('服务器与本机战报不一致，成绩没有计入赛季榜。');
      }
      setRankedStatus(verified.won
        ? '✓ 服务器验分通过 · ' + verified.score + ' 分，正式成绩已计入赛季榜。'
        : '服务器复算通过 · 本局未守住核心，调整防线后可再次挑战。');
      setRankedRun(null);
      setPendingSubmission(null);
      if (verified.won) void refreshLeaderboard();
    } catch (error) {
      setRankedStatus('正式战绩暂未确认：' + (error instanceof Error ? error.message : '网络错误') + '。可重试提交。');
      if (error instanceof ApiError && error.status === 401) onRequireLogin();
    } finally {
      setRankedSubmitting(false);
    }
  }

  return (
    <section className="tower-page" aria-labelledby="tower-title">
      {game.commandLog.length > 0 && !game.finished && (
        <div className="tower-save-status" role="status">
          <span className="tower-save-indicator" aria-hidden="true" />
          {resumedThisVisit ? '上次战局已恢复 · ' : '本局已自动保存 · '}
          {game.waveIndex === 0 ? '防线部署阶段' : `第 ${game.waveIndex + 1} 波前的战术状态`}；刷新或切换页面后可继续。
        </div>
      )}
      <header className="tower-heading">
        <div>
          <div className="eyebrow"><span className="eyebrow-line" /> CORE DEFENSE · WAVE STRATEGY</div>
          <h1 id="tower-title">{viewGame.release?.challenge.title ?? '硬件防线'}</h1>
          <p>{viewGame.release?.challenge.intro ?? '部署三座硬件塔，守住主机核心。观察每波预警，抓住波间窗口调整防线。'}</p>
        </div>
        <div className="tower-record">
          <span>本机战绩</span>
          <strong>{wins} 次守住防线</strong>
          <small>最佳评分 {bestScore} · 下枚胜场徽章 {nextWinBadge} 胜</small>
          <button className="primary-button tower-ranked-button" onClick={() => void startRankedChallenge()}
            disabled={rankedBusy || rankedSubmitting || Boolean(rankedRun) || Boolean(pendingSubmission) || (game.commandLog.length > 0 && !game.finished)}>
            {rankedBusy ? '正在配题…' : rankedRun ? '正式挑战进行中' : '⚔ 挑战赛季榜'}
          </button>
          {rankedStatus && <span className="tower-ranked-status" role="status">{rankedStatus}</span>}
          {pendingSubmission && <button className="secondary-button tower-ranked-retry" onClick={() => void submitRankedResult(pendingSubmission)} disabled={rankedSubmitting}>
            {rankedSubmitting ? '服务器验分中…' : '重试提交正式战绩'}
          </button>}
          {bestReplay && <button className="text-button" onClick={replayBestBattle} disabled={engaged || (!game.finished && game.commandLog.length > 0)}>
            {engaged ? '正在回放…' : '▶ 回看个人最佳战绩'}
          </button>}
        </div>
      </header>

      <details className="tower-season-strip tower-season-details" aria-label="硬件防线赛季榜">
        <summary className="tower-season-summary">
          <div className="tower-season-summary-copy">
            <span className="card-kicker">赛季 · 追分目标</span>
            <strong>挑战{chaseLabel} · {chaseScore} 分</strong>
            <small>{chaseText}</small>
          </div>
          <div className="tower-season-summary-score">
            <span>个人最佳</span><strong>{bestScore}</strong>
            <i aria-hidden="true"><b style={{ width: chaseProgress + '%' }} /></i>
          </div>
          <span className="tower-season-summary-action">展开赛季榜 <b>＋</b></span>
        </summary>
        <div className="tower-season-expanded">
          <div className="tower-season-board">
            <div className="tower-season-heading">
              <span className="card-kicker">SEASON · VERIFIED</span>
              <strong>防线赛季榜</strong>
              <button className="text-button" onClick={() => void refreshLeaderboard()} disabled={leaderboardLoading}>
                {leaderboardLoading ? '同步中…' : '↻ 刷新'}
              </button>
            </div>
            <div className="tower-season-entries">
              {leaderboardError ? <span className="tower-season-empty">赛季榜暂时未连接，可刷新重试。</span>
                : leaderboardLoading && !leaderboardEntries.length ? <span className="tower-season-empty">正在读取正式战绩…</span>
                  : leaderboardEntries.length ? leaderboardEntries.slice(0, 5).map((entry) => (
                    <span className={Number(entry.rank) === 1 ? 'tower-season-entry tower-season-first' : 'tower-season-entry'} key={entry.rank}>
                      <b>{Number(entry.rank) === 1 ? '♛' : '#' + entry.rank}</b><strong>{entry.nickname}</strong><em>{Number(entry.best_score)} 分</em>
                    </span>
                  ))
                    : <span className="tower-season-empty">还没有公开的认证胜场，赛季首位等你拿下。</span>}
            </div>
          </div>
          <div className="tower-season-chase">
            <span>你的追分目标 · {chaseLabel} {chaseScore} 分</span><strong>{chaseText}</strong>
            <i className="tower-chase-track" role="progressbar" aria-label="追赶目标进度" aria-valuemin={0} aria-valuemax={100} aria-valuenow={chaseProgress}><b style={{ width: chaseProgress + '%' }} /></i>
            <small>{leaderScore ? '公开赛季榜来自服务端认证成绩。' : '铁壁教官是固定训练标杆，不是虚构的真人榜单。'} · 下一个人目标 {nextScoreTarget} 分</small>
          </div>
        </div>
      </details>
      <div className="tower-grid tower-stage-first">
        <main className="tower-main">
          <section className="tower-card">
            <div className="tower-battlefield" ref={battlefieldRef}>
              <DefenseMapScene nodes={(viewGame.finished ? latestOutcome?.nodes : undefined) ?? reviewedOutcome?.nodes ?? viewGame.nodes} loads={(engaged ? battleOutcome?.loads : viewGame.finished ? latestOutcome?.loads : reviewedOutcome?.loads) ?? wave?.loads ?? {}} residual={engaged ? battleOutcome?.residual ?? {} : viewGame.finished ? latestOutcome?.residual ?? {} : {}} reviewLane={reviewLane} proposedPlan={proposedPlan} selectedSlot={slot} focusedSlot={focusedSlot} actionCue={actionCue} engaged={engaged} showThreatPreview={!engaged && !viewGame.finished && Boolean(wave)} integrity={displayedIntegrity} impact={engaged && (battleOutcome?.damage ?? 0) > 0} showBoss={bossVisible} bossAttacking={engaged && bossVisible} onSelectSlot={selectSlot} />
              {reviewLane && latestOutcome && <div className="tower-review-scene-caption" role="status">复盘定位 · {defenseLaneLabels[reviewLane]} · {latestOutcome.nodes.some(node => node?.lane === reviewLane) ? `机位 ${latestOutcome.nodes.findIndex(node => node?.lane === reviewLane) + 1}` : '未部署对应节点'}</div>}
              {bossVisible && <span className="sr-only" role="img" aria-label="功率尖峰首领：硬件巨兽，三维战场模型" />}
              <div className={'tower-battlefield-hud' + (engaged && (battleOutcome?.damage ?? 0) > 0 ? ' tower-battlefield-hud-danger' : '')} aria-live="polite"><span>{engaged ? (viewGame.finished ? '正在回放' : '正在迎击') : viewGame.finished ? '行动结束' : wave ? '来袭：' + wave.name : '等待指令'}</span><strong>{viewGame.finished ? (viewGame.won ? '核心守住' : '核心失守') : wave?.alert ?? '完成部署以启动防线'}</strong></div>
              {bossVisible && <div className={'tower-boss-brief' + (engaged ? ' tower-boss-brief-attacking' : '')} role="status" aria-live="polite">
                <span>终局首领 · 第 {defenseWaves.length} 波</span>
                <strong>功率尖峰 · CPU 与 GPU 同时受压</strong>
                <small>电源余量是上游瓶颈；先保供电，再看两路残余负载。</small>
              </div>}
              <div className={'tower-core-health' + (displayedIntegrity <= 35 ? ' tower-core-health-critical' : '') + (viewGame.finished || reviewWave !== null ? ' tower-core-health-settled' : '')} aria-label={'核心完整度 ' + displayedIntegrity + '%'}><span>核心完整度</span><strong>{displayedIntegrity}%</strong><i><b style={{ width: displayedIntegrity + '%' }} /></i></div>
              <div className="tower-map-slot-nav">
                {(reviewedOutcome?.nodes ?? viewGame.nodes).map((node, index) => (
                  <button type="button" key={index} data-tower-slot={index} aria-pressed={slot === index} onFocus={() => setFocusedSlot(index)} onBlur={() => setFocusedSlot(null)} className={slot === index ? 'tower-map-slot tower-map-slot-active' : 'tower-map-slot'} onClick={() => selectSlot(index)}>
                    <span>0{index + 1}</span><strong>{node ? defenseLaneLabels[node.lane] : '空机位'}</strong><small>{node ? '容量 ' + (node.level === 2 ? 5 : 3) : '点击部署'}</small>
                  </button>
                ))}
              </div>
              {maintenanceMenuVisible && (
                <div className="tower-slot-action-bubble" ref={maintenanceMenuRef} role="group" aria-label={`机位 0${slot + 1} 波间维护`} onKeyDown={(event) => {
                  if (event.key === 'Escape') {
                    setMaintenanceMenuOpen(false);
                    showActionCue(slot, 'cancel');
                    setFeedback(`已撤回机位 0${slot + 1} 的维护选择，配置保持不变。`);
                    focusSlotNavigation(slot);
                  }
                }}>
                  <div className="tower-slot-action-heading">
                    <strong>机位 0{slot + 1} · {selectedNode ? defenseLaneLabels[selectedNode.lane] : '空机位'}</strong>
                    <span>{game.adjustmentUsed ? '本波维护已用' : '本波仅能调整一次'}</span>
                  </div>
                  <button type="button" className="tower-slot-upgrade" disabled={game.adjustmentUsed || !selectedNode || selectedNode.level === 2} onClick={() => propose({ type: 'upgrade' })}>
                    <b>升级节点</b><small>{selectedNode?.level === 2 ? '已达最高等级' : '容量 3 → 5'}</small>
                  </button>
                  <span className="tower-slot-replace-label">快速改装</span>
                  <div className="tower-slot-replace-grid">
                    {defenseLanes.map((lane) => {
                      const occupied = game.nodes.some((node, index) => index !== slot && node?.lane === lane);
                      const current = selectedNode?.lane === lane;
                      return <button key={lane} type="button" disabled={game.adjustmentUsed || occupied || current} aria-label={`预览机位 0${slot + 1} 改装为${defenseLaneLabels[lane]}`} onClick={() => propose({ type: 'replace', lane })}>
                        {defenseLaneLabels[lane].replace(/ (缓冲|队列|调度|渲染|风道|余量)$/, '')}
                      </button>;
                    })}
                  </div>
                  <button type="button" className="tower-slot-cancel" onClick={() => { setMaintenanceMenuOpen(false); showActionCue(slot, 'cancel'); setFeedback(`已撤回机位 0${slot + 1} 的维护选择，配置保持不变。`); focusSlotNavigation(slot); }}>撤回选择</button>
                </div>
              )}
            </div>
            <p className="tower-scene-hint">点选机位底座，或用 Tab 聚焦机位并按 Enter。部署后底座亮起，迎击时观察拦截火花与核心受击。</p>
            {viewGame.waveIndex === 0 && !viewGame.finished && !engaged && (
              <div className="tower-deploy-control">
                <strong>部署机位 0{slot + 1} · 选择节点查看战术预览</strong>
                <div className="tower-deploy-roster" role="group" aria-label="选择防御节点">
                  {defenseLanes.map((lane) => (
                    <button key={lane} type="button" className="secondary-button" aria-pressed={game.nodes[slot]?.lane === lane}
                      disabled={game.nodes.some((node, index) => index !== slot && node?.lane === lane)}
                      onClick={() => propose({ type: 'deploy', lane })}>{defenseLaneLabels[lane]}</button>
                  ))}
                </div>
                {game.nodes.every((node) => node === null) && <div className="tower-coach-opening">
                  <div><strong>第一次出战？</strong><small>内存、存储、CPU 是容易上手的三节点阵型。你仍要亲自读预警、调整波间维护。</small></div>
                  <button type="button" className="secondary-button" onClick={deployCoachOpening}>⚡ 使用教官推荐开局</button>
                </div>}
              </div>
            )}
            {viewGame.waveIndex > 0 && !viewGame.finished && !engaged && (
              <div className="tower-maintenance-prompt" aria-live="polite">
                <strong>波间维护 · {game.adjustmentUsed ? '机会已用' : '行动机会 1'}</strong>
                <span>{game.adjustmentUsed ? '本波配置锁定，继续迎击下一波。' : '点击机位，预览升级或改装的取舍，确认后才消耗维护机会。'}</span>
                {!maintenanceMenuOpen && !visiblePlan && !game.adjustmentUsed && <button type="button" className="secondary-button" onClick={() => setMaintenanceMenuOpen(true)}>打开机位菜单</button>}
              </div>
            )}
            {visiblePlan && wave && <DefenseTacticalPlan
              key={`${visiblePlan.waveIndex}-${visiblePlan.slot}-${visiblePlan.action.type}-${'lane' in visiblePlan.action ? visiblePlan.action.lane : ''}`}
              slot={slot} node={selectedNode} nodes={game.nodes} action={visiblePlan.action} wave={wave}
              onConfirm={confirmPlan} onCancel={cancelPlan}
            />}
            {!game.finished && <button ref={resolveButtonRef} className="primary-button tower-resolve" onClick={resolveWave} disabled={!setupComplete || engaged}>
              {engaged ? '交锋中…' : setupComplete ? '迎击第 ' + (game.waveIndex + 1) + ' 波' : '部署三座塔后开战'}
            </button>}
            {feedback && <div className="tower-feedback" role="status">{feedback}</div>}
          </section>

          <section className="tower-card tower-wave-card">
            <div className="lab-card-heading">
              <div><span className="card-kicker">INCOMING LOAD</span><h2>{viewGame.finished ? '本轮防守结算' : wave ? '第 ' + (viewGame.waveIndex + 1) + ' / ' + defenseWaves.length + ' 波 · ' + wave.name : '防线准备中'}</h2></div>
              <span className={'tower-integrity' + (viewGame.integrity < 45 ? ' tower-integrity-low' : '')}>完整度 {viewGame.integrity}%</span>
            </div>
            {!viewGame.finished && wave && (
              <>
                <div className="tower-alert"><span>⚠</span><div><small>负载预警</small><strong>{wave.alert}</strong></div></div>
                {!engaged && <ul className="tower-pressure-preview" aria-label="本波基础负载与部署容量">
                  {defenseLanes.filter((lane) => (wave.loads[lane] ?? 0) > 0).map((lane) => {
                    const node = viewGame.nodes.find((item) => item?.lane === lane);
                    const capacity = node ? (node.level === 2 ? 5 : 3) : 0;
                    return <li key={lane}><strong>{defenseLaneLabels[lane]}</strong> · 基础负载 {wave.loads[lane]} / 布防容量 {capacity}</li>;
                  })}
                </ul>}
                {!engaged && forecast && (
                  <section className={'tower-threat-forecast ' + (forecast.damage === 0 ? 'tower-threat-low' : forecast.damage < 18 ? 'tower-threat-medium' : 'tower-threat-high')} aria-live="polite">
                    <span className="tower-threat-beacon" aria-hidden="true"><i /></span>
                    <div>
                      <small>TACTICAL THREAT · 当前阵型预警</small>
                      <strong>{forecast.damage === 0 ? '防线稳定' : forecast.damage < 18 ? '压力升高' : '高危来袭'}</strong>
                      <span>危险光柱显示本波威胁；实际战损留待交锋结算。</span>
                    </div>
                  </section>
                )}
                <div className="tower-wave-progress" aria-label="波次进度">{defenseWaves.map((item, index) => <span className={index < viewGame.waveIndex ? 'tower-wave-done' : index === viewGame.waveIndex ? 'tower-wave-current' : ''} key={item.id}>{String(index + 1).padStart(2, '0')}</span>)}</div>
                <div className="tower-brief">
                  <span>◈ 战场情报 · HARDWARE INTEL</span>
                  <p>{tacticalIntelText}</p>
                </div>

              </>
            )}
            {viewGame.finished && (
              <div className={viewGame.won ? 'tower-result tower-result-win' : 'tower-result'}>
                <strong>{viewGame.won ? '防线守住了' : '整机稳定性耗尽'}</strong>
                <span>{viewGame.won ? '全部波次已结束。复盘剩余压力，继续优化防御部署。' : '有负载连续穿过防护链。根据因果报告调整部署后重新开始。'}</span>
                <div className="tower-result-score"><small>{replayPreview ? '个人最佳战绩' : '本轮评分'}</small><b>{viewGame.score}</b><small>最佳评分 {Math.max(bestScore, viewGame.score)}</small></div>
                <div className="tower-rematch-contract" role="status">
                  <span>下一局契约</span><strong>{resultChaseText}</strong>
                  {lossWave && lossWaveIndex !== null ? <small>最大漏防 · 第 {lossWaveIndex + 1} 波 · 结算损伤 {lossWave.damage}。{lossWave.causes[0]}</small>
                    : <small>减少漏防，提高核心耐久和战绩评分。</small>}
                </div>
                {!replayPreview && rematchBaseline && <p className="tower-rematch-comparison">
                  {viewGame.won ? '复仇成功' : '复仇未完成'} · 上一局 {rematchBaseline.score} 分 → 本局 {viewGame.score} 分
                </p>}
                {!replayPreview && rematchBaseline && <DefenseRematchComparison
                  previous={rematchBaseline.outcomes}
                  current={viewGame.outcomes}
                  defenseWaves={defenseWaves}
                  previousWaves={defenseWavesFor(rematchBaseline)}
                  rulesComparable={rematchBaseline.rulesVersion === viewGame.rulesVersion && rematchBaseline.release?.contentVersion === viewGame.release?.contentVersion}
                />}
                <div className="tower-replay-actions">
                  {!replayPreview && <button className="secondary-button" onClick={verifyReplay} disabled={engaged}>复算整场操作</button>}
                  {!replayPreview && <button className="secondary-button" onClick={replayFullBattle} disabled={engaged}>播放完整战报</button>}
                  {!viewGame.won && <>
                    <button className="primary-button" onClick={() => startRematch(false)} disabled={engaged || rankedSubmitting || Boolean(pendingSubmission)}>沿用原阵型再战</button>
                    <button className="secondary-button" onClick={() => startRematch(true)} disabled={engaged || rankedSubmitting || Boolean(pendingSubmission)}>用教官阵型再战</button>
                  </>}
                  <button className="secondary-button" onClick={restart} disabled={engaged || rankedSubmitting || Boolean(pendingSubmission)}>{viewGame.won ? '再战冲击 ' + nextScoreTarget + ' 分' : '重新部署'}</button>
                </div>
                {replayStatus && <div className={replayStatus.startsWith('回放校验通过') ? 'tower-replay-status tower-replay-status-good' : 'tower-replay-status'} role="status">{replayStatus}</div>}
                <details className="tower-command-log">
                  <summary>查看{replayPreview ? '最佳战绩' : '本局'}操作记录 · {viewGame.commandLog.length} 条</summary>
                  <ol>{viewGame.commandLog.map((command, index) => <li key={`${index}-${command.type}`}>{describeDefenseCommand(command, index, viewGame.commandLog)}</li>)}</ol>
                </details>
              </div>
            )}
            {latestOutcome && (
              <div className="tower-outcome">
                {viewGame.finished && <div className="tower-review-waves" role="group" aria-label="回看波次">
                  <button type="button" className="secondary-button" disabled={engaged} aria-pressed={reviewWave === null} onClick={() => setReviewWave(null)}>终局</button>
                  {viewGame.outcomes.map((outcome, index) => <button type="button" className="secondary-button" key={outcome.waveId} disabled={engaged}
                    aria-pressed={reviewWave === index} aria-label={`回看第 ${index + 1} 波 · ${defenseWaves[index].name}`} onClick={() => setReviewWave(index)}>{index + 1}</button>)}
                </div>}
                {reviewedOutcome && <button className="secondary-button" disabled={engaged} onClick={replayWave}>{engaged ? '正在回放…' : '播放本波交锋'}</button>}
                <div className="tower-outcome-heading"><strong>第 {reportIndex + 1} 波因果报告</strong><span>损伤 {latestOutcome.damage} · 完整度 {latestOutcome.integrity}%</span></div>
                {previousOutcome?.waveId === latestOutcome.waveId && <p className="tower-rematch-comparison">同波对照 · 上一局损伤 {previousOutcome.damage} → 本局 {latestOutcome.damage}</p>}
                <p>{latestOutcome.lesson}</p>
                {latestOutcome.causes.length ? (
                  <ul>{latestOutcome.causes.map((cause, index) => <li key={index}>{cause}</li>)}</ul>
                ) : <div className="tower-clean">该波负载被现有容量完全承接。</div>}
                {reviewLane && defenseWaves[reportIndex] && <DefenseChainReview outcome={latestOutcome} wave={defenseWaves[reportIndex]} waveNumber={reportIndex + 1} selected={reviewLane} onSelect={lane => setReviewSelection({ outcome: latestOutcome, lane })} />}
              </div>
            )}
          </section>
        </main>

        <details className="tower-side"><summary>战绩与防守记录</summary>
          <section className="tower-card">
            <span className="card-kicker">SYSTEM CONDITION</span>
            <h2>防线快照</h2>
            <div className="tower-meter"><span style={{ width: viewGame.integrity + '%' }} /></div>
            <div className="tower-kpis">
              <div><span>已结束波次</span><strong>{viewGame.outcomes.length} / {defenseWaves.length}</strong></div>
              <div><span>完全拦截</span><strong>{viewGame.outcomes.filter((item) => item.damage === 0).length}</strong></div>
              <div><span>已部署节点</span><strong>{viewGame.nodes.filter(Boolean).length} / 3</strong></div>
              <div><span>规则版本</span><strong>固定规则</strong></div>
            </div>
          </section>
          <section className="tower-card">
            <div className="lab-card-heading"><div><span className="card-kicker">CAUSE LOG</span><h2>防守记录</h2></div><button className="text-button" onClick={restart} disabled={Boolean(rankedRun && !game.finished) || rankedSubmitting || Boolean(pendingSubmission)}>重开</button></div>
            {viewGame.events.length ? <ol className="tower-log">{viewGame.events.slice(0, 8).map((event, index) => <li key={index}>{event}</li>)}</ol> : <p className="tower-empty-log">部署和波次结算后，规则引擎会记录防守变化。</p>}
          </section>
          <section className="tower-card tower-objectives-card">
            <span className="card-kicker">MISSION OBJECTIVE</span>
            <h2>作战目标</h2>
            <ul>
              <li>部署三座不同职责的硬件塔，封住主要任务通道。</li>
              <li>读懂预警，在每轮之间用一次维护调整战术。</li>
              <li>核心完整度保持在 1% 以上并守完五轮，即可赢下本局。</li>
            </ul>
            <small>每场结束后查看战报，找出漏防链路，再挑战更高评分。</small>
          </section>
        </details>
      </div>
    </section>
  );
}


