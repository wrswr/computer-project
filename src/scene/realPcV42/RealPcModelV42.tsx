import { configurePartShadows } from '../realPcShadows';
import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useLoader, type ThreeEvent } from '@react-three/fiber';
import {
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  Quaternion,
  Vector3,
} from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import motionPaths from './motion-paths.json';

export type RealPcPartId =
  | 'sidePanel'
  | 'backPanel'
  | 'motherboard'
  | 'cpu'
  | 'memory'
  | 'storage'
  | 'cooler'
  | 'psu'
  | 'gpu'
  | 'powerCabling';

export interface RealPcModelProps {
  gpuModelId?: string;
  cpuModelId?: string;
  cpuAppearance?: 'intel-lga1700-reference' | 'ryzen-5600g-pga';
  onCpuModelStatus?: (modelId: string, status: 'loading' | 'model' | 'fallback') => void;
  /** Optional catalog identity for a model-specific memory kit. */
  memoryModelId?: string;
  /** Set only when the named memory GLB loaded, to opt into its paired scene placement. */
  memoryAppearance?: 'kingston-ddr4-pair';
  onMemoryModelStatus?: (modelId: string, status: 'loading' | 'model' | 'fallback') => void;
  storageModelId?: string;
  storageInterface?: 'SATA' | 'M.2 NVMe';
  /** Use a form-factor placeholder when a SATA reference GLB is unavailable. */
  storageAppearanceFallback?: boolean;
  onStorageModelStatus?: (modelId: string, status: 'loading' | 'model' | 'fallback') => void;
  /** Exact catalog identity for an approximate named cooler appearance. */
  coolerModelId?: string;
  /** Catalog identity used to opt into an exact-SKU PSU appearance reference when available. */
  psuModelId?: string;
  /** Hide the physical card when the builder uses CPU graphics. */
  hidePhysicalGpu?: boolean;
  /** 0 = detached, 1 = installed. Missing component values are treated as installed. */
  progress: Record<string, number>;
  selected: string | null;
  onPick: (id: string) => void;
  /** The original assembly remains available for comparison and rollback. */
  boardRevision?: 'blender' | 'v2';
  /** Copy the manifest resources to public/models/real-pc-v42-final/. */
  assetBase?: string;
}

export const REAL_PC_MODEL_URL = '/models/real-pc/pc-world-atx-tower.glb';
export const REAL_PC_BOARD_URL = '/models/real-pc/blender-motherboard/pc-world-am5-atx-v3.glb';
const blenderPartIds = ['cpu', 'memory', 'storage', 'cooler', 'gpu', 'psu',
  'case', 'sidePanel', 'backPanel', 'powerCabling'] as const;
const candidatePaths: Partial<Record<RealPcPartId, {
  detached?: number[];
  control?: number[];
  waypoints?: { t: number; offset: number[] }[];
}>> = motionPaths.paths;

// Board-local mounting coordinates are in metres in the Blender asset.
const boardScale = 6.35;
const boardOrigin = new Vector3(-0.5, 0.05, -0.46);
const boardPoint = (x: number, y: number, z: number) =>
  new Vector3(x, y, z).multiplyScalar(boardScale).add(boardOrigin);
const revisedPositions: Record<RealPcPartId | 'case', Vector3> = {
  case: new Vector3(),
  sidePanel: new Vector3(0, 0, 0.775).add(new Vector3().fromArray(motionPaths.installedOffsets.sidePanel)),
  backPanel: new Vector3(0, 0, -0.775).add(new Vector3().fromArray(motionPaths.installedOffsets.backPanel)),
  motherboard: boardOrigin.clone(),
  cpu: boardPoint(0.006, 0.062, 0.0094),
  cooler: boardPoint(0.006, 0.062, 0.0109)
    .add(new Vector3().fromArray(motionPaths.installedOffsets.cooler)),
  memory: boardPoint(0.083, 0.063, 0.0063)
    .add(new Vector3().fromArray(motionPaths.installedOffsets.memory)),
  storage: boardPoint(-0.019, -0.007, 0.0037),
  gpu: new Vector3(-0.62, -0.1925, -0.047),
  psu: new Vector3(-0.14, -0.184, 0.01).multiplyScalar(boardScale),
  powerCabling: new Vector3(),
};
const legacyMounts: Partial<Record<RealPcPartId, Vector3>> = {
  cpu: new Vector3(-0.62, 0.54, -0.334),
  cooler: new Vector3(-0.62, 0.54, -0.25),
  memory: new Vector3(-0.038, 0.54, -0.335),
  storage: new Vector3(-0.53, 0.07, -0.355),
  gpu: new Vector3(-0.62, -0.352, -0.035),
  psu: new Vector3(-0.2, -1.11, -0.08),
};

