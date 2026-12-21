import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';

// Three.js' exporter uses FileReader only to assemble the final GLB in Node.
globalThis.FileReader ??= class NodeFileReader {
  result = null;
  onloadend = null;
  onerror = null;

  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then((buffer) => {
      this.result = buffer;
      this.onloadend?.();
    }).catch((error) => this.onerror?.(error));
  }
};

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outputDirectory = path.join(root, 'public', 'art');
const outputPath = path.join(outputDirectory, 'pcw-glitch-leviathan.glb');
const manifestPath = path.join(outputDirectory, 'asset-manifest.json');

const scene = new THREE.Scene();
const creature = new THREE.Group();
creature.name = 'PCW_GlitchLeviathan';
scene.add(creature);

const materials = {
  shell: new THREE.MeshStandardMaterial({ name: 'M_Leviathan_AgedCopper', color: 0xd39b56, metalness: 0.54, roughness: 0.42, emissive: 0x38200c, emissiveIntensity: 0.16 }),
  dark: new THREE.MeshStandardMaterial({ name: 'M_Leviathan_Obsidian', color: 0x385860, metalness: 0.34, roughness: 0.5, emissive: 0x102d32, emissiveIntensity: 0.22 }),
  teal: new THREE.MeshStandardMaterial({ name: 'M_Leviathan_Teal', color: 0x38c9b1, metalness: 0.42, roughness: 0.3, emissive: 0x087a69, emissiveIntensity: 0.7 }),
  cyan: new THREE.MeshStandardMaterial({ name: 'M_Leviathan_Glitch', color: 0x78edff, metalness: 0.24, roughness: 0.24, emissive: 0x12bbd8, emissiveIntensity: 1.35 }),
  amber: new THREE.MeshStandardMaterial({ name: 'M_Leviathan_Amber', color: 0xf0b75f, metalness: 0.58, roughness: 0.31, emissive: 0x9a4816, emissiveIntensity: 0.55 }),
  ceramic: new THREE.MeshStandardMaterial({ name: 'M_Leviathan_Ceramic', color: 0xc5d3c7, metalness: 0.36, roughness: 0.29 }),
};

function addMesh(name, geometry, material, position = [0, 0, 0], rotation = [0, 0, 0], scale = [1, 1, 1]) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  mesh.position.set(...position);
  mesh.rotation.set(...rotation);
  mesh.scale.set(...scale);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  creature.add(mesh);
  return mesh;
}

function addFin(name, side) {
  const vertices = [
    0.88, 0.14, side * 0.42,
    -0.5, 0.17, side * 0.4,
    -0.95, 0.08, side * 1.72,
    0.22, 0.31, side * 1.34,
    0.76, 0.22, side * 0.92,
    0.24, -0.12, side * 1.35,
    -0.68, -0.08, side * 1.5,
  ];
  const indices = side > 0
    ? [0, 1, 3, 1, 2, 3, 3, 2, 5, 5, 2, 6, 0, 3, 4, 4, 3, 5]
    : [0, 3, 1, 1, 3, 2, 3, 5, 2, 5, 6, 2, 0, 4, 3, 4, 5, 3];
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  addMesh(name, geometry, materials.shell);
  addMesh(`${name}_Ridge`, new THREE.BoxGeometry(0.83, 0.055, 0.07, 1, 1, 1), materials.amber,
    [-0.03, 0.245, side * 0.91], [0, side * 0.04, side * -0.21], [1, 1, 1]);
  for (let index = 0; index < 3; index += 1) {
    addMesh(`${name}_Circuit_${index + 1}`, new THREE.BoxGeometry(0.36, 0.028, 0.035), index === 1 ? materials.cyan : materials.teal,
      [0.18 - index * 0.29, 0.275, side * (0.62 + index * 0.2)], [0, side * 0.08, side * 0.16]);
  }
}

// Low-poly ray body: its forward end points along +X toward the player core.
addMesh('Leviathan_Mantle', new THREE.SphereGeometry(1, 14, 9), materials.dark, [-0.04, 0, 0], [0, 0, 0], [1.42, 0.51, 0.82]);
addMesh('Leviathan_ArmoredDorsal', new THREE.SphereGeometry(1, 12, 8), materials.shell, [0.12, 0.28, 0], [0, 0, 0], [1.05, 0.29, 0.62]);
addFin('Leviathan_RightWing', 1);
addFin('Leviathan_LeftWing', -1);

