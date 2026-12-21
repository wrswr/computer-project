import { fingerprintStringsMatch, isSupportedSimulationRulesVersion, replaySimulationFrom, simulationFingerprint, type ComputerState, type TimedSimulationCommand } from '../simulation/engine';
import { adventureMissions, type AdventureMission } from './adventure-mission';
import { startAdventureMission, type RepairApproach } from './adventure-rules';
import { isComputerSnapshot, normalizeWorldMissionReplays, type MissionReplayAction } from './mission-replay';
import type { SimulationComponentId } from '../simulation/engine';

export type AdventureScanReceipt = {
  component: SimulationComponentId;
  health: number;
  tick: number;
  reading: string;
};

export type AdventureCheckpoint = {
  schemaVersion: 1;
  missionId: AdventureMission['world'];
  contentVersion: string;
  missionSnapshot: AdventureMission;
  missionBase: ComputerState;
  finalTick: number;
  commands: TimedSimulationCommand[];
  actions: MissionReplayAction[];
  prediction: string;
  predictionLocked: boolean;
  predictionResult: string | null;
  repairApproach: RepairApproach;
  scanTarget: SimulationComponentId;
  scanReceipts: AdventureScanReceipt[];
  dronePosition: [number, number];
  observationCount: number;
  wrongPredictionCount: number;
  missionFailed: boolean;
  failureIntel: string | null;
  repairAttempted: boolean;
  computerFingerprint: string;
};

export type RestoredAdventureCheckpoint = AdventureCheckpoint & {
  baseline: ComputerState;
  computer: ComputerState;
};

