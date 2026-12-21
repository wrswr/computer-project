import { Canvas } from '@react-three/fiber';
import { CatmullRomCurve3, Vector3 } from 'three';
import { useMemo } from 'react';
import type { BootEscapeScenario } from '../simulation/boot-escape';

type BootEscapeSceneProps = {
  steps: BootEscapeScenario['steps'];
  activeStepIndex: number;
  selectedStepIndex: number;
  passedStepIds: string[];
  stalledStepIndex: number | null;
  finished: boolean;
  onSelectStep: (index: number) => void;
};

const NODE_POSITIONS: Array<[number, number, number]> = [
  [-2.8, 0, 0.06], [-1.68, 0, -0.12], [-0.56, 0, 0.06], [0.56, 0, -0.12], [1.68, 0, 0.06], [2.8, 0, -0.12],
];

function NodeBeacon({ index, position, color, active, selected, onSelect }: {
  index: number;
  position: [number, number, number];
  color: string;
  active: boolean;
  selected: boolean;
  onSelect: (index: number) => void;
}) {
  return <group position={position} onClick={(event) => { event.stopPropagation(); onSelect(index); }}>
    <mesh position={[0, 0.025, 0]}>
      <cylinderGeometry args={[0.48, 0.58, 0.12, 6]} />
      <meshStandardMaterial color={active ? '#76552f' : '#31565d'} emissive={color} emissiveIntensity={selected ? 0.72 : active ? 0.38 : 0.2} metalness={0.45} roughness={0.34} />
    </mesh>
    <mesh position={[0, 0.2, 0]}>
      <cylinderGeometry args={[0.19, 0.25, 0.25, 6]} />
      <meshStandardMaterial color={color} emissive={color} emissiveIntensity={selected ? 1.7 : active ? 1.18 : 0.82} metalness={0.18} roughness={0.25} />
    </mesh>
    <mesh position={[0, 0.42, 0]}>
      <sphereGeometry args={[0.11, 14, 12]} />
      <meshBasicMaterial color={color} />
    </mesh>
    <mesh position={[0, 0.53, 0]}>
      <cylinderGeometry args={[0.035, 0.035, 0.2, 8]} />
      <meshBasicMaterial color={color} transparent opacity={0.72} />
    </mesh>
    {selected && <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.105, 0]}>
      <torusGeometry args={[0.53, 0.028, 5, 28]} />
      <meshBasicMaterial color={color} />
    </mesh>}
    <mesh position={[0, 0.5, 0]}>
      <cylinderGeometry args={[0.78, 0.78, 1.12, 12]} />
      <meshBasicMaterial transparent opacity={0} colorWrite={false} depthWrite={false} />
    </mesh>
  </group>;
}

