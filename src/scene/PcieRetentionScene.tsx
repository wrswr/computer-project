import { Suspense, useMemo } from 'react';
import { useLoader } from '@react-three/fiber';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GameCanvas } from './GameCanvas';

export type PcieRetentionPart = 'pcie-latch' | 'gpu-bracket';

function RetentionModel({ part, released }: { part: PcieRetentionPart; released: boolean }) {
  const { scene } = useLoader(GLTFLoader, `${import.meta.env.BASE_URL}hardware-studio/${part}.glb`);
  const model = useMemo(() => {
    const copy = scene.clone(true);
    if (released && part === 'pcie-latch') {
      const latch = copy.getObjectByName('pcie-latch_latch');
      if (latch) latch.rotation.z -= Math.PI / 5;
    }
    if (released && part === 'gpu-bracket') {
      for (const side of ['left', 'right']) {
        const screw = copy.getObjectByName('gpu-bracket_screw_' + side);
        if (screw) {
          screw.rotation.y += Math.PI * 1.5;
          screw.position.y += 0.012;
        }
      }
    }
    return copy;
  }, [scene, part, released]);

  return <group scale={part === 'pcie-latch' ? 22 : 38}>
    <primitive object={model} />
  </group>;
}

export function PcieRetentionScene({ part, released }: { part: PcieRetentionPart; released: boolean }) {
  return <GameCanvas
    aria-label={part === 'pcie-latch' ? 'PCIe x16 插槽卡扣示意' : '显卡挡板螺丝示意'}
    dpr={1}
    frameloop="demand"
    gl={{ antialias: false, powerPreference: 'low-power' }}
    camera={{ fov: 39, position: [0.55, 1.35, 3.6] }}
  >
    <color attach="background" args={['#101e24']} />
    <ambientLight intensity={1.8} />
    <directionalLight position={[2, 4, 3]} intensity={2.4} />
    <directionalLight position={[-2, 2, -3]} intensity={1.3} />
    <Suspense fallback={null}>
      <RetentionModel part={part} released={released} />
    </Suspense>
  </GameCanvas>;
}
