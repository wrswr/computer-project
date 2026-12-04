import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { contentManifestSchema } from '../apps/api/content-manifest.mjs';
import { parseWorldDocument } from '../apps/api/adventure-content.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const contentVersion = process.argv[2] ?? 'campaign-1.4.0';
const contentRoot = path.join(root, 'content', contentVersion);
const manifest = contentManifestSchema.parse(JSON.parse(await readFile(path.join(contentRoot, 'manifest.json'), 'utf8')));
const counts = Object.fromEntries(['adventure', 'clinic', 'builder', 'arena', 'tower-defense', 'boot-escape'].map((type) => [
  type, manifest.worlds.filter((world) => world.type === type).length,
]));
assert.deepEqual(counts, { adventure: 13, clinic: 14, builder: 3, arena: 13, 'tower-defense': 1, 'boot-escape': 2 });
const graphFixture = structuredClone(manifest);
const fixtureAdventure = graphFixture.worlds.find((world) => world.type === 'adventure');
const fixtureClinic = graphFixture.worlds.find((world) => world.type === 'clinic');
const fixtureArena = graphFixture.worlds.find((world) => world.type === 'arena');
fixtureAdventure.references = [
  { relation: 'diagnosis', worldId: fixtureClinic.id },
  { relation: 'practice', worldId: fixtureArena.id },
];
assert.equal(contentManifestSchema.safeParse(graphFixture).success, true, 'manifest must accept typed cross-play references');
const danglingReferenceManifest = structuredClone(manifest);
danglingReferenceManifest.worlds.find((world) => world.type === 'adventure').references = [{ relation: 'practice', worldId: 'missing-arena' }];
assert.equal(contentManifestSchema.safeParse(danglingReferenceManifest).success, false, 'manifest must reject dangling cross-play references');
const wrongReferenceTypeManifest = structuredClone(manifest);
wrongReferenceTypeManifest.worlds.find((world) => world.type === 'adventure').references = [{ relation: 'practice', worldId: fixtureClinic.id }];
assert.equal(contentManifestSchema.safeParse(wrongReferenceTypeManifest).success, false, 'manifest must reject references to the wrong mode');
const adventuresWithReferences = manifest.worlds.filter((world) => world.type === 'adventure' && world.references !== undefined);
if (adventuresWithReferences.length > 0) {
  assert.equal(adventuresWithReferences.length, 13, 'published graph must annotate every adventure region');
  assert.ok(adventuresWithReferences.every((world) => world.references.some((reference) => reference.relation === 'practice')),
    'every adventure region must lead to its matching precision practice');
}

const documentsById = new Map();
for (const world of manifest.worlds) {
  const bytes = await readFile(path.join(contentRoot, world.contentFile));
  assert.equal(createHash('sha256').update(bytes).digest('hex'), world.sha256, world.id + ' content hash must match manifest');
  const document = JSON.parse(bytes.toString('utf8'));
  documentsById.set(world.id, document);
  const parsed = parseWorldDocument(world.type, world.id, document);
  assert.equal(parsed.success, true, world.id + ' must pass its strict typed schema');
  assert.equal(parsed.data.worldId, world.id);
  assert.equal(parseWorldDocument(world.type, world.id, { ...document, injected: true }).success, false, world.id + ' schema must reject unknown fields');
}

const relationCounts = {};
for (const adventure of adventuresWithReferences) {
  const adventureDocument = documentsById.get(adventure.id);
  for (const reference of adventure.references) {
    relationCounts[reference.relation] = (relationCounts[reference.relation] ?? 0) + 1;
    const targetDocument = documentsById.get(reference.worldId);
    if (reference.relation === 'practice') {
      assert.equal(targetDocument?.scenario?.rootComponent, adventureDocument.component,
        adventure.id + ' practice reference must target the matching hardware component');
    } else if (reference.relation === 'diagnosis') {
      const gameCase = targetDocument?.gameCase;
      assert.ok(gameCase && [gameCase.rootCause, ...(gameCase.rootCauses ?? [])].includes(adventureDocument.component),
        adventure.id + ' diagnosis reference must include the linked component as a cause');
    }
  }
}

const defenseWorld = manifest.worlds.find((world) => world.type === 'tower-defense');
const defenseDocument = JSON.parse(await readFile(path.join(contentRoot, defenseWorld.contentFile), 'utf8'));
const duplicateWave = structuredClone(defenseDocument);
duplicateWave.challenge.waves[1].id = duplicateWave.challenge.waves[0].id;
assert.equal(parseWorldDocument('tower-defense', defenseWorld.id, duplicateWave).success, false, 'tower defense must reject duplicate wave IDs');
const emptyWave = structuredClone(defenseDocument);
emptyWave.challenge.waves[0].loads = {};
assert.equal(parseWorldDocument('tower-defense', defenseWorld.id, emptyWave).success, false, 'tower defense must reject waves without load');
const bootWorld = manifest.worlds.find((world) => world.type === 'boot-escape');
const bootDocument = JSON.parse(await readFile(path.join(contentRoot, bootWorld.contentFile), 'utf8'));
const wrongAnswer = structuredClone(bootDocument);
wrongAnswer.scenario.steps[0].correctOptionId = 'missing-option';
assert.equal(parseWorldDocument('boot-escape', bootWorld.id, wrongAnswer).success, false, 'boot escape must reject a missing correct answer');
console.log(JSON.stringify({ contentVersion: manifest.contentVersion, counts, relationCounts, checkedHashes: manifest.worlds.length, strictUnknownFields: true, crossReferenceChecks: true, verified: true }));
