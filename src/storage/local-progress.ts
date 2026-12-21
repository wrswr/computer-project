import { CURRENT_SAVE_SCHEMA_VERSION } from './save-version';
import type { GameCase } from '../game/types';
import { createEmptyProgress } from './initial-progress';
export { createEmptyProgress } from './initial-progress';
import { buildChallenges, normalizeBuildSelection, type BuildSelection, type BuildSubmission } from '../content/hardware';
import { evaluateBuild } from '../simulation/build-compatibility';
import { getCompletedChapterIds } from '../content/campaign-core';
import { isComputerSnapshot, normalizeWorldMissionReplays, type WorldMissionReplay } from '../game/mission-replay';
import { upgradeComputerState } from '../simulation/engine';
import { normalizeTowerDefenseCheckpoint, normalizeTowerDefenseReplay, replayTowerDefense, type TowerDefenseReplay } from '../simulation/tower-defense';
import { normalizeBootEscapeCheckpoint, normalizeBootEscapeRuns, restoreBootEscapeCheckpoint, type BootEscapeCheckpoint, type BootEscapeRun } from '../simulation/boot-escape';
import { normalizeClinicCaseRecords, type ClinicCaseRecord } from '../game/clinic-record';
import { normalizeFreeLabCheckpoint, type FreeLabCheckpoint } from '../game/free-lab-experiment';
import { normalizePrecisionArenaCheckpoint, restorePrecisionArenaCheckpoint, type PrecisionArenaCheckpoint } from '../game/precision-challenge';
import { normalizeClinicCheckpoint, type ClinicCheckpoint } from '../game/clinic-checkpoint';
import { normalizeAdventureCheckpoint, restoreAdventureCheckpoint, type AdventureCheckpoint } from '../game/adventure-checkpoint';
import {
  createAdventureReplayEnvelope,
  createTowerDefenseReplayEnvelope,
  normalizeReplayLibrary,
  normalizeReplayEnvelope,
  type ReplayLibrary,
} from '../game/replay-envelope';
import {
  MAX_IMPORTED_ONLINE_REPLAYS,
  normalizeImportedOnlineReplay,
  normalizeImportedOnlineReplays,
  type ImportedOnlineReplay,
} from '../game/public-match-replay';
import { createComputerState, type ComputerState } from '../simulation/engine';
import { buildChallengeWorldDocumentSchema } from '../../apps/api/builder-content.mjs';
import type { BuildChallenge } from '../content/hardware';

const DATABASE_NAME = 'pc-world';
const DATABASE_VERSION = 4;
const STORE_NAME = 'player-progress';
const CLOUD_CHECKPOINT_STORE = 'cloud-sync-checkpoints';
const SAVE_RECOVERY_STORE = 'save-recovery';
const ONLINE_REPLAY_STORE = 'online-replays';
const PROFILE_KEY = 'local-player';
const WORLD_MISSION_IDS = new Set([
  'cpu', 'gpu', 'memory', 'storage', 'cooling', 'psu', 'motherboard', 'case',
  'network', 'firmware', 'operatingSystem', 'driver', 'display',
]);

export type PlayerProgress = {
  schemaVersion: typeof CURRENT_SAVE_SCHEMA_VERSION;
  sharedComputer: ComputerState;
  lastCaseId: string;
  completedCaseIds: string[];
  bestScores: Record<string, number>;
  completionCounts: Record<string, number>;
  tutorialCompleted: boolean;
  builderSelection: BuildSelection;
  builderCompleted: boolean;
  completedLessonIds: string[];
  builderCompletedChallengeIds: string[];
  completedChapterIds: string[];
  builderResults: Record<string, BuildSubmission>;
  completedWorldMissionIds: string[];
  towerDefenseBestScore: number;
  towerDefenseWins: number;
  towerDefenseBestReplay: TowerDefenseReplay | null;
  towerDefenseCheckpoint: TowerDefenseReplay | null;
  bootEscapeBestScore: number;
  bootEscapeCompletions: number;
  bootEscapeRuns: BootEscapeRun[];
  bootEscapeCheckpoint: BootEscapeCheckpoint | null;
  freeLabCheckpoint: FreeLabCheckpoint | null;
  precisionArenaCheckpoint: PrecisionArenaCheckpoint | null;
  clinicCheckpoint: ClinicCheckpoint | null;
  adventureCheckpoint: AdventureCheckpoint | null;
  worldMissionReplays: Partial<Record<string, WorldMissionReplay>>;
  replayLibrary: ReplayLibrary;
  clinicCaseRecords: ClinicCaseRecord[];
};

export type SaveRecovery = {
  id: string | null;
  detectedAt: string;
  backupStored: boolean;
  snapshot: unknown;
  recoveredSections: string[];
  damagedSections?: string[];
};

type StoredSaveRecovery = SaveRecovery & { resolvedAt: string | null };

let databaseConnection: Promise<IDBDatabase> | null = null;
let databaseUsers = 0;
let databaseCloseTimer: ReturnType<typeof setTimeout> | undefined;

