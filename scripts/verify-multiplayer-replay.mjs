import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { getMatchReplayScenarios, verifyMatchReplay } from '../apps/api/realtime.mjs';

const fixture = JSON.parse(await readFile(new URL('./fixtures/multiplayer-match-v1-replay.json', import.meta.url), 'utf8'));
const outcomeFixtures = JSON.parse(await readFile(new URL('./fixtures/multiplayer-match-v1-outcomes.json', import.meta.url), 'utf8'));
assert.equal(verifyMatchReplay(fixture), true, 'the archived multiplayer v1 fixture must remain verifiable');
assert.deepEqual(
  getMatchReplayScenarios(fixture.seed, fixture.rulesVersion, fixture.contentVersion)?.map(({ id }) => id),
  fixture.scenarioIds,
  'the pinned v1 seed must produce the archived six-round order',
);

assert.equal(outcomeFixtures.rulesVersion, fixture.rulesVersion, 'outcome snapshots must stay on their original frozen rules');
assert.equal(outcomeFixtures.contentVersion, fixture.contentVersion, 'outcome snapshots must stay on their original frozen content');
for (const snapshot of outcomeFixtures.snapshots) {
  assert.equal(verifyMatchReplay(snapshot.result), true, `archived ${snapshot.id} must remain verifiable`);
}
assert.deepEqual(outcomeFixtures.snapshots.map(({ id, result }) => ({ id, rounds: result.rounds.length, reason: result.reason })), [
  { id: 'forfeit-before-first-round', rounds: 0, reason: 'forfeit' },
  { id: 'forfeit-after-round-3', rounds: 3, reason: 'forfeit' },
], 'fixture matrix must preserve terminal state before play and during play');

const changedRule = structuredClone(fixture);
changedRule.rulesVersion = 'pc-world-match-2';
assert.equal(verifyMatchReplay(changedRule), false, 'unknown rules must not be replayed with current rules');

const changedContent = structuredClone(fixture);
changedContent.contentVersion = 'pc-world-content-v2';
assert.equal(verifyMatchReplay(changedContent), false, 'unknown multiplayer content must fail closed');

const changedOutcome = structuredClone(fixture);
changedOutcome.rounds[0].rootCause = 'gpu';
assert.equal(verifyMatchReplay(changedOutcome), false, 'a historical replay with a tampered cause must be rejected');

const changedHistoricalScore = structuredClone(outcomeFixtures.snapshots[1].result);
changedHistoricalScore.finalScores[2] += 1;
assert.equal(verifyMatchReplay(changedHistoricalScore), false, 'an archived mid-match forfeit with tampered scores must be rejected');

const changedScore = structuredClone(fixture);
changedScore.finalScores[1] += 1;
assert.equal(verifyMatchReplay(changedScore), false, 'a historical replay with tampered totals must be rejected');

const mutableCopy = getMatchReplayScenarios(fixture.seed, fixture.rulesVersion, fixture.contentVersion);
mutableCopy[0].actionOptions[0].id = 'tampered';
assert.deepEqual(
  getMatchReplayScenarios(fixture.seed, fixture.rulesVersion, fixture.contentVersion)?.map(({ id }) => id),
  fixture.scenarioIds,
  'scenario order helper must return defensive copies',
);

console.log(JSON.stringify({ passed: true, rulesVersion: fixture.rulesVersion, contentVersion: fixture.contentVersion,
  snapshots: [fixture.rounds.length, ...outcomeFixtures.snapshots.map(({ result }) => result.rounds.length)],
  seedOrderStable: true, unknownVersionsRejected: true, tamperingRejected: true }));
