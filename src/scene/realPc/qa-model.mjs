import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Box3, Vector3 } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { inspectGlbAsset } from '../../../apps/api/glb-qa.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const assetPath = process.env.REAL_PC_MODEL_PATH
  ? path.resolve(process.env.REAL_PC_MODEL_PATH)
  : path.resolve(here, '../../../public/models/real-pc/pc-world-atx-tower.glb');
const evidencePath = process.env.REAL_PC_QA_EVIDENCE
  ? path.resolve(process.env.REAL_PC_QA_EVIDENCE)
  : path.resolve(here, '../../../docs/evidence/2026-12-15/real-pc-model');
const expected = ['case', 'sidePanel', 'backPanel', 'motherboard', 'cpu', 'memory', 'storage', 'cooler', 'psu', 'gpu', 'powerCabling'];
const bytes = await readFile(assetPath);
const binary = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
const loader = new GLTFLoader();
const gltf = await new Promise((resolve, reject) => loader.parse(binary, '', resolve, reject));
const names = [];
const materialNames = new Set();
const partTriangles = {};
const invalidMeshCounts = [];
let triangles = 0;
let vertices = 0;
let primitives = 0;
gltf.scene.traverse((object) => {
  names.push(object.name);
  if (!object.isMesh) return;
  const mesh = object;
  primitives += 1;
  vertices += mesh.geometry.attributes.position.count;
  const count = mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count;
  const meshTriangles = count / 3;
  if (count % 3 !== 0) invalidMeshCounts.push({ name: object.name, count });
  triangles += meshTriangles;
  partTriangles[mesh.parent?.name ?? mesh.name] = (partTriangles[mesh.parent?.name ?? mesh.name] ?? 0) + meshTriangles;
  for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) materialNames.add(material.name);
});

const missing = expected.filter((name) => !names.includes(name));
if (missing.length) throw new Error(`Missing model part groups: ${missing.join(', ')}`);
const bounds = new Box3().setFromObject(gltf.scene);
const dimensions = bounds.getSize(new Vector3());
const apiQa = inspectGlbAsset(bytes, { maxTriangles: 100_000, maxVertices: 500_000, maxPrimitives: 48 });
const groupBounds = Object.fromEntries(expected.map((name) => {
  const object = gltf.scene.getObjectByName(name);
  const size = object ? new Box3().setFromObject(object).getSize(new Vector3()) : new Vector3();
  return [name, size.toArray().map((value) => Number(value.toFixed(3)))];
}));
if (invalidMeshCounts.length) throw new Error(`Found non-triangle index counts: ${JSON.stringify(invalidMeshCounts)}`);
const report = {
  asset: assetPath,
  bytes: bytes.byteLength,
  parts: expected.map((name) => ({ id: name, present: names.includes(name), triangles: partTriangles[name] ?? 0 })),
  groups: expected.length,
  uniqueMaterials: materialNames.size,
  triangles,
  vertices,
  primitives,
  apiQa,
  groupBounds,
  bounds: {
    min: bounds.min.toArray().map((value) => Number(value.toFixed(3))),
    max: bounds.max.toArray().map((value) => Number(value.toFixed(3))),
    dimensions: dimensions.toArray().map((value) => Number(value.toFixed(3))),
  },
  checks: {
    allNamedGroupsPresent: true,
    allMeshCountsAreTriangles: invalidMeshCounts.length === 0,
    finiteBounds: Number.isFinite(dimensions.length()),
    withinGameBudget: triangles <= 100_000 && vertices <= 500_000 && primitives <= 48 && apiQa.valid,
    under8MB: bytes.byteLength < 8 * 1024 * 1024,
    fileUnder20MB: bytes.byteLength < 20 * 1024 * 1024,
  },
};
if (process.env.REAL_PC_QA_NO_WRITE !== '1') {
  const { mkdir } = await import('node:fs/promises');
  await mkdir(evidencePath, { recursive: true });
  await writeFile(path.join(evidencePath, 'model-structure.json'), JSON.stringify(report, null, 2) + '\n');
}
console.log(JSON.stringify(report, null, 2));
if (!report.checks.withinGameBudget) throw new Error(`Model fails the static game budget: ${apiQa.errors.join('; ')}`);
