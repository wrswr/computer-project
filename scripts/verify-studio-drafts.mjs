import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { validStudioDraft } from '../apps/api/content-studio-drafts.mjs';
import { loadVerifierModules } from './load-verifier-modules.mjs';

const manifest = JSON.parse(await readFile(new URL('../content/campaign-1.5.2/manifest.json', import.meta.url), 'utf8'));
const base = {
  manifest: { ...manifest, assets: [{ id: 'fixture-asset', path: 'models/fixture.glb', sha256: 'a'.repeat(64), kind: 'model', license: 'CC0', source: 'fixture' }] },
  worldDocuments: Object.fromEntries(manifest.worlds.map(world => [world.id, '{ unfinished JSON 😀'])),
  assets: [{ path: 'models/fixture.glb', type: 'model/gltf-binary', base64: Buffer.from('fixture').toString('base64') }],
};
assert.equal(validStudioDraft(base), true, 'unfinished documents and valid Unicode are retained');
const reject = (change, message) => { const draft = structuredClone(base); change(draft); assert.equal(validStudioDraft(draft), false, message); };
reject(d => { d.assets[0].path = '../escape.glb'; }, 'traversal');
reject(d => { d.assets[0].base64 = 'Zh=='; }, 'noncanonical base64');
reject(d => { d.assets[0].base64 = '!!!!'; }, 'invalid base64');
reject(d => { d.worldDocuments[manifest.worlds[0].id] = String.fromCharCode(0); }, 'PostgreSQL null');
reject(d => { d.worldDocuments[manifest.worlds[0].id] = String.fromCharCode(0xd800); }, 'unpaired surrogate');
reject(d => { delete d.worldDocuments[manifest.worlds[0].id]; }, 'missing world');
reject(d => { d.manifest.worlds.push(d.manifest.worlds[0]); }, 'duplicate world');
reject(d => { d.manifest.extra = { unsafe: String.fromCharCode(0) }; }, 'unexpected manifest field');
reject(d => { d.assets[0].extra = 'unexpected'; }, 'unexpected asset field');
reject(d => { d.worldDocuments[manifest.worlds[0].id] = 'x'.repeat(512001); }, 'document size');
const [portable] = await loadVerifierModules(['/src/storage/studio-draft.ts']);
const archive = portable.serializeStudioDraftArchive(base);
assert.deepEqual(portable.parseStudioDraftArchive(archive), base, 'portable archive preserves unfinished documents and assets');
const files = portable.decodeStudioDraft(portable.parseStudioDraftArchive(archive));
assert.equal(await files.get('models/fixture.glb').text(), 'fixture', 'portable binary asset is restored');
assert.deepEqual(await portable.encodeStudioDraft({ manifest: base.manifest, worldDocuments: base.worldDocuments, sourceFiles: files }), base);
assert.throws(() => portable.parseStudioDraftArchive('{'), /JSON/);
assert.throws(() => portable.parseStudioDraftArchive(JSON.stringify({ ...JSON.parse(archive), version: 2 })), /无效/);
const unsafe = structuredClone(base);
unsafe.assets[0].path = '../escape.glb';
assert.throws(() => portable.serializeStudioDraftArchive(unsafe), /无效/);
assert.throws(() => portable.parseStudioDraftArchive(JSON.stringify({ format: 'pc-world-studio-draft', version: 1, payload: unsafe })), /无效/);
console.log(JSON.stringify({ status: 'passed', checks: 18, worlds: manifest.worlds.length }));
