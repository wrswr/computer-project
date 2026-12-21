import type { ClinicComponentId, ComponentCondition, GameCase } from './types';
import type { SimulationMetrics } from '../simulation/engine';
import { MAX_CLINIC_RECORDS } from './clinic-record-limits';
export { CLINIC_RECORDS_PER_CASE, MAX_CLINIC_RECORDS } from './clinic-record-limits';

export const CLINIC_RECORD_VERSION = 1 as const;

export type ClinicRecordedPart = {
  id: ClinicComponentId;
  condition: ComponentCondition;
  role: string;
  beforeReading: string;
  afterReading: string;
  explanation: string;
};

export type ClinicCaseRecord = {
  version: typeof CLINIC_RECORD_VERSION;
  id: string;
  caseId: string;
  /** Immutable content release used to generate this report; absent on legacy records. */
  contentVersion?: string;
  seed: number;
  completedAt: number;
  score: number;
  wrongGuesses: number;
  parts: ClinicRecordedPart[];
  causeChain: { initial: string[]; repaired: string[] };
  metrics: { before: SimulationMetrics; after: SimulationMetrics };
  repair: {
    title: string;
    detail: string;
    confirmation: string;
    installedPart?: { id: string; name: string; summary: string };
  };
  completionMessage: string;
};

const componentIds = new Set<ClinicComponentId>([
  'cooling', 'cpu', 'gpu', 'gpuVrm', 'gpuMemory', 'memory', 'storage', 'psu', 'motherboard', 'case', 'network', 'networkCable', 'networkDriver', 'wifiAntenna', 'storageLink', 'storageHeatsink', 'gpuPcieSlot', 'dimmChannel', 'radiatorFins', 'dustFilter', 'heatPipe', 'usbCable', 'usbPdCable', 'usbPdController', 'sataCable', 'gpuPowerCable', 'cpuPowerCable', 'atxPowerCable', 'dcJack', 'display', 'displayCable', 'displayPanelCable', 'displayDock', 'battery', 'batteryManagement', 'waterPump', 'cmosBattery', 'adapter', 'firmware', 'operatingSystem', 'driver', 'fan',
]);
const componentConditions = new Set<ComponentCondition>(['root', 'complication', 'normal']);
const numericMetricKeys = [
  'fps', 'cpuUtilization', 'cpuTemperature', 'cpuThrottle', 'gpuUtilization', 'memoryUtilization',
  'vramUtilization', 'gpuMemoryOverflowGb', 'storageActivity', 'storageFreeSpaceGb', 'gpuPowerLimit',
  'networkLatencyMs', 'packetLossPercent', 'systemPowerW', 'powerHeadroomW', 'stabilityScore',
] as const;
const portableNumericMetricKeys = [
  'batteryRuntimeMinutes', 'batteryChargePercent', 'batteryManagementCapacityPercent', 'adapterAvailablePowerW', 'dcInputAvailablePowerW', 'dcInputIntegrityPercent', 'portablePowerDemandW', 'portablePowerRatio',
  'fanRpm', 'vrmTemperatureC', 'vrmPowerLimitPercent', 'cmosBatteryVoltageV', 'networkLinkSpeedMbps', 'networkLinkErrorsPercent',
  'wifiSignalDbm', 'wifiNegotiatedSpeedMbps',
  'storageLinkMaxReadMbps',
  'gpuPcieLinkCapacityGbps', 'gpuPcieTransferDemandGbps', 'gpuPcieLinkUtilizationPercent', 'gpuPcieGeneration', 'gpuPcieLaneCount',
  'heatPipeTransferEfficiencyPercent',
  'memoryChannelCount', 'memoryBandwidthCapacityGbps', 'memoryBandwidthDemandGbps', 'memoryBandwidthUtilizationPercent',
  'heatsinkEfficiencyPercent',
  'intakeAirflowEfficiencyPercent',
  'usbStorageLinkMaxReadMbps', 'sataStorageLinkMaxReadMbps', 'storageDriverReadCapacityMbps',
  'storageControllerTemperatureC', 'storageThermalThrottlePercent', 'storageHeatsinkEfficiencyPercent', 'storageThermallyLimitedReadMbps',
  'storageMediaHealthPercent', 'storageMediaRetryPercent', 'storageMediaReadCapacityMbps',
  'gpuPowerConnectorIntegrityPercent', 'cpuPowerConnectorIntegrityPercent', 'atxMainPowerIntegrityPercent', 'usbPdCableRatedPowerW', 'usbPdNegotiatedPowerW',
  'networkDriverCapacityPercent',
  'chipsetDriverCpuLimitPercent',
  'memoryCommitChargeGb', 'memoryCommitLimitGb', 'memoryCommitPercent',
  'dnsResolutionMs',
  'processAffinityAllowedLogicalProcessors', 'processAffinitySystemLogicalProcessors',
  'processForegroundCpuSharePercent', 'processSchedulerQueueDelayMs',
  'osCpuPerformanceLimitPercent',
  'blockedProcessCount', 'deadlockCycleLength',
  'displayRefreshHz', 'displayCableMaxRefreshHz', 'displayDockMaxRefreshHz', 'waterPumpRpm', 'coolantFlowPercent',
  'gpuRenderFps', 'gpuVrmTemperatureC', 'gpuVrmPowerLimitPercent', 'gpuVrmCoolingEfficiencyPercent', 'gpuMemoryTemperatureC', 'gpuMemoryRetryPercent', 'gpuMemoryStallPercent', 'gpuMemoryCoolingEfficiencyPercent',
] as const;
const bootStatuses = new Set(['就绪', '主板自检失败', '固件检查失败', '未找到启动设备', '驱动未就绪', '启动顺序丢失', 'POST 未通过', 'POST 通过']);

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function boundedText(value: unknown, maxLength: number): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= maxLength;
}

