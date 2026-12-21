import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { inspectGlbAsset } from '../apps/api/glb-qa.mjs';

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
  assert.equal(asset.kind === 'environment' || asset.kind === 'character' || asset.kind === 'effect' || asset.kind === 'texture' || asset.kind === 'model', true,
    asset.id + ' kind must be supported');
  assert.ok(typeof asset.source === 'string' && asset.source.trim().length >= 3, asset.id + ' must declare its source');
  assert.ok(typeof asset.license === 'string' && asset.license.trim().length >= 3, asset.id + ' must declare usage terms');
  assert.ok(typeof asset.alt === 'string' && asset.alt.trim().length >= 8, asset.id + ' must have accessible alternative text');
  assert.ok(Array.isArray(asset.usedBy) && asset.usedBy.length > 0, asset.id + ' must declare runtime usage');
  assert.match(asset.path, /^[a-zA-Z0-9][a-zA-Z0-9._-]*\.(?:png|webp|glb)$/, 'static game art must use a local PNG, WebP, or GLB filename');
  assert.ok(!paths.has(asset.path), 'asset paths must be unique');
  paths.add(asset.path);

  const candidate = path.resolve(artRoot, asset.path);
  const actualFile = await realpath(candidate);
  assert.ok(actualFile.startsWith(actualArtRoot + path.sep), asset.id + ' must remain inside public/art');
  const bytes = await readFile(actualFile);
  if (asset.path.endsWith('.glb')) {
    assert.equal(asset.kind, 'model', asset.id + ' GLB must declare model kind');
    const inspection = inspectGlbAsset(bytes);
    assert.equal(inspection.valid, true, asset.id + ' failed GLB QA: ' + inspection.errors.join('; '));
    assert.equal(inspection.stats.bytes, bytes.length, asset.id + ' GLB byte count differs');
    if (asset.budget) {
      for (const [metric, maximum] of Object.entries(asset.budget)) {
        const statKey = ({ triangles: 'triangles', nodes: 'nodes', materials: 'materials', primitives: 'primitives' })[metric];
        assert.ok(statKey, asset.id + ' declares unsupported GLB budget metric ' + metric);
        assert.ok(inspection.stats[statKey] <= maximum, `${asset.id} ${statKey} ${inspection.stats[statKey]} exceeds budget ${maximum}`);
      }
    }
  } else {
    assert.notEqual(asset.kind, 'model', asset.id + ' model assets must use GLB');
    let actualWidth;
    let actualHeight;
    if (asset.path.endsWith('.png')) {
      assert.equal(bytes.toString('hex', 0, 8), '89504e470d0a1a0a', asset.id + ' must be a PNG');
      actualWidth = bytes.readUInt32BE(16);
      actualHeight = bytes.readUInt32BE(20);
    } else {
      assert.equal(bytes.toString('ascii', 0, 4), 'RIFF', asset.id + ' must have a WebP RIFF header');
      assert.equal(bytes.toString('ascii', 8, 12), 'WEBP', asset.id + ' must have a WebP container');
      const chunk = bytes.toString('ascii', 12, 16);
      if (chunk === 'VP8X') {
        actualWidth = 1 + bytes.readUIntLE(24, 3);
        actualHeight = 1 + bytes.readUIntLE(27, 3);
      } else if (chunk === 'VP8L') {
        assert.equal(bytes[20], 0x2f, asset.id + ' must have a valid lossless WebP header');
        actualWidth = 1 + bytes[21] + ((bytes[22] & 0x3f) << 8);
        actualHeight = 1 + (bytes[22] >> 6) + (bytes[23] << 2) + ((bytes[24] & 0x0f) << 10);
      } else if (chunk === 'VP8 ') {
        assert.equal(bytes.toString('hex', 23, 26), '9d012a', asset.id + ' must have a valid lossy WebP frame header');
        actualWidth = bytes.readUInt16LE(26) & 0x3fff;
        actualHeight = bytes.readUInt16LE(28) & 0x3fff;
      } else {
        assert.fail(asset.id + ' uses an unsupported WebP frame type: ' + chunk);
      }
    }
    assert.equal(actualWidth, asset.width, asset.id + ' width differs from manifest');
    assert.equal(actualHeight, asset.height, asset.id + ' height differs from manifest');
  }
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
