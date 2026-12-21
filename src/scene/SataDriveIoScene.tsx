import { Suspense, useMemo } from 'react';
import { useLoader } from '@react-three/fiber';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GameCanvas } from './GameCanvas';

function DriveModel({ dataSeparated, powerSeparated }: { dataSeparated: boolean; powerSeparated: boolean }) {
  const { scene } = useLoader(GLTFLoader, `${import.meta.env.BASE_URL}hardware-studio/sata-drive-io.glb`);
  const model = useMemo(() => {
    const copy = scene.clone(true);
    if (dataSeparated) {
      const plug = copy.getObjectByName('sata_data_plug');
      if (plug) plug.position.y += 0.021;
    }
    if (powerSeparated) {
      const plug = copy.getObjectByName('sata_power_plug');
      if (plug) plug.position.y += 0.021;
    }
    return copy;
  }, [scene, dataSeparated, powerSeparated]);

  return <group scale={17} position={[0, 0.58, 0]}>
    <primitive object={model} />
  </group>;
}

export function SataDriveIoScene({ dataSeparated, powerSeparated }: { dataSeparated: boolean; powerSeparated: boolean }) {
  return <GameCanvas
    aria-label="SATA SSD、七针数据接口与十五针供电接口"
    dpr={1}
    frameloop="demand"
    gl={{ antialias: false, powerPreference: 'low-power' }}
    camera={{ fov: 39, position: [0.5, 1.2, 3.8] }}
  >
    <color attach="background" args={['#101e24']} />
    <ambientLight intensity={1.8} />
    <directionalLight position={[2, 4, 3]} intensity={2.4} />
    <directionalLight position={[-2, 2, -3]} intensity={1.3} />
    <Suspense fallback={null}>
      <DriveModel dataSeparated={dataSeparated} powerSeparated={powerSeparated} />
    </Suspense>
  </GameCanvas>;
}