function closeIdleDatabase() {
  if (databaseUsers !== 0 || !databaseConnection) return;
  const connection = databaseConnection;
  databaseConnection = null;
  void connection.then((database) => database.close(), () => {});
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => {
    globalThis.clearTimeout(databaseCloseTimer);
    const connection = databaseConnection;
    databaseConnection = null;
    if (connection) void connection.then((database) => database.close(), () => {});
  });
}

async function openDatabase(): Promise<IDBDatabase> {
  globalThis.clearTimeout(databaseCloseTimer);
  databaseUsers += 1;
  const connection = databaseConnection ??= openDatabaseConnection();
  try {
    return await connection;
  } catch (error) {
    databaseUsers -= 1;
    if (databaseConnection === connection) databaseConnection = null;
    throw error;
  }
}

function releaseDatabase(_database: IDBDatabase) {
  databaseUsers -= 1;
  if (databaseUsers === 0) databaseCloseTimer = globalThis.setTimeout(closeIdleDatabase, 1000);
}

function openDatabaseConnection(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('当前浏览器不支持 IndexedDB'));
      return;
    }

    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    let blocked = false;
    const timeout = globalThis.setTimeout(() => {
      blocked = true;
      reject(new Error('读取本机存档超时，请检查浏览器存储权限后重试'));
    }, 20_000);
    request.onupgradeneeded = () => {
      if (blocked) {
        request.transaction?.abort();
        return;
      }
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME);
      }
      if (!database.objectStoreNames.contains(CLOUD_CHECKPOINT_STORE)) {
        database.createObjectStore(CLOUD_CHECKPOINT_STORE);
      }
      if (!database.objectStoreNames.contains(SAVE_RECOVERY_STORE)) {
        database.createObjectStore(SAVE_RECOVERY_STORE);
      }
      if (!database.objectStoreNames.contains(ONLINE_REPLAY_STORE)) {
        database.createObjectStore(ONLINE_REPLAY_STORE, { keyPath: 'matchId' });
      }
    };
    request.onsuccess = () => {
      globalThis.clearTimeout(timeout);
      if (blocked) {
        request.result.close();
        return;
      }
      const database = request.result;
      const invalidateConnection = () => {
        void databaseConnection?.then((current) => {
          if (current === database) databaseConnection = null;
        }, () => {});
      };
      database.onversionchange = () => { database.close(); invalidateConnection(); };
      database.onclose = invalidateConnection;
      resolve(database);
    };
    request.onerror = () => {
      globalThis.clearTimeout(timeout);
      reject(request.error ?? new Error('无法打开本机存档'));
    };
    request.onblocked = () => {
      globalThis.clearTimeout(timeout);
      blocked = true;
      reject(new Error('本机存档升级被其他页面阻塞，请关闭较旧的游戏标签后重试'));
    };
  });
}

// A browser storage service can stall after opening the database. Keep the
// profile locked until the read succeeds, and expose the existing retry UI.
function boundReadTransaction(transaction: IDBTransaction, reject: (reason: Error) => void) {
  const timeout = globalThis.setTimeout(() => {
    reject(new Error('读取本机存档超时，请重试'));
    try { transaction.abort(); } catch { /* The transaction may already have finished. */ }
  }, 15_000);
  const clear = () => globalThis.clearTimeout(timeout);
  for (const event of ['complete', 'abort', 'error']) transaction.addEventListener(event, clear, { once: true });
}

