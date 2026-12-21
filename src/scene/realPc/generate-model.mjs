import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  Box3, BoxGeometry, CatmullRomCurve3, CylinderGeometry, DoubleSide, ExtrudeGeometry, Float32BufferAttribute, Matrix4,
  Group, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Shape, TorusGeometry,
  TubeGeometry, Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const outputDir = path.resolve(here, '../../../public/models/real-pc');
const glbPath = process.env.REAL_PC_MODEL_OUTPUT
  ? path.resolve(process.env.REAL_PC_MODEL_OUTPUT)
  : path.join(outputDir, 'pc-world-atx-tower.glb');

globalThis.FileReader = class FileReader {
  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then((result) => { this.result = result; this.onloadend?.(); })
      .catch((error) => { this.error = error; this.onerror?.(error); });
  }
};

const root = new Group();
root.name = 'RealPcModelRoot';
root.userData.assetKind = 'original-atx-tower';
const materials = {
  chassis: new MeshStandardMaterial({ name: 'Powder-coated graphite steel', color: '#242a2d', metalness: 0.78, roughness: 0.39 }),
  chassisEdge: new MeshStandardMaterial({ name: 'Machined dark steel edges', color: '#596164', metalness: 0.82, roughness: 0.27 }),
  innerSteel: new MeshStandardMaterial({ name: 'Zinc-coated inner steel', color: '#626b6d', metalness: 0.76, roughness: 0.36 }),
  meshDark: new MeshStandardMaterial({ name: 'Deep perforation shadow', color: '#090d10', metalness: 0.22, roughness: 0.8 }),
  glass: new MeshPhysicalMaterial({ name: 'Smoked tempered glass', color: '#75848a', metalness: 0.12, roughness: 0.19, clearcoat: 0.62, clearcoatRoughness: 0.19, transparent: true, opacity: 0.2, side: DoubleSide, depthWrite: false }),
  frame: new MeshStandardMaterial({ name: 'Anodized panel frame', color: '#151a1d', metalness: 0.83, roughness: 0.22 }),
  rubber: new MeshStandardMaterial({ name: 'Rubber isolation', color: '#0c0f10', metalness: 0.02, roughness: 0.88 }),
  board: new MeshStandardMaterial({ name: 'Matte black PCB', color: '#0d1416', metalness: 0.1, roughness: 0.72 }),
  boardEdge: new MeshStandardMaterial({ name: 'PCB solder mask edge', color: '#1b292b', metalness: 0.18, roughness: 0.56 }),
  copper: new MeshStandardMaterial({ name: 'Exposed copper traces', color: '#b67942', metalness: 0.78, roughness: 0.32 }),
  gold: new MeshStandardMaterial({ name: 'Gold-plated contacts', color: '#dcad59', metalness: 0.88, roughness: 0.24 }),
  nickel: new MeshStandardMaterial({ name: 'Nickel plated steel', color: '#aeb7b8', metalness: 0.86, roughness: 0.22 }),
  blackPlastic: new MeshStandardMaterial({ name: 'Low-gloss PC ABS', color: '#161a1c', metalness: 0.08, roughness: 0.48 }),
  darkPlastic: new MeshStandardMaterial({ name: 'Socket and connector polymer', color: '#252b2c', metalness: 0.12, roughness: 0.4 }),
  component: new MeshStandardMaterial({ name: 'Power component epoxy', color: '#101719', metalness: 0.18, roughness: 0.43 }),
  alu: new MeshStandardMaterial({ name: 'Black nickel aluminum', color: '#444d50', metalness: 0.83, roughness: 0.25 }),
  fin: new MeshStandardMaterial({ name: 'Anodized heatsink fins', color: '#707879', metalness: 0.84, roughness: 0.24 }),
  copperPipe: new MeshStandardMaterial({ name: 'Nickel-plated copper heat pipes', color: '#b4a181', metalness: 0.86, roughness: 0.21 }),
  fan: new MeshStandardMaterial({ name: 'Glass-filled fan polymer', color: '#202729', metalness: 0.16, roughness: 0.39 }),
  fanEdge: new MeshStandardMaterial({ name: 'Fan bearing ring', color: '#788182', metalness: 0.72, roughness: 0.26 }),
  gpuBoard: new MeshStandardMaterial({ name: 'Graphics PCB', color: '#101719', metalness: 0.13, roughness: 0.66 }),
  cable: new MeshStandardMaterial({ name: 'Braided PSU sleeve', color: '#15191a', metalness: 0.18, roughness: 0.64 }),
  cableThread: new MeshStandardMaterial({ name: 'Alternating cable weave', color: '#6e7474', metalness: 0.28, roughness: 0.57 }),
};

function group(name, parent = root, position = [0, 0, 0], rotation = [0, 0, 0]) {
  const item = new Group();
  item.name = name;
  item.position.set(...position);
  item.rotation.set(...rotation);
  parent.add(item);
  return item;
}

function addMesh(parent, geometry, material, position = [0, 0, 0], rotation = [0, 0, 0], name = '') {
  const mesh = new Mesh(geometry, material);
  mesh.position.set(...position);
  mesh.rotation.set(...rotation);
  if (name) mesh.name = name;
  parent.add(mesh);
  return mesh;
}

function box(parent, size, position, material, { bevel = 0.006, rotation = [0, 0, 0], name = '' } = {}) {
  const smallestDimension = Math.min(...size);
  // Keep soft edges on substantial case parts, but avoid bevel tessellation on
  // tiny terminals, contacts, fins and vents where the rounded silhouette is invisible.
  const geometry = bevel > 0 && smallestDimension > Math.max(bevel * 2.05, 0.12)
    ? new RoundedBoxGeometry(...size, 1, bevel)
    : new BoxGeometry(...size);
  return addMesh(parent, geometry, material, position, rotation, name);
}

function cylinder(parent, radius, length, position, material, rotation = [Math.PI / 2, 0, 0], radialSegments = 12, name = '') {
  return addMesh(parent, new CylinderGeometry(radius, radius, length, radialSegments, 1, false), material, position, rotation, name);
}

function torus(parent, radius, tube, position, material, rotation = [0, 0, 0], radialSegments = 6, tubularSegments = 24) {
  return addMesh(parent, new TorusGeometry(radius, tube, radialSegments, tubularSegments), material, position, rotation);
}

function line(parent, start, end, radius, material, radialSegments = 7) {
  const a = new Vector3(...start);
  const b = new Vector3(...end);
  const delta = b.clone().sub(a);
  const mesh = addMesh(parent, new CylinderGeometry(radius, radius, delta.length(), radialSegments, 1, false), material,
    a.clone().add(b).multiplyScalar(0.5).toArray());
  mesh.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), delta.normalize());
  return mesh;
}

function tube(parent, points, radius, material, tubularSegments = 32, radialSegments = 7) {
  const curve = new CatmullRomCurve3(points.map((point) => new Vector3(...point)));
  return addMesh(parent, new TubeGeometry(curve, tubularSegments, radius, radialSegments, false), material);
}

// Swept, pitched blades are thin molded solids, with curved leading edges.
function fanBlade(parent, center, radius, angle, plane, material) {
  const shape = new Shape();
  const p = (x, y) => [x * radius, y * radius];
  shape.moveTo(...p(0.29, -0.10));
  shape.quadraticCurveTo(...p(0.59, -0.05), ...p(0.96, 0.25));
  shape.quadraticCurveTo(...p(0.99, 0.43), ...p(0.83, 0.57));
  shape.quadraticCurveTo(...p(0.53, 0.32), ...p(0.29, 0.09));
  shape.closePath();
  const geometry = new ExtrudeGeometry(shape, {
    depth: radius * 0.035, bevelEnabled: true, bevelSize: radius * 0.012,
    bevelThickness: radius * 0.012, bevelSegments: 1, curveSegments: 4,
  });
  const position = geometry.attributes.position;
  for (let i = 0; i < position.count; i++) {
    position.setZ(i, position.getZ(i) + position.getY(i) * 0.14);
  }
  geometry.rotateZ(angle);
  if (plane === 'xz') geometry.rotateX(Math.PI / 2);
  return addMesh(parent, geometry, material, center, [0, 0, 0], 'swept axial fan blade');
}