interface PartDefinition {
  id: RealPcPartId;
  detached: [number, number, number];
  control: [number, number, number];
  showContactPadsWhenDetached?: boolean;
  waypoints?: { t: number; offset: number[] }[];
}

const partDefinitions: PartDefinition[] = [
  { id: 'sidePanel', detached: [4.1, 0.02, 0.6], control: [2.35, 0.08, 0.95] },
  { id: 'backPanel', detached: [4.0, 0.02, -1.15], control: [2.3, 0.08, -1.05] },
  { id: 'motherboard', detached: [-0.5, 0.1, -1.55], control: [-0.5, 0.12, -0.9] },
  { id: 'cpu', detached: [0.42, 0.64, 0.72], control: [0.22, 0.6, 0.4], showContactPadsWhenDetached: true },
  { id: 'memory', detached: [-0.05, 0.65, 1.22], control: [-0.06, 0.59, 0.36] },
  { id: 'storage', detached: [-0.2, 0.12, 1.16], control: [-0.3, 0.12, 0.42] },
  { id: 'cooler', detached: [-0.6, 1.12, 1.1], control: [-0.62, 0.85, 0.42] },
  { id: 'psu', detached: [-0.34, -0.9, -1.34], control: [-0.28, -0.96, -0.82] },
  { id: 'gpu', detached: [-0.58, -0.5, 1.16], control: [-0.62, -0.39, 0.42] },
  { id: 'powerCabling', detached: [0.06, -0.5, -1.35], control: [0.08, -0.34, -0.85] },
];

// Approximate side-loading 2.5-inch bay. Offsets are relative to the installed
// centre, in scene units. The last segment seats the drive toward the backplate.
// Cable insertion, screw fastening and physical clearances are not simulated.
const sataStoragePath = {
  detached: [2.15, -0.72, 1.25] as [number, number, number],
  waypoints: [
    { t: 0.25, offset: [0.65, 0, 1.30] },
    { t: 0.60, offset: [0, 0, 1.15] },
    { t: 0.85, offset: [0, 0, 0.10] },
  ],
};

interface PartObject {
  object: Object3D;
  installedPosition: Vector3;
  installedRotation: Quaternion;
  definition: PartDefinition;
}

type MaterialCloner = (source: import('three').Material) => import('three').Material;
function clonePartMaterials(root: Object3D, clone: MaterialCloner = source => source.clone()) {
  root.traverse((child) => {
    const mesh = child as Mesh;
    if (!mesh.isMesh) return;
    mesh.material = Array.isArray(mesh.material)
      ? mesh.material.map(material => clone(material))
      : clone(mesh.material);
    configurePartShadows(mesh);
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const material of materials) {
      // The thin side glass is visible from either side. Avoid a second transparent pass.
      if (material.transparent && material.name === 'Smoked tempered glass') {
        material.forceSinglePass = true;
        if (material instanceof MeshStandardMaterial) {
          // Keep the V4.2 smoked tint while letting the installed components read
          // through it. This changes only cloned display materials, not GLB data.
          material.opacity = Math.min(material.opacity, 0.06);
          material.roughness = Math.min(material.roughness, 0.04);
          material.envMapIntensity = Math.min(material.envMapIntensity, 0.55);
          material.needsUpdate = true;
        }
      }
    }
  });
}

function makeInstallLocatorGeometry(partId: 'memory' | 'gpu') {
  const geometry = new BufferGeometry();
  const halfX = partId === 'gpu' ? 0.34 : 0.2;
  const halfY = partId === 'gpu' ? 0.16 : 0.13;
  const arm = 0.065;
  const vertices: number[] = [];
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    const x = sx * halfX, y = sy * halfY;
    vertices.push(x, y, 0, x - sx * arm, y, 0, x, y, 0, x, y - sy * arm, 0);
  }
  vertices.push(-0.045, 0, 0, 0.045, 0, 0, 0, -0.045, 0, 0, 0.045, 0);
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3));
  return geometry;
}

