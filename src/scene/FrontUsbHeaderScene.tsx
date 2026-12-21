import { Suspense, useMemo } from 'react';
import { useLoader } from '@react-three/fiber';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GameCanvas } from './GameCanvas';

export type FrontUsbHeaderKind = 'usb3-header' | 'type-e';

const models = {
  'usb3-header': { plug: 'usb3_plug', scale: 61, offset: 0.011, label: '前置 USB 19 针主板端连接器和线端插头' },
  'type-e': { plug: 'type_e_plug', scale: 82, offset: 0.009, label: '前置 USB-C Type-E 主板端连接器和线端插头' },
} as const;

function HeaderModel({ kind, separated }: { kind: FrontUsbHeaderKind; separated: boolean }) {
  const { scene } = useLoader(GLTFLoader, `${import.meta.env.BASE_URL}hardware-studio/${kind}.glb`);
  const descriptor = models[kind];
  const model = useMemo(() => {
    const copy = scene.clone(true);
    if (separated) {
      const plug = copy.getObjectByName(descriptor.plug);
      if (plug) {
        plug.position.y += descriptor.offset;
      }
    }
    return copy;
  }, [scene, separated, descriptor]);
  return <group scale={descriptor.scale} position={[0, -0.47, 0]}>
    <primitive object={model} />
  </group>;
}

export function FrontUsbHeaderScene({ kind, separated }: { kind: FrontUsbHeaderKind; separated: boolean }) {
  return <GameCanvas
    aria-label={models[kind].label}
    dpr={1}
    frameloop="demand"
    gl={{ antialias: false, powerPreference: 'low-power' }}
    camera={{ fov: 40, position: [0.65, 1.7, 3.8] }}
  >
    <color attach="background" args={['#101e24']} />
    <ambientLight intensity={1.8} />
    <directionalLight position={[2, 4, 3]} intensity={2.4} />
    <directionalLight position={[-2, 2, -3]} intensity={1.3} />
    <Suspense fallback={null}>
      <HeaderModel key={kind} kind={kind} separated={separated} />
    </Suspense>
  </GameCanvas>;
}
