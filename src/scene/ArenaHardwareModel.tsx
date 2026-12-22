import { Component, Suspense, useMemo, type ReactNode } from 'react';
import { useLoader } from '@react-three/fiber';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as THREE from 'three';
import type { SimulationComponentId } from '../simulation/engine';

const files: Partial<Record<SimulationComponentId, string>> = {
  cpu: 'real-pc-cpu-pbr-candidate/cpu.glb', gpu: 'real-pc-gpu-v2-candidate/gpu.glb',
  memory: 'real-pc-dimm-pbr-candidate/memory.glb', storage: 'real-pc-nvme-pbr-candidate/storage.glb',
  cooling: 'real-pc-cooler-pbr-candidate/cooler.glb', psu: 'real-pc-psu-pbr-candidate/psu.glb',
  motherboard: 'real-pc-pbr-candidate/motherboard.glb', case: 'real-pc-case-pbr-candidate/case.glb',
};

class ModelBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

function NormalizedModel({ path, presentation }: { path: string; presentation?: 'gpu-landmark' }) {
  const { scene } = useLoader(GLTFLoader, `${import.meta.env.BASE_URL}models/${path}`);
  const model = useMemo(() => {
    const clone = scene.clone(true);
    // VENTUS fans face -Y in the assembly asset. Show them to the overhead camera.
    if (presentation === 'gpu-landmark') clone.rotation.x -= Math.PI;
    const bounds = new THREE.Box3().setFromObject(clone);
    const size = bounds.getSize(new THREE.Vector3());
    const center = bounds.getCenter(new THREE.Vector3());
    const scale = (presentation === 'gpu-landmark' ? 0.78 : 1.05) / Math.max(size.x, size.y, size.z, 0.001);
    const position: [number, number, number] = presentation === 'gpu-landmark'
      ? [0, 0.14 + size.y * scale / 2, 0] : [0, 0.52, 0];
    return { clone, center, scale, position };
  }, [scene, presentation]);
  return <group position={model.position} scale={model.scale} dispose={null}>
    <primitive object={model.clone} position={[-model.center.x, -model.center.y, -model.center.z]} />
  </group>;
}

export function ArenaHardwareModel({ type, enabled, fallback, presentation }: {
  type: SimulationComponentId; enabled: boolean; fallback: ReactNode; presentation?: 'gpu-landmark';
}) {
  const path = presentation === 'gpu-landmark' && type === 'gpu' ? 'msi-rtx4060-ventus-preview/gpu.glb' : files[type];
  if (!enabled || !path) return <>{fallback}</>;
  return <ModelBoundary key={path} fallback={fallback}>
    <Suspense fallback={fallback}><NormalizedModel path={path} presentation={presentation} /></Suspense>
  </ModelBoundary>;
}