function InstallTargetLocator({ partId, position }: { partId: 'memory' | 'gpu'; position: Vector3 }) {
  const geometry = useMemo(() => makeInstallLocatorGeometry(partId), [partId]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const normalOffset = partId === 'memory' ? 0.14 : 0.075;
  return (
    <group position={[position.x, position.y, position.z + normalOffset]} name={`install-target-${partId}`}>
      <lineSegments geometry={geometry} raycast={() => undefined} renderOrder={10}>
        <lineBasicMaterial color="#72f4d0" transparent opacity={0.92} depthWrite={false} toneMapped={false} />
      </lineSegments>
    </group>
  );
}

function RealPcMovingPart({
  id,
  part,
  progress,
  selected,
  onPick,
  candidate,
  sataStorage,
  referenceOnly = false,
}: {
  id: RealPcPartId;
  part: PartObject;
  progress: Record<string, number>;
  selected: string | null;
  onPick: (id: string) => void;
  candidate: boolean;
  sataStorage: boolean;
  referenceOnly?: boolean;
}) {
  const wrapper = useRef<Group>(null);
  const detachedPosition = useMemo(() => new Vector3(...part.definition.detached), [part.definition]);
  const controlPosition = useMemo(() => new Vector3(...part.definition.control), [part.definition]);
  const detachedRotation = useMemo(() => {
    if (!part.definition.showContactPadsWhenDetached) return new Quaternion();
    return new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.PI);
  }, [part.definition]);
  const installedPosition = part.installedPosition;
  const installedRotation = part.installedRotation;
  const morphMeshes = useMemo(() => {
    const meshes: Mesh[] = [];
    if (candidate && id === 'powerCabling') {
      part.object.traverse((object) => {
        const mesh = object as Mesh;
        if (mesh.isMesh && mesh.morphTargetInfluences) meshes.push(mesh);
      });
    }
    return meshes;
  }, [candidate, id, part]);

  useFrame(() => {
    const target = wrapper.current;
    if (!target) return;
    if (referenceOnly) {
      target.position.copy(detachedPosition);
      target.quaternion.copy(detachedRotation);
      return;
    }
    const rawProgress = progress[id] ?? 1;
    const t = Math.min(1, Math.max(0, Number.isFinite(rawProgress) ? rawProgress : 1));
    if (candidate && id === 'powerCabling') {
      const stages = motionPaths.stages;
      let upper = 1;
      while (upper < stages.length - 1 && t > stages[upper]) upper++;
      const lower = upper - 1;
      const alpha = (t - stages[lower]) / (stages[upper] - stages[lower]);
      for (const mesh of morphMeshes) {
        const weights = mesh.morphTargetInfluences;
        if (!weights) continue;
        weights.fill(0);
        if (lower > 0) weights[lower - 1] = 1 - alpha;
        weights[upper - 1] = alpha;
      }
      target.position.copy(installedPosition);
      target.quaternion.copy(installedRotation);
      return;
    }
    if (candidate && part.definition.waypoints) {
      const points = [
        { t: 0, p: detachedPosition },
        ...part.definition.waypoints.map((w) => ({
          t: w.t, p: installedPosition.clone().add(new Vector3().fromArray(w.offset)),
        })),
        { t: 1, p: installedPosition },
      ];
      for (let i = 1; i < points.length; i++) {
        if (t <= points[i].t) {
          const a = points[i - 1], b = points[i];
          target.position.copy(a.p).lerp(b.p, (t - a.t) / (b.t - a.t));
          break;
        }
      }
      target.quaternion.slerpQuaternions(detachedRotation, installedRotation, t);
      return;
    }
    const inverse = 1 - t;
    target.position
      .copy(detachedPosition)
      .multiplyScalar(inverse * inverse)
      .addScaledVector(controlPosition, 2 * inverse * t)
      .addScaledVector(installedPosition, t * t);
    target.quaternion.slerpQuaternions(detachedRotation, installedRotation, t);
  });

  return (
    <group
      ref={wrapper}
      name={`assembly-part-${id}`}
      userData={{ partId: id, selected: selected === id, sataStorage }}
      onClick={(event) => {
        event.stopPropagation();
        onPick(id);
      }}
    >
      <primitive object={part.object} />
    </group>
  );
}

/**
 * Original, selectable ATX tower model. It provides geometry only: camera,
 * lights, environment, controls, stage floor and assembly tray belong to the host Canvas.
 */
