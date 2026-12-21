import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { checkReleaseSignoff } from './release-signoff.mjs';

const root = await mkdtemp(path.join(os.tmpdir(), 'pcworld-signoff-test-'));
const id = 'physical-low-end-pc';
const fingerprint = 'a'.repeat(64);
const now = Date.parse('2026-12-19T00:00:00Z');
const content = 'Synthetic approval evidence for validation only.\n';
const digest = createHash('sha256').update(content).digest('hex');
const entry = { approved: true, owner: 'Test reviewer', approvedAt: '2026-12-18T12:00:00Z',
  evidence: 'docs/evidence/review.txt', evidenceSha256: digest };
const signoff = { sourceFingerprint: fingerprint, checks: { [id]: entry } };
const check = (record = signoff) => checkReleaseSignoff({ root, signoff: record, id, sourceFingerprint: fingerprint, now });
const changed = (fields) => ({ ...signoff, checks: { [id]: { ...entry, ...fields } } });
try {
  await mkdir(path.join(root, 'docs', 'evidence'), { recursive: true });
  const evidence = path.join(root, 'docs', 'evidence', 'review.txt');
  await writeFile(evidence, content);
  assert.equal((await check()).status, 'signed');
  assert.equal((await check({ ...signoff, sourceFingerprint: 'b'.repeat(64) })).reason, 'source-fingerprint');
  assert.equal((await check(changed({ approved: false }))).reason, 'approval');
  assert.equal((await check(changed({ owner: '  ' }))).reason, 'owner');
  assert.equal((await check(changed({ approvedAt: '2026-12-20T00:00:00Z' }))).reason, 'approval-time');
  assert.equal((await check(changed({ approvedAt: '2026-12-18T12:00:00' }))).reason, 'approval-time');
  assert.equal((await check(changed({ evidenceSha256: '' }))).reason, 'evidence-hash');
  await writeFile(path.join(root, 'outside.txt'), content);
  assert.equal((await check(changed({ evidence: 'docs/evidence/../../outside.txt' }))).reason, 'evidence-path');
  await writeFile(evidence, '');
  assert.equal((await check()).reason, 'evidence-file');
  await writeFile(evidence, 'Changed after approval.');
  assert.equal((await check()).reason, 'evidence-hash');
  await rm(evidence);
  assert.equal((await check()).reason, 'evidence-file');
  console.log(JSON.stringify({ status: 'passed', checks: 11, scope: 'synthetic signoff integrity only' }));
} finally {
  await rm(root, { recursive: true, force: true });
}