function StationWorld({ steps, activeStepIndex, selectedStepIndex, passedStepIds, stalledStepIndex, finished, onSelectStep }: BootEscapeSceneProps) {
  const paths = useMemo(() => {
    const points = NODE_POSITIONS.map(([x, , z]) => new Vector3(x, 0.06, z));
    return points.slice(0, -1).map((point, index) => new CatmullRomCurve3([point, new Vector3((point.x + points[index + 1].x) / 2, 0.09, (point.z + points[index + 1].z) / 2), points[index + 1]]));
  }, []);
  const completedCount = finished ? steps.length : passedStepIds.length;
  return <>
    <color attach="background" args={['#0b171c']} />
    <fog attach="fog" args={['#0b171c', 10, 21]} />
    <ambientLight intensity={1.65} color="#c8e5df" />
    <directionalLight position={[-4, 8, 5]} intensity={1.8} color="#ffd5a0" />
    <pointLight position={[0, 4, -2]} intensity={2.9} color="#34d8d1" distance={11} />
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.22, 0]}>
      <planeGeometry args={[30, 20]} />
      <meshBasicMaterial color="#0e2024" />
    </mesh>
    <mesh position={[0, 0.02, -1.3]}>
      <boxGeometry args={[6.2, 0.16, 0.72]} />
      <meshStandardMaterial color="#4a6257" emissive="#101f1c" emissiveIntensity={0.24} metalness={0.42} roughness={0.48} />
    </mesh>
    <mesh position={[-2.55, 0.65, -1.25]}>
      <boxGeometry args={[1.45, 1.08, 0.86]} />
      <meshStandardMaterial color="#42534d" metalness={0.64} roughness={0.35} />
    </mesh>
    <mesh position={[-2.55, 1.05, -0.79]}>
      <boxGeometry args={[1.18, 0.12, 0.06]} />
      <meshStandardMaterial color="#342b24" emissive={completedCount > 0 ? '#ffbd68' : '#482e1e'} emissiveIntensity={completedCount > 0 ? 1.15 : 0.12} />
    </mesh>
    {Array.from({ length: 5 }, (_, i) => <mesh key={'cooling-fin-' + i} position={[-3.12 + i * 0.28, 1.38, -1.24]} castShadow>
      <boxGeometry args={[0.1, 0.42, 0.63]} />
      <meshStandardMaterial color="#71867a" emissive={completedCount >= 2 ? '#55cdb5' : '#253c3c'} emissiveIntensity={completedCount >= 2 ? 0.42 : 0.07} metalness={0.76} roughness={0.32} />
    </mesh>)}
    <mesh position={[2.42, 0.7, -1.28]}>
      <boxGeometry args={[1.76, 1.18, 0.34]} />
      <meshStandardMaterial color="#263b3f" metalness={0.7} roughness={0.32} />
    </mesh>
    <mesh position={[2.42, 0.81, -1.09]}>
      <planeGeometry args={[1.47, 0.7]} />
      <meshStandardMaterial color={completedCount >= 6 ? '#1b9b89' : completedCount >= 4 ? '#1a5960' : '#142c35'} emissive={completedCount >= 6 ? '#57ffd2' : '#27bfc1'} emissiveIntensity={completedCount >= 6 ? 1.3 : completedCount >= 4 ? 0.48 : 0.08} roughness={0.28} />
    </mesh>
    {[0, 1, 2, 3, 4, 5].map((i) => <mesh key={'station-light-' + i} position={[1.86 + i * 0.22, 0.86, -1.065]}>
      <boxGeometry args={[0.08, 0.035, 0.015]} />
      <meshBasicMaterial color={i < completedCount ? '#a4ffe1' : '#344953'} />
    </mesh>)}
    {paths.map((path, index) => {
      const lit = finished || passedStepIds.includes(steps[index]?.id);
      const color = stalledStepIndex === index + 1 ? '#ff6258' : lit ? '#62f0c4' : '#347177';
      return <mesh key={'signal-path-' + index}>
        <tubeGeometry args={[path, 24, 0.045, 7, false]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={lit ? 0.82 : 0.24} metalness={0.22} roughness={0.4} />
      </mesh>;
    })}
    {steps.map((step, index) => {
      const complete = finished || passedStepIds.includes(step.id);
      const stalled = stalledStepIndex === index;
      const current = !complete && index === activeStepIndex;
      const color = stalled ? '#ff665b' : complete ? '#70e7b8' : current ? '#ffc16f' : '#5f7b80';
      return <NodeBeacon key={step.id} index={index} position={NODE_POSITIONS[index]} color={color} active={current || complete || stalled} selected={selectedStepIndex === index} onSelect={onSelectStep} />;
    })}
    <mesh position={[0, -0.075, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <torusGeometry args={[3.25, 0.028, 4, 64]} />
      <meshBasicMaterial color={completedCount === 6 ? '#8bffdb' : '#a86c45'} transparent opacity={completedCount === 6 ? 0.7 : 0.3} />
    </mesh>
  </>;
}

export function BootEscapeScene(props: BootEscapeSceneProps) {
  const { steps, activeStepIndex, selectedStepIndex, passedStepIds, stalledStepIndex, finished, onSelectStep } = props;
  return <section className="boot-scene-wrap" aria-label="冷却站 2.5D 启动链场景">
    <div className="boot-scene-kicker"><span>FIELD MAP / COLD STATION</span><strong>{finished ? '全站供能恢复' : stalledStepIndex !== null ? `信号停在节点 ${String(stalledStepIndex + 1).padStart(2, '0')}` : `启动节点 ${String(activeStepIndex + 1).padStart(2, '0')} / 06`}</strong></div>
    <Canvas orthographic frameloop="demand" camera={{ position: [3.3, 8.2, 10.8], zoom: 52, near: 0.1, far: 50 }} dpr={[1, 1.5]} gl={{ antialias: true, alpha: false, powerPreference: 'low-power' }}>
      <StationWorld {...props} />
    </Canvas>
    <div className="boot-scene-overlay" aria-hidden="true"><span>冷却站 · 中继岛</span><small>{finished ? 'POST / UEFI / OS / DRIVER / DISPLAY · ONLINE' : '先读信号，再接通下一段链路'}</small></div>
    <nav className="boot-chain boot-node-rail" aria-label="启动链节点">
      {steps.map((step, index) => {
        const complete = finished || passedStepIds.includes(step.id);
        const current = index === activeStepIndex && !complete;
        const stalled = stalledStepIndex === index;
        return <button key={step.id} type="button" className={`boot-chain-step boot-node-button${complete ? ' is-complete boot-chain-complete' : current ? ' is-current boot-chain-active' : ''}${stalled ? ' is-stalled' : ''}${selectedStepIndex === index ? ' is-selected' : ''}`} aria-label={`${index + 1}. ${step.phase.split(' · ')[1]}${complete ? '，已恢复' : current ? '，当前节点' : '，尚未接通'}`} aria-pressed={selectedStepIndex === index} onClick={() => onSelectStep(index)}>
          <span>{complete ? '✓' : String(index + 1).padStart(2, '0')}</span><strong>{step.phase.split(' · ')[1]}</strong><small>{complete ? '已恢复' : stalled ? '信号中断' : current ? '当前操作' : '待接通'}</small>
        </button>;
      })}
    </nav>
  </section>;
}
