import {
  advanceSimulation,
  applySimulationCommand,
  fingerprintStringsMatch,
  simulationFingerprint,
  isSupportedSimulationRulesVersion,
  type ComputerState,
  type SimulationCommand,
  type SimulationComponentId,
} from '../simulation/engine';
import { isComputerSnapshot, normalizeSimulationCommand } from './mission-replay';

export const FREE_LAB_MAX_EXPERIMENT_SECONDS = 60;
export const FREE_LAB_MAX_EXPERIMENT_COMMANDS = 50;

export type FreeLabExperimentComparison = {
  control: ComputerState;
  candidate: ComputerState;
  seconds: number;
  acceptedCommands: number;
  controlFingerprint: string;
  candidateFingerprint: string;
};

export const FREE_LAB_PREDICTION_TARGETS = [
  'CPU', 'GPU', '内存', '存储', '散热', '供电', '网络', '显示器', '启动链', '当前负载下没有明显瓶颈',
] as const;

export type FreeLabPrediction = typeof FREE_LAB_PREDICTION_TARGETS[number];

export function predictFreeLabBottleneck(state: ComputerState): FreeLabPrediction {
  const { metrics } = state;
  if (state.activeSignals.includes('boot-chain-failure')) return '启动链';
  if (state.activeSignals.includes('vram-pressure')) return 'GPU';
  if (state.activeSignals.includes('memory-pressure')) return '内存';
  if (state.activeSignals.includes('storage-saturation')) return '存储';
  if (state.activeSignals.includes('cpu-thermal-throttle')) return '散热';
  if (state.activeSignals.includes('cpu-bound')) return 'CPU';
  if (state.activeSignals.includes('display-refresh-limit')) return '显示器';
  if (state.activeSignals.includes('psu-power-limit')) return '供电';
  if (state.activeSignals.includes('network-congestion')) return '网络';
  if (metrics.cpuUtilization >= 95) return 'CPU';
  if (metrics.gpuUtilization >= 95) return 'GPU';
  if (metrics.memoryUtilization >= 90) return '内存';
  if (metrics.storageActivity >= 90) return '存储';
  return '当前负载下没有明显瓶颈';
}

export type FreeLabCheckpoint = {
  rulesVersion: ComputerState['rulesVersion'];
  computer: ComputerState;
  prediction: FreeLabPrediction;
  lockedPrediction: FreeLabPrediction | null;
  predictionResult: FreeLabPrediction | null;
  baseline: ComputerState | null;
  experimentBase: ComputerState | null;
  experimentCommands: SimulationCommand[];
  experimentSeconds: number;
  faultComponent: SimulationComponentId;
  stateFingerprint: string;
};

export type RestoredFreeLabCheckpoint = FreeLabCheckpoint & {
  comparison: FreeLabExperimentComparison | null;
};

const freeLabComponents = new Set<SimulationComponentId>([
  'cooling', 'cpu', 'gpu', 'memory', 'storage', 'psu', 'motherboard', 'case',
  'network', 'firmware', 'operatingSystem', 'driver', 'display',
]);

