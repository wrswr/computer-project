import type { GameCase } from '../game/types';
import { buildChallenges, defaultBuildSelection, normalizeBuildSelection, type BuildSelection, type BuildSubmission } from '../content/hardware';
import { evaluateBuild } from '../simulation/build-compatibility';
import { getCompletedChapterIds } from '../content/campaign';
import { normalizeWorldMissionReplays, type WorldMissionReplay } from '../game/mission-replay';
import { normalizeTowerDefenseReplay, replayTowerDefense, type TowerDefenseReplay } from '../simulation/tower-defense';
import { normalizeBootEscapeRuns, type BootEscapeRun } from '../simulation/boot-escape';
import { normalizeClinicCaseRecords, type ClinicCaseRecord } from '../game/clinic-record';
import { buildChallengeWorldDocumentSchema } from '../../apps/api/builder-content.mjs';
import type { BuildChallenge } from '../content/hardware';

const DATABASE_NAME = 'pc-world';
const DATABASE_VERSION = 3;
const STORE_NAME = 'player-progress';
const CLOUD_CHECKPOINT_STORE = 'cloud-sync-checkpoints';
const SAVE_RECOVERY_STORE = 'save-recovery';
const PROFILE_KEY = 'local-player';
const WORLD_MISSION_IDS = new Set([
  'cpu', 'gpu', 'memory', 'storage', 'cooling', 'psu', 'motherboard', 'case',
  'network', 'firmware', 'operatingSystem', 'driver', 'display',
]);

export type PlayerProgress = {
  schemaVersion: 19;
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
  bootEscapeBestScore: number;
  bootEscapeCompletions: number;
  bootEscapeRuns: BootEscapeRun[];
  worldMissionReplays: Partial<Record<string, WorldMissionReplay>>;
  clinicCaseRecords: ClinicCaseRecord[];
};

export type SaveRecovery = {
  id: string | null;
  detectedAt: string;
  backupStored: boolean;
  snapshot: unknown;
  recoveredSections: string[];
};

type StoredSaveRecovery = SaveRecovery & { resolvedAt: string | null };

