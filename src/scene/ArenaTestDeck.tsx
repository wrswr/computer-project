import { useMemo } from 'react';
import * as THREE from 'three';

// Match the eight-sided deck footprint at every azimuth.
function deckRadiusScale(angle: number) {
  const sector = Math.PI / 4;
  const offset = ((angle % sector) + sector) % sector - sector / 2;
  return Math.cos(sector / 2) / Math.cos(offset);
}

function FastenerArray({ simple }: { simple: boolean }) {
  const count = simple ? 6 : 12;
  const matrices = useMemo(() => {
    const transform = new THREE.Object3D();
    return Array.from({ length: count }, (_, index) => {
      const angle = (index / count) * Math.PI * 2;
      const radius = 6.16 * deckRadiusScale(angle);
      transform.position.set(Math.cos(angle) * radius, -0.035, Math.sin(angle) * radius);
      transform.rotation.set(0, angle, 0);
      transform.scale.set(0.11, 0.035, 0.11);
      transform.updateMatrix();
      return transform.matrix.clone();
    });
  }, [count]);
  const ref = (mesh: THREE.InstancedMesh | null) => {
    if (!mesh) return;
    matrices.forEach((matrix, index) => mesh.setMatrixAt(index, matrix));
    mesh.instanceMatrix.needsUpdate = true;
  };
  return <instancedMesh ref={ref} args={[undefined, undefined, count]}>
    <cylinderGeometry args={[0.5, 0.5, 1, 6]} />
    <meshStandardMaterial color="#b89a65" metalness={0.78} roughness={0.29} />
  </instancedMesh>;
}

export function ArenaTestDeck({ simple }: { simple: boolean }) {
  return <group>
    {/* Raised edge rails leave every existing target and the central stage clear. */}
    <mesh position={[0, -0.058, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <ringGeometry args={[5.68, 5.82, 8]} />
      <meshStandardMaterial color="#38535c" metalness={0.72} roughness={0.34} />
    </mesh>
    <mesh position={[0, -0.016, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <ringGeometry args={[5.88, 6.01, 8]} />
      <meshStandardMaterial color="#607b7d" metalness={0.66} roughness={0.31} />
    </mesh>
    <mesh position={[0, -0.085, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <ringGeometry args={[6.07, 6.12, 8]} />
      <meshBasicMaterial color="#b78c54" toneMapped={false} />
    </mesh>
    {!simple && <>
      <mesh position={[0, -0.012, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <torusGeometry args={[5.82, 0.025, 4, 8]} />
        <meshStandardMaterial color="#8caaa6" metalness={0.7} roughness={0.27} />
      </mesh>
      <mesh position={[0, 0.035, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <torusGeometry args={[5.68, 0.018, 4, 8]} />
        <meshStandardMaterial color="#334b53" metalness={0.64} roughness={0.38} />
      </mesh>
      <FastenerArray simple={simple} />
      {[0, 1, 2, 3].map(index => {
        const angle = index * Math.PI / 2 + Math.PI / 4;
        const radius = 5.98 * deckRadiusScale(angle);
        return <group key={index} position={[Math.cos(angle) * radius, 0.015, Math.sin(angle) * radius]} rotation={[0, -angle, 0]}>
          <mesh><boxGeometry args={[0.52, 0.09, 0.28]} /><meshStandardMaterial color="#263d46" metalness={0.62} roughness={0.35} /></mesh>
          <mesh position={[0, 0.05, 0]}><boxGeometry args={[0.32, 0.018, 0.12]} /><meshStandardMaterial color="#c0a16a" metalness={0.76} roughness={0.28} /></mesh>
          <mesh position={[0, 0.062, 0.01]}><boxGeometry args={[0.16, 0.018, 0.055]} /><meshBasicMaterial color="#72d8cd" toneMapped={false} /></mesh>
        </group>;
      })}
    </>}
  </group>;
}