const worlds = new Set(adventureMissions.map(({ world }) => world));
const components = new Set<SimulationComponentId>([
  'cooling', 'cpu', 'gpu', 'memory', 'storage', 'psu', 'motherboard', 'case',
  'network', 'firmware', 'operatingSystem', 'driver', 'display',
]);
const predictionTargets = new Set([
  'CPU', 'GPU', '内存', '存储', '散热', '供电', '网络', '显示器', '主板', 'BIOS/UEFI', '操作系统', '驱动', '没有明显瓶颈',
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function parseAdventureCheckpoint(value: unknown): RestoredAdventureCheckpoint | null {
  if (!isRecord(value)) return null;
  const allowedKeys = new Set([
    'schemaVersion', 'missionId', 'contentVersion', 'missionSnapshot', 'missionBase', 'finalTick', 'commands', 'actions',
    'prediction', 'predictionLocked', 'predictionResult', 'repairApproach', 'scanTarget', 'scanReceipts', 'dronePosition',
    'observationCount', 'wrongPredictionCount', 'missionFailed', 'failureIntel', 'repairAttempted', 'computerFingerprint',
  ]);
  if (Object.keys(value).some((key) => !allowedKeys.has(key)) || value.schemaVersion !== 1 ||
      typeof value.missionId !== 'string' || !worlds.has(value.missionId as AdventureMission['world']) ||
      typeof value.contentVersion !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]{2,99}$/.test(value.contentVersion) ||
      !isComputerSnapshot(value.missionBase) || !isSupportedSimulationRulesVersion(value.missionBase.rulesVersion) ||
      !Number.isSafeInteger(value.finalTick) || (value.finalTick as number) < value.missionBase.tick || (value.finalTick as number) > 100_000 ||
      typeof value.prediction !== 'string' || value.prediction.length > 64 || (value.prediction !== '' && !predictionTargets.has(value.prediction)) ||
      typeof value.predictionLocked !== 'boolean' || (value.predictionLocked && !value.prediction) ||
      value.predictionResult !== null && (typeof value.predictionResult !== 'string' || value.predictionResult.length > 64) ||
      value.repairApproach !== 'full' && value.repairApproach !== 'field-patch' ||
      typeof value.scanTarget !== 'string' || !components.has(value.scanTarget as SimulationComponentId) ||
      !Array.isArray(value.scanReceipts) || value.scanReceipts.length > components.size ||
      !Array.isArray(value.dronePosition) || value.dronePosition.length !== 2 || !value.dronePosition.every(isFiniteNumber) ||
      value.dronePosition.some((coordinate) => Math.abs(coordinate as number) > 1) ||
      !Number.isSafeInteger(value.observationCount) || (value.observationCount as number) < 0 || (value.observationCount as number) > 100 ||
      !Number.isSafeInteger(value.wrongPredictionCount) || (value.wrongPredictionCount as number) < 0 ||
      (value.wrongPredictionCount as number) > (value.observationCount as number) ||
      typeof value.missionFailed !== 'boolean' ||
      value.failureIntel !== null && (typeof value.failureIntel !== 'string' || value.failureIntel.length > 2000) ||
      typeof value.repairAttempted !== 'boolean' ||
      typeof value.computerFingerprint !== 'string' || value.computerFingerprint.length < 16 || value.computerFingerprint.length > 100_000) return null;

  const missionId = value.missionId as AdventureMission['world'];
  const replay = normalizeWorldMissionReplays({
    [missionId]: {
      missionId,
      contentVersion: value.contentVersion,
      missionSnapshot: value.missionSnapshot,
      score: 0,
      approach: value.repairApproach,
      initialState: value.missionBase,
      commands: value.commands,
      actions: value.actions,
      finalTick: value.finalTick,
      finalFingerprint: value.computerFingerprint,
      createdAt: 1,
    },
  })[missionId];
  if (!replay || !replay.missionSnapshot || !Array.isArray(value.scanReceipts)) return null;

  let baseline: ComputerState;
  let computer: ComputerState;
  try {
    baseline = startAdventureMission(value.missionBase, replay.missionSnapshot);
    const result = replaySimulationFrom(baseline, replay.commands, value.finalTick as number);
    if (result.rejectedCommands > 0 || result.acceptedCommands !== replay.commands.length ||
        !fingerprintStringsMatch(simulationFingerprint(result.state), value.computerFingerprint)) return null;
    computer = result.state;
    if (!fingerprintStringsMatch(
      simulationFingerprint(startAdventureMission(value.missionBase, replay.missionSnapshot)),
      simulationFingerprint(baseline),
    )) return null;
  } catch {
    return null;
  }

  const scanReceipts: AdventureScanReceipt[] = [];
  const seenScans = new Set<string>();
  for (const raw of value.scanReceipts) {
    if (!isRecord(raw) || Object.keys(raw).some((key) => !['component', 'health', 'tick', 'reading'].includes(key)) ||
        typeof raw.component !== 'string' || !components.has(raw.component as SimulationComponentId) || seenScans.has(raw.component) ||
        !isFiniteNumber(raw.health) || raw.health < 0 || raw.health > 100 || !Number.isSafeInteger(raw.tick) ||
        (raw.tick as number) < baseline.tick || (raw.tick as number) > computer.tick ||
        typeof raw.reading !== 'string' || raw.reading.length > 240) return null;
    seenScans.add(raw.component);
    scanReceipts.push({ component: raw.component as SimulationComponentId, health: raw.health, tick: raw.tick as number, reading: raw.reading });
  }

  if ((value.missionFailed && typeof value.failureIntel !== 'string') ||
      (!value.missionFailed && value.failureIntel !== null) ||
      ((replay.actions.some((action) => action.kind === 'repair')) !== value.repairAttempted)) return null;

  return {
    schemaVersion: 1,
    missionId,
    contentVersion: value.contentVersion,
    missionSnapshot: replay.missionSnapshot,
    missionBase: value.missionBase,
    finalTick: value.finalTick as number,
    commands: replay.commands,
    actions: replay.actions,
    prediction: value.prediction,
    predictionLocked: value.predictionLocked,
    predictionResult: value.predictionResult as string | null,
    repairApproach: value.repairApproach,
    scanTarget: value.scanTarget as SimulationComponentId,
    scanReceipts,
    dronePosition: value.dronePosition as [number, number],
    observationCount: value.observationCount as number,
    wrongPredictionCount: value.wrongPredictionCount as number,
    missionFailed: value.missionFailed,
    failureIntel: value.failureIntel as string | null,
    repairAttempted: value.repairAttempted,
    computerFingerprint: value.computerFingerprint,
    baseline,
    computer,
  };
}

export function normalizeAdventureCheckpoint(value: unknown): AdventureCheckpoint | null {
  const restored = parseAdventureCheckpoint(value);
  if (!restored) return null;
  const { baseline: _baseline, computer: _computer, ...checkpoint } = restored;
  return checkpoint;
}

export function restoreAdventureCheckpoint(value: unknown): RestoredAdventureCheckpoint | null {
  return parseAdventureCheckpoint(value);
}

export function createAdventureCheckpoint(input: Omit<AdventureCheckpoint, 'schemaVersion' | 'computerFingerprint' | 'finalTick'> & { computer: ComputerState }): AdventureCheckpoint | null {
  const checkpoint: AdventureCheckpoint = {
    schemaVersion: 1,
    missionId: input.missionId,
    contentVersion: input.contentVersion,
    missionSnapshot: input.missionSnapshot,
    missionBase: input.missionBase,
    finalTick: input.computer.tick,
    commands: input.commands,
    actions: input.actions,
    prediction: input.prediction,
    predictionLocked: input.predictionLocked,
    predictionResult: input.predictionResult,
    repairApproach: input.repairApproach,
    scanTarget: input.scanTarget,
    scanReceipts: input.scanReceipts,
    dronePosition: input.dronePosition,
    observationCount: input.observationCount,
    wrongPredictionCount: input.wrongPredictionCount,
    missionFailed: input.missionFailed,
    failureIntel: input.failureIntel,
    repairAttempted: input.repairAttempted,
    computerFingerprint: simulationFingerprint(input.computer),
  };
  return parseAdventureCheckpoint(checkpoint) ? checkpoint : null;
}