// A visible CPU/fan core gives the boss a recognizable hardware silhouette.
addMesh('Leviathan_CoreHousing', new THREE.CylinderGeometry(0.44, 0.52, 0.2, 10), materials.amber, [0.68, 0.39, 0], [Math.PI / 2, 0, 0]);
addMesh('Leviathan_Core', new THREE.CylinderGeometry(0.35, 0.35, 0.12, 12), materials.teal, [0.68, 0.47, 0], [Math.PI / 2, 0, 0]);
const fanGroup = new THREE.Group();
fanGroup.name = 'Leviathan_CoreFan';
fanGroup.position.set(0.68, 0.54, 0);
creature.add(fanGroup);
fanGroup.add(new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.038, 5, 14), materials.cyan));
for (let blade = 0; blade < 5; blade += 1) {
  const rotorBlade = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.32, 0.045), blade % 2 ? materials.ceramic : materials.teal);
  rotorBlade.name = `Leviathan_FanBlade_${blade + 1}`;
  rotorBlade.position.set(0, 0.15, 0.015);
  rotorBlade.rotation.z = blade * Math.PI * 2 / 5;
  rotorBlade.castShadow = true;
  fanGroup.add(rotorBlade);
}
fanGroup.add(new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), materials.amber));

for (let index = 0; index < 3; index += 1) {
  const x = -0.58 + index * 0.36;
  addMesh(`Leviathan_MemorySpine_${index + 1}`, new THREE.BoxGeometry(0.16, 0.62, 0.11), index === 1 ? materials.cyan : materials.teal,
    [x, 0.58, 0], [0, 0, -0.16]);
  addMesh(`Leviathan_MemoryContact_${index + 1}`, new THREE.BoxGeometry(0.2, 0.065, 0.14), materials.amber, [x, 0.28, 0]);
}

// Three signal eyes and a tapered PCB tail.
for (const side of [-1, 1]) {
  addMesh(`Leviathan_EyeHousing_${side}`, new THREE.SphereGeometry(0.19, 9, 6), materials.shell, [1.05, 0.22, side * 0.34], [0, 0, 0], [1, 0.85, 0.7]);
  addMesh(`Leviathan_Eye_${side}`, new THREE.SphereGeometry(0.105, 9, 6), materials.cyan, [1.12, 0.25, side * 0.37]);
}
addMesh('Leviathan_Tail', new THREE.ConeGeometry(0.16, 2.15, 6), materials.dark, [-1.72, -0.03, 0], [0, 0, Math.PI / 2]);
for (let index = 0; index < 4; index += 1) {
  addMesh(`Leviathan_TailSignal_${index + 1}`, new THREE.OctahedronGeometry(0.095, 0), index % 2 ? materials.amber : materials.cyan,
    [-0.95 - index * 0.48, -0.03, 0]);
}

scene.updateMatrixWorld(true);
const exporter = new GLTFExporter();
const binary = await new Promise((resolve, reject) => {
  exporter.parse(scene, resolve, reject, {
    binary: true,
    onlyVisible: true,
    trs: false,
    truncateDrawRange: true,
    includeCustomExtensions: false,
  });
});
if (!(binary instanceof ArrayBuffer)) throw new Error('GLTFExporter did not return a binary GLB');
const bytes = Buffer.from(binary);

await mkdir(outputDirectory, { recursive: true });
await writeFile(outputPath, bytes);

const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
manifest.assetSetVersion = 'art-v7';
const existing = manifest.assets.find((asset) => asset.id === 'art-pcw-glitch-leviathan-3d');
const nextAsset = {
  id: 'art-pcw-glitch-leviathan-3d',
  path: 'pcw-glitch-leviathan.glb',
  kind: 'model',
  bytes: bytes.length,
  sha256: createHash('sha256').update(bytes).digest('hex'),
  source: 'PC WORLD 原创低多边形模型；使用项目 Three.js GLTFExporter 程序化建模/导出，无外部纹理或第三方素材',
  license: 'PC WORLD 项目资产；项目外再分发需项目所有者批准',
  alt: '硬件防线第五波首领“信号巨兽”：铜色主板飞鳐、发光 CPU 风扇核心与内存脊刺。',
  usedBy: ['src/scene/DefenseLeviathan.tsx'],
  budget: { triangles: 6000, nodes: 64, materials: 8, primitives: 64 },
};
if (existing) manifest.assets[manifest.assets.indexOf(existing)] = nextAsset;
else manifest.assets.push(nextAsset);
await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n');

console.log(JSON.stringify({ path: path.relative(root, outputPath), bytes: bytes.length, sha256: nextAsset.sha256, assetSetVersion: manifest.assetSetVersion }));
