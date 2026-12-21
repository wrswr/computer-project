import { useMemo } from 'react';
import { Pieces, type Piece } from './CoreHardwareLandmarks';

export function StorageThermalPowerLandmark({ world, highDetail }: { world: 'storage' | 'cooling' | 'psu'; highDetail: boolean }) {
  const details = useMemo<Piece[]>(() => {
    if (!highDetail) return [];
    if (world === 'storage') return [-0.2, 0.02, 0.24].map(x => ({ position: [x, 0.2, 0], size: [0.16, 0.06, 0.3] }));
    if (world === 'cooling') return Array.from({ length: 8 }, (_, i) => ({ position: [0, 0.24 + i * 0.05, -0.07], size: [0.65, 0.018, 0.4] }));
    return Array.from({ length: 9 }, (_, i) => ({ position: [-0.32 + i * 0.065, 0.383, 0], size: [0.018, 0.025, 0.48] }));
  }, [world, highDetail]);
  const ports = useMemo<Piece[]>(() => Array.from({ length: highDetail ? 4 : 2 }, (_, i) => ({ position: [-0.27 + i * 0.14, 0.19, 0.305], size: [0.105, 0.13, 0.035] })), [highDetail]);
  return <group>
    {world === 'storage' && <>
      <mesh position={[0, 0.11, 0]}><boxGeometry args={[0.84, 0.1, 0.39]} /><meshStandardMaterial color="#245c49" roughness={0.55} /></mesh>
      {highDetail ? <Pieces pieces={details} color="#26333b" /> : <mesh position={[0, 0.2, 0]}><boxGeometry args={[0.6, 0.08, 0.3]} /><meshStandardMaterial color="#26333b" /></mesh>}
      <mesh position={[-0.39, 0.17, 0]}><cylinderGeometry args={[0.055, 0.055, 0.035, 8]} /><meshStandardMaterial color="#b6c6c5" metalness={0.65} /></mesh>
      <mesh position={[0.39, 0.15, 0]}><boxGeometry args={[0.075, 0.045, 0.3]} /><meshStandardMaterial color="#d7a95d" metalness={0.65} /></mesh>
    </>}
    {world === 'cooling' && <>
      <mesh position={[0, 0.11, 0]}><boxGeometry args={[0.5, 0.12, 0.48]} /><meshStandardMaterial color="#c18b59" metalness={0.65} /></mesh>
      {[-0.2, 0.2].map(x => <mesh key={x} position={[x, 0.36, -0.05]}><cylinderGeometry args={[0.04, 0.04, 0.5, 8]} /><meshStandardMaterial color="#c78352" metalness={0.7} /></mesh>)}
      {highDetail ? <Pieces pieces={details} color="#aebfc2" metalness={0.65} /> : <mesh position={[0, 0.41, -0.07]}><boxGeometry args={[0.65, 0.37, 0.4]} /><meshStandardMaterial color="#aebfc2" metalness={0.65} /></mesh>}
      <mesh position={[0, 0.42, 0.18]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.2, 0.2, 0.06, 12]} /><meshStandardMaterial color="#263842" /></mesh>
      <mesh position={[0, 0.42, 0.22]}><torusGeometry args={[0.17, 0.035, 5, 12]} /><meshStandardMaterial color="#73929b" metalness={0.5} /></mesh>
      {(highDetail ? [0, 1, 2] : [0]).map(i => <mesh key={i} position={[0, 0.42, 0.225]} rotation={[0, 0, i * Math.PI / 3]}><boxGeometry args={[0.28, 0.035, 0.025]} /><meshStandardMaterial color="#627b83" /></mesh>)}
      <mesh position={[0, 0.42, 0.25]}><sphereGeometry args={[0.05, 8, 5]} /><meshStandardMaterial color="#aebfc2" metalness={0.6} /></mesh>
    </>}
    {world === 'psu' && <>
      <mesh position={[0, 0.19, 0]}><boxGeometry args={[0.76, 0.33, 0.6]} /><meshStandardMaterial color="#35424a" metalness={0.52} /></mesh>
      <mesh position={[-0.03, 0.36, 0]}><cylinderGeometry args={[0.23, 0.23, 0.025, 12]} /><meshStandardMaterial color="#18252b" /></mesh>
      {highDetail && <Pieces pieces={details} color="#81949b" metalness={0.55} />}
      <Pieces pieces={ports} color="#15232b" />
    </>}
  </group>;
}
