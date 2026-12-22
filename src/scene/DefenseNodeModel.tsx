import { useLayoutEffect, useRef } from 'react';
import * as THREE from 'three';
import type { DefenseLane } from '../simulation/tower-defense';

function CoreArray({ color, count = 9, width = 0.42, y = 0.64 }: { color: string; count?: number; width?: number; y?: number }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    if (!mesh.current) return;
    const transform = new THREE.Object3D();
    const columns = Math.ceil(Math.sqrt(count));
    const rows = Math.ceil(count / columns);
    for (let index = 0; index < count; index += 1) {
      const column = index % columns;
      const row = Math.floor(index / columns);
      transform.position.set(
        (column - (columns - 1) / 2) * (width / Math.max(1, columns - 1)),
        y + (index % 2) * 0.018,
        (row - (rows - 1) / 2) * 0.11,
      );
      transform.rotation.set(0, 0, 0);
      transform.scale.set(0.055, 0.038, 0.055);
      transform.updateMatrix();
      mesh.current.setMatrixAt(index, transform.matrix);
    }
    mesh.current.instanceMatrix.needsUpdate = true;
  }, [count, width, y]);
  return <instancedMesh ref={mesh} args={[undefined, undefined, count]} castShadow>
    <boxGeometry />
    <meshStandardMaterial color={color} metalness={0.62} roughness={0.3} />
  </instancedMesh>;
}

function MemoryArray({ color, height, simple }: { color: string; height: number; simple: boolean }) {
  const moduleHeight = height * 0.76;
  return <group>
    {[-1, 0, 1].map((column) => <group key={column} position={[column * 0.21, 0, 0]}>
      <mesh position={[0, moduleHeight * 0.5, 0]} castShadow>
        <boxGeometry args={[0.145, moduleHeight, 0.24]} />
        <meshStandardMaterial color={color} metalness={0.4} roughness={0.38} />
      </mesh>
      {!simple && <>
        <mesh position={[0, moduleHeight * 0.53, 0.126]}>
          <boxGeometry args={[0.116, moduleHeight * 0.6, 0.012]} />
          <meshStandardMaterial color="#20383d" metalness={0.3} roughness={0.52} />
        </mesh>
        {[-1, 0, 1].map(row => <mesh key={row} position={[0, moduleHeight * (0.53 + row * 0.17), 0.135]}>
          <boxGeometry args={[0.078, 0.055, 0.012]} />
          <meshStandardMaterial color="#90aaa1" metalness={0.7} roughness={0.34} />
        </mesh>)}
      </>}
      <mesh position={[0, 0.025, 0.127]}>
        <boxGeometry args={[0.098, 0.035, 0.018]} />
        <meshStandardMaterial color="#d7b76f" metalness={0.72} roughness={0.28} />
      </mesh>
      {!simple && <mesh position={[0, moduleHeight * 0.88, 0.018]}>
        <boxGeometry args={[0.105, 0.022, 0.27]} />
        <meshStandardMaterial color="#d0d6c3" metalness={0.78} roughness={0.27} />
      </mesh>}
    </group>)}
  </group>;
}

function StorageQueue({ color, height, simple }: { color: string; height: number; simple: boolean }) {
  const layers = simple ? [0] : [0, 1, 2];
  return <group>
    <mesh position={[0, height * 0.38, 0]} castShadow>
      <boxGeometry args={[0.68, height * 0.62, 0.55]} />
      <meshStandardMaterial color="#263b42" metalness={0.58} roughness={0.38} />
    </mesh>
    {layers.map((layer) => <group key={layer} position={[0, height * (0.24 + layer * 0.23), 0.03]}>
      <mesh>
        <cylinderGeometry args={[0.24, 0.24, 0.065, simple ? 12 : 20]} />
        <meshStandardMaterial color={layer % 2 ? '#91a2a2' : color} metalness={0.68} roughness={0.28} />
      </mesh>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.17, 0.012, 4, simple ? 12 : 20]} />
        <meshBasicMaterial color={color} toneMapped={false} />
      </mesh>
      <mesh position={[0, 0, -0.041]}>
        <cylinderGeometry args={[0.035, 0.035, 0.02, 8]} />
        <meshStandardMaterial color="#e3d19c" metalness={0.72} roughness={0.27} />
      </mesh>
    </group>)}
    {!simple && <mesh position={[0, 0.31, 0.29]}>
      <boxGeometry args={[0.45, 0.055, 0.035]} />
      <meshStandardMaterial color="#d7c68c" metalness={0.64} roughness={0.34} />
    </mesh>}
  </group>;
}

function CpuCore({ color, height, simple }: { color: string; height: number; simple: boolean }) {
  return <group>
    <mesh position={[0, 0.12, 0]} castShadow>
      <cylinderGeometry args={[0.43, 0.5, 0.2, simple ? 6 : 10]} />
      <meshStandardMaterial color="#34464b" metalness={0.64} roughness={0.34} />
    </mesh>
    <mesh position={[0, 0.27, 0]} castShadow>
      <boxGeometry args={[0.58, 0.12, 0.58]} />
      <meshStandardMaterial color="#26373d" metalness={0.54} roughness={0.32} />
    </mesh>
    <mesh position={[0, 0.345, 0]}>
      <boxGeometry args={[0.43, 0.035, 0.43]} />
      <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.12} metalness={0.48} roughness={0.26} />
    </mesh>
    {!simple && <CoreArray color="#e7d7aa" count={9} width={0.28} y={0.43} />}
    {!simple && <mesh position={[0, height * 0.88, 0]}>
      <torusGeometry args={[0.3, 0.028, 5, 12]} />
      <meshBasicMaterial color={color} toneMapped={false} />
    </mesh>}
  </group>;
}

