import { useEffect, useMemo, useState } from 'react';
import {
  applySimulationCommand,
  fingerprintStringsMatch,
  replaySimulationFrom,
  simulationFingerprint,
  simulationVariableBounds,
  type ComputerState,
  type SimulationCommand,
  type SimulationComponentId,
  type ExperimentVariable,
} from '../simulation/engine';
import { ArenaScene, type ArenaSceneCue } from '../scene/GameStages';
import { ArenaPlanReview } from './ArenaPlanReview';
import './PrecisionArenaFeedback.css';
import { playGameSfx, type GameSfxCue } from '../audio/game-sfx';
import {
  createPrecisionChallenge,
  getPrecisionScenario,
  parsePrecisionScenarioDocument,
  precisionScenarios,
  precisionTargets,
  PRECISION_RULES_VERSION,
  BUILTIN_PRECISION_CONTENT_VERSION,
  verifyPrecisionRun,
  createPrecisionArenaCheckpoint,
  restorePrecisionArenaCheckpoint,
  type PrecisionChallenge,
  type PrecisionArenaCheckpoint,
  type RestoredPrecisionArenaCheckpoint,
  type PrecisionRunAction,
  type PrecisionScenarioId,
  type PrecisionScenario,
  type PrecisionTarget,
} from '../game/precision-challenge';
import type { PrecisionReplayPayload } from '../game/replay-envelope';
import { ApiError, completePrecisionRun, createPrecisionRun, getLeaderboard, getMyLeaderboardStanding, type RankedPrecisionRun } from '../storage/cloud-progress';
import { fetchLatestModeCatalog } from '../storage/content-release';

const parts: Array<{ id: SimulationComponentId; name: string }> = [
  { id: 'cpu', name: 'CPU' }, { id: 'gpu', name: 'GPU' }, { id: 'memory', name: '内存' },
  { id: 'storage', name: '存储' }, { id: 'cooling', name: '散热' }, { id: 'psu', name: '供电' },
  { id: 'motherboard', name: '主板' }, { id: 'case', name: '机箱' }, { id: 'network', name: '网络' },
  { id: 'firmware', name: 'BIOS/UEFI' }, { id: 'operatingSystem', name: '操作系统' },
  { id: 'driver', name: '驱动' }, { id: 'display', name: '显示器' },
];

const defaultScenario = precisionScenarios.find((scenario) => scenario.id === 'cooling-throttle')!;
const defaultChallenge = createPrecisionChallenge(defaultScenario.id, 10, defaultScenario.practiceSeed);
const arenaWorldIds = precisionScenarios.map(({ id }) => 'arena-' + id);
const tacticalDefaults: Record<ExperimentVariable, number> = {
  'fan-curve': 90, 'resolution-scale': 1, 'working-set-gb': 12,
  'texture-workset-gb': 6, 'storage-free-space-gb': 100, 'network-distance-km': 100,
};

type ArenaResult = {
  passed: boolean;
  score: number;
  grade: 'S' | 'A' | 'B' | 'C';
  improvement: number;
  finalMetric: number | string;
  finalTick: number;
  finalFingerprint: string;
  finalSignals: string[];
  missingEvidence: SimulationComponentId[];
};

type PracticeComparison = {
  result: ArenaResult;
  prediction: string;
  actions: PrecisionRunAction[];
};
type PendingRankedSubmission = {
  run: RankedPrecisionRun;
  input: { actions: PrecisionRunAction[]; prediction: string; finalTick: number };
  expected: ArenaResult;
};
type PrecisionLeaderboardEntry = Awaited<ReturnType<typeof getLeaderboard>>[number];
type ArenaFeedbackKind = 'scan' | 'repair' | 'adjust' | 'lock' | 'victory' | 'defeat';
const variableTargets: Record<ExperimentVariable, SimulationComponentId> = {
  'resolution-scale': 'gpu', 'working-set-gb': 'memory', 'texture-workset-gb': 'gpu',
  'storage-free-space-gb': 'storage', 'fan-curve': 'cooling', 'network-distance-km': 'network',
};
const feedbackLabels: Record<ArenaFeedbackKind, string> = {
  scan: '扫描完成', repair: '维修指令完成', adjust: '战术参数已应用', lock: '预测已锁定', victory: '契约达成', defeat: '本轮未通过',
};
type PrecisionArenaProps = {
  initialScenarioId?: string;
  checkpoint?: PrecisionArenaCheckpoint | null;
  onCheckpointChange?: (checkpoint: PrecisionArenaCheckpoint | null) => void;
  bestScores: Record<string, number>;
  completionCounts: Record<string, number>;
  onComplete: (scoreKey: string, score: number, passed: boolean) => void;
  onReplayComplete?: (payload: PrecisionReplayPayload) => void;
  onRequireLogin: () => void;
};

function challengeScoreKey(scenarioId: PrecisionScenarioId, targetPercent: PrecisionTarget, version?: string) {
  const base = `precision:${scenarioId}:${targetPercent}`;
  return version && version !== BUILTIN_PRECISION_CONTENT_VERSION ? `${base}:${version}` : base;
}

function actionLabel(command: SimulationCommand) {
  if (command.type === 'inspect') return `扫描 ${parts.find((part) => part.id === command.component)?.name ?? command.component}`;
  if (command.type === 'repair-component') return `维修 ${parts.find((part) => part.id === command.component)?.name ?? command.component}`;
  if (command.type === 'set-variable') return `调整 ${command.variable} → ${command.value}`;
  return command.type;
}

function componentLabel(component: SimulationComponentId) {
  return parts.find((part) => part.id === component)?.name ?? component;
}

function signalLabel(signal: string) {
  const labels: Record<string, string> = {
    'cpu-bound': 'CPU 性能瓶颈',
    'gpu-bound': 'GPU 性能瓶颈',
    'memory-pressure': '内存压力',
    'storage-full': '存储空间不足',
    'storage-saturation': '存储队列拥塞',
    'cpu-thermal-throttle': 'CPU 热降频',
    'psu-power-limit': '供电限功率',
    'boot-chain-failure': '启动链失败',
    'network-congestion': '网络拥塞',
    'display-refresh-limit': '显示器刷新率受限',
    'fan-curve-too-conservative': '风扇曲线响应不足',
  };
  return labels[signal] ?? signal.replaceAll('-', ' ');
}

