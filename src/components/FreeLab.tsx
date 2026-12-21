import { useEffect, useRef, useState } from 'react';
import {
  advanceSimulation,
  applySimulationCommand,
  createComputerState,
  configureComputerState,
  fingerprintStringsMatch,
  LEGACY_SIMULATION_RULES_VERSION,
  SIMULATION_RULES_VERSION,
  upgradeComputerState,
  simulationFingerprint,
  type ComputerState,
  type CpuCacheAccessPattern,
  type ExperimentVariable,
  type SimulationCommand,
  type SimulationComponentId,
  type SimulationWorld,
  type WorkloadId,
} from '../simulation/engine';
import {
  applyFreeLabExperimentCommands,
  createFreeLabCheckpoint,
  FREE_LAB_MAX_EXPERIMENT_COMMANDS,
  FREE_LAB_MAX_EXPERIMENT_SECONDS,
  FREE_LAB_PREDICTION_TARGETS,
  predictFreeLabBottleneck,
  replayFreeLabExperiment,
  restoreFreeLabCheckpoint,
  type FreeLabCheckpoint,
  type FreeLabExperimentComparison,
  type FreeLabPrediction,
} from '../game/free-lab-experiment';
import type { FreeLabReplayPayload } from '../game/replay-envelope';
import { playGameSfx } from '../audio/game-sfx';
import { ProcessSchedulerQueue } from './ProcessSchedulerQueue';

const seed = 51029;
type NetworkPrediction = 'latency' | 'loss' | 'both' | 'neither';
type StoragePrediction = 'space' | 'speed' | 'neither';
const storagePredictions: Array<{ id: StoragePrediction; label: string }> = [
  { id: 'space', label: '解除空间不足导致的写入失败' },
  { id: 'speed', label: '提高设备本身的额定读取速度' },
  { id: 'neither', label: '两项都不会改变' },
];
const networkPredictions: Array<{ id: NetworkPrediction; label: string }> = [
  { id: 'latency', label: '时延下降，丢包基本不变' },
  { id: 'loss', label: '丢包下降，时延基本不变' },
  { id: 'both', label: '时延和丢包都下降' },
  { id: 'neither', label: '两项都基本不变' },
];
const workloads: Array<{ id: WorkloadId; label: string }> = [
  { id: 'desktop', label: '桌面多任务' },
  { id: 'game-1080p', label: '1080p 游戏' },
  { id: 'creator-4k', label: '4K 创作' },
  { id: 'network-lab', label: '网络实验' },
  { id: 'boot-check', label: '启动检查' },
];
const componentLabels: Record<SimulationComponentId, string> = {
  cooling: '散热', cpu: 'CPU', gpu: 'GPU', memory: '内存', storage: '存储', psu: '电源',
  motherboard: '主板', case: '机箱', network: '网络', firmware: 'BIOS/UEFI',
  operatingSystem: '操作系统', driver: '驱动', display: '显示器',
};
const worlds: Array<{ id: SimulationWorld; label: string }> = [
  { id: 'overview', label: '整机总览' },
  ...(['cpu', 'gpu', 'memory', 'storage', 'cooling', 'psu', 'motherboard', 'case', 'network', 'firmware', 'operatingSystem', 'driver', 'display'] as SimulationWorld[])
    .map((id) => ({ id, label: componentLabels[id as SimulationComponentId] })),
];
const variableLabels: Record<ExperimentVariable, string> = {
  'resolution-scale': '渲染分辨率倍率',
  'working-set-gb': '工作集大小',
  'texture-workset-gb': '显存纹理工作集',
  'storage-free-space-gb': '系统盘可用空间',
  'fan-curve': '风扇曲线',
  'network-distance-km': '链路距离',
};

type MetricDirection = 'higher' | 'lower' | 'observe';
type ComparisonMetric = {
  key: keyof ComputerState['metrics'];
  label: string;
  unit: string;
  direction: MetricDirection;
  group?: 'network' | 'bandwidth' | 'cache' | 'scheduler';
};

// Direction describes the metric under a comparable workload. Utilization
// and demand depend on the workload and are deliberately observational.
const comparisonMetricDefinitions: readonly ComparisonMetric[] = [
  { key: 'fps', label: '帧率', unit: ' FPS', direction: 'higher' },
  { key: 'stabilityScore', label: '稳定性', unit: '', direction: 'higher' },
  { key: 'cpuTemperature', label: 'CPU 温度', unit: '°C', direction: 'lower' },
  { key: 'memoryUtilization', label: '内存占用', unit: '%', direction: 'observe' },
  { key: 'memoryBandwidthCapacityGbps', label: '通道带宽上限', unit: ' GB/s', direction: 'higher', group: 'bandwidth' },
  { key: 'memoryBandwidthDemandGbps', label: '带宽需求', unit: ' GB/s', direction: 'observe', group: 'bandwidth' },
  { key: 'networkLatencyMs', label: '网络时延', unit: ' ms', direction: 'lower', group: 'network' },
  { key: 'packetLossPercent', label: '丢包率', unit: '%', direction: 'lower', group: 'network' },
  { key: 'cpuCacheHitRatePercent', label: '缓存命中率', unit: '%', direction: 'higher', group: 'cache' },
  { key: 'cpuCacheAverageAccessNs', label: '平均访存延迟', unit: ' ns', direction: 'lower', group: 'cache' },
  { key: 'cpuCacheEffectiveCapacityPercent', label: 'CPU 有效供给', unit: '%', direction: 'higher', group: 'cache' },
  { key: 'processForegroundCpuSharePercent', label: '前台 CPU 时间片', unit: '%', direction: 'observe', group: 'scheduler' },
  { key: 'processSchedulerQueueDelayMs', label: '队列等待', unit: ' ms', direction: 'lower', group: 'scheduler' },
];

function interventionSource(command: SimulationCommand): string | null {
  switch (command.type) {
    case 'inspect':
    case 'switch-world': return null;
    case 'set-variable': return variableLabels[command.variable];
    case 'set-workload': return '负载';
    case 'set-cpu-cache': return 'CPU 缓存';
    case 'set-process-scheduler': return '进程调度';
    case 'set-paging-file': return '分页文件';
    case 'degrade-component':
    case 'repair-component': return componentLabels[command.component];
  }
}