function screw(parent, position, facing = '+z', size = 0.026, material = materials.chassisEdge) {
  const rotation = facing === '+z' ? [Math.PI / 2, 0, 0]
    : facing === '-z' ? [-Math.PI / 2, 0, 0]
      : facing === '+x' ? [0, 0, -Math.PI / 2]
        : facing === '-x' ? [0, 0, Math.PI / 2]
          : facing === '+y' ? [0, 0, 0] : [Math.PI, 0, 0];
  cylinder(parent, size, 0.012, position, material, rotation, 12);
  const slot = facing.includes('z')
    ? box(parent, [size * 1.1, size * 0.12, 0.003], [position[0], position[1], position[2] + (facing === '+z' ? 0.007 : -0.007)], materials.meshDark, { bevel: 0 })
    : box(parent, [size * 1.1, 0.003, size * 0.12], [position[0], position[1] + (facing === '+y' ? 0.007 : -0.007), position[2]], materials.meshDark, { bevel: 0 });
  slot.name = 'cross-head screw slot';
}

function addMoboHole(parent, x, y) {
  cylinder(parent, 0.027, 0.018, [x, y, 0.028], materials.gold, [Math.PI / 2, 0, 0], 12);
  cylinder(parent, 0.012, 0.019, [x, y, 0.03], materials.meshDark, [Math.PI / 2, 0, 0], 10);
}

function addSlot(parent, x1, y1, x2, y2, width, material) {
  line(parent, [x1, y1, 0.055], [x2, y2, 0.055], width, material, 6);
}

// Fixed frame: 2.68 × 3.00 × 1.55 units. X is the front-to-rear side length,
// Y is vertical, and Z is chassis width. The glass opening faces +Z.
const chassis = group('case');
const halfX = 1.34;
const halfY = 1.5;
const halfZ = 0.775;
const rail = 0.072;
for (const x of [-halfX + rail / 2, halfX - rail / 2]) {
  for (const z of [-halfZ + rail / 2, halfZ - rail / 2]) {
    box(chassis, [rail, 2.9, rail], [x, 0, z], materials.chassis, { bevel: 0.018, name: 'folded chassis upright' });
  }
}
for (const y of [-halfY + rail / 2, halfY - rail / 2]) {
  for (const z of [-halfZ + rail / 2, halfZ - rail / 2]) {
    box(chassis, [2.66, rail, rail], [0, y, z], materials.chassis, { bevel: 0.018, name: 'folded chassis cross member' });
  }
}
for (const x of [-1.22, 1.22]) {
  box(chassis, [0.075, 2.56, 1.34], [x, -0.02, -0.005], materials.innerSteel, { bevel: 0.012, name: 'stamped side return' });
}
box(chassis, [2.62, 2.52, 0.055], [0, 0, -0.535], materials.innerSteel, { bevel: 0.012, name: 'motherboard support tray' });
box(chassis, [2.42, 2.48, 0.035], [0, 0, -0.63], materials.frame, { bevel: 0.008, name: 'rear cable route plane' });
box(chassis, [2.56, 0.09, 1.41], [0.02, -1.28, 0.03], materials.chassis, { bevel: 0.025, name: 'full length lower PSU shroud' });
box(chassis, [2.48, 0.045, 1.36], [0, -1.225, 0.02], materials.frame, { bevel: 0.012, name: 'shroud top return flange' });
for (let i = 0; i < 5; i += 1) {
  box(chassis, [0.025, 0.006, 0.85], [-0.18 + i * 0.09, -1.198, 0.05], materials.chassisEdge, { bevel: 0.002, name: 'shroud ventilation slot' });
}
for (const [x, y] of [[-1.21, 0.95], [-1.21, -0.77], [0.12, 0.95], [0.12, -0.77], [-1.21, 0.15], [0.12, -0.07]]) {
  cylinder(chassis, 0.043, 0.055, [x, y, -0.51], materials.innerSteel, [Math.PI / 2, 0, 0], 10, 'motherboard standoff');
  cylinder(chassis, 0.018, 0.058, [x, y, -0.50], materials.gold, [Math.PI / 2, 0, 0], 10, 'standoff screw boss');
}
for (const x of [-1.17, 1.17]) {
  for (const y of [-1.16, 1.16]) screw(chassis, [x, y, 0.11], '+z', 0.026, materials.innerSteel);
}

// Front airflow panel: open triangular stamped mesh, not a flat decal.
box(chassis, [0.075, 2.5, 1.34], [1.285, 0, 0.02], materials.frame, { bevel: 0.02, name: 'front mesh panel frame' });
box(chassis, [0.018, 2.28, 1.12], [1.328, 0.02, 0.02], materials.meshDark, { bevel: 0.004, name: 'front mesh void' });
const meshX = 1.34;
const meshY0 = -1.09;
const meshY1 = 1.12;
const meshZ0 = -0.51;
const meshZ1 = 0.54;
const rows = 21;
const cols = 11;
for (let row = 0; row <= rows; row += 1) {
  const y = meshY0 + (meshY1 - meshY0) * row / rows;
  const offset = row % 2 ? 0.5 : 0;
  for (let col = -1; col <= cols; col += 1) {
    const z = meshZ0 + (meshZ1 - meshZ0) * (col + offset) / cols;
    if (z < meshZ0 - 0.01 || z > meshZ1 + 0.01) continue;
    if (row < rows) {
      const ny = meshY0 + (meshY1 - meshY0) * (row + 1) / rows;
      const shift = (row + 1) % 2 ? 0.5 : 0;
      const nz = meshZ0 + (meshZ1 - meshZ0) * (col + shift) / cols;
      if (nz >= meshZ0 - 0.01 && nz <= meshZ1 + 0.01) line(chassis, [meshX, y, z], [meshX, ny, nz], 0.006, materials.chassisEdge, 5);
    }
  }
}
box(chassis, [0.027, 0.36, 0.72], [1.344, 0.02, 0.02], materials.chassis, { bevel: 0.01, name: 'front filter release spine' });
for (const z of [-0.34, 0.0, 0.34]) cylinder(chassis, 0.18, 0.055, [1.29, -0.03, z], materials.fan, [0, Math.PI / 2, 0], 32, 'front intake fan ring');
for (const z of [-0.29, -0.08, 0.2, 0.42]) {
  cylinder(chassis, 0.025, 0.026, [1.37, 1.3, z], materials.blackPlastic, [0, Math.PI / 2, 0], 12, 'front I/O port');
}
box(chassis, [0.034, 0.11, 0.14], [1.37, 1.28, -0.49], materials.chassisEdge, { bevel: 0.02, name: 'front power switch bezel' });
box(chassis, [0.012, 0.08, 0.105], [1.392, 1.28, -0.49], materials.blackPlastic, { bevel: 0.015, name: 'power switch' });

// Top and bottom perforated dust filters, feet, and anti-vibration strips.
box(chassis, [2.38, 0.026, 1.14], [0, 1.454, 0], materials.meshDark, { bevel: 0.01, name: 'top dust filter opening' });
for (let x = -1.06; x < 1.1; x += 0.075) box(chassis, [0.012, 0.014, 1.02], [x, 1.476, 0], materials.chassisEdge, { bevel: 0.003, name: 'top filter louvre' });
for (const x of [-0.82, 0, 0.82]) {
  box(chassis, [0.1, 0.11, 1.4], [x, -1.48, 0], materials.rubber, { bevel: 0.035, name: 'rubber anti-vibration foot' });
  box(chassis, [0.06, 0.014, 1.34], [x, -1.425, 0], materials.chassisEdge, { bevel: 0.004, name: 'foot metal inset' });
}
for (let i = 0; i < 8; i += 1) {
  box(chassis, [0.014, 0.014, 0.74], [-0.62 + i * 0.16, 1.493, -0.02], materials.chassisEdge, { bevel: 0.002, name: 'top mesh perforation rib' });
}

