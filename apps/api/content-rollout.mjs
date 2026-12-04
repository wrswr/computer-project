import { createHash } from 'node:crypto';

export function rolloutBucket(userId, contentVersion) {
  if (typeof userId !== 'string' || !userId || typeof contentVersion !== 'string' || !contentVersion) return null;
  const digest = createHash('sha256').update(contentVersion + ':' + userId).digest();
  return digest.readUInt32BE(0) % 100;
}

export function selectContentRelease(stableRelease, grayRelease, userId) {
  if (!grayRelease || !Number.isInteger(grayRelease.rollout_percent) || grayRelease.rollout_percent < 1 || grayRelease.rollout_percent > 99) {
    return stableRelease ?? null;
  }
  const bucket = rolloutBucket(userId, grayRelease.content_version);
  return bucket !== null && bucket < grayRelease.rollout_percent ? grayRelease : stableRelease ?? null;
}
