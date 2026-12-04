import { useEffect, useMemo, useState } from 'react';
import {
  applySimulationCommand,
  replaySimulationFrom,
  simulationFingerprint,
  type ComputerState,
  type SimulationCommand,
  type SimulationComponentId,
} from '../simulation/engine';
import { ArenaScene } from '../scene/GameStages';
import {
  createPrecisionChallenge,
  getPrecisionScenario,
  parsePrecisionScenarioDocument,
  precisionScenarios,
  precisionTargets,
  PRECISION_RULES_VERSION,
  BUILTIN_PRECISION_CONTENT_VERSION,
  verifyPrecisionRun,
  type PrecisionChallenge,
  type PrecisionRunAction,
  type PrecisionScenarioId,
  type PrecisionScenario,
  type PrecisionTarget,
} from '../game/precision-challenge';
import { ApiError, completePrecisionRun, createPrecisionRun, getLeaderboard, type RankedPrecisionRun } from '../storage/cloud-progress';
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

type ArenaResult = {
  passed: boolean;
  score: number;
  grade: 'S' | 'A' | 'B' | 'C';
  improvement: number;
  finalMetric: number | string;
  finalTick: number;
  finalFingerprint: string;
  finalSignals: string[];
};
type PendingRankedSubmission = {
  run: RankedPrecisionRun;
  input: { actions: PrecisionRunAction[]; prediction: string; finalTick: number };
  expected: ArenaResult;
};
type PrecisionLeaderboardEntry = Awaited<ReturnType<typeof getLeaderboard>>[number];
type PrecisionArenaProps = {
  initialScenarioId?: string;
  bestScores: Record<string, number>;
  completionCounts: Record<string, number>;
  onComputerChange?: (state: ComputerState) => void;
  onComplete: (scoreKey: string, score: number, passed: boolean) => void;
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

export function PrecisionArena({ initialScenarioId, bestScores, completionCounts, onComputerChange, onComplete, onRequireLogin }: PrecisionArenaProps) {
  const [catalog, setCatalog] = useState<{ contentVersion: string; entries: PrecisionScenario[] } | null>(null);
  const [pinnedRound, setPinnedRound] = useState<{ challenge: PrecisionChallenge; contentVersion?: string } | null>(null);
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
  const [computerOverride, setComputer] = useState<ComputerState | null>(null);
  const computer = computerOverride ?? challenge.initialState;
  const [prediction, setPrediction] = useState('');
  const [predictionLocked, setPredictionLocked] = useState(false);
  const [actions, setActions] = useState<PrecisionRunAction[]>([]);
  const [result, setResult] = useState<ArenaResult | null>(null);
  const [replayMatches, setReplayMatches] = useState<boolean | null>(null);
  const [selectedPart, setSelectedPart] = useState<SimulationComponentId>(getPrecisionScenario(focusedScenarioId ?? '')?.rootComponent ?? defaultScenario.rootComponent);
  const [variable, setVariable] = useState<{ name: 'resolution-scale' | 'working-set-gb' | 'texture-workset-gb' | 'storage-free-space-gb' | 'fan-curve' | 'network-distance-km'; value: number }>({ name: 'fan-curve', value: 90 });
  const [rankedRun, setRankedRun] = useState<RankedPrecisionRun | null>(null);
  const [rankedRound, setRankedRound] = useState(false);
  const [rankedBusy, setRankedBusy] = useState(false);
  const [rankedSubmitting, setRankedSubmitting] = useState(false);
  const [rankedStatus, setRankedStatus] = useState('');
  const [pendingSubmission, setPendingSubmission] = useState<PendingRankedSubmission | null>(null);
  const [leaderboardEntries, setLeaderboardEntries] = useState<PrecisionLeaderboardEntry[]>([]);
  const [leaderboardLoading, setLeaderboardLoading] = useState(true);
  const [leaderboardError, setLeaderboardError] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(4000)]);
    void fetchLatestModeCatalog('arena', arenaWorldIds, parsePrecisionScenarioDocument, signal).then((release) => {
      if (release && !signal.aborted && release.contentVersion !== BUILTIN_PRECISION_CONTENT_VERSION) setCatalog(release);
    });
    return () => controller.abort();
  }, []);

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
  const metricName = scenario.goal === 'fps' ? '固定基线帧率' : scenario.goal === 'network-latency' ? '链路基线延迟' : '基线启动状态';
  const baselineMetric = scenario.goal === 'fps'
    ? `${base.metrics.fps} FPS`
    : scenario.goal === 'network-latency'
      ? `${base.metrics.networkLatencyMs} ms`
      : base.metrics.bootStatus;
  const currentMetric = scenario.goal === 'fps'
    ? `${computer.metrics.fps} FPS`
    : scenario.goal === 'network-latency'
      ? `${computer.metrics.networkLatencyMs} ms`
      : computer.metrics.bootStatus;
  const targetText = scenario.goal === 'boot'
    ? `恢复启动链 · 最多 ${maxActions} 次操作`
    : scenario.goal === 'network-latency'
      ? `延迟下降 ${challenge.targetPercent}% · 最多 ${maxActions} 次操作`
      : `性能提升 ${challenge.targetPercent}% · 最多 ${maxActions} 次操作`;

  function resetRound(nextChallenge: PrecisionChallenge, version?: string, run: RankedPrecisionRun | null = null) {
    const nextScenario = nextChallenge.scenarioSnapshot ?? getPrecisionScenario(nextChallenge.scenarioId) ?? defaultScenario;
    setPinnedRound({ challenge: nextChallenge, contentVersion: version });
    setComputer(null);
    setPrediction('');
    setPredictionLocked(false);
    setActions([]);
    setResult(null);
    setReplayMatches(null);
    setSelectedPart(nextScenario.rootComponent);
    setVariable({ name: 'fan-curve', value: 90 });
    setRankedRun(run);
    setRankedRound(Boolean(run));
    setRankedStatus(run ? '每日正式挑战已从服务器领取。' : '');
    setPendingSubmission(null);
  }

  function restartPractice(nextScenarioId: string = challenge.scenarioId, nextTarget: number = challenge.targetPercent) {
    const released = catalog?.entries.find(({ id }) => id === nextScenarioId);
    const nextScenario = released ?? getPrecisionScenario(nextScenarioId) ?? defaultScenario;
    const nextChallenge = createPrecisionChallenge(nextScenario.id, nextTarget, nextScenario.practiceSeed, released);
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
          verified.finalTick !== submission.expected.finalTick || verified.finalFingerprint !== submission.expected.finalFingerprint) {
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
  }

  function lockPrediction() {
    if (!prediction) return;
    setPinnedRound(activeRound);
    setPredictionLocked(true);
  }

  function submitRound() {
    if (!predictionLocked || result || actions.length > maxActions) return;
    const finalTick = computer.tick + 10;
    const replay = replaySimulationFrom(challenge.initialState, actions, finalTick);
    const checked = verifyPrecisionRun({ challenge, actions, prediction, finalTick });
    if (replay.rejectedCommands !== 0 || !checked.valid || !checked.finalFingerprint ||
        checked.finalFingerprint !== simulationFingerprint(replay.state)) {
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
    };
    setComputer(nextComputer);
    onComputerChange?.(nextComputer);
    setResult(nextResult);
    setReplayMatches(null);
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
    setReplayMatches(replay.rejectedCommands === 0 && simulationFingerprint(replay.state) === result.finalFingerprint);
  }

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
      <div className="arena-stage-shell">
        <ArenaScene root={scenario.rootComponent === 'cooling' || scenario.rootComponent === 'case' ? 'cooling' : scenario.rootComponent === 'gpu' ? 'gpu' : scenario.rootComponent === 'memory' ? 'memory' : 'cpu'} predictionLocked={predictionLocked} completed={Boolean(result?.passed)} />
        <div className="arena-stage-topline"><span>{rankedRound ? '今日赛季挑战' : '训练赛场'} · {scenario.title}</span><strong>{result?.passed ? '契约达成' : predictionLocked ? '操作窗口开启' : '等待选手锁定判断'}</strong></div>
        <div className="arena-stage-contract"><small>本局目标</small><strong>{targetText}</strong><span>{rankedRound ? '正式计分 · ' : '固定种子 · '}seed {challenge.seed}</span></div>
      </div>
      <div className="arena-personal-strip">
        <span>个人纪录 <strong>{bestScore || '—'}</strong></span>
        <span>本挑战次数 <strong>{attempts}</strong></span>
        <span>本局行动 <strong>{result ? `${result.grade} 段 · ${result.score} 分` : `${actions.length}/${maxActions}`}</strong></span>
        <span>挑战类型 <strong>{rankedRound ? '每日排位' : '自由练习'}</strong></span>
      </div>
      <div className="arena-grid">
        <div className="arena-main">
          <section className="arena-card">
            <div className="lab-card-heading"><div><span className="card-kicker">ROUND SETUP · 13 HARDWARE FRONTS</span><h2>挑选一场战局</h2></div><span className="lab-chip">{challenge.seed} · {computer.rulesVersion}</span></div>
            <div className="arena-select-row">
              <label>故障战区<select value={scenario.id} onChange={(event) => restartPractice(event.target.value, challenge.targetPercent)} disabled={predictionLocked || rankedRound}>
                {(catalog?.entries ?? precisionScenarios).map((item) => <option key={item.id} value={item.id}>{item.id === scenario.id ? scenario.title : item.title}</option>)}
              </select></label>
              <label>{scenario.goal === 'boot' ? '战局限制' : '挑战强度'}<select value={challenge.targetPercent} onChange={(event) => restartPractice(scenario.id, Number(event.target.value))} disabled={predictionLocked || rankedRound}>
                {precisionTargets.map((target) => <option key={target} value={target}>{scenario.goal === 'boot' ? `最高 ${6 - target / 10} 次操作 · 难度 ${target}` : `目标 ${target}% · 最多 ${6 - target / 10} 次操作`}</option>)}
              </select></label>
            </div>
            <div className="arena-symptom"><span>现场战报</span><strong>{scenario.symptom}</strong></div>
            <div className="arena-kpis">
              <div><span>{metricName}</span><strong>{baselineMetric}</strong></div>
              <div><span>当前实测</span><strong>{currentMetric}</strong></div>
              <div><span>剩余操作</span><strong>{actionsRemaining} / {maxActions}</strong></div>
              <div><span>温度 / 稳定性</span><strong>{computer.metrics.cpuTemperature}°C · {computer.metrics.stabilityScore}</strong></div>
            </div>
          </section>

          <section className="arena-card">
            <span className="card-kicker">STEP 01 · COMMIT BEFORE THE FIX</span><h2>锁定你的判断</h2>
            <div className="arena-answer-row">{parts.map((part) => <button key={part.id} className={prediction === part.name ? 'adventure-answer adventure-answer-active' : 'adventure-answer'} onClick={() => setPrediction(part.name)} disabled={predictionLocked || Boolean(result)}>{part.name}</button>)}</div>
            {!predictionLocked ? <button className="secondary-button" onClick={lockPrediction} disabled={!prediction}>锁定预测</button> : <div className="arena-locked">本轮已锁定：<strong>{prediction}</strong><span>锁定后不能改判，读完现场再出手。</span></div>}
          </section>

          <section className="arena-card">
            <div className="lab-card-heading"><div><span className="card-kicker">STEP 02 · SPEND YOUR ACTIONS</span><h2>执行诊断与修复</h2></div><span className="lab-chip">剩余 {actionsRemaining} 次</span></div>
            <div className="arena-action-grid">
              <label>虚拟部件<select value={selectedPart} onChange={(event) => setSelectedPart(event.target.value as SimulationComponentId)} disabled={!predictionLocked || Boolean(result) || actionsRemaining <= 0}>{parts.map((part) => <option key={part.id} value={part.id}>{part.name}</option>)}</select></label>
              <button className="secondary-button" onClick={() => recordAction({ type: 'inspect', component: selectedPart })} disabled={!predictionLocked || Boolean(result) || actionsRemaining <= 0}>扫描</button>
              <button className="secondary-button" onClick={() => recordAction({ type: 'repair-component', component: selectedPart })} disabled={!predictionLocked || Boolean(result) || actionsRemaining <= 0}>维修</button>
            </div>
            <div className="arena-adjustment">
              <label>战术参数<select value={variable.name} onChange={(event) => setVariable((current) => ({ ...current, name: event.target.value as typeof current.name }))} disabled={!predictionLocked || Boolean(result) || actionsRemaining <= 0}>
                <option value="fan-curve">风扇曲线</option><option value="resolution-scale">分辨率倍率</option><option value="working-set-gb">工作集大小</option><option value="texture-workset-gb">纹理工作集</option><option value="storage-free-space-gb">系统盘余量</option><option value="network-distance-km">链路距离</option>
              </select></label>
              <input aria-label="战术参数数值" type="number" min={variable.name === 'resolution-scale' ? 0.5 : variable.name === 'storage-free-space-gb' ? 0 : 1} max={variable.name === 'resolution-scale' ? 2 : variable.name === 'working-set-gb' || variable.name === 'texture-workset-gb' ? 64 : variable.name === 'fan-curve' ? 100 : variable.name === 'network-distance-km' ? 5000 : 10_000} value={variable.value} onChange={(event) => setVariable((current) => ({ ...current, value: Number(event.target.value) }))} disabled={!predictionLocked || Boolean(result) || actionsRemaining <= 0} />
              <button className="secondary-button" onClick={() => recordAction({ type: 'set-variable', variable: variable.name, value: variable.value })} disabled={!predictionLocked || Boolean(result) || actionsRemaining <= 0}>应用战术</button>
            </div>
            <div className="arena-action-list">{actions.length ? actions.map((action, index) => <span key={`${index}-${action.command.type}`}>{String(index + 1).padStart(2, '0')} · {actionLabel(action.command)}</span>) : <span>扫描、维修和战术参数修改都会消耗行动。高强度目标留给你的容错更少。</span>}</div>
            {result ? (
              <div className={result.passed ? 'arena-result arena-result-pass' : 'arena-result'}>
                <strong>{result.passed ? `${result.grade} 段 · ${result.score} 分` : '战局未达标 · 重新部署再来'}</strong>
                <span>{scenario.goal === 'boot' ? `启动状态：${result.finalMetric}` : scenario.goal === 'network-latency' ? `最终延迟 ${result.finalMetric} ms · 下降 ${result.improvement.toFixed(1)}%` : `最终帧率 ${result.finalMetric} FPS · 提升 ${result.improvement.toFixed(1)}%`}</span>
                <small>目标根因 {scenario.rootLabel} · 预测 {prediction} · 行动 {actions.length}/{maxActions}{result.passed && bestScore > 0 ? ` · 个人最佳 ${Math.max(bestScore, result.score)}` : ''}</small>
                <div className="arena-debrief"><b>战后拆解</b><span>{scenario.debrief}</span>{result.finalSignals.length > 0 && <small>残留信号：{result.finalSignals.join('、')}</small>}</div>
              </div>
            ) : <button className="primary-button arena-submit" onClick={submitRound} disabled={!predictionLocked || rankedSubmitting}>结束本轮并复测 <span>→</span></button>}
            {rankedRound && rankedStatus && <div className="arena-ranked-status" role="status">{rankedStatus}</div>}
            {pendingSubmission && <div className="arena-replay-row"><button className="secondary-button" onClick={() => void submitRankedResult(pendingSubmission)} disabled={rankedSubmitting}>{rankedSubmitting ? '服务器验分中…' : '重试正式结算'}</button></div>}
            {result && <div className="arena-replay-row">
              <button className="secondary-button" onClick={replayRound}>复算本局回放</button>
              {replayMatches !== null && <strong className={replayMatches ? 'arena-replay-good' : 'arena-replay-bad'}>{replayMatches ? '回放状态一致' : '回放状态不同'}</strong>}
              <button className="primary-button" onClick={() => restartPractice()} disabled={rankedSubmitting}>再来一局</button>
            </div>}
            {!result && rankedRound && <div className="arena-replay-row"><button className="text-button" onClick={() => restartPractice()} disabled={rankedSubmitting}>退出排位 · 改为本地练习</button></div>}
          </section>
        </div>
        <aside className="arena-side">
          <section className="arena-card"><span className="card-kicker">ROUND RULES</span><h2>胜负与段位</h2><ul>
            <li>每日正式赛题由服务器生成；同一赛季日期内所有玩家拿到相同场景、目标和 seed。</li>
            <li>先锁定根因，再限次操作。系统会复演命令并检查信号、目标指标和行动效率。</li>
            <li>帧率战局要达到目标提升；网络战局看延迟下降；启动战局必须恢复启动链。</li>
            <li>S/A/B/C 段按服务器成绩授予。正式榜只接收服务器复算通过的胜局。</li>
          </ul></section>
          <section className="arena-card arena-standings-card">
            <div className="arena-standings-topline"><span>SEASON · VERIFIED</span><button type="button" onClick={() => void refreshLeaderboard()} disabled={leaderboardLoading}>{leaderboardLoading ? '同步中' : '↻ 刷新'}</button></div>
            <h2>赛季巅峰榜 <small>最高分</small></h2>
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
