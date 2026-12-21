import assert from 'node:assert/strict';
import { inspectGlbAsset } from '../apps/api/glb-qa.mjs';

function makeGlb(document, binary = Buffer.alloc(36)) {
  document.buffers ??= [{ byteLength: binary.length }];
  document.buffers[0].byteLength ??= binary.length;
  document.bufferViews ??= [{ buffer: 0, byteOffset: 0, byteLength: binary.length }];
  document.accessors ??= [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' }];
  document.meshes ??= [{ primitives: [{ attributes: { POSITION: 0 } }] }];
  document.nodes ??= [{ mesh: 0 }];
  document.scenes ??= [{ nodes: [0] }];
  document.scene ??= 0;
  document.asset ??= { version: '2.0' };

  const json = Buffer.from(JSON.stringify(document), 'utf8');
  const paddedJsonLength = Math.ceil(json.length / 4) * 4;
  const paddedBinaryLength = Math.ceil(binary.length / 4) * 4;
  const result = Buffer.alloc(12 + 8 + paddedJsonLength + 8 + paddedBinaryLength);
  result.write('glTF', 0, 'ascii');
  result.writeUInt32LE(2, 4);
  result.writeUInt32LE(result.length, 8);
  result.writeUInt32LE(paddedJsonLength, 12);
  result.write('JSON', 16, 'ascii');
  json.copy(result, 20);
  result.fill(0x20, 20 + json.length, 20 + paddedJsonLength);
  const binaryHeader = 20 + paddedJsonLength;
  result.writeUInt32LE(paddedBinaryLength, binaryHeader);
  result.write('BIN\0', binaryHeader + 4, 'ascii');
  binary.copy(result, binaryHeader + 8);
  return result;
}

const validGlb = makeGlb({});
const valid = inspectGlbAsset(validGlb);
assert.equal(valid.valid, true, valid.errors.join('; '));
assert.equal(valid.stats.triangles, 1);

const externalTextureGlb = makeGlb({
  images: [{ uri: '../textures/albedo.png' }],
  textures: [{ source: 0 }],
  materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }],
  meshes: [{ primitives: [{ attributes: { POSITION: 0 }, material: 0 }] }],
});
const externalTexture = inspectGlbAsset(externalTextureGlb);
assert.equal(externalTexture.valid, false);
assert.equal(externalTexture.stats.externalDependencies, 1);
assert.match(externalTexture.errors.join('\n'), /embed textures/);

const externalBufferGlb = makeGlb({ buffers: [{ byteLength: 36, uri: 'https://assets.example/positions.bin' }] });
const externalBuffer = inspectGlbAsset(externalBufferGlb);
assert.equal(externalBuffer.valid, false);
assert.equal(externalBuffer.stats.externalDependencies, 1);

const oversizedVertexCount = 300_003;
const oversized = makeGlb({
  buffers: [{ byteLength: oversizedVertexCount * 12 }],
  bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: oversizedVertexCount * 12 }],
  accessors: [{ bufferView: 0, componentType: 5126, count: oversizedVertexCount, type: 'VEC3' }],
}, Buffer.alloc(oversizedVertexCount * 12));
const largeMesh = inspectGlbAsset(oversized);
assert.equal(largeMesh.valid, false);
assert.equal(largeMesh.stats.triangles, 100_001);
assert.match(largeMesh.errors.join('\n'), /triangle count/);

console.log(JSON.stringify({ verified: true, validTriangle: valid.stats.triangles, externalTextureRejected: !externalTexture.valid, externalBufferRejected: !externalBuffer.valid, overBudgetTriangles: largeMesh.stats.triangles }));