function normalizeMetrics(value: unknown): SimulationMetrics | null {
  if (!isRecord(value) || typeof value.writeFailure !== 'boolean' || !bootStatuses.has(String(value.bootStatus))) return null;
  const metrics = {} as SimulationMetrics;
  for (const key of numericMetricKeys) {
    const metric = value[key];
    if (typeof metric !== 'number' || !Number.isFinite(metric) || Math.abs(metric) > 1_000_000) return null;
    metrics[key] = metric;
  }
  metrics.writeFailure = value.writeFailure;
  metrics.bootStatus = value.bootStatus as SimulationMetrics['bootStatus'];
  for (const key of portableNumericMetricKeys) {
    if (value[key] !== undefined) {
      if (typeof value[key] !== 'number' || !Number.isFinite(value[key]) || Math.abs(value[key] as number) > 1_000_000) return null;
      metrics[key] = value[key] as never;
    }
  }
  if (metrics.gpuPowerConnectorIntegrityPercent !== undefined &&
      (metrics.gpuPowerConnectorIntegrityPercent < 0 || metrics.gpuPowerConnectorIntegrityPercent > 100)) return null;
  if (metrics.cpuPowerConnectorIntegrityPercent !== undefined &&
      (metrics.cpuPowerConnectorIntegrityPercent < 0 || metrics.cpuPowerConnectorIntegrityPercent > 100)) return null;
  if (metrics.atxMainPowerIntegrityPercent !== undefined &&
      (metrics.atxMainPowerIntegrityPercent < 0 || metrics.atxMainPowerIntegrityPercent > 100)) return null;
  if (metrics.gpuVrmTemperatureC !== undefined && (metrics.gpuVrmTemperatureC < 0 || metrics.gpuVrmTemperatureC > 200)) return null;
  if (metrics.gpuVrmPowerLimitPercent !== undefined && (metrics.gpuVrmPowerLimitPercent < 0 || metrics.gpuVrmPowerLimitPercent > 100)) return null;
  if (metrics.gpuVrmCoolingEfficiencyPercent !== undefined && (metrics.gpuVrmCoolingEfficiencyPercent < 0 || metrics.gpuVrmCoolingEfficiencyPercent > 100)) return null;
  if (metrics.gpuMemoryTemperatureC !== undefined && (metrics.gpuMemoryTemperatureC < 0 || metrics.gpuMemoryTemperatureC > 200)) return null;
  if (metrics.gpuMemoryRetryPercent !== undefined && (metrics.gpuMemoryRetryPercent < 0 || metrics.gpuMemoryRetryPercent > 100)) return null;
  if (metrics.gpuMemoryStallPercent !== undefined && (metrics.gpuMemoryStallPercent < 0 || metrics.gpuMemoryStallPercent > 100)) return null;
  if (metrics.gpuMemoryCoolingEfficiencyPercent !== undefined && (metrics.gpuMemoryCoolingEfficiencyPercent < 0 || metrics.gpuMemoryCoolingEfficiencyPercent > 100)) return null;
  if (metrics.storageMediaHealthPercent !== undefined && (metrics.storageMediaHealthPercent < 0 || metrics.storageMediaHealthPercent > 100)) return null;
  if (metrics.storageMediaRetryPercent !== undefined && (metrics.storageMediaRetryPercent < 0 || metrics.storageMediaRetryPercent > 75)) return null;
  if (metrics.storageMediaReadCapacityMbps !== undefined && (metrics.storageMediaReadCapacityMbps < 0 || metrics.storageMediaReadCapacityMbps > 100_000)) return null;
  if (metrics.chipsetDriverCpuLimitPercent !== undefined && (metrics.chipsetDriverCpuLimitPercent < 20 || metrics.chipsetDriverCpuLimitPercent > 100)) return null;
  if (metrics.gpuPcieGeneration !== undefined && ![3, 4].includes(metrics.gpuPcieGeneration)) return null;
  if (metrics.gpuPcieLaneCount !== undefined && ![1, 4, 8, 16].includes(metrics.gpuPcieLaneCount)) return null;
  if (metrics.memoryChannelCount !== undefined && ![1, 2].includes(metrics.memoryChannelCount)) return null;
  if (metrics.memoryBandwidthCapacityGbps !== undefined && (metrics.memoryBandwidthCapacityGbps < 0 || metrics.memoryBandwidthCapacityGbps > 1024)) return null;
  if (metrics.memoryBandwidthDemandGbps !== undefined && (metrics.memoryBandwidthDemandGbps < 0 || metrics.memoryBandwidthDemandGbps > 1024)) return null;
  if (metrics.memoryBandwidthUtilizationPercent !== undefined && (metrics.memoryBandwidthUtilizationPercent < 0 || metrics.memoryBandwidthUtilizationPercent > 100_000)) return null;
  if (metrics.heatsinkEfficiencyPercent !== undefined && (metrics.heatsinkEfficiencyPercent < 0 || metrics.heatsinkEfficiencyPercent > 100)) return null;
  if (metrics.intakeAirflowEfficiencyPercent !== undefined && (metrics.intakeAirflowEfficiencyPercent < 0 || metrics.intakeAirflowEfficiencyPercent > 100)) return null;
  if (metrics.batteryManagementCapacityPercent !== undefined &&
      (metrics.batteryManagementCapacityPercent < 0 || metrics.batteryManagementCapacityPercent > 100)) return null;
  if (metrics.coolantFlowPercent !== undefined && (metrics.coolantFlowPercent < 0 || metrics.coolantFlowPercent > 100)) return null;
  if (metrics.networkDriverCapacityPercent !== undefined &&
      (metrics.networkDriverCapacityPercent < 0 || metrics.networkDriverCapacityPercent > 100)) return null;
  if (metrics.processAffinitySystemLogicalProcessors !== undefined &&
      (!Number.isSafeInteger(metrics.processAffinitySystemLogicalProcessors) || metrics.processAffinitySystemLogicalProcessors < 1 || metrics.processAffinitySystemLogicalProcessors > 64)) return null;
  if (metrics.processAffinityAllowedLogicalProcessors !== undefined &&
      (!Number.isSafeInteger(metrics.processAffinityAllowedLogicalProcessors) || metrics.processAffinityAllowedLogicalProcessors < 1 ||
       metrics.processAffinityAllowedLogicalProcessors > (metrics.processAffinitySystemLogicalProcessors ?? 0))) return null;
  if (metrics.memoryCommitChargeGb !== undefined && (metrics.memoryCommitChargeGb < 0 || metrics.memoryCommitChargeGb > 512)) return null;
  if (metrics.memoryCommitLimitGb !== undefined && (metrics.memoryCommitLimitGb < 0 || metrics.memoryCommitLimitGb > 512)) return null;
  if (metrics.memoryCommitPercent !== undefined && (metrics.memoryCommitPercent < 0 || metrics.memoryCommitPercent > 100_000)) return null;
  if (metrics.blockedProcessCount !== undefined &&
      (!Number.isSafeInteger(metrics.blockedProcessCount) || metrics.blockedProcessCount < 0 || metrics.blockedProcessCount > 64)) return null;
  if (metrics.deadlockCycleLength !== undefined &&
      (!Number.isSafeInteger(metrics.deadlockCycleLength) || metrics.deadlockCycleLength < 0 || metrics.deadlockCycleLength > 64)) return null;
  if (metrics.processForegroundCpuSharePercent !== undefined &&
      (metrics.processForegroundCpuSharePercent < 0 || metrics.processForegroundCpuSharePercent > 100)) return null;
  if (metrics.processSchedulerQueueDelayMs !== undefined &&
      (metrics.processSchedulerQueueDelayMs < 0 || metrics.processSchedulerQueueDelayMs > 10_000)) return null;
  if (metrics.usbPdCableRatedPowerW !== undefined &&
      (metrics.usbPdCableRatedPowerW < 0 || metrics.usbPdCableRatedPowerW > 240)) return null;
  if (metrics.usbPdNegotiatedPowerW !== undefined &&
      (metrics.usbPdNegotiatedPowerW < 0 || metrics.usbPdNegotiatedPowerW > 240)) return null;
  if (value.portablePowerLimited !== undefined) {
    if (typeof value.portablePowerLimited !== 'boolean') return null;
    metrics.portablePowerLimited = value.portablePowerLimited;
  }
  if (value.firmwareSettingsRetained !== undefined) {
    if (typeof value.firmwareSettingsRetained !== 'boolean') return null;
    metrics.firmwareSettingsRetained = value.firmwareSettingsRetained;
  }
  if (value.networkServerReachable !== undefined) {
    if (typeof value.networkServerReachable !== 'boolean') return null;
    metrics.networkServerReachable = value.networkServerReachable;
  }
  if (value.networkPolicyAllowsGameService !== undefined) {
    if (typeof value.networkPolicyAllowsGameService !== 'boolean') return null;
    metrics.networkPolicyAllowsGameService = value.networkPolicyAllowsGameService;
  }
  if (value.storageDriverDmaEnabled !== undefined) {
    if (typeof value.storageDriverDmaEnabled !== 'boolean') return null;
    metrics.storageDriverDmaEnabled = value.storageDriverDmaEnabled;
  }
  if (value.applicationWriteAllowed !== undefined) {
    if (typeof value.applicationWriteAllowed !== 'boolean') return null;
    metrics.applicationWriteAllowed = value.applicationWriteAllowed;
  }
  if (value.applicationLaunchBlocked !== undefined) {
    if (typeof value.applicationLaunchBlocked !== 'boolean') return null;
    metrics.applicationLaunchBlocked = value.applicationLaunchBlocked;
  }
  if (value.processDeadlockDetected !== undefined) {
    if (typeof value.processDeadlockDetected !== 'boolean') return null;
    metrics.processDeadlockDetected = value.processDeadlockDetected;
  }
  if (value.processStarvationDetected !== undefined) {
    if (typeof value.processStarvationDetected !== 'boolean') return null;
    metrics.processStarvationDetected = value.processStarvationDetected;
  }
  const deadlockFields = [metrics.processDeadlockDetected, metrics.blockedProcessCount, metrics.deadlockCycleLength];
  if (deadlockFields.some((field) => field !== undefined) &&
      (deadlockFields.some((field) => field === undefined) ||
       metrics.processDeadlockDetected !== (metrics.deadlockCycleLength! > 0) ||
       metrics.processDeadlockDetected !== (metrics.blockedProcessCount! > 0) ||
       metrics.deadlockCycleLength! > metrics.blockedProcessCount!)) return null;
  const schedulerFields = [metrics.processStarvationDetected, metrics.processForegroundCpuSharePercent];
  if (schedulerFields.some((field) => field !== undefined) &&
      (schedulerFields.some((field) => field === undefined) ||
       metrics.processForegroundCpuSharePercent !== (metrics.processStarvationDetected ? 18 : 72) ||
       metrics.processSchedulerQueueDelayMs !== (metrics.processStarvationDetected ? 480 : 18))) return null;
  return metrics;
}