// Rear I/O cutout, seven expansion-slot leaves, PSU exhaust, PCIe brackets.
box(chassis, [0.034, 1.54, 0.55], [-1.29, 0.04, 0.395], materials.meshDark, { bevel: 0.015, name: 'rear motherboard I/O aperture' });
box(chassis, [0.034, 1.62, 0.12], [-1.29, 0.03, 0.67], materials.innerSteel, { bevel: 0.014, name: 'rear I/O shield rim' });
for (let i = 0; i < 8; i += 1) {
  const y = 0.65 - i * 0.17;
  box(chassis, [0.035, 0.125, 0.025], [-1.314, y, 0.69], materials.blackPlastic, { bevel: 0.007, name: 'rear I/O port cavity' });
}
for (let i = 0; i < 7; i += 1) {
  const y = -0.44 + i * 0.205;
  box(chassis, [0.09, 0.175, 0.49], [-1.22, y, 0.37], materials.innerSteel, { bevel: 0.008, name: 'removable expansion slot cover' });
  for (const z of [0.17, 0.56]) screw(chassis, [-1.278, y, z], '-x', 0.022, materials.chassisEdge);
  box(chassis, [0.016, 0.025, 0.28], [-1.17, y, 0.37], materials.meshDark, { bevel: 0.002, name: 'expansion vent slot' });
}
box(chassis, [0.1, 0.59, 0.53], [-1.22, -1.03, 0.37], materials.innerSteel, { bevel: 0.014, name: 'PSU rear plate' });
box(chassis, [0.022, 0.33, 0.39], [-1.28, -1.03, 0.37], materials.meshDark, { bevel: 0.008, name: 'PSU honeycomb exhaust' });
for (let y = -1.16; y < -0.87; y += 0.065) {
  for (let z = 0.20; z < 0.56; z += 0.065) {
    line(chassis, [-1.295, y, z], [-1.295, y + 0.032, z + 0.032], 0.004, materials.chassisEdge, 4);
    line(chassis, [-1.295, y + 0.032, z], [-1.295, y, z + 0.032], 0.004, materials.chassisEdge, 4);
  }
}

// Visible case-side rails, cable grommets, tie-downs, tie wraps, and hidden cable paths.
for (const y of [-0.98, -0.42, 0.24, 0.84]) {
  box(chassis, [0.08, 0.045, 0.17], [0.78, y, -0.68], materials.rubber, { bevel: 0.018, name: 'cable pass-through grommet' });
  box(chassis, [0.1, 0.018, 0.13], [0.78, y, -0.58], materials.chassisEdge, { bevel: 0.006, name: 'grommet retention lip' });
}
// Rubber edged pass-throughs surround the points where the loom enters the tray.
for (const [x, y] of [[-1.17, 0.94], [0.76, 0.49], [0.78, -0.35]]) {
  // Front-side rubber sleeves make the transition through the tray visible
  // from the component side as well as from the cable-management side.
  box(chassis, [0.23, 0.15, 0.012], [x, y, -0.498], materials.meshDark, { bevel: 0, name: 'front cable aperture' });
  for (const dy of [-0.073, 0.073]) {
    box(chassis, [0.24, 0.022, 0.038], [x, y + dy, -0.49], materials.rubber, { bevel: 0, name: 'front grommet long lip' });
  }
  for (const dx of [-0.115, 0.115]) {
    box(chassis, [0.022, 0.14, 0.038], [x + dx, y, -0.49], materials.rubber, { bevel: 0, name: 'front grommet short lip' });
  }
  box(chassis, [0.23, 0.15, 0.018], [x, y, -0.65], materials.meshDark, { bevel: 0, name: 'pass-through recess' });
  for (const dy of [-0.073, 0.073]) {
    box(chassis, [0.24, 0.022, 0.085], [x, y + dy, -0.691], materials.rubber, { bevel: 0, name: 'grommet horizontal lip' });
  }
  for (const dx of [-0.115, 0.115]) {
    box(chassis, [0.022, 0.14, 0.085], [x + dx, y, -0.691], materials.rubber, { bevel: 0, name: 'grommet end lip' });
  }
}
// Removable smoked glass side; clearcoat and bevelled metal surround.
const sidePanel = group('sidePanel', root, [0, 0, halfZ]);
box(sidePanel, [2.65, 0.052, 0.026], [0, 1.438, 0], materials.frame, { bevel: 0.018, name: 'glass panel upper frame rail' });
box(sidePanel, [2.65, 0.052, 0.026], [0, -1.438, 0], materials.frame, { bevel: 0.018, name: 'glass panel lower frame rail' });
box(sidePanel, [0.052, 2.82, 0.026], [-1.299, 0, 0], materials.frame, { bevel: 0.018, name: 'glass panel front frame rail' });
box(sidePanel, [0.052, 2.82, 0.026], [1.299, 0, 0], materials.frame, { bevel: 0.018, name: 'glass panel rear frame rail' });
box(sidePanel, [2.56, 2.84, 0.014], [0, 0, 0.019], materials.glass, { bevel: 0.026, name: 'smoked tempered side glass' });
for (const x of [-1.22, 1.22]) {
  for (const y of [-1.32, 1.32]) {
    cylinder(sidePanel, 0.037, 0.02, [x, y, 0.034], materials.chassisEdge, [Math.PI / 2, 0, 0], 16, 'captive glass panel fastener');
    torus(sidePanel, 0.023, 0.004, [x, y, 0.047], materials.innerSteel, [0, 0, 0], 5, 16);
  }
}
box(sidePanel, [0.54, 0.018, 0.006], [0.68, 1.36, 0.033], materials.chassisEdge, { bevel: 0.002, name: 'glass latch highlight' });

// Opposite steel cable-side panel, removed along -Z to expose realistic routing.
const backPanel = group('backPanel', root, [0, 0, -halfZ]);
box(backPanel, [2.65, 2.93, 0.035], [0, 0, 0], materials.chassis, { bevel: 0.018, name: 'cable-side stamped steel panel' });
box(backPanel, [2.33, 2.52, 0.013], [0.02, 0.02, 0.022], materials.innerSteel, { bevel: 0.022, name: 'panel shallow formed recess' });
for (let row = 0; row < 8; row += 1) {
  for (let col = 0; col < 4; col += 1) {
    box(backPanel, [0.19, 0.018, 0.006], [-0.74 + col * 0.2, -0.76 + row * 0.14, 0.032], materials.chassisEdge, { bevel: 0.005, name: 'stamped service vent' });
  }
}
for (const x of [-1.22, 1.22]) {
  for (const y of [-1.32, 1.32]) {
    screw(backPanel, [x, y, 0.045], '+z', 0.03, materials.chassisEdge);
  }
}
box(backPanel, [0.23, 0.06, 0.044], [-1.05, 0, 0.038], materials.frame, { bevel: 0.012, name: 'rear panel release latch' });

