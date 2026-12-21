import assert from 'node:assert/strict';
import { createReplayApiResponse } from '../apps/api/replay-envelope.mjs';

const replay = { mode: 'precision', score: 88, actions: [{ type: 'inspect', component: 'gpu' }] };
const match = {
  mode: 'precision',
  rules_version: 'precision-rules-v1',
  content_version: 'precision-content-v3',
  seed: '81',
  initial_state_json: { z: 2, rulesVersion: 'simulation-v1', a: 1 },
  result_json: { score: 88, verified: true },
  created_at: new Date('2026-12-08T09:00:00.000Z'),
  finished_at: new Date('2026-12-08T09:05:00.000Z'),
};
const response = createReplayApiResponse(match, replay, { valid: true, score: 88 });
const envelope = response.replayEnvelope;
assert.equal(response.replay, replay, 'legacy replay payload must remain available');
assert.equal(response.verification.valid, true, 'verification result must remain available');
assert.equal(envelope.schemaVersion, 1);
assert.equal(envelope.mode, 'precision-arena');
assert.equal(envelope.rulesVersion, match.rules_version);
assert.equal(envelope.contentVersion, match.content_version);
assert.equal(envelope.seed, 81);
assert.equal(envelope.recordedAt, match.finished_at.getTime());
assert.equal(envelope.score, replay.score);
assert.equal(envelope.payload, replay);
assert.equal(envelope.simulationRulesVersion, 'simulation-v1');
assert.equal(envelope.fingerprintAlgorithm, 'sha256-stable-json-v1');
assert.match(envelope.initialFingerprint, /^[a-f0-9]{64}$/);
assert.match(envelope.finalFingerprint, /^[a-f0-9]{64}$/);
assert.equal(
  envelope.initialFingerprint,
  createReplayApiResponse({ ...match, initial_state_json: { a: 1, rulesVersion: 'simulation-v1', z: 2 } }, replay, {}).replayEnvelope.initialFingerprint,
  'canonical snapshots must fingerprint independently of object key order',
);
assert.throws(() => createReplayApiResponse({ ...match, finished_at: 'invalid date', created_at: 'invalid date' }, replay, {}), /match_replay_timestamp_invalid/);
console.log('verify:api-replay-envelope passed');
