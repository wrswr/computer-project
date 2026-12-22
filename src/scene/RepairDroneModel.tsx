import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

type Detail = { at: [number, number, number]; size: [number, number, number]; turn?: number };

function createRotorBladeGeometry() {
  const geometry = new THREE.BufferGeometry();
  const stations = [
    { radius: 0.036, chord: 0.085, pitch: 0.33, camber: 0.008 },
    { radius: 0.082, chord: 0.079, pitch: 0.27, camber: 0.010 },
    { radius: 0.137, chord: 0.060, pitch: 0.18, camber: 0.008 },
    { radius: 0.17, chord: 0.036, pitch: 0.10, camber: 0.005 },
    { radius: 0.19, chord: 0.012, pitch: 0.07, camber: 0.002 },
  ];
  const positions: number[] = [];
  const indices: number[] = [];

  for (const { radius, chord, pitch, camber } of stations) {
    const half = chord / 2;
    const sectionPoint = (across: number, y: number): [number, number, number] => [
      radius + across * 0.08,
      y + across * Math.sin(pitch),
      across * Math.cos(pitch),
    ];
    const thickness = Math.max(0.0035, chord * 0.12);
    positions.push(
      ...sectionPoint(-half, camber), ...sectionPoint(half, camber),
      ...sectionPoint(-half, -thickness), ...sectionPoint(half, -thickness),
    );
  }

  for (let station = 0; station < stations.length - 1; station += 1) {
    const a = station * 4;
    const b = (station + 1) * 4;
    // Upper and lower cambered faces, then the leading and trailing edges.
    indices.push(a, a + 1, b + 1, a, b + 1, b);
    indices.push(a + 2, b + 2, b + 3, a + 2, b + 3, a + 3);
    indices.push(a, b, b + 2, a, b + 2, a + 2);
    indices.push(a + 1, a + 3, b + 3, a + 1, b + 3, b + 1);
  }
  indices.push(0, 2, 3, 0, 3, 1);
  const tip = (stations.length - 1) * 4;
  indices.push(tip, tip + 1, tip + 3, tip, tip + 3, tip + 2);

  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function DetailBatch({ items, color, metalness = 0.4 }: { items: Detail[]; color: string; metalness?: number }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    if (!mesh.current) return;
    const transform = new THREE.Object3D();
    items.forEach(({ at, size, turn = 0 }, index) => {
      transform.position.set(...at);
      transform.scale.set(...size);
      transform.rotation.set(0, turn, 0);
      transform.updateMatrix();
      mesh.current!.setMatrixAt(index, transform.matrix);
    });
    mesh.current.instanceMatrix.needsUpdate = true;
  }, [items]);
  return <instancedMesh ref={mesh} args={[undefined, undefined, items.length]} castShadow>
    <boxGeometry /><meshStandardMaterial color={color} metalness={metalness} roughness={0.48} />
  </instancedMesh>;
}

const vents: Detail[] = Array.from({ length: 7 }, (_, i) => ({
  at: [(i - 3) * 0.034, 0.405, -0.065], size: [0.014, 0.009, 0.083],
}));
const fasteners: Detail[] = [-1, 1].flatMap(x => [-1, 1].map(z => ({
  at: [x * 0.137, 0.38, z * 0.105] as [number, number, number],
  size: [0.027, 0.014, 0.027] as [number, number, number],
})));
const wear: Detail[] = Array.from({ length: 13 }, (_, i) => ({
  at: [Math.sin(i * 7.31) * 0.126, 0.408, Math.cos(i * 4.17) * 0.109],
  size: [0.018 + (i % 3) * 0.009, 0.002, 0.004], turn: i * 1.7,
}));