// ATX board: 305 × 244 mm layout inside the standard case; original layout, no logos.
const motherboard = group('motherboard', root, [-0.5, 0.05, -0.46]);
box(motherboard, [1.54, 1.94, 0.044], [0, 0, 0], materials.board, { bevel: 0.009, name: 'ATX multilayer PCB' });
box(motherboard, [1.51, 1.90, 0.012], [0, 0, 0.027], materials.boardEdge, { bevel: 0.006, name: 'PCB edge mask' });
// Copper routing traces and solder-mask vias.
for (const [sx, sy, ex, ey] of [
  [-0.72, -0.7, -0.28, -0.43], [-0.71, -0.64, -0.32, -0.38], [-0.68, -0.56, -0.27, -0.3],
  [0.68, -0.7, 0.28, -0.44], [0.7, -0.63, 0.32, -0.37], [0.69, 0.78, 0.38, 0.6],
  [-0.71, 0.79, -0.3, 0.61], [0.7, 0.44, 0.29, 0.25], [-0.68, 0.4, -0.36, 0.2],
]) {
  tube(motherboard, [[sx, sy, 0.034], [(sx + ex) / 2, sy, 0.034], [(sx + ex) / 2, ey, 0.034], [ex, ey, 0.034]], 0.004, materials.copper, 10, 4);
}
for (let i = 0; i < 38; i += 1) {
  const x = -0.71 + (i % 10) * 0.155;
  const y = -0.78 + Math.floor(i / 10) * 0.18;
  cylinder(motherboard, 0.009, 0.004, [x, y, 0.035], materials.copper, [0, 0, 0], 8, 'solder via');
}
// AM5 LGA socket bed: fixed spring contacts are on the socket, not on the CPU.
box(motherboard, [0.47, 0.48, 0.052], [-0.12, 0.49, 0.052], materials.darkPlastic, { bevel: 0.014, name: 'AM5 socket body' });
box(motherboard, [0.39, 0.40, 0.016], [-0.12, 0.49, 0.084], materials.innerSteel, { bevel: 0.01, name: 'LGA contact carrier' });
const pins = new Group();
pins.name = 'LGA fine contact field';
motherboard.add(pins);
for (let iy = 0; iy < 22; iy += 1) {
  for (let ix = 0; ix < 22; ix += 1) {
    const x = -0.12 - 0.168 + ix * 0.016;
    const y = 0.49 - 0.17 + iy * 0.016;
    if ((ix < 2 || ix > 19) && (iy < 2 || iy > 19)) continue;
    cylinder(pins, 0.0021, 0.008, [x, y, 0.099], materials.gold, [0, 0, 0], 5, 'socket contact pin');
  }
}
// Socket frame, closure plate and retention lever remain exposed when CPU/cooler are removed.
box(motherboard, [0.53, 0.036, 0.018], [-0.12, 0.735, 0.101], materials.nickel, { bevel: 0.007, name: 'AM5 socket upper pressure frame' });
box(motherboard, [0.53, 0.036, 0.018], [-0.12, 0.245, 0.101], materials.nickel, { bevel: 0.007, name: 'AM5 socket lower pressure frame' });
box(motherboard, [0.036, 0.46, 0.018], [-0.368, 0.49, 0.101], materials.nickel, { bevel: 0.007, name: 'AM5 socket left pressure frame' });
box(motherboard, [0.036, 0.46, 0.018], [0.128, 0.49, 0.101], materials.nickel, { bevel: 0.007, name: 'AM5 socket right pressure frame' });
for (const [x, y] of [[-0.34, 0.27], [0.1, 0.27], [-0.34, 0.71], [0.1, 0.71]]) screw(motherboard, [x, y, 0.114], '+z', 0.017, materials.nickel);
line(motherboard, [0.15, 0.72, 0.11], [0.28, 0.66, 0.12], 0.009, materials.nickel, 8);
line(motherboard, [0.28, 0.66, 0.12], [0.28, 0.32, 0.12], 0.009, materials.nickel, 8);
for (const [x, y] of [[-0.27, 0.92], [-0.12, 0.92], [0.03, 0.92], [0.18, 0.92]]) {
  box(motherboard, [0.11, 0.09, 0.12], [x, y, -0.015], materials.alu, { bevel: 0.012, name: 'VRM power stage heatsink' });
  for (let fin = -2; fin <= 2; fin += 1) box(motherboard, [0.012, 0.105, 0.13], [x + fin * 0.019, y, -0.015], materials.chassisEdge, { bevel: 0.003, name: 'VRM heat spreader rib' });
}
for (let i = 0; i < 12; i += 1) {
  const x = -0.34 + (i % 4) * 0.15;
  const y = 0.83 - Math.floor(i / 4) * 0.13;
  cylinder(motherboard, 0.024, 0.07, [x, y, 0.065], materials.component, [0, 0, 0], 10, 'solid polymer capacitor');
  cylinder(motherboard, 0.018, 0.008, [x, y, 0.104], materials.nickel, [0, 0, 0], 10, 'capacitor vent cap');
}
// Four DDR5 DIMM sockets, two keyed PCIe slots and two M.2 mounts.
for (let i = 0; i < 4; i += 1) {
  const x = 0.4 + i * 0.062;
  box(motherboard, [0.038, 0.83, 0.028], [x, 0.49, 0.071], materials.blackPlastic, { bevel: 0, name: `DDR5 socket base ${i + 1}` });
  for (const dx of [-0.014, 0.014]) {
    box(motherboard, [0.009, 0.77, 0.037], [x + dx, 0.49, 0.092], materials.darkPlastic, { bevel: 0, name: 'DIMM socket wall' });
    for (let pin = 0; pin < 22; pin++) {
      box(motherboard, [0.003, 0.009, 0.008], [x + dx * 0.48, 0.13 + pin * 0.034, 0.09], materials.gold, { bevel: 0, name: 'DIMM contact' });
    }
  }
  box(motherboard, [0.027, 0.027, 0.032], [x, 0.39, 0.09], materials.blackPlastic, { bevel: 0, name: 'DDR5 key ridge' });
  for (const y of [0.085, 0.895]) {
    box(motherboard, [0.041, 0.05, 0.04], [x, y, 0.089], materials.darkPlastic, { bevel: 0, name: 'DIMM locking latch' });
    box(motherboard, [0.028, 0.018, 0.012], [x, y, 0.114], materials.chassisEdge, { bevel: 0, name: 'DIMM latch grip' });
  }
}
for (let i = 0; i < 3; i += 1) {
  const y = -0.35 - i * 0.22;
  box(motherboard, [1.05, 0.055, 0.034], [0.005, y, 0.065], materials.blackPlastic, { bevel: 0, name: 'PCIe socket base' });
  for (const dy of [-0.022, 0.022]) {
    box(motherboard, [1.05, 0.009, 0.042], [0.005, y + dy, 0.09], materials.darkPlastic, { bevel: 0, name: 'PCIe socket wall' });
    for (let pin = 0; pin < 30; pin++) {
      box(motherboard, [0.009, 0.005, 0.009], [-0.48 + pin * 0.032, y + dy * 0.48, 0.087], materials.gold, { bevel: 0, name: 'PCIe contact' });
    }
  }
  box(motherboard, [0.025, 0.04, 0.04], [-0.34, y, 0.089], materials.blackPlastic, { bevel: 0, name: 'PCIe key divider' });
  box(motherboard, [0.07, 0.064, 0.035], [0.55, y, 0.074], materials.darkPlastic, { bevel: 0.009, name: 'PCIe slot retention latch' });
}
for (const y of [0.02, -0.22]) {
  box(motherboard, [0.8, 0.032, 0.024], [-0.03, y, 0.085], materials.darkPlastic, { bevel: 0.009, name: 'M.2 Key M socket' });
  for (let i = 0; i < 16; i += 1) box(motherboard, [0.012, 0.012, 0.007], [-0.38 + i * 0.045, y, 0.101], materials.gold, { bevel: 0.002, name: 'M.2 contact finger' });
  cylinder(motherboard, 0.02, 0.03, [0.41, y, 0.08], materials.chassisEdge, [0, 0, 0], 10, 'M.2 standoff');
}
  for (const [x, y] of [[-0.71, 0.9], [-0.71, -0.82], [0.62, 0.9], [0.62, -0.82], [-0.71, 0.1], [0.62, -0.12]]) addMoboHole(motherboard, x, y);
