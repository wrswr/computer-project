import { calculateCpuCacheMetrics, fingerprintStringsMatch, isSupportedSimulationRulesVersion, parseSimulationCommand, SIMULATION_RULES_VERSION, simulationFingerprint } from '../simulation/engine';
import { ADVENTURE_RULES_VERSION } from './adventure-rules';
import type {
  CpuCacheAccessPattern,
  CpuCacheState,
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
  /** Missing only on legacy saves written before adventure-rule versioning. */
  rulesVersion?: string;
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

export function replayActionBoundary(replay: WorldMissionReplay, tick: number, direction: -1 | 1): number {
  const ticks = replay.actions.filter((action) => action.kind !== 'move').map((action) => action.atTick);
  if (direction === 1) return ticks.find((value) => value > tick) ?? replay.finalTick;
  for (let index = ticks.length - 1; index >= 0; index -= 1) if (ticks[index] < tick) return ticks[index];
  return replay.initialState.tick;
}

export function getComparableGhostReplay(
  replay: WorldMissionReplay | undefined,
  current: {
    missionId: string;
    contentVersion: string;
    missionSnapshot: AdventureMission;
    initialState: ComputerState;
    ranked: boolean;
  },
): WorldMissionReplay | null {
  if (!replay || current.ranked || replay.missionId !== current.missionId ||
      replay.rulesVersion !== ADVENTURE_RULES_VERSION || replay.contentVersion !== current.contentVersion || !replay.missionSnapshot) return null;
  if (!fingerprintStringsMatch(simulationFingerprint(replay.initialState), simulationFingerprint(current.initialState))) return null;
  return JSON.stringify(replay.missionSnapshot) === JSON.stringify(current.missionSnapshot) ? replay : null;
}

export function replayDronePositionAtTick(replay: WorldMissionReplay, tick: number): readonly [number, number] {
  let position: [number, number] = [0, 0];
  for (const action of replay.actions) {
    if (action.kind === 'move' && action.atTick <= tick) position = [action.x, action.z];
  }
  return position;
}

export function replayDroneMovePath(replay: WorldMissionReplay): readonly (readonly [number, number])[] {
  const path: Array<[number, number]> = [[0, 0]];
  for (const action of replay.actions) {
    if (action.kind !== 'move') continue;
    const previous = path[path.length - 1];
    if (previous[0] !== action.x || previous[1] !== action.z) path.push([action.x, action.z]);
  }
  return path;
}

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

export function isComputerSnapshot(value: unknown): value is ComputerState {
  if (!isRecord(value) || !isSupportedSimulationRulesVersion(value.rulesVersion)) return false;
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
  for (const id of ['battery', 'batteryManagement', 'adapter', 'usbPdController']) {
    if (Object.hasOwn(components, id)) {
      const component = components[id];
      if (!isRecord(component) || typeof component.installed !== 'boolean' ||
          !isFiniteNumber(component.health) || component.health < 0 || component.health > 100) return false;
    }
  }

  if (!isRecord(value.profile) || !Object.values(value.profile).every((item) => isFiniteNumber(item) && item >= 0)) return false;
  if (!isRecord(value.variables) || !Object.values(value.variables).every((item) => item === null || isFiniteNumber(item))) return false;

  const metrics = value.metrics;
  if (!isRecord(metrics) || !numericMetrics.every((key) => isFiniteNumber(metrics[key]))) return false;
  for (const key of ['batteryRuntimeMinutes', 'batteryChargePercent', 'batteryManagementCapacityPercent', 'adapterAvailablePowerW', 'dcInputAvailablePowerW', 'dcInputIntegrityPercent', 'gpuPowerConnectorIntegrityPercent', 'cpuPowerConnectorIntegrityPercent', 'atxMainPowerIntegrityPercent', 'gpuVrmTemperatureC', 'gpuVrmPowerLimitPercent', 'gpuVrmCoolingEfficiencyPercent', 'gpuMemoryTemperatureC', 'gpuMemoryRetryPercent', 'gpuMemoryStallPercent', 'gpuMemoryCoolingEfficiencyPercent', 'gpuPcieLinkCapacityGbps', 'gpuPcieTransferDemandGbps', 'gpuPcieLinkUtilizationPercent', 'gpuPcieGeneration', 'gpuPcieLaneCount', 'memoryChannelCount', 'memoryBandwidthCapacityGbps', 'memoryBandwidthDemandGbps', 'memoryBandwidthUtilizationPercent', 'memoryCommitChargeGb', 'memoryCommitLimitGb', 'memoryCommitPercent', 'heatsinkEfficiencyPercent', 'intakeAirflowEfficiencyPercent', 'heatPipeTransferEfficiencyPercent', 'portablePowerDemandW', 'portablePowerRatio', 'usbPdCableRatedPowerW', 'usbPdNegotiatedPowerW', 'waterPumpRpm', 'coolantFlowPercent', 'storageControllerTemperatureC', 'storageThermalThrottlePercent', 'storageHeatsinkEfficiencyPercent', 'storageThermallyLimitedReadMbps', 'storageMediaHealthPercent', 'storageMediaRetryPercent', 'storageMediaReadCapacityMbps', 'processAffinityAllowedLogicalProcessors', 'processAffinitySystemLogicalProcessors', 'blockedProcessCount', 'deadlockCycleLength', 'processForegroundCpuSharePercent', 'processSchedulerQueueDelayMs', 'chipsetDriverCpuLimitPercent', 'cpuCacheHitRatePercent', 'cpuCacheAverageAccessNs', 'cpuCacheEffectiveCapacityPercent']) {
    if (metrics[key] !== undefined && !isFiniteNumber(metrics[key])) return false;
  }
  if (metrics.gpuRenderFps !== undefined && (!isFiniteNumber(metrics.gpuRenderFps) || metrics.gpuRenderFps < 0 || metrics.gpuRenderFps > 1000)) return false;
  if (metrics.gpuVrmTemperatureC !== undefined && (!isFiniteNumber(metrics.gpuVrmTemperatureC) || metrics.gpuVrmTemperatureC < 0 || metrics.gpuVrmTemperatureC > 200)) return false;
  if (metrics.gpuVrmPowerLimitPercent !== undefined && (!isFiniteNumber(metrics.gpuVrmPowerLimitPercent) || metrics.gpuVrmPowerLimitPercent < 0 || metrics.gpuVrmPowerLimitPercent > 100)) return false;
  if (metrics.gpuVrmCoolingEfficiencyPercent !== undefined && (!isFiniteNumber(metrics.gpuVrmCoolingEfficiencyPercent) || metrics.gpuVrmCoolingEfficiencyPercent < 0 || metrics.gpuVrmCoolingEfficiencyPercent > 100)) return false;
  if (metrics.gpuMemoryTemperatureC !== undefined && (!isFiniteNumber(metrics.gpuMemoryTemperatureC) || metrics.gpuMemoryTemperatureC < 0 || metrics.gpuMemoryTemperatureC > 200)) return false;
  if (metrics.gpuMemoryRetryPercent !== undefined && (!isFiniteNumber(metrics.gpuMemoryRetryPercent) || metrics.gpuMemoryRetryPercent < 0 || metrics.gpuMemoryRetryPercent > 100)) return false;
  if (metrics.gpuMemoryStallPercent !== undefined && (!isFiniteNumber(metrics.gpuMemoryStallPercent) || metrics.gpuMemoryStallPercent < 0 || metrics.gpuMemoryStallPercent > 100)) return false;
  if (metrics.gpuMemoryCoolingEfficiencyPercent !== undefined && (!isFiniteNumber(metrics.gpuMemoryCoolingEfficiencyPercent) || metrics.gpuMemoryCoolingEfficiencyPercent < 0 || metrics.gpuMemoryCoolingEfficiencyPercent > 100)) return false;
  const gpuPowerConnectorIntegrityPercent = metrics.gpuPowerConnectorIntegrityPercent;
  if (gpuPowerConnectorIntegrityPercent !== undefined &&
      (!isFiniteNumber(gpuPowerConnectorIntegrityPercent) || gpuPowerConnectorIntegrityPercent < 0 || gpuPowerConnectorIntegrityPercent > 100)) return false;
  const cpuPowerConnectorIntegrityPercent = metrics.cpuPowerConnectorIntegrityPercent;
  if (cpuPowerConnectorIntegrityPercent !== undefined &&
      (!isFiniteNumber(cpuPowerConnectorIntegrityPercent) || cpuPowerConnectorIntegrityPercent < 0 || cpuPowerConnectorIntegrityPercent > 100)) return false;
  const atxMainPowerIntegrityPercent = metrics.atxMainPowerIntegrityPercent;
  if (atxMainPowerIntegrityPercent !== undefined &&
      (!isFiniteNumber(atxMainPowerIntegrityPercent) || atxMainPowerIntegrityPercent < 0 || atxMainPowerIntegrityPercent > 100)) return false;
  if (metrics.gpuPcieGeneration !== undefined && ![3, 4].includes(Number(metrics.gpuPcieGeneration))) return false;
  if (metrics.gpuPcieLaneCount !== undefined && ![1, 4, 8, 16].includes(Number(metrics.gpuPcieLaneCount))) return false;
  if (metrics.memoryChannelCount !== undefined && ![1, 2].includes(Number(metrics.memoryChannelCount))) return false;
  const memoryBandwidthCapacityGbps = metrics.memoryBandwidthCapacityGbps;
  const memoryBandwidthDemandGbps = metrics.memoryBandwidthDemandGbps;
  const memoryBandwidthUtilizationPercent = metrics.memoryBandwidthUtilizationPercent;
  if (memoryBandwidthCapacityGbps !== undefined && (!isFiniteNumber(memoryBandwidthCapacityGbps) || memoryBandwidthCapacityGbps < 0 || memoryBandwidthCapacityGbps > 1024)) return false;
  if (memoryBandwidthDemandGbps !== undefined && (!isFiniteNumber(memoryBandwidthDemandGbps) || memoryBandwidthDemandGbps < 0 || memoryBandwidthDemandGbps > 1024)) return false;
  if (memoryBandwidthUtilizationPercent !== undefined && (!isFiniteNumber(memoryBandwidthUtilizationPercent) || memoryBandwidthUtilizationPercent < 0 || memoryBandwidthUtilizationPercent > 100_000)) return false;
  const heatsinkEfficiencyPercent = metrics.heatsinkEfficiencyPercent;
  if (heatsinkEfficiencyPercent !== undefined && (!isFiniteNumber(heatsinkEfficiencyPercent) || heatsinkEfficiencyPercent < 0 || heatsinkEfficiencyPercent > 100)) return false;
  const intakeAirflowEfficiencyPercent = metrics.intakeAirflowEfficiencyPercent;
  if (intakeAirflowEfficiencyPercent !== undefined && (!isFiniteNumber(intakeAirflowEfficiencyPercent) || intakeAirflowEfficiencyPercent < 0 || intakeAirflowEfficiencyPercent > 100)) return false;
  const dcInputAvailablePowerW = metrics.dcInputAvailablePowerW;
  const dcInputIntegrityPercent = metrics.dcInputIntegrityPercent;
  if (dcInputAvailablePowerW !== undefined && (!isFiniteNumber(dcInputAvailablePowerW) || dcInputAvailablePowerW < 0 || dcInputAvailablePowerW > 1000)) return false;
  if (dcInputIntegrityPercent !== undefined && (!isFiniteNumber(dcInputIntegrityPercent) || dcInputIntegrityPercent < 0 || dcInputIntegrityPercent > 100)) return false;
  if (metrics.fanRpm !== undefined && (!isFiniteNumber(metrics.fanRpm) || metrics.fanRpm < 0 || metrics.fanRpm > 10000)) return false;
  if (metrics.vrmTemperatureC !== undefined && (!isFiniteNumber(metrics.vrmTemperatureC) || metrics.vrmTemperatureC < 0 || metrics.vrmTemperatureC > 200)) return false;
  if (metrics.vrmPowerLimitPercent !== undefined && (!isFiniteNumber(metrics.vrmPowerLimitPercent) || metrics.vrmPowerLimitPercent < 0 || metrics.vrmPowerLimitPercent > 100)) return false;
  if (metrics.cmosBatteryVoltageV !== undefined && (!isFiniteNumber(metrics.cmosBatteryVoltageV) || metrics.cmosBatteryVoltageV < 0 || metrics.cmosBatteryVoltageV > 3.5)) return false;
  if (metrics.firmwareSettingsRetained !== undefined && typeof metrics.firmwareSettingsRetained !== 'boolean') return false;
  if (metrics.networkLinkSpeedMbps !== undefined && (!isFiniteNumber(metrics.networkLinkSpeedMbps) || ![10, 100, 1000].includes(metrics.networkLinkSpeedMbps))) return false;
  if (metrics.networkLinkErrorsPercent !== undefined && (!isFiniteNumber(metrics.networkLinkErrorsPercent) || metrics.networkLinkErrorsPercent < 0 || metrics.networkLinkErrorsPercent > 100)) return false;
  if (metrics.networkDriverCapacityPercent !== undefined && (!isFiniteNumber(metrics.networkDriverCapacityPercent) || metrics.networkDriverCapacityPercent < 0 || metrics.networkDriverCapacityPercent > 100)) return false;
  if (metrics.wifiSignalDbm !== undefined && (!isFiniteNumber(metrics.wifiSignalDbm) || metrics.wifiSignalDbm < -120 || metrics.wifiSignalDbm > 0)) return false;
  if (metrics.wifiNegotiatedSpeedMbps !== undefined && (!isFiniteNumber(metrics.wifiNegotiatedSpeedMbps) || metrics.wifiNegotiatedSpeedMbps < 0 || metrics.wifiNegotiatedSpeedMbps > 5000)) return false;
  if (metrics.storageLinkMaxReadMbps !== undefined && (!isFiniteNumber(metrics.storageLinkMaxReadMbps) || metrics.storageLinkMaxReadMbps < 0 || metrics.storageLinkMaxReadMbps > 100_000)) return false;
  if (metrics.storageControllerTemperatureC !== undefined && (!isFiniteNumber(metrics.storageControllerTemperatureC) || metrics.storageControllerTemperatureC < 0 || metrics.storageControllerTemperatureC > 200)) return false;
  if (metrics.storageThermalThrottlePercent !== undefined && (!isFiniteNumber(metrics.storageThermalThrottlePercent) || metrics.storageThermalThrottlePercent < 0 || metrics.storageThermalThrottlePercent > 100)) return false;
  if (metrics.storageHeatsinkEfficiencyPercent !== undefined && (!isFiniteNumber(metrics.storageHeatsinkEfficiencyPercent) || metrics.storageHeatsinkEfficiencyPercent < 0 || metrics.storageHeatsinkEfficiencyPercent > 100)) return false;
  if (metrics.storageThermallyLimitedReadMbps !== undefined && (!isFiniteNumber(metrics.storageThermallyLimitedReadMbps) || metrics.storageThermallyLimitedReadMbps < 0 || metrics.storageThermallyLimitedReadMbps > 100_000)) return false;
  if (metrics.storageMediaHealthPercent !== undefined && (!isFiniteNumber(metrics.storageMediaHealthPercent) || metrics.storageMediaHealthPercent < 0 || metrics.storageMediaHealthPercent > 100)) return false;
  if (metrics.storageMediaRetryPercent !== undefined && (!isFiniteNumber(metrics.storageMediaRetryPercent) || metrics.storageMediaRetryPercent < 0 || metrics.storageMediaRetryPercent > 75)) return false;
  if (metrics.storageMediaReadCapacityMbps !== undefined && (!isFiniteNumber(metrics.storageMediaReadCapacityMbps) || metrics.storageMediaReadCapacityMbps < 0 || metrics.storageMediaReadCapacityMbps > 100_000)) return false;
  if (metrics.usbStorageLinkMaxReadMbps !== undefined && (!isFiniteNumber(metrics.usbStorageLinkMaxReadMbps) || metrics.usbStorageLinkMaxReadMbps < 0 || metrics.usbStorageLinkMaxReadMbps > 100_000)) return false;
  if (metrics.sataStorageLinkMaxReadMbps !== undefined && (!isFiniteNumber(metrics.sataStorageLinkMaxReadMbps) || metrics.sataStorageLinkMaxReadMbps < 0 || metrics.sataStorageLinkMaxReadMbps > 100_000)) return false;
  if (metrics.storageDriverReadCapacityMbps !== undefined && (!isFiniteNumber(metrics.storageDriverReadCapacityMbps) || metrics.storageDriverReadCapacityMbps < 0 || metrics.storageDriverReadCapacityMbps > 100_000)) return false;
  if (metrics.storageDriverDmaEnabled !== undefined && typeof metrics.storageDriverDmaEnabled !== 'boolean') return false;
  if (metrics.applicationWriteAllowed !== undefined && typeof metrics.applicationWriteAllowed !== 'boolean') return false;
  if (metrics.dnsResolutionMs !== undefined && (!isFiniteNumber(metrics.dnsResolutionMs) || metrics.dnsResolutionMs < 0 || metrics.dnsResolutionMs > 100_000)) return false;
  if (metrics.networkServerReachable !== undefined && typeof metrics.networkServerReachable !== 'boolean') return false;
  if (metrics.applicationLaunchBlocked !== undefined && typeof metrics.applicationLaunchBlocked !== 'boolean') return false;
  if (metrics.osCpuPerformanceLimitPercent !== undefined && (!isFiniteNumber(metrics.osCpuPerformanceLimitPercent) || metrics.osCpuPerformanceLimitPercent < 0 || metrics.osCpuPerformanceLimitPercent > 100)) return false;
  if (metrics.processAffinitySystemLogicalProcessors !== undefined && (!isSafeInteger(metrics.processAffinitySystemLogicalProcessors) || metrics.processAffinitySystemLogicalProcessors < 1 || metrics.processAffinitySystemLogicalProcessors > 64)) return false;
  if (metrics.processAffinityAllowedLogicalProcessors !== undefined && (!isSafeInteger(metrics.processAffinityAllowedLogicalProcessors) || metrics.processAffinityAllowedLogicalProcessors < 1 || metrics.processAffinityAllowedLogicalProcessors > (metrics.processAffinitySystemLogicalProcessors ?? 0))) return false;
  if (metrics.chipsetDriverCpuLimitPercent !== undefined && (!isFiniteNumber(metrics.chipsetDriverCpuLimitPercent) ||
      metrics.chipsetDriverCpuLimitPercent < 20 || metrics.chipsetDriverCpuLimitPercent > 100 ||
      !isRecord(value.chipsetDriver) || metrics.chipsetDriverCpuLimitPercent !== value.chipsetDriver.cpuCapacityLimitPercent)) return false;
  if (metrics.displayRefreshHz !== undefined && (!isFiniteNumber(metrics.displayRefreshHz) || metrics.displayRefreshHz < 0 || metrics.displayRefreshHz > 1000)) return false;
  if (metrics.displayCableMaxRefreshHz !== undefined && (!isFiniteNumber(metrics.displayCableMaxRefreshHz) || metrics.displayCableMaxRefreshHz < 0 || metrics.displayCableMaxRefreshHz > 1000)) return false;
  if (metrics.displayDockMaxRefreshHz !== undefined && (!isFiniteNumber(metrics.displayDockMaxRefreshHz) || metrics.displayDockMaxRefreshHz < 0 || metrics.displayDockMaxRefreshHz > 1000)) return false;
  if (metrics.portablePowerLimited !== undefined && typeof metrics.portablePowerLimited !== 'boolean') return false;
  if (metrics.processDeadlockDetected !== undefined && typeof metrics.processDeadlockDetected !== 'boolean') return false;
  if (metrics.processStarvationDetected !== undefined && typeof metrics.processStarvationDetected !== 'boolean') return false;
  if (metrics.blockedProcessCount !== undefined && (!isSafeInteger(metrics.blockedProcessCount) || metrics.blockedProcessCount < 0 || metrics.blockedProcessCount > 64)) return false;
  if (metrics.deadlockCycleLength !== undefined && (!isSafeInteger(metrics.deadlockCycleLength) || metrics.deadlockCycleLength < 0 || metrics.deadlockCycleLength > 64)) return false;
  if (metrics.processForegroundCpuSharePercent !== undefined && (!isFiniteNumber(metrics.processForegroundCpuSharePercent) || metrics.processForegroundCpuSharePercent < 0 || metrics.processForegroundCpuSharePercent > 100)) return false;
  if (metrics.processSchedulerQueueDelayMs !== undefined && (!isFiniteNumber(metrics.processSchedulerQueueDelayMs) || metrics.processSchedulerQueueDelayMs < 0 || metrics.processSchedulerQueueDelayMs > 10_000)) return false;
  if (metrics.batteryManagementCapacityPercent !== undefined && (!isFiniteNumber(metrics.batteryManagementCapacityPercent) || metrics.batteryManagementCapacityPercent < 0 || metrics.batteryManagementCapacityPercent > 100)) return false;
  if (metrics.waterPumpRpm !== undefined && (!isFiniteNumber(metrics.waterPumpRpm) || metrics.waterPumpRpm < 0 || metrics.waterPumpRpm > 10_000)) return false;
  if (metrics.coolantFlowPercent !== undefined && (!isFiniteNumber(metrics.coolantFlowPercent) || metrics.coolantFlowPercent < 0 || metrics.coolantFlowPercent > 100)) return false;
  if (typeof metrics.writeFailure !== 'boolean' ||
      !['就绪', '主板自检失败', '固件检查失败', '未找到启动设备', '驱动未就绪', '启动顺序丢失'].includes(String(metrics.bootStatus))) return false;

  if (value.portablePower !== undefined) {
    const power = value.portablePower;
    if (!isRecord(power) || !['laptop-power-v1', 'laptop-power-v2'].includes(String(power.rulesVersion)) ||
        (power.rulesVersion === 'laptop-power-v2' && value.rulesVersion !== SIMULATION_RULES_VERSION) ||
        !['battery', 'adapter'].includes(String(power.mode)) ||
        !isFiniteNumber(power.batteryCapacityWh) || power.batteryCapacityWh < 10 || power.batteryCapacityWh > 150 ||
        !isFiniteNumber(power.batteryChargePercent) || power.batteryChargePercent < 0 || power.batteryChargePercent > 100 ||
        !isFiniteNumber(power.adapterRatedW) || power.adapterRatedW < 20 || power.adapterRatedW > 500 ||
        !isFiniteNumber(power.platformDemandW) || power.platformDemandW < 10 || power.platformDemandW > 500 ||
        (power.batteryMaxDischargeW !== undefined && (!isFiniteNumber(power.batteryMaxDischargeW) || power.batteryMaxDischargeW < 10 || power.batteryMaxDischargeW > 500)) ||
        (power.dcInputIntegrityPercent !== undefined && (!isFiniteNumber(power.dcInputIntegrityPercent) || power.dcInputIntegrityPercent < 0 || power.dcInputIntegrityPercent > 100)) ||
        (power.minimumRuntimeMinutes !== undefined && (!isFiniteNumber(power.minimumRuntimeMinutes) || power.minimumRuntimeMinutes < 0 || power.minimumRuntimeMinutes > 600)) ||
        !Object.hasOwn(components, 'battery') || !Object.hasOwn(components, 'adapter')) return false;
  }
  if (value.thermalAssembly !== undefined) {
    const assembly = value.thermalAssembly;
    if (!isRecord(assembly) || assembly.rulesVersion !== 'thermal-assembly-v1' ||
        !['fanHealth', 'interfaceEfficiency', 'heatsinkEfficiency'].every((key) =>
          isFiniteNumber(assembly[key]) && assembly[key] >= 0 && assembly[key] <= 100) ||
        (assembly.pumpHealth !== undefined && (!isFiniteNumber(assembly.pumpHealth) || assembly.pumpHealth < 0 || assembly.pumpHealth > 100)) ||
        (assembly.intakeAirflowEfficiency !== undefined && (!isFiniteNumber(assembly.intakeAirflowEfficiency) || assembly.intakeAirflowEfficiency < 0 || assembly.intakeAirflowEfficiency > 100))) return false;
  }
  if (value.fileSystem !== undefined) {
    const fileSystem = value.fileSystem;
    if (!isRecord(fileSystem) || !['filesystem-repair-v1', 'filesystem-repair-v2'].includes(String(fileSystem.rulesVersion)) ||
        !['read-write', 'read-only'].includes(String(fileSystem.mountMode)) ||
        (fileSystem.applicationWriteAllowed !== undefined && typeof fileSystem.applicationWriteAllowed !== 'boolean') ||
        (fileSystem.rulesVersion === 'filesystem-repair-v1' && fileSystem.applicationWriteAllowed !== undefined)) return false;
  }
  if (value.storageLink !== undefined) {
    const link = value.storageLink;
    if (!isRecord(link) || link.rulesVersion !== 'storage-link-v1' || ![1, 2, 4].includes(Number(link.laneCount))) return false;
  }
  if (value.usbStorageLink !== undefined) {
    const link = value.usbStorageLink;
    if (!isRecord(link) || link.rulesVersion !== 'usb-storage-link-v1' || ![35, 300, 1200].includes(Number(link.negotiatedReadMbps))) return false;
  }
  if (value.sataStorageLink !== undefined) {
    const link = value.sataStorageLink;
    if (!isRecord(link) || link.rulesVersion !== 'sata-storage-link-v1' || ![150, 300, 550].includes(Number(link.negotiatedReadMbps))) return false;
  }
  if (value.storageControllerDriver !== undefined) {
    const driver = value.storageControllerDriver;
    if (!isRecord(driver) || driver.rulesVersion !== 'storage-controller-driver-v1' || !['pio-fallback', 'dma-enabled'].includes(String(driver.transferMode))) return false;
  }
  if (value.bootStorageDriver !== undefined) {
    const driver = value.bootStorageDriver;
    if (!isRecord(driver) || driver.rulesVersion !== 'boot-storage-driver-v1' ||
        !['incompatible', 'matched'].includes(String(driver.binding))) return false;
  }
  if (value.storageThermal !== undefined) {
    const thermal = value.storageThermal;
    if (!isRecord(thermal) || thermal.rulesVersion !== 'storage-thermal-v1' ||
        !isFiniteNumber(thermal.heatsinkEfficiencyPercent) || thermal.heatsinkEfficiencyPercent < 0 || thermal.heatsinkEfficiencyPercent > 100) return false;
  }
  if (value.storageMedia !== undefined) {
    const storageComponent = components.storage;
    if (!isRecord(value.storageMedia) || value.storageMedia.rulesVersion !== 'storage-media-v1' ||
        !isRecord(storageComponent) || !isFiniteNumber(storageComponent.health) ||
        Object.keys(value.storageMedia).some((key) => key !== 'rulesVersion') ||
        metrics.storageMediaHealthPercent !== storageComponent.health ||
        metrics.storageMediaRetryPercent !== Math.round((100 - storageComponent.health) * 0.75 * 10) / 10 ||
        metrics.storageMediaReadCapacityMbps !== Math.round((value.profile.storageReadMbps as number) * (1 - metrics.storageMediaRetryPercent / 100) * 10) / 10) return false;
  } else if (metrics.storageMediaHealthPercent !== undefined || metrics.storageMediaRetryPercent !== undefined || metrics.storageMediaReadCapacityMbps !== undefined) return false;
  if (value.gpuPowerConnector !== undefined) {
    const connector = value.gpuPowerConnector;
    if (!isRecord(connector) || connector.rulesVersion !== 'gpu-power-connector-v1' ||
        !isFiniteNumber(connector.integrityPercent) || connector.integrityPercent < 0 || connector.integrityPercent > 100) return false;
  }
  if (value.cpuPowerConnector !== undefined) {
    const connector = value.cpuPowerConnector;
    if (!isRecord(connector) || connector.rulesVersion !== 'cpu-power-connector-v1' ||
        !isFiniteNumber(connector.integrityPercent) || connector.integrityPercent < 0 || connector.integrityPercent > 100) return false;
  }
  if (value.atxMainPowerConnector !== undefined) {
    const connector = value.atxMainPowerConnector;
    if (!isRecord(connector) || connector.rulesVersion !== 'atx-main-power-connector-v1' ||
        !isFiniteNumber(connector.integrityPercent) || connector.integrityPercent < 0 || connector.integrityPercent > 100) return false;
  }
  if (value.memoryTrainingProfile !== undefined) {
    const profile = value.memoryTrainingProfile;
    if (!isRecord(profile) || profile.rulesVersion !== 'memory-training-profile-v1' ||
        !['safe-default', 'unstable-xmp-expo'].includes(String(profile.profile))) return false;
  }
  if (value.graphicsRouting !== undefined) {
    const route = value.graphicsRouting;
    if (!isRecord(route) || route.rulesVersion !== 'graphics-routing-v1' ||
        !['power-saving-integrated', 'high-performance-discrete'].includes(String(route.profile))) return false;
  }
  if (value.gameRuntimeProfile !== undefined) {
    const runtimeProfile = value.gameRuntimeProfile;
    if (!isRecord(runtimeProfile)) return false;
    const fpsLimitFps = runtimeProfile.fpsLimitFps;
    if (value.rulesVersion !== 'pc-world-sim-2' ||
        runtimeProfile.rulesVersion !== 'game-runtime-profile-v1' ||
        Object.keys(runtimeProfile).some((key) => !['rulesVersion', 'fpsLimitFps'].includes(key)) ||
        ![null, 30, 60, 90, 120, 144, 240].includes(fpsLimitFps as number | null) ||
        (fpsLimitFps !== null && (!isFiniteNumber(metrics.fps) || metrics.fps > Number(fpsLimitFps)))) return false;
  }
  if (value.gpuPcieLink !== undefined) {
    const link = value.gpuPcieLink;
    if (!isRecord(link) || link.rulesVersion !== 'gpu-pcie-link-v1' || ![3, 4].includes(Number(link.generation)) ||
        ![1, 4, 8, 16].includes(Number(link.laneCount)) || !isFiniteNumber(link.transferDemandGbps) ||
        link.transferDemandGbps <= 0 || link.transferDemandGbps > 512) return false;
  }
  if (value.memoryChannelLink !== undefined) {
    const link = value.memoryChannelLink;
    if (!isRecord(link) || link.rulesVersion !== 'memory-channel-v1' || ![1, 2].includes(Number(link.activeChannels)) ||
        !isFiniteNumber(link.bandwidthPerChannelGbps) || link.bandwidthPerChannelGbps <= 0 || link.bandwidthPerChannelGbps > 256 ||
        !isFiniteNumber(link.transferDemandGbps) || link.transferDemandGbps <= 0 || link.transferDemandGbps > 1024) return false;
  }
  if (value.heatPipe !== undefined) {
    const heatPipe = value.heatPipe;
    if (!isRecord(heatPipe) || heatPipe.rulesVersion !== 'heatpipe-transfer-v1' ||
        !isFiniteNumber(heatPipe.efficiencyPercent) || heatPipe.efficiencyPercent < 0 || heatPipe.efficiencyPercent > 100) return false;
  }
  if (value.networkStack !== undefined) {
    const stack = value.networkStack;
    if (!isRecord(stack) || stack.rulesVersion !== 'network-stack-v1' || typeof stack.resolverConfigured !== 'boolean' ||
        (stack.gameServiceAllowed !== undefined && typeof stack.gameServiceAllowed !== 'boolean')) return false;
  }
  if (value.networkDriver !== undefined) {
    const driver = value.networkDriver;
    if (!isRecord(driver) || driver.rulesVersion !== 'network-driver-v1' ||
        !['legacy-polling', 'native-offload'].includes(String(driver.profile))) return false;
  }
  if (value.operatingSystemUpdate !== undefined) {
    const update = value.operatingSystemUpdate;
    if (!isRecord(update) || update.rulesVersion !== 'os-update-v1' ||
        !['regressed', 'rolled-back'].includes(String(update.status)) ||
        !isFiniteNumber(update.cpuPerformanceLimitPercent) || update.cpuPerformanceLimitPercent < 10 || update.cpuPerformanceLimitPercent > 100 ||
        (update.status === 'regressed' && update.cpuPerformanceLimitPercent >= 100) ||
        (update.status === 'rolled-back' && update.cpuPerformanceLimitPercent !== 100)) return false;
  }
  if (value.processAffinity !== undefined) {
    const affinity = value.processAffinity;
    if (!isRecord(affinity) || affinity.rulesVersion !== 'process-affinity-v1' ||
        !isSafeInteger(affinity.systemLogicalProcessors) || affinity.systemLogicalProcessors < 1 || affinity.systemLogicalProcessors > 64 ||
        !isSafeInteger(affinity.allowedLogicalProcessors) || affinity.allowedLogicalProcessors < 1 ||
        affinity.allowedLogicalProcessors > affinity.systemLogicalProcessors) return false;
  }
  if (value.processWaitGraph !== undefined) {
    const graph = value.processWaitGraph;
    if (!isRecord(graph) || graph.rulesVersion !== 'process-wait-graph-v1' || typeof graph.cycleDetected !== 'boolean' ||
        !isSafeInteger(graph.blockedProcessCount) || graph.blockedProcessCount < 0 || graph.blockedProcessCount > 64 ||
        !isSafeInteger(graph.cycleLength) || graph.cycleLength < 0 || graph.cycleLength > 64 ||
        (graph.cycleDetected && (graph.cycleLength < 2 || graph.blockedProcessCount < graph.cycleLength)) ||
        (!graph.cycleDetected && graph.cycleLength !== 0) ||
        metrics.processDeadlockDetected !== graph.cycleDetected ||
        metrics.blockedProcessCount !== graph.blockedProcessCount ||
        metrics.deadlockCycleLength !== graph.cycleLength) return false;
  } else if (metrics.processDeadlockDetected !== undefined || metrics.blockedProcessCount !== undefined || metrics.deadlockCycleLength !== undefined) return false;
  if (value.processScheduler !== undefined) {
    const scheduler = value.processScheduler;
    if (!isRecord(scheduler) || scheduler.rulesVersion !== 'process-scheduler-v1' ||
        !['high', 'normal'].includes(String(scheduler.backgroundPriority))) return false;
    const starved = scheduler.backgroundPriority === 'high';
    const share = starved ? 18 : 72;
    const wait = starved ? 480 : 18;
    if (metrics.processStarvationDetected !== starved ||
        metrics.processForegroundCpuSharePercent !== share || metrics.processSchedulerQueueDelayMs !== wait) return false;
  } else if (metrics.processStarvationDetected !== undefined || metrics.processForegroundCpuSharePercent !== undefined ||
      metrics.processSchedulerQueueDelayMs !== undefined) return false;
  if (value.chipsetDriver !== undefined) {
    const driver = value.chipsetDriver;
    if (!isRecord(driver) || driver.rulesVersion !== 'chipset-driver-v1' ||
        !['compatibility-fallback', 'oem-balanced'].includes(String(driver.profile)) ||
        !isFiniteNumber(driver.cpuCapacityLimitPercent) || driver.cpuCapacityLimitPercent < 20 || driver.cpuCapacityLimitPercent > 100 ||
        (driver.profile === 'compatibility-fallback' && driver.cpuCapacityLimitPercent >= 100) ||
        (driver.profile === 'oem-balanced' && driver.cpuCapacityLimitPercent !== 100)) return false;
  }
  if (value.cpuCache !== undefined) {
    const cache = value.cpuCache;
    if (!isRecord(cache) || !['cpu-cache-v1', 'cpu-cache-v2'].includes(String(cache.rulesVersion)) || typeof cache.enabled !== 'boolean' ||
        !isFiniteNumber(cache.cacheCapacityMb) || cache.cacheCapacityMb < 1 || cache.cacheCapacityMb > 64 || !Number.isInteger(cache.cacheCapacityMb) ||
        !isFiniteNumber(cache.workingSetMb) || cache.workingSetMb < 16 || cache.workingSetMb > 4096 || !Number.isInteger(cache.workingSetMb) ||
        !['repeated', 'sequential', 'random'].includes(String(cache.accessPattern))) return false;
    const expected = calculateCpuCacheMetrics(cache as CpuCacheState);
    if (!isFiniteNumber(metrics.cpuCacheHitRatePercent) || Math.abs(metrics.cpuCacheHitRatePercent - (expected.cpuCacheHitRatePercent ?? 0)) > 0.05 ||
        !isFiniteNumber(metrics.cpuCacheAverageAccessNs) || Math.abs(metrics.cpuCacheAverageAccessNs - (expected.cpuCacheAverageAccessNs ?? 0)) > 0.05 ||
        !isFiniteNumber(metrics.cpuCacheEffectiveCapacityPercent) || Math.abs(metrics.cpuCacheEffectiveCapacityPercent - (expected.cpuCacheEffectiveCapacityPercent ?? 0)) > 0.05) return false;
  } else if (metrics.cpuCacheHitRatePercent !== undefined || metrics.cpuCacheAverageAccessNs !== undefined ||
      metrics.cpuCacheEffectiveCapacityPercent !== undefined) return false;
  if (value.softwareService !== undefined) {
    const service = value.softwareService;
    if (!isRecord(service) || service.rulesVersion !== 'software-service-v1' ||
        !['running', 'disabled'].includes(String(service.status)) ||
        !isFiniteNumber(service.cpuDemand) || service.cpuDemand < 0 || service.cpuDemand > 100 ||
        !isFiniteNumber(service.memoryFootprintGb) || service.memoryFootprintGb < 0 || service.memoryFootprintGb > 32) return false;
  }
  if (value.pagingFile !== undefined) {
    const pagingFile = value.pagingFile;
    if (!isRecord(pagingFile) || pagingFile.rulesVersion !== 'paging-file-v1' ||
        !['custom', 'system-managed'].includes(String(pagingFile.mode)) ||
        !isFiniteNumber(pagingFile.capacityGb) || pagingFile.capacityGb < 0 || pagingFile.capacityGb > 256 ||
        !isFiniteNumber(pagingFile.commitChargeGb) || pagingFile.commitChargeGb < 0 || pagingFile.commitChargeGb > 512) return false;
    const memoryCapacityGb = (value.profile as Record<string, number>).memoryCapacityGb *
      ((components.memory as Record<string, number>).health / 100);
    const commitLimitGb = memoryCapacityGb + pagingFile.capacityGb;
    const launchBlocked = pagingFile.commitChargeGb > commitLimitGb;
    if (!isFiniteNumber(metrics.memoryCommitChargeGb) || Math.abs(metrics.memoryCommitChargeGb - pagingFile.commitChargeGb) > 0.05 ||
        !isFiniteNumber(metrics.memoryCommitLimitGb) || Math.abs(metrics.memoryCommitLimitGb - commitLimitGb) > 0.05 ||
        !isFiniteNumber(metrics.memoryCommitPercent) || Math.abs(metrics.memoryCommitPercent - pagingFile.commitChargeGb / Math.max(commitLimitGb, 0.001) * 100) > 0.2 ||
        metrics.applicationLaunchBlocked !== launchBlocked) return false;
  } else if (metrics.memoryCommitChargeGb !== undefined || metrics.memoryCommitLimitGb !== undefined ||
      metrics.memoryCommitPercent !== undefined || metrics.applicationLaunchBlocked !== undefined) return false;
  if (value.motherboardPower !== undefined) {
    const power = value.motherboardPower;
    if (!isRecord(power) || power.rulesVersion !== 'motherboard-power-v1' ||
        !isFiniteNumber(power.vrmCoolingEfficiency) || power.vrmCoolingEfficiency < 0 || power.vrmCoolingEfficiency > 100) return false;
  }
  if (value.gpuVrmThermal !== undefined) {
    const thermal = value.gpuVrmThermal;
    if (!isRecord(thermal) || thermal.rulesVersion !== 'gpu-vrm-thermal-v1' ||
        !isFiniteNumber(thermal.coolingEfficiencyPercent) || thermal.coolingEfficiencyPercent < 0 || thermal.coolingEfficiencyPercent > 100) return false;
  }
  if (value.gpuMemoryThermal !== undefined) {
    const thermal = value.gpuMemoryThermal;
    if (!isRecord(thermal) || thermal.rulesVersion !== 'gpu-memory-thermal-v1' ||
        !isFiniteNumber(thermal.coolingEfficiencyPercent) || thermal.coolingEfficiencyPercent < 0 || thermal.coolingEfficiencyPercent > 100) return false;
  }
  if (value.cmosBattery !== undefined) {
    const battery = value.cmosBattery;
    if (!isRecord(battery) || battery.rulesVersion !== 'cmos-battery-v1' ||
        !isFiniteNumber(battery.healthPercent) || battery.healthPercent < 0 || battery.healthPercent > 100 ||
        typeof battery.bootOrderConfigured !== 'boolean') return false;
  }
  if (value.networkLink !== undefined) {
    const link = value.networkLink;
    if (!isRecord(link) || link.rulesVersion !== 'network-link-v1' ||
        !isFiniteNumber(link.cableIntegrityPercent) || link.cableIntegrityPercent < 0 || link.cableIntegrityPercent > 100 ||
        ![10, 100, 1000].includes(Number(link.negotiatedSpeedMbps))) return false;
  }
  if (value.wifiLink !== undefined) {
    const link = value.wifiLink;
    if (!isRecord(link) || link.rulesVersion !== 'wifi-link-v1' ||
        !isFiniteNumber(link.antennaIntegrityPercent) || link.antennaIntegrityPercent < 0 || link.antennaIntegrityPercent > 100) return false;
  }
  if (value.displayLink !== undefined) {
    const link = value.displayLink;
    if (!isRecord(link) || link.rulesVersion !== 'display-link-v1' ||
        ![60, 75, 120, 144, 165, 240, 360].includes(Number(link.cableMaxRefreshHz)) ||
        (link.dockMaxRefreshHz !== undefined && ![60, 75, 120, 144, 165, 240, 360].includes(Number(link.dockMaxRefreshHz)))) return false;
  }
  if (value.usbPdLink !== undefined) {
    const link = value.usbPdLink;
    if (!isRecord(link) || link.rulesVersion !== 'usb-pd-link-v1' ||
        !['sourcePowerW', 'cableRatedPowerW', 'negotiatedPowerW'].every((key) =>
          isFiniteNumber(link[key]) && Number(link[key]) >= 5 && Number(link[key]) <= 240) ||
        Number(link.negotiatedPowerW) > Math.min(Number(link.sourcePowerW), Number(link.cableRatedPowerW)) ||
        !Object.hasOwn(components, 'usbPdController') || value.portablePower === undefined) return false;
  }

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
  let cpuCache: AdventureMission['cpuCache'];
  if (value.cpuCache !== undefined) {
    const source = value.cpuCache;
    if (!isRecord(source) || Object.keys(source).length !== 4 ||
        !['rulesVersion', 'cacheCapacityMb', 'workingSetMb', 'accessPattern'].every((key) => Object.hasOwn(source, key)) ||
        source.rulesVersion !== 'cpu-cache-v2' ||
        !isSafeInteger(source.cacheCapacityMb) || source.cacheCapacityMb < 1 || source.cacheCapacityMb > 64 ||
        !isSafeInteger(source.workingSetMb) || source.workingSetMb < 16 || source.workingSetMb > 4096 ||
        !['repeated', 'sequential', 'random'].includes(String(source.accessPattern)) ||
        missionId !== 'cpu' || value.component !== 'cpu' || value.expected !== 'CPU' || value.faultAmount !== 0 || value.workload !== 'game-1080p' ||
        !Array.isArray(value.scanRoute) || !value.scanRoute.includes('cpu') || !value.scanRoute.includes('memory')) return null;
    cpuCache = {
      rulesVersion: 'cpu-cache-v2',
      cacheCapacityMb: source.cacheCapacityMb,
      workingSetMb: source.workingSetMb,
      accessPattern: source.accessPattern as CpuCacheAccessPattern,
    };
  }
  let virtualMemory: AdventureMission['virtualMemory'];
  if (value.virtualMemory !== undefined) {
    const source = value.virtualMemory;
    if (!isRecord(source)) return null;
    const { physicalMemoryGb, pagingFileCapacityGb, commitChargeGb, fieldPatchCapacityGb, recoveredCapacityGb } = source;
    if (!isFiniteNumber(physicalMemoryGb) || !isFiniteNumber(pagingFileCapacityGb) || !isFiniteNumber(commitChargeGb) ||
        !isFiniteNumber(fieldPatchCapacityGb) || !isFiniteNumber(recoveredCapacityGb) ||
        physicalMemoryGb < 4 || physicalMemoryGb > 128 ||
        pagingFileCapacityGb < 0 || pagingFileCapacityGb > 256 ||
        commitChargeGb < 1 || commitChargeGb > 512 ||
        fieldPatchCapacityGb < 0 || fieldPatchCapacityGb > 256 ||
        recoveredCapacityGb < fieldPatchCapacityGb || recoveredCapacityGb > 256 ||
        commitChargeGb <= physicalMemoryGb + pagingFileCapacityGb ||
        commitChargeGb >= physicalMemoryGb + fieldPatchCapacityGb ||
        missionId !== 'operatingSystem' || value.component !== 'operatingSystem' || value.expected !== '操作系统' || value.faultAmount !== 0 || value.workload !== 'game-1080p') return null;
    virtualMemory = {
      physicalMemoryGb,
      pagingFileCapacityGb,
      commitChargeGb,
      fieldPatchCapacityGb,
      recoveredCapacityGb,
    };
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
    ...(cpuCache === undefined ? {} : { cpuCache }),
    ...(virtualMemory === undefined ? {} : { virtualMemory }),
  };
}

export function normalizeSimulationCommand(value: unknown): SimulationCommand | null {
  // Persisted commands must satisfy the same exact-key and range checks as
  // commands applied by the simulator. Never silently strip injected fields.
  if (!parseSimulationCommand(value)) return null;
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
    case 'set-cpu-cache': {
      const cacheKeys = ['type', 'enabled', 'cacheCapacityMb', 'workingSetMb', 'accessPattern'];
      const hasRuleVersion = value.rulesVersion !== undefined;
      return Object.keys(value).length === (hasRuleVersion ? 6 : 5) &&
          [...cacheKeys, ...(hasRuleVersion ? ['rulesVersion'] : [])].every((key) => Object.hasOwn(value, key)) &&
          (!hasRuleVersion || value.rulesVersion === 'cpu-cache-v1' || value.rulesVersion === 'cpu-cache-v2') &&
          typeof value.enabled === 'boolean' && isFiniteNumber(value.cacheCapacityMb) && Number.isInteger(value.cacheCapacityMb) &&
          value.cacheCapacityMb >= 1 && value.cacheCapacityMb <= 64 && isFiniteNumber(value.workingSetMb) && Number.isInteger(value.workingSetMb) &&
          value.workingSetMb >= 16 && value.workingSetMb <= 4096 && ['repeated', 'sequential', 'random'].includes(String(value.accessPattern))
        ? { type: value.type, enabled: value.enabled, cacheCapacityMb: value.cacheCapacityMb, workingSetMb: value.workingSetMb,
            accessPattern: value.accessPattern as CpuCacheState['accessPattern'], ...(hasRuleVersion ? { rulesVersion: value.rulesVersion as CpuCacheState['rulesVersion'] } : {}) }
        : null;
    }
    case 'set-process-scheduler':
      return Object.keys(value).length === 2 && Object.hasOwn(value, 'backgroundPriority') &&
          (value.backgroundPriority === 'high' || value.backgroundPriority === 'normal')
        ? { type: value.type, backgroundPriority: value.backgroundPriority }
        : null;
    case 'set-paging-file':
      return (value.mode === 'custom' || value.mode === 'system-managed') && isFiniteNumber(value.capacityGb) && value.capacityGb >= 0 && value.capacityGb <= 256
        ? { type: value.type, mode: value.mode, capacityGb: value.capacityGb }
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
        raw.rulesVersion !== undefined && (typeof raw.rulesVersion !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]{2,99}$/.test(raw.rulesVersion)) ||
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
      const command = normalizeSimulationCommand(item.command);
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
      ...(typeof raw.rulesVersion === 'string' ? { rulesVersion: raw.rulesVersion } : {}),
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
