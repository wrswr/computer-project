import { CURRENT_SAVE_SCHEMA_VERSION } from './save-version';
import { CLOUD_SAVE_MAX_BYTES } from '../../apps/api/cloud-save-limits.mjs';
import { getDamagedSaveSections, normalizePlayerProgress, type PlayerProgress } from './local-progress';
import type { AdventureMission } from '../game/adventure-mission';
import type { MissionReplayAction } from '../game/mission-replay';
import type { PrecisionRunAction, PrecisionScenario, PrecisionScenarioId, PrecisionTarget } from '../game/precision-challenge';
import type { DefenseRelease, TowerDefenseReplay } from '../simulation/tower-defense';
import type { BuildSelection } from '../content/hardware';

export type AccountUser = {
  id: string;
  email: string;
  nickname: string;
  leaderboardPublic: boolean;
};

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status: number, code: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export class DamagedCloudSaveError extends ApiError {
  readonly payload: unknown;
  constructor(message: string, payload: unknown) {
    super(message, 422, 'cloud_save_damaged');
    this.payload = payload;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(path, {
    ...init,
    credentials: 'include',
    headers: {
      ...(init.body ? { 'content-type': 'application/json' } : {}),
      ...init.headers,
    },
  });
  if (response.status === 204) return undefined as T;
  const result = await response.json().catch(() => ({})) as Record<string, unknown>;
  if (!response.ok) {
    const code = typeof result.error === 'string' ? result.error : 'request_failed';
    throw new ApiError(code, response.status, code);
  }
  return result as T;
}

function mapUser(value: Record<string, unknown>): AccountUser {
  const id = value.id;
  const email = value.email;
  const nickname = value.nickname;
  if (typeof id !== 'string' || typeof email !== 'string' || typeof nickname !== 'string') {
    throw new Error('账号资料格式无效');
  }
  return {
    id,
    email,
    nickname,
    leaderboardPublic: value.leaderboard_public === true || value.leaderboardPublic === true,
  };
}

export async function getCurrentAccount(): Promise<AccountUser | null> {
  try {
    const result = await request<{ user: Record<string, unknown> }>('/api/me');
    return mapUser(result.user);
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
}

export async function registerAccount(input: { email: string; password: string; nickname: string }): Promise<AccountUser | null> {
  const result = await request<{ user?: Record<string, unknown>; verificationRequired?: boolean }>('/api/auth/register', {
    method: 'POST', body: JSON.stringify(input),
  });
  return result.verificationRequired ? null : mapUser(result.user ?? {});
}

export async function loginAccount(input: { email: string; password: string }): Promise<AccountUser> {
  const result = await request<{ user: Record<string, unknown> }>('/api/auth/login', {
    method: 'POST', body: JSON.stringify(input),
  });
  return mapUser(result.user);
}

export async function resendVerificationEmail(email: string): Promise<void> {
  await request('/api/auth/email/resend', { method: 'POST', body: JSON.stringify({ email }) });
}

export async function confirmAccountEmail(token: string): Promise<AccountUser> {
  const result = await request<{ user: Record<string, unknown> }>('/api/auth/email/confirm', {
    method: 'POST', body: JSON.stringify({ token }),
  });
  return mapUser(result.user);
}

export async function requestPasswordReset(email: string): Promise<void> {
  await request('/api/auth/password/reset/request', { method: 'POST', body: JSON.stringify({ email }) });
}

export async function completePasswordReset(token: string, password: string): Promise<void> {
  await request('/api/auth/password/reset/complete', { method: 'POST', body: JSON.stringify({ token, password }) });
}

export async function logoutAccount(): Promise<void> {
  await request<void>('/api/auth/logout', { method: 'POST' });
}

export async function deletePlayerAccount(password: string): Promise<void> {
  await request<void>('/api/account', { method: 'DELETE', body: JSON.stringify({ password }) });
}

export async function updateAccountProfile(input: Partial<Pick<AccountUser, 'nickname' | 'leaderboardPublic'>>): Promise<Pick<AccountUser, 'id' | 'nickname' | 'leaderboardPublic'>> {
  const result = await request<{ profile: Record<string, unknown> }>('/api/profile', {
    method: 'PATCH',
    body: JSON.stringify({
      ...(input.nickname === undefined ? {} : { nickname: input.nickname }),
      ...(input.leaderboardPublic === undefined ? {} : { leaderboardPublic: input.leaderboardPublic }),
    }),
  });
  const id = result.profile.user_id;
  const nickname = result.profile.nickname;
  if (typeof id !== 'string' || typeof nickname !== 'string') throw new Error('账号资料格式无效');
  return { id, nickname, leaderboardPublic: result.profile.leaderboard_public === true };
}

export type CloudSave = { revision: number; progress: PlayerProgress; updatedAt?: string };

export async function getCloudSave(expectedAccountId: string): Promise<CloudSave | null> {
  try {
    const result = await request<{ save: Record<string, unknown> }>('/api/cloud-save', {
      headers: { 'x-pcw-account-context': expectedAccountId },
    });
    const save = result.save;
    const payload = save.payload_json ?? save.payloadJson;
    if ((typeof save.schema_version === 'number' && save.schema_version > CURRENT_SAVE_SCHEMA_VERSION) ||
        (payload && typeof payload === 'object' && 'schemaVersion' in payload &&
          typeof payload.schemaVersion === 'number' && payload.schemaVersion > CURRENT_SAVE_SCHEMA_VERSION)) {
      throw new ApiError('云端存档来自较新版本，请更新游戏后再同步。本机存档已保留。', 412, 'cloud_save_newer_version');
    }
    const progress = normalizePlayerProgress(payload);
    const revision = save.revision;
    if (!progress || typeof revision !== 'number' || !Number.isInteger(revision)) {
      throw new Error('云存档版本无法识别，已保留本机存档');
    }
    const damaged = getDamagedSaveSections(payload, progress);
    if (damaged.length) throw new DamagedCloudSaveError('云存档中的' + damaged.join('、') + '无法验证，已保留本机和云端存档。', payload);
    const updatedAt = save.updated_at ?? save.updatedAt;
    return { revision, progress, ...(typeof updatedAt === 'string' ? { updatedAt } : {}) };
  } catch (error) {
    if (error instanceof ApiError && error.status === 404 && error.code === 'cloud_save_not_found') return null;
    throw error;
  }
}

export async function putCloudSave(expectedAccountId: string, progress: PlayerProgress, revision: number): Promise<CloudSave> {
  if (new TextEncoder().encode(JSON.stringify(progress)).byteLength > CLOUD_SAVE_MAX_BYTES) {
    throw new ApiError('cloud_save_too_large', 413, 'cloud_save_too_large');
  }
  const result = await request<{ revision: number; updatedAt: string }>('/api/cloud-save', {
    method: 'PUT',
    headers: { 'x-pcw-account-context': expectedAccountId },
    body: JSON.stringify({
      schemaVersion: progress.schemaVersion,
      contentVersion: 'pc-world-content-v1',
      simulationVersion: 'pc-world-simulation-v2',
      revision,
      payload: progress,
    }),
  });
  return { revision: result.revision, progress };
}

export type LeaderboardEntry = {
  rank: number;
  nickname: string;
  mode: string;
  best_score: string | number;
  achieved_at: string;
  replay_id?: string | null;
};

export type MyLeaderboardStanding = {
  mode: string;
  season: string | null;
  public: boolean;
  rank: number | null;
  bestScore: number | null;
  totalPlayers: number;
};

export type PublicMatchReplayResponse = {
  replay: Record<string, unknown>;
  replayEnvelope: {
    schemaVersion: number;
    mode: string;
    rulesVersion: string;
    verificationMode: string;
    simulationRulesVersion: string | null;
    contentVersion: string | null;
    seed: number | null;
    initialFingerprint: string;
    finalFingerprint: string;
    fingerprintAlgorithm: string;
    recordedAt: number;
    score: number | null;
    payload: Record<string, unknown>;
  };
  verification: Record<string, unknown> & { valid: boolean };
};

export async function getLeaderboard(mode: string, challengeId?: string): Promise<LeaderboardEntry[]> {
  const params = new URLSearchParams({ mode, limit: '20' });
  if (challengeId) params.set('challengeId', challengeId);
  const result = await request<{ entries: LeaderboardEntry[] }>(
    `/api/leaderboards?${params.toString()}`,
  );
  if (!result || !Array.isArray(result.entries) || !result.entries.every((entry) =>
    entry && typeof entry.nickname === 'string' && typeof entry.mode === 'string' &&
    (typeof entry.rank === 'number' || typeof entry.rank === 'string') &&
    (typeof entry.best_score === 'number' || typeof entry.best_score === 'string') &&
    Number.isFinite(Number(entry.rank)) && Number.isFinite(Number(entry.best_score)) && typeof entry.achieved_at === 'string')) {
    throw new ApiError('排行榜响应格式无效', 502, 'invalid_leaderboard_response');
  }
  return result.entries;
}

export async function getMyLeaderboardStanding(mode = 'precision', challengeId?: string): Promise<MyLeaderboardStanding> {
  const params = new URLSearchParams({ mode });
  if (challengeId) params.set('challengeId', challengeId);
  return request<MyLeaderboardStanding>(`/api/leaderboards/me?${params.toString()}`);
}

export async function getPublicMatchReplay(matchId: string): Promise<PublicMatchReplayResponse> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(matchId)) {
    throw new Error('公开战报编号无效');
  }
  return request<PublicMatchReplayResponse>(`/api/matches/${encodeURIComponent(matchId)}/replay`);
}

