import assert from 'node:assert/strict';
import { rolloutBucket, selectContentRelease } from '../apps/api/content-rollout.mjs';

const stable = { content_version: 'stable-1' };
const gray = { content_version: 'candidate-2', rollout_percent: 10 };
const ids = Array.from({ length: 10_000 }, (_, index) => `player-${index}`);
const buckets = ids.map((id) => rolloutBucket(id, gray.content_version));
const exposed = buckets.filter((bucket) => bucket < gray.rollout_percent).length;

assert.equal(rolloutBucket(null, gray.content_version), null);
assert.equal(rolloutBucket('player-0', ''), null);
assert.ok(buckets.every((bucket) => Number.isInteger(bucket) && bucket >= 0 && bucket < 100));
assert.ok(exposed > 850 && exposed < 1_150, `10% rollout produced ${exposed} / ${ids.length}`);
assert.equal(selectContentRelease(stable, gray, null), stable);

const inCohort = ids.find((id) => rolloutBucket(id, gray.content_version) < 10);
const outsideCohort = ids.find((id) => rolloutBucket(id, gray.content_version) >= 10);
assert.equal(selectContentRelease(stable, gray, inCohort), gray);
assert.equal(selectContentRelease(stable, gray, outsideCohort), stable);
assert.equal(selectContentRelease(null, gray, outsideCohort), null);
assert.equal(selectContentRelease(stable, { ...gray, rollout_percent: 0 }, inCohort), stable);
assert.equal(selectContentRelease(stable, { ...gray, rollout_percent: 100 }, inCohort), stable);
assert.equal(selectContentRelease(stable, { ...gray, rollout_percent: 10.5 }, inCohort), stable);

console.log(JSON.stringify({ passed: true, players: ids.length, grayAssignments: exposed, percentage: 10 }));
