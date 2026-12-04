import { normalizePlayerProgress, type PlayerProgress } from './local-progress';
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
    const progress = normalizePlayerProgress(payload);
    const revision = save.revision;
    if (!progress || typeof revision !== 'number' || !Number.isInteger(revision)) {
      throw new Error('云存档版本无法识别，已保留本机存档');
    }
    const updatedAt = save.updated_at ?? save.updatedAt;
    return { revision, progress, ...(typeof updatedAt === 'string' ? { updatedAt } : {}) };
  } catch (error) {
    if (error instanceof ApiError && error.status === 404 && error.code === 'cloud_save_not_found') return null;
    throw error;
  }
}

export async function putCloudSave(expectedAccountId: string, progress: PlayerProgress, revision: number): Promise<CloudSave> {
  const result = await request<{ revision: number; updatedAt: string }>('/api/cloud-save', {
    method: 'PUT',
    headers: { 'x-pcw-account-context': expectedAccountId },
    body: JSON.stringify({
      schemaVersion: progress.schemaVersion,
      contentVersion: 'pc-world-content-v1',
      simulationVersion: 'pc-world-simulation-v1',
      revision,
      payload: progress,
    }),
  });
  return { revision: result.revision, progress };
}

export async function getLeaderboard(mode: string, challengeId?: string) {
  const params = new URLSearchParams({ mode, limit: '20' });
  if (challengeId) params.set('challengeId', challengeId);
  const result = await request<{ entries: Array<{ rank: number; nickname: string; mode: string; best_score: string | number; achieved_at: string }> }>(
    `/api/leaderboards?${params.toString()}`,
  );
  return result.entries;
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
