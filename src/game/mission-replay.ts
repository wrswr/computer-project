import { SIMULATION_RULES_VERSION } from '../simulation/engine';
import type {
  ComputerState,
  SimulationCommand,
  SimulationComponentId,
  TimedSimulationCommand,
  ExperimentVariable,
  SimulationWorld,
  WorkloadId,
} from '../simulation/engine';
import type { AdventureMission } from './adventure-mission';

export type MissionReplayApproach = 'full' | 'field-patch';
export type MissionReplayAction =
  | { kind: 'move'; atTick: number; x: number; z: number }
  | { kind: 'scan'; atTick: number; component: SimulationComponentId; reading: string }
  | { kind: 'lock'; atTick: number; target: string }
  | { kind: 'observation'; atTick: number; cause: string; correct: boolean }
  | { kind: 'repair'; atTick: number; approach: MissionReplayApproach };

export type WorldMissionReplay = {
  missionId: string;
  contentVersion?: string;
  missionSnapshot?: AdventureMission;
  score: number;
  approach: MissionReplayApproach;
  initialState: ComputerState;
  commands: TimedSimulationCommand[];
  actions: MissionReplayAction[];
  finalTick: number;
  finalFingerprint: string;
  createdAt: number;
};

const worldIds = new Set([
  'cpu', 'gpu', 'memory', 'storage', 'cooling', 'psu', 'motherboard', 'case',
  'network', 'firmware', 'operatingSystem', 'driver', 'display',
]);
const componentIds = worldIds;
const workloads = new Set(['desktop', 'game-1080p', 'creator-4k', 'network-lab', 'boot-check']);
const variables = new Set([
  'resolution-scale', 'working-set-gb', 'texture-workset-gb',
  'storage-free-space-gb', 'fan-curve', 'network-distance-km',
]);
const numericMetrics = [
  'fps', 'cpuUtilization', 'cpuTemperature', 'cpuThrottle', 'gpuUtilization',
  'memoryUtilization', 'vramUtilization', 'gpuMemoryOverflowGb', 'storageActivity',
  'storageFreeSpaceGb', 'gpuPowerLimit', 'networkLatencyMs', 'packetLossPercent',
  'systemPowerW', 'powerHeadroomW', 'stabilityScore',
];
const eventKinds = new Set(['cause', 'recovered', 'action', 'observation', 'world', 'rejected']);
const predictionTargets = new Set([
  'CPU', 'GPU', '内存', '存储', '散热', '供电', '网络', '显示器',
  '主板', 'BIOS/UEFI', '操作系统', '驱动', '没有明显瓶颈',
]);
const variableRanges: Record<string, readonly [number, number]> = {
  'resolution-scale': [0.5, 2],
  'working-set-gb': [1, 64],
  'texture-workset-gb': [0.5, 64],
  'storage-free-space-gb': [0, 10_000],
  'fan-curve': [0, 100],
  'network-distance-km': [1, 5_000],
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isSafeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value);
}

function isComputerSnapshot(value: unknown): value is ComputerState {
  if (!isRecord(value) || value.rulesVersion !== SIMULATION_RULES_VERSION) return false;
  if (!isSafeInteger(value.seed) || !isSafeInteger(value.tick) || value.tick < 0 || value.tick > 100_000) return false;
  if (!isSafeInteger(value.elapsedMs) || value.elapsedMs < 0) return false;
  if (typeof value.activeWorld !== 'string' || !['overview', ...worldIds].includes(value.activeWorld)) return false;
  if (typeof value.workloadId !== 'string' || !workloads.has(value.workloadId)) return false;

  const components = value.components;
  if (!isRecord(components) || ![...componentIds].every((id) => {
    const component = components[id];
    return isRecord(component) && typeof component.installed === 'boolean' &&
      isFiniteNumber(component.health) && component.health >= 0 && component.health <= 100;
  })) return false;

  if (!isRecord(value.profile) || !Object.values(value.profile).every((item) => isFiniteNumber(item) && item >= 0)) return false;
  if (!isRecord(value.variables) || !Object.values(value.variables).every((item) => item === null || isFiniteNumber(item))) return false;

  const metrics = value.metrics;
  if (!isRecord(metrics) || !numericMetrics.every((key) => isFiniteNumber(metrics[key]))) return false;
  if (typeof metrics.writeFailure !== 'boolean' ||
      !['就绪', '主板自检失败', '固件检查失败', '未找到启动设备', '驱动未就绪'].includes(String(metrics.bootStatus))) return false;

  if (!Array.isArray(value.activeSignals) || value.activeSignals.length > 100 ||
      !value.activeSignals.every((item) => typeof item === 'string' && item.length <= 100)) return false;
  if (!Array.isArray(value.events) || value.events.length > 500 || !value.events.every((event) =>
    isRecord(event) && typeof event.id === 'string' && isSafeInteger(event.tick) &&
    typeof event.kind === 'string' && eventKinds.has(event.kind) &&
    typeof event.code === 'string' && typeof event.message === 'string' &&
    (event.component === undefined || (typeof event.component === 'string' && componentIds.has(event.component)))
  )) return false;
  return true;
}

