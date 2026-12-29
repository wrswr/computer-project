import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { DefenseLane, DefenseNode } from '../simulation/tower-defense';
import { defenseLanes } from '../simulation/tower-defense';

export type DefenseActionCue = { id: number; slot: number; kind: 'deploy' | 'upgrade' | 'replace' | 'cancel' };
const slots = [-4.4, 0, 4.4];
const routeZ: Record<DefenseLane, number> = { memory: -0.1, storage: 0.05, cpu: 0.2, gpu: 0.35, cooling: 0.5, psu: 0.2 };
const colors: Record<DefenseLane, string> = { memory: '#5de0c5', storage: '#ffd369', cpu: '#ff9b61', gpu: '#a194ff', cooling: '#71dbff', psu: '#ff7887' };
const cueColors: Record<DefenseActionCue['kind'], string> = { deploy: '#75f4ca', upgrade: '#ffe39a', replace: '#b5a1ff', cancel: '#b7c4c5' };

export function useDefenseReducedMotion() {
  const [reduced, setReduced] = useState(() => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReduced(preference.matches);
    sync();
    preference.addEventListener('change', sync);
    return () => preference.removeEventListener('change', sync);
  }, []);
  return reduced;
}

export function DefenseFeedback({ nodes, loads, residual, engaged, cue, reduced }: {
  nodes: Array<Pick<DefenseNode, 'lane'> | null>; loads: Partial<Record<DefenseLane, number>>;
  residual: Partial<Record<DefenseLane, number>>; engaged: boolean; cue?: DefenseActionCue | null; reduced: boolean;
}) {
  const invalidate = useThree((state) => state.invalidate);
  const onDemand = useThree((state) => state.frameloop === 'demand');
  const cueRing = useRef<THREE.Group>(null);
  const hits = useRef<Array<THREE.Group | null>>([]);
  const lastCue = useRef<number | undefined>(undefined);
  const cueStart = useRef(0);
  const waveStart = useRef<number | null>(null);
  const impacts = useMemo(() => defenseLanes.flatMap((lane, laneIndex) => {
    const total = loads[lane] ?? 0;
    const leaked = residual[lane] ?? 0;
    const slot = nodes.findIndex((node) => node?.lane === lane);
    const result: Array<{ position: [number, number, number]; color: string; delay: number }> = [];
    if (slot >= 0 && total > leaked) result.push({ position: [slots[slot], 0.48, routeZ[lane]], color: colors[lane], delay: 0.22 + laneIndex * 0.12 });
    if (leaked > 0) result.push({ position: [7.2, 0.65, -1.35], color: '#ff675c', delay: 0.9 + laneIndex * 0.075 });
    return result;
  }), [nodes, loads, residual]);
  useEffect(() => { invalidate(); }, [cue, engaged, reduced, impacts, invalidate]);
  useFrame(({ clock }) => {
    const now = clock.elapsedTime;
    if (cue?.id !== lastCue.current) { lastCue.current = cue?.id; cueStart.current = now; }
    if (!engaged) waveStart.current = null;
    else if (waveStart.current === null) waveStart.current = now;
    const cueProgress = cue ? Math.min(1, (now - cueStart.current) / 0.65) : 1;
    if (cueRing.current) {
      cueRing.current.visible = Boolean(cue) && (reduced || cueProgress < 1);
      cueRing.current.scale.setScalar(reduced ? 1 : 0.85 + cueProgress * 0.45);
    }
    let moving = Boolean(cue) && cueProgress < 1;
    impacts.forEach((impact, index) => {
      const group = hits.current[index];
      if (!group) return;
      const progress = waveStart.current === null ? -1 : (now - waveStart.current - impact.delay) / 0.48;
      group.visible = engaged && (reduced || (progress >= 0 && progress < 1));
      group.scale.setScalar(reduced ? 1 : 0.65 + Math.max(0, Math.min(1, progress)) * 0.7);
      if (engaged && progress < 1) moving = true;
    });
    if (onDemand && !reduced && moving) invalidate();
  });
  return <group>
    {cue && <group ref={cueRing} position={[slots[cue.slot], 0.18, 1.25]} visible={false}>
      <mesh rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[0.94, 1.01, 12]} /><meshBasicMaterial color={cueColors[cue.kind]} toneMapped={false} depthWrite={false} /></mesh>
    </group>}
    {engaged && impacts.map((impact, index) => <group key={index} ref={(group) => { hits.current[index] = group; }} position={impact.position} visible={false}>
      <mesh rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[0.18, 0.24, 10]} /><meshBasicMaterial color={impact.color} toneMapped={false} depthWrite={false} /></mesh>
      {!reduced && <mesh position={[0, 0.14, 0]}><octahedronGeometry args={[0.09, 0]} /><meshBasicMaterial color={impact.color} toneMapped={false} /></mesh>}
    </group>)}
  </group>;
}
