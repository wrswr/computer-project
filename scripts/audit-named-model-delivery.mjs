import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = file => {
  if (typeof file !== 'string' || path.isAbsolute(file) || file.split(/[\\/]/).includes('..'))
    throw new Error('Unsafe path: ' + file);
  return readFile(path.join(root, file));
};
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const manifest = JSON.parse(await read('docs/art/named-model-delivery.json'));
const catalog = (await read('src/components/atlas-model-catalog.ts')).toString();
const errors = [];
const ids = new Set();
for (const asset of manifest.assets) {
  try {
    if (ids.has(asset.id)) throw new Error('duplicate ID');
    ids.add(asset.id);
    const mapping = catalog.match(new RegExp("'" + asset.id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + "'\\s*:\\s*\\{[^}]*path:\\s*'([^']+)'"));
    if (!mapping || 'public/' + mapping[1] !== asset.gameGlb) throw new Error('atlas path mismatch');
    await read(asset.sourceNotes);
    for (const source of asset.sourceFiles) {
      if (hash(await read(source.path)) !== source.sha256) throw new Error('source hash mismatch: ' + source.path);
    }
    for (const resource of [asset, ...(asset.variants ?? [])]) {
      const bytes = await read(resource.gameGlb);
      if (hash(bytes) !== resource.sha256) throw new Error('GLB hash mismatch: ' + resource.gameGlb);
      if (bytes.toString('ascii', 0, 4) !== 'glTF' || bytes.readUInt32LE(4) !== 2 ||
          bytes.readUInt32LE(8) !== bytes.length || bytes.toString('ascii', 16, 20) !== 'JSON')
        throw new Error('invalid GLB header');
      const gltf = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
      let triangles = 0;
      for (const mesh of gltf.meshes ?? []) for (const primitive of mesh.primitives) {
        if ((primitive.mode ?? 4) !== 4) throw new Error('non-triangle primitive');
        const count = gltf.accessors[primitive.indices ?? primitive.attributes.POSITION].count;
        triangles += Math.floor(count / 3);
      }
      const observed = { triangles, materials: (gltf.materials ?? []).length, images: (gltf.images ?? []).length };
      for (const key of Object.keys(observed)) {
        if (observed[key] !== resource.observed[key] || observed[key] > resource.budget[key])
          throw new Error(key + ' count or budget mismatch: ' + resource.gameGlb);
      }
    }
  } catch (error) { errors.push(asset.id + ': ' + error.message); }
}
for (const match of catalog.matchAll(/^  '([^']+)': \{ category:/gm)) {
  if (!ids.has(match[1])) errors.push('Missing manifest entry: ' + match[1]);
}
if (errors.length) { process.stderr.write(errors.join('\n') + '\n'); process.exitCode = 1; }
else process.stdout.write('Named model delivery metadata matches files.\n');
