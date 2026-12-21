import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useLoader } from '@react-three/fiber';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export default function DefenseLeviathan({ attacking }: { attacking: boolean }) {
  const gltf = useLoader(GLTFLoader, '/art/pcw-glitch-leviathan.glb');
  const model = useMemo(() => gltf.scene.clone(true), [gltf.scene]);
  const group = useRef<THREE.Group>(null);
  const fan = useMemo(() => model.getObjectByName('Leviathan_CoreFan'), [model]);
  const reduceMotion = useRef(false);
  const position = useMemo(() => new THREE.Vector3(-4.55, 1.5, -2.5), []);
  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => { reduceMotion.current = preference.matches; };
    sync();
    preference.addEventListener('change', sync);
    return () => preference.removeEventListener('change', sync);
  }, []);
  useFrame(({ clock }, delta) => {
    const root = group.current;
    if (!root) return;
    const motion = reduceMotion.current ? 0 : 1;
    const lunge = attacking && motion ? Math.max(0, Math.sin(clock.elapsedTime * 4.6)) : 0;
    const target = position.clone().add(new THREE.Vector3(lunge * 1.02, Math.sin(clock.elapsedTime * 1.8) * 0.09 * motion - lunge * 0.12, 0));
    root.position.lerp(target, 1 - Math.exp(-delta * 5.5));
    root.rotation.z = Math.sin(clock.elapsedTime * 1.2) * 0.035 * motion - lunge * 0.07;
    // oxlint-disable-next-line react/immutability -- animate this imported GLTF node in the R3F frame loop.
    if (fan instanceof THREE.Object3D) fan.rotation.z = clock.elapsedTime * (motion ? (attacking ? 13 : 4) : 0);
  });
  return <group ref={group} position={position} scale={1.72}>
    <primitive object={model} dispose={null} />
  </group>;
}
