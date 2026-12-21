import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import { mkdir, writeFile } from 'node:fs/promises';
import { createClinicCloudFixture, createMixedClinicHistory } from './fixtures/clinic-cloud-reports.mjs';
import { CLOUD_SAVE_MAX_BYTES } from '../apps/api/cloud-save-limits.mjs';

const { reports, normalized, progress } = await createClinicCloudFixture();
const bytes = value => Buffer.byteLength(JSON.stringify(value), 'utf8');
assert.equal(reports.length, progress.completedCaseIds.length);
assert.ok(reports.some((report) => report.caseId === 'PC-164'), 'the new boot-driver report must be included');
assert.deepEqual(normalized, reports, 'all generated reports survive normalization');
const { progress: fullHistory, normalizedBootRuns } = await createMixedClinicHistory(progress, reports);
assert.equal(normalizedBootRuns.length, fullHistory.bootEscapeRuns.length, 'all boot snapshots are valid saved runs');
for (const run of fullHistory.bootEscapeRuns) {
  const restored = normalizedBootRuns.find(candidate => candidate.id === run.id);
  assert.ok(isDeepStrictEqual(restored, run), 'boot snapshot survives normalization: ' + run.id);
}
const report = { caseCount: reports.length, payloadBytes: bytes(progress), largestReportBytes: Math.max(...reports.map(bytes)),
  fullHistoryRecords: fullHistory.clinicCaseRecords.length, bootRuns: fullHistory.bootEscapeRuns.length,
  fullHistoryBytes: bytes(fullHistory), previousCloudLimitBytes: 500000, cloudPayloadLimitBytes: CLOUD_SAVE_MAX_BYTES };
assert.ok(report.fullHistoryBytes > report.previousCloudLimitBytes, 'fixture reproduces the previous limit failure');
assert.ok(report.fullHistoryBytes < report.cloudPayloadLimitBytes, 'the full 100-report history must fit the cloud payload limit');
console.log(JSON.stringify(report, null, 2));
if (process.argv.includes('--report')) {
  const dir = 'docs/evidence/2026-12-15/clinic-cloud-capacity';
  await mkdir(dir, { recursive: true });
  await writeFile(dir + '/report.json', JSON.stringify(report, null, 2) + '\n');
}