export function RealPcModel({ progress, selected, onPick, hidePhysicalGpu, boardRevision = 'blender', storageInterface, storageAppearanceFallback,
  storageModelId, coolerModelId, assetBase = '/models/real-pc-v42-staging' }: RealPcModelProps) {
  const storageFormFactor = storageInterface ?? (storageModelId === 'storage-samsung-870-evo-1tb' ? 'SATA' : undefined);
  const blenderAssets = ['motherboard', ...blenderPartIds].map((id) => `${assetBase}/${id}.glb`);
  const loaded = useLoader(GLTFLoader, boardRevision === 'blender'
    ? blenderAssets : [REAL_PC_MODEL_URL]);
  return <RealPcModelFromAssets progress={progress} selected={selected} onPick={onPick} hidePhysicalGpu={hidePhysicalGpu} boardRevision={boardRevision} storageInterface={storageFormFactor} storageModelId={storageModelId} coolerModelId={coolerModelId} storageAppearanceFallback={storageAppearanceFallback} assetBase={assetBase} loaded={loaded} />;
}

export function RealPcModelFromAssets({ progress, selected, onPick, storageInterface, storageModelId, coolerModelId, storageAppearanceFallback = false, memoryAppearance, cpuAppearance, hidePhysicalGpu = false, boardRevision = 'blender', loaded, cloneMaterial }: RealPcModelProps & { loaded: GLTF[]; cloneMaterial?: MaterialCloner }) {
  const storageFormFactor = storageInterface ?? (storageModelId === 'storage-samsung-870-evo-1tb' ? 'SATA' : undefined);
  const [gltf, ...blenderParts] = loaded;
  const { fixed, parts } = useMemo(() => {
    let scene: Object3D;
    if (boardRevision === 'blender') {
      scene = new Group();
      const board = new Group();
      board.name = 'motherboard';
      board.position.copy(revisedPositions.motherboard);
      const detail = gltf.scene.clone(true);
      detail.scale.setScalar(boardScale);
      board.add(detail);
      scene.add(board);
      for (const [index, id] of blenderPartIds.entries()) {
        const asset = blenderParts[index];
        if (!asset) throw new Error(`Missing Blender part: ${id}`);
        const part = new Group();
        part.name = id;
        // Approximate 2.5-inch case bay, separate from the motherboard M.2 mount.
        if (id === 'storage' && storageFormFactor === 'SATA') part.position.set(0.90, -1.08, -0.25);
        else part.position.copy(revisedPositions[id]);
        if (id === 'memory' && memoryAppearance === 'kingston-ddr4-pair') {
          // The catalog SKU is a 2 × 16 GB kit, while its GLB is one module.
          // Kingston GLB local X/Y/Z = length/height/thickness. The V4.2
          // Corsair export and motherboard use X/Y/Z = thickness/length/height.
          // A +120-degree rotation around (1,1,1) maps Kingston X→scene Y,
          // Y→scene Z, Z→scene X. Separate the kit pair across scene X using
          // the Corsair GLB's measured 0.1206-unit center spacing.
          // Slot-level fit remains an approximate teaching placement.
          for (const x of [-0.0603, 0.0603]) {
            const module = asset.scene.clone(true);
            module.quaternion.setFromAxisAngle(new Vector3(1, 1, 1).normalize(), 2 * Math.PI / 3);
            module.scale.setScalar(6.35);
            module.position.x = x;
            part.add(module);
          }
        } else if (id === 'cpu' && cpuAppearance === 'intel-lga1700-reference') {
          // The named GLB is metre-based, centered, and has its face in XZ.
          // Rotate to the ATX scene's XY board plane, then match its 6.35 scale.
          const referenceCpu = asset.scene.clone(true);
          referenceCpu.rotation.x = Math.PI / 2;
          referenceCpu.scale.setScalar(6.35);
          part.add(referenceCpu);
        } else if (id === 'cpu' && cpuAppearance === 'ryzen-5600g-pga') {
          // Blender exports +Z-up as glTF +Y-up. Rotate the IHS face onto the
          // V4.2 XY board plane and use the same 6.35 metre-to-scene scale as
          // the 9700X package. Source geometry is centered on its package.
          const pgaCpu = asset.scene.clone(true);
          pgaCpu.rotation.x = Math.PI / 2;
          pgaCpu.scale.setScalar(6.35);
          part.add(pgaCpu);
        } else if (id === 'cooler' && coolerModelId === 'cooler-noctua-nh-d14') {
          // Blender z-up exports to glTF Y-up. Rotating +90° around X maps
          // the cooler base back onto this scene's XY board plane. The build
          // script's contact plate bottom is z=.006 m at x=0,y=.003 m.
          // Shift that point onto the existing cooler anchor at scale 6.35.
          const nhD14 = asset.scene.clone(true);
          nhD14.rotation.x = Math.PI / 2;
          nhD14.scale.setScalar(6.35);
          nhD14.position.set(0, -0.003 * 6.35, -0.006 * 6.35);
          part.add(nhD14);
        } else {
          part.add(asset.scene.clone(true));
        }
        scene.add(part);
      }
    } else {
      scene = gltf.scene.clone(true);
    }
    clonePartMaterials(scene, cloneMaterial);
    const partObjects = new Map<RealPcPartId, PartObject>();

    for (const definition of partDefinitions) {
      const object = scene.getObjectByName(definition.id);
      if (!object || !object.parent) {
        throw new Error(`Real PC model is missing selectable group “${definition.id}”.`);
      }
      const installedPosition = object.position.clone();
      const delta = installedPosition.clone().sub(
        boardRevision === 'blender' ? legacyMounts[definition.id] ?? installedPosition : installedPosition);
      const override = boardRevision === 'blender' ? candidatePaths[definition.id] : undefined;
      const adjustedDefinition: PartDefinition = definition.id === 'storage' && storageFormFactor === 'SATA'
        ? { ...definition, ...sataStoragePath }
        : {
        ...definition,
        detached: override?.detached ? new Vector3().fromArray(override.detached).toArray() : definition.detached,
        control: override?.control ? new Vector3().fromArray(override.control).toArray()
          : new Vector3(...definition.control).add(delta).toArray(),
        waypoints: override?.waypoints,
      };
      const installedRotation = object.quaternion.clone();
      object.parent.remove(object);
      object.position.set(0, 0, 0);
      object.quaternion.identity();
      object.updateMatrix();
      partObjects.set(definition.id, { object, installedPosition, installedRotation, definition: adjustedDefinition });
    }

    const caseObject = scene.getObjectByName('case');
    if (!caseObject || !caseObject.parent) throw new Error('Real PC model is missing fixed group “case”.');
    caseObject.userData.selectable = true;
    caseObject.parent.remove(caseObject);

    const allParts = new Map(partObjects);
    return { fixed: caseObject, parts: allParts };
  }, [loaded, gltf.scene, boardRevision, cloneMaterial, storageFormFactor, memoryAppearance, cpuAppearance, coolerModelId]);

  useEffect(() => {
    for (const [id, part] of parts) {
      part.object.traverse((child) => {
        const mesh = child as Mesh;
        if (!mesh.isMesh) return;
        const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const material of materials) {
          const standardMaterial = material as MeshStandardMaterial;
          if (!standardMaterial.emissive) continue;
          standardMaterial.emissive.set(id === selected ? '#155c51' : '#000000');
          standardMaterial.emissiveIntensity = id === selected ? 0.12 : 0;
        }
      });
    }
  }, [parts, selected]);

  const installTarget = (selected === 'memory' || selected === 'gpu') &&
    !(hidePhysicalGpu && selected === 'gpu') && (progress[selected] ?? 1) < 0.999
    ? parts.get(selected) : null;

  return (
    <group name="real-pc-atx-model">
      <primitive
        object={fixed}
        onClick={(event: ThreeEvent<MouseEvent>) => {
          event.stopPropagation();
          onPick('case');
        }}
      />
      {[...parts.entries()].filter(([id]) => !hidePhysicalGpu || id !== 'gpu').map(([id, part]) => (
        <RealPcMovingPart
          key={id}
          id={id}
          part={part}
          progress={progress}
          selected={selected}
          onPick={onPick}
          candidate={boardRevision === 'blender'}
          sataStorage={id === 'storage' && storageFormFactor === 'SATA' && !storageAppearanceFallback}
          referenceOnly={id === 'cpu' && cpuAppearance === 'intel-lga1700-reference'}
        />
      ))}
      {installTarget && (selected === 'memory' || selected === 'gpu') &&
        <InstallTargetLocator key={`install-target-${selected}`} partId={selected} position={installTarget.installedPosition} />}
    </group>
  );
}
