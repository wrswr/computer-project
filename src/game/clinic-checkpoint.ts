import { clinicCaseWorldDocumentSchema } from '../../apps/api/clinic-content.mjs';
import { campaignCaseIds } from '../content/campaign-core';
import { getRootCauses, type ClinicComponentId, type GameCase } from './types';

export type ClinicCheckpointPhase = 'inspect' | 'diagnose' | 'repair' | 'retest';

export type ClinicCheckpoint = {
  schemaVersion: 1;
  contentVersion?: string;
  gameCase: GameCase;
  phase: ClinicCheckpointPhase;
  selected: ClinicComponentId;
  repaired: boolean;
  partRemoved: boolean;
  replacementPartId: string;
  wrongGuesses: number;
  diagnosisSelection: ClinicComponentId[];
  pinnedClinicEvidence?: ClinicComponentId[];
  maintenanceActionId: string;
  completedPreRepairCheckIds?: string[];
  servicedRootIds?: ClinicComponentId[];
  notice: string;
};

const phases = new Set<ClinicCheckpointPhase>(['inspect', 'diagnose', 'repair', 'retest']);
const components = new Set<ClinicComponentId>(['cooling', 'cpu', 'gpu', 'gpuVrm', 'gpuMemory', 'memory', 'storage', 'psu', 'motherboard', 'case', 'network', 'networkCable', 'networkDriver', 'wifiAntenna', 'storageLink', 'storageHeatsink', 'gpuPcieSlot', 'dimmChannel', 'radiatorFins', 'dustFilter', 'heatPipe', 'usbCable', 'usbPdCable', 'usbPdController', 'sataCable', 'gpuPowerCable', 'cpuPowerCable', 'atxPowerCable', 'dcJack', 'display', 'displayCable', 'displayPanelCable', 'displayDock', 'battery', 'batteryManagement', 'waterPump', 'cmosBattery', 'adapter', 'firmware', 'operatingSystem', 'driver', 'fan']);

