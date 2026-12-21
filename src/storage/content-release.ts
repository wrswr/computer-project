import {
  SIMULATION_RULES_VERSION,
  type CpuCacheAccessPattern,
  type ExperimentVariable,
  type SimulationComponentId,
  type WorkloadId,
} from '../simulation/engine';
import type { AdventureFollowUp, AdventureFollowUpCopies, AdventureMissionCopies, AdventureMissionData } from '../game/adventure-mission';
import type { GameCase } from '../game/types';
import { buildChallengeWorldDocumentSchema } from '../../apps/api/builder-content.mjs';
import { CURRENT_HARDWARE_CATALOG_VERSION, integratedGraphicsPracticeChallenge, memoryBandwidthPracticeChallenge, storageLinkPracticeChallenge, type BuildChallenge } from '../content/hardware';
import { clinicCaseWorldDocumentSchema } from '../../apps/api/clinic-content.mjs';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Load a whole mode from one manifest. Any missing or invalid document
 * leaves the caller on its bundled catalog instead of mixing releases. */
export async function fetchLatestModeCatalog<T>(
  mode: 'boot-escape' | 'arena' | 'tower-defense',
  worldIds: readonly string[],
  parseDocument: (document: unknown, worldId: string) => T | null,
  signal?: AbortSignal,
): Promise<{ contentVersion: string; entries: T[] } | null> {
  const options = { headers: { Accept: 'application/json' }, cache: 'no-store' as const, signal };
  try {
    const response = await fetch('/api/content/latest', options);
    if (!response.ok) return null;
    const payload: unknown = await response.json();
    if (!isRecord(payload) || !isRecord(payload.release)) return null;
    const { content_version: version, manifest_json: manifest } = payload.release;
    if (typeof version !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]{2,99}$/.test(version) ||
        !isRecord(manifest) || manifest.contentVersion !== version ||
        manifest.simulationVersion !== SIMULATION_RULES_VERSION || !Array.isArray(manifest.worlds)) return null;
    const worlds = manifest.worlds.filter((world): world is Record<string, unknown> =>
      isRecord(world) && world.type === mode);
    if (worlds.length !== worldIds.length || new Set(worlds.map((world) => world.id)).size !== worldIds.length) return null;
    const entries = await Promise.all(worldIds.map(async (worldId) => {
      const world = worlds.find((entry) => entry.id === worldId);
      const hash = world?.sha256;
      if (typeof hash !== 'string' || !/^[a-f0-9]{64}$/.test(hash)) return null;
      const result = await fetch('/api/content/' + encodeURIComponent(version) + '/worlds/' + encodeURIComponent(worldId), options);
      if (!result.ok) return null;
      const body: unknown = await result.json();
      if (!isRecord(body) || body.contentVersion !== version || body.worldId !== worldId || body.contentHash !== hash) return null;
      const entry = parseDocument(body.document, worldId);
      return entry === null ? null : { entry };
    }));
    if (!entries.every((entry) => entry !== null)) return null;
    return { contentVersion: version, entries: entries.map(({ entry }) => entry) };
  } catch {
    return null;
  }
}

const components: SimulationComponentId[] = [
  'cooling', 'cpu', 'gpu', 'memory', 'storage', 'psu', 'motherboard', 'case',
  'network', 'firmware', 'operatingSystem', 'driver', 'display',
];
const workloads: WorkloadId[] = ['desktop', 'game-1080p', 'creator-4k', 'network-lab', 'boot-check'];
const predictionTargets = [
  'CPU', 'GPU', '内存', '存储', '散热', '供电', '网络', '显示器',
  '主板', 'BIOS/UEFI', '操作系统', '驱动', '没有明显瓶颈',
];
const variableRanges: Record<ExperimentVariable, [number, number]> = {
  'resolution-scale': [0.5, 2],
  'working-set-gb': [1, 64],
  'texture-workset-gb': [0.5, 64],
  'storage-free-space-gb': [0, 10_000],
  'fan-curve': [0, 100],
  'network-distance-km': [1, 5_000],
};
const variables = Object.keys(variableRanges) as ExperimentVariable[];

