import assert from 'node:assert/strict';
import '../tools/playtest-study-core.js';

const { validateSession, summarize } = globalThis.PCWorldStudy;
const baseline = {
  schemaVersion: 1, participantCode: 'A1B2C3D4', phase: 'baseline', taskId: 'PC-155', consent: true,
  startedAt: '2026-12-15T00:00:00.000Z',
  events: [{ type: 'valid_action', atMs: 1200 }, { type: 'failure', atMs: 3000 },
    { type: 'retry', atMs: 4100 }, { type: 'explanation', atMs: 8200 }],
  durationMs: 9000, outcome: 'completed', explanationCorrect: true, independent: true, replayIntent: 'yes',
};
const followup = { ...baseline, phase: 'followup', taskId: 'PC-156', events: [
  { type: 'valid_action', atMs: 2000 }, { type: 'explanation', atMs: 7000 },
], startedAt: '2026-12-17T12:00:09.000Z', independent: false, explanationCorrect: false, replayIntent: 'unsure' };
assert.equal(validateSession(baseline), baseline);
const report = summarize([baseline, followup]);
assert.equal(report.participants, 1);
assert.equal(report.pairedParticipants, 1);
assert.equal(report.pairedIndependentTransfer, 0);
assert.equal(report.followupDelayHoursP50, 60);
assert.equal(report.pairedWithin48To72Hours, 1);
assert.equal(report.baseline.firstActionP50Ms, 1200);
assert.equal(report.baseline.retriedAfterFailure, 1);
assert.equal(report.followup.correctExplanations, 0);
const assessedBaseline = { ...baseline, schemaVersion: 2, preAssessment: [true, false, false, false],
  postAssessment: [true, true, true, false] };
const assessedFollowup = { ...followup, schemaVersion: 2, preAssessment: null,
  postAssessment: [true, true, false, true], independent: true, explanationCorrect: true };
const atHours = (hours) => ({ ...assessedFollowup, startedAt: new Date(Date.parse(baseline.startedAt) + baseline.durationMs + hours * 3600000).toISOString() });
for (const [hours, expected] of [[167, 0], [168, 1], [180, 1], [192, 0]]) {
  const result = summarize([assessedBaseline, atHours(hours)]);
  assert.equal(result.pairedWithinSevenDayWindow, expected);
  assert.equal(result.independentTransferWithinSevenDayWindow, expected);
  assert.equal(result.correctExplanationWithinSevenDayWindow, expected);
  assert.deepEqual(result.baselineAssessment, { completedWithAssessment: 1, maxScore: 4, preMean: 1, postMean: 3 });
}
assert.equal(summarize([baseline]).baselineAssessment.completedWithAssessment, 0);
assert.throws(() => validateSession({ ...assessedBaseline, preAssessment: null }), /pre-assessment/);
assert.throws(() => validateSession({ ...assessedFollowup, postAssessment: [true] }), /post-assessment/);
assert.throws(() => validateSession({ ...assessedFollowup, preAssessment: [true, true, true, true] }), /pre-assessment/);
assert.equal(summarize([baseline, { ...followup, independent: true }]).pairedIndependentTransfer, 1);
assert.equal(summarize([{ ...baseline, outcome: 'abandoned', independent: null }, followup]).pairedParticipants, 0);
assert.equal(summarize([baseline]).baselineCompletedWithoutFollowup, 1);
assert.throws(() => summarize([baseline, { ...followup, startedAt: baseline.startedAt }]), /before/);
assert.equal(summarize([]).baseline.firstActionP50Ms, null);
assert.throws(() => summarize([baseline, baseline]), /Duplicate/);
for (const invalid of [
  { ...baseline, consent: false }, { ...baseline, participantCode: 'person' },
  { ...baseline, startedAt: 'invalid' },
  { ...baseline, taskId: 'PC-156' }, { ...baseline, durationMs: 1000 },
  { ...baseline, events: [{ type: 'retry', atMs: 1 }] },
  { ...baseline, events: [{ type: 'valid_action', atMs: 5 }, { type: 'valid_action', atMs: 6 }] },
  { ...baseline, explanationCorrect: null }, { ...baseline, extra: 'unexpected' },
]) assert.throws(() => validateSession(invalid));
console.log('Playtest study validation passed with synthetic sessions.');
