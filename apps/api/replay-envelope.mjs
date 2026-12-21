import { createHash } from 'node:crypto';

function stableValue(value) {
  return Array.isArray(value) ? value.map(stableValue) :
    value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, stableValue(value[key])])) : value;
}

function fingerprint(value) {
  return createHash('sha256').update(JSON.stringify(stableValue(value))).digest('hex');
}

export function createReplayApiResponse(match, replay, verification) {
  const recordedAt = new Date(match.finished_at ?? match.created_at).getTime();
  if (!Number.isSafeInteger(recordedAt) || recordedAt < 0) throw new Error('match_replay_timestamp_invalid');
  const numericSeed = match.seed === null || match.seed === undefined ? null : Number(match.seed);
  return {
    replay,
    replayEnvelope: {
      schemaVersion: 1,
      mode: match.mode === 'precision' ? 'precision-arena' : match.mode,
      rulesVersion: match.rules_version,
      verificationMode: 'deterministic',
      simulationRulesVersion: typeof match.initial_state_json?.rulesVersion === 'string' ? match.initial_state_json.rulesVersion : null,
      contentVersion: match.content_version ?? null,
      seed: Number.isSafeInteger(numericSeed) && numericSeed >= 0 ? numericSeed : null,
      initialFingerprint: fingerprint(match.initial_state_json ?? null),
      finalFingerprint: fingerprint(match.result_json ?? null),
      fingerprintAlgorithm: 'sha256-stable-json-v1',
      recordedAt,
      score: Number.isFinite(replay.score) ? replay.score : null,
      payload: replay,
    },
    verification,
  };
}
