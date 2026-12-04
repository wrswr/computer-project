import { createHash } from 'node:crypto';
import { readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import { contentManifestSchema } from '../apps/api/content-manifest.mjs';
import { parseWorldDocument } from '../apps/api/adventure-content.mjs';

const [command, manifestArgument, rootArgument] = process.argv.slice(2);
if (!['validate', 'publish'].includes(command) || !manifestArgument) {
  console.error('用法：node scripts/publish-content.mjs <validate|publish> <manifest.json> [素材根目录]');
  process.exit(2);
}

const manifestPath = path.resolve(manifestArgument);
const manifestRoot = path.resolve(rootArgument ?? path.dirname(manifestPath));
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
const manifestInput = JSON.parse(await readFile(manifestPath, 'utf8'));
const parsed = contentManifestSchema.safeParse(manifestInput);
if (!parsed.success) {
  console.error(JSON.stringify(parsed.error.issues.map(({ path: issuePath, message }) => ({ path: issuePath.join('.'), message })), null, 2));
  process.exit(1);
}
const manifest = parsed.data;

async function verifyFile(relativePath, expectedHash, label) {
  const candidate = path.resolve(manifestRoot, relativePath);
  const actualRoot = await realpath(manifestRoot);
  const actualFile = await realpath(candidate);
  if (!actualFile.startsWith(actualRoot + path.sep)) throw new Error(`${label} resolves outside the selected content root`);
  const bytes = await readFile(actualFile);
  if (digest(bytes) !== expectedHash.toLowerCase()) throw new Error(`${label} SHA-256 does not match the manifest`);
  return bytes;
}

const worldDocuments = [];
for (const world of manifest.worlds) {
  const bytes = await verifyFile(world.contentFile, world.sha256, 'world ' + world.id);
  const document = JSON.parse(bytes.toString('utf8'));
  const validation = parseWorldDocument(world.type, world.id, document);
  if (!validation.success) throw new Error('world ' + world.id + ' has invalid content: ' + JSON.stringify(validation.error.issues));
  worldDocuments.push({ id: world.id, contentBase64: bytes.toString('base64') });
}
const assets = [];
let totalAssetBytes = 0;
for (const asset of manifest.assets) {
  const bytes = await verifyFile(asset.path, asset.sha256, `asset ${asset.id}`);
  if (bytes.length > 16_777_216) throw new Error(`asset ${asset.id} exceeds the 16 MiB file limit`);
  totalAssetBytes += bytes.length;
  if (totalAssetBytes > 67_108_864) throw new Error('content assets exceed the 64 MiB release limit');
  if (asset.kind === 'model' && asset.path.toLowerCase().endsWith('.glb')) {
    if (bytes.length < 20 || bytes.toString('ascii', 0, 4) !== 'glTF' || bytes.readUInt32LE(4) !== 2 || bytes.readUInt32LE(8) !== bytes.length) {
      throw new Error(`asset ${asset.id} is not a well-formed glTF 2.0 binary file`);
    }
    const jsonChunkLength = bytes.readUInt32LE(12);
    const jsonChunkType = bytes.toString('ascii', 16, 20);
    if (jsonChunkType !== 'JSON' || jsonChunkLength > bytes.length - 20) throw new Error(`asset ${asset.id} has an invalid GLB JSON chunk`);
    const scene = JSON.parse(bytes.toString('utf8', 20, 20 + jsonChunkLength));
    for (const node of scene.nodes ?? []) {
      if (node.mesh !== undefined && !/^[a-z0-9][a-z0-9._-]{1,63}$/.test(node.name ?? '')) {
        throw new Error(`asset ${asset.id} contains a mesh node without a stable lowercase ID`);
      }
    }
  }
  assets.push({ id: asset.id, contentBase64: bytes.toString('base64') });
}

if (command === 'validate') {
  console.log(JSON.stringify({ valid: true, contentVersion: manifest.contentVersion, worlds: manifest.worlds.length, assets: manifest.assets.length }, null, 2));
} else {
  const adminToken = process.env.PCW_ADMIN_API_TOKEN;
  if (!adminToken || adminToken.length < 32) throw new Error('Set PCW_ADMIN_API_TOKEN (at least 32 characters) before publishing.');
  const apiUrl = new URL('/api/admin/content/publish', process.env.PCW_API_URL ?? 'http://127.0.0.1:3000');
  const response = await fetch(apiUrl, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ manifest, worldDocuments, assets }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`publish failed (${response.status}): ${result.error ?? 'request_failed'}`);
  console.log(JSON.stringify({ published: true, ...result }, null, 2));
}
