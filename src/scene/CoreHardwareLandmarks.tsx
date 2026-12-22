import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export type Piece = { position: [number, number, number]; size: [number, number, number]; angle?: number };

export function Pieces({ pieces, color, metalness = 0.25 }: { pieces: Piece[]; color: string; metalness?: number }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    if (!mesh.current) return;
    const transform = new THREE.Object3D();
    pieces.forEach(({ position, size, angle = 0 }, index) => {
      transform.position.set(...position);
      transform.scale.set(...size);
      transform.rotation.y = angle;
      transform.updateMatrix();
      mesh.current?.setMatrixAt(index, transform.matrix);
    });
    mesh.current.instanceMatrix.needsUpdate = true;
  }, [pieces]);
  return <instancedMesh ref={mesh} args={[undefined, undefined, pieces.length]}><boxGeometry /><meshStandardMaterial color={color} metalness={metalness} roughness={0.43} /></instancedMesh>;
}

// Teaching-scale AM5-style package with the characteristic cut-outs around the heat spreader.
function ProcessorPackage() {
  const substrate = useMemo(() => new RoundedBoxGeometry(0.59, 0.095, 0.59, 2, 0.018), []);
  const lid = useMemo(() => {
    const outline = new THREE.Shape();
    const points = [
      [-0.21,-0.21],[-0.12,-0.21],[-0.12,-0.16],[0.12,-0.16],[0.12,-0.21],[0.21,-0.21],
      [0.21,-0.12],[0.16,-0.12],[0.16,0.12],[0.21,0.12],[0.21,0.21],[0.12,0.21],
      [0.12,0.16],[-0.12,0.16],[-0.12,0.21],[-0.21,0.21],[-0.21,0.12],[-0.16,0.12],
      [-0.16,-0.12],[-0.21,-0.12],
    ];
    points.forEach(([x, y], i) => i ? outline.lineTo(x, y) : outline.moveTo(x, y));
    outline.closePath();
    const geometry = new THREE.ExtrudeGeometry(outline, {
      depth: 0.055, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 2, steps: 1,
    });
    geometry.rotateX(-Math.PI / 2);
    return geometry;
  }, []);
  const capacitors = useMemo<Piece[]>(() => [-1, 1].flatMap(side =>
    Array.from({ length: 8 }, (_, i) => ({
      position: [side * 0.245, 0.29, -0.19 + i * 0.054] as [number, number, number],
      size: [0.036, 0.025, 0.024] as [number, number, number],
    }))
  ), []);
  const finish = useMemo<Piece[]>(() => Array.from({ length: 12 }, (_, i) => ({
    position: [Math.sin(i * 4.1) * 0.095, 0.347, -0.11 + i * 0.02],
    size: [0.07 + (i % 3) * 0.025, 0.001, 0.002],
  })), []);
  useEffect(() => () => { substrate.dispose(); lid.dispose(); }, [substrate, lid]);
  return <group>
    <mesh geometry={substrate} position={[0, 0.227, 0]} castShadow><meshStandardMaterial color="#315c47" roughness={0.58} metalness={0.18} /></mesh>
    <mesh geometry={lid} position={[0, 0.283, 0]} castShadow><meshStandardMaterial color="#b8c3c5" metalness={0.82} roughness={0.3} /></mesh>
    <Pieces pieces={capacitors} color="#bbaa86" metalness={0.4} />
    <Pieces pieces={finish} color="#a7b4b5" metalness={0.72} />
    <mesh position={[-0.25, 0.282, 0.25]}><boxGeometry args={[0.034, 0.009, 0.034]} /><meshStandardMaterial color="#d4ac60" metalness={0.7} /></mesh>
  </group>;
}

function GraphicsCardLandmark() {
  const shroud = useMemo(() => new RoundedBoxGeometry(0.79, 0.06, 0.46, 2, 0.025), []);
  const fins = useMemo<Piece[]>(() => Array.from({ length: 28 }, (_, i) => ({
    position: [-0.36 + i * 0.027, 0.245, -0.02],
    size: [0.009, 0.1, 0.37],
  })), []);
  const blades = useMemo<Piece[]>(() => [-0.205, 0.205].flatMap(x =>
    Array.from({ length: 7 }, (_, i) => {
      const angle = i * Math.PI * 2 / 7;
      return {
        position: [x + Math.cos(angle) * 0.097, 0.364, Math.sin(angle) * 0.097] as [number, number, number],
        size: [0.112, 0.018, 0.037] as [number, number, number], angle: -angle - 0.45,
      };
    })
  ), []);
  const fingers = useMemo<Piece[]>(() => Array.from({ length: 22 }, (_, i) => ({
    position: [-0.29 + i * 0.026 + (i > 8 ? 0.026 : 0), 0.175, 0.257],
    size: [0.015, 0.018, 0.055],
  })), []);
  useEffect(() => () => shroud.dispose(), [shroud]);
  return <group>
    <mesh position={[0, 0.18, 0]} castShadow><boxGeometry args={[0.79, 0.035, 0.46]} /><meshStandardMaterial color="#285442" roughness={0.58} metalness={0.2} /></mesh>
    <Pieces pieces={fingers} color="#d0a355" metalness={0.75} />
    <Pieces pieces={fins} color="#9da9ad" metalness={0.8} />
    <mesh geometry={shroud} position={[0, 0.31, 0]} castShadow><meshStandardMaterial color="#35434d" metalness={0.57} roughness={0.39} /></mesh>
    {[-0.205, 0.205].map(x => <group key={x} position={[x, 0.345, 0]}>
      <mesh rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[0.164, 0.018, 6, 24]} /><meshStandardMaterial color="#596970" metalness={0.65} roughness={0.34} /></mesh>
      <mesh><cylinderGeometry args={[0.146, 0.146, 0.015, 20]} /><meshStandardMaterial color="#17232b" roughness={0.65} /></mesh>
      <mesh position={[0, 0.028, 0]}><cylinderGeometry args={[0.052, 0.058, 0.035, 12]} /><meshStandardMaterial color="#87979c" metalness={0.7} roughness={0.3} /></mesh>
    </group>)}
    <Pieces pieces={blades} color="#697e85" metalness={0.5} />
    <mesh position={[-0.415, 0.24, 0]} castShadow><boxGeometry args={[0.035, 0.24, 0.52]} /><meshStandardMaterial color="#aab5b8" metalness={0.78} roughness={0.34} /></mesh>
    {[-0.12, 0.04].map(z => <mesh key={z} position={[-0.435, 0.245, z]}><boxGeometry args={[0.018, 0.075, 0.105]} /><meshStandardMaterial color="#253039" metalness={0.4} /></mesh>)}
    <mesh position={[0.31, 0.22, -0.215]}><boxGeometry args={[0.12, 0.07, 0.075]} /><meshStandardMaterial color="#232d32" roughness={0.65} /></mesh>
  </group>;
}