function toApplicationWorldId(contentWorldId: string): string {
  return contentWorldId === 'operating-system' ? 'operatingSystem' : contentWorldId;
}

const adventureFollowUpModes = {
  practice: { type: 'arena', mode: 'arena' },
  diagnosis: { type: 'clinic', mode: 'clinic' },
  assembly: { type: 'builder', mode: 'builder' },
  defense: { type: 'tower-defense', mode: 'tower-defense' },
  'boot-recovery': { type: 'boot-escape', mode: 'boot-escape' },
} as const;

function parseAdventureFollowUps(world: Record<string, unknown>, worlds: Record<string, unknown>[]): AdventureFollowUp[] | null {
  if (world.references === undefined) return [];
  if (!Array.isArray(world.references) || world.references.length > 32) return null;
  const seen = new Set<string>();
  const followUps: AdventureFollowUp[] = [];
  for (const reference of world.references) {
    if (!isRecord(reference) || typeof reference.relation !== 'string' || !(reference.relation in adventureFollowUpModes) ||
      typeof reference.worldId !== 'string') return null;
    const relation = reference.relation as keyof typeof adventureFollowUpModes;
    const target = worlds.find((candidate) => candidate.id === reference.worldId);
    const targetInfo = adventureFollowUpModes[relation];
    const key = relation + ':' + reference.worldId;
    if (seen.has(key) || !target || target.type !== targetInfo.type || typeof target.title !== 'string' ||
      !target.title.trim() || target.title.length > 120) return null;
    seen.add(key);
    followUps.push({ relation, worldId: reference.worldId, title: target.title.trim(), mode: targetInfo.mode });
  }
  return followUps;
}

function parseVariable(value: unknown): AdventureMissionData['variable'] | null | undefined {
  if (value === undefined) return undefined;
  if (!isRecord(value) || typeof value.name !== 'string' || !variables.includes(value.name as ExperimentVariable) ||
    typeof value.value !== 'number' || !Number.isFinite(value.value)) return null;
  const name = value.name as ExperimentVariable;
  const [min, max] = variableRanges[name];
  if (value.value < min || value.value > max) return null;
  return { name, value: value.value };
}

