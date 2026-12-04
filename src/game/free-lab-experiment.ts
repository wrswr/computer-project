import {
  advanceSimulation,
  applySimulationCommand,
  simulationFingerprint,
  SIMULATION_RULES_VERSION,
  type ComputerState,
  type SimulationCommand,
} from '../simulation/engine';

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

export function applyFreeLabExperimentCommands(
  baseline: ComputerState,
  commands: readonly SimulationCommand[],
): ComputerState {
  if (baseline.rulesVersion !== SIMULATION_RULES_VERSION) {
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