export function CoreHardwareLandmarkBase() {
  return <mesh position={[0, 0.08, 0]}><boxGeometry args={[0.82, 0.12, 0.66]} /><meshStandardMaterial color="#245747" roughness={0.62} metalness={0.2} /></mesh>;
}

export function CoreHardwareLandmark({ world, highDetail, noBase = false }: { world: 'cpu' | 'gpu' | 'memory'; highDetail: boolean; noBase?: boolean }) {
  const contacts = useMemo<Piece[]>(() => {
    if (!highDetail) return [];
    if (world === 'cpu') return [-1, 1].flatMap(side => Array.from({ length: 9 }, (_, i) => ({ position: [-0.24 + i * 0.06, 0.17, side * 0.31], size: [0.032, 0.025, 0.055] } as Piece)));
    if (world === 'memory') return [-0.19, 0.17].flatMap(z => Array.from({ length: 12 }, (_, i) => ({ position: [-0.3 + i * 0.054, 0.19, z], size: [0.027, 0.045, 0.04] } as Piece)));
    return Array.from({ length: 12 }, (_, i) => ({ position: [-0.3 + i * 0.054, 0.13, 0.27], size: [0.028, 0.035, 0.06] }));
  }, [world, highDetail]);
  const memoryChips = useMemo<Piece[]>(() => [-0.18, 0.17].flatMap(z => (highDetail ? [-0.23, -0.08, 0.12, 0.25] : [0]).map(x => ({ position: [x, 0.36, z + 0.04], size: [highDetail ? 0.11 : 0.46, 0.15, 0.035] } as Piece))), [highDetail]);
  return <group>
    {!noBase && <CoreHardwareLandmarkBase />}
    {world === 'cpu' && highDetail && <ProcessorPackage />}
    {world === 'cpu' && !highDetail && <>
      <mesh position={[0, 0.22, 0]}><boxGeometry args={[0.57, 0.12, 0.57]} /><meshStandardMaterial color="#36584c" /></mesh>
      <mesh position={[0, 0.3, 0]}><boxGeometry args={[0.43, 0.08, 0.43]} /><meshStandardMaterial color="#b8c6c7" metalness={0.7} roughness={0.3} /></mesh>
      <mesh position={[-0.16, 0.345, 0.16]}><boxGeometry args={[0.045, 0.012, 0.045]} /><meshBasicMaterial color="#dfb46a" /></mesh>
    </>}
    {world === 'gpu' && highDetail && <GraphicsCardLandmark />}
    {world === 'gpu' && !highDetail && <>
      <mesh position={[0, 0.22, 0]}><boxGeometry args={[0.8, 0.15, 0.48]} /><meshStandardMaterial color="#374750" metalness={0.5} /></mesh>
      {[-0.21, 0.21].map(x => <group key={x} position={[x, 0.3, 0]}>
        <mesh><cylinderGeometry args={[0.17, 0.17, 0.04, 12]} /><meshStandardMaterial color="#18252c" /></mesh>
        <mesh position={[0, 0.04, 0]}><cylinderGeometry args={[0.055, 0.055, 0.045, 8]} /><meshStandardMaterial color="#91a8ae" metalness={0.6} /></mesh>
      </group>)}
    </>}
    {world === 'memory' && <>
      {[-0.18, 0.17].map(z => <group key={z}>
        <mesh position={[0, 0.18, z]}><boxGeometry args={[0.7, 0.07, 0.12]} /><meshStandardMaterial color="#26343b" /></mesh>
        <mesh position={[0, 0.34, z]}><boxGeometry args={[0.63, 0.3, 0.065]} /><meshStandardMaterial color="#348568" /></mesh>
        {[-0.34, 0.34].map(x => <mesh key={x} position={[x, 0.26, z]}><boxGeometry args={[0.05, 0.15, 0.11]} /><meshStandardMaterial color="#c6d8cd" /></mesh>)}
      </group>)}
      <Pieces pieces={memoryChips} color="#202d34" />
    </>}
    {highDetail && <Pieces pieces={contacts} color="#d6a65c" metalness={0.65} />}
  </group>;
}
