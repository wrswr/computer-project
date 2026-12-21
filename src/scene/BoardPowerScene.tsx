import { Suspense, useMemo } from 'react';
import { useLoader } from '@react-three/fiber';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GameCanvas } from './GameCanvas';

export type BoardPowerConnector = 'atx24' | 'eps8';
export type GpuPowerConnectorExample = 'gpu-pcie-6plus2' | 'gpu-12v-2x6';
type PowerConnector = BoardPowerConnector | GpuPowerConnectorExample;
export type BoardPowerPose = 'seated' | 'released' | 'removed';

const connectorDisplay: Record<PowerConnector, { label: string; scale: number }> = {
  atx24: { label: 'ATX 24 针插头模型', scale: 33 },
  eps8: { label: 'EPS 4+4 针插头模型', scale: 40 },
  'gpu-pcie-6plus2': { label: '显卡 PCIe 6+2 针插头模型', scale: 40 },
  'gpu-12v-2x6': { label: '显卡 12V-2×6 插头模型', scale: 36 },
};

function ConnectorModel({ connector, pose }: { connector: PowerConnector; pose: BoardPowerPose }) {
  const { scene } = useLoader(GLTFLoader, `${import.meta.env.BASE_URL}hardware-studio/${connector}.glb`);
  const model = useMemo(() => {
    const copy = scene.clone(true);
    for (const name of ['main', 'aux']) {
      const latch = copy.getObjectByName(`latch_${name}`);
      if (latch && pose === 'released') latch.rotation.x -= Math.PI / 18;
      const plug = copy.getObjectByName(`plug_${name}`);
      if (plug && pose === 'removed') {
        plug.position.y += 0.016;
        if (connector === 'eps8' || connector === 'gpu-pcie-6plus2') {
          plug.position.x += name === 'main' ? -0.004 : 0.004;
        }
      }
    }
    return copy;
  }, [connector, pose, scene]);

  return <group scale={connectorDisplay[connector].scale} position={[0, -0.55, 0]}>
    <primitive object={model} />
  </group>;
}

export function BoardPowerScene({ connector, pose }: { connector: PowerConnector; pose: BoardPowerPose }) {
  return <GameCanvas
    aria-label={connectorDisplay[connector].label}
    frameloop="demand"
    dpr={1}
    gl={{ antialias: false, powerPreference: 'low-power' }}
    camera={{ fov: 37, position: [0.7, 1.6, 3.2] }}
  >
    <color attach="background" args={['#101e24']} />
    <ambientLight intensity={1.9} />
    <directionalLight intensity={2.4} position={[2, 4, 3]} />
    <directionalLight intensity={1.3} position={[-2, 2, -3]} />
    <Suspense fallback={null}>
      <ConnectorModel connector={connector} pose={pose} />
    </Suspense>
  </GameCanvas>;
}
