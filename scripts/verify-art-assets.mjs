import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const artRoot = path.join(root, 'public', 'art');
const manifestPath = path.join(artRoot, 'asset-manifest.json');
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
assert.equal(manifest.schemaVersion, 1, 'art asset manifest schema must be supported');
assert.match(manifest.assetSetVersion, /^[a-z0-9][a-z0-9._-]{1,63}$/);
assert.ok(Array.isArray(manifest.assets) && manifest.assets.length > 0, 'art manifest must include at least one asset');
assert.ok(Number.isSafeInteger(manifest.maxAssetBytes) && manifest.maxAssetBytes > 0);
assert.ok(Number.isSafeInteger(manifest.maxTotalBytes) && manifest.maxTotalBytes >= manifest.maxAssetBytes);

const ids = new Set();
const paths = new Set();
const actualArtRoot = await realpath(artRoot);
let totalBytes = 0;
for (const asset of manifest.assets) {
  assert.match(asset.id, /^[a-z0-9][a-z0-9._-]{1,63}$/, 'asset ID must be stable and lowercase');
  assert.ok(!ids.has(asset.id), 'asset IDs must be unique');
  ids.add(asset.id);
  assert.equal(asset.kind === 'environment' || asset.kind === 'character' || asset.kind === 'effect' || asset.kind === 'texture', true,
    asset.id + ' kind must be supported');
  assert.ok(typeof asset.source === 'string' && asset.source.trim().length >= 3, asset.id + ' must declare its source');
  assert.ok(typeof asset.license === 'string' && asset.license.trim().length >= 3, asset.id + ' must declare usage terms');
  assert.ok(typeof asset.alt === 'string' && asset.alt.trim().length >= 8, asset.id + ' must have accessible alternative text');
  assert.ok(Array.isArray(asset.usedBy) && asset.usedBy.length > 0, asset.id + ' must declare runtime usage');
  assert.match(asset.path, /^[a-zA-Z0-9][a-zA-Z0-9._-]*\.png$/, 'static game art must use a local PNG filename');
  assert.ok(!paths.has(asset.path), 'asset paths must be unique');
  paths.add(asset.path);

  const candidate = path.resolve(artRoot, asset.path);
  const actualFile = await realpath(candidate);
  assert.ok(actualFile.startsWith(actualArtRoot + path.sep), asset.id + ' must remain inside public/art');
  const bytes = await readFile(actualFile);
  assert.equal(bytes.toString('hex', 0, 8), '89504e470d0a1a0a', asset.id + ' must be a PNG');
  assert.equal(bytes.readUInt32BE(16), asset.width, asset.id + ' width differs from manifest');
  assert.equal(bytes.readUInt32BE(20), asset.height, asset.id + ' height differs from manifest');
  assert.equal(bytes.length, asset.bytes, asset.id + ' byte length differs from manifest');
  assert.ok(bytes.length <= manifest.maxAssetBytes, asset.id + ' exceeds the per-asset download budget');
  assert.equal(createHash('sha256').update(bytes).digest('hex'), asset.sha256, asset.id + ' SHA-256 mismatch');
  totalBytes += bytes.length;

  for (const usagePath of asset.usedBy) {
    assert.match(usagePath, /^src\/[A-Za-z0-9._/-]+\.(?:tsx|ts|css)$/, asset.id + ' usage path must point to source code');
    const usageSource = await readFile(path.join(root, usagePath), 'utf8');
    assert.ok(usageSource.includes(asset.path), asset.id + ' is no longer referenced by ' + usagePath);
  }
}
assert.ok(totalBytes <= manifest.maxTotalBytes, 'art set exceeds the total first-party image budget');
console.log(JSON.stringify({ assetSetVersion: manifest.assetSetVersion, assetCount: manifest.assets.length, totalBytes, verified: true }));
