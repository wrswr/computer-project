import { Suspense, useMemo } from 'react';
import { useLoader } from '@react-three/fiber';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GameCanvas } from './GameCanvas';

export type DimmStep = 'open' | 'align' | 'seat' | 'lock';

function DimmSlotModel({ step }: { step: DimmStep }) {
  const { scene } = useLoader(GLTFLoader, `${import.meta.env.BASE_URL}hardware-studio/dimm-slot.glb`);
  const pose = useMemo(() => {
    const model = scene.clone(true);
    const left = model.getObjectByName('latch_left');
    const right = model.getObjectByName('latch_right');
    const dimm = model.getObjectByName('reference_dimm');
    const latchAngle = step === 'lock' ? 0 : 33 * Math.PI / 180;
    if (left) left.rotation.z += latchAngle;
    if (right) right.rotation.z -= latchAngle;
    if (dimm) {
      dimm.visible = step !== 'open';
      if (step === 'align') dimm.position.y += 0.024;
    }
    return model;
  }, [scene, step]);

  return <group scale={12} position={[0, -0.22, 0]}>
    <primitive object={pose} />
  </group>;
}

export function DimmSlotScene({ step }: { step: DimmStep }) {
  return <GameCanvas
    aria-label="DDR5 插槽与内存条安装示意"
    dpr={1}
    frameloop="demand"
    gl={{ antialias: false, powerPreference: 'low-power' }}
    camera={{ fov: 37, position: [0, 1.05, 3.1] }}
  >
    <color attach="background" args={['#101e24']} />
    <ambientLight intensity={1.6} />
    <directionalLight position={[2, 4, 3]} intensity={2.4} />
    <directionalLight position={[-2, 2, -3]} intensity={1.2} />
    <Suspense fallback={null}>
      <DimmSlotModel step={step} />
    </Suspense>
  </GameCanvas>;
}
