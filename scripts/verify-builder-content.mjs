import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseWorldDocument } from '../apps/api/adventure-content.mjs';
import { contentManifestSchema } from '../apps/api/content-manifest.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const contentVersion = process.argv[2] ?? 'campaign-1.4.0';
const contentRoot = path.join(root, 'content', contentVersion);
const manifest = contentManifestSchema.parse(JSON.parse(await readFile(path.join(contentRoot, 'manifest.json'), 'utf8')));
const builderWorlds = manifest.worlds.filter((world) => world.type === 'builder');
assert.equal(builderWorlds.length, 3, 'versioned campaign must include all three build challenges');

for (const world of builderWorlds) {
  const bytes = await readFile(path.join(contentRoot, world.contentFile));
  assert.equal(createHash('sha256').update(bytes).digest('hex'), world.sha256, `${world.id} content hash must match manifest`);
  const document = JSON.parse(bytes.toString('utf8'));
  const parsed = parseWorldDocument('builder', world.id, document);
  assert.equal(parsed.success, true, `${world.id} must pass the strict builder schema`);
  assert.equal(parsed.data.challenge.id.toLowerCase(), world.id, `${world.id} manifest and challenge IDs must match`);
  assert.equal(Object.values(parsed.data.challenge.workloadWeights).reduce((sum, weight) => sum + weight, 0), 1, `${world.id} scoring weights must total 1`);
}

const graduationWorld = builderWorlds.find((world) => world.id === 'build-creator-002');
const graduation = graduationWorld
  ? JSON.parse((await readFile(path.join(contentRoot, graduationWorld.contentFile))).toString('utf8'))
  : null;
if (manifest.contentVersion === 'campaign-1.4.0') {
  assert.equal(graduation?.challenge.scoreModelVersion, 2, 'campaign-1.4.0 graduation challenge must publish score model V2');
}

console.log(JSON.stringify({ contentVersion: manifest.contentVersion, buildChallenges: builderWorlds.length, graduationScoreModel: graduation?.challenge.scoreModelVersion ?? 1, verified: true }));