function normalizeLines(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length < 1 || value.length > 24) return null;
  if (!value.every((line) => boundedText(line, 240))) return null;
  return value as string[];
}

export function normalizeClinicCaseRecord(value: unknown): ClinicCaseRecord | null {
  if (!isRecord(value) || value.version !== CLINIC_RECORD_VERSION) return null;
  if (!boundedText(value.id, 160) || !/^PC-\d{3}$/.test(String(value.caseId))) return null;
  if (value.contentVersion !== undefined &&
      (typeof value.contentVersion !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]{2,99}$/.test(value.contentVersion))) return null;
  if (!Number.isInteger(value.seed) || typeof value.seed !== 'number' || !Number.isInteger(value.completedAt) || typeof value.completedAt !== 'number') return null;
  if (typeof value.score !== 'number' || !Number.isInteger(value.score) || value.score < 0 || value.score > 100) return null;
  if (typeof value.wrongGuesses !== 'number' || !Number.isInteger(value.wrongGuesses) || value.wrongGuesses < 0 || value.wrongGuesses > 100) return null;
  if (!Array.isArray(value.parts) || value.parts.length < 1 || value.parts.length > componentIds.size) return null;

  const parts: ClinicRecordedPart[] = [];
  const seenComponents = new Set<ClinicComponentId>();
  for (const candidate of value.parts) {
    if (!isRecord(candidate) || !componentIds.has(candidate.id as ClinicComponentId) || seenComponents.has(candidate.id as ClinicComponentId)) return null;
    if (!componentConditions.has(candidate.condition as ComponentCondition)) return null;
    if (!boundedText(candidate.role, 240) || !boundedText(candidate.beforeReading, 240) || !boundedText(candidate.afterReading, 240) || !boundedText(candidate.explanation, 400)) return null;
    const id = candidate.id as ClinicComponentId;
    seenComponents.add(id);
    parts.push({
      id,
      condition: candidate.condition as ComponentCondition,
      role: candidate.role,
      beforeReading: candidate.beforeReading,
      afterReading: candidate.afterReading,
      explanation: candidate.explanation,
    });
  }

  if (!isRecord(value.causeChain)) return null;
  const initialChain = normalizeLines(value.causeChain.initial);
  const repairedChain = normalizeLines(value.causeChain.repaired);
  if (!initialChain || !repairedChain || !isRecord(value.metrics)) return null;
  const before = normalizeMetrics(value.metrics.before);
  const after = normalizeMetrics(value.metrics.after);
  if (!before || !after || !isRecord(value.repair)) return null;
  if (!boundedText(value.repair.title, 160) || !boundedText(value.repair.detail, 400) || !boundedText(value.repair.confirmation, 400)) return null;

  let installedPart: ClinicCaseRecord['repair']['installedPart'];
  if (value.repair.installedPart !== undefined) {
    if (!isRecord(value.repair.installedPart) || !boundedText(value.repair.installedPart.id, 120) ||
      !boundedText(value.repair.installedPart.name, 160) || !boundedText(value.repair.installedPart.summary, 300)) return null;
    installedPart = {
      id: value.repair.installedPart.id,
      name: value.repair.installedPart.name,
      summary: value.repair.installedPart.summary,
    };
  }

  if (!boundedText(value.completionMessage, 600)) return null;
  return {
    version: CLINIC_RECORD_VERSION,
    id: value.id,
    caseId: value.caseId as string,
    ...(typeof value.contentVersion === 'string' ? { contentVersion: value.contentVersion } : {}),
    seed: value.seed,
    completedAt: value.completedAt,
    score: value.score,
    wrongGuesses: value.wrongGuesses,
    parts,
    causeChain: { initial: initialChain, repaired: repairedChain },
    metrics: { before, after },
    repair: {
      title: value.repair.title,
      detail: value.repair.detail,
      confirmation: value.repair.confirmation,
      ...(installedPart ? { installedPart } : {}),
    },
    completionMessage: value.completionMessage,
  };
}

