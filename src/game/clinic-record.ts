import type { ComponentCondition, ComponentId, GameCase } from './types';
import type { SimulationMetrics } from '../simulation/engine';

export const CLINIC_RECORD_VERSION = 1 as const;
export const CLINIC_RECORDS_PER_CASE = 5;
export const MAX_CLINIC_RECORDS = 70;

export type ClinicRecordedPart = {
  id: ComponentId;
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

const componentIds = new Set<ComponentId>([
  'cooling', 'cpu', 'gpu', 'memory', 'storage', 'psu', 'motherboard', 'case',
]);
const componentConditions = new Set<ComponentCondition>(['root', 'complication', 'normal']);
const numericMetricKeys = [
  'fps', 'cpuUtilization', 'cpuTemperature', 'cpuThrottle', 'gpuUtilization', 'memoryUtilization',
  'vramUtilization', 'gpuMemoryOverflowGb', 'storageActivity', 'storageFreeSpaceGb', 'gpuPowerLimit',
  'networkLatencyMs', 'packetLossPercent', 'systemPowerW', 'powerHeadroomW', 'stabilityScore',
] as const;
const bootStatuses = new Set(['就绪', '主板自检失败', '固件检查失败', '未找到启动设备', '驱动未就绪', 'POST 未通过', 'POST 通过']);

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
  if (!Number.isInteger(value.seed) || typeof value.seed !== 'number' || !Number.isInteger(value.completedAt) || typeof value.completedAt !== 'number') return null;
  if (typeof value.score !== 'number' || !Number.isInteger(value.score) || value.score < 0 || value.score > 100) return null;
  if (typeof value.wrongGuesses !== 'number' || !Number.isInteger(value.wrongGuesses) || value.wrongGuesses < 0 || value.wrongGuesses > 100) return null;
  if (!Array.isArray(value.parts) || value.parts.length < 1 || value.parts.length > componentIds.size) return null;

  const parts: ClinicRecordedPart[] = [];
  const seenComponents = new Set<ComponentId>();
  for (const candidate of value.parts) {
    if (!isRecord(candidate) || !componentIds.has(candidate.id as ComponentId) || seenComponents.has(candidate.id as ComponentId)) return null;
    if (!componentConditions.has(candidate.condition as ComponentCondition)) return null;
    if (!boundedText(candidate.role, 240) || !boundedText(candidate.beforeReading, 240) || !boundedText(candidate.afterReading, 240) || !boundedText(candidate.explanation, 400)) return null;
    const id = candidate.id as ComponentId;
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
  installedPart?: { id: string; name: string; summary: string };
  completedAt?: number;
}): ClinicCaseRecord {
  const completedAt = input.completedAt ?? Date.now();
  const record: ClinicCaseRecord = {
    version: CLINIC_RECORD_VERSION,
    id: `${input.gameCase.id}-${completedAt}-${Math.random().toString(36).slice(2, 9)}`,
    caseId: input.gameCase.id,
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