box(motherboard, [0.32, 0.23, 0.12], [-0.7, 0.8, 0.045], materials.alu, { bevel: 0.018, name: 'rear I/O shroud' });
for (let i = 0; i < 6; i += 1) box(motherboard, [0.23, 0.016, 0.009], [-0.72, 0.87 - i * 0.034, 0.108], materials.chassisEdge, { bevel: 0.005, name: 'I/O shield perforation' });
box(motherboard, [0.17, 0.19, 0.09], [0.38, -0.63, 0.055], materials.alu, { bevel: 0.014, name: 'chipset heat spreader' });
for (let i = 0; i < 5; i += 1) box(motherboard, [0.014, 0.16, 0.098], [0.31 + i * 0.035, -0.63, 0.057], materials.chassisEdge, { bevel: 0.003, name: 'chipset cooling fin' });
// Power sockets, SATA edge connectors, fan headers and small packages.
box(motherboard, [0.11, 0.18, 0.1], [0.75, 0.47, 0.04], materials.blackPlastic, { bevel: 0.009, name: '24-pin ATX motherboard socket' });
box(motherboard, [0.14, 0.085, 0.09], [-0.78, 0.97, 0.04], materials.blackPlastic, { bevel: 0.009, name: 'CPU EPS 8-pin motherboard socket' });
for (let i = 0; i < 8; i += 1) box(motherboard, [0.009, 0.012, 0.024], [-0.83 + i * 0.015, 0.97, 0.089], materials.gold, { bevel: 0.002, name: 'power socket terminal' });
for (let i = 0; i < 4; i += 1) {
  box(motherboard, [0.065, 0.1, 0.06], [0.77, -0.3 + i * 0.12, 0.04], materials.darkPlastic, { bevel: 0.006, name: 'right-edge SATA connector' });
}
for (let i = 0; i < 18; i += 1) {
  const x = -0.76 + (i % 6) * 0.23;
  const y = -0.78 + Math.floor(i / 6) * 0.15;
  box(motherboard, [0.095, 0.07, 0.032], [x, y, 0.059], materials.component, { bevel: 0.004, name: 'surface-mount controller package' });
}

// AM5 CPU: pads live on its underside; the separate socket retains the spring contacts.
const cpu = group('cpu', root, [-0.62, 0.54, -0.334]);
const cpuFootprint = new Shape();
cpuFootprint.moveTo(-0.18, -0.17); cpuFootprint.lineTo(0.18, -0.17); cpuFootprint.lineTo(0.18, 0.13);
cpuFootprint.lineTo(0.135, 0.18); cpuFootprint.lineTo(-0.135, 0.18); cpuFootprint.lineTo(-0.18, 0.13); cpuFootprint.closePath();
addMesh(cpu, new ExtrudeGeometry(cpuFootprint, { depth: 0.036, bevelEnabled: true, bevelSegments: 2, steps: 1, bevelSize: 0.006, bevelThickness: 0.004 }), materials.boardEdge, [0, 0, -0.025], [0, 0, 0], 'AM5 substrate with clipped corner');
box(cpu, [0.28, 0.26, 0.026], [0, 0.005, 0.027], materials.nickel, { bevel: 0.022, name: 'brushed CPU heat spreader' });
for (let y = 0; y < 13; y += 1) {
  for (let x = 0; x < 13; x += 1) {
    box(cpu, [0.008, 0.008, 0.003], [-0.14 + x * 0.023, -0.13 + y * 0.022, -0.033], materials.gold, { bevel: 0.001, name: 'CPU underside contact pad' });
  }
}
for (const x of [-0.148, 0.148]) for (const y of [-0.12, 0.12]) box(cpu, [0.025, 0.025, 0.009], [x, y, 0.044], materials.boardEdge, { bevel: 0.004, name: 'heat spreader perimeter island' });

// Two DDR5 modules in the standard four-slot bank; absent slots remain visible underneath.
const memory = group('memory', root, [-0.038, 0.54, -0.335]);
function makeDimm(parent, x, material) {
  box(parent, [0.042, 0.79, 0.032], [x, 0, 0], material, { bevel: 0.009, name: 'DDR5 memory PCB' });
  box(parent, [0.054, 0.56, 0.013], [x, 0.04, 0.025], materials.component, { bevel: 0.006, name: 'memory heat spreader shell' });
  for (let i = 0; i < 14; i += 1) box(parent, [0.032, 0.019, 0.006], [x, -0.31 + i * 0.048, 0.033], materials.chassisEdge, { bevel: 0.003, name: 'memory spreader rib' });
  box(parent, [0.018, 0.018, 0.042], [x, -0.405, 0.004], materials.meshDark, { bevel: 0.004, name: 'DIMM key notch' });
  for (let i = 0; i < 26; i += 1) box(parent, [0.007, 0.018, 0.007], [x - 0.019 + i * 0.0015, -0.36, 0.02], materials.gold, { bevel: 0.001, name: 'DIMM edge contact' });
}
makeDimm(memory, -0.062, materials.blackPlastic);
makeDimm(memory, 0.062, materials.blackPlastic);

// M.2 NVMe drive with key notch, NAND packages and its retention screw.
const storage = group('storage', root, [-0.53, 0.07, -0.355]);
box(storage, [0.75, 0.055, 0.11], [0, 0, 0], materials.boardEdge, { bevel: 0.009, name: 'M.2 2280 NVMe PCB' });
box(storage, [0.22, 0.044, 0.072], [-0.18, 0, 0.035], materials.component, { bevel: 0.007, name: 'NVMe controller package' });
for (let i = 0; i < 4; i += 1) box(storage, [0.095, 0.038, 0.07], [0.02 + i * 0.12, 0, 0.035], materials.component, { bevel: 0.006, name: 'NAND flash package' });
for (let i = 0; i < 15; i += 1) box(storage, [0.012, 0.022, 0.006], [-0.35 + i * 0.017, 0, 0.057], materials.gold, { bevel: 0.002, name: 'M.2 key edge contact' });
box(storage, [0.036, 0.018, 0.11], [0.375, 0, 0], materials.blackPlastic, { bevel: 0.004, name: 'M.2 mounting notch' });
cylinder(storage, 0.018, 0.014, [0.375, 0, 0.04], materials.chassisEdge, [0, 0, 0], 10, 'M.2 retention screw');

// 120 mm single-tower cooler, approx. 158 mm tall: fin stack, five heat pipes and fan clips.
const cooler = group('cooler', root, [-0.62, 0.54, -0.25]);
box(cooler, [0.34, 0.31, 0.055], [0, 0, -0.025], materials.copperPipe, { bevel: 0.014, name: 'copper cold plate' });
box(cooler, [0.42, 0.42, 0.022], [0, 0, -0.055], materials.nickel, { bevel: 0.008, name: 'cooler mounting crossbar' });
for (let pipe = 0; pipe < 5; pipe += 1) {
  const x = -0.25 + pipe * 0.125;
  tube(cooler, [[x, 0, -0.045], [x, 0, 0.08], [x, 0.05, 0.2], [x, 0.05, 0.82], [x + 0.02, 0.03, 0.94]], 0.022, materials.copperPipe, 24, 8);
}
for (let fin = 0; fin < 50; fin += 1) {
  const z = 0.07 + fin * 0.0175;
  box(cooler, [0.68, 0.68, 0.008], [-0.02, 0, z], materials.fin, { bevel: 0.002, name: 'precision stamped cooler fin' });
  box(cooler, [0.018, 0.68, 0.008], [-0.37, 0, z], materials.chassisEdge, { bevel: 0.003, name: 'fin stack side return' });
}
// Fan is parallel to the board, facing the glass side and pulling air through the fin stack.
box(cooler, [0.72, 0.72, 0.075], [-0.02, 0, 0.965], materials.fan, { bevel: 0.065, name: '120 mm cooler fan housing' });
torus(cooler, 0.302, 0.019, [-0.02, 0, 1.01], materials.fanEdge, [0, 0, 0], 8, 48);
cylinder(cooler, 0.105, 0.07, [-0.02, 0, 1.014], materials.blackPlastic, [Math.PI / 2, 0, 0], 24, 'fan hub');
torus(cooler, 0.073, 0.007, [-0.02, 0, 1.052], materials.chassisEdge, [0, 0, 0], 6, 32);
for (let blade = 0; blade < 9; blade += 1) {
  const angle = blade * Math.PI * 2 / 9;
  fanBlade(cooler, [-0.02, 0, 1.018], 0.286, angle, 'xy', materials.fan);
}
for (const x of [-0.34, 0.30]) for (const y of [-0.34, 0.34]) screw(cooler, [x, y, 1.004], '+z', 0.015, materials.chassisEdge);
for (const x of [-0.33, 0.31]) {
  line(cooler, [x, -0.34, 0.15], [x, 0.34, 0.15], 0.008, materials.chassisEdge, 6);
  line(cooler, [x, -0.34, 0.91], [x, 0.34, 0.91], 0.008, materials.chassisEdge, 6);
}

