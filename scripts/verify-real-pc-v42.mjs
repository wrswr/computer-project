import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const manifest = JSON.parse(await readFile('scripts/fixtures/real-pc-v42-manifest.json', 'utf8'));
assert.equal(manifest.resources.length, 11);
assert.equal(new Set(manifest.resources.map((item) => item.id)).size, 11);
let bytes = 0;
for (const item of [...manifest.resources, ...manifest.codeFiles]) {
  const file = await readFile(item.destination);
  assert.equal(file.length, item.bytes, item.destination + ' size');
  assert.equal(createHash('sha256').update(file).digest('hex'), item.sha256, item.destination + ' hash');
  if (!item.destination.endsWith('.glb')) continue;
  bytes += file.length;
  assert.equal(file.toString('ascii', 0, 4), 'glTF');
  assert.equal(file.readUInt32LE(4), 2);
  assert.equal(file.readUInt32LE(8), file.length);
  assert.equal(file.toString('ascii', 16, 20), 'JSON');
  const gltf = JSON.parse(file.toString('utf8', 20, 20 + file.readUInt32LE(12)).trim());
  const targetCount = Math.max(0, ...(gltf.meshes ?? []).flatMap((mesh) => mesh.primitives.map((primitive) => primitive.targets?.length ?? 0)));
  assert.equal(targetCount, item.morphTargets, item.id + ' morph targets');
}
const motion = JSON.parse(await readFile('src/scene/realPcV42/motion-paths.json', 'utf8'));
assert.equal(motion.stages.length, 10);
assert.ok(motion.stages.every((value, index) => Number.isFinite(value) && (!index || value > motion.stages[index - 1])));
assert.equal(motion.stages[0], 0);
assert.equal(motion.stages.at(-1), 1);
assert.equal(manifest.resources.find((item) => item.id === 'powerCabling')?.morphTargets, motion.stages.length - 1);
assert.equal(bytes, 6117056);
console.log(JSON.stringify({ status: 'passed', version: manifest.version, resources: 11, bytes, cableStages: motion.stages.length }));