export function normalizeFreeLabCheckpoint(value: unknown): FreeLabCheckpoint | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  if (!isSupportedSimulationRulesVersion(raw.rulesVersion) || !isComputerSnapshot(raw.computer) || raw.rulesVersion !== raw.computer.rulesVersion ||
      typeof raw.stateFingerprint !== 'string' || raw.stateFingerprint.length < 2 || raw.stateFingerprint.length > 100_000 ||
      !FREE_LAB_PREDICTION_TARGETS.includes(raw.prediction as FreeLabPrediction) ||
      raw.lockedPrediction !== null && !FREE_LAB_PREDICTION_TARGETS.includes(raw.lockedPrediction as FreeLabPrediction) ||
      raw.predictionResult !== null && !FREE_LAB_PREDICTION_TARGETS.includes(raw.predictionResult as FreeLabPrediction) ||
      !Array.isArray(raw.experimentCommands) || raw.experimentCommands.length > FREE_LAB_MAX_EXPERIMENT_COMMANDS ||
      !Number.isSafeInteger(raw.experimentSeconds) || (raw.experimentSeconds as number) < 0 || (raw.experimentSeconds as number) > FREE_LAB_MAX_EXPERIMENT_SECONDS ||
      typeof raw.faultComponent !== 'string' || !freeLabComponents.has(raw.faultComponent as SimulationComponentId) ||
      raw.baseline !== null && !isComputerSnapshot(raw.baseline) ||
      raw.experimentBase !== null && !isComputerSnapshot(raw.experimentBase)) return null;

  // A/B and prediction baselines belong to the same simulation as the
  // checkpoint. Mixing versions would dispatch each branch to different rules.
  const baseline = raw.baseline as ComputerState | null;
  const experimentBase = raw.experimentBase as ComputerState | null;
  if ((baseline && baseline.rulesVersion !== raw.rulesVersion) ||
      (experimentBase && experimentBase.rulesVersion !== raw.rulesVersion)) return null;

  const lockedPrediction = raw.lockedPrediction as FreeLabPrediction | null;
  const predictionResult = raw.predictionResult as FreeLabPrediction | null;
  if ((lockedPrediction === null && (raw.baseline !== null || predictionResult !== null)) ||
      (lockedPrediction !== null && raw.baseline === null) ||
      (lockedPrediction !== null && raw.prediction !== lockedPrediction) ||
      (predictionResult !== null && predictionResult !== predictFreeLabBottleneck(raw.computer))) return null;

  const experimentCommands: SimulationCommand[] = [];
  for (const entry of raw.experimentCommands) {
    const command = normalizeSimulationCommand(entry);
    if (!command) return null;
    experimentCommands.push(command);
  }

  if (raw.experimentBase === null) {
    if (experimentCommands.length > 0 || raw.experimentSeconds !== 0) return null;
  } else {
    try {
      const expected = raw.experimentSeconds === 0
        ? applyFreeLabExperimentCommands(raw.experimentBase, experimentCommands)
        : replayFreeLabExperiment(raw.experimentBase, experimentCommands, raw.experimentSeconds as number).candidate;
      if (!fingerprintStringsMatch(simulationFingerprint(expected), simulationFingerprint(raw.computer))) return null;
    } catch {
      return null;
    }
  }
  if (!fingerprintStringsMatch(simulationFingerprint(raw.computer), raw.stateFingerprint)) return null;

  return {
    rulesVersion: raw.rulesVersion,
    computer: raw.computer,
    prediction: raw.prediction as FreeLabPrediction,
    lockedPrediction,
    predictionResult,
    baseline: raw.baseline as ComputerState | null,
    experimentBase: raw.experimentBase as ComputerState | null,
    experimentCommands,
    experimentSeconds: raw.experimentSeconds as number,
    faultComponent: raw.faultComponent as SimulationComponentId,
    stateFingerprint: raw.stateFingerprint,
  };
}

export function restoreFreeLabCheckpoint(value: unknown): RestoredFreeLabCheckpoint | null {
  const checkpoint = normalizeFreeLabCheckpoint(value);
  if (!checkpoint) return null;
  const comparison = checkpoint.experimentBase && checkpoint.experimentSeconds > 0
    ? replayFreeLabExperiment(checkpoint.experimentBase, checkpoint.experimentCommands, checkpoint.experimentSeconds)
    : null;
  return { ...checkpoint, comparison };
}

export function createFreeLabCheckpoint(input: Omit<FreeLabCheckpoint, 'rulesVersion' | 'stateFingerprint'>): FreeLabCheckpoint | null {
  return normalizeFreeLabCheckpoint({
    ...input,
    rulesVersion: input.computer.rulesVersion,
    stateFingerprint: simulationFingerprint(input.computer),
  });
}

export function applyFreeLabExperimentCommands(
  baseline: ComputerState,
  commands: readonly SimulationCommand[],
): ComputerState {
  if (!isSupportedSimulationRulesVersion(baseline.rulesVersion)) {
    throw new Error('自由实验 A/B 对照规则版本不受支持');
  }
  if (!Array.isArray(commands) || commands.length > FREE_LAB_MAX_EXPERIMENT_COMMANDS) {
    throw new RangeError(`自由实验操作记录最多 ${FREE_LAB_MAX_EXPERIMENT_COMMANDS} 条`);
  }

  let state = baseline;
  for (const command of commands) {
    const result = applySimulationCommand(state, command);
    if (!result.accepted) throw new Error('自由实验操作记录中包含无效命令');
    state = result.state;
  }
  return state;
}

export function replayFreeLabExperiment(
  baseline: ComputerState,
  commands: readonly SimulationCommand[],
  seconds: number,
): FreeLabExperimentComparison {
  if (!Number.isSafeInteger(seconds) || seconds < 1 || seconds > FREE_LAB_MAX_EXPERIMENT_SECONDS) {
    throw new RangeError(`自由实验运行时长必须是 1 到 ${FREE_LAB_MAX_EXPERIMENT_SECONDS} 秒`);
  }

  const candidateSetup = applyFreeLabExperimentCommands(baseline, commands);
  const steps = seconds * 10;
  const control = advanceSimulation(baseline, steps);
  const candidate = advanceSimulation(candidateSetup, steps);
  return {
    control,
    candidate,
    seconds,
    acceptedCommands: commands.length,
    controlFingerprint: simulationFingerprint(control),
    candidateFingerprint: simulationFingerprint(candidate),
  };
}
