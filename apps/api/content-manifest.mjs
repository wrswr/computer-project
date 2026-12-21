import { z } from 'zod';

const stableId = z.string().regex(/^[a-z0-9][a-z0-9._-]{1,63}$/);
const safeAssetPath = z.string().min(1).max(240).refine((value) => {
  if (value.includes('\\') || value.startsWith('/') || /^[a-z]+:/i.test(value)) return false;
  const segments = value.split('/');
  return segments.every((segment) => segment && segment !== '.' && segment !== '..' && /^[a-zA-Z0-9._-]+$/.test(segment));
}, 'asset path must be a normalized relative path');
const contentReferenceSchema = z.object({
  relation: z.enum(['practice', 'diagnosis', 'assembly', 'defense', 'boot-recovery']),
  worldId: stableId,
}).strict();
const referencedWorldTypes = {
  practice: 'arena',
  diagnosis: 'clinic',
  assembly: 'builder',
  defense: 'tower-defense',
  'boot-recovery': 'boot-escape',
};

export const contentManifestSchema = z.object({
  schemaVersion: z.literal(1),
  contentVersion: z.string().trim().min(3).max(100).regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/),
  simulationVersion: z.string().trim().min(1).max(100),
  releaseNotes: z.string().max(4000).default(''),
  worlds: z.array(z.object({
    id: stableId,
    type: z.enum(['adventure', 'arena', 'tower-defense', 'clinic', 'boot-escape', 'builder']),
    title: z.string().trim().min(1).max(120),
    objective: z.string().trim().min(1).max(500),
    contentFile: safeAssetPath,
    sha256: z.string().regex(/^[a-f0-9]{64}$/i),
    references: z.array(contentReferenceSchema).max(32).optional(),
  }).strict()).min(1).max(500),
  assets: z.array(z.object({
    id: stableId,
    path: safeAssetPath,
    sha256: z.string().regex(/^[a-f0-9]{64}$/i),
    kind: z.enum(['model', 'texture', 'audio', 'effect', 'thumbnail']),
    license: z.string().trim().min(1).max(120),
    source: z.string().trim().min(1).max(500),
  }).strict()).max(5000).default([]),
}).strict().superRefine((manifest, context) => {
  const ids = new Set();
  const paths = new Set();
  const worldTypes = new Map(manifest.worlds.map((world) => [world.id, world.type]));
  for (const [index, world] of manifest.worlds.entries()) {
    if (ids.has(world.id)) context.addIssue({ code: 'custom', path: ['worlds', index, 'id'], message: 'world IDs must be unique' });
    ids.add(world.id);
    const references = new Set();
    for (const [referenceIndex, reference] of (world.references ?? []).entries()) {
      const key = `${reference.relation}:${reference.worldId}`;
      if (references.has(key)) context.addIssue({ code: 'custom', path: ['worlds', index, 'references', referenceIndex], message: 'content references must be unique' });
      references.add(key);
      if (reference.worldId === world.id) {
        context.addIssue({ code: 'custom', path: ['worlds', index, 'references', referenceIndex, 'worldId'], message: 'content cannot reference itself' });
      }
      if (!worldTypes.has(reference.worldId)) {
        context.addIssue({ code: 'custom', path: ['worlds', index, 'references', referenceIndex, 'worldId'], message: `referenced world does not exist: ${reference.worldId}` });
      } else if (world.type !== 'adventure' || worldTypes.get(reference.worldId) !== referencedWorldTypes[reference.relation]) {
        context.addIssue({ code: 'custom', path: ['worlds', index, 'references', referenceIndex], message: `${reference.relation} references must connect an adventure world to a ${referencedWorldTypes[reference.relation]} world` });
      }
    }
  }
  for (const [index, asset] of manifest.assets.entries()) {
    if (ids.has(asset.id)) context.addIssue({ code: 'custom', path: ['assets', index, 'id'], message: 'manifest IDs must be unique' });
    ids.add(asset.id);
    if (paths.has(asset.path)) context.addIssue({ code: 'custom', path: ['assets', index, 'path'], message: 'asset paths must be unique' });
    paths.add(asset.path);
    if (asset.kind === 'model' && !asset.path.toLowerCase().endsWith('.glb')) {
      context.addIssue({ code: 'custom', path: ['assets', index, 'path'], message: 'model assets must use a self-contained .glb file' });
    }
  }
});

export function parseContentManifest(value) {
  return contentManifestSchema.parse(value);
}