export function RepairDroneModel({ active, color, leftRotor, rightRotor }: {
  active: boolean; color: string;
  leftRotor: RefObject<THREE.Group | null>; rightRotor: RefObject<THREE.Group | null>;
}) {
  const shell = useMemo(() => new RoundedBoxGeometry(0.36, 0.19, 0.3, 2, 0.055), []);
  const lid = useMemo(() => new RoundedBoxGeometry(0.32, 0.075, 0.27, 2, 0.035), []);
  const rotorBlade = useMemo(createRotorBladeGeometry, []);
  useEffect(() => () => { shell.dispose(); lid.dispose(); rotorBlade.dispose(); }, [shell, lid, rotorBlade]);
  return <group>
    <mesh geometry={shell} position={[0, 0.23, 0]} castShadow><meshStandardMaterial color="#b98e46" metalness={0.42} roughness={0.46} /></mesh>
    <mesh geometry={lid} position={[0, 0.365, 0]} castShadow><meshStandardMaterial color="#eed19a" metalness={0.28} roughness={0.43} /></mesh>
    <DetailBatch items={vents} color="#24343b" />
    <DetailBatch items={fasteners} color="#77858a" metalness={0.8} />
    <DetailBatch items={wear} color="#a99b7d" />
    <mesh position={[0, 0.25, 0.147]}><boxGeometry args={[0.29, 0.11, 0.04]} /><meshStandardMaterial color="#263840" metalness={0.55} /></mesh>
    <mesh position={[0, 0.25, 0.177]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.055, 0.055, 0.055, 12]} /><meshStandardMaterial color="#77868a" metalness={0.8} roughness={0.25} /></mesh>
    <mesh position={[0, 0.25, 0.21]}><sphereGeometry args={[0.038, 10, 6]} /><meshStandardMaterial color="#4cacc3" metalness={0.75} roughness={0.12} emissive="#124559" emissiveIntensity={0.5} /></mesh>
    <mesh position={[0, 0.45, -0.1]}><cylinderGeometry args={[0.012, 0.021, 0.12, 6]} /><meshStandardMaterial color="#667578" metalness={0.7} /></mesh>
    <mesh position={[0, 0.516, -0.1]}><sphereGeometry args={[0.027, 8, 5]} /><meshStandardMaterial color="#ffde91" emissive="#d79532" emissiveIntensity={0.55} /></mesh>
    {[-1, 1].map(side => <group key={side}>
      <mesh position={[side * 0.245, 0.265, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.043, 0.053, 0.22, 8]} /><meshStandardMaterial color="#39474c" metalness={0.7} /></mesh>
      <mesh position={[side * 0.16, 0.21, 0.09]}><boxGeometry args={[0.025, 0.035, 0.12]} /><meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.55} /></mesh>
      {active && <>
        <mesh position={[side * 0.37, 0.34, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[0.215, 0.014, 6, 24]} /><meshStandardMaterial color="#647278" metalness={0.68} roughness={0.32} /></mesh>
        <group ref={side < 0 ? leftRotor : rightRotor} position={[side * 0.37, 0.35, 0]}>
          <mesh><cylinderGeometry args={[0.064, 0.072, 0.075, 12]} /><meshStandardMaterial color="#46575b" metalness={0.76} roughness={0.27} /></mesh>
          <mesh position={[0, -0.045, 0]}><cylinderGeometry args={[0.044, 0.058, 0.022, 12]} /><meshStandardMaterial color="#b7a075" metalness={0.74} roughness={0.3} /></mesh>
          <mesh position={[0, 0.043, 0]}><cylinderGeometry args={[0.049, 0.055, 0.018, 12]} /><meshStandardMaterial color="#d4b978" metalness={0.78} roughness={0.24} /></mesh>
          {[0, Math.PI].map(angle => <mesh key={angle} geometry={rotorBlade} rotation={[0, angle + 0.2, 0]} castShadow><meshStandardMaterial color="#53656b" metalness={0.58} roughness={0.34} side={THREE.DoubleSide} /></mesh>)}
        </group>
        <group position={[side * 0.18, 0.17, 0.08]} rotation={[0, 0, side * -0.35]}>
          <mesh position={[0, -0.075, 0]}><cylinderGeometry args={[0.023, 0.031, 0.16, 7]} /><meshStandardMaterial color="#a7b3af" metalness={0.7} /></mesh>
          <mesh position={[0, -0.16, 0.02]} rotation={[0, 0, 0.3]}><torusGeometry args={[0.042, 0.012, 5, 8, Math.PI * 1.45]} /><meshStandardMaterial color="#d39b52" metalness={0.6} /></mesh>
        </group>
      </>}
    </group>)}
    <mesh position={[0, 0.46, 0]}><cylinderGeometry args={[0.014, 0.024, 0.12, 6]} /><meshStandardMaterial color="#7b8584" metalness={0.7} /></mesh>
    <mesh position={[0, 0.53, 0]}><sphereGeometry args={[0.035, 8, 5]} /><meshBasicMaterial color="#fff1a0" /></mesh>
  </group>;
}