export function normalizePlayerProgress(value: unknown): PlayerProgress | null {
  if (!value || typeof value !== 'object') return null;

  const candidate = value as {
    schemaVersion?: number;
    lastCaseId?: unknown;
    completedCaseIds?: unknown;
    bestScores?: unknown;
    completionCounts?: unknown;
    tutorialCompleted?: unknown;
    builderSelection?: unknown;
    builderCompleted?: unknown;
    completedLessonIds?: unknown;
    builderCompletedChallengeIds?: unknown;
    completedChapterIds?: unknown;
    builderResults?: unknown;
    completedWorldMissionIds?: unknown;
    towerDefenseBestScore?: unknown;
    towerDefenseWins?: unknown;
    towerDefenseBestReplay?: unknown;
    towerDefenseCheckpoint?: unknown;
    bootEscapeBestScore?: unknown;
    bootEscapeCompletions?: unknown;
    bootEscapeRuns?: unknown;
    bootEscapeCheckpoint?: unknown;
    freeLabCheckpoint?: unknown;
    precisionArenaCheckpoint?: unknown;
    clinicCheckpoint?: unknown;
    adventureCheckpoint?: unknown;
    sharedComputer?: unknown;
    worldMissionReplays?: unknown;
    replayLibrary?: unknown;
    clinicCaseRecords?: unknown;
  };
  const schemaVersion = candidate.schemaVersion;
  const bestScores = candidate.bestScores;
  const completionCounts = candidate.completionCounts;
  const isNumericRecord = (entry: unknown): entry is Record<string, number> =>
    entry !== null &&
    typeof entry === 'object' &&
    !Array.isArray(entry) &&
    Object.values(entry).every((score) => typeof score === 'number' && Number.isFinite(score));

  if (
    typeof schemaVersion !== 'number' || ![1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26].includes(schemaVersion) ||
    typeof candidate.lastCaseId !== 'string' ||
    !Array.isArray(candidate.completedCaseIds) ||
    !isNumericRecord(bestScores) ||
    !isNumericRecord(completionCounts)
  ) return null;

  const completedCaseIds = candidate.completedCaseIds.filter((id): id is string => typeof id === 'string');
  const towerDefenseBestScore = schemaVersion >= 10 && typeof candidate.towerDefenseBestScore === 'number' && Number.isFinite(candidate.towerDefenseBestScore)
    ? Math.max(0, Math.min(100, Math.round(candidate.towerDefenseBestScore)))
    : 0;
  const towerDefenseBestReplay = schemaVersion >= 13 ? normalizeTowerDefenseReplay(candidate.towerDefenseBestReplay) : null;
  const replayedBestDefense = towerDefenseBestReplay ? replayTowerDefense(towerDefenseBestReplay) : null;
  const validatedTowerDefenseBestReplay = replayedBestDefense?.accepted && replayedBestDefense.matchesFinalState &&
    replayedBestDefense.state.score === towerDefenseBestScore ? towerDefenseBestReplay : null;
  const completedLessonIds = schemaVersion >= 4 && Array.isArray(candidate.completedLessonIds)
    ? candidate.completedLessonIds.filter((id): id is string => typeof id === 'string')
    : [];
  const builderResults: Record<string, BuildSubmission> = {};
  if (schemaVersion >= 7 && candidate.builderResults && typeof candidate.builderResults === 'object' && !Array.isArray(candidate.builderResults)) {
    for (const [challengeId, rawResult] of Object.entries(candidate.builderResults)) {
      if (!buildChallenges.some((challenge) => challenge.id === challengeId) || !rawResult || typeof rawResult !== 'object') continue;
      const result = rawResult as Record<string, unknown>;
      if (typeof result.score !== 'number' || !Number.isFinite(result.score) || result.score < 0 || result.score > 100) continue;
      const selection = normalizeBuildSelection(result.selection);
      const fallbackChallenge = buildChallenges.find((item) => item.id === challengeId);
      if (!fallbackChallenge) continue;
      const savedChallenge = schemaVersion >= 17 && result.challengeSnapshot && typeof result.challengeSnapshot === 'object'
        ? buildChallengeWorldDocumentSchema.safeParse({ schemaVersion: 1, worldId: challengeId.toLowerCase(), challenge: result.challengeSnapshot })
        : null;
      const challenge = savedChallenge?.success ? savedChallenge.data.challenge as BuildChallenge : fallbackChallenge;
      const contentVersion = schemaVersion >= 17 && typeof result.contentVersion === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]{2,99}$/.test(result.contentVersion)
        ? result.contentVersion
        : 'builtin-build-v1';
      const savedCatalogVersion = result.hardwareCatalogVersion === 1 || result.hardwareCatalogVersion === 2 || result.hardwareCatalogVersion === 3 || result.hardwareCatalogVersion === 4 || result.hardwareCatalogVersion === 5 || result.hardwareCatalogVersion === 6 || result.hardwareCatalogVersion === 7 || result.hardwareCatalogVersion === 8 || result.hardwareCatalogVersion === 9 || result.hardwareCatalogVersion === 10 || result.hardwareCatalogVersion === 11 || result.hardwareCatalogVersion === 12
        ? result.hardwareCatalogVersion
        : typeof result.contentVersion === 'string' && /(?:-hw(1[0-2]|[23456789])|builtin-build-v(1[0-2]|[23456789]))$/.test(result.contentVersion)
          ? Number(result.contentVersion.match(/(?:-hw(1[0-2]|[23456789])|builtin-build-v(1[0-2]|[23456789]))$/)?.slice(1).find(Boolean)) as 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12
          : 1;
      const evaluation = evaluateBuild(selection, challenge, savedCatalogVersion);
      builderResults[challengeId] = {
        selection,
        score: evaluation.score,
        performanceScore: evaluation.performanceScore,
        stabilityScore: evaluation.stabilityScore,
        efficiencyScore: evaluation.efficiencyScore,
        estimatedSystemPowerW: evaluation.estimatedSystemPowerW,
        powerHeadroomW: evaluation.powerHeadroomW,
        usableMemoryGb: evaluation.usableMemoryGb,
        ...(evaluation.batteryRuntimeMinutes !== undefined ? { batteryRuntimeMinutes: evaluation.batteryRuntimeMinutes } : {}),
        ...(evaluation.adapterHeadroomW !== undefined ? { adapterHeadroomW: evaluation.adapterHeadroomW } : {}),
        ...(evaluation.caseAirflowCfm !== undefined ? { caseAirflowCfm: evaluation.caseAirflowCfm } : {}),
        ...(evaluation.powerCableIntegrityPercent !== undefined ? { powerCableIntegrityPercent: evaluation.powerCableIntegrityPercent } : {}),
        ...(evaluation.storageControllerTemperatureC !== undefined ? { storageControllerTemperatureC: evaluation.storageControllerTemperatureC } : {}),
        ...(evaluation.storageThermalThrottlePercent !== undefined ? { storageThermalThrottlePercent: evaluation.storageThermalThrottlePercent } : {}),
        ...(evaluation.storageHeatsinkEfficiencyPercent !== undefined ? { storageHeatsinkEfficiencyPercent: evaluation.storageHeatsinkEfficiencyPercent } : {}),
        ...(evaluation.storageThermallyLimitedReadMbps !== undefined ? { storageThermallyLimitedReadMbps: evaluation.storageThermallyLimitedReadMbps } : {}),
        ...(evaluation.displayWidthPx !== undefined ? { displayWidthPx: evaluation.displayWidthPx } : {}),
        ...(evaluation.displayHeightPx !== undefined ? { displayHeightPx: evaluation.displayHeightPx } : {}),
        ...(evaluation.displayRefreshHz !== undefined ? { displayRefreshHz: evaluation.displayRefreshHz } : {}),
        ...(evaluation.motherboardVrmTemperatureC !== undefined ? { motherboardVrmTemperatureC: evaluation.motherboardVrmTemperatureC } : {}),
        ...(evaluation.motherboardVrmPowerLimitPercent !== undefined ? { motherboardVrmPowerLimitPercent: evaluation.motherboardVrmPowerLimitPercent } : {}),
        ...(evaluation.motherboardVrmCoolingEfficiencyPercent !== undefined ? { motherboardVrmCoolingEfficiencyPercent: evaluation.motherboardVrmCoolingEfficiencyPercent } : {}),
        ...(evaluation.effectiveCpuTier !== undefined ? { effectiveCpuTier: evaluation.effectiveCpuTier } : {}),
        ...(evaluation.networkThroughputMbps !== undefined ? { networkThroughputMbps: evaluation.networkThroughputMbps } : {}),
        ...(evaluation.networkLatencyMs !== undefined ? { networkLatencyMs: evaluation.networkLatencyMs } : {}),
        ...(evaluation.networkPacketLossPercent !== undefined ? { networkPacketLossPercent: evaluation.networkPacketLossPercent } : {}),
        challengeSnapshot: { ...challenge, workloadWeights: { ...challenge.workloadWeights } },
        contentVersion,
        hardwareCatalogVersion: savedCatalogVersion,
      };
    }
  }

  const towerDefenseCheckpoint = schemaVersion >= 20 ? normalizeTowerDefenseCheckpoint(candidate.towerDefenseCheckpoint) : null;
  const bootEscapeCheckpoint = schemaVersion >= 21 ? normalizeBootEscapeCheckpoint(candidate.bootEscapeCheckpoint) : null;
  const freeLabCheckpoint = schemaVersion >= 21 ? normalizeFreeLabCheckpoint(candidate.freeLabCheckpoint) : null;
  const precisionArenaCheckpoint = schemaVersion >= 22 ? normalizePrecisionArenaCheckpoint(candidate.precisionArenaCheckpoint) : null;
  const clinicCheckpoint = schemaVersion >= 23 ? normalizeClinicCheckpoint(candidate.clinicCheckpoint) : null;
  const adventureCheckpoint = schemaVersion >= 24 ? normalizeAdventureCheckpoint(candidate.adventureCheckpoint) : null;
  const sharedComputer = schemaVersion >= 25 && isComputerSnapshot(candidate.sharedComputer)
    ? upgradeComputerState(candidate.sharedComputer)
    : upgradeComputerState(restoreAdventureCheckpoint(adventureCheckpoint)?.computer ??
      freeLabCheckpoint?.computer ??
      restoreBootEscapeCheckpoint(bootEscapeCheckpoint)?.machine ??
      restorePrecisionArenaCheckpoint(precisionArenaCheckpoint)?.computer ??
      createComputerState(51029, 'game-1080p'));
  if (schemaVersion >= 25 && !isComputerSnapshot(candidate.sharedComputer)) return null;

  const worldMissionReplays = schemaVersion >= 12 ? normalizeWorldMissionReplays(candidate.worldMissionReplays) : {};
  const replayLibrary = normalizeReplayLibrary(schemaVersion >= 26 ? candidate.replayLibrary : null);
  if (!replayLibrary.adventure) {
    const latestAdventureReplay = Object.values(worldMissionReplays)
      .filter((replay): replay is WorldMissionReplay => Boolean(replay))
      .sort((left, right) => right.createdAt - left.createdAt)[0];
    if (latestAdventureReplay) replayLibrary.adventure = createAdventureReplayEnvelope(latestAdventureReplay);
  }
  if (!replayLibrary['tower-defense'] && validatedTowerDefenseBestReplay) {
    replayLibrary['tower-defense'] = createTowerDefenseReplayEnvelope(validatedTowerDefenseBestReplay);
  }

  return {
    schemaVersion: CURRENT_SAVE_SCHEMA_VERSION,
    sharedComputer,
    lastCaseId: candidate.lastCaseId,
    completedCaseIds,
    bestScores: { ...bestScores },
    completionCounts: { ...completionCounts },
    tutorialCompleted: schemaVersion >= 2 && candidate.tutorialCompleted === true,
    builderSelection: normalizeBuildSelection(candidate.builderSelection),
    builderCompleted: schemaVersion >= 3 && candidate.builderCompleted === true,
    completedLessonIds,
    builderCompletedChallengeIds: schemaVersion >= 5 && Array.isArray(candidate.builderCompletedChallengeIds)
      ? candidate.builderCompletedChallengeIds.filter((id): id is string => buildChallenges.some((challenge) => challenge.id === id))
      : schemaVersion >= 3 && candidate.builderCompleted ? ['BUILD-1080P-001'] : [],
    completedChapterIds: getCompletedChapterIds(completedLessonIds, completedCaseIds),
    builderResults,
    completedWorldMissionIds: schemaVersion >= 9 && Array.isArray(candidate.completedWorldMissionIds)
      ? candidate.completedWorldMissionIds.filter((id): id is string => typeof id === 'string' && WORLD_MISSION_IDS.has(id))
      : [],
    towerDefenseBestScore,
    towerDefenseWins: schemaVersion >= 10 && typeof candidate.towerDefenseWins === 'number' && Number.isInteger(candidate.towerDefenseWins)
      ? Math.max(0, candidate.towerDefenseWins)
      : 0,
    towerDefenseBestReplay: validatedTowerDefenseBestReplay,
    towerDefenseCheckpoint,
    bootEscapeBestScore: schemaVersion >= 11 && typeof candidate.bootEscapeBestScore === 'number' && Number.isFinite(candidate.bootEscapeBestScore)
      ? Math.max(0, Math.min(100, Math.round(candidate.bootEscapeBestScore)))
      : 0,
    bootEscapeCompletions: schemaVersion >= 11 && typeof candidate.bootEscapeCompletions === 'number' && Number.isInteger(candidate.bootEscapeCompletions)
      ? Math.max(0, candidate.bootEscapeCompletions)
      : 0,
    bootEscapeRuns: schemaVersion >= 15 ? normalizeBootEscapeRuns(candidate.bootEscapeRuns) : [],
    bootEscapeCheckpoint,
    freeLabCheckpoint,
    precisionArenaCheckpoint,
    clinicCheckpoint,
    adventureCheckpoint,
    worldMissionReplays,
    replayLibrary,
    clinicCaseRecords: schemaVersion >= 16 ? normalizeClinicCaseRecords(candidate.clinicCaseRecords) : [],
  };
}