// GPU in a normal horizontal mount: card PCB lays across X-Z; dual axial fans face -Y.
const gpu = group('gpu', root, [-0.62, -0.352, -0.035]);
box(gpu, [1.28, 0.052, 0.72], [0.02, 0.08, 0], materials.gpuBoard, { bevel: 0.013, name: 'graphics card PCB' });
box(gpu, [1.33, 0.105, 0.75], [0.02, -0.015, 0.015], materials.blackPlastic, { bevel: 0.07, name: 'dual fan GPU shroud' });
box(gpu, [1.2, 0.016, 0.66], [0.02, 0.15, 0.015], materials.alu, { bevel: 0.045, name: 'brushed GPU backplate' });
for (let i = 0; i < 7; i += 1) {
  const x = -0.52 + i * 0.18;
  line(gpu, [x, 0.161, -0.27], [x + 0.14, 0.161, 0.28], 0.004, materials.chassisEdge, 5);
}
for (let fan = 0; fan < 2; fan += 1) {
  const x = fan === 0 ? -0.34 : 0.38;
  // Fan axis is vertical Y; the intake face points at the case floor, not the side glass.
  cylinder(gpu, 0.265, 0.035, [x, -0.082, 0.018], materials.fan, [0, 0, 0], 40, 'GPU fan frame');
  torus(gpu, 0.235, 0.012, [x, -0.106, 0.018], materials.fanEdge, [Math.PI / 2, 0, 0], 8, 40);
  cylinder(gpu, 0.075, 0.044, [x, -0.11, 0.018], materials.blackPlastic, [0, 0, 0], 20, 'GPU fan bearing hub');
  for (let blade = 0; blade < 9; blade += 1) {
    const angle = blade * Math.PI * 2 / 9;
    fanBlade(gpu, [x, -0.111, 0.018], 0.225, angle, 'xz', materials.fan);
  }
}
// Side rail/light guide is unlit metal, with no logo or text.
box(gpu, [0.9, 0.024, 0.035], [0.03, 0.075, 0.386], materials.chassisEdge, { bevel: 0.01, name: 'GPU side rail' });
for (let i = 0; i < 4; i += 1) box(gpu, [0.08, 0.012, 0.008], [-0.33 + i * 0.19, 0.091, 0.408], materials.nickel, { bevel: 0.003, name: 'GPU side fin notch' });
// Exposed heatsink stack between the backplate and fan shroud.
for (let fin = 0; fin < 36; fin++) {
  box(gpu, [0.009, 0.075, 0.085], [-0.54 + fin * 0.031, 0.038, 0.365], materials.fin, { bevel: 0, name: 'GPU exposed fin edge' });
}
// Folded I/O bracket lips surround the output apertures at the rear.
for (const y of [-0.095, -0.005, 0.085]) {
  box(gpu, [0.012, 0.067, 0.073], [-0.665, y, 0.015], materials.meshDark, { bevel: 0, name: 'GPU output aperture' });
  for (const z of [-0.025, 0.055]) box(gpu, [0.015, 0.072, 0.008], [-0.67, y, z], materials.nickel, { bevel: 0, name: 'GPU output rim' });
}
// Gold PCIe fingers, notch/gap, retention edge and steel expansion bracket.
for (let i = 0; i < 64; i += 1) {
  const x = -0.4 + i * 0.017;
  if (x > 0.1 && x < 0.19) continue;
  box(gpu, [0.012, 0.008, 0.055], [x, 0.052, -0.375], materials.gold, { bevel: 0.002, name: 'PCIe edge contact finger' });
}
box(gpu, [0.11, 0.065, 0.025], [0.145, 0.042, -0.4], materials.meshDark, { bevel: 0.004, name: 'PCIe connector key notch' });
box(gpu, [0.065, 0.29, 0.03], [-0.63, -0.005, -0.005], materials.nickel, { bevel: 0.01, name: 'GPU rear expansion bracket' });
for (let i = 0; i < 3; i += 1) box(gpu, [0.035, 0.07, 0.006], [-0.647, -0.095 + i * 0.09, 0.012], materials.blackPlastic, { bevel: 0.006, name: 'GPU video output port' });
box(gpu, [0.12, 0.08, 0.07], [0.53, 0.105, 0.26], materials.blackPlastic, { bevel: 0.012, name: 'GPU 8-pin power socket housing' });
for (let pin = 0; pin < 8; pin += 1) box(gpu, [0.018, 0.016, 0.009], [0.49 + (pin % 4) * 0.025, 0.11, 0.3 + Math.floor(pin / 4) * 0.023], materials.gold, { bevel: 0.003, name: 'GPU power terminal' });
for (let i = 0; i < 7; i += 1) box(gpu, [0.18, 0.08, 0.025], [-0.28 + i * 0.1, 0.04, -0.2], materials.alu, { bevel: 0.008, name: 'GPU heat sink cross fin' });
for (const x of [-0.5, 0.57]) for (const z of [-0.29, 0.32]) screw(gpu, [x, 0.17, z], '+y', 0.015, materials.chassisEdge);

// ATX power supply, vented lower compartment and low-facing intake fan.
const psu = group('psu', root, [-0.2, -1.11, -0.08]);
box(psu, [0.98, 0.5, 0.88], [0, 0, 0], materials.chassis, { bevel: 0.042, name: 'ATX power supply enclosure' });
box(psu, [0.86, 0.016, 0.72], [0, 0.26, 0], materials.frame, { bevel: 0.028, name: 'PSU top seam flange' });
box(psu, [0.82, 0.018, 0.68], [0, -0.258, 0], materials.meshDark, { bevel: 0.022, name: 'PSU intake grille base' });
for (let i = 0; i < 11; i += 1) box(psu, [0.014, 0.009, 0.62], [-0.34 + i * 0.068, -0.273, 0], materials.chassisEdge, { bevel: 0.003, name: 'PSU intake louvre' });
cylinder(psu, 0.23, 0.03, [0, -0.283, 0], materials.fan, [0, 0, 0], 32, 'PSU cooling fan hub');
torus(psu, 0.31, 0.012, [0, -0.288, 0], materials.chassisEdge, [Math.PI / 2, 0, 0], 6, 32);
for (let blade = 0; blade < 9; blade += 1) {
  const a = blade * Math.PI * 2 / 9;
  fanBlade(psu, [0, -0.295, 0], 0.285, a, 'xz', materials.fan);
}
for (const x of [-0.42, 0.42]) for (const z of [-0.36, 0.36]) screw(psu, [x, 0.252, z], '+y', 0.018, materials.chassisEdge);
box(psu, [0.18, 0.12, 0.15], [-0.34, 0.025, -0.455], materials.blackPlastic, { bevel: 0.014, name: 'modular PSU cable socket bank' });
for (let i = 0; i < 6; i += 1) {
  const x = -0.4 + (i % 3) * 0.05;
  const y = 0.02 + Math.floor(i / 3) * 0.04;
  box(psu, [0.039, 0.032, 0.012], [x, y, -0.543], materials.meshDark, { bevel: 0, name: 'keyed modular socket cavity' });
  for (const dx of [-0.009, 0.009]) {
    box(psu, [0.005, 0.012, 0.006], [x + dx, y, -0.552], materials.nickel, { bevel: 0, name: 'modular socket terminal' });
  }
}

