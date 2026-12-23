import { Component, Suspense, useMemo, type ReactNode } from 'react';
import { useLoader } from '@react-three/fiber';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as THREE from 'three';
import type { SimulationComponentId } from '../simulation/engine';
import { NetworkAdapterModel } from './NetworkAdapterModel';

const files: Partial<Record<SimulationComponentId, string>> = {
  cpu: 'real-pc-cpu-pbr-candidate/cpu.glb', gpu: 'msi-rtx4060-ventus-top-edge-v2-preview/gpu.glb',
  memory: 'real-pc-dimm-pbr-candidate/memory.glb', storage: 'real-pc-nvme-pbr-candidate/storage.glb',
  cooling: 'real-pc-cooler-nff12-structural-v2/cooler.glb', psu: 'real-pc-psu-rm850x-rear-v2/psu.glb',
  motherboard: 'real-pc-pbr-candidate/motherboard.glb', case: 'real-pc-case-intake-mesh-v2/case.glb',
};

type LandmarkPlacement = {
  path: string;
  rotation: [number, number, number];
  maxSpan: number;
  baseY: number;
  centerZ: number;
};
type AdventureModelPart = 'gpu' | 'cpu' | 'memory' | 'storage' | 'cooling' | 'psu' | 'case';
const adventureModels: Record<AdventureModelPart, LandmarkPlacement> = {
  // In the assembly export the fan face is -Y, the lids and NAND are +Z,
  // and the DIMM length follows Y with contacts at the lower end of Z.
  gpu: { path: 'msi-rtx4060-ventus-top-edge-v2-preview/gpu.glb', rotation: [-Math.PI, 0, 0], maxSpan: 0.78, baseY: 0.14, centerZ: 0 },
  // Representative CPU exterior only. The GLB uses the same local axes and 6.35 export scale as the V4.2 CPU package; it does not drive island gameplay or performance.
  cpu: { path: 'ryzen-9700x-photo-study/cpu.glb', rotation: [-Math.PI / 2, 0, 0], maxSpan: 0.58, baseY: 0.14, centerZ: 0 },
  memory: { path: 'corsair-vengeance-ddr5-preview/memory.glb', rotation: [-Math.PI / 2, 0, -Math.PI / 2], maxSpan: 0.68, baseY: 0.14, centerZ: 0 },
  storage: { path: 'wd-sn580-preview/storage.glb', rotation: [-Math.PI / 2, 0, 0], maxSpan: 0.66, baseY: 0.16, centerZ: -0.115 },
  // The tower cooler grows along +Z and its fan faces +X. The PSU grille faces -Y.
  cooling: { path: 'real-pc-cooler-nff12-structural-v2/cooler.glb', rotation: [-Math.PI / 2, 0, -Math.PI / 3], maxSpan: 0.55, baseY: 0.11, centerZ: -0.055 },
  psu: { path: 'real-pc-psu-rm850x-rear-v2/psu.glb', rotation: [-Math.PI, 0, 0], maxSpan: 0.56, baseY: 0.065, centerZ: -0.04 },
  case: { path: 'real-pc-case-intake-mesh-v2/case.glb', rotation: [0, -Math.PI / 4, 0], maxSpan: 0.56, baseY: 0.13, centerZ: -0.065 },
};

class ModelBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

function NormalizedModel({ path, placement, ignoreModelRaycast = false }: { path: string; placement?: LandmarkPlacement; ignoreModelRaycast?: boolean }) {
  const { scene } = useLoader(GLTFLoader, `${import.meta.env.BASE_URL}models/${path}`);
  const model = useMemo(() => {
    const clone = scene.clone(true);
    const oriented = new THREE.Group();
    oriented.add(clone);
    if (placement) {
      oriented.rotation.set(...placement.rotation);
    }
    // Adventure terrain and beacons retain their own hit surfaces.
    if (ignoreModelRaycast) clone.traverse(object => { object.raycast = () => {}; });
    const bounds = new THREE.Box3().setFromObject(oriented);
    const size = bounds.getSize(new THREE.Vector3());
    const center = bounds.getCenter(new THREE.Vector3());
    const span = Math.max(size.x, size.y, size.z);
    if (placement && (bounds.isEmpty() || !Number.isFinite(span) || span <= 0)) throw new Error('Invalid landmark bounds');
    const scale = (placement?.maxSpan ?? 1.05) / Math.max(span, 0.001);
    const position: [number, number, number] = placement
      ? [0, placement.baseY + size.y * scale / 2, placement.centerZ] : [0, 0.52, 0];
    return { oriented, center, scale, position };
  }, [scene, placement, ignoreModelRaycast]);
  return <group position={model.position} scale={model.scale} dispose={null}>
    <group position={[-model.center.x, -model.center.y, -model.center.z]}>
      <primitive object={model.oriented} />
    </group>
  </group>;
}

function LoadableHardwareModel({ path, enabled, fallback, placement, ignoreModelRaycast }: {
  path?: string; enabled: boolean; fallback: ReactNode; placement?: LandmarkPlacement; ignoreModelRaycast?: boolean;
}) {
  if (!enabled || !path) return <>{fallback}</>;
  return <ModelBoundary key={path} fallback={fallback}>
    <Suspense fallback={fallback}><NormalizedModel path={path} placement={placement} ignoreModelRaycast={ignoreModelRaycast} /></Suspense>
  </ModelBoundary>;
}

export function ArenaHardwareModel({ type, enabled, fallback }: { type: SimulationComponentId; enabled: boolean; fallback: ReactNode }) {
  if (type === 'network' && enabled) return <NetworkAdapterModel />;
  return <LoadableHardwareModel path={files[type]} enabled={enabled} fallback={fallback} placement={type === 'gpu' ? adventureModels.gpu : undefined} />;
}

export function AdventureLandmarkModel({ type, enabled, fallback }: { type: AdventureModelPart; enabled: boolean; fallback: ReactNode }) {
  const placement = adventureModels[type];
  return <LoadableHardwareModel path={placement.path} enabled={enabled} fallback={fallback} placement={placement} ignoreModelRaycast />;
}