export async function submitBuildLeaderboardResult(input: {
  challengeId: string;
  contentVersion: string;
  selection: BuildSelection;
}) {
  return request<{
    verified: true;
    challengeId: string;
    score: number;
    personalBest: boolean;
    replayId: string;
  }>('/api/build-submissions', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}


export type RankedAdventureRun = {
  id: string;
  worldId: string;
  seed: number;
  rulesVersion: string;
  contentVersion: string;
  expiresAt: string;
  mission: AdventureMission;
};

export async function createAdventureRun(worldId: string): Promise<RankedAdventureRun> {
  const result = await request<{ run: RankedAdventureRun }>('/api/adventure-runs', {
    method: 'POST',
    body: JSON.stringify({ worldId }),
  });
  return result.run;
}

export async function completeAdventureRun(runId: string, actions: MissionReplayAction[]) {
  return request<{
    verified: boolean;
    score: number;
    finalTick: number;
    finalFingerprint: string;
    replayed: boolean;
  }>('/api/adventure-runs/' + encodeURIComponent(runId) + '/complete', {
    method: 'POST',
    body: JSON.stringify({ actions }),
  });
}

export type RankedPrecisionRun = {
  id: string;
  scenarioId: PrecisionScenarioId;
  targetPercent: PrecisionTarget;
  seed: number;
  rulesVersion: string;
  contentVersion: string;
  scenarioSnapshot?: PrecisionScenario;
  expiresAt: string;
};

export async function createPrecisionRun(): Promise<RankedPrecisionRun> {
  const result = await request<{ run: RankedPrecisionRun }>('/api/precision-runs', {
    method: 'POST', body: JSON.stringify({}),
  });
  return result.run;
}

export type RankedTowerDefenseRun = {
  id: string;
  seed: number;
  dateKey: string;
  rulesVersion: string;
  contentVersion: string;
  release?: DefenseRelease;
  expiresAt: string;
};

export async function createTowerDefenseRun(): Promise<RankedTowerDefenseRun> {
  const result = await request<{ run: RankedTowerDefenseRun }>('/api/tower-defense-runs', {
    method: 'POST',
    body: JSON.stringify({}),
  });
  return result.run;
}

export async function completeTowerDefenseRun(runId: string, replay: TowerDefenseReplay) {
  return request<{
    verified: boolean;
    won: boolean;
    score: number;
    finalFingerprint: string;
    replayed: boolean;
  }>('/api/tower-defense-runs/' + encodeURIComponent(runId) + '/complete', {
    method: 'POST',
    body: JSON.stringify({ replay }),
  });
}

export async function completePrecisionRun(
  runId: string,
  input: { actions: PrecisionRunAction[]; prediction: string; finalTick: number },
) {
  return request<{
    verified: boolean;
    passed: boolean;
    score: number;
    grade: 'S' | 'A' | 'B' | 'C';
    finalTick: number;
    finalFingerprint: string;
    replayed: boolean;
  }>('/api/precision-runs/' + encodeURIComponent(runId) + '/complete', {
    method: 'POST', body: JSON.stringify(input),
  });
}