export async function loadPlayerProgress(firstCaseId: string): Promise<{
  progress: PlayerProgress;
  hasSavedData: boolean;
  recovery: SaveRecovery | null;
}> {
  const database = await openDatabase();

  try {
    const activeRecovery = await readActiveSaveRecovery(database);
    const record = await new Promise<unknown>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, 'readonly');
      boundReadTransaction(transaction, reject);
      const request = transaction.objectStore(STORE_NAME).get(PROFILE_KEY);
      let result: unknown;
      request.onsuccess = () => {
        result = request.result;
      };
      request.onerror = () => reject(request.error ?? new Error('读取本机存档失败'));
      transaction.oncomplete = () => resolve(result);
      transaction.onerror = () => reject(transaction.error ?? new Error('读取本机存档失败'));
      transaction.onabort = () => reject(transaction.error ?? new Error('读取本机存档已中断'));
    });

    const normalizedProgress = normalizePlayerProgress(record);
    const damagedSections = normalizedProgress && isRecord(record)
      ? getDamagedSaveSections(record, normalizedProgress)
      : [];
    if (normalizedProgress && damagedSections.length === 0) {
      return { progress: normalizedProgress, hasSavedData: true, recovery: activeRecovery };
    }

    if (record === undefined) {
      return { progress: createEmptyProgress(firstCaseId), hasSavedData: false, recovery: activeRecovery };
    }

    const recovered = salvageCorruptedProgress(record, firstCaseId);
    let recovery = activeRecovery;
    if (!recovery) {
      try {
        recovery = await archiveCorruptedProgress(database, record, recovered?.sections ?? [], damagedSections);
      } catch {
        recovery = {
          id: null,
          detectedAt: new Date().toISOString(),
          backupStored: false,
          snapshot: record,
          recoveredSections: recovered?.sections ?? [],
          damagedSections,
        };
      }
    }
    return {
      progress: recovered?.progress ?? createEmptyProgress(firstCaseId),
      hasSavedData: recovered !== null,
      recovery,
    };
  } finally {
    releaseDatabase(database);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

// A valid profile can still contain a damaged nested checkpoint. Preserve the
// original before the normalizer discards that checkpoint.
export function getDamagedSaveSections(value: unknown, progress: PlayerProgress): string[] {
  if (!isRecord(value) || typeof value.schemaVersion !== 'number') return [];
  const record = value;
  const version = record.schemaVersion as number;
  const checkpoints = [
    ['towerDefenseCheckpoint', 20, '硬件防线断点'],
    ['bootEscapeCheckpoint', 21, '启动密室断点'],
    ['freeLabCheckpoint', 21, '自由实验断点'],
    ['precisionArenaCheckpoint', 22, '竞技断点'],
    ['clinicCheckpoint', 23, '门诊断点'],
    ['adventureCheckpoint', 24, '冒险断点'],
  ] as const;
  const damaged: string[] = checkpoints.filter(([key, introduced]) =>
    version >= introduced && record[key] != null && progress[key] === null).map(([, , label]) => label);
  // Defense replays carry their own release and must survive a cloud round trip.
  // Preserve the original save if normalization rejects either copy.
  if (version >= 13 && record.towerDefenseBestReplay != null && !progress.towerDefenseBestReplay) {
    damaged.push('硬件防线最佳回放');
  }
  if (version >= 26 && isRecord(record.replayLibrary) && record.replayLibrary['tower-defense'] != null &&
      normalizeReplayEnvelope(record.replayLibrary['tower-defense'])?.mode !== 'tower-defense') {
    damaged.push('硬件防线回放库');
  }
  if (version >= 26 && isRecord(record.replayLibrary) && record.replayLibrary['free-lab'] != null &&
      normalizeReplayEnvelope(record.replayLibrary['free-lab'])?.mode !== 'free-lab') {
    damaged.push('自由实验回放库');
  }
  return damaged;
}

function sanitizeNumberRecord(value: unknown, integerOnly = false): Record<string, number> {
  if (!isRecord(value)) return {};
  return Object.fromEntries(Object.entries(value).filter((entry): entry is [string, number] =>
    typeof entry[1] === 'number' && Number.isFinite(entry[1]) && entry[1] >= 0 && (!integerOnly || Number.isInteger(entry[1]))));
}

function inferRecoverySchemaVersion(record: Record<string, unknown>): number {
  const rawVersion = record.schemaVersion;
  if (typeof rawVersion === 'number' && Number.isInteger(rawVersion) && rawVersion >= 1 && rawVersion <= 26) {
    return rawVersion === 25 && !isComputerSnapshot(record.sharedComputer) ? 24 : rawVersion;
  }
  if ('towerDefenseCheckpoint' in record) return 20;
  if ('clinicCaseRecords' in record) return 19;
  if ('worldMissionReplays' in record) return 18;
  if ('bootEscapeRuns' in record) return 15;
  if ('completedWorldMissionIds' in record) return 9;
  if ('builderResults' in record) return 7;
  if ('completedLessonIds' in record) return 4;
  if ('builderCompleted' in record) return 3;
  if ('tutorialCompleted' in record) return 2;
  return 1;
}

function salvageCorruptedProgress(value: unknown, firstCaseId: string): { progress: PlayerProgress; sections: string[] } | null {
  if (!isRecord(value)) return null;
  const candidate = {
    ...value,
    schemaVersion: inferRecoverySchemaVersion(value),
    lastCaseId: typeof value.lastCaseId === 'string' && value.lastCaseId.length <= 100 ? value.lastCaseId : firstCaseId,
    completedCaseIds: Array.isArray(value.completedCaseIds) ? value.completedCaseIds.filter((id): id is string => typeof id === 'string') : [],
    bestScores: sanitizeNumberRecord(value.bestScores),
    completionCounts: sanitizeNumberRecord(value.completionCounts, true),
  };
  const progress = normalizePlayerProgress(candidate);
  if (!progress) return null;
  const sections: string[] = [];
  if (progress.completedCaseIds.length) sections.push('病例通关记录');
  if (Object.keys(progress.bestScores).length) sections.push('历史最高分');
  if (progress.completedLessonIds.length) sections.push('硬件学院进度');
  if (progress.completedWorldMissionIds.length) sections.push('冒险区域进度');
  if (Object.keys(progress.builderResults).length || progress.builderCompletedChallengeIds.length) sections.push('装机挑战进度');
  if (progress.bootEscapeRuns.length || progress.bootEscapeCompletions) sections.push('启动密室战绩');
  if (progress.towerDefenseWins || progress.towerDefenseBestReplay) sections.push('硬件防线战绩');
  if (progress.worldMissionReplays && Object.keys(progress.worldMissionReplays).length) sections.push('冒险回放');
  if (progress.clinicCaseRecords.length) sections.push('门诊档案');
  if (progress.towerDefenseCheckpoint || progress.bootEscapeCheckpoint || progress.freeLabCheckpoint ||
      progress.precisionArenaCheckpoint || progress.clinicCheckpoint || progress.adventureCheckpoint) sections.push('可验证的任务断点');
  return { progress, sections };
}

function readActiveSaveRecovery(database: IDBDatabase): Promise<SaveRecovery | null> {
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(SAVE_RECOVERY_STORE, 'readonly');
    boundReadTransaction(transaction, reject);
    const request = transaction.objectStore(SAVE_RECOVERY_STORE).getAll();
    let active: StoredSaveRecovery | null = null;
    request.onsuccess = () => {
      const recoveries = request.result.filter((value): value is StoredSaveRecovery =>
        isRecord(value) && value.resolvedAt === null && typeof value.detectedAt === 'string' && Array.isArray(value.recoveredSections));
      recoveries.sort((left, right) => right.detectedAt.localeCompare(left.detectedAt));
      active = recoveries[0] ?? null;
    };
    request.onerror = () => reject(request.error ?? new Error('读取隔离存档失败'));
    transaction.oncomplete = () => resolve(active ? {
      id: active.id,
      detectedAt: active.detectedAt,
      backupStored: true,
      snapshot: active.snapshot,
      recoveredSections: active.recoveredSections,
      damagedSections: active.damagedSections,
    } : null);
    transaction.onerror = () => reject(transaction.error ?? new Error('读取隔离存档失败'));
    transaction.onabort = () => reject(transaction.error ?? new Error('读取隔离存档已中断'));
  });
}

