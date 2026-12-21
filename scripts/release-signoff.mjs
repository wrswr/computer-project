import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import path from 'node:path';

async function fileSha256(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

export async function checkReleaseSignoff({ root, signoff, id, sourceFingerprint, now = Date.now() }) {
  const pending = (reason) => ({ id, status: 'pending', reason });
  if (signoff?.sourceFingerprint !== sourceFingerprint) return pending('source-fingerprint');
  const entry = signoff.checks?.[id];
  if (entry?.approved !== true) return pending('approval');
  if (typeof entry.owner !== 'string' || !entry.owner.trim()) return pending('owner');
  const timestamp = typeof entry.approvedAt === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(entry.approvedAt);
  const approvedAt = timestamp ? Date.parse(entry.approvedAt) : NaN;
  if (!Number.isFinite(approvedAt) || approvedAt > now) return pending('approval-time');
  if (typeof entry.evidence !== 'string' || !entry.evidence.startsWith('docs/evidence/')) return pending('evidence-path');
  if (typeof entry.evidenceSha256 !== 'string' || !/^[a-f\d]{64}$/i.test(entry.evidenceSha256)) return pending('evidence-hash');
  try {
    const evidenceRoot = await realpath(path.join(root, 'docs', 'evidence'));
    const evidenceFile = await realpath(path.resolve(root, entry.evidence));
    const relative = path.relative(evidenceRoot, evidenceFile);
    if (!relative || relative.startsWith('..' + path.sep) || relative === '..' || path.isAbsolute(relative)) return pending('evidence-path');
    const info = await stat(evidenceFile);
    if (!info.isFile() || info.size === 0) return pending('evidence-file');
    const digest = await fileSha256(evidenceFile);
    if (digest !== entry.evidenceSha256.toLowerCase()) return pending('evidence-hash');
    return { id, status: 'signed', evidenceSha256: digest };
  } catch {
    return pending('evidence-file');
  }
}
