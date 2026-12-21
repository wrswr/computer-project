import { Suspense, useMemo } from 'react';
import { useLoader } from '@react-three/fiber';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GameCanvas } from './GameCanvas';

export type FanWiringPart = 'pwm4' | 'cable-clip';
export type FanWiringPose = 'closed' | 'open' | 'route';

function WiringModel({ part, pose }: { part: FanWiringPart; pose: FanWiringPose }) {
  const { scene } = useLoader(GLTFLoader, `${import.meta.env.BASE_URL}hardware-studio/${part}.glb`);
  const model = useMemo(() => {
    const copy = scene.clone(true);
    if (part === 'pwm4' && pose !== 'closed') {
      const plug = copy.getObjectByName('pwm4_plug');
      if (plug) plug.position.y += 0.006;
    }
    if (part === 'cable-clip' && pose !== 'closed') {
      const lid = copy.getObjectByName('cable-clip_lid');
      const cable = copy.getObjectByName('cable-clip_cable_route');
      if (lid) lid.rotation.z += 70 * Math.PI / 180;
      if (cable && pose === 'open') cable.position.y += 0.005;
    }
    return copy;
  }, [scene, part, pose]);

  return <group scale={part === 'pwm4' ? 65 : 58} position={[0, -0.3, 0]}>
    <primitive object={model} />
  </group>;
}

export function FanWiringScene({ part, pose }: { part: FanWiringPart; pose: FanWiringPose }) {
  return <GameCanvas
    aria-label={part === 'pwm4' ? 'PWM 四针风扇接口' : '可开合线束固定夹'}
    dpr={1}
    frameloop="demand"
    gl={{ antialias: false, powerPreference: 'low-power' }}
    camera={{ fov: 38, position: [0.7, 1.7, 3.5] }}
  >
    <color attach="background" args={['#101e24']} />
    <ambientLight intensity={1.8} />
    <directionalLight position={[2, 4, 3]} intensity={2.4} />
    <directionalLight position={[-2, 2, -3]} intensity={1.3} />
    <Suspense fallback={null}>
      <WiringModel part={part} pose={pose} />
    </Suspense>
  </GameCanvas>;
}
