import { configurePartShadows } from '../realPcShadows';
import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useLoader, type ThreeEvent } from '@react-three/fiber';
import {
  Group,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  Quaternion,
  Vector3,
} from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';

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
  hidePhysicalGpu?: boolean;
  /** 0 = detached, 1 = installed. Missing component values are treated as installed. */
  progress: Record<string, number>;
  selected: string | null;
  onPick: (id: string) => void;
  /** The original assembly remains available for comparison and rollback. */
  boardRevision?: 'blender' | 'v2';
}

export const REAL_PC_MODEL_URL = '/models/real-pc/pc-world-atx-tower.glb';
export const REAL_PC_BOARD_URL = '/models/real-pc/blender-motherboard/pc-world-am5-atx-v3.glb';
const blenderPartIds = ['cpu', 'memory', 'storage', 'cooler', 'gpu', 'psu',
  'case', 'sidePanel', 'backPanel', 'powerCabling'] as const;
const blenderAssets = [REAL_PC_BOARD_URL,
  ...blenderPartIds.map((id) => `/models/real-pc/blender-parts/v4.1/${id}.glb`)];

// Board-local mounting coordinates are in metres in the Blender asset.
const boardScale = 6.35;
const boardOrigin = new Vector3(-0.5, 0.05, -0.46);
const boardPoint = (x: number, y: number, z: number) =>
  new Vector3(x, y, z).multiplyScalar(boardScale).add(boardOrigin);
const revisedPositions: Record<RealPcPartId | 'case', Vector3> = {
  case: new Vector3(),
  sidePanel: new Vector3(0, 0, 0.775),
  backPanel: new Vector3(0, 0, -0.775),
  motherboard: boardOrigin.clone(),
  cpu: boardPoint(0.006, 0.062, 0.0094),
  cooler: boardPoint(0.006, 0.062, 0.0109),
  memory: boardPoint(0.083, 0.063, 0.0063),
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
  });
}

function RealPcMovingPart({
  id,
  part,
  progress,
  selected,
  onPick,
}: {
  id: RealPcPartId;
  part: PartObject;
  progress: Record<string, number>;
  selected: string | null;
  onPick: (id: string) => void;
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

  useFrame(() => {
    const target = wrapper.current;
    if (!target) return;
    const rawProgress = progress[id] ?? 1;
    const t = Math.min(1, Math.max(0, Number.isFinite(rawProgress) ? rawProgress : 1));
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
      userData={{ partId: id, selected: selected === id }}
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
export function RealPcModel({ progress, selected, onPick, hidePhysicalGpu, boardRevision = 'blender' }: RealPcModelProps) {
  const loaded = useLoader(GLTFLoader, boardRevision === 'blender'
    ? blenderAssets : [REAL_PC_MODEL_URL]);
  return <RealPcModelFromAssets progress={progress} selected={selected} onPick={onPick} hidePhysicalGpu={hidePhysicalGpu} boardRevision={boardRevision} loaded={loaded} />;
}

export function RealPcModelFromAssets({ progress, selected, onPick, hidePhysicalGpu = false, boardRevision = 'blender', loaded, cloneMaterial }: RealPcModelProps & { loaded: GLTF[]; cloneMaterial?: MaterialCloner }) {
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
        part.position.copy(revisedPositions[id]);
        part.add(asset.scene.clone(true));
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
      const adjustedDefinition = { ...definition, control: new Vector3(...definition.control).add(delta).toArray() as [number, number, number] };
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
  }, [loaded, gltf.scene, boardRevision, cloneMaterial]);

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
        />
      ))}
    </group>
  );
}
