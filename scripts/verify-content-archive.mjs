import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir, realpath } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { contentManifestSchema } from '../apps/api/content-manifest.mjs';
import { parseWorldDocument } from '../apps/api/adventure-content.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const contentRoot = path.join(root, 'content');
const versions = process.argv.slice(2);
const directories = versions.length ? versions : (await readdir(contentRoot, { withFileTypes: true }))
  .filter((entry) => entry.isDirectory() && /^campaign-\d+\.\d+(?:\.\d+)?$/.test(entry.name))
  .map((entry) => entry.name)
  .sort((a, b) => {
    const left = a.slice('campaign-'.length).split('.').map(Number);
    const right = b.slice('campaign-'.length).split('.').map(Number);
    for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
      const delta = (left[index] ?? 0) - (right[index] ?? 0);
      if (delta) return delta;
    }
    return 0;
  });

assert.ok(directories.length > 0, 'at least one content archive version must be selected');
const relationTypes = new Map([
  ['practice', 'arena'], ['diagnosis', 'clinic'], ['assembly', 'builder'],
  ['defense', 'tower-defense'], ['boot-recovery', 'boot-escape'],
]);
const reports = [];

for (const version of directories) {
  assert.match(version, /^campaign-\d+\.\d+(?:\.\d+)?$/, 'version must be a content archive directory name');
  const versionRoot = path.join(contentRoot, version);
  const resolvedVersionRoot = await realpath(versionRoot);
  const manifestBytes = await readFile(path.join(versionRoot, 'manifest.json'));
  const manifest = contentManifestSchema.parse(JSON.parse(manifestBytes.toString('utf8')));
  assert.equal(manifest.contentVersion, version, 'manifest version must match its immutable directory');
  assert.ok(manifest.worlds.length > 0, 'archive must contain content documents');
  const ids = new Set();
  for (const entry of manifest.worlds) {
    assert.equal(ids.has(entry.id), false, `${version}: duplicate world id ${entry.id}`);
    ids.add(entry.id);
    const absolute = path.resolve(versionRoot, entry.contentFile);
    assert.ok(absolute.startsWith(versionRoot + path.sep), `${version}/${entry.id}: content path must stay inside archive`);
    const resolvedFile = await realpath(absolute);
    const relativeToArchive = path.relative(resolvedVersionRoot, resolvedFile);
    assert.ok(relativeToArchive && !relativeToArchive.startsWith('..') && !path.isAbsolute(relativeToArchive),
      `${version}/${entry.id}: resolved content path must stay inside archive`);
    const bytes = await readFile(resolvedFile);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), entry.sha256, `${version}/${entry.id}: content hash`);
    const document = JSON.parse(bytes.toString('utf8'));
    const parsed = parseWorldDocument(entry.type, entry.id, document);
    assert.equal(parsed.success, true, `${version}/${entry.id}: current server must parse archived document`);
    assert.equal(parseWorldDocument(entry.type, entry.id, { ...document, __archiveUnknownField: true }).success, false,
      `${version}/${entry.id}: schema must reject an unknown field`);
  }

  let references = 0;
  for (const entry of manifest.worlds) {
    for (const reference of entry.references ?? []) {
      references += 1;
      const target = manifest.worlds.find((candidate) => candidate.id === reference.worldId);
      assert.ok(target, `${version}/${entry.id}: reference ${reference.worldId} must exist`);
      const expectedType = relationTypes.get(reference.relation);
      assert.ok(expectedType, `${version}/${entry.id}: unknown reference relation ${reference.relation}`);
      assert.equal(target.type, expectedType, `${version}/${entry.id}: ${reference.relation} reference target type`);
    }
  }
  reports.push({ contentVersion: version, documentCount: manifest.worlds.length, referenceCount: references, verified: true });
}

console.log(JSON.stringify({ verified: true, versionCount: reports.length, documentCount: reports.reduce((sum, item) => sum + item.documentCount, 0), reports }));
