import type { CampaignCaseIndexEntry } from './campaign-core';
import type { GameCase, RepairDomain } from '../game/types';

const repairDomains = new Set<RepairDomain>(['hardware', 'software', 'firmware', 'configuration']);
const repairWorkflows = new Set<GameCase['repair']['workflow']>(['hardware-bench', 'system-console', 'in-place-service']);
export const BUILTIN_CLINIC_CONTENT_VERSION = 'builtin-clinic-v1';

export type LoadedClinicCase = { gameCase: GameCase; contentVersion: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export async function fetchClinicCaseIndex(): Promise<CampaignCaseIndexEntry[]> {
  const response = await fetch('/clinic-cases/index.json', { headers: { Accept: 'application/json' }, cache: 'no-cache' });
  if (!response.ok) throw new Error(`Clinic case index unavailable (${response.status})`);
  const payload: unknown = await response.json();
  if (!isRecord(payload) || payload.schemaVersion !== 1 || !Array.isArray(payload.cases) || payload.cases.length > 500) {
    throw new Error('Clinic case index is malformed');
  }
  const ids = new Set<string>();
  const entries: CampaignCaseIndexEntry[] = [];
  for (const item of payload.cases) {
    if (!isRecord(item) || typeof item.id !== 'string' || !/^PC-\d{3}$/.test(item.id) || ids.has(item.id) ||
      typeof item.name !== 'string' || !item.name.trim() || !isRecord(item.repair) ||
      typeof item.repair.workflow !== 'string' || !repairWorkflows.has(item.repair.workflow as GameCase['repair']['workflow']) ||
      (item.repair.domain !== null && item.repair.domain !== undefined &&
        (typeof item.repair.domain !== 'string' || !repairDomains.has(item.repair.domain as RepairDomain))) ||
      (item.deviceFormFactor !== undefined && !['desktop', 'laptop', 'mini-pc'].includes(String(item.deviceFormFactor)))) {
      throw new Error('Clinic case index contains an invalid entry');
    }
    ids.add(item.id);
    entries.push({
      id: item.id,
      name: item.name,
      repair: {
        workflow: item.repair.workflow as GameCase['repair']['workflow'],
        ...(typeof item.repair.domain === 'string' ? { domain: item.repair.domain as RepairDomain } : {}),
      },
      ...(typeof item.deviceFormFactor === 'string'
        ? { deviceFormFactor: item.deviceFormFactor as GameCase['deviceFormFactor'] }
        : {}),
    });
  }
  return entries;
}

export async function fetchBundledClinicCase(caseId: string): Promise<GameCase> {
  if (!/^PC-\d{3}$/.test(caseId)) throw new Error('Invalid clinic case ID');
  const response = await fetch('/clinic-cases/' + caseId.toLowerCase() + '.json', {
    headers: { Accept: 'application/json' },
    cache: 'force-cache',
  });
  if (!response.ok) throw new Error(`Clinic case ${caseId} unavailable (${response.status})`);
  const value: unknown = await response.json();
  if (!isRecord(value) || value.id !== caseId || typeof value.name !== 'string' || !Array.isArray(value.choices) ||
    !isRecord(value.repair) || !repairWorkflows.has(value.repair.workflow as GameCase['repair']['workflow'])) {
    throw new Error(`Clinic case ${caseId} is malformed`);
  }
  return value as unknown as GameCase;
}

export async function fetchClinicCaseWithVersion(caseId: string): Promise<LoadedClinicCase> {
  const { fetchLatestClinicCaseWithVersion } = await import('../storage/content-release');
  const releasedCase = await fetchLatestClinicCaseWithVersion(caseId);
  if (releasedCase) return releasedCase;
  return { gameCase: await fetchBundledClinicCase(caseId), contentVersion: BUILTIN_CLINIC_CONTENT_VERSION };
}

export async function fetchClinicCaseAtVersion(caseId: string, contentVersion: string): Promise<LoadedClinicCase | null> {
  if (contentVersion === BUILTIN_CLINIC_CONTENT_VERSION) {
    try {
      return { gameCase: await fetchBundledClinicCase(caseId), contentVersion };
    } catch {
      return null;
    }
  }
  const { fetchClinicCaseAtVersion: fetchReleasedCase } = await import('../storage/content-release');
  return fetchReleasedCase(caseId, contentVersion);
}

export async function fetchClinicCase(caseId: string): Promise<GameCase> {
  return (await fetchClinicCaseWithVersion(caseId)).gameCase;
}