function archiveCorruptedProgress(database: IDBDatabase, snapshot: unknown, recoveredSections: string[], damagedSections: string[] = []): Promise<SaveRecovery> {
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(SAVE_RECOVERY_STORE, 'readwrite');
    const store = transaction.objectStore(SAVE_RECOVERY_STORE);
    const read = store.getAll();
    let recovery: StoredSaveRecovery | null = null;
    read.onsuccess = () => {
      const existing = read.result.filter((value): value is StoredSaveRecovery =>
        isRecord(value) && value.resolvedAt === null && typeof value.detectedAt === 'string');
      existing.sort((left, right) => right.detectedAt.localeCompare(left.detectedAt));
      if (existing[0]) {
        recovery = existing[0];
        return;
      }
      const id = `recovery-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      recovery = { id, detectedAt: new Date().toISOString(), backupStored: true, snapshot, recoveredSections, damagedSections, resolvedAt: null };
      store.put(recovery, id);
    };
    read.onerror = () => reject(read.error ?? new Error('无法检查已隔离的存档'));
    transaction.oncomplete = () => {
      if (!recovery) { reject(new Error('没有生成或找到隔离存档')); return; }
      resolve(recovery);
    };
    transaction.onerror = () => reject(transaction.error ?? new Error('无法隔离损坏存档'));
    transaction.onabort = () => reject(transaction.error ?? new Error('隔离损坏存档已中断'));
  });
}

export async function savePlayerProgress(progress: PlayerProgress): Promise<void> {
  const database = await openDatabase();

  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, 'readwrite');
      transaction.objectStore(STORE_NAME).put(progress, PROFILE_KEY);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error('保存本机进度失败'));
      transaction.onabort = () => reject(transaction.error ?? new Error('保存本机进度已中断'));
    });
  } finally {
    releaseDatabase(database);
  }
}

export async function loadImportedOnlineReplays(): Promise<ImportedOnlineReplay[]> {
  const database = await openDatabase();
  try {
    return await new Promise<ImportedOnlineReplay[]>((resolve, reject) => {
      const transaction = database.transaction(ONLINE_REPLAY_STORE, 'readonly');
      const request = transaction.objectStore(ONLINE_REPLAY_STORE).getAll();
      let replays: ImportedOnlineReplay[] = [];
      request.onsuccess = () => { replays = normalizeImportedOnlineReplays(request.result); };
      request.onerror = () => reject(request.error ?? new Error('读取线上回放失败'));
      transaction.oncomplete = () => resolve(replays);
      transaction.onerror = () => reject(transaction.error ?? new Error('读取线上回放失败'));
      transaction.onabort = () => reject(transaction.error ?? new Error('读取线上回放已中断'));
    });
  } finally {
    releaseDatabase(database);
  }
}

export async function saveImportedOnlineReplayRecord(value: unknown): Promise<ImportedOnlineReplay[]> {
  const replay = normalizeImportedOnlineReplay(value);
  if (!replay) throw new Error('线上战报格式无效或超过本机保存上限');
  const database = await openDatabase();
  try {
    return await new Promise<ImportedOnlineReplay[]>((resolve, reject) => {
      const transaction = database.transaction(ONLINE_REPLAY_STORE, 'readwrite');
      const store = transaction.objectStore(ONLINE_REPLAY_STORE);
      store.put(replay);
      const request = store.getAll();
      let retained: ImportedOnlineReplay[] = [];
      request.onsuccess = () => {
        retained = normalizeImportedOnlineReplays(request.result).slice(0, MAX_IMPORTED_ONLINE_REPLAYS);
        const retainedIds = new Set(retained.map(({ matchId }) => matchId));
        for (const raw of request.result) {
          if (raw && typeof raw === 'object' && typeof raw.matchId === 'string' && !retainedIds.has(raw.matchId)) {
            store.delete(raw.matchId);
          }
        }
      };
      request.onerror = () => reject(request.error ?? new Error('整理线上回放失败'));
      transaction.oncomplete = () => resolve(retained);
      transaction.onerror = () => reject(transaction.error ?? new Error('保存线上回放失败'));
      transaction.onabort = () => reject(transaction.error ?? new Error('保存线上回放已中断'));
    });
  } finally {
    releaseDatabase(database);
  }
}

export async function removeImportedOnlineReplayRecord(matchId: string): Promise<void> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(matchId)) return;
  const database = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(ONLINE_REPLAY_STORE, 'readwrite');
      transaction.objectStore(ONLINE_REPLAY_STORE).delete(matchId);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error('移除线上回放失败'));
      transaction.onabort = () => reject(transaction.error ?? new Error('移除线上回放已中断'));
    });
  } finally {
    releaseDatabase(database);
  }
}

export async function resolveSaveRecovery(progress: PlayerProgress, recoveryId: string | null): Promise<void> {
  const database = await openDatabase();
  try {
    if (!recoveryId) {
      await new Promise<void>((resolve, reject) => {
        const transaction = database.transaction(STORE_NAME, 'readwrite');
        transaction.objectStore(STORE_NAME).put(progress, PROFILE_KEY);
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error ?? new Error('保存恢复后的进度失败'));
        transaction.onabort = () => reject(transaction.error ?? new Error('保存恢复后的进度已中断'));
      });
      return;
    }
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction([STORE_NAME, SAVE_RECOVERY_STORE], 'readwrite');
      transaction.objectStore(STORE_NAME).put(progress, PROFILE_KEY);
      const store = transaction.objectStore(SAVE_RECOVERY_STORE);
      const request = store.get(recoveryId);
      request.onsuccess = () => {
        if (!isRecord(request.result)) return;
        store.put({ ...request.result, resolvedAt: new Date().toISOString() }, recoveryId);
      };
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error('保存恢复后的进度失败'));
      transaction.onabort = () => reject(transaction.error ?? new Error('保存恢复后的进度已中断'));
    });
  } finally {
    releaseDatabase(database);
  }
}

export type CloudSyncCheckpoint = { revision: number; progress: PlayerProgress };

export async function loadCloudSyncCheckpoint(accountId: string): Promise<CloudSyncCheckpoint | null> {
  const database = await openDatabase();
  try {
    return await new Promise<CloudSyncCheckpoint | null>((resolve, reject) => {
      const transaction = database.transaction(CLOUD_CHECKPOINT_STORE, 'readonly');
      const request = transaction.objectStore(CLOUD_CHECKPOINT_STORE).get(accountId);
      let value: unknown;
      request.onsuccess = () => { value = request.result; };
      request.onerror = () => reject(request.error ?? new Error('读取云同步检查点失败'));
      transaction.oncomplete = () => {
        if (!value || typeof value !== 'object') { resolve(null); return; }
        const candidate = value as { revision?: unknown; progress?: unknown };
        const progress = normalizePlayerProgress(candidate.progress);
        if (!progress || getDamagedSaveSections(candidate.progress, progress).length ||
            typeof candidate.revision !== 'number' || !Number.isInteger(candidate.revision) || candidate.revision < 0) {
          resolve(null);
          return;
        }
        resolve({ revision: candidate.revision, progress });
      };
      transaction.onerror = () => reject(transaction.error ?? new Error('读取云同步检查点失败'));
      transaction.onabort = () => reject(transaction.error ?? new Error('读取云同步检查点已中断'));
    });
  } finally { releaseDatabase(database); }
}

export async function saveCloudSyncCheckpoint(accountId: string, checkpoint: CloudSyncCheckpoint): Promise<void> {
  const database = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(CLOUD_CHECKPOINT_STORE, 'readwrite');
      transaction.objectStore(CLOUD_CHECKPOINT_STORE).put(checkpoint, accountId);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error('保存云同步检查点失败'));
      transaction.onabort = () => reject(transaction.error ?? new Error('保存云同步检查点已中断'));
    });
  } finally { releaseDatabase(database); }
}

export async function clearCloudSyncCheckpoint(accountId: string): Promise<void> {
  const database = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(CLOUD_CHECKPOINT_STORE, 'readwrite');
      transaction.objectStore(CLOUD_CHECKPOINT_STORE).delete(accountId);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error('清理云同步检查点失败'));
      transaction.onabort = () => reject(transaction.error ?? new Error('清理云同步检查点已中断'));
    });
  } finally { releaseDatabase(database); }
}

export function resolveSavedCase(progress: PlayerProgress, cases: GameCase[]): string {
  return cases.some((gameCase) => gameCase.id === progress.lastCaseId)
    ? progress.lastCaseId
    : cases[0].id;
}