// Braided cable assembly, including the GPU 8-pin lead; routing loops pass behind the board.
const powerCabling = group('powerCabling', root, [0, 0, 0]);
const cablePaths = [
  { r: 0.026, points: [[0.25, 0.52, -0.4], [0.38, 0.51, -0.54], [0.76, 0.49, -0.65], [0.8, 0.15, -0.68], [0.68, -0.42, -0.68], [0.3, -0.9, -0.66], [-0.54, -1.085, -0.63]] },
  { r: 0.022, points: [[-1.28, 1.02, -0.4], [-1.17, 0.94, -0.65], [-1.17, 0.52, -0.66], [-0.9, 0.22, -0.68], [-0.8, -0.76, -0.65], [-0.54, -1.08, -0.61]] },
  { r: 0.025, points: [[-0.54, -1.08, -0.61], [-0.78, -0.95, -0.68], [0.35, -0.98, -0.68], [0.81, -0.76, -0.65], [0.78, -0.35, -0.62], [0.36, -0.25, -0.48], [0.26, -0.25, -0.3], [0.1, -0.25, 0], [-0.09, -0.25, 0.23]] },
];
// Keep the rear runs above the tray until they enter a grommet or the PSU plug.
cablePaths[0].points = [[0.25, 0.52, -0.4], [0.76, 0.49, -0.54], [0.76, 0.49, -0.735], [0.8, 0.15, -0.73], [0.68, -0.42, -0.73], [0.3, -0.9, -0.72], [-0.38, -1.06, -0.72], [-0.54, -1.085, -0.70]];
cablePaths[1].points = [[-1.28, 1.02, -0.4], [-1.17, 0.94, -0.54], [-1.17, 0.94, -0.735], [-1.17, 0.52, -0.73], [-0.9, 0.22, -0.73], [-0.8, -0.76, -0.72], [-0.54, -1.085, -0.70]];
cablePaths[2].points = [[-0.54, -1.085, -0.70], [-0.78, -0.95, -0.73], [0.35, -0.98, -0.73], [0.81, -0.76, -0.73], [0.78, -0.35, -0.735], [0.78, -0.35, -0.54], [0.36, -0.25, -0.48], [0.26, -0.25, -0.3], [0.1, -0.25, 0], [-0.09, -0.25, 0.23]];
for (const [index, pathSpec] of cablePaths.entries()) {
  const curve = new CatmullRomCurve3(pathSpec.points.map((point) => new Vector3(...point)));
  // Individually sleeved conductors sit side by side on the cable tray.
  // Keep the spread in the tray plane so the loom remains legible from behind.
  const samples = 48;
  const strands = index === 0 ? 8 : 6;
  for (let strand = 0; strand < strands; strand += 1) {
    const points = [];
    for (let step = 0; step <= samples; step += 1) {
      const t = step / samples;
      const center = curve.getPointAt(t);
      const tangent = curve.getTangentAt(t);
      const across = new Vector3(-tangent.y, tangent.x, 0).normalize();
      const offset = (strand - (strands - 1) / 2) * 0.016;
      center.addScaledVector(across, offset);
      center.z += Math.sin(strand * Math.PI / 2) * 0.003;
      points.push(center);
    }
    const wire = new CatmullRomCurve3(points);
    addMesh(powerCabling, new TubeGeometry(wire, samples, 0.0072, 5, false),
      strand % 4 === 1 ? materials.cableThread : materials.cable,
      [0, 0, 0], [0, 0, 0], `sleeved conductor ${index + 1}/${strand + 1}`);
  }
  for (const t of [0.21, 0.48, 0.75]) {
    const point = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t);
    const clip = group('loom retaining strap', powerCabling, point.toArray(), [0, 0, Math.atan2(tangent.y, tangent.x)]);
    box(clip, [0.045, strands * 0.016 + 0.018, 0.035], [0, 0, 0], materials.rubber, { bevel: 0, name: 'cable comb strap' });
    box(clip, [0.065, 0.035, 0.043], [0, strands * 0.008, -0.005], materials.darkPlastic, { bevel: 0, name: 'strap locking head' });
    for (let tooth = 0; tooth < strands; tooth += 1) {
      box(clip, [0.052, 0.004, 0.006], [0, (tooth - (strands - 1) / 2) * 0.016, -0.021], materials.chassisEdge, { bevel: 0, name: 'comb rib' });
    }
  }
}
// The removable PSU plug sits against the modular socket bank.
box(powerCabling, [0.22, 0.115, 0.12], [-0.54, -1.085, -0.665], materials.blackPlastic, { bevel: 0, name: 'PSU modular plug shroud' });
box(powerCabling, [0.085, 0.025, 0.075], [-0.54, -1.025, -0.68], materials.darkPlastic, { bevel: 0, name: 'PSU plug locking tab' });
for (let i = 0; i < 6; i++) {
  box(powerCabling, [0.018, 0.012, 0.014], [-0.61 + i * 0.028, -1.085, -0.728], materials.meshDark, { bevel: 0, name: 'PSU plug wire entry' });
}
// Connector housings make each termination legible, with visible latch shoulders.
box(powerCabling, [0.12, 0.18, 0.16], [0.25, 0.52, -0.39], materials.blackPlastic, { bevel: 0.012, name: '24-pin ATX plug housing' });
box(powerCabling, [0.19, 0.11, 0.12], [-1.28, 1.02, -0.39], materials.blackPlastic, { bevel: 0.01, name: 'CPU EPS plug housing' });
box(powerCabling, [0.15, 0.11, 0.105], [-0.09, -0.25, 0.23], materials.blackPlastic, { bevel: 0.012, name: 'GPU 8-pin plug housing' });
// Recessed keyed pin wells, shrouds and locking tabs on the removable plugs.
for (const plug of [
  { p: [0.25, 0.52, -0.39], w: 0.12, h: 0.18, d: 0.16, cols: 2, rows: 12 },
  { p: [-1.28, 1.02, -0.39], w: 0.19, h: 0.11, d: 0.12, cols: 4, rows: 2 },
  { p: [-0.09, -0.25, 0.23], w: 0.15, h: 0.11, d: 0.105, cols: 4, rows: 2 },
]) {
  const [x, y, z] = plug.p;
  box(powerCabling, [plug.w * 0.52, 0.022, plug.d * 0.72], [x, y + plug.h / 2, z], materials.darkPlastic, { bevel: 0, name: 'plug locking latch' });
  box(powerCabling, [plug.w * 0.35, 0.012, 0.022], [x, y + plug.h / 2 + 0.013, z - plug.d * 0.22], materials.chassisEdge, { bevel: 0, name: 'latch release shoulder' });
  for (let row = 0; row < plug.rows; row += 1) for (let col = 0; col < plug.cols; col += 1) {
    const px = x + ((col + 0.5) / plug.cols - 0.5) * plug.w * 0.84;
    const py = y + ((row + 0.5) / plug.rows - 0.5) * plug.h * 0.84;
    box(powerCabling, [plug.w / plug.cols * 0.64, plug.h / plug.rows * 0.68, 0.006], [px, py, z - plug.d / 2 - 0.002], materials.meshDark, { bevel: 0, name: 'keyed plug pin well' });
  }
}
for (let pin = 0; pin < 24; pin += 1) {
  const x = 0.225 + (pin % 2) * 0.042;
  const y = 0.45 + Math.floor(pin / 2) * 0.012;
  box(powerCabling, [0.009, 0.008, 0.009], [x, y, -0.3], materials.gold, { bevel: 0.001, name: 'ATX connector crimp' });
}

