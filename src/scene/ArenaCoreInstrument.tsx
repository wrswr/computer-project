import { useLayoutEffect, useRef } from 'react';
import * as THREE from 'three';

function CoolingSlots({ simple }: { simple: boolean }) {
  const count = simple ? 4 : 8;
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    if (!ref.current) return;
    const transform = new THREE.Object3D();
    for (let index = 0; index < count; index += 1) {
      const x = (index - (count - 1) / 2) * 0.105;
      transform.position.set(x, 0.115, 0.355);
      transform.rotation.set(0, 0, -0.22);
      transform.scale.set(0.055, 0.012, 0.045);
      transform.updateMatrix();
      ref.current.setMatrixAt(index, transform.matrix);
    }
    ref.current.instanceMatrix.needsUpdate = true;
  }, [count]);
  return <instancedMesh ref={ref} args={[undefined, undefined, count]}>
    <boxGeometry />
    <meshStandardMaterial color="#101d23" metalness={0.28} roughness={0.58} />
  </instancedMesh>;
}

export function ArenaCoreInstrument({ statusColor, simple }: { statusColor: string; simple: boolean }) {
  return <group>
    {/* The existing center stage remains the instrument's broad click-safe footprint. */}
    <mesh position={[0, 0.11, 0]} castShadow>
      <cylinderGeometry args={[1.02, 1.2, 0.32, simple ? 8 : 12]} />
      <meshStandardMaterial color="#273b43" metalness={0.66} roughness={0.34} />
    </mesh>
    <mesh position={[0, 0.28, 0]}>
      <cylinderGeometry args={[0.91, 0.98, 0.055, simple ? 8 : 12]} />
      <meshStandardMaterial color="#526d72" metalness={0.73} roughness={0.28} />
    </mesh>
    <mesh position={[0, 0.317, 0]}>
      <torusGeometry args={[0.83, 0.024, 4, simple ? 12 : 24]} />
      <meshBasicMaterial color={statusColor} toneMapped={false} />
    </mesh>
    {!simple && <>
      {[-1, 1].map(side => <group key={side} position={[side * 0.64, 0.28, 0]}>
        <mesh><boxGeometry args={[0.27, 0.07, 0.31]} /><meshStandardMaterial color="#172930" metalness={0.62} roughness={0.37} /></mesh>
        <mesh position={[0, 0.045, 0]}><boxGeometry args={[0.15, 0.018, 0.17]} /><meshStandardMaterial color="#b99a67" metalness={0.74} roughness={0.3} /></mesh>
        <mesh position={[0, 0.058, 0]}><boxGeometry args={[0.065, 0.018, 0.07]} /><meshBasicMaterial color="#80e6d8" toneMapped={false} /></mesh>
      </group>)}
      <CoolingSlots simple={simple} />
      <mesh position={[0, 0.33, 0]}>
        <cylinderGeometry args={[0.43, 0.51, 0.08, 8]} />
        <meshStandardMaterial color="#314950" metalness={0.69} roughness={0.3} />
      </mesh>
    </>}
    <mesh position={[0, 0.48, 0]}>
      <cylinderGeometry args={[0.32, 0.37, 0.2, simple ? 8 : 12]} />
      <meshStandardMaterial color="#1b292f" metalness={0.74} roughness={0.25} />
    </mesh>
    <mesh position={[0, 0.59, 0]}>
      <cylinderGeometry args={[0.26, 0.29, 0.045, simple ? 8 : 12]} />
      <meshStandardMaterial color={statusColor} emissive={statusColor} emissiveIntensity={0.26} metalness={0.4} roughness={0.24} />
    </mesh>
    {!simple && <>
      <mesh position={[0, 0.618, 0]}>
        <torusGeometry args={[0.3, 0.018, 4, 20]} />
        <meshBasicMaterial color={statusColor} toneMapped={false} />
      </mesh>
      {[-1, 1].map(side => <mesh key={side} position={[side * 0.36, 0.49, 0]}>
        <sphereGeometry args={[0.035, 8, 6]} />
        <meshBasicMaterial color={side < 0 ? '#6ce7cb' : statusColor} toneMapped={false} />
      </mesh>)}
    </>}
  </group>;
}