function normalizeMissionSnapshot(value: unknown, missionId: string): AdventureMission | null {
  if (!isRecord(value) || value.world !== missionId || !worldIds.has(missionId) ||
      typeof value.name !== 'string' || value.name.length < 1 || value.name.length > 240 ||
      typeof value.focus !== 'string' || value.focus.length < 1 || value.focus.length > 1000 ||
      typeof value.workload !== 'string' || !workloads.has(value.workload) ||
      typeof value.component !== 'string' || !componentIds.has(value.component) ||
      !isSafeInteger(value.faultAmount) || value.faultAmount < 0 || value.faultAmount > 100 ||
      typeof value.expected !== 'string' || !predictionTargets.has(value.expected)) return null;

  if (value.patchWear !== undefined && (!isSafeInteger(value.patchWear) || value.patchWear < 1 || value.patchWear > 100)) return null;
  let variable: AdventureMission['variable'];
  if (value.variable !== undefined) {
    if (!isRecord(value.variable) || typeof value.variable.name !== 'string' ||
        !Object.hasOwn(variableRanges, value.variable.name) || !isFiniteNumber(value.variable.value)) return null;
    const [minimum, maximum] = variableRanges[value.variable.name];
    if (value.variable.value < minimum || value.variable.value > maximum) return null;
    variable = { name: value.variable.name as NonNullable<AdventureMission['variable']>['name'], value: value.variable.value };
  }

  let scanRoute: SimulationComponentId[] | undefined;
  if (value.scanRoute !== undefined) {
    if (!Array.isArray(value.scanRoute) || value.scanRoute.length < 1 || value.scanRoute.length > componentIds.size ||
        !value.scanRoute.every((component) => typeof component === 'string' && componentIds.has(component)) ||
        new Set(value.scanRoute).size !== value.scanRoute.length) return null;
    scanRoute = value.scanRoute as SimulationComponentId[];
  }

  return {
    world: missionId as AdventureMission['world'],
    name: value.name,
    focus: value.focus,
    workload: value.workload as WorkloadId,
    component: value.component as SimulationComponentId,
    faultAmount: value.faultAmount,
    ...(value.patchWear === undefined ? {} : { patchWear: value.patchWear as number }),
    expected: value.expected,
    ...(variable === undefined ? {} : { variable }),
    ...(scanRoute === undefined ? {} : { scanRoute }),
  };
}

function normalizeCommand(value: unknown): SimulationCommand | null {
  if (!isRecord(value) || typeof value.type !== 'string') return null;
  switch (value.type) {
    case 'inspect':
    case 'repair-component':
      return typeof value.component === 'string' && componentIds.has(value.component)
        ? { type: value.type, component: value.component as SimulationComponentId }
        : null;
    case 'switch-world':
      return typeof value.world === 'string' && ['overview', ...worldIds].includes(value.world)
        ? { type: value.type, world: value.world as SimulationWorld }
        : null;
    case 'set-workload':
      return typeof value.workload === 'string' && workloads.has(value.workload)
        ? { type: value.type, workload: value.workload as WorkloadId }
        : null;
    case 'set-variable':
      return typeof value.variable === 'string' && variables.has(value.variable) && isFiniteNumber(value.value)
        ? { type: value.type, variable: value.variable as ExperimentVariable, value: value.value }
        : null;
    case 'degrade-component':
      return typeof value.component === 'string' && componentIds.has(value.component) &&
        isFiniteNumber(value.amount) && value.amount >= 0 && value.amount <= 100
        ? { type: value.type, component: value.component as SimulationComponentId, amount: value.amount }
        : null;
    default:
      return null;
  }
}