export function createEmptyProgress(firstCaseId: string): PlayerProgress {
  return {
    schemaVersion: 19,
    lastCaseId: firstCaseId,
    completedCaseIds: [],
    bestScores: {},
    completionCounts: {},
    tutorialCompleted: false,
    builderSelection: { ...defaultBuildSelection },
    builderCompleted: false,
    completedLessonIds: [],
    builderCompletedChallengeIds: [],
    completedChapterIds: [],
    builderResults: {},
    completedWorldMissionIds: [],
    towerDefenseBestScore: 0,
    towerDefenseWins: 0,
    towerDefenseBestReplay: null,
    bootEscapeBestScore: 0,
    bootEscapeCompletions: 0,
    bootEscapeRuns: [],
    worldMissionReplays: {},
    clinicCaseRecords: [],
  };
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('当前浏览器不支持 IndexedDB'));
      return;
    }

    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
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
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('无法打开本机存档'));
    request.onblocked = () => reject(new Error('本机存档升级被其他页面阻塞'));
  });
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
    bootEscapeBestScore?: unknown;
    bootEscapeCompletions?: unknown;
    bootEscapeRuns?: unknown;
    worldMissionReplays?: unknown;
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
    typeof schemaVersion !== 'number' || ![1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19].includes(schemaVersion) ||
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
      if ((challengeId !== 'BUILD-1080P-001' && challengeId !== 'BUILD-VRAM-003' && challengeId !== 'BUILD-CREATOR-002') || !rawResult || typeof rawResult !== 'object') continue;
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
      const savedCatalogVersion = result.hardwareCatalogVersion === 1 || result.hardwareCatalogVersion === 2
        ? result.hardwareCatalogVersion
        : typeof result.contentVersion === 'string' && /(?:-hw2|builtin-build-v2)$/.test(result.contentVersion)
          ? 2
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
        challengeSnapshot: { ...challenge, workloadWeights: { ...challenge.workloadWeights } },
        contentVersion,
        hardwareCatalogVersion: savedCatalogVersion,
      };
    }
  }

  return {
    schemaVersion: 19,
    lastCaseId: candidate.lastCaseId,
    completedCaseIds,
    bestScores: { ...bestScores },
    completionCounts: { ...completionCounts },
    tutorialCompleted: schemaVersion >= 2 && candidate.tutorialCompleted === true,
    builderSelection: normalizeBuildSelection(candidate.builderSelection),
    builderCompleted: schemaVersion >= 3 && candidate.builderCompleted === true,
    completedLessonIds,
    builderCompletedChallengeIds: schemaVersion >= 5 && Array.isArray(candidate.builderCompletedChallengeIds)
      ? candidate.builderCompletedChallengeIds.filter((id): id is string => id === 'BUILD-1080P-001' || id === 'BUILD-VRAM-003' || id === 'BUILD-CREATOR-002')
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
    bootEscapeBestScore: schemaVersion >= 11 && typeof candidate.bootEscapeBestScore === 'number' && Number.isFinite(candidate.bootEscapeBestScore)
      ? Math.max(0, Math.min(100, Math.round(candidate.bootEscapeBestScore)))
      : 0,
    bootEscapeCompletions: schemaVersion >= 11 && typeof candidate.bootEscapeCompletions === 'number' && Number.isInteger(candidate.bootEscapeCompletions)
      ? Math.max(0, candidate.bootEscapeCompletions)
      : 0,
    bootEscapeRuns: schemaVersion >= 15 ? normalizeBootEscapeRuns(candidate.bootEscapeRuns) : [],
    worldMissionReplays: schemaVersion >= 12 ? normalizeWorldMissionReplays(candidate.worldMissionReplays) : {},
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
    if (normalizedProgress) {
      return { progress: normalizedProgress, hasSavedData: true, recovery: activeRecovery };
    }

    if (record === undefined) {
      return { progress: createEmptyProgress(firstCaseId), hasSavedData: false, recovery: activeRecovery };
    }

    const recovered = salvageCorruptedProgress(record, firstCaseId);
    let recovery = activeRecovery;
    if (!recovery) {
      try {
        recovery = await archiveCorruptedProgress(database, record, recovered?.sections ?? []);
      } catch {
        recovery = {
          id: null,
          detectedAt: new Date().toISOString(),
          backupStored: false,
          snapshot: record,
          recoveredSections: recovered?.sections ?? [],
        };
      }
    }
    return {
      progress: recovered?.progress ?? createEmptyProgress(firstCaseId),
      hasSavedData: recovered !== null,
      recovery,
    };
  } finally {
    database.close();
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function sanitizeNumberRecord(value: unknown, integerOnly = false): Record<string, number> {
  if (!isRecord(value)) return {};
  return Object.fromEntries(Object.entries(value).filter((entry): entry is [string, number] =>
    typeof entry[1] === 'number' && Number.isFinite(entry[1]) && entry[1] >= 0 && (!integerOnly || Number.isInteger(entry[1]))));
}

function inferRecoverySchemaVersion(record: Record<string, unknown>): number {
  const rawVersion = record.schemaVersion;
  if (typeof rawVersion === 'number' && Number.isInteger(rawVersion) && rawVersion >= 1 && rawVersion <= 19) return rawVersion;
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
  return { progress, sections };
}

function readActiveSaveRecovery(database: IDBDatabase): Promise<SaveRecovery | null> {
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(SAVE_RECOVERY_STORE, 'readonly');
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
    } : null);
    transaction.onerror = () => reject(transaction.error ?? new Error('读取隔离存档失败'));
    transaction.onabort = () => reject(transaction.error ?? new Error('读取隔离存档已中断'));
  });
}

function archiveCorruptedProgress(database: IDBDatabase, snapshot: unknown, recoveredSections: string[]): Promise<SaveRecovery> {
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
      recovery = { id, detectedAt: new Date().toISOString(), backupStored: true, snapshot, recoveredSections, resolvedAt: null };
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
    database.close();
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
    database.close();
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
        if (!progress || typeof candidate.revision !== 'number' || !Number.isInteger(candidate.revision) || candidate.revision < 0) {
          resolve(null);
          return;
        }
        resolve({ revision: candidate.revision, progress });
      };
      transaction.onerror = () => reject(transaction.error ?? new Error('读取云同步检查点失败'));
      transaction.onabort = () => reject(transaction.error ?? new Error('读取云同步检查点已中断'));
    });
  } finally { database.close(); }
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
  } finally { database.close(); }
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
  } finally { database.close(); }
}

export function resolveSavedCase(progress: PlayerProgress, cases: GameCase[]): string {
  return cases.some((gameCase) => gameCase.id === progress.lastCaseId)
    ? progress.lastCaseId
    : cases[0].id;
}