function parseMissionDocument(value: unknown, expectedId: string): Omit<AdventureMissionData, 'name' | 'focus'> | null {
  if (!isRecord(value) || value.schemaVersion !== 1 || value.worldId !== expectedId) return null;
  if (typeof value.workload !== 'string' || !workloads.includes(value.workload as WorkloadId)) return null;
  if (typeof value.component !== 'string' || !components.includes(value.component as SimulationComponentId)) return null;
  if (typeof value.faultAmount !== 'number' || !Number.isInteger(value.faultAmount) || value.faultAmount < 0 || value.faultAmount > 100) return null;
  if (value.patchWear !== undefined && (typeof value.patchWear !== 'number' || !Number.isInteger(value.patchWear) || value.patchWear < 1 || value.patchWear > 100)) return null;
  if (typeof value.expected !== 'string' || !predictionTargets.includes(value.expected)) return null;

  const variable = parseVariable(value.variable);
  if (variable === null) return null;
  let scanRoute: SimulationComponentId[] | undefined;
  if (value.scanRoute !== undefined) {
    if (!Array.isArray(value.scanRoute) || value.scanRoute.length < 1 || value.scanRoute.length > components.length ||
      !value.scanRoute.every((component): component is SimulationComponentId => typeof component === 'string' && components.includes(component as SimulationComponentId)) ||
      new Set(value.scanRoute).size !== value.scanRoute.length) return null;
    scanRoute = value.scanRoute as SimulationComponentId[];
  }
  let cpuCache: AdventureMissionData['cpuCache'];
  if (value.cpuCache !== undefined) {
    const source = value.cpuCache;
    if (!isRecord(source) || Object.keys(source).length !== 4 ||
        !['rulesVersion', 'cacheCapacityMb', 'workingSetMb', 'accessPattern'].every((key) => Object.hasOwn(source, key)) ||
        source.rulesVersion !== 'cpu-cache-v2' ||
        typeof source.cacheCapacityMb !== 'number' || !Number.isInteger(source.cacheCapacityMb) || source.cacheCapacityMb < 1 || source.cacheCapacityMb > 64 ||
        typeof source.workingSetMb !== 'number' || !Number.isInteger(source.workingSetMb) || source.workingSetMb < 16 || source.workingSetMb > 4096 ||
        !['repeated', 'sequential', 'random'].includes(String(source.accessPattern)) ||
        expectedId !== 'cpu' || value.component !== 'cpu' || value.expected !== 'CPU' || value.faultAmount !== 0 || value.workload !== 'game-1080p' ||
        !Array.isArray(value.scanRoute) || !value.scanRoute.includes('cpu') || !value.scanRoute.includes('memory')) return null;
    cpuCache = {
      rulesVersion: 'cpu-cache-v2',
      cacheCapacityMb: source.cacheCapacityMb,
      workingSetMb: source.workingSetMb,
      accessPattern: source.accessPattern as CpuCacheAccessPattern,
    };
  }
  let virtualMemory: AdventureMissionData['virtualMemory'];
  if (value.virtualMemory !== undefined) {
    const source = value.virtualMemory;
    if (!isRecord(source)) return null;
    const { physicalMemoryGb, pagingFileCapacityGb, commitChargeGb, fieldPatchCapacityGb, recoveredCapacityGb } = source;
    if (typeof physicalMemoryGb !== 'number' || !Number.isFinite(physicalMemoryGb) ||
        typeof pagingFileCapacityGb !== 'number' || !Number.isFinite(pagingFileCapacityGb) ||
        typeof commitChargeGb !== 'number' || !Number.isFinite(commitChargeGb) ||
        typeof fieldPatchCapacityGb !== 'number' || !Number.isFinite(fieldPatchCapacityGb) ||
        typeof recoveredCapacityGb !== 'number' || !Number.isFinite(recoveredCapacityGb) ||
        physicalMemoryGb < 4 || physicalMemoryGb > 128 ||
        pagingFileCapacityGb < 0 || pagingFileCapacityGb > 256 ||
        commitChargeGb < 1 || commitChargeGb > 512 ||
        fieldPatchCapacityGb < 0 || fieldPatchCapacityGb > 256 ||
        recoveredCapacityGb < fieldPatchCapacityGb || recoveredCapacityGb > 256 ||
        commitChargeGb <= physicalMemoryGb + pagingFileCapacityGb ||
        commitChargeGb >= physicalMemoryGb + fieldPatchCapacityGb ||
        expectedId !== 'operating-system' || value.component !== 'operatingSystem' || value.expected !== '操作系统' || value.faultAmount !== 0 || value.workload !== 'game-1080p') return null;
    virtualMemory = {
      physicalMemoryGb,
      pagingFileCapacityGb,
      commitChargeGb,
      fieldPatchCapacityGb,
      recoveredCapacityGb,
    };
  }
  return {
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

async function loadWorld(
  version: string,
  world: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<{ applicationId: string; mission: AdventureMissionData } | null> {
  const contentId = typeof world.id === 'string' ? world.id : '';
  const applicationId = toApplicationWorldId(contentId);
  const name = typeof world.title === 'string' ? world.title.trim() : '';
  const focus = typeof world.objective === 'string' ? world.objective.trim() : '';
  const expectedHash = typeof world.sha256 === 'string' ? world.sha256.toLowerCase() : '';
  if (!contentId || !name || name.length > 120 || !focus || focus.length > 500 || !/^[a-f0-9]{64}$/.test(expectedHash)) return null;

  try {
    const response = await fetch('/api/content/' + encodeURIComponent(version) + '/worlds/' + encodeURIComponent(contentId), {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal,
    });
    if (!response.ok) return null;
    const payload: unknown = await response.json();
    if (!isRecord(payload) || payload.contentVersion !== version || payload.worldId !== contentId || payload.contentHash !== expectedHash) return null;
    const mission = parseMissionDocument(payload.document, contentId);
    return mission ? { applicationId, mission: { name, focus, ...mission } } : null;
  } catch {
    return null;
  }
}

export async function fetchLatestAdventureMissions(
  knownAdventureIds: readonly string[],
  signal?: AbortSignal,
): Promise<{ contentVersion: string; missions: AdventureMissionCopies; followUps: AdventureFollowUpCopies } | null> {
  try {
    const response = await fetch('/api/content/latest', {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal,
    });
    if (!response.ok) return null;
    const payload: unknown = await response.json();
    if (!isRecord(payload) || !isRecord(payload.release)) return null;
    const release = payload.release;
    if (typeof release.content_version !== 'string' || !isRecord(release.manifest_json)) return null;
    const manifest = release.manifest_json;
    if (manifest.contentVersion !== release.content_version || manifest.simulationVersion !== SIMULATION_RULES_VERSION || !Array.isArray(manifest.worlds)) return null;

    const knownIds = new Set(knownAdventureIds);
    if (knownIds.size === 0 || knownIds.size !== knownAdventureIds.length) return null;
    const candidates = manifest.worlds.filter((world): world is Record<string, unknown> =>
      isRecord(world) && world.type === 'adventure',
    );
    if (candidates.length !== knownIds.size ||
        new Set(candidates.map((world) => typeof world.id === 'string' ? world.id : '')).size !== knownIds.size ||
        candidates.some((world) => typeof world.id !== 'string' || !knownIds.has(toApplicationWorldId(world.id)))) return null;
    const manifestWorlds = manifest.worlds.filter(isRecord);
    const followUps: AdventureFollowUpCopies = {};
    for (const world of candidates) {
      if (typeof world.id !== 'string') return null;
      const references = parseAdventureFollowUps(world, manifestWorlds);
      if (!references) return null;
      followUps[toApplicationWorldId(world.id)] = references;
    }
    const loaded = await Promise.all(candidates.map((world) => loadWorld(release.content_version as string, world, signal)));
    if (!loaded.every((item) => item !== null)) return null;
    const copies: AdventureMissionCopies = {};
    for (const item of loaded) {
      if (item) copies[item.applicationId] = item.mission;
    }
    return { contentVersion: release.content_version, missions: copies, followUps };
  } catch {
    return null;
  }
}

type ClinicReleaseIndex = { version: string; hashes: Map<string, string> };
export type VersionedClinicCase = { gameCase: GameCase; contentVersion: string };

let clinicReleaseIndexPromise: Promise<ClinicReleaseIndex | null> | null = null;
let clinicIndexStartedAt = 0;
let clinicIndexTtlMs = 15000;
const latestClinicCaseCache = new Map<string, Promise<VersionedClinicCase | null>>();

function getLatestClinicReleaseIndex(): Promise<ClinicReleaseIndex | null> {
  if (clinicReleaseIndexPromise && Date.now() - clinicIndexStartedAt < clinicIndexTtlMs) return clinicReleaseIndexPromise;
  clinicIndexStartedAt = Date.now();
  clinicReleaseIndexPromise = (async () => {
    try {
      const response = await fetch('/api/content/latest', {
        headers: { Accept: 'application/json' },
        cache: 'no-store',
        signal: AbortSignal.timeout(4000),
      });
      if (!response.ok) return null;
      const payload: unknown = await response.json();
      if (!isRecord(payload) || !isRecord(payload.release)) return null;
      const release = payload.release;
      if (typeof release.content_version !== 'string' || !isRecord(release.manifest_json)) return null;
      const manifest = release.manifest_json;
      if (manifest.contentVersion !== release.content_version || manifest.simulationVersion !== SIMULATION_RULES_VERSION || !Array.isArray(manifest.worlds)) return null;
      const hashes = new Map<string, string>();
      for (const world of manifest.worlds) {
        if (!isRecord(world) || world.type !== 'clinic' || typeof world.id !== 'string' || typeof world.sha256 !== 'string') continue;
        const id = world.id.toLowerCase();
        const hash = world.sha256.toLowerCase();
        if (!/^pc-\d{3}$/.test(id) || !/^[a-f0-9]{64}$/.test(hash) || hashes.has(id)) return null;
        hashes.set(id, hash);
      }
      return hashes.size > 0 ? { version: release.content_version, hashes } : null;
    } catch {
      return null;
    }
  })();
  const pending = clinicReleaseIndexPromise;
  void pending.then((release) => {
    if (clinicReleaseIndexPromise === pending) clinicIndexTtlMs = release ? 15000 : 3000;
  });
  return pending;
}

export function refreshClinicReleaseIndex(): Promise<ClinicReleaseIndex | null> {
  clinicReleaseIndexPromise = null;
  return getLatestClinicReleaseIndex();
}

export async function fetchLatestClinicCaseWithVersion(caseId: string): Promise<VersionedClinicCase | null> {
  const id = caseId.toLowerCase();
  if (!/^pc-\d{3}$/.test(id)) return Promise.resolve(null);
  const release = await getLatestClinicReleaseIndex();
  if (!release) return null;
  const cacheKey = release.version + ':' + id;
  const cached = latestClinicCaseCache.get(cacheKey);
  if (cached) return cached;
  const pending = (async () => {
    const expectedHash = release.hashes.get(id);
    if (!expectedHash) {
      console.warn('[PC WORLD] Clinic case is falling back to bundled content because the release index has no matching entry.', id);
      return null;
    }
    try {
      const response = await fetch('/api/content/' + encodeURIComponent(release.version) + '/worlds/' + encodeURIComponent(id), {
        headers: { Accept: 'application/json' },
        cache: 'force-cache',
        signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) {
        console.warn('[PC WORLD] Clinic case release request failed; bundled content will be used.', id, response.status);
        return null;
      }
      const payload: unknown = await response.json();
      if (!isRecord(payload) || payload.contentVersion !== release.version || payload.worldId !== id || payload.contentHash !== expectedHash) {
        console.warn('[PC WORLD] Clinic case release metadata did not match its manifest; bundled content will be used.', id);
        return null;
      }
      const document = clinicCaseWorldDocumentSchema.safeParse(payload.document);
      if (!document.success) {
        console.warn('[PC WORLD] Clinic case release failed the client schema; bundled content will be used.', id,
          JSON.stringify(document.error.issues.map(({ path, message }) => ({ path: path.join('.'), message }))));
        return null;
      }
      const gameCase = document.data.gameCase as GameCase;
      if (gameCase.id.toLowerCase() === id) return { gameCase, contentVersion: release.version };
      console.warn('[PC WORLD] Clinic case release ID did not match its request; bundled content will be used.', id, gameCase.id);
      return null;
    } catch (error) {
      console.warn('[PC WORLD] Clinic case release could not be reached; bundled content will be used.', id,
        error instanceof Error ? error.message : 'unknown error');
      return null;
    }
  })();
  latestClinicCaseCache.set(cacheKey, pending);
  if (latestClinicCaseCache.size > 4) {
    const oldest = latestClinicCaseCache.keys().next().value;
    if (oldest && oldest !== cacheKey) latestClinicCaseCache.delete(oldest);
  }
  void pending.then((loadedCase) => {
    if (!loadedCase && latestClinicCaseCache.get(cacheKey) === pending) latestClinicCaseCache.delete(cacheKey);
  });
  return pending;
}

/** Fetch an immutable clinic case release for report review/replay, including retired releases. */
export async function fetchClinicCaseAtVersion(caseId: string, contentVersion: string): Promise<VersionedClinicCase | null> {
  const id = caseId.toLowerCase();
  if (!/^pc-\d{3}$/.test(id) || !/^[A-Za-z0-9][A-Za-z0-9._-]{2,99}$/.test(contentVersion)) return null;
  try {
    const response = await fetch('/api/content/' + encodeURIComponent(contentVersion) + '/worlds/' + encodeURIComponent(id), {
      headers: { Accept: 'application/json' },
      cache: 'force-cache',
      signal: AbortSignal.timeout(5_000),
    });
    if (!response.ok) return null;
    const payload: unknown = await response.json();
    if (!isRecord(payload) || payload.contentVersion !== contentVersion || payload.worldId !== id ||
        typeof payload.contentHash !== 'string' || !/^[a-f0-9]{64}$/.test(payload.contentHash)) return null;
    const document = clinicCaseWorldDocumentSchema.safeParse(payload.document);
    if (!document.success) return null;
    const gameCase = document.data.gameCase as GameCase;
    return gameCase.id.toLowerCase() === id ? { gameCase, contentVersion } : null;
  } catch {
    return null;
  }
}

export async function fetchLatestClinicCase(caseId: string): Promise<GameCase | null> {
  return (await fetchLatestClinicCaseWithVersion(caseId))?.gameCase ?? null;
}

export async function fetchLatestClinicCases(
  knownCaseIds: readonly string[],
  signal?: AbortSignal,
): Promise<GameCase[] | null> {
  try {
    const response = await fetch('/api/content/latest', {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal,
    });
    if (!response.ok) return null;
    const payload: unknown = await response.json();
    if (!isRecord(payload) || !isRecord(payload.release)) return null;
    const release = payload.release;
    if (typeof release.content_version !== 'string' || !isRecord(release.manifest_json)) return null;
    const manifest = release.manifest_json;
    if (manifest.contentVersion !== release.content_version || manifest.simulationVersion !== SIMULATION_RULES_VERSION || !Array.isArray(manifest.worlds)) return null;

    const knownIds = new Set(knownCaseIds.map((id) => id.toLowerCase()));
    const candidates = manifest.worlds.filter((world): world is Record<string, unknown> =>
      isRecord(world) && world.type === 'clinic' && typeof world.id === 'string' && knownIds.has(world.id),
    );
    if (candidates.length !== knownIds.size) return null;

    const loaded = await Promise.all(candidates.map(async (world) => {
      const contentId = typeof world.id === 'string' ? world.id : '';
      const expectedHash = typeof world.sha256 === 'string' ? world.sha256.toLowerCase() : '';
      if (!contentId || !/^[a-f0-9]{64}$/.test(expectedHash)) return null;
      try {
        const worldResponse = await fetch('/api/content/' + encodeURIComponent(release.content_version as string) + '/worlds/' + encodeURIComponent(contentId), {
          headers: { Accept: 'application/json' },
          cache: 'no-store',
          signal,
        });
        if (!worldResponse.ok) return null;
        const worldPayload: unknown = await worldResponse.json();
        if (!isRecord(worldPayload) || worldPayload.contentVersion !== release.content_version ||
          worldPayload.worldId !== contentId || worldPayload.contentHash !== expectedHash) return null;
        const document = clinicCaseWorldDocumentSchema.safeParse(worldPayload.document);
        return document.success ? document.data.gameCase as GameCase : null;
      } catch {
        return null;
      }
    }));
    if (loaded.some((gameCase) => gameCase === null)) return null;
    const cases = loaded as GameCase[];
    if (new Set(cases.map((gameCase) => gameCase.id)).size !== cases.length) return null;
    return cases.sort((left, right) => knownCaseIds.indexOf(left.id) - knownCaseIds.indexOf(right.id));
  } catch {
    return null;
  }
}

export async function fetchLatestBuildChallenges(
  knownChallengeIds: readonly string[],
  signal?: AbortSignal,
): Promise<{ contentVersion: string; challenges: BuildChallenge[] } | null> {
  try {
    const response = await fetch('/api/content/latest', {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal,
    });
    if (!response.ok) return null;
    const payload: unknown = await response.json();
    if (!isRecord(payload) || !isRecord(payload.release)) return null;
    const release = payload.release;
    if (typeof release.content_version !== 'string' || !isRecord(release.manifest_json)) return null;
    const manifest = release.manifest_json;
    if (manifest.contentVersion !== release.content_version || manifest.simulationVersion !== SIMULATION_RULES_VERSION || !Array.isArray(manifest.worlds)) return null;

    const localPractices = [integratedGraphicsPracticeChallenge, memoryBandwidthPracticeChallenge, storageLinkPracticeChallenge];
    const knownIds = new Set(knownChallengeIds.filter((id) => !localPractices.some((practice) => practice.id === id)).map((id) => id.toLowerCase()));
    const candidates = manifest.worlds.filter((world): world is Record<string, unknown> =>
      isRecord(world) && world.type === 'builder' && typeof world.id === 'string' && knownIds.has(world.id),
    );
    if (candidates.length !== knownIds.size) return null;
    const loaded = await Promise.all(candidates.map(async (world) => {
      const contentId = typeof world.id === 'string' ? world.id : '';
      const expectedHash = typeof world.sha256 === 'string' ? world.sha256.toLowerCase() : '';
      if (!contentId || !/^[a-f0-9]{64}$/.test(expectedHash)) return null;
      try {
        const worldResponse = await fetch('/api/content/' + encodeURIComponent(release.content_version as string) + '/worlds/' + encodeURIComponent(contentId), {
          headers: { Accept: 'application/json' },
          cache: 'no-store',
          signal,
        });
        if (!worldResponse.ok) return null;
        const worldPayload: unknown = await worldResponse.json();
        if (!isRecord(worldPayload) || worldPayload.contentVersion !== release.content_version ||
          worldPayload.worldId !== contentId || worldPayload.contentHash !== expectedHash) return null;
        const document = buildChallengeWorldDocumentSchema.safeParse(worldPayload.document);
        if (!document.success) return null;
        return document.data.challenge as BuildChallenge;
      } catch {
        return null;
      }
    }));
    if (loaded.some((challenge) => challenge === null)) return null;
    const challenges = loaded as BuildChallenge[];
    challenges.push(...localPractices.filter((practice) => knownChallengeIds.includes(practice.id)));
    if (new Set(challenges.map((challenge) => challenge.id.toLowerCase())).size !== challenges.length) return null;
    return {
      contentVersion: release.content_version + '-hw' + CURRENT_HARDWARE_CATALOG_VERSION,
      challenges: challenges.sort((left, right) => knownChallengeIds.findIndex((id) => id.toLowerCase() === left.id.toLowerCase()) -
        knownChallengeIds.findIndex((id) => id.toLowerCase() === right.id.toLowerCase())),
    };
  } catch {
    return null;
  }
}

export async function fetchContentAsset(
  contentVersion: string,
  assetId: string,
  expectedHash: string,
  signal?: AbortSignal,
): Promise<ArrayBuffer | null> {
  const normalizedHash = expectedHash.toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(normalizedHash)) return null;
  try {
    const response = await fetch(
      `/api/content/${encodeURIComponent(contentVersion)}/assets/${encodeURIComponent(assetId)}`,
      { headers: { Accept: 'application/octet-stream' }, cache: 'force-cache', signal },
    );
    if (!response.ok || response.headers.get('etag') !== `"${normalizedHash}"`) return null;
    const bytes = await response.arrayBuffer();
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    const actualHash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
    return actualHash === normalizedHash ? bytes : null;
  } catch {
    return null;
  }
}