function metricReading(state: ComputerState, key: ComparisonMetric['key']): number | null {
  const value = state.metrics[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function Metric({ label, value, unit, tone = '' }: { label: string; value: number | string; unit?: string; tone?: string }) {
  return <div className="lab-metric"><span>{label}</span><strong className={tone}>{value}<small>{unit}</small></strong></div>;
}

function CpuCacheFlow({ enabled, hitRate }: { enabled: boolean; hitRate: number }) {
  const tone = enabled && hitRate >= 60 ? 'cache-flow-hot' : 'cache-flow-miss';
  return (
    <svg className={`lab-cache-flow ${tone}`} viewBox="0 0 520 150" role="img" aria-label={enabled ? `CPU 到缓存再到内存的数据路径，缓存命中率 ${hitRate}%` : 'CPU、缓存与内存的数据路径示意，启动模型后显示访问反馈'}>
      <defs>
        <linearGradient id="cache-chip-top" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#75e8ce" stopOpacity=".7" /><stop offset="1" stopColor="#317f8a" stopOpacity=".25" /></linearGradient>
        <linearGradient id="cache-chip-front" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#25515c" /><stop offset="1" stopColor="#10262f" /></linearGradient>
        <linearGradient id="cache-ram" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#5e87a1" stopOpacity=".8" /><stop offset="1" stopColor="#203d55" stopOpacity=".65" /></linearGradient>
        <filter id="cache-flow-glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3" result="blur" /><feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
      </defs>
      <path className="cache-flow-line cache-flow-short" d="M137 72 C168 37 205 37 238 71" />
      <path className="cache-flow-line cache-flow-long" d="M280 84 C321 119 353 118 390 82" />
      <path className="cache-flow-return" d="M390 100 C354 136 319 136 280 104" />
      <g className="cache-flow-cpu">
        <path d="M26 47 83 24 151 45 92 69Z" fill="url(#cache-chip-top)" />
        <path d="M26 47 92 69 92 119 26 96Z" fill="#16333e" />
        <path d="M92 69 151 45 151 95 92 119Z" fill="url(#cache-chip-front)" />
        <path d="M43 55 83 39 132 54 91 71Z" fill="#101e27" stroke="#78dfcb" strokeOpacity=".55" />
        <text x="57" y="63" className="cache-flow-label">CPU CORE</text>
      </g>
      <g className="cache-flow-cache">
        <path d="M203 55 245 39 291 55 248 72Z" fill="url(#cache-chip-top)" />
        <path d="M203 55 248 72 248 111 203 94Z" fill="#173740" />
        <path d="M248 72 291 55 291 94 248 111Z" fill="url(#cache-chip-front)" />
        <path d="M215 59 245 47 278 59 247 72Z" fill="#10242b" stroke="#7fe8d2" strokeOpacity=".7" />
        <text x="228" y="66" className="cache-flow-label">CACHE</text>
      </g>
      <g className="cache-flow-memory">
        <path d="M390 55 432 39 484 57 440 74Z" fill="url(#cache-ram)" />
        <path d="M390 55 440 74 440 113 390 94Z" fill="#263f52" />
        <path d="M440 74 484 57 484 96 440 113Z" fill="#1b3042" />
        <path d="M402 61 432 49 469 62 439 74Z" fill="#12232e" stroke="#92b5d3" strokeOpacity=".65" />
        <path d="M405 100 436 111 436 116 405 105Z" fill="#d0b36b" fillOpacity=".7" />
        <text x="405" y="70" className="cache-flow-label">MAIN MEMORY</text>
      </g>
      <g className="cache-flow-caption"><text x="157" y="126">命中 · 快速返回</text><text x="318" y="144">未命中 · 等待主存</text></g>
      {enabled && hitRate >= 60 && <circle className="cache-flow-packet" r="4" filter="url(#cache-flow-glow)"><animateMotion dur="1.1s" repeatCount="indefinite" path="M137 72 C168 37 205 37 238 71" /></circle>}
      {enabled && hitRate < 60 && <circle className="cache-flow-packet" r="4" filter="url(#cache-flow-glow)"><animateMotion dur="1.8s" repeatCount="indefinite" path="M280 84 C321 119 353 118 390 82" /></circle>}
    </svg>
  );
}

function describeExperimentCommand(command: SimulationCommand): string {
  switch (command.type) {
    case 'inspect': return `读取${componentLabels[command.component]}状态`;
    case 'switch-world': return `切换观察世界：${componentLabels[command.world as SimulationComponentId] ?? command.world}`;
    case 'set-workload': return `切换负载：${workloads.find((item) => item.id === command.workload)?.label ?? command.workload}`;
    case 'set-variable': return `${variableLabels[command.variable]} → ${command.value}`;
    case 'set-cpu-cache': return `${command.enabled ? '启用' : '关闭'} CPU 缓存模型 · ${command.cacheCapacityMb} MB / ${command.workingSetMb} MB / ${command.accessPattern}`;
    case 'set-process-scheduler': return `后台采集任务优先级 → ${command.backgroundPriority === 'high' ? '高' : '普通'}`;
    case 'degrade-component': return `${componentLabels[command.component]}健康度降低 ${command.amount}%`;
    case 'set-paging-file': return `分页文件 → ${command.mode === 'system-managed' ? '系统管理' : '自定义'} ${command.capacityGb} GB`;
    case 'repair-component': return `恢复${componentLabels[command.component]}`;
  }
}

type FreeLabProps = {
  computer: ComputerState;
  checkpoint: FreeLabCheckpoint | null;
  onComputerChange: (state: ComputerState) => void;
  onCheckpointChange: (checkpoint: FreeLabCheckpoint | null) => void;
  onReplayComplete?: (payload: FreeLabReplayPayload) => void;
};

export function FreeLab({ computer, checkpoint, onComputerChange, onCheckpointChange, onReplayComplete }: FreeLabProps) {
  const [{ restoredCheckpoint, staleCheckpoint }] = useState(() => {
    const restored = restoreFreeLabCheckpoint(checkpoint);
    // Save loading upgrades the shared machine for new play. Compare its
    // upgraded projection while retaining the original checkpoint for replay.
    const comparable = restored && restored.computer.rulesVersion === LEGACY_SIMULATION_RULES_VERSION &&
      computer.rulesVersion === SIMULATION_RULES_VERSION ? upgradeComputerState(restored.computer) : restored?.computer;
    const isStale = Boolean(comparable && !fingerprintStringsMatch(simulationFingerprint(comparable), simulationFingerprint(computer)));
    return { restoredCheckpoint: isStale ? null : restored, staleCheckpoint: isStale };
  });
  const [localComputer, setLocalComputer] = useState(() => restoredCheckpoint?.computer ?? computer);
  const [prediction, setPrediction] = useState<FreeLabPrediction>(() => restoredCheckpoint?.prediction ?? 'GPU');
  const [lockedPrediction, setLockedPrediction] = useState<FreeLabPrediction | null>(() => restoredCheckpoint?.lockedPrediction ?? null);
  const [predictionResult, setPredictionResult] = useState<FreeLabPrediction | null>(() => restoredCheckpoint?.predictionResult ?? null);
  const [baseline, setBaseline] = useState<ComputerState | null>(() => restoredCheckpoint?.baseline ?? null);
  const [experimentBase, setExperimentBase] = useState<ComputerState | null>(() => restoredCheckpoint?.experimentBase ?? null);
  const [experimentCommands, setExperimentCommands] = useState<SimulationCommand[]>(() => restoredCheckpoint?.experimentCommands ?? []);
  const [experimentSeconds, setExperimentSeconds] = useState(() => restoredCheckpoint?.experimentSeconds ?? 0);
  const commandLimitReached = Boolean(experimentBase && experimentCommands.length >= FREE_LAB_MAX_EXPERIMENT_COMMANDS);
  const timeLimitReached = Boolean(experimentBase && experimentSeconds >= FREE_LAB_MAX_EXPERIMENT_SECONDS);
  const controlsLocked = lockedPrediction !== null || commandLimitReached;
  const [comparison, setComparison] = useState<FreeLabExperimentComparison | null>(() => restoredCheckpoint?.comparison ?? null);
  const [networkPrediction, setNetworkPrediction] = useState<NetworkPrediction | null>(null);
  const [networkPredictionLock, setNetworkPredictionLock] = useState<{ base: ComputerState; answer: NetworkPrediction } | null>(null);
  const [storagePrediction, setStoragePrediction] = useState<StoragePrediction | null>(null);
  const [storagePredictionLock, setStoragePredictionLock] = useState<{ base: ComputerState; answer: StoragePrediction } | null>(null);
  const [faultComponent, setFaultComponent] = useState<SimulationComponentId>(() => restoredCheckpoint?.faultComponent ?? 'cooling');
  const [dirty, setDirty] = useState(Boolean(restoredCheckpoint));
  const [resumed, setResumed] = useState(Boolean(restoredCheckpoint));
  const lastCheckpointJson = useRef(JSON.stringify(checkpoint));
  const restorationApplied = useRef(false);

  useEffect(() => {
    if (restorationApplied.current) return;
    restorationApplied.current = true;
    if (restoredCheckpoint) onComputerChange(restoredCheckpoint.computer);
    else if (staleCheckpoint) onCheckpointChange(null);
  }, [onCheckpointChange, onComputerChange, restoredCheckpoint, staleCheckpoint]);

  useEffect(() => {
    const nextCheckpoint = dirty ? createFreeLabCheckpoint({
      computer: localComputer,
      prediction,
      lockedPrediction,
      predictionResult,
      baseline,
      experimentBase,
      experimentCommands,
      experimentSeconds,
      faultComponent,
    }) : null;
    const nextJson = JSON.stringify(nextCheckpoint);
    if (nextJson !== lastCheckpointJson.current) {
      lastCheckpointJson.current = nextJson;
      onCheckpointChange(nextCheckpoint);
    }
  }, [baseline, dirty, experimentBase, experimentCommands, experimentSeconds, faultComponent, localComputer, lockedPrediction, onCheckpointChange, prediction, predictionResult]);

  function markChanged() {
    setDirty(true);
    setResumed(false);
  }

  function commitComputer(next: ComputerState) {
    setLocalComputer(next);
    onComputerChange(next);
    markChanged();
  }


  function dispatch(command: SimulationCommand) {
    if (lockedPrediction !== null || commandLimitReached) {
      playGameSfx('blocked');
      return;
    }
    const source = experimentBase
      ? applyFreeLabExperimentCommands(experimentBase, experimentCommands)
      : localComputer;
    const result = applySimulationCommand(source, command);
    if (!result.accepted) {
      playGameSfx('blocked');
      return;
    }
    if (command.type === 'repair-component') playGameSfx('repair');
    else if (command.type === 'degrade-component') playGameSfx('incoming');
    commitComputer(result.state);
    setPredictionResult(null);
    setBaseline(null);
    if (experimentBase) {
      setExperimentCommands((commands) => [...commands, command]);
      setExperimentSeconds(0);
      setComparison(null);
    }
  }

  function changeVariable(variable: ExperimentVariable, value: number) {
    dispatch({ type: 'set-variable', variable, value });
  }

  function updateCpuCache(patch: {
    enabled?: boolean;
    cacheCapacityMb?: number;
    workingSetMb?: number;
    accessPattern?: CpuCacheAccessPattern;
  }) {
    const current = localComputer.cpuCache;
    dispatch({
      type: 'set-cpu-cache',
      enabled: current?.enabled ?? true,
      cacheCapacityMb: current?.cacheCapacityMb ?? 16,
      workingSetMb: current?.workingSetMb ?? 512,
      accessPattern: current?.accessPattern ?? 'repeated',
      ...patch,
    });
  }

  function lockPrediction() {
    if (lockedPrediction !== null) return;
    playGameSfx('ui');
    setLockedPrediction(prediction);
    setPredictionResult(null);
    setBaseline(localComputer);
    markChanged();
  }

  function runOneSecond() {
    if (timeLimitReached) {
      playGameSfx('blocked');
      return;
    }
    const next = advanceSimulation(localComputer, 10);
    let resultingState = next;
    if (experimentBase) {
      const seconds = experimentSeconds + 1;
      const replay = replayFreeLabExperiment(experimentBase, experimentCommands, seconds);
      resultingState = replay.candidate;
      setExperimentSeconds(seconds);
      setComparison(replay);
      const cacheCommand = experimentCommands[0];
      const cacheHuntWon = experimentBase.cpuCache?.enabled &&
        experimentBase.cpuCache.cacheCapacityMb === 16 &&
        experimentBase.cpuCache.workingSetMb === 512 &&
        experimentBase.cpuCache.accessPattern === 'random' &&
        experimentCommands.length === 1 &&
        cacheCommand?.type === 'set-cpu-cache' &&
        cacheCommand.enabled && cacheCommand.cacheCapacityMb === 16 && cacheCommand.workingSetMb === 512 &&
        cacheCommand.accessPattern === 'repeated' &&
        (replay.candidate.metrics.cpuCacheHitRatePercent ?? 0) >= 80 &&
        (replay.candidate.metrics.cpuCacheAverageAccessNs ?? Number.POSITIVE_INFINITY) <= 30;
      const wasCacheHuntWon = (comparison?.candidate.metrics.cpuCacheHitRatePercent ?? 0) >= 80 &&
        (comparison?.candidate.metrics.cpuCacheAverageAccessNs ?? Number.POSITIVE_INFINITY) <= 30;
      if (cacheHuntWon && !wasCacheHuntWon) playGameSfx('victory');
    }
    commitComputer(resultingState);
    if (lockedPrediction !== null) {
      const result = predictFreeLabBottleneck(resultingState);
      if (predictionResult === null) playGameSfx(result === lockedPrediction ? 'correct' : 'blocked');
      setPredictionResult(result);
    }
  }

  function recordExperimentBase() {
    playGameSfx('ui');
    setExperimentBase(localComputer);
    setExperimentCommands([]);
    setExperimentSeconds(0);
    setComparison(null);
    setLockedPrediction(null);
    setPredictionResult(null);
    setBaseline(null);
    markChanged();
  }

  function startCacheChallenge() {
    const command: SimulationCommand = {
      type: 'set-cpu-cache',
      enabled: true,
      cacheCapacityMb: 16,
      workingSetMb: 512,
      accessPattern: 'random',
    };
    const result = applySimulationCommand(localComputer, command);
    if (!result.accepted) return;
    playGameSfx('incoming');
    setLocalComputer(result.state);
    onComputerChange(result.state);
    setExperimentBase(result.state);
    setExperimentCommands([]);
    setExperimentSeconds(0);
    setComparison(null);
    setLockedPrediction(null);
    setPredictionResult(null);
    setBaseline(null);
    setPrediction('CPU');
    markChanged();
  }

  function startNetworkDistanceExperiment() {
    const workload = applySimulationCommand(localComputer, { type: 'set-workload', workload: 'network-lab' });
    if (!workload.accepted) return;
    const distant = applySimulationCommand(workload.state, { type: 'set-variable', variable: 'network-distance-km', value: 5000 });
    if (!distant.accepted) return;
    playGameSfx('ui');
    setLocalComputer(distant.state);
    onComputerChange(distant.state);
    setExperimentBase(distant.state);
    setExperimentCommands([]);
    setExperimentSeconds(0);
    setComparison(null);
    setLockedPrediction(null);
    setPredictionResult(null);
    setBaseline(null);
    setPrediction('网络');
    setNetworkPrediction(null);
    setNetworkPredictionLock(null);
    markChanged();
  }

  function startStorageSpaceExperiment() {
    const machine = createComputerState(seed, 'creator-4k');
    const full = applySimulationCommand(machine, { type: 'set-variable', variable: 'storage-free-space-gb', value: 2 });
    if (!full.accepted) return;
    playGameSfx('ui');
    setLocalComputer(full.state);
    onComputerChange(full.state);
    setExperimentBase(full.state);
    setExperimentCommands([]);
    setExperimentSeconds(0);
    setComparison(null);
    setLockedPrediction(null);
    setPredictionResult(null);
    setBaseline(null);
    setPrediction('存储');
    setStoragePrediction(null);
    setStoragePredictionLock(null);
    markChanged();
  }

  function startMemoryBandwidthExperiment() {
    const prepared = configureComputerState(localComputer, {
      memoryChannelLink: { activeChannels: 1, bandwidthPerChannelGbps: 24, transferDemandGbps: 36 },
    });
    const workload = applySimulationCommand(prepared, { type: 'set-workload', workload: 'game-1080p' });
    if (!workload.accepted) return;
    const workingSet = applySimulationCommand(workload.state, { type: 'set-variable', variable: 'working-set-gb', value: 48 });
    if (!workingSet.accepted) return;
    playGameSfx('ui');
    setLocalComputer(workingSet.state);
    onComputerChange(workingSet.state);
    setExperimentBase(workingSet.state);
    setExperimentCommands([]);
    setExperimentSeconds(0);
    setComparison(null);
    setLockedPrediction(null);
    setPredictionResult(null);
    setBaseline(null);
    setPrediction('内存');
    markChanged();
  }

  function clearExperimentBase() {
    setExperimentBase(null);
    setExperimentCommands([]);
    setExperimentSeconds(0);
    setComparison(null);
    markChanged();
  }

  function replayCandidate() {
    if (!experimentBase || !comparison) return;
    playGameSfx('repair');
    const replay = replayFreeLabExperiment(experimentBase, experimentCommands, comparison.seconds);
    commitComputer(replay.candidate);
    setComparison(replay);
    onReplayComplete?.({
      baseline: experimentBase,
      commands: experimentCommands.map((command) => ({ ...command })),
      seconds: comparison.seconds,
      controlFingerprint: replay.controlFingerprint,
      candidateFingerprint: replay.candidateFingerprint,
    });
  }

  function restart() {
    const restartedComputer = createComputerState(seed, 'game-1080p');
    setLocalComputer(restartedComputer);
    onComputerChange(restartedComputer);
    setPrediction('GPU');
    setLockedPrediction(null);
    setPredictionResult(null);
    setBaseline(null);
    clearExperimentBase();
    setDirty(false);
    setResumed(false);
    onCheckpointChange(null);
    lastCheckpointJson.current = 'null';
  }

  function clearPrediction() {
    setLockedPrediction(null);
    setPredictionResult(null);
    setBaseline(null);
    markChanged();
  }

  const predictionCorrect = predictionResult !== null && predictionResult === lockedPrediction;
  const telemetryBottleneck = predictFreeLabBottleneck(localComputer);
  const currentEvents = localComputer.events.slice(-5).reverse();
  const comparisonMetrics = comparison ? comparisonMetricDefinitions.flatMap(definition => {
    if (definition.group === 'network' && comparison.control.workloadId !== 'network-lab' &&
        comparison.candidate.workloadId !== 'network-lab') return [];
    const a = metricReading(comparison.control, definition.key);
    const b = metricReading(comparison.candidate, definition.key);
    if (a === null && b === null) return [];
    return [{ ...definition, a, b }];
  }) : [];
  const interventionSources = experimentCommands.flatMap(command => {
    const source = interventionSource(command);
    return source ? [source] : [];
  });
  const distinctSources = [...new Set(interventionSources)];
  const cacheChallengeCommand = experimentCommands[0];
  const cacheChallengeComplete = Boolean(
    experimentBase?.cpuCache?.enabled &&
    experimentBase.cpuCache.cacheCapacityMb === 16 &&
    experimentBase.cpuCache.workingSetMb === 512 &&
    experimentBase.cpuCache.accessPattern === 'random' &&
    experimentCommands.length === 1 &&
    cacheChallengeCommand?.type === 'set-cpu-cache' &&
    cacheChallengeCommand.enabled &&
    cacheChallengeCommand.cacheCapacityMb === 16 &&
    cacheChallengeCommand.workingSetMb === 512 &&
    cacheChallengeCommand.accessPattern === 'repeated' &&
    comparison?.control.cpuCache?.accessPattern === 'random' &&
    comparison.candidate.cpuCache?.accessPattern === 'repeated' &&
    (comparison.candidate.metrics.cpuCacheHitRatePercent ?? 0) >= 80 &&
    (comparison.candidate.metrics.cpuCacheAverageAccessNs ?? Number.POSITIVE_INFINITY) <= 30,
  );
  const cacheChallengeStarted = Boolean(
    experimentBase?.cpuCache?.enabled &&
    experimentBase.cpuCache.cacheCapacityMb === 16 &&
    experimentBase.cpuCache.workingSetMb === 512 &&
    experimentBase.cpuCache.accessPattern === 'random',
  );
  const networkExperimentStarted = experimentBase?.workloadId === 'network-lab' &&
    experimentBase.variables.networkDistanceKm === 5000;
  const networkExperimentReady = networkExperimentStarted && experimentCommands.length === 1 &&
    experimentCommands[0].type === 'set-variable' && experimentCommands[0].variable === 'network-distance-km' &&
    experimentCommands[0].value === 100;
  const networkPredictionActive = networkPredictionLock !== null && networkPredictionLock.base === experimentBase;
  const storageExperimentStarted = experimentBase?.seed === seed && experimentBase.workloadId === 'creator-4k' &&
    experimentBase.variables.storageFreeSpaceGb === 2;
  const storageExperimentReady = storageExperimentStarted && experimentCommands.length === 1 &&
    experimentCommands[0].type === 'set-variable' && experimentCommands[0].variable === 'storage-free-space-gb' &&
    experimentCommands[0].value === 20;
  const storagePredictionActive = storagePredictionLock !== null && storagePredictionLock.base === experimentBase;
  const memoryExperimentStarted = experimentBase?.memoryChannelLink?.activeChannels === 1 &&
    experimentBase.memoryChannelLink.bandwidthPerChannelGbps === 24 &&
    experimentBase.memoryChannelLink.transferDemandGbps === 36 &&
    experimentBase.workloadId === 'game-1080p' && experimentBase.variables.workingSetGb === 48;
  const memoryExperimentReady = memoryExperimentStarted && experimentCommands.length === 1 &&
    experimentCommands[0].type === 'set-variable' && experimentCommands[0].variable === 'working-set-gb' &&
    experimentCommands[0].value === 12;

  return (
    <section className="free-lab-page" aria-labelledby="free-lab-title">
      <section className="free-lab-heading">
        <div>
          <div className="eyebrow"><span className="eyebrow-line" /> VIRTUAL HARDWARE LAB</div>
          <h1 id="free-lab-title">自由实验室</h1>
          <p>先预测瓶颈，再改变一个变量，推进固定模拟步长，观察整机状态如何联动。</p>
        </div>
        <div className="lab-safety-note"><span>SIMULATION ONLY</span>所有读数只属于虚拟电脑，不会检测或修改你的设备。</div>
      </section>

      <div className="lab-save-status" role="status"><span>{staleCheckpoint ? '整机状态已更新，旧实验断点已清除' : resumed ? '实验状态已恢复' : dirty ? '实验进度已自动保存' : '实验进度自动保存 · 刷新后可继续'}</span><small>{staleCheckpoint ? '已载入其他玩法更新后的共享虚拟电脑；本次实验从当前状态继续。' : resumed ? '虚拟硬件、预测锁定和 A/B 对照均已复原' : '变量调整、模拟步数和对照记录保存在本机'}</small></div>

      <nav className="lab-quick-nav" aria-label="实验室快捷导航">
        <a href="#lab-cache-hunt">缓存挑战</a>
        <a href="#lab-network-distance">网络延迟</a>
        <a href="#lab-storage-space">存储空间</a>
        <a href="#lab-memory-bandwidth">内存带宽</a>
        <a href="#lab-process-scheduler">进程调度</a>
        <a href="#lab-run">运行模拟</a>
        <a href="#lab-comparison">A/B 对照</a>
      </nav>
      <section className="lab-workspace">
        <div className="lab-main-column">
          <div className="lab-card lab-state-card">
            <div className="lab-card-heading"><div><span className="card-kicker">CURRENT LOAD</span><h2>选择工作负载</h2></div><span className="lab-chip">规则 {localComputer.rulesVersion}</span></div>
            <div className="lab-workload-list">
              {workloads.map((workload) => (
                <button key={workload.id} className={localComputer.workloadId === workload.id ? 'lab-choice lab-choice-active' : 'lab-choice'} onClick={() => dispatch({ type: 'set-workload', workload: workload.id })} disabled={controlsLocked}>
                  {workload.label}
                </button>
              ))}
            </div>
            <div className="lab-world-row">
              <label htmlFor="lab-world">观察世界</label>
              <select id="lab-world" value={localComputer.activeWorld} onChange={(event) => dispatch({ type: 'switch-world', world: event.target.value as SimulationWorld })} disabled={controlsLocked}>
                {worlds.map((world) => <option key={world.id} value={world.id}>{world.label}</option>)}
              </select>
              <span>切换视角不会重置状态 · 第 {localComputer.tick} 步</span>
            </div>
          </div>

          <div className="lab-card">
            <div className="lab-card-heading"><div><span className="card-kicker">LIVE TELEMETRY</span><h2>整机观测</h2></div><span className="lab-chip">固定步长 100 ms</span></div>
            <div className="lab-metric-grid">
              <Metric label="帧率" value={localComputer.metrics.fps} unit=" FPS" />
              <Metric label="CPU 占用" value={localComputer.metrics.cpuUtilization} unit="%" />
              {localComputer.metrics.cpuCacheHitRatePercent !== undefined && <Metric label="缓存命中" value={localComputer.metrics.cpuCacheHitRatePercent} unit="%" />}
              {localComputer.metrics.cpuCacheAverageAccessNs !== undefined && <Metric label="访存延迟" value={localComputer.metrics.cpuCacheAverageAccessNs} unit=" ns" />}
              <Metric label="CPU 温度" value={localComputer.metrics.cpuTemperature} unit="°C" tone={localComputer.metrics.cpuTemperature >= 86 ? 'lab-metric-hot' : ''} />
              <Metric label="GPU 占用" value={localComputer.metrics.gpuUtilization} unit="%" />
              <Metric label="显存占用" value={localComputer.metrics.vramUtilization} unit="%" tone={localComputer.metrics.vramUtilization >= 100 ? 'lab-metric-hot' : ''} />
              <Metric label="内存占用" value={localComputer.metrics.memoryUtilization} unit="%" />
              <Metric label="存储活动" value={localComputer.metrics.storageActivity} unit="%" />
              <Metric label="系统盘剩余" value={localComputer.metrics.storageFreeSpaceGb} unit=" GB" tone={localComputer.metrics.writeFailure ? 'lab-metric-hot' : ''} />
              <Metric label="网络时延" value={localComputer.metrics.networkLatencyMs} unit=" ms" />
              <Metric label="稳定性" value={localComputer.metrics.stabilityScore} unit=" / 100" />
            </div>
            <div className="lab-runtime-row"><span>虚拟启动状态</span><strong>{localComputer.metrics.bootStatus}</strong><span>功耗余量 {localComputer.metrics.powerHeadroomW} W</span></div>
            {localComputer.activeSignals.length > 0 ? (
              <div className="lab-signal-list">{localComputer.activeSignals.map((signal) => <span key={signal}>{localComputer.events.find((item) => item.code === signal)?.message ?? signal}</span>)}</div>
            ) : telemetryBottleneck !== '当前负载下没有明显瓶颈' ? (
              <div className="lab-clear-state">未检测到部件故障；但当前{telemetryBottleneck}已接近满载，这是性能瓶颈，不代表硬件损坏。锁定预测并运行实验，观察它如何影响帧率。</div>
            ) : <div className="lab-clear-state">当前负载下尚未检测到故障或明显瓶颈。可以提高工作负载，或注入虚拟故障来开始实验。</div>}
          </div>

          <div className="lab-card lab-controls-card">
            <div className="lab-card-heading"><div><span className="card-kicker">CHANGE ONE VARIABLE</span><h2>实验变量</h2></div><button className="text-button" onClick={restart}>恢复初始状态</button></div>
            {commandLimitReached && <div className="lab-locked-feedback" role="status">
              <strong>B 方案已记录 {FREE_LAB_MAX_EXPERIMENT_COMMANDS} 条操作</strong>
              <span>可继续运行和回放。要调整变量，请在 A/B 对照区重新记录 A。</span>
              <button className="secondary-button" onClick={recordExperimentBase}>以当前状态重新记录 A</button>
            </div>}
            <div className="lab-fault-controls">
              <label htmlFor="lab-fault-component">虚拟故障注入</label>
              <div>
                <select id="lab-fault-component" value={faultComponent} onChange={(event) => { setFaultComponent(event.target.value as SimulationComponentId); markChanged(); }} disabled={controlsLocked}>
                  {Object.entries(componentLabels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                </select>
                <button className="lab-fault-button" onClick={() => dispatch({ type: 'degrade-component', component: faultComponent, amount: 45 })} disabled={controlsLocked}>降低健康度 45%</button>
                <button className="lab-repair-button" onClick={() => dispatch({ type: 'repair-component', component: faultComponent })} disabled={controlsLocked}>恢复正常</button>
              </div>
            </div>            <div className="lab-slider-row">
              <label htmlFor="lab-resolution">{variableLabels['resolution-scale']} <strong>{localComputer.variables.resolutionScale.toFixed(1)}×</strong></label>
              <input id="lab-resolution" type="range" min="0.5" max="2" step="0.1" value={localComputer.variables.resolutionScale} onChange={(event) => changeVariable('resolution-scale', Number(event.target.value))} disabled={controlsLocked} />
            </div>
            <div className="lab-slider-row">
              <label htmlFor="lab-memory">{variableLabels['working-set-gb']} <strong>{localComputer.variables.workingSetGb ?? '自动'}{localComputer.variables.workingSetGb ? ' GB' : ''}</strong></label>
              <input id="lab-memory" type="range" min="1" max="64" step="1" value={localComputer.variables.workingSetGb ?? (localComputer.workloadId === 'creator-4k' ? 28 : 12)} onChange={(event) => changeVariable('working-set-gb', Number(event.target.value))} disabled={controlsLocked} />
            </div>
            <section id="lab-memory-bandwidth" tabIndex={-1} className="lab-cache-experiment" aria-label="内存容量与通道带宽对照">
              <div className="lab-cache-heading"><div><span>MEMORY · CHANNEL BANDWIDTH</span><strong>容量够了，带宽就够吗？</strong></div></div>
              <p>在单通道教学配置下，只缩小工作集，观察内存占用和带宽上限。容量与通道带宽是不同限制。</p>
              <button type="button" className="secondary-button" onClick={startMemoryBandwidthExperiment} disabled={controlsLocked}>
                设置单通道并记录 A
              </button>
              {memoryExperimentStarted && <div className="lab-cache-idle">
                <span>A · 48 GB 工作集 / 1 通道</span>
                <button type="button" className="secondary-button" onClick={() => changeVariable('working-set-gb', 12)}
                  disabled={controlsLocked || experimentCommands.length > 0}>B · 工作集改为 12 GB</button>
                <small>运行一秒后，在 A/B 对照查看占用、带宽上限与需求。</small>
              </div>}
              {memoryExperimentReady && comparison && <p role="status">
                占用 {comparison.control.metrics.memoryUtilization}% → {comparison.candidate.metrics.memoryUtilization}%。
                两案仍为单通道，带宽上限 {comparison.candidate.metrics.memoryBandwidthCapacityGbps} GB/s，
                需求 {comparison.candidate.metrics.memoryBandwidthDemandGbps} GB/s。工作集缩小不会启用第二通道。
              </p>}
              <small>模型以固定需求简化通道限制，无法模拟具体主板插槽、训练过程或真实带宽跑分。通道数需按设备规格与训练结果判断。</small>
            </section>
            <section id="lab-network-distance" tabIndex={-1} className="lab-cache-experiment" aria-label="网络链路距离实验">
              <div className="lab-cache-heading"><div><span>NETWORK · LATENCY</span><strong>远端延迟对照</strong></div></div>
              <p>远端指令回传变慢。保持网络负载和机器配置，先预测缩短链路距离会改变哪项读数，再运行同时间对照。</p>
              <button type="button" className="secondary-button" onClick={startNetworkDistanceExperiment} disabled={controlsLocked}>
                设为 5000 km 并记录 A
              </button>
              {networkExperimentStarted && <div className="lab-cache-idle">
                <span>A 已记录 · 5000 km · seed {experimentBase?.seed}</span>
                {!networkPredictionActive && !networkExperimentReady && <>
                  <label htmlFor="lab-network-prediction">预测 B 的变化</label>
                  <select id="lab-network-prediction" value={networkPrediction ?? ''} onChange={event => setNetworkPrediction(event.target.value as NetworkPrediction)}>
                    <option value="" disabled>选择预测</option>
                    {networkPredictions.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
                  </select>
                  <button type="button" className="secondary-button" disabled={!networkPrediction || controlsLocked}
                    onClick={() => { if (experimentBase && networkPrediction) setNetworkPredictionLock({ base: experimentBase, answer: networkPrediction }); }}>
                    锁定预测
                  </button>
                </>}
                {networkPredictionActive && <span>预测已锁定 · {networkPredictions.find(option => option.id === networkPredictionLock?.answer)?.label}</span>}
                <button type="button" className="secondary-button" onClick={() => changeVariable('network-distance-km', 100)}
                  disabled={controlsLocked || !networkPredictionActive || experimentCommands.length > 0}>
                  B · 只改为 100 km
                </button>
                {networkExperimentReady && <button type="button" className="secondary-button" disabled={timeLimitReached} onClick={runOneSecond}>运行 1 秒对照</button>}
                <small>两组从同一基线、同一 seed 出发，运行相同时长。可在 A/B 对照重放。</small>
              </div>}
              {networkExperimentReady && comparison && <div role="status" className="lab-cache-idle">
                <strong>{networkPredictionActive ? networkPredictionLock?.answer === 'latency' ? '预测吻合' : '对照结果与预测不同' : '对照结果'}</strong>
                <span>同跑 {comparison.seconds} 秒 · 时延 {comparison.control.metrics.networkLatencyMs} → {comparison.candidate.metrics.networkLatencyMs} ms · 丢包 {comparison.control.metrics.packetLossPercent}% → {comparison.candidate.metrics.packetLossPercent}%</span>
                <small>距离项直接影响模拟时延。丢包还取决于链路负载、网卡和连接质量；本轮没有改变这些条件。真实路由与拥塞可能不同。</small>
              </div>}
            </section>
            <section className="lab-cache-experiment" aria-label="CPU 缓存命中实验">
              <div className="lab-cache-heading"><div><span>CPU WORLD · MEMORY HIERARCHY</span><strong>缓存命中实验</strong></div><button className="text-button" onClick={() => updateCpuCache({ enabled: !localComputer.cpuCache?.enabled })} disabled={controlsLocked}>{localComputer.cpuCache?.enabled ? '关闭模型' : '启动模型'}</button></div>
              <p>调整工作集、缓存容量和访问规律，观察“命中缓存”与“等待内存”的差异。该单级模型用于教学，不代表真实 CPU 基准测试。</p>
              <div id="lab-cache-hunt" tabIndex={-1} role="region" aria-label="缓存挑战" className={`lab-cache-challenge${cacheChallengeComplete ? ' is-won' : ''}`}>
                <div className="lab-cache-challenge-head"><span>限时实战 · CACHE HUNT 01</span><strong>{cacheChallengeComplete ? 'S 级 · 缓存猎手' : '击穿内存墙'}</strong></div>
                <p>同一台虚拟机、同一组数据：先记录随机访问的 A，再只改访问规律，让热点数据反复命中。别加大缓存，靠策略赢下帧率。</p>
                <div className="lab-cache-challenge-goal"><span>通关目标</span><b>命中率 ≥ 80%</b><b>平均访问 ≤ 30 ns</b></div>
                <div className="lab-cache-challenge-progress" aria-live="polite">
                  <span className={cacheChallengeStarted ? 'is-done' : ''}>01 随机访问 A</span>
                  <span className={cacheChallengeStarted && experimentCommands.length === 1 ? 'is-done' : ''}>02 改成热点重复访问</span>
                  <span className={cacheChallengeComplete ? 'is-done' : ''}>03 跑完同负载对照</span>
                </div>
                {cacheChallengeComplete && <div className="lab-cache-challenge-win" role="status">你用时间局部性击败了主存等待。频繁访问的数据集中后，CPU 更常从高速缓存取数，平均等待随之下降。</div>}
                {cacheChallengeStarted && experimentSeconds > 0 && !cacheChallengeComplete && <div className="lab-cache-challenge-retry" role="status">这轮没有达到目标。重开挑战可恢复固定条件，再试一次。</div>}
                <button className="lab-cache-challenge-button" onClick={startCacheChallenge}>{cacheChallengeStarted && !cacheChallengeComplete ? '重置这场挑战' : cacheChallengeComplete ? '再挑战一次' : '开始挑战'}</button>
              </div>
              <CpuCacheFlow enabled={Boolean(localComputer.cpuCache?.enabled)} hitRate={localComputer.metrics.cpuCacheHitRatePercent ?? 0} />
              <label className="lab-cache-select" htmlFor="lab-cache-pattern">访问规律
                <select id="lab-cache-pattern" value={localComputer.cpuCache?.accessPattern ?? 'repeated'} onChange={(event) => updateCpuCache({ accessPattern: event.target.value as CpuCacheAccessPattern })} disabled={controlsLocked || !localComputer.cpuCache}>
                  <option value="repeated">重复访问热点数据</option>
                  <option value="sequential">顺序访问数据</option>
                  <option value="random">随机访问数据</option>
                </select>
              </label>
              <div className="lab-cache-sliders">
                <label htmlFor="lab-cache-size">缓存容量 <strong>{localComputer.cpuCache?.cacheCapacityMb ?? 16} MB</strong></label>
                <input id="lab-cache-size" type="range" min="4" max="64" step="4" value={localComputer.cpuCache?.cacheCapacityMb ?? 16} onChange={(event) => updateCpuCache({ cacheCapacityMb: Number(event.target.value) })} disabled={controlsLocked || !localComputer.cpuCache} />
                <label htmlFor="lab-cache-working-set">活跃工作集 <strong>{localComputer.cpuCache?.workingSetMb ?? 512} MB</strong></label>
                <input id="lab-cache-working-set" type="range" min="64" max="2048" step="128" value={localComputer.cpuCache?.workingSetMb ?? 512} onChange={(event) => updateCpuCache({ workingSetMb: Number(event.target.value) })} disabled={controlsLocked || !localComputer.cpuCache} />
              </div>
              {localComputer.cpuCache?.enabled && <div className="lab-cache-readout"><span>命中 <strong>{localComputer.metrics.cpuCacheHitRatePercent}%</strong></span><span>平均访问 <strong>{localComputer.metrics.cpuCacheAverageAccessNs} ns</strong></span><span>CPU 有效供给 <strong>{localComputer.metrics.cpuCacheEffectiveCapacityPercent}%</strong></span></div>}
              {!localComputer.cpuCache && <small className="lab-cache-idle">启动模型后才能调整参数；A/B 实验可对比开启前后的变化。</small>}
              {localComputer.cpuCache && !localComputer.cpuCache.enabled && <small className="lab-cache-idle">模型已关闭；调整参数后重新开启，可观察不同访问规律。</small>}
            </section>
            <section id="lab-process-scheduler" tabIndex={-1} className="lab-scheduler-experiment" aria-label="操作系统进程调度实验">
              <div className="lab-cache-heading"><div><span>OS WORLD · PROCESS SCHEDULER</span><strong>抢回前台游戏线程的时间片</strong></div><span className="lab-scheduler-status">{localComputer.processScheduler ? '模型运行中' : '尚未启动'}</span></div>
              <p>让后台采集服务保持运行，只改变它的优先级。先记录普通优先级为 A，再切到高优先级跑 B，对比游戏前台的 CPU 份额与队列等待。</p>
              <ProcessSchedulerQueue
                starved={localComputer.processScheduler?.backgroundPriority === 'high'}
                foregroundSharePercent={localComputer.metrics.processForegroundCpuSharePercent ?? 72}
                queueDelayMs={localComputer.metrics.processSchedulerQueueDelayMs ?? 18}
              />
              <div className="lab-scheduler-actions">
                <button className={localComputer.processScheduler?.backgroundPriority === 'normal' ? 'lab-scheduler-active' : ''} onClick={() => dispatch({ type: 'set-process-scheduler', backgroundPriority: 'normal' })} disabled={controlsLocked}>设为普通优先级</button>
                <button className={localComputer.processScheduler?.backgroundPriority === 'high' ? 'lab-scheduler-danger-active' : ''} onClick={() => dispatch({ type: 'set-process-scheduler', backgroundPriority: 'high' })} disabled={controlsLocked}>注入高优先级干扰</button>
              </div>
              {!localComputer.processScheduler && <small className="lab-cache-idle">启动任一方案后即可在 A/B 面板记录基线并复现实验。简化模型仅说明调度竞争，不代表特定操作系统的固定数值。</small>}
            </section>
            <div className="lab-slider-row">
              <label htmlFor="lab-vram">{variableLabels['texture-workset-gb']} <strong>{localComputer.variables.textureWorkingSetGb ?? 6} GB</strong></label>
              <input id="lab-vram" type="range" min="0.5" max="32" step="0.5" value={localComputer.variables.textureWorkingSetGb ?? 6} onChange={(event) => changeVariable('texture-workset-gb', Number(event.target.value))} disabled={controlsLocked} />
            </div>
            <div className="lab-slider-row">
              <label htmlFor="lab-storage-free">{variableLabels['storage-free-space-gb']} <strong>{localComputer.variables.storageFreeSpaceGb} GB</strong></label>
              <input id="lab-storage-free" type="range" min="0" max="100" step="1" value={Math.min(localComputer.variables.storageFreeSpaceGb, 100)} onChange={(event) => changeVariable('storage-free-space-gb', Number(event.target.value))} disabled={controlsLocked} />
            </div>
            <section id="lab-storage-space" tabIndex={-1} className="lab-cache-experiment" aria-label="存储空间压力对照">
              <div className="lab-cache-heading"><div><span>STORAGE · WRITE PRESSURE</span><strong>创作时系统盘写入失败</strong></div></div>
              <p>创作负载下系统盘空间不足。只释放空间，预测写入状态与设备额定读速的区别。</p>
              <button type="button" className="secondary-button" onClick={startStorageSpaceExperiment} disabled={controlsLocked}>
                载入固定教学机并记录 A
              </button>
              <small>开始会替换当前虚拟电脑状态。A 保留 2 GB 可用空间。</small>
              {storageExperimentStarted && <div className="lab-cache-idle">
                <span>A · 创作负载 / 2 GB / seed {experimentBase?.seed}</span>
                {!storagePredictionActive && !storageExperimentReady && <>
                  <label htmlFor="lab-storage-prediction">预测释放空间后的变化</label>
                  <select id="lab-storage-prediction" value={storagePrediction ?? ''} onChange={event => setStoragePrediction(event.target.value as StoragePrediction)}>
                    <option value="" disabled>选择预测</option>
                    {storagePredictions.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
                  </select>
                  <button type="button" className="secondary-button" disabled={!storagePrediction || controlsLocked}
                    onClick={() => { if (experimentBase && storagePrediction) setStoragePredictionLock({ base: experimentBase, answer: storagePrediction }); }}>
                    锁定预测
                  </button>
                </>}
                {storagePredictionActive && <span>预测已锁定 · {storagePredictions.find(option => option.id === storagePredictionLock?.answer)?.label}</span>}
                <button type="button" className="secondary-button" disabled={controlsLocked || !storagePredictionActive || experimentCommands.length > 0}
                  onClick={() => changeVariable('storage-free-space-gb', 20)}>B · 仅释放空间至 20 GB</button>
                {storageExperimentReady && <button type="button" className="secondary-button" disabled={timeLimitReached} onClick={runOneSecond}>运行 1 秒对照</button>}
                <small>两组使用同一基线和 seed，运行相同时长。操作与结果可在 A/B 面板重放。</small>
              </div>}
              {storageExperimentReady && comparison && <div role="status" className="lab-cache-idle">
                <strong>{storagePredictionActive ? storagePredictionLock?.answer === 'space' ? '预测吻合' : '对照结果与预测不同' : '对照结果'}</strong>
                <span>可用空间 {comparison.control.metrics.storageFreeSpaceGb} → {comparison.candidate.metrics.storageFreeSpaceGb} GB · 写入 {comparison.control.metrics.writeFailure ? '失败' : '允许'} → {comparison.candidate.metrics.writeFailure ? '失败' : '允许'}</span>
                <span>存储活动 {comparison.control.metrics.storageActivity}% → {comparison.candidate.metrics.storageActivity}%</span>
                <small>模型中空间不足会触发写入失败和额外存储压力。释放空间不会提高设备额定读取速度，也无法修复只读挂载或权限问题。</small>
              </div>}
            </section>
            <div className="lab-slider-row">
              <label htmlFor="lab-fan">{variableLabels['fan-curve']} <strong>{localComputer.variables.fanCurve}%</strong></label>
              <input id="lab-fan" type="range" min="0" max="100" step="1" value={localComputer.variables.fanCurve} onChange={(event) => changeVariable('fan-curve', Number(event.target.value))} disabled={controlsLocked} />
            </div>
            <div className="lab-slider-row">
              <label htmlFor="lab-distance">{variableLabels['network-distance-km']} <strong>{localComputer.variables.networkDistanceKm} km</strong></label>
              <input id="lab-distance" type="range" min="1" max="5000" step="10" value={localComputer.variables.networkDistanceKm} onChange={(event) => changeVariable('network-distance-km', Number(event.target.value))} disabled={controlsLocked} />
            </div>
          </div>
        </div>

        <aside className="lab-side-column">
          <section className="lab-card lab-prediction-card">
            <div className="card-kicker">PREDICT BEFORE RUN</div>
            <h2>你认为当前瓶颈在哪里？</h2>
            <p>先锁定判断，再运行一秒模拟。判断结果会与同一时刻的整机信号对照。</p>
            <div className="lab-prediction-options">
              {FREE_LAB_PREDICTION_TARGETS.map((item) => (
                <button key={item} className={prediction === item ? 'lab-prediction-option lab-prediction-active' : 'lab-prediction-option'} onClick={() => { setPrediction(item); markChanged(); }} disabled={lockedPrediction !== null}>
                  <span>{item}</span>{prediction === item && <b>✓</b>}
                </button>
              ))}
            </div>
            {lockedPrediction === null ? (
              <button className="primary-button lab-lock-button" onClick={lockPrediction}>锁定预测</button>
            ) : predictionResult === null ? (
              <div className="lab-locked-feedback"><strong>已锁定：{lockedPrediction}</strong><span>现在推进十个固定步长，观察模拟器反馈。</span></div>
            ) : (
              <div className={predictionCorrect ? 'lab-locked-feedback lab-result-good' : 'lab-locked-feedback lab-result-bad'}>
                <strong>{predictionCorrect ? '预测正确' : '预测与模拟结果不同'}</strong>
                <span>模拟器识别到：{predictionResult}</span>
                {baseline && <small>实验前 {baseline.metrics.fps} FPS → 实验后 {localComputer.metrics.fps} FPS</small>}
              </div>
            )}
            <div id="lab-run" tabIndex={-1} className="lab-run-actions">
              <button className="primary-button" onClick={runOneSecond} disabled={timeLimitReached}>运行 1 秒模拟 <span>→</span></button>
              {lockedPrediction !== null && <button className="secondary-button" onClick={clearPrediction}>再次预测</button>}
            </div>
            {timeLimitReached && <div className="lab-locked-feedback" role="status">
              <strong>A/B 对照已运行 {FREE_LAB_MAX_EXPERIMENT_SECONDS} 秒</strong>
              <span>本轮结果仍可回放。重新记录 A 后可开始下一轮。</span>
              <button className="secondary-button" onClick={recordExperimentBase}>以当前状态重新记录 A</button>
            </div>}
          </section>

          <section className="lab-card lab-events-card">
            <div className="lab-card-heading"><div><span className="card-kicker">CAUSE & EFFECT</span><h2>模拟事件</h2></div><span className="lab-chip">{localComputer.events.length}</span></div>
            {currentEvents.length ? <ol>{currentEvents.map((item) => <li key={item.id}><span>STEP {item.tick}</span><p>{item.message}</p></li>)}</ol> : <p className="lab-empty-events">推进模拟后，状态变化会在这里按因果顺序显示。</p>}
          </section>

          <section id="lab-comparison" tabIndex={-1} className="lab-card lab-ab-card" aria-label="可重复的 A/B 对照实验">
            <div className="lab-card-heading"><div><span className="card-kicker">SAME SEED · SAME TIME</span><h2>A/B 对照实验</h2></div><span className="lab-chip">{experimentBase ? `基线 #${experimentBase.tick}` : '尚未记录 A'}</span></div>
            <p className="lab-ab-instruction">记录方案 A 后，从同一状态改动并运行 B。建议每轮只改一项，比较才更容易看出真正原因；B 的操作可重放。</p>
            <div className="lab-ab-actions">
              <button className="secondary-button" onClick={recordExperimentBase}>记录当前状态为 A</button>
              {experimentBase && <button className="text-button" onClick={clearExperimentBase}>清除对照</button>}
            </div>
            {experimentBase && <div className="lab-ab-plan" aria-live="polite">
              <span>A · 基线 <strong>{experimentBase.workloadId} / seed {experimentBase.seed}</strong></span>
              <span>B · 改动 <strong>{experimentCommands.length ? `${experimentCommands.length} / ${FREE_LAB_MAX_EXPERIMENT_COMMANDS} 条虚拟操作` : '等待改动实验变量'}</strong></span>
            </div>}
            {comparison && <>
              <div className="lab-ab-result-heading"><strong>{comparison.control.workloadId === comparison.candidate.workloadId ? '同负载' : '不同负载'}运行 {comparison.seconds} 秒</strong><span>规则 {comparison.control.rulesVersion}</span></div>
              <div className="lab-ab-replay-proof">B 方案复算指纹 <code>{comparison.candidateFingerprint.slice(0, 24)}…</code> · A/B 各运行 {comparison.seconds * 10} 个固定步长</div>
              <div className="lab-ab-signals">
                <span>记录的干预来源：{distinctSources.length ? distinctSources.join(' · ') : '无配置干预'}</span>
                {comparison.control.workloadId !== comparison.candidate.workloadId && <span>负载已变化，指标差异也可能来自工作内容，无法直接比较同工况改善。</span>}
                <span>{interventionSources.length > 1
                  ? `共 ${interventionSources.length} 条干预命令。多次干预可能相互影响，当前对照无法单独归因；可重新记录 A，每轮只改一项。`
                  : interventionSources.length === 1
                    ? '本轮记录一条干预命令。指标变化可作为该干预的线索，需结合负载与其他信号判断。'
                    : '扫描和切换观察视图不构成配置干预。'}</span>
              </div>
              <p className="lab-ab-instruction">仅观察的指标随负载和资源分配变化，不直接判定改善。颜色仅表示同等条件下该指标的变化方向。</p>
              <div className="lab-ab-table" role="table" aria-label="A/B 模拟结果">
                <div className="lab-ab-row lab-ab-row-head" role="row"><span>观测指标</span><span>A 基线</span><span>B 方案</span><span>变化</span></div>
                {comparisonMetrics.map(({ key, label, a, b, unit, direction }) => {
                  const delta = a === null || b === null ? null : Math.round((b - a) * 100) / 100;
                  const tone = delta === null || delta === 0 || direction === 'observe' ||
                    comparison.control.workloadId !== comparison.candidate.workloadId ? ''
                    : (direction === 'lower' ? delta < 0 : delta > 0) ? 'lab-delta-good' : 'lab-delta-bad';
                  const directionText = direction === 'observe' ? '仅观察' : direction === 'lower' ? '越低越好' : '越高越好';
                  return <div className="lab-ab-row" role="row" key={key}>
                    <span>{label}<small> · {directionText}</small></span>
                    <strong>{a === null ? '未知' : a + unit}</strong><strong>{b === null ? '未知' : b + unit}</strong>
                    <b className={tone}>{delta === null ? '—' : (delta > 0 ? '+' : '') + delta + unit}</b>
                  </div>;
                })}
              </div>
              <div className="lab-ab-signals">
                <span>A 信号：{comparison.control.activeSignals.length ? comparison.control.activeSignals.join(' · ') : '无异常'}</span>
                <span>B 信号：{comparison.candidate.activeSignals.length ? comparison.candidate.activeSignals.join(' · ') : '无异常'}</span>
              </div>
              <details className="lab-ab-replay-log">
                <summary>查看 B 方案操作记录（{experimentCommands.length}）</summary>
                {experimentCommands.length ? <ol>{experimentCommands.map((command, index) => <li key={`${command.type}-${index}`}>{index + 1}. {describeExperimentCommand(command)}</li>)}</ol> : <span>还没有 B 方案改动。</span>}
              </details>
              <button className="secondary-button lab-ab-replay" onClick={replayCandidate}>从 A 重放 B 方案 <span>↻</span></button>
            </>}
          </section>
        </aside>
      </section>
    </section>
  );
}