export function normalizeClinicCheckpoint(value: unknown): ClinicCheckpoint | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const entry = value as Record<string, unknown>;
  const allowedKeys = new Set(['schemaVersion', 'contentVersion', 'gameCase', 'phase', 'selected', 'repaired', 'partRemoved', 'replacementPartId', 'wrongGuesses', 'diagnosisSelection', 'pinnedClinicEvidence', 'maintenanceActionId', 'completedPreRepairCheckIds', 'servicedRootIds', 'notice']);
  if (Object.keys(entry).some((key) => !allowedKeys.has(key)) || entry.schemaVersion !== 1 ||
      (entry.contentVersion !== undefined && (typeof entry.contentVersion !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]{2,99}$/.test(entry.contentVersion))) ||
      typeof entry.phase !== 'string' || !phases.has(entry.phase as ClinicCheckpointPhase) ||
      !components.has(entry.selected as ClinicComponentId) || typeof entry.repaired !== 'boolean' || typeof entry.partRemoved !== 'boolean' ||
      typeof entry.replacementPartId !== 'string' || entry.replacementPartId.length > 64 ||
      typeof entry.wrongGuesses !== 'number' || !Number.isInteger(entry.wrongGuesses) || entry.wrongGuesses < 0 || entry.wrongGuesses > 20 ||
      !Array.isArray(entry.diagnosisSelection) || entry.diagnosisSelection.length > 8 ||
      !entry.diagnosisSelection.every((component) => components.has(component as ClinicComponentId)) ||
      new Set(entry.diagnosisSelection).size !== entry.diagnosisSelection.length ||
      (entry.pinnedClinicEvidence !== undefined && (!Array.isArray(entry.pinnedClinicEvidence) || entry.pinnedClinicEvidence.length > 8 ||
        !entry.pinnedClinicEvidence.every((component) => components.has(component as ClinicComponentId)) ||
        new Set(entry.pinnedClinicEvidence).size !== entry.pinnedClinicEvidence.length)) ||
      (entry.maintenanceActionId !== undefined && (typeof entry.maintenanceActionId !== 'string' || entry.maintenanceActionId.length > 64)) ||
      (entry.completedPreRepairCheckIds !== undefined && (!Array.isArray(entry.completedPreRepairCheckIds) || entry.completedPreRepairCheckIds.length > 8 ||
        !entry.completedPreRepairCheckIds.every((id) => typeof id === 'string' && /^[a-z0-9-]{1,64}$/.test(id)) ||
        new Set(entry.completedPreRepairCheckIds).size !== entry.completedPreRepairCheckIds.length)) ||
      typeof entry.notice !== 'string' || entry.notice.length > 2000) return null;

  const parsed = clinicCaseWorldDocumentSchema.safeParse({
    schemaVersion: 1,
    worldId: typeof (entry.gameCase as Record<string, unknown> | null)?.id === 'string'
      ? String((entry.gameCase as Record<string, unknown>).id).toLowerCase()
      : '',
    gameCase: entry.gameCase,
  });
  if (!parsed.success) return null;
  const gameCase = parsed.data.gameCase as GameCase;
  if (!campaignCaseIds.includes(gameCase.id) || !gameCase.choices.some(({ id }) => id === entry.selected) ||
      !entry.diagnosisSelection.every((id) => gameCase.choices.some((choice) => choice.id === id))) return null;

  const phase = entry.phase as ClinicCheckpointPhase;
  const configuredPreRepairChecks = gameCase.repair.preRepairChecks ?? [];
  const completedPreRepairCheckIds = Array.isArray(entry.completedPreRepairCheckIds)
    ? entry.completedPreRepairCheckIds as string[]
    : [];
  if ((phase === 'retest') !== entry.repaired ||
      (entry.partRemoved && (phase !== 'repair' || gameCase.repair.workflow !== 'hardware-bench')) ||
      (!gameCase.replacementPlan && entry.replacementPartId !== '') ||
      (gameCase.replacementPlan && entry.replacementPartId && !gameCase.replacementPlan.optionPartIds.includes(entry.replacementPartId)) ||
      (phase === 'retest' && gameCase.replacementPlan && !gameCase.replacementPlan.compatiblePartIds.includes(entry.replacementPartId)) ||
      completedPreRepairCheckIds.some((id) => !configuredPreRepairChecks.some((check) => check.id === id)) ||
      (phase === 'retest' && !configuredPreRepairChecks.every(({ id }) => completedPreRepairCheckIds.includes(id)))) return null;
  const maintenanceActionId = typeof entry.maintenanceActionId === 'string' ? entry.maintenanceActionId : '';
  if (maintenanceActionId && !gameCase.maintenanceConsole?.actions.some((action) => action.id === maintenanceActionId)) return null;
  const rootCauses = getRootCauses(gameCase);
  const servicedRootIds = entry.servicedRootIds;
  if (servicedRootIds !== undefined && (!Array.isArray(servicedRootIds) || rootCauses.length < 2 ||
      servicedRootIds.length > rootCauses.length || !servicedRootIds.every((id, index) => id === rootCauses[index]) ||
      (phase !== 'repair' && phase !== 'retest') || (phase === 'retest' && servicedRootIds.length !== rootCauses.length) ||
      (entry.partRemoved && servicedRootIds.length === rootCauses.length))) return null;
  // A previous combined case can leave a selected root in a queued React update
  // while a single-root case is being opened. That selection has no gameplay
  // meaning here, so discard it instead of invalidating the whole repair save.
  const diagnosisSelection = rootCauses.length < 2
    ? []
    : entry.diagnosisSelection as ClinicComponentId[];
  const pinnedClinicEvidence = Array.isArray(entry.pinnedClinicEvidence)
    ? entry.pinnedClinicEvidence.filter((id): id is ClinicComponentId => gameCase.choices.some(choice => choice.id === id)) as ClinicComponentId[]
    : [];

  return {
    schemaVersion: 1,
    ...(typeof entry.contentVersion === 'string' ? { contentVersion: entry.contentVersion } : {}),
    gameCase,
    phase,
    selected: entry.selected as ClinicComponentId,
    repaired: entry.repaired,
    partRemoved: entry.partRemoved,
    replacementPartId: entry.replacementPartId,
    wrongGuesses: entry.wrongGuesses,
    diagnosisSelection,
    ...(pinnedClinicEvidence.length ? { pinnedClinicEvidence } : {}),
    maintenanceActionId,
    completedPreRepairCheckIds,
    ...(Array.isArray(servicedRootIds) ? { servicedRootIds: servicedRootIds as ClinicComponentId[] } : {}),
    notice: entry.notice,
  };
}

export function createClinicCheckpoint(input: ClinicCheckpoint): ClinicCheckpoint | null {
  if (input.phase === 'inspect' && input.selected === getRootCauses(input.gameCase)[0] &&
      !input.repaired && !input.partRemoved && !input.replacementPartId && input.wrongGuesses === 0 &&
      input.diagnosisSelection.length === 0 && !input.pinnedClinicEvidence?.length && !input.maintenanceActionId && !input.notice) return null;
  return normalizeClinicCheckpoint(input);
}
