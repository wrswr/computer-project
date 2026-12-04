import {
  SIMULATION_RULES_VERSION,
  type ExperimentVariable,
  type SimulationComponentId,
  type WorkloadId,
} from '../simulation/engine';
import type { AdventureFollowUp, AdventureFollowUpCopies, AdventureMissionCopies, AdventureMissionData } from '../game/adventure-mission';
import type { GameCase } from '../game/types';
import { buildChallengeWorldDocumentSchema } from '../../apps/api/builder-content.mjs';
import type { BuildChallenge } from '../content/hardware';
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
  return {
    workload: value.workload as WorkloadId,
    component: value.component as SimulationComponentId,
    faultAmount: value.faultAmount,
    ...(value.patchWear === undefined ? {} : { patchWear: value.patchWear as number }),
    expected: value.expected,
    ...(variable === undefined ? {} : { variable }),
    ...(scanRoute === undefined ? {} : { scanRoute }),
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

    const knownIds = new Set(knownChallengeIds.map((id) => id.toLowerCase()));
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
    if (new Set(challenges.map((challenge) => challenge.id.toLowerCase())).size !== challenges.length) return null;
    return {
      contentVersion: release.content_version + '-hw2',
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
