import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';

type Strip = { a: [number, number]; b: [number, number]; y: number; width: number; height: number };
type Block = { position: [number, number, number]; scale: [number, number, number] };

function Strips({ strips, color, metalness }: { strips: Strip[]; color: string; metalness: number }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    if (!ref.current) return;
    const transform = new THREE.Object3D();
    strips.forEach(({ a, b, y, width, height }, index) => {
      const dx = b[0] - a[0], dz = b[1] - a[1];
      transform.position.set((a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2);
      transform.rotation.y = -Math.atan2(dz, dx);
      transform.scale.set(Math.hypot(dx, dz), height, width);
      transform.updateMatrix();
      ref.current?.setMatrixAt(index, transform.matrix);
    });
    ref.current.instanceMatrix.needsUpdate = true;
  }, [strips]);
  return <instancedMesh ref={ref} args={[undefined, undefined, strips.length]}><boxGeometry /><meshStandardMaterial color={color} metalness={metalness} roughness={0.48} /></instancedMesh>;
}

function Blocks({ blocks, color }: { blocks: Block[]; color: string }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    if (!ref.current) return;
    const transform = new THREE.Object3D();
    blocks.forEach(({ position, scale }, index) => {
      transform.position.set(...position);
      transform.scale.set(...scale);
      transform.updateMatrix();
      ref.current?.setMatrixAt(index, transform.matrix);
    });
    ref.current.instanceMatrix.needsUpdate = true;
  }, [blocks]);
  return <instancedMesh ref={ref} args={[undefined, undefined, blocks.length]}><boxGeometry /><meshStandardMaterial color={color} roughness={0.52} metalness={0.3} /></instancedMesh>;
}

export function MotherboardTerrain({ outline, highDetail }: { outline: THREE.Shape; highDetail: boolean }) {
  const layers = useMemo(() => {
    const points = outline.getPoints().map(p => [p.x, -p.y] as [number, number]);
    return [-0.09, 0.02, 0.14, 0.25].flatMap(y => points.slice(1).map((b, i) => ({
      a: points[i], b, y, width: 0.015, height: 0.018,
    })));
  }, [outline]);
  const traces = useMemo(() => {
    const paths: Array<Array<[number, number]>> = [
      [[-0.68, -0.19], [-0.41, -0.19], [-0.28, -0.06], [0.02, -0.06]],
      [[-0.63, -0.25], [-0.4, -0.25], [-0.25, -0.1], [0.04, -0.1]],
      [[0.12, 0.02], [0.36, 0.02], [0.48, 0.15], [0.67, 0.15]],
      [[0.13, 0.07], [0.33, 0.07], [0.46, 0.21], [0.62, 0.21]],
      [[-0.47, 0.38], [-0.22, 0.38], [-0.08, 0.51], [0.28, 0.51]],
      [[-0.46, 0.43], [-0.24, 0.43], [-0.1, 0.56], [0.22, 0.56]],
    ];
    return paths.flatMap(path => path.slice(1).map((b, i) => ({ a: path[i], b, y: 0.334, width: 0.012, height: 0.008 })));
  }, []);
  const pads = useMemo<Block[]>(() => Array.from({ length: 6 }, (_, i) => ({ position: [-0.59 + i * 0.09, 0.345, -0.34], scale: [0.045, 0.018, 0.045] })), []);
  const chips = useMemo<Block[]>(() => [
    { position: [0.48, 0.38, -0.25], scale: [0.16, 0.09, 0.15] },
    { position: [-0.48, 0.38, 0.13], scale: [0.12, 0.09, 0.13] },
  ], []);
  return <group>
    {highDetail && <><Strips strips={layers} color="#a17843" metalness={0.55} /><Strips strips={traces} color="#619b78" metalness={0.32} /><Blocks blocks={pads} color="#c9a562" /><Blocks blocks={chips} color="#27383a" /></>}
    {!highDetail && <Strips strips={layers.slice(0, layers.length / 4)} color="#927343" metalness={0.4} />}
  </group>;
}