const mergedMaterialClasses = new Map();
function materialClass(material) {
  if (material.transparent) return 'glass';
  const name = material.name.toLowerCase();
  if (name.includes('braided') || name.includes('weave')) return 'cable';
  if (name.includes('pcb') || name.includes('graphics pcb')) return 'board';
  if (name.includes('gold') || name.includes('copper')) return 'accent-metal';
  if (name.includes('steel') || name.includes('nickel') || name.includes('aluminum')
    || name.includes('heatsink fins') || name.includes('fan bearing')) return 'metal';
  return 'polymer';
}

function getMergedMaterial(category, source) {
  if (category === 'glass') return source;
  const existing = mergedMaterialClasses.get(category);
  if (existing) return existing;
  const material = new MeshStandardMaterial({
    name: `PC WORLD ${category} vertex-tinted surface`,
    color: '#ffffff',
    metalness: category === 'metal' || category === 'accent-metal' ? 0.76 : category === 'board' ? 0.12 : 0.16,
    roughness: category === 'metal' ? 0.34 : category === 'accent-metal' ? 0.27 : category === 'board' ? 0.68 : 0.56,
    vertexColors: true,
  });
  mergedMaterialClasses.set(category, material);
  return material;
}

// Merge meshes into a few render classes per selectable subassembly. The original
// material hues are baked into vertex colors so contacts and hardware accents remain distinct.
function mergeComponent(groupItem) {
  root.updateMatrixWorld(true);
  const meshes = [];
  groupItem.traverse((child) => { if (child.isMesh) meshes.push(child); });
  const intoGroup = new Matrix4().copy(groupItem.matrixWorld).invert();
  const buckets = new Map();
  for (const mesh of meshes) {
    mesh.updateWorldMatrix(true, false);
    let geometry = mesh.geometry.clone().applyMatrix4(intoGroup.clone().multiply(mesh.matrixWorld));
    if (geometry.index) {
      const nonIndexed = geometry.toNonIndexed();
      geometry.dispose();
      geometry = nonIndexed;
    }
    geometry.setIndex(null);
    geometry.computeVertexNormals();
    for (const attributeName of Object.keys(geometry.attributes)) {
      if (attributeName !== 'position' && attributeName !== 'normal') geometry.deleteAttribute(attributeName);
    }
    geometry.clearGroups();
    const compact = mergeVertices(geometry, 1e-5);
    if (compact.index && compact.index.count % 3 !== 0) {
      throw new Error(`${groupItem.name}/${mesh.name}: source geometry has ${compact.index.count} non-triangle indices from ${geometry.attributes.position.count} vertices.`);
    }
    geometry.dispose();
    const category = materialClass(mesh.material);
    const color = mesh.material.color ?? { r: 1, g: 1, b: 1 };
    const vertexColors = new Float32Array(compact.attributes.position.count * 3);
    for (let vertex = 0; vertex < compact.attributes.position.count; vertex += 1) {
      const offset = vertex * 3;
      vertexColors[offset] = color.r;
      vertexColors[offset + 1] = color.g;
      vertexColors[offset + 2] = color.b;
    }
    compact.setAttribute('color', new Float32BufferAttribute(vertexColors, 3));
    const list = buckets.get(category) ?? [];
    list.push(compact);
    buckets.set(category, list);
  }
  groupItem.clear();
  for (const [category, geometries] of buckets) {
    const merged = geometries.length === 1 ? geometries[0] : mergeGeometries(geometries, false);
    for (const geometry of geometries) if (geometry !== merged) geometry.dispose();
    if (!merged) throw new Error(`Geometry merge failed for ${groupItem.name}`);
    merged.computeBoundingBox();
    merged.computeBoundingSphere();
    const source = meshes.find((mesh) => materialClass(mesh.material) === category)?.material;
    if (!source) throw new Error(`Missing source material for ${groupItem.name}/${category}`);
    const material = getMergedMaterial(category, source);
    const mesh = new Mesh(merged, material);
    mesh.name = `${groupItem.name} / ${category}`;
    groupItem.add(mesh);
  }
}
for (const part of root.children) mergeComponent(part);

async function exportModel() {
  await mkdir(path.dirname(glbPath), { recursive: true });
  const result = await new Promise((resolve, reject) => {
    new GLTFExporter().parse(root, resolve, reject, { binary: true, trs: true, onlyVisible: true, maxTextureSize: 1024 });
  });
  await writeFile(glbPath, Buffer.from(result));
  root.updateMatrixWorld(true);
  const exportedBounds = new Box3().setFromObject(root);
  const exportedSize = exportedBounds.getSize(new Vector3());
  const metadata = {
    asset: 'PC WORLD / original generic ATX mid-tower assembly',
    source: 'generated from this directory’s procedural model source; no product logo or branded surface graphics',
    coordinateSystem: { origin: 'center of case', up: '+Y', openGlassSide: '+Z', front: '+X', rear: '-X', cableManagementSide: '-Z' },
    nominalOuterUnits: { widthX: 2.68, heightY: 3.0, depthZ: 1.55 },
    exportedModelEnvelope: exportedSize.toArray().map((value) => Number(value.toFixed(3))),
    references: [
      { url: 'https://www.fractal-design.com/products/cases/meshify-series/meshify-2-compact/meshify-2-compact-black/', usedFor: 'ATX case proportions, steel/glass access, rear slot layout and airflow panel construction' },
      { url: 'https://www.asus.com/motherboards-components/motherboards/tuf-gaming/tuf-gaming-b650-plus/techspec/', usedFor: '305 x 244 mm ATX board envelope, AM5 LGA socket, four DIMMs, M.2 and connector placement' },
      { url: 'https://www.msi.com/Graphics-Card/GeForce-RTX-4060-VENTUS-2X-BLACK-8G-OC/Specification', usedFor: 'compact 199 x 120 x 41 mm dual-fan horizontal graphics card with one 8-pin side power connector' },
      { url: 'https://www.noctua.at/en/products/nh-u12s-chromax-black/specifications', usedFor: '120 mm single-fan tower cooler, 158 mm height, five 6 mm heatpipes and fin-stack structure' },
    ],
    selectableGroups: ['case', 'sidePanel', 'backPanel', 'motherboard', 'cpu', 'memory', 'storage', 'cooler', 'psu', 'gpu', 'powerCabling'],
    progression: '0 detached / 1 installed; the React model wrapper interpolates each named group on a physical Bézier insertion path.',
    materialModel: 'physically based metalness/roughness with smoked glass clearcoat; stage lights and reflections are supplied by the Canvas host.',
    model: 'pc-world-atx-tower.glb',
  };
  if (!process.env.REAL_PC_MODEL_OUTPUT) {
    await writeFile(path.join(outputDir, 'model-spec.json'), JSON.stringify(metadata, null, 2) + '\n');
  }
  let triangles = 0;
  let vertices = 0;
  let primitives = 0;
  for (const part of root.children) {
    part.traverse((child) => {
      if (!child.isMesh) return;
      primitives += 1;
      triangles += (child.geometry.index?.count ?? child.geometry.attributes.position.count) / 3;
      vertices += child.geometry.attributes.position.count;
    });
  }
  console.log(JSON.stringify({ glb: glbPath, bytes: Buffer.byteLength(result), parts: root.children.length, primitives, sourceMaterialClasses: mergedMaterialClasses.size, triangles, vertices }, null, 2));
}

await exportModel();
