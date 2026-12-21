import { Suspense, useMemo } from 'react';
import { useLoader } from '@react-three/fiber';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GameCanvas } from './GameCanvas';

export type M2HeatsinkPose = 'installed' | 'unscrewed' | 'lifted' | 'new-pad' | 'peeled' | 'seated';

function HeatsinkModel({ pose }: { pose: M2HeatsinkPose }) {
  const { scene } = useLoader(GLTFLoader, `${import.meta.env.BASE_URL}hardware-studio/m2-heatsink.glb`);
  const model = useMemo(() => {
    const copy = scene.clone(true);
    const lid = copy.getObjectByName('m2_heatsink');
    const film = copy.getObjectByName('m2_protective_film');
    const raised = pose === 'lifted' || pose === 'new-pad' || pose === 'peeled';
    if (lid && raised) {
      lid.position.y += 0.015;
      lid.rotation.z -= 0.38;
    }
    if (film) film.visible = pose === 'new-pad';
    if (pose !== 'installed') {
      for (const end of ['front', 'tail']) {
        const screw = copy.getObjectByName('m2_screw_' + end);
        if (screw) {
          screw.position.y += 0.009;
          screw.rotation.y += Math.PI * 1.5;
        }
      }
    }
    return copy;
  }, [scene, pose]);

  return <group scale={23} rotation={[0, Math.PI / 2, 0]} position={[0, -0.28, 0]}>
    <primitive object={model} />
  </group>;
}

export function M2HeatsinkScene({ pose }: { pose: M2HeatsinkPose }) {
  return <GameCanvas
    aria-label="M.2 散热片、导热垫与固定螺丝的局部结构"
    dpr={1}
    frameloop="demand"
    gl={{ antialias: false, powerPreference: 'low-power' }}
    camera={{ fov: 38, position: [0.5, 1.65, 3.4] }}
  >
    <color attach="background" args={['#101e24']} />
    <ambientLight intensity={1.8} />
    <directionalLight position={[2, 4, 3]} intensity={2.4} />
    <directionalLight position={[-2, 2, -3]} intensity={1.3} />
    <Suspense fallback={null}>
      <HeatsinkModel pose={pose} />
    </Suspense>
  </GameCanvas>;
}