export function normalizeClinicCaseRecords(value: unknown): ClinicCaseRecord[] {
  if (!Array.isArray(value)) return [];
  const ids = new Set<string>();
  const valid = value.flatMap((candidate) => {
    const record = normalizeClinicCaseRecord(candidate);
    if (!record || ids.has(record.id)) return [];
    ids.add(record.id);
    return [record];
  });
  return valid.slice(-MAX_CLINIC_RECORDS);
}

export function createClinicCaseRecord(input: {
  gameCase: GameCase;
  parts: ClinicRecordedPart[];
  before: SimulationMetrics;
  after: SimulationMetrics;
  score: number;
  wrongGuesses: number;
  contentVersion?: string;
  installedPart?: { id: string; name: string; summary: string };
  completedAt?: number;
}): ClinicCaseRecord {
  const completedAt = input.completedAt ?? Date.now();
  const record: ClinicCaseRecord = {
    version: CLINIC_RECORD_VERSION,
    id: `${input.gameCase.id}-${completedAt}-${Math.random().toString(36).slice(2, 9)}`,
    caseId: input.gameCase.id,
    ...(input.contentVersion ? { contentVersion: input.contentVersion } : {}),
    seed: input.gameCase.seed,
    completedAt,
    score: input.score,
    wrongGuesses: input.wrongGuesses,
    parts: input.parts,
    causeChain: {
      initial: [...input.gameCase.causeChain.initial],
      repaired: [...input.gameCase.causeChain.repaired],
    },
    metrics: { before: { ...input.before }, after: { ...input.after } },
    repair: {
      title: input.gameCase.repair.title,
      detail: input.gameCase.repair.detail,
      confirmation: input.gameCase.repair.confirmation,
      ...(input.installedPart ? { installedPart: { ...input.installedPart } } : {}),
    },
    completionMessage: input.gameCase.completionMessage,
  };
  const validated = normalizeClinicCaseRecord(record);
  if (!validated) throw new Error(`病例 ${input.gameCase.id} 生成了无法保存的结案档案`);
  return validated;
}