function normalizeReplayAction(value: unknown, previousTick: number, finalTick: number): MissionReplayAction | null {
  if (!isRecord(value) || !isSafeInteger(value.atTick) || value.atTick < previousTick || value.atTick > finalTick) return null;
  switch (value.kind) {
    case 'move':
      return isFiniteNumber(value.x) && isFiniteNumber(value.z) &&
        Math.abs(value.x) <= 1 && Math.abs(value.z) <= 1
        ? { kind: 'move', atTick: value.atTick, x: value.x, z: value.z }
        : null;
    case 'scan':
      return typeof value.component === 'string' && componentIds.has(value.component) &&
        typeof value.reading === 'string' && value.reading.length <= 240
        ? { kind: 'scan', atTick: value.atTick, component: value.component as SimulationComponentId, reading: value.reading }
        : null;
    case 'lock':
      return typeof value.target === 'string' && value.target.length <= 64
        ? { kind: 'lock', atTick: value.atTick, target: value.target }
        : null;
    case 'observation':
      return typeof value.cause === 'string' && value.cause.length <= 64 && typeof value.correct === 'boolean'
        ? { kind: 'observation', atTick: value.atTick, cause: value.cause, correct: value.correct }
        : null;
    case 'repair':
      return value.approach === 'full' || value.approach === 'field-patch'
        ? { kind: 'repair', atTick: value.atTick, approach: value.approach }
        : null;
    default:
      return null;
  }
}

export function normalizeWorldMissionReplays(value: unknown): Partial<Record<string, WorldMissionReplay>> {
  if (!isRecord(value)) return {};
  const replays: Partial<Record<string, WorldMissionReplay>> = {};
  for (const [missionId, raw] of Object.entries(value).slice(0, 13)) {
    if (!worldIds.has(missionId) || !isRecord(raw) || raw.missionId !== missionId) continue;
    const hasSnapshot = raw.missionSnapshot !== undefined || raw.contentVersion !== undefined;
    const missionSnapshot = raw.missionSnapshot === undefined ? null : normalizeMissionSnapshot(raw.missionSnapshot, missionId);
    if (hasSnapshot && (missionSnapshot === null || typeof raw.contentVersion !== 'string' ||
        !/^[A-Za-z0-9][A-Za-z0-9._-]{2,99}$/.test(raw.contentVersion))) continue;
    if (!isSafeInteger(raw.score) || (raw.score as number) < 0 || (raw.score as number) > 100 ||
        (raw.approach !== 'full' && raw.approach !== 'field-patch') ||
        !isComputerSnapshot(raw.initialState) ||
        !isSafeInteger(raw.finalTick) || (raw.finalTick as number) < raw.initialState.tick ||
        (raw.finalTick as number) > 100_000 ||
        !Array.isArray(raw.commands) || raw.commands.length > 256 ||
        !Array.isArray(raw.actions) || raw.actions.length > 512 ||
        typeof raw.finalFingerprint !== 'string' || raw.finalFingerprint.length > 100_000 ||
        !isSafeInteger(raw.createdAt)) continue;

    let lastTick = raw.initialState.tick;
    const commands: TimedSimulationCommand[] = [];
    let valid = true;
    for (const item of raw.commands) {
      if (!isRecord(item) || !isSafeInteger(item.atTick) ||
          item.atTick < lastTick || item.atTick > raw.finalTick) {
        valid = false;
        break;
      }
      const command = normalizeCommand(item.command);
      if (!command) {
        valid = false;
        break;
      }
      lastTick = item.atTick;
      commands.push({ atTick: item.atTick, command });
    }
    if (!valid) continue;

    lastTick = raw.initialState.tick;
    const actions: MissionReplayAction[] = [];
    for (const item of raw.actions) {
      const action = normalizeReplayAction(item, lastTick, raw.finalTick as number);
      if (!action) {
        valid = false;
        break;
      }
      lastTick = action.atTick;
      actions.push(action);
    }
    if (!valid) continue;

    replays[missionId] = {
      missionId,
      ...(hasSnapshot ? { contentVersion: raw.contentVersion as string, missionSnapshot: missionSnapshot as AdventureMission } : {}),
      score: raw.score as number,
      approach: raw.approach,
      initialState: raw.initialState,
      commands,
      actions,
      finalTick: raw.finalTick as number,
      finalFingerprint: raw.finalFingerprint,
      createdAt: raw.createdAt as number,
    };
  }
  return replays;
}