export function PrecisionArena({ initialScenarioId, checkpoint, onCheckpointChange, bestScores, completionCounts, onComplete, onReplayComplete, onRequireLogin }: PrecisionArenaProps) {
  const [restoredPractice] = useState<RestoredPrecisionArenaCheckpoint | null>(() => restorePrecisionArenaCheckpoint(checkpoint));
  const [catalog, setCatalog] = useState<{ contentVersion: string; entries: PrecisionScenario[] } | null>(null);
  const [pinnedRound, setPinnedRound] = useState<{ challenge: PrecisionChallenge; contentVersion?: string } | null>(() => restoredPractice ? {
    challenge: restoredPractice.challenge,
    contentVersion: restoredPractice.contentVersion,
  } : null);
  const focusedScenarioId = initialScenarioId?.replace(/^arena-/, '');
  const initialChallenge = useMemo(() => {
    const released = catalog?.entries.find(({ id }) => id === focusedScenarioId) ??
      catalog?.entries.find(({ id }) => id === defaultScenario.id);
    const bundled = getPrecisionScenario(focusedScenarioId ?? '') ?? defaultScenario;
    return released ? createPrecisionChallenge(released.id, 10, released.practiceSeed, released) :
      bundled.id === defaultScenario.id ? defaultChallenge : createPrecisionChallenge(bundled.id, 10, bundled.practiceSeed, bundled);
  }, [catalog, focusedScenarioId]);
  const activeRound = pinnedRound ?? { challenge: initialChallenge, contentVersion: catalog?.contentVersion };
  const { challenge, contentVersion } = activeRound;
  const scenario = challenge.scenarioSnapshot ?? getPrecisionScenario(challenge.scenarioId) ?? defaultScenario;
  const [computerOverride, setComputer] = useState<ComputerState | null>(restoredPractice?.computer ?? null);
  const computer = computerOverride ?? challenge.initialState;
  const [prediction, setPrediction] = useState(restoredPractice?.prediction ?? '');
  const [predictionLocked, setPredictionLocked] = useState(restoredPractice?.predictionLocked ?? false);
  const [actions, setActions] = useState<PrecisionRunAction[]>(restoredPractice?.actions ?? []);
  const [result, setResult] = useState<ArenaResult | null>(null);
  const [comparison, setComparison] = useState<PracticeComparison | null>(null);
  const [arenaFeedback, setArenaFeedback] = useState<ArenaSceneCue>({ id: 0, kind: 'lock', target: null });
  const [replayMatches, setReplayMatches] = useState<boolean | null>(null);
  const [selectedPart, setSelectedPart] = useState<SimulationComponentId>(restoredPractice?.selectedPart ?? 'cpu');
  const [variable, setVariable] = useState<{ name: 'resolution-scale' | 'working-set-gb' | 'texture-workset-gb' | 'storage-free-space-gb' | 'fan-curve' | 'network-distance-km'; value: number }>(restoredPractice?.variable ?? { name: 'fan-curve', value: 90 });
  const [variableDraft, setVariableDraft] = useState(() => String(restoredPractice?.variable.value ?? 90));
  const [variableMin, variableMax] = simulationVariableBounds[variable.name];
  const draftValue = Number(variableDraft);
  const variableValid = variableDraft.trim() !== '' && Number.isFinite(draftValue) && draftValue >= variableMin && draftValue <= variableMax;
  const [rankedRun, setRankedRun] = useState<RankedPrecisionRun | null>(null);
  const [rankedRound, setRankedRound] = useState(false);
  const [rankedBusy, setRankedBusy] = useState(false);
  const [rankedSubmitting, setRankedSubmitting] = useState(false);
  const [rankedStatus, setRankedStatus] = useState('');
  const [pendingSubmission, setPendingSubmission] = useState<PendingRankedSubmission | null>(null);
  const [leaderboardEntries, setLeaderboardEntries] = useState<PrecisionLeaderboardEntry[]>([]);
  const [leaderboardLoading, setLeaderboardLoading] = useState(true);
  const [leaderboardError, setLeaderboardError] = useState(false);
  const [personalStandingBusy, setPersonalStandingBusy] = useState(false);
  const [personalStanding, setPersonalStanding] = useState('');
  const [resumedPractice, setResumedPractice] = useState(Boolean(restoredPractice));

  useEffect(() => {
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(4000)]);
    void fetchLatestModeCatalog('arena', arenaWorldIds, parsePrecisionScenarioDocument, signal).then((release) => {
      if (release && !signal.aborted && release.contentVersion !== BUILTIN_PRECISION_CONTENT_VERSION) setCatalog(release);
    });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!onCheckpointChange) return;
    const activePractice = !rankedRun && !rankedRound && !result;
    const next = activePractice
      ? createPrecisionArenaCheckpoint({ challenge, contentVersion, actions, prediction, predictionLocked, selectedPart, variable, computer })
      : null;
    onCheckpointChange(next);
  }, [actions, challenge, computer, contentVersion, onCheckpointChange, prediction, predictionLocked, rankedRound, rankedRun, result, selectedPart, variable]);

  useEffect(() => {
    let active = true;
    void getLeaderboard('precision').then((entries) => {
      if (!active) return;
      setLeaderboardEntries(entries);
      setLeaderboardError(false);
    }).catch(() => {
      if (active) setLeaderboardError(true);
    }).finally(() => {
      if (active) setLeaderboardLoading(false);
    });
    return () => { active = false; };
  }, []);

  const maxActions = challenge.maxActions;
  const actionsRemaining = maxActions - actions.length;
  const triggerArenaFeedback = (kind: ArenaFeedbackKind, target: SimulationComponentId | null = null) => {
    const cue: Record<ArenaFeedbackKind, GameSfxCue> = {
      scan: 'scan', repair: 'repair', adjust: 'ui', lock: 'ui', victory: 'victory', defeat: 'defeat',
    };
    playGameSfx(cue[kind]);
    setArenaFeedback((current) => ({ id: current.id + 1, kind, target }));
  };
  const base = challenge.initialState;
  const scoreKey = challengeScoreKey(scenario.id, challenge.targetPercent, contentVersion);
  const bestScore = bestScores[scoreKey] ?? 0;
  const attempts = completionCounts[scoreKey] ?? 0;
  const leaderScore = Number(leaderboardEntries[0]?.best_score ?? 0);
  const chaseText = !leaderScore
    ? '先拿下今日挑战，点亮赛季榜第一条战绩。'
    : bestScore >= leaderScore
      ? `你的本战区纪录已到 ${bestScore} 分，继续冲击赛季榜首。`
      : `本战区还差 ${leaderScore - bestScore} 分，追平赛季最高线。`;
  const metricName = scenario.goal === 'fps' ? '固定基线渲染帧率' : scenario.goal === 'display-refresh' ? '基线屏幕输出刷新率' : scenario.goal === 'network-latency' ? '链路基线延迟' : '基线启动状态';
  const baselineMetric = scenario.goal === 'fps'
    ? `${base.metrics.fps} FPS`
    : scenario.goal === 'display-refresh'
      ? `${base.metrics.displayRefreshHz} Hz`
      : scenario.goal === 'network-latency'
      ? `${base.metrics.networkLatencyMs} ms`
      : base.metrics.bootStatus;
  const currentMetric = scenario.goal === 'fps'
    ? `${computer.metrics.fps} FPS`
    : scenario.goal === 'display-refresh'
      ? `${computer.metrics.displayRefreshHz} Hz`
      : scenario.goal === 'network-latency'
      ? `${computer.metrics.networkLatencyMs} ms`
      : computer.metrics.bootStatus;
  const currentImprovement = scenario.goal === 'boot'
    ? (computer.metrics.bootStatus === '就绪' ? 100 : 0)
    : scenario.goal === 'network-latency'
      ? ((base.metrics.networkLatencyMs - computer.metrics.networkLatencyMs) / Math.max(1, base.metrics.networkLatencyMs)) * 100
      : scenario.goal === 'display-refresh'
        ? (((computer.metrics.displayRefreshHz ?? 0) - (base.metrics.displayRefreshHz ?? 0)) / Math.max(1, base.metrics.displayRefreshHz ?? 1)) * 100
        : ((computer.metrics.fps - base.metrics.fps) / Math.max(1, base.metrics.fps)) * 100;
  const objectiveProgress = scenario.goal === 'boot'
    ? currentImprovement
    : Math.min(100, Math.max(0, (currentImprovement / challenge.targetPercent) * 100));
  const objectiveProgressText = scenario.goal === 'boot'
    ? (computer.metrics.bootStatus === '就绪' ? '启动链已就绪' : '等待恢复启动链')
    : (currentImprovement >= 0 ? '+' : '') + currentImprovement.toFixed(1) + '% / ' + challenge.targetPercent + '%';
  const objectiveProgressName = scenario.goal === 'boot'
    ? '启动链恢复进度'
    : scenario.goal === 'network-latency'
      ? '网络延迟下降进度'
      : scenario.goal === 'display-refresh'
        ? '显示刷新率提升进度'
        : '性能提升进度';
  const targetText = scenario.goal === 'boot'
    ? `恢复启动链 · 最多 ${maxActions} 次操作`
    : scenario.goal === 'network-latency'
      ? `延迟下降 ${challenge.targetPercent}% · 最多 ${maxActions} 次操作`
      : scenario.goal === 'display-refresh'
        ? `屏幕刷新率提升 ${challenge.targetPercent}% · 最多 ${maxActions} 次操作`
      : `性能提升 ${challenge.targetPercent}% · 最多 ${maxActions} 次操作`;

  function resetRound(nextChallenge: PrecisionChallenge, version?: string, run: RankedPrecisionRun | null = null) {
    setPinnedRound({ challenge: nextChallenge, contentVersion: version });
    setComputer(null);
    setPrediction('');
    setPredictionLocked(false);
    setActions([]);
    setResult(null);
    setArenaFeedback({ id: 0, kind: 'lock', target: null });
    setComparison(null);
    setReplayMatches(null);
    setSelectedPart('cpu');
    setVariable({ name: 'fan-curve', value: 90 });
    setVariableDraft('90');
    setRankedRun(run);
    setRankedRound(Boolean(run));
    setRankedStatus(run ? '每日正式挑战已从服务器领取。' : '');
    setPendingSubmission(null);
    setResumedPractice(false);
  }

  function restartPractice(nextScenarioId: string = challenge.scenarioId, nextTarget: number = challenge.targetPercent) {
    const released = catalog?.entries.find(({ id }) => id === nextScenarioId);
    const nextScenario = released ?? getPrecisionScenario(nextScenarioId) ?? defaultScenario;
    const nextChallenge = createPrecisionChallenge(nextScenario.id, nextTarget, nextScenario.practiceSeed, released);
    resetRound(nextChallenge, released ? catalog?.contentVersion : undefined);
  }

  function retryForComparison() {
    if (rankedRound || !result) return;
    const previous: PracticeComparison = {
      result,
      prediction,
      actions: actions.map((action) => ({ ...action, command: { ...action.command } })),
    };
    // Keep the exact challenge, including a randomly drawn seed and content snapshot.
    resetRound(challenge, contentVersion);
    setComparison(previous);
  }

  function rollPracticeVariant() {
    if (rankedRound || (predictionLocked && !result)) return;
    const entries = catalog?.entries ?? precisionScenarios;
    let seed = (Math.imul(challenge.seed ^ 0x9e3779b9, 0x85ebca6b) >>> 0) || 1;
    if (seed === challenge.seed) seed = (seed + 1) >>> 0 || 1;
    let scenarioIndex = seed % entries.length;
    const target = precisionTargets[(seed >>> 8) % precisionTargets.length];
    if (entries[scenarioIndex].id === scenario.id && target === challenge.targetPercent && entries.length > 1) {
      scenarioIndex = (scenarioIndex + 1) % entries.length;
    }
    const nextScenario = entries[scenarioIndex];
    const released = catalog?.entries.find(({ id }) => id === nextScenario.id);
    let nextChallenge: PrecisionChallenge;
    try {
      nextChallenge = createPrecisionChallenge(nextScenario.id, target, seed, released);
    } catch {
      nextChallenge = createPrecisionChallenge(nextScenario.id, target, nextScenario.practiceSeed, released);
    }
    resetRound(nextChallenge, released ? catalog?.contentVersion : undefined);
  }

  async function refreshLeaderboard() {
    setLeaderboardLoading(true);
    try {
      setLeaderboardEntries(await getLeaderboard('precision'));
      setLeaderboardError(false);
    } catch {
      setLeaderboardError(true);
    } finally {
      setLeaderboardLoading(false);
    }
  }

  async function revealMyStanding() {
    if (personalStandingBusy) return;
    setPersonalStandingBusy(true);
    setPersonalStanding('正在读取当前赛季名次…');
    try {
      const standing = await getMyLeaderboardStanding('precision');
      if (!standing.public) {
        setPersonalStanding('请先在账号设置中开启公开昵称，才能定位公开榜名次。');
      } else if (standing.rank === null || standing.bestScore === null) {
        setPersonalStanding('本赛季还没有已验分的公开战绩；完成每日挑战后再来查看。');
      } else {
        setPersonalStanding(`公开榜第 ${standing.rank} 名 · ${standing.bestScore} 分（共 ${standing.totalPlayers} 人）`);
      }
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        setPersonalStanding('登录后可查看你的公开赛季名次。');
        onRequireLogin();
      } else {
        setPersonalStanding('暂时无法读取名次，请稍后重试。');
      }
    } finally {
      setPersonalStandingBusy(false);
    }
  }

  async function startRankedChallenge() {
    if (rankedBusy || rankedSubmitting || rankedRun) return;
    setRankedBusy(true);
    setRankedStatus('正在向赛季服务器领取每日挑战…');
    try {
      const run = await createPrecisionRun();
      const snapshot = run.scenarioSnapshot === undefined ? undefined : parsePrecisionScenarioDocument({
        schemaVersion: 1, worldId: 'arena-' + run.scenarioId, scenario: run.scenarioSnapshot,
      }, 'arena-' + run.scenarioId);
      if (run.rulesVersion !== PRECISION_RULES_VERSION || !getPrecisionScenario(run.scenarioId) ||
          snapshot === null || (run.contentVersion === BUILTIN_PRECISION_CONTENT_VERSION) === Boolean(snapshot)) {
        throw new Error('服务器下发的场景规则版本与客户端不一致');
      }
      const nextChallenge = createPrecisionChallenge(run.scenarioId, run.targetPercent, run.seed, snapshot);
      resetRound(nextChallenge, run.contentVersion, run);
      setResumedPractice(false);
    } catch (error) {
      setRankedStatus(error instanceof ApiError && error.status === 401
        ? '正式排位需要登录账号。'
        : '无法领取每日挑战：' + (error instanceof Error ? error.message : '服务暂不可用'));
      if (error instanceof ApiError && error.status === 401) onRequireLogin();
    } finally {
      setRankedBusy(false);
    }
  }

  async function submitRankedResult(submission: PendingRankedSubmission) {
    if (rankedSubmitting) return;
    setRankedSubmitting(true);
    setRankedStatus('服务器正在复算本局指令…');
    try {
      const verified = await completePrecisionRun(submission.run.id, submission.input);
      if (!verified.verified || verified.passed !== submission.expected.passed ||
          verified.score !== submission.expected.score || verified.grade !== submission.expected.grade ||
          verified.finalTick !== submission.expected.finalTick ||
          !fingerprintStringsMatch(verified.finalFingerprint, submission.expected.finalFingerprint)) {
        throw new Error('服务器复算与本机战报不一致，成绩没有计入赛季榜');
      }
      onComplete(challengeScoreKey(submission.run.scenarioId, submission.run.targetPercent, submission.run.contentVersion), verified.score, verified.passed);
      setRankedStatus(verified.passed
        ? `✓ 服务器验分通过 · ${verified.grade} 段 · ${verified.score} 分，已计入正式赛季榜`
        : '本轮已由服务器复算 · 未达挑战契约，成绩不会进入排行榜');
      if (verified.passed) void refreshLeaderboard();
      setRankedRun(null);
      setPendingSubmission(null);
    } catch (error) {
      setRankedStatus('正式成绩暂未确认：' + (error instanceof Error ? error.message : '网络错误') + '。可重试提交。');
      if (error instanceof ApiError && error.status === 401) onRequireLogin();
    } finally {
      setRankedSubmitting(false);
    }
  }

  function recordAction(command: SimulationCommand) {
    if (!predictionLocked || result || actionsRemaining <= 0) return;
    const applied = applySimulationCommand(computer, command);
    if (!applied.accepted) return;
    setComputer(applied.state);
    setActions((current) => [...current, { atTick: computer.tick, command }]);
    const target = command.type === 'inspect' || command.type === 'repair-component' ? command.component
      : command.type === 'set-variable' ? variableTargets[command.variable] : null;
    triggerArenaFeedback(command.type === 'inspect' ? 'scan' : command.type === 'repair-component' ? 'repair' : 'adjust', target);
  }

  function lockPrediction() {
    if (!prediction) return;
    setPinnedRound(activeRound);
    setPredictionLocked(true);
    triggerArenaFeedback('lock');
  }

  function submitRound() {
    if (!predictionLocked || result || actions.length > maxActions) return;
    const finalTick = computer.tick + 10;
    const replay = replaySimulationFrom(challenge.initialState, actions, finalTick);
    const checked = verifyPrecisionRun({ challenge, actions, prediction, finalTick });
    if (replay.rejectedCommands !== 0 || !checked.valid || !checked.finalFingerprint ||
        !fingerprintStringsMatch(checked.finalFingerprint, simulationFingerprint(replay.state))) {
      setRankedStatus('本局指令无法通过本地规则复算，请重新部署。' + (checked.reason ? ' · ' + checked.reason : ''));
      return;
    }
    const nextComputer = replay.state;
    const nextResult: ArenaResult = {
      passed: checked.passed ?? false,
      score: checked.score ?? 0,
      grade: checked.grade ?? 'C',
      improvement: checked.improvement ?? 0,
      finalMetric: checked.finalMetric ?? '未知',
      finalTick: checked.finalTick ?? finalTick,
      finalFingerprint: checked.finalFingerprint,
      finalSignals: [...nextComputer.activeSignals],
      missingEvidence: checked.missingEvidence ?? [],
    };
    setComputer(nextComputer);
    setResult(nextResult);
    triggerArenaFeedback(nextResult.passed ? 'victory' : 'defeat');
    setReplayMatches(null);
    onReplayComplete?.({
      challenge,
      contentVersion: contentVersion ?? null,
      actions: actions.map((action) => ({ ...action, command: { ...action.command } })),
      prediction,
      finalTick,
      passed: nextResult.passed,
      score: nextResult.score,
      finalFingerprint: nextResult.finalFingerprint,
    });
    if (!rankedRun) {
      onComplete(scoreKey, nextResult.score, nextResult.passed);
      setRankedStatus('本机挑战记录已保存 · 复盘后可以立刻再战');
      return;
    }
    const submission: PendingRankedSubmission = {
      run: rankedRun,
      input: { actions, prediction, finalTick },
      expected: nextResult,
    };
    setPendingSubmission(submission);
    void submitRankedResult(submission);
  }

  function replayRound() {
    if (!result) return;
    const replay = replaySimulationFrom(challenge.initialState, actions, result.finalTick);
    setReplayMatches(replay.rejectedCommands === 0 && fingerprintStringsMatch(simulationFingerprint(replay.state), result.finalFingerprint));
  }

  const resultReview = result ? (() => {
    const unresolvedSignals = scenario.expectedSignals.filter((signal) => result.finalSignals.includes(signal));
    const objectivePassed = scenario.goal === 'boot'
      ? result.finalMetric === '就绪'
      : result.improvement >= challenge.targetPercent;
    const objectiveDetail = scenario.goal === 'boot'
      ? `最终启动状态 ${result.finalMetric} · 通关要求 就绪`
      : scenario.goal === 'network-latency'
        ? `延迟下降 ${result.improvement.toFixed(1)}% · 目标 ${challenge.targetPercent}%`
        : `${scenario.goal === 'display-refresh' ? '刷新率提升' : '性能提升'} ${result.improvement.toFixed(1)}% · 目标 ${challenge.targetPercent}%`;
    return [
      {
        id: 'prediction', passed: prediction === scenario.rootLabel, title: '根因判断',
        detail: `你的判断：${prediction || '未选择'} · 正确根因：${scenario.rootLabel}`,
      },
      {
        id: 'signals', passed: unresolvedSignals.length === 0, title: '故障信号',
        detail: unresolvedSignals.length
          ? `仍未排除：${unresolvedSignals.map(signalLabel).join('、')}`
          : '开局记录的故障信号均已排除',
      },
      { id: 'objective', passed: objectivePassed, title: '修复后复测', detail: objectiveDetail },
      {
        id: 'evidence', passed: result.missingEvidence.length === 0, title: '诊断证据',
        detail: result.missingEvidence.length
          ? `维修前还缺少扫描：${result.missingEvidence.map(componentLabel).join('、')}`
          : scenario.requiredInspections?.length
            ? `已在首次维修前扫描：${scenario.requiredInspections.map(componentLabel).join('、')}`
            : '本局没有额外取证要求',
      },
    ];
  })() : null;
  const recoveryDespiteWrongDiagnosis = Boolean(result && resultReview && resultReview.every((check) =>
    check.id === 'prediction' ? !check.passed : check.passed,
  ));
  const recoveryHeadline = scenario.goal === 'boot'
    ? '启动已恢复'
    : scenario.goal === 'network-latency'
      ? '链路已恢复'
      : scenario.goal === 'display-refresh'
        ? '画面已恢复'
        : '性能已恢复';
  const recoveryMetricText = result
    ? scenario.goal === 'boot'
      ? `启动状态 ${result.finalMetric}`
      : scenario.goal === 'network-latency'
        ? `延迟 ${result.finalMetric} ms`
        : scenario.goal === 'display-refresh'
          ? `刷新率 ${result.finalMetric} Hz`
          : `帧率 ${result.finalMetric} FPS`
    : '';
  const retryAdvice = result && !result.passed && resultReview ? resultReview.flatMap(check => {
    if (check.passed) return [];
    switch (check.id) {
      case 'prediction': return [`先对照扫描读数与故障信号，再锁定根因。上局根因是 ${scenario.rootLabel}。`];
      case 'signals': return [`针对残留信号复查 ${componentLabel(scenario.rootComponent)}，维修后再次复测。`];
      case 'objective': return [scenario.goal === 'boot'
        ? '修复后确认启动状态达到「就绪」。'
        : `保持同一负载复测，检查${scenario.goal === 'network-latency' ? '延迟下降' : scenario.goal === 'display-refresh' ? '刷新率提升' : '性能提升'}是否达到 ${challenge.targetPercent}% 目标。`];
      case 'evidence': return [`首次维修前补扫 ${result.missingEvidence.map(componentLabel).join('、')}。`];
      default: return [];
    }
  }) : [];

  return (
    <section className="arena-page" aria-labelledby="arena-title">
      <header className="arena-heading">
        <div>
          <div className="eyebrow"><span className="eyebrow-line" /> PC WORLD ARENA · SEASON CHALLENGE</div>
          <h1 id="arena-title">性能擂台</h1>
          <p>工作站告急，保护性降频已经触发。用有限行动找出真正瓶颈，打赢这一局；每日同题公平开战，赛季榜上见真章。</p>
        </div>
        <div className="arena-heading-actions">
          <button type="button" className="primary-button arena-rank-button" onClick={() => void startRankedChallenge()} disabled={rankedBusy || rankedSubmitting || Boolean(rankedRun)}>
            {rankedBusy ? '正在领取…' : rankedRun ? '每日排位进行中' : rankedRound && result ? '再战每日赛题' : '🏆 领取每日赛题'}
          </button>
          <div className="arena-rule-chip">服务器验分 · 同日同题同 seed</div>
        </div>
      </header>
      <div className={`arena-stage-shell${result ? result.passed ? ' arena-stage-result-victory' : ' arena-stage-result-defeat' : ''}`}>
        <ArenaScene selected={selectedPart} predictionLocked={predictionLocked} completed={Boolean(result?.passed)} actionCue={arenaFeedback}
          onPick={predictionLocked && !result && actionsRemaining > 0 ? setSelectedPart : undefined} />
        {arenaFeedback.id > 0 && <i key={arenaFeedback.id} className={`arena-stage-flash arena-stage-flash-${arenaFeedback.kind}`} aria-hidden="true" />}
        <div className="arena-stage-topline"><span>{rankedRound ? '今日赛季挑战' : '训练赛场'} · {scenario.title}</span><strong>{result?.passed ? '契约达成' : predictionLocked ? '操作窗口开启' : '等待选手锁定判断'}</strong></div>
        <div className="arena-stage-contract"><small>本局目标</small><strong>{targetText}</strong><span>{rankedRound ? '正式计分 · ' : '固定种子 · '}seed {challenge.seed}</span></div>
        <div className="arena-stage-hud">
          <div className="arena-stage-hud-heading"><span>{objectiveProgressName}</span><strong>{objectiveProgressText}</strong></div>
          <div className="arena-objective-track" role="progressbar" aria-label={objectiveProgressName} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(objectiveProgress)} aria-valuetext={objectiveProgressText}>
            <span style={{ width: objectiveProgress + '%' }} />
          </div>
          <div className="arena-action-budget" role="meter" aria-label="剩余行动次数" aria-valuemin={0} aria-valuemax={maxActions} aria-valuenow={Math.max(0, actionsRemaining)} aria-valuetext={'剩余 ' + Math.max(0, actionsRemaining) + ' 次行动，共 ' + maxActions + ' 次'}>
            <span aria-hidden="true" className="arena-action-pips">{Array.from({ length: maxActions }, (_, index) => <i className={index < actions.length ? 'arena-action-pip arena-action-pip-used' : 'arena-action-pip'} key={index} />)}</span>
            <strong>行动余量 {Math.max(0, actionsRemaining)} / {maxActions}</strong>
          </div>
        </div>
      </div>
      <div className="arena-stage-tools">
        <div className="arena-stage-tools-heading"><span>战场操作台</span><strong>{predictionLocked ? `已选 · ${componentLabel(selectedPart)}` : '锁定判断后可点选场景部件'}</strong></div>
        {arenaFeedback.id > 0 && <p className="arena-action-status" role="status" key={arenaFeedback.id}>{feedbackLabels[arenaFeedback.kind]}{arenaFeedback.target ? ` · ${componentLabel(arenaFeedback.target)}` : ' · 核心'}</p>}
        <div className="arena-action-grid">
          <label>虚拟部件<select value={selectedPart} onChange={(event) => setSelectedPart(event.target.value as SimulationComponentId)} disabled={!predictionLocked || Boolean(result) || actionsRemaining <= 0}>{parts.map((part) => <option key={part.id} value={part.id}>{part.name}</option>)}</select></label>
          <button className="secondary-button" onClick={() => recordAction({ type: 'inspect', component: selectedPart })} disabled={!predictionLocked || Boolean(result) || actionsRemaining <= 0}>扫描</button>
          <button className="secondary-button" onClick={() => recordAction({ type: 'repair-component', component: selectedPart })} disabled={!predictionLocked || Boolean(result) || actionsRemaining <= 0}>维修</button>
        </div>
      </div>
      {resumedPractice && <div className="arena-save-status" role="status">已恢复练习赛 · {scenario.title} · {actions.length} 次行动 · 判断{predictionLocked ? '已锁定' : '待锁定'}</div>}
      <div className="arena-personal-strip">
        <span>个人纪录 <strong>{bestScore || '—'}</strong></span>
        <span>本挑战次数 <strong>{attempts}</strong></span>
        <span>本局行动 <strong>{result ? `${result.grade} 段 · ${result.score} 分` : `${actions.length}/${maxActions}`}</strong></span>
        <span>挑战类型 <strong>{rankedRound ? '每日排位' : '自由练习'}</strong></span>
      </div>
      <div className="arena-grid">
        <div className="arena-main">
          <section className="arena-card">
            <div className="lab-card-heading"><div><span className="card-kicker">ROUND SETUP · ARENA & TRANSFER MISSIONS</span><h2>挑选一场战局</h2></div><span className="lab-chip">{challenge.seed} · {computer.rulesVersion}</span></div>
            <div className="arena-select-row">
              <label>故障战区<select value={scenario.id} onChange={(event) => restartPractice(event.target.value, challenge.targetPercent)} disabled={predictionLocked || rankedRound}>
                {(catalog?.entries ?? precisionScenarios).map((item) => <option key={item.id} value={item.id}>{item.id === scenario.id ? scenario.title : item.title}</option>)}
              </select></label>
              <label>{scenario.goal === 'boot' ? '战局限制' : '挑战强度'}<select value={challenge.targetPercent} onChange={(event) => restartPractice(scenario.id, Number(event.target.value))} disabled={predictionLocked || rankedRound}>
                {precisionTargets.map((target) => <option key={target} value={target}>{scenario.goal === 'boot' ? `最高 ${6 - target / 10} 次操作 · 难度 ${target}` : `目标 ${target}% · 最多 ${6 - target / 10} 次操作`}</option>)}
              </select></label>
            </div>
            {!rankedRound && <div className="arena-variant-row">
              <span>换战区、难度和种子，练不同故障路线；不计入赛季榜。</span>
              <button className="secondary-button" onClick={rollPracticeVariant} disabled={predictionLocked}>抽取随机变式 ↻</button>
            </div>}
            {!rankedRound && comparison && !result && <ArenaPlanReview previous={comparison}
              rootLabel={scenario.rootLabel} labelAction={actionLabel}
              labelEvidence={(id) => componentLabel(id as SimulationComponentId)} labelSignal={signalLabel} />}
            <div className="arena-symptom"><span>现场战报</span><strong>{scenario.symptom}</strong></div>
            <div className="arena-kpis">
              <div><span>{metricName}</span><strong>{baselineMetric}</strong></div>
              <div><span>当前实测</span><strong>{currentMetric}</strong></div>
              <div><span>剩余操作</span><strong>{actionsRemaining} / {maxActions}</strong></div>
              <div><span>{computer.metrics.fanRpm === undefined ? '温度 / 稳定性' : '温度 / 风扇转速'}</span><strong>{computer.metrics.cpuTemperature}°C · {computer.metrics.fanRpm === undefined ? computer.metrics.stabilityScore : `${computer.metrics.fanRpm} RPM`}</strong></div>
            </div>
          </section>

          <section className="arena-card">
            <span className="card-kicker">STEP 01 · COMMIT BEFORE THE FIX</span><h2>锁定你的判断</h2>
            <div className="arena-answer-row" role="group" aria-label="选择你判断的故障根因">{parts.map((part) => <button key={part.id} aria-pressed={prediction === part.name} className={prediction === part.name ? 'adventure-answer adventure-answer-active' : 'adventure-answer'} onClick={() => setPrediction(part.name)} disabled={predictionLocked || Boolean(result)}>{part.name}</button>)}</div>
            {!predictionLocked ? <button className="secondary-button" onClick={lockPrediction} disabled={!prediction}>锁定预测</button> : <div className="arena-locked">本轮已锁定：<strong>{prediction}</strong><span>锁定后不能改判，读完现场再出手。</span></div>}
          </section>

          <section className="arena-card">
            <div className="lab-card-heading"><div><span className="card-kicker">STEP 02 · SPEND YOUR ACTIONS</span><h2>执行诊断与修复</h2></div><span className="lab-chip">剩余 {actionsRemaining} 次</span></div>
            {scenario.requiredInspections && scenario.requiredInspections.length > 0 && <div className="arena-evidence-checklist" aria-label="本局必取证据">
              <b>必取证据</b>
              {scenario.requiredInspections.map((component) => {
                const inspected = actions.some(({ command }) => command.type === 'inspect' && command.component === component);
                return <span key={component} className={inspected ? 'arena-evidence-done' : ''}>{inspected ? '✓' : '○'} 扫描{componentLabel(component)}</span>;
              })}
            </div>}
            <div className="arena-adjustment">
              <label>战术参数<select value={variable.name} onChange={(event) => {
                const name = event.target.value as ExperimentVariable;
                setVariable({ name, value: tacticalDefaults[name] });
                setVariableDraft(String(tacticalDefaults[name]));
              }} disabled={!predictionLocked || Boolean(result) || actionsRemaining <= 0}>
                <option value="fan-curve">风扇曲线</option><option value="resolution-scale">分辨率倍率</option><option value="working-set-gb">工作集大小</option><option value="texture-workset-gb">纹理工作集</option><option value="storage-free-space-gb">系统盘余量</option><option value="network-distance-km">链路距离</option>
              </select></label>
              <input aria-label="战术参数数值" aria-invalid={!variableValid} aria-describedby="arena-variable-range" type="number" step="any" min={variableMin} max={variableMax} value={variableDraft} onChange={(event) => {
                const draft = event.target.value;
                const value = Number(draft);
                setVariableDraft(draft);
                if (draft.trim() && Number.isFinite(value) && value >= variableMin && value <= variableMax) {
                  setVariable((current) => ({ ...current, value }));
                }
              }} disabled={!predictionLocked || Boolean(result) || actionsRemaining <= 0} />
              <small id="arena-variable-range">范围 {variableMin}–{variableMax}{!variableValid && ' · 请调整数值'}</small>
              <button className="secondary-button" onClick={() => recordAction({ type: 'set-variable', variable: variable.name, value: variable.value })} disabled={!variableValid || !predictionLocked || Boolean(result) || actionsRemaining <= 0}>应用战术</button>
            </div>
            <div className="arena-action-list" aria-live="polite" aria-relevant="additions">{actions.length ? actions.map((action, index) => <span key={`${index}-${action.command.type}`}>{String(index + 1).padStart(2, '0')} · {actionLabel(action.command)}</span>) : <span>扫描、维修和战术参数修改都会消耗行动。高强度目标留给你的容错更少。</span>}</div>
            {result ? (
              <div role="status" aria-live="polite" className={`${result.passed ? 'arena-result arena-result-pass' : 'arena-result'}${recoveryDespiteWrongDiagnosis ? ' arena-result-recovery' : ''}`}>
                <strong>{result.passed ? `${result.grade} 段 · ${result.score} 分` : recoveryDespiteWrongDiagnosis ? `${recoveryHeadline} · 首判失误` : '本局未通过 · 查看复盘后再战'}</strong>
                <span>{scenario.goal === 'boot' ? `启动状态：${result.finalMetric}` : scenario.goal === 'network-latency' ? `最终延迟 ${result.finalMetric} ms · 下降 ${result.improvement.toFixed(1)}%` : scenario.goal === 'display-refresh' ? `最终屏幕刷新率 ${result.finalMetric} Hz · 提升 ${result.improvement.toFixed(1)}%` : `最终渲染帧率 ${result.finalMetric} FPS · 提升 ${result.improvement.toFixed(1)}%`}</span>
                <small>目标根因 {scenario.rootLabel} · 预测 {prediction} · 行动 {actions.length}/{maxActions}{result.passed && bestScore > 0 ? ` · 个人最佳 ${Math.max(bestScore, result.score)}` : ''}</small>
                {recoveryDespiteWrongDiagnosis && <div className="arena-recovery-summary" aria-label="维修已生效，但首判错误">
                  <div className="arena-recovery-outcomes">
                    <span className="arena-recovery-fixed"><i aria-hidden="true">✓</i><span><b>维修复测</b>{recoveryMetricText}</span></span>
                    <span className="arena-recovery-misread"><i aria-hidden="true">×</i><span><b>首判失误</b>{prediction || '未选择'} → {scenario.rootLabel}</span></span>
                  </div>
                  <p><b>现场证据</b><span>{scenario.symptom} → 修复后{recoveryMetricText}，故障信号已清除。</span></p>
                </div>}
                {resultReview && <div className="arena-result-checklist" role="list" aria-label="本局通关条件复盘">
                  <b>战后复盘 · 找到下一局的突破口</b>
                  {resultReview.map((check) => <div className={`arena-result-check ${check.passed ? 'arena-result-check-pass' : 'arena-result-check-fail'}`} role="listitem" key={check.id}>
                    <i aria-hidden="true">{check.passed ? '✓' : '×'}</i>
                    <span><strong>{check.title}</strong>{check.detail}</span>
                  </div>)}
                </div>}
                {!result.passed && <div className="arena-debrief">
                  <b>下一局先做</b>
                  {retryAdvice.map(advice => <span key={advice}>{advice}</span>)}
                  {!rankedRound && <button type="button" className="secondary-button" onClick={retryForComparison}>同题调整方案 <span aria-hidden="true">↻</span></button>}
                </div>}
                <div className="arena-debrief"><b>战后拆解</b><span>{scenario.debrief}</span>{result.finalSignals.length > 0 && <small>残留信号：{result.finalSignals.map(signalLabel).join('、')}</small>}</div>
                {!rankedRound && comparison && <ArenaPlanReview previous={comparison}
                  current={{ result, actions, prediction }} rootLabel={scenario.rootLabel} labelAction={actionLabel}
                  labelEvidence={(id) => componentLabel(id as SimulationComponentId)} labelSignal={signalLabel} />}
              </div>
            ) : <button className="primary-button arena-submit" onClick={submitRound} disabled={!predictionLocked || rankedSubmitting}>结束本轮并复测 <span>→</span></button>}
            {rankedRound && rankedStatus && <div className="arena-ranked-status" role="status">{rankedStatus}</div>}
            {pendingSubmission && <div className="arena-replay-row"><button className="secondary-button" onClick={() => void submitRankedResult(pendingSubmission)} disabled={rankedSubmitting}>{rankedSubmitting ? '服务器验分中…' : '重试正式结算'}</button></div>}
            {result && <div className="arena-replay-row">
              <button className="secondary-button" onClick={replayRound}>复算本局回放</button>
              {!rankedRound && result.passed && <button className="secondary-button" onClick={retryForComparison}>同题试另一方案</button>}
              {replayMatches !== null && <strong className={replayMatches ? 'arena-replay-good' : 'arena-replay-bad'}>{replayMatches ? '回放状态一致' : '回放状态不同'}</strong>}
              {!rankedRound && <button className="secondary-button" onClick={rollPracticeVariant}>随机变式挑战</button>}
              {(rankedRound || !recoveryDespiteWrongDiagnosis) && <button className="primary-button" onClick={() => restartPractice()} disabled={rankedSubmitting}>再来一局</button>}
            </div>}
            {!result && rankedRound && <div className="arena-replay-row"><button className="text-button" onClick={() => restartPractice()} disabled={rankedSubmitting}>退出排位 · 改为本地练习</button></div>}
          </section>
        </div>
        <aside className="arena-side">
          <section className="arena-card"><span className="card-kicker">ROUND RULES</span><h2>胜负与段位</h2><ul>
            <li>每日正式赛题由服务器生成；同一赛季日期内所有玩家拿到相同场景、目标和 seed。</li>
            <li>先锁定根因，再限次操作。系统按开局锁定的故障信号复测；修复后信号消失算排除成功，再检查目标指标和行动效率。</li>
            <li>帧率战局要达到目标提升；网络战局看延迟下降；启动战局必须恢复启动链。</li>
            <li>S/A/B/C 段按服务器成绩授予。正式榜只接收服务器复算通过的胜局。</li>
          </ul></section>
          <section className="arena-card arena-standings-card">
            <div className="arena-standings-topline"><span>SEASON · VERIFIED</span><div className="arena-standings-actions"><button type="button" className="arena-standing-me" onClick={() => void revealMyStanding()} disabled={personalStandingBusy}>{personalStandingBusy ? '读取中…' : '我的名次'}</button><button type="button" onClick={() => void refreshLeaderboard()} disabled={leaderboardLoading}>{leaderboardLoading ? '同步中' : '↻ 刷新'}</button></div></div>
            <h2>赛季巅峰榜 <small>最高分</small></h2>
            {personalStanding && <div className="arena-my-standing" role="status" aria-live="polite">{personalStanding}</div>}
            <div className="arena-chase-callout"><span>你的追分目标</span><strong>{chaseText}</strong></div>
            {leaderboardError ? <div className="arena-standings-empty"><span>榜单暂时未连接</span><button type="button" onClick={() => void refreshLeaderboard()}>重新连接</button></div>
              : leaderboardLoading && !leaderboardEntries.length ? <div className="arena-standings-empty">正在呼叫赛季榜…</div>
                : leaderboardEntries.length ? <ol className="arena-standings-list">{leaderboardEntries.slice(0, 5).map((entry) => <li className={Number(entry.rank) === 1 ? 'arena-standings-first' : ''} key={`${entry.rank}-${entry.nickname}`}><span className="arena-standings-rank">{Number(entry.rank) === 1 ? '♛' : `#${entry.rank}`}</span><span className="arena-standings-name">{entry.nickname}</span><strong>{entry.best_score}<small>分</small></strong></li>)}</ol>
                  : <div className="arena-standings-empty">还没有公开战绩。拿下今日挑战，你可以成为榜单首位选手。</div>}
            <p className="arena-standings-footnote">仅显示允许公开昵称的服务器验分成绩；排名按赛季个人最高分。</p>
          </section>
          <section className="arena-card"><span className="card-kicker">CAUSAL SIGNALS</span><h2>实时因果信号</h2>{computer.activeSignals.length ? computer.activeSignals.map((signal) => <p className="arena-event" key={signal}><b>ALERT</b>{signal}</p>) : <p className="arena-event">本轮当前没有活动异常信号。</p>}{computer.events.slice(-4).reverse().map((item) => <p className="arena-event" key={item.id}><b>STEP {item.tick}</b>{item.message}</p>)}</section>
          <section className="arena-card"><span className="card-kicker">PERSONAL LADDER</span><h2>本战区冲段</h2><div className="arena-personal-record"><span>{scenario.title}</span><strong>{bestScore || '尚无纪录'}</strong><small>挑战 {attempts} 次 · {scenario.goal === 'boot' ? '修复启动链并节省操作' : `目标 ${challenge.targetPercent}%`}</small></div><p className="arena-personal-note">每次胜利都留下战区纪录。换一条战术路线，再把个人最佳往上推。</p></section>
        </aside>
      </div>
    </section>
  );
}
