export const MAX_IMPORTED_ONLINE_REPLAYS = 12;
const MAX_PUBLIC_REPLAY_PAYLOAD_CHARS = 900_000;

export type PublicReplayMode = 'adventure' | 'precision-arena' | 'build' | 'tower-defense' | 'multiplayer';

export type ImportedOnlineReplay = {
  schemaVersion: 1;
  matchId: string;
  mode: PublicReplayMode;
  playerNickname: string;
  rank: number | null;
  leaderboardScore: number | null;
  rulesVersion: string;
  contentVersion: string | null;
  seed: number | null;
  initialFingerprint: string;
  finalFingerprint: string;
  fingerprintAlgorithm: 'sha256-stable-json-v1';
  recordedAt: number;
  importedAt: number;
  payload: Record<string, unknown>;
};

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function validVersion(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]{2,99}$/.test(value);
}

function validTimestamp(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0;
}

function validFingerprint(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
}

export function isPublicMatchReplayId(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function hasControlCharacters(value: string): boolean {
  return Array.from(value).some((character) => {
    const codePoint = character.codePointAt(0) ?? 0;
    return codePoint <= 0x1f || codePoint >= 0x7f && codePoint <= 0x9f;
  });
}

export function normalizeImportedOnlineReplay(value: unknown): ImportedOnlineReplay | null {
  const raw = record(value);
  const payload = record(raw?.payload);
  if (!raw || !payload || raw.schemaVersion !== 1 ||
      !isPublicMatchReplayId(raw.matchId) ||
      !['adventure', 'precision-arena', 'build', 'tower-defense', 'multiplayer'].includes(String(raw.mode)) ||
      typeof raw.playerNickname !== 'string' || raw.playerNickname.trim().length < 1 || raw.playerNickname.length > 48 || hasControlCharacters(raw.playerNickname) ||
      raw.rank !== null && (!Number.isSafeInteger(raw.rank) || (raw.rank as number) < 1 || (raw.rank as number) > 100_000) ||
      raw.leaderboardScore !== null && (typeof raw.leaderboardScore !== 'number' || !Number.isFinite(raw.leaderboardScore) || raw.leaderboardScore < 0 || raw.leaderboardScore > 100_000) ||
      !validVersion(raw.rulesVersion) || raw.contentVersion !== null && !validVersion(raw.contentVersion) ||
      raw.seed !== null && (!Number.isSafeInteger(raw.seed) || (raw.seed as number) < 0) ||
      !validFingerprint(raw.initialFingerprint) || !validFingerprint(raw.finalFingerprint) ||
      raw.fingerprintAlgorithm !== 'sha256-stable-json-v1' ||
      !validTimestamp(raw.recordedAt) || !validTimestamp(raw.importedAt)) return null;

  let serializedPayload: string;
  try { serializedPayload = JSON.stringify(payload); }
  catch { return null; }
  if (serializedPayload.length > MAX_PUBLIC_REPLAY_PAYLOAD_CHARS) return null;
  let safePayload: Record<string, unknown>;
  try { safePayload = JSON.parse(serializedPayload) as Record<string, unknown>; }
  catch { return null; }

  return {
    schemaVersion: 1,
    matchId: raw.matchId,
    mode: raw.mode as PublicReplayMode,
    playerNickname: raw.playerNickname.trim(),
    rank: raw.rank as number | null,
    leaderboardScore: raw.leaderboardScore as number | null,
    rulesVersion: raw.rulesVersion,
    contentVersion: raw.contentVersion as string | null,
    seed: raw.seed as number | null,
    initialFingerprint: raw.initialFingerprint,
    finalFingerprint: raw.finalFingerprint,
    fingerprintAlgorithm: 'sha256-stable-json-v1',
    recordedAt: raw.recordedAt as number,
    importedAt: raw.importedAt as number,
    payload: safePayload,
  };
}

export function createImportedOnlineReplay(
  matchId: string,
  responseValue: unknown,
  player: { nickname: string; rank: number | null; score: number | null },
  importedAt = Date.now(),
): ImportedOnlineReplay | null {
  const response = record(responseValue);
  const verification = record(response?.verification);
  const envelope = record(response?.replayEnvelope);
  if (verification?.valid !== true || !envelope) return null;
  return normalizeImportedOnlineReplay({
    schemaVersion: 1,
    matchId,
    mode: envelope.mode,
    playerNickname: player.nickname,
    rank: player.rank,
    leaderboardScore: player.score ?? envelope.score,
    rulesVersion: envelope.rulesVersion,
    contentVersion: envelope.contentVersion,
    seed: envelope.seed,
    initialFingerprint: envelope.initialFingerprint,
    finalFingerprint: envelope.finalFingerprint,
    fingerprintAlgorithm: envelope.fingerprintAlgorithm,
    recordedAt: envelope.recordedAt,
    importedAt,
    payload: envelope.payload,
  });
}

export function normalizeImportedOnlineReplays(value: unknown): ImportedOnlineReplay[] {
  if (!Array.isArray(value)) return [];
  const unique = new Map<string, ImportedOnlineReplay>();
  for (const raw of value) {
    const replay = normalizeImportedOnlineReplay(raw);
    if (!replay) continue;
    const previous = unique.get(replay.matchId);
    if (!previous || replay.importedAt >= previous.importedAt) unique.set(replay.matchId, replay);
  }
  return [...unique.values()]
    .sort((left, right) => right.importedAt - left.importedAt)
    .slice(0, MAX_IMPORTED_ONLINE_REPLAYS);
}