function GpuParallel({ color, simple }: { color: string; simple: boolean }) {
  const fans = simple ? [-0.22, 0.22] : [-0.29, 0, 0.29];
  return <group>
    <mesh position={[0, 0.22, 0]} castShadow>
      <boxGeometry args={[0.96, 0.27, 0.59]} />
      <meshStandardMaterial color="#26353d" metalness={0.52} roughness={0.34} />
    </mesh>
    <mesh position={[0, 0.37, 0]}>
      <boxGeometry args={[0.88, 0.045, 0.52]} />
      <meshStandardMaterial color={color} metalness={0.38} roughness={0.34} />
    </mesh>
    {fans.map((x) => <group key={x} position={[x, 0.43, 0]}>
      <mesh><cylinderGeometry args={[0.14, 0.14, 0.055, simple ? 10 : 16]} /><meshStandardMaterial color="#93a2a1" metalness={0.66} roughness={0.25} /></mesh>
      <mesh><torusGeometry args={[0.155, 0.018, 4, simple ? 10 : 16]} /><meshBasicMaterial color={color} toneMapped={false} /></mesh>
      {!simple && <CoreArray color="#b8c7c0" count={5} width={0.17} y={0.025} />}
    </group>)}
    {!simple && <mesh position={[0, 0.2, -0.32]}>
      <boxGeometry args={[0.68, 0.08, 0.035]} />
      <meshStandardMaterial color="#d6c68d" metalness={0.72} roughness={0.3} />
    </mesh>}
  </group>;
}

function CoolingStack({ color, height, simple }: { color: string; height: number; simple: boolean }) {
  const fins = simple ? [-0.17, 0.17] : [-0.23, -0.115, 0, 0.115, 0.23];
  return <group>
    <mesh position={[0, 0.16, 0]} castShadow>
      <boxGeometry args={[0.7, 0.22, 0.58]} />
      <meshStandardMaterial color="#31434a" metalness={0.66} roughness={0.3} />
    </mesh>
    {fins.map((x) => <mesh key={x} position={[x, 0.43, 0]} castShadow>
      <boxGeometry args={[simple ? 0.12 : 0.07, height * 0.56, 0.42]} />
      <meshStandardMaterial color={color} metalness={0.58} roughness={0.29} />
    </mesh>)}
    {!simple && [-0.17, 0, 0.17].map(x => <mesh key={`pipe-${x}`} position={[x, 0.47, 0.23]} rotation={[Math.PI / 2, 0, 0]}>
      <cylinderGeometry args={[0.025, 0.025, 0.38, 8]} />
      <meshStandardMaterial color="#e1d3a0" metalness={0.8} roughness={0.24} />
    </mesh>)}
    <mesh position={[0, height * 0.9, 0]}>
      <cylinderGeometry args={[0.2, 0.2, 0.055, simple ? 8 : 12]} />
      <meshBasicMaterial color="#d9fbff" toneMapped={false} />
    </mesh>
  </group>;
}

function PowerSupply({ color, height, simple }: { color: string; height: number; simple: boolean }) {
  return <group>
    <mesh position={[0, height * 0.45, 0]} castShadow>
      <boxGeometry args={[0.62, height * 0.78, 0.58]} />
      <meshStandardMaterial color="#35464a" metalness={0.46} roughness={0.38} />
    </mesh>
    <mesh position={[0, height * 0.47, 0.3]} rotation={[Math.PI / 2, 0, 0]}>
      <cylinderGeometry args={[0.2, 0.2, 0.035, simple ? 10 : 16]} />
      <meshStandardMaterial color="#b8c1b4" metalness={0.64} roughness={0.3} />
    </mesh>
    <mesh position={[0, height * 0.47, 0.323]} rotation={[Math.PI / 2, 0, 0]}>
      <torusGeometry args={[0.2, 0.015, 4, simple ? 10 : 16]} />
      <meshBasicMaterial color={color} toneMapped={false} />
    </mesh>
    {!simple && <>
      {[-0.22, 0, 0.22].map((x) => <mesh key={x} position={[x, height * 0.47, 0.324]}>
        <boxGeometry args={[0.018, 0.34, 0.018]} />
        <meshStandardMaterial color="#667a78" metalness={0.58} roughness={0.36} />
      </mesh>)}
      {[-0.21, 0.21].map((x) => <mesh key={`port-${x}`} position={[x, height * 0.16, -0.27]}>
        <boxGeometry args={[0.13, 0.08, 0.035]} />
        <meshStandardMaterial color="#d5c28a" metalness={0.7} roughness={0.28} />
      </mesh>)}
    </>}
  </group>;
}

export function DefenseNodeModel({ lane, color, height, simple = false }: {
  lane: DefenseLane; color: string; height: number; simple?: boolean;
}) {
  if (lane === 'memory') return <MemoryArray color={color} height={height} simple={simple} />;
  if (lane === 'storage') return <StorageQueue color={color} height={height} simple={simple} />;
  if (lane === 'cpu') return <CpuCore color={color} height={height} simple={simple} />;
  if (lane === 'gpu') return <GpuParallel color={color} simple={simple} />;
  if (lane === 'cooling') return <CoolingStack color={color} height={height} simple={simple} />;
  return <PowerSupply color={color} height={height} simple={simple} />;
}
