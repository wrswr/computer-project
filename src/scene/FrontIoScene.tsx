import { Suspense } from 'react';
import { useLoader } from '@react-three/fiber';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GameCanvas } from './GameCanvas';

function FrontIoModel({ rear }: { rear: boolean }) {
  const { scene } = useLoader(GLTFLoader, `${import.meta.env.BASE_URL}hardware-studio/front-io.glb`);
  return <group rotation={[0, rear ? Math.PI : 0, 0]} scale={18}>
    <primitive object={scene} />
  </group>;
}

export function FrontIoScene({ rear }: { rear: boolean }) {
  return <GameCanvas
    aria-label={rear ? '前置接口模块背面' : '前置接口模块正面'}
    dpr={1}
    frameloop="demand"
    gl={{ antialias: false, powerPreference: 'low-power' }}
    camera={{ fov: 36, position: [0.15, 1.15, 2.7] }}
  >
    <color attach="background" args={['#101e24']} />
    <ambientLight intensity={1.6} />
    <directionalLight position={[2, 4, 3]} intensity={2.4} />
    <directionalLight position={[-2, 2, -3]} intensity={1.2} />
    <Suspense fallback={null}>
      <FrontIoModel rear={rear} />
    </Suspense>
  </GameCanvas>;
}
