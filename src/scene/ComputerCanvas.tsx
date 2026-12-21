import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { GameCanvas as Canvas } from './GameCanvas';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

import type { BuildHardwarePart } from '../content/hardware';
import type { ClinicComponentId } from '../game/types';
import { useRenderProfile } from './render-quality';
import { RenderQualityMonitor } from './RenderQualityMonitor';
import { StudioEnvironment } from './StudioEnvironment';
import { ClinicAtxReference } from './ClinicAtxReference';
import './ClinicAtxReference.css';
import { ClinicAtxPartGuide } from '../components/ClinicAtxPartGuide';

export type ComputerSceneControls = {
  zoomIn: () => void;
  zoomOut: () => void;
  reset: () => void;
};

function SceneCameraControls({ controlHandleRef }: { controlHandleRef: { current: ComputerSceneControls | null } }) {
  const { camera, gl } = useThree();
  const controlsRef = useRef<OrbitControls | null>(null);

  useEffect(() => {
    const controls = new OrbitControls(camera, gl.domElement);
    controls.target.set(0, 1.45, 0.18);
    controls.enableDamping = true;
    controls.dampingFactor = 0.085;
    controls.enablePan = false;
    controls.minDistance = 5.1;
    controls.maxDistance = 15.5;
    controls.minPolarAngle = 0.28;
    controls.maxPolarAngle = 1.42;
    controls.update();
    controls.saveState();
    controlsRef.current = controls;

    const zoom = (factor: number) => {
      const offset = controls.object.position.clone().sub(controls.target);
      const distance = THREE.MathUtils.clamp(offset.length() * factor, controls.minDistance, controls.maxDistance);
      offset.setLength(distance);
      controls.object.position.copy(controls.target).add(offset);
      controls.update();
    };
    controlHandleRef.current = {
      zoomIn: () => zoom(0.82),
      zoomOut: () => zoom(1.22),
      reset: () => controls.reset(),
    };

    return () => {
      controlsRef.current = null;
      controlHandleRef.current = null;
      controls.dispose();
    };
  }, [camera, controlHandleRef, gl]);

  useFrame(() => controlsRef.current?.update());
  return null;
}

function replacementAccent(part?: BuildHardwarePart): string | undefined {
  if (!part) return undefined;
  switch (part.category) {
    case 'memory': return part.generation === 'DDR5' ? '#55ead0' : '#efb56b';
    case 'storage': return part.interface === 'M.2 NVMe' ? '#5bd6ee' : '#efb56b';
    case 'psu': return part.wattageW >= 600 ? '#72edb9' : '#ef9d73';
    default: return undefined;
  }
}

function PartMesh({
  id,
  position,
  size,
  color,
  selected,
  repaired,
  removed,
  installedPart,
  onSelect,
}: {
  id: ClinicComponentId;
  position: [number, number, number];
  size: [number, number, number];
  color: string;
  selected: boolean;
  repaired: boolean;
  removed: boolean;
  installedPart?: BuildHardwarePart;
  onSelect: (id: ClinicComponentId) => void;
}) {
  const assembly = useRef<THREE.Group>(null);
  const home = useMemo(() => new THREE.Vector3(...position), [position]);
  const removedPosition = useMemo(() => home.clone().add(new THREE.Vector3(1.75, 0.7, 0.9)), [home]);
  const target = removed ? removedPosition : home;
  const visibleReplacement = installedPart?.category === id ? installedPart : undefined;
  const accent = replacementAccent(visibleReplacement);
  useFrame((_, delta) => {
    if (!assembly.current) return;
    const ease = 1 - Math.exp(-delta * 9);
    assembly.current.position.lerp(target, ease);
    const targetScale = removed ? 0.92 : 1;
    assembly.current.scale.lerp(new THREE.Vector3(targetScale, targetScale, targetScale), ease);
  });

  return (
    <>
      <group ref={assembly} position={position}>
        <mesh
          onClick={(event: ThreeEvent<MouseEvent>) => {
            event.stopPropagation();
            onSelect(id);
          }}
          onPointerOver={() => { document.body.style.cursor = 'pointer'; }}
          onPointerOut={() => { document.body.style.cursor = 'default'; }}
          castShadow
          receiveShadow
        >
          <boxGeometry args={size} />
          {removed ? (
            <meshBasicMaterial color="#ffad79" wireframe transparent opacity={0.78} />
          ) : (
            <meshStandardMaterial
              color={accent ?? (repaired ? '#72f0cd' : selected ? '#68f1d1' : color)}
              emissive={repaired || accent ? '#087b69' : selected ? '#087b69' : '#000000'}
              emissiveIntensity={repaired || accent ? 0.3 : selected ? 0.32 : 0}
              metalness={0.55}
              roughness={0.32}
            />
          )}
        </mesh>
        {!removed && accent && (
          <mesh position={[0, size[1] * 0.32, size[2] * 0.58]} castShadow>
            <boxGeometry args={[Math.max(0.035, size[0] * 0.46), Math.max(0.035, size[1] * 0.12), Math.max(0.035, size[2] * 0.16)]} />
            <meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={0.32} metalness={0.48} roughness={0.3} />
          </mesh>
        )}
      </group>
      {removed && <mesh position={position}>
        <boxGeometry args={[size[0] * 1.14, size[1] * 1.14, Math.max(0.06, size[2] * 0.75)]} />
        <meshBasicMaterial color="#ee966d" wireframe transparent opacity={0.34} />
      </mesh>}
    </>
  );
}

function LaptopPowerFlow({ mode, ratio }: { mode: 'battery' | 'adapter'; ratio: number }) {
  const particles = useRef<Array<THREE.Mesh | null>>([]);
  const [reducedMotion, setReducedMotion] = useState(() => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const curve = useMemo(() => new THREE.CatmullRomCurve3((mode === 'adapter'
    ? [[-2.76, 0.31, 0.53], [-2.28, 0.47, 0.51], [-1.8, 0.55, 0.21], [-0.98, 0.7, -0.2], [0.18, 0.73, -0.48]]
    : [[-0.18, 0.66, 0.74], [0.36, 0.74, 0.49], [0.22, 0.83, 0.15], [-0.42, 0.82, -0.2], [0.18, 0.74, -0.48]]
  ).map((point) => new THREE.Vector3(...point as [number, number, number]))), [mode]);
  const tubeGeometry = useMemo(() => new THREE.TubeGeometry(curve, 32, 0.022, 6, false), [curve]);
  const limited = ratio < 0.98;
  const flowColor = limited ? '#ffad66' : '#63f0c8';

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReducedMotion(preference.matches);
    preference.addEventListener('change', update);
    return () => preference.removeEventListener('change', update);
  }, []);

  useFrame(({ clock }) => {
    particles.current.forEach((particle, index) => {
      if (!particle) return;
      const progress = reducedMotion ? (index + 1) / 5 : (clock.elapsedTime * 0.2 + index / 4) % 1;
      particle.position.copy(curve.getPointAt(progress));
    });
  });

  useEffect(() => () => tubeGeometry.dispose(), [tubeGeometry]);

  return (
    <group>
      <mesh geometry={tubeGeometry}>
        <meshBasicMaterial color={flowColor} transparent opacity={limited ? 0.52 : 0.42} />
      </mesh>
      {Array.from({ length: 4 }, (_, index) => (
        <mesh key={index} ref={(mesh) => { particles.current[index] = mesh; }}>
          <sphereGeometry args={[index === 0 ? 0.058 : 0.042, 8, 8]} />
          <meshBasicMaterial color={flowColor} transparent opacity={limited ? 0.72 : 0.9} />
        </mesh>
      ))}
    </group>
  );
}

function CoolingFan({
  componentId,
  position,
  selected,
  repaired,
  removed,
  onSelect,
}: {
  componentId: ClinicComponentId;
  position: [number, number, number];
  selected: boolean;
  repaired: boolean;
  removed: boolean;
  onSelect: (id: ClinicComponentId) => void;
}) {
  const rotor = useRef<THREE.Group>(null);
  const assembly = useRef<THREE.Group>(null);
  const home = useMemo(() => new THREE.Vector3(...position), [position]);
  const removedPosition = useMemo(() => home.clone().add(new THREE.Vector3(1.55, 0.65, 1.05)), [home]);
  const bladeColor = repaired ? '#70f0d0' : removed ? '#ffad79' : '#ef8057';

  useFrame((_, delta) => {
    if (rotor.current) rotor.current.rotation.z += delta * (removed ? 0.25 : repaired ? 1.3 : 2.2);
    if (assembly.current) assembly.current.position.lerp(removed ? removedPosition : home, 1 - Math.exp(-delta * 8));
  });

  return (
    <>
      <group
        ref={assembly}
        position={position}
        onClick={(event: ThreeEvent<MouseEvent>) => { event.stopPropagation(); onSelect(componentId); }}
        onPointerOver={() => { document.body.style.cursor = 'pointer'; }}
        onPointerOut={() => { document.body.style.cursor = 'default'; }}
      >
        <mesh>
          <torusGeometry args={[0.52, 0.065, 12, 36]} />
          <meshStandardMaterial
            color={selected ? '#68f1d1' : removed ? '#ffad79' : repaired ? '#70f0d0' : '#697789'}
            metalness={0.65}
            roughness={0.28}
          />
        </mesh>
        <group ref={rotor}>
          {[0, 1, 2].map((blade) => (
            <mesh key={blade} position={[0, 0.22, 0.02]} rotation={[0, 0, (blade * Math.PI * 2) / 3]}>
              <boxGeometry args={[0.15, 0.42, 0.055]} />
              <meshStandardMaterial color={selected ? '#a6ffec' : bladeColor} metalness={0.28} roughness={0.34} />
            </mesh>
          ))}
          <mesh position={[0, 0, 0.075]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.14, 0.14, 0.11, 24]} />
            <meshStandardMaterial color="#c9d6de" metalness={0.72} roughness={0.2} />
          </mesh>
        </group>
        <mesh position={[0, 0, -0.06]}>
          <boxGeometry args={[1.13, 1.13, 0.08]} />
          <meshStandardMaterial color="#14212d" transparent opacity={0.45} wireframe />
        </mesh>
      </group>
      {removed && <group position={position}>
        <mesh><torusGeometry args={[0.52, 0.065, 12, 36]} /><meshBasicMaterial color="#ee966d" wireframe transparent opacity={0.6} /></mesh>
        <mesh><boxGeometry args={[1.13, 1.13, 0.08]} /><meshBasicMaterial color="#ee966d" wireframe transparent opacity={0.38} /></mesh>
      </group>}
    </>
  );
}

function M2StorageModule({ selected, repaired, removed, onSelect }: {
  selected: boolean;
  repaired: boolean;
  removed: boolean;
  onSelect: () => void;
}) {
  const assembly = useRef<THREE.Group>(null);
  const home = useMemo(() => new THREE.Vector3(0.62, 1.82, 0.48), []);
  const removedPosition = useMemo(() => home.clone().add(new THREE.Vector3(1.3, 0.72, 0.75)), [home]);
  useFrame((_, delta) => {
    if (assembly.current) assembly.current.position.lerp(removed ? removedPosition : home, 1 - Math.exp(-delta * 8));
  });
  const boardColor = removed ? '#f0a27a' : repaired ? '#60e7c2' : selected ? '#66eed2' : '#244855';
  const click = (event: ThreeEvent<MouseEvent>) => { event.stopPropagation(); onSelect(); };

  return <>
    <group
      ref={assembly}
      position={home}
      onClick={click}
      onPointerOver={() => { document.body.style.cursor = 'pointer'; }}
      onPointerOut={() => { document.body.style.cursor = 'default'; }}
    >
      <mesh castShadow>
        <boxGeometry args={[0.92, 0.13, 0.075]} />
        {removed
          ? <meshBasicMaterial color="#f0a27a" wireframe transparent opacity={0.8} />
          : <meshStandardMaterial color={boardColor} emissive={selected || repaired ? '#0b7969' : '#000'} emissiveIntensity={selected || repaired ? 0.3 : 0} metalness={0.45} roughness={0.35} />}
      </mesh>
      {!removed && [-0.22, 0.03, 0.26].map((x) => <mesh key={x} position={[x, 0.075, 0.018]}>
        <boxGeometry args={[0.17, 0.035, 0.04]} />
        <meshStandardMaterial color={selected ? '#b1fff0' : '#b9c3c4'} metalness={0.56} roughness={0.25} />
      </mesh>)}
      {!removed && <mesh position={[0.49, 0, 0]}>
        <boxGeometry args={[0.12, 0.085, 0.09]} />
        <meshStandardMaterial color="#d6a64e" metalness={0.78} roughness={0.2} />
      </mesh>}
      {!removed && <mesh position={[-0.49, -0.01, 0]}>
        <cylinderGeometry args={[0.055, 0.055, 0.11, 20]} />
        <meshStandardMaterial color="#9daeb5" metalness={0.8} roughness={0.2} />
      </mesh>}
    </group>
    {removed && <mesh position={home}>
      <boxGeometry args={[0.98, 0.17, 0.07]} />
      <meshBasicMaterial color="#ee966d" wireframe transparent opacity={0.38} />
    </mesh>}
  </>;
}

function M2StorageHeatsink({ selected, repaired, removed, onSelect }: {
  selected: boolean;
  repaired: boolean;
  removed: boolean;
  onSelect: () => void;
}) {
  const assembly = useRef<THREE.Group>(null);
  const home = useMemo(() => new THREE.Vector3(0.62, 1.96, 0.5), []);
  const removedPosition = useMemo(() => home.clone().add(new THREE.Vector3(1.32, 0.7, 0.8)), [home]);
  const color = removed ? '#f0a27a' : repaired ? '#69e6c3' : selected ? '#b8fff0' : '#839da5';
  useFrame((_, delta) => {
    if (assembly.current) assembly.current.position.lerp(removed ? removedPosition : home, 1 - Math.exp(-delta * 8));
  });
  return <>
    <group
      ref={assembly}
      position={home}
      onClick={(event: ThreeEvent<MouseEvent>) => { event.stopPropagation(); onSelect(); }}
      onPointerOver={() => { document.body.style.cursor = 'pointer'; }}
      onPointerOut={() => { document.body.style.cursor = 'default'; }}
    >
      {!removed && <mesh position={[0, 0.018, 0]} castShadow>
        <boxGeometry args={[0.9, 0.055, 0.17]} />
        <meshStandardMaterial color={color} emissive={selected || repaired ? '#0b7969' : '#000'} emissiveIntensity={selected || repaired ? 0.3 : 0} metalness={0.68} roughness={0.3} />
      </mesh>}
      {removed
        ? <mesh><boxGeometry args={[0.98, 0.15, 0.2]} /><meshBasicMaterial color="#ee966d" wireframe transparent opacity={0.54} /></mesh>
        : Array.from({ length: 7 }, (_, index) => <mesh key={index} position={[-0.36 + index * 0.12, 0.09, 0]} castShadow>
          <boxGeometry args={[0.035, 0.14, 0.17]} />
          <meshStandardMaterial color={color} emissive={selected || repaired ? '#0b7969' : '#000'} emissiveIntensity={selected || repaired ? 0.28 : 0} metalness={0.74} roughness={0.27} />
        </mesh>)}
    </group>
  </>;
}

function NetworkCable({ selected, repaired, removed, onSelect }: {
  selected: boolean;
  repaired: boolean;
  removed: boolean;
  onSelect: () => void;
}) {
  const assembly = useRef<THREE.Group>(null);
  const home = useMemo(() => new THREE.Vector3(0, 0, 0), []);
  const removedPosition = useMemo(() => new THREE.Vector3(0.65, 0.72, 0.55), []);
  const cableGeometry = useMemo(() => new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
    new THREE.Vector3(2.08, 0.47, 0.62),
    new THREE.Vector3(2.26, 0.23, 0.98),
    new THREE.Vector3(2.77, 0.16, 1.08),
    new THREE.Vector3(3.18, 0.17, 0.79),
    new THREE.Vector3(3.34, 0.18, 0.25),
  ]), 36, 0.035, 8, false), []);
  const materialColor = removed ? '#f3a376' : repaired ? '#69e6c3' : selected ? '#b4ffe8' : '#db965e';

  useFrame((_, delta) => {
    if (assembly.current) assembly.current.position.lerp(removed ? removedPosition : home, 1 - Math.exp(-delta * 8));
  });

  const select = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    onSelect();
  };

  return (
    <>
      <group ref={assembly} onClick={select} onPointerOver={() => { document.body.style.cursor = 'pointer'; }} onPointerOut={() => { document.body.style.cursor = 'default'; }}>
        <mesh geometry={cableGeometry}>
          {removed ? <meshBasicMaterial color="#f3a376" wireframe transparent opacity={0.72} /> : (
            <meshStandardMaterial color={materialColor} emissive={selected || repaired ? '#13725e' : '#28190f'} emissiveIntensity={selected ? 0.5 : repaired ? 0.3 : 0.08} metalness={0.18} roughness={0.48} />
          )}
        </mesh>
        <group position={[1.98, 0.44, 0.59]} rotation={[0, 0.22, -0.12]}>
          <mesh castShadow>
            <boxGeometry args={[0.28, 0.15, 0.19]} />
            <meshStandardMaterial color={materialColor} emissive={selected || repaired ? '#13725e' : '#000000'} emissiveIntensity={selected || repaired ? 0.25 : 0} metalness={0.24} roughness={0.32} />
          </mesh>
          <mesh position={[0.02, 0.088, 0.015]}>
            <boxGeometry args={[0.1, 0.035, 0.105]} />
            <meshStandardMaterial color="#f4d18a" metalness={0.66} roughness={0.25} />
          </mesh>
        </group>
      </group>
      {removed && <group>
        <mesh geometry={cableGeometry}>
          <meshBasicMaterial color="#ee966d" wireframe transparent opacity={0.24} />
        </mesh>
        <mesh position={[1.98, 0.44, 0.59]}>
          <boxGeometry args={[0.3, 0.17, 0.21]} />
          <meshBasicMaterial color="#ee966d" wireframe transparent opacity={0.32} />
        </mesh>
      </group>}
    </>
  );
}

function WifiAntenna({ selected, repaired, removed, onSelect }: {
  selected: boolean;
  repaired: boolean;
  removed: boolean;
  onSelect: () => void;
}) {
  const assembly = useRef<THREE.Group>(null);
  const home = useMemo(() => new THREE.Vector3(), []);
  const removedPosition = useMemo(() => new THREE.Vector3(0.75, 0.74, 0.58), []);
  const activeColor = removed ? '#f3a376' : repaired ? '#69e6c3' : selected ? '#b4ffe8' : '#db965e';
  useFrame((_, delta) => {
    if (assembly.current) assembly.current.position.lerp(removed ? removedPosition : home, 1 - Math.exp(-delta * 8));
  });
  const select = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    onSelect();
  };
  return (
    <>
      <group ref={assembly} position={[1.62, 2.82, 0.53]} onClick={select}
        onPointerOver={() => { document.body.style.cursor = 'pointer'; }}
        onPointerOut={() => { document.body.style.cursor = 'default'; }}>
        <mesh position={[-0.11, 0, 0]} castShadow>
          <boxGeometry args={[0.56, 0.12, 0.28]} />
          <meshStandardMaterial color="#263742" metalness={0.7} roughness={0.34} emissive={selected ? '#087b69' : '#000000'} emissiveIntensity={selected ? 0.35 : 0} />
        </mesh>
        {[-0.24, 0.02].map((x) => (
          <group key={x} position={[x, 0.04, 0.01]}>
            <mesh position={[0, 0.035, 0]} rotation={[0, 0, -0.08]} castShadow>
              <cylinderGeometry args={[0.047, 0.047, 0.09, 12]} />
              <meshStandardMaterial color="#d9b477" metalness={0.8} roughness={0.25} />
            </mesh>
            <mesh position={[0, 0.52, 0]} rotation={[0, 0, -0.08]} castShadow>
              <cylinderGeometry args={[0.038, 0.052, 0.92, 12]} />
              {removed ? <meshBasicMaterial color="#f3a376" wireframe transparent opacity={0.72} /> : (
                <meshStandardMaterial color={activeColor} emissive={selected || repaired ? '#13725e' : '#28190f'} emissiveIntensity={selected ? 0.46 : repaired ? 0.28 : 0.06} metalness={0.48} roughness={0.36} />
              )}
            </mesh>
          </group>
        ))}
      </group>
      {removed && <group position={[1.62, 2.82, 0.53]}>
        <mesh position={[-0.11, 0, 0]}>
          <boxGeometry args={[0.6, 0.14, 0.3]} />
          <meshBasicMaterial color="#ee966d" wireframe transparent opacity={0.38} />
        </mesh>
        {[-0.24, 0.02].map((x) => (
          <mesh key={x} position={[x, 0.54, 0.01]}>
            <cylinderGeometry args={[0.04, 0.05, 1.02, 12]} />
            <meshBasicMaterial color="#ee966d" wireframe transparent opacity={0.48} />
          </mesh>
        ))}
      </group>}
    </>
  );
}

function DisplayCable({ selected, repaired, removed, onSelect }: {
  selected: boolean;
  repaired: boolean;
  removed: boolean;
  onSelect: (id: ClinicComponentId) => void;
}) {
  const assembly = useRef<THREE.Group>(null);
  const home = useMemo(() => new THREE.Vector3(), []);
  const removedPosition = useMemo(() => new THREE.Vector3(0, 0.76, 0.92), []);
  const cableGeometry = useMemo(() => new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1.88, 1.26, 0.7),
    new THREE.Vector3(-2.18, 0.86, 1.05),
    new THREE.Vector3(-2.74, 0.85, 1.1),
    new THREE.Vector3(-3.02, 1.2, 0.74),
    new THREE.Vector3(-3.08, 1.66, 0.48),
  ]), 38, 0.032, 8, false), []);
  const cableColor = removed ? '#f3a376' : repaired ? '#73e8c8' : selected ? '#b4ffe8' : '#db965e';

  useFrame((_, delta) => {
    if (assembly.current) assembly.current.position.lerp(removed ? removedPosition : home, 1 - Math.exp(-delta * 8));
  });
  const selectCable = (event: ThreeEvent<MouseEvent>) => { event.stopPropagation(); onSelect('displayCable'); };

  return (
    <>
      <group position={[-3.28, 0, 0.48]} onClick={(event: ThreeEvent<MouseEvent>) => { event.stopPropagation(); onSelect('display'); }} onPointerOver={() => { document.body.style.cursor = 'pointer'; }} onPointerOut={() => { document.body.style.cursor = 'default'; }}>
        <mesh position={[0, 2.18, 0]} castShadow>
          <boxGeometry args={[1.92, 1.38, 0.14]} />
          <meshStandardMaterial color="#344754" metalness={0.72} roughness={0.3} />
        </mesh>
        <mesh position={[0, 2.18, 0.081]}>
          <boxGeometry args={[1.76, 1.22, 0.025]} />
          <meshStandardMaterial color={selected && !repaired ? '#205b5b' : '#102a36'} emissive={repaired ? '#0e715a' : '#072a34'} emissiveIntensity={repaired ? 0.26 : 0.18} roughness={0.24} />
        </mesh>
        <mesh position={[0, 1.43, 0]} castShadow>
          <boxGeometry args={[0.16, 0.16, 0.18]} />
          <meshStandardMaterial color="#526875" metalness={0.65} roughness={0.32} />
        </mesh>
        <mesh position={[0, 1.14, 0]} castShadow>
          <boxGeometry args={[0.58, 0.48, 0.12]} />
          <meshStandardMaterial color="#526875" metalness={0.65} roughness={0.34} />
        </mesh>
        <mesh position={[0, 0.88, 0.05]} castShadow>
          <boxGeometry args={[0.96, 0.11, 0.54]} />
          <meshStandardMaterial color="#415762" metalness={0.68} roughness={0.3} />
        </mesh>
        <mesh position={[0.53, 2.61, 0.101]}>
          <boxGeometry args={[0.46, 0.05, 0.018]} />
          <meshStandardMaterial color={repaired ? '#73e8c8' : '#e8a667'} emissive={repaired ? '#19785f' : '#70411f'} emissiveIntensity={0.35} />
        </mesh>
      </group>
      <group ref={assembly} onClick={selectCable} onPointerOver={() => { document.body.style.cursor = 'pointer'; }} onPointerOut={() => { document.body.style.cursor = 'default'; }}>
        <mesh geometry={cableGeometry}>
          {removed ? <meshBasicMaterial color="#f3a376" wireframe transparent opacity={0.74} /> : (
            <meshStandardMaterial color={cableColor} emissive={selected || repaired ? '#13725e' : '#28190f'} emissiveIntensity={selected ? 0.48 : repaired ? 0.3 : 0.08} metalness={0.18} roughness={0.48} />
          )}
        </mesh>
        {[-1.9, -3.08].map((x) => (
          <mesh key={x} position={[x, x < -2 ? 1.64 : 1.24, x < -2 ? 0.5 : 0.71]} rotation={[0, 0, -0.16]}>
            <boxGeometry args={[0.2, 0.12, 0.14]} />
            <meshStandardMaterial color={cableColor} metalness={0.36} roughness={0.3} />
          </mesh>
        ))}
      </group>
      {removed && <mesh geometry={cableGeometry}>
        <meshBasicMaterial color="#ee966d" wireframe transparent opacity={0.24} />
      </mesh>}
    </>
  );
}

function DisplayDock({ selected, repaired, removed, onSelect }: {
  selected: boolean;
  repaired: boolean;
  removed: boolean;
  onSelect: (id: ClinicComponentId) => void;
}) {
  const assembly = useRef<THREE.Group>(null);
  const home = useMemo(() => new THREE.Vector3(-2.18, 0.38, 1.42), []);
  const removedPosition = useMemo(() => new THREE.Vector3(-2.18, 0.04, 1.42), []);
  const shellColor = repaired ? '#287b73' : selected ? '#c47c4f' : '#263843';

  useFrame((_, delta) => {
    if (assembly.current) assembly.current.position.lerp(removed ? removedPosition : home, 1 - Math.exp(-delta * 8));
  });

  return (
    <group ref={assembly} onClick={(event: ThreeEvent<MouseEvent>) => { event.stopPropagation(); onSelect('displayDock'); }} onPointerOver={() => { document.body.style.cursor = 'pointer'; }} onPointerOut={() => { document.body.style.cursor = 'default'; }}>
      <mesh castShadow receiveShadow>
        <boxGeometry args={[0.88, 0.24, 0.48]} />
        <meshStandardMaterial color={shellColor} metalness={0.62} roughness={0.34} />
      </mesh>
      <mesh position={[0, 0.01, 0.245]}>
        <boxGeometry args={[0.68, 0.1, 0.018]} />
        <meshStandardMaterial color="#14242e" metalness={0.22} roughness={0.62} />
      </mesh>
      {[-0.22, 0, 0.22].map((x) => (
        <mesh key={x} position={[x, 0.012, 0.258]}>
          <boxGeometry args={[0.12, 0.035, 0.012]} />
          <meshStandardMaterial color={x === 0 ? (repaired ? '#79f0cc' : '#d99454') : '#7c9ca3'} emissive={x === 0 ? (repaired ? '#2aa98a' : '#73451f') : '#14242e'} emissiveIntensity={0.42} />
        </mesh>
      ))}
      <mesh position={[0, 0.128, 0]}>
        <boxGeometry args={[0.22, 0.012, 0.19]} />
        <meshStandardMaterial color="#95a7ae" metalness={0.84} roughness={0.28} />
      </mesh>
    </group>
  );
}

function UsbStorageCable({ selected, repaired, removed, onSelect }: {
  selected: boolean;
  repaired: boolean;
  removed: boolean;
  onSelect: (id: ClinicComponentId) => void;
}) {
  const assembly = useRef<THREE.Group>(null);
  const home = useMemo(() => new THREE.Vector3(), []);
  const removedPosition = useMemo(() => new THREE.Vector3(0.72, 0.78, 1.05), []);
  const cableGeometry = useMemo(() => new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
    new THREE.Vector3(-2.62, 0.2, 0.64),
    new THREE.Vector3(-2.18, 0.08, 0.88),
    new THREE.Vector3(-1.92, 0.14, 0.98),
    new THREE.Vector3(-1.58, 0.4, 0.88),
  ]), 32, 0.035, 8, false), []);
  const color = removed ? '#f3a376' : repaired ? '#73e8c8' : selected ? '#b4ffe8' : '#4c83a5';

  useFrame((_, delta) => {
    if (assembly.current) assembly.current.position.lerp(removed ? removedPosition : home, 1 - Math.exp(-delta * 8));
  });
  const selectCable = (event: ThreeEvent<MouseEvent>) => { event.stopPropagation(); onSelect('usbCable'); };

  return (
    <>
      <group position={[-3.2, 0.08, 0.62]} onClick={(event: ThreeEvent<MouseEvent>) => { event.stopPropagation(); onSelect('storage'); }}
        onPointerOver={() => { document.body.style.cursor = 'pointer'; }} onPointerOut={() => { document.body.style.cursor = 'default'; }}>
        <mesh castShadow>
          <boxGeometry args={[1.02, 0.16, 0.68]} />
          <meshStandardMaterial color="#273946" metalness={0.68} roughness={0.32} />
        </mesh>
        <mesh position={[0, 0.084, 0]}>
          <boxGeometry args={[0.78, 0.015, 0.47]} />
          <meshStandardMaterial color={repaired ? '#205b50' : '#10232f'} emissive={repaired ? '#0e715a' : '#072a34'} emissiveIntensity={0.28} roughness={0.3} />
        </mesh>
        <mesh position={[0.34, 0.1, 0.2]}>
          <circleGeometry args={[0.045, 16]} />
          <meshStandardMaterial color={selected ? '#b4ffe8' : repaired ? '#73e8c8' : '#e8a667'} emissive="#19785f" emissiveIntensity={0.32} />
        </mesh>
      </group>
      <group ref={assembly} onClick={selectCable} onPointerOver={() => { document.body.style.cursor = 'pointer'; }} onPointerOut={() => { document.body.style.cursor = 'default'; }}>
        <mesh geometry={cableGeometry}>
          {removed ? <meshBasicMaterial color="#f3a376" wireframe transparent opacity={0.72} /> : (
            <meshStandardMaterial color={color} emissive={selected || repaired ? '#13725e' : '#10283a'} emissiveIntensity={selected ? 0.48 : repaired ? 0.3 : 0.1} metalness={0.22} roughness={0.42} />
          )}
        </mesh>
        <mesh position={[-2.64, 0.2, 0.64]} rotation={[0, 0, Math.PI / 2]}>
          <boxGeometry args={[0.2, 0.11, 0.12]} />
          <meshStandardMaterial color={color} metalness={0.42} roughness={0.3} />
        </mesh>
        <mesh position={[-1.58, 0.4, 0.88]} rotation={[0, 0, Math.PI / 2]}>
          <boxGeometry args={[0.16, 0.12, 0.12]} />
          <meshStandardMaterial color={color} metalness={0.42} roughness={0.3} />
        </mesh>
      </group>
      {removed && <mesh geometry={cableGeometry}>
        <meshBasicMaterial color="#ee966d" wireframe transparent opacity={0.24} />
      </mesh>}
    </>
  );
}

function SataStorageCable({ selected, repaired, removed, onSelect }: {
  selected: boolean;
  repaired: boolean;
  removed: boolean;
  onSelect: (id: ClinicComponentId) => void;
}) {
  const cableGeometry = useMemo(() => new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.72, 1.55, 0.44),
    new THREE.Vector3(0.35, 1.72, 0.58),
    new THREE.Vector3(-0.08, 1.42, 0.56),
    new THREE.Vector3(-0.52, 1.5, 0.45),
    new THREE.Vector3(-0.9, 1.62, 0.42),
  ]), 32, 0.045, 8, false), []);
  const color = removed ? '#f3a376' : repaired ? '#73e8c8' : selected ? '#b4ffe8' : '#d9a94f';
  const selectCable = (event: ThreeEvent<MouseEvent>) => { event.stopPropagation(); onSelect('sataCable'); };
  return (
    <group onClick={selectCable} onPointerOver={() => { document.body.style.cursor = 'pointer'; }} onPointerOut={() => { document.body.style.cursor = 'default'; }}>
      <mesh geometry={cableGeometry}>
        {removed ? <meshBasicMaterial color="#f3a376" wireframe transparent opacity={0.72} /> : (
          <meshStandardMaterial color={color} emissive={selected || repaired ? '#13725e' : '#3b2d14'} emissiveIntensity={selected ? 0.48 : repaired ? 0.3 : 0.12} metalness={0.28} roughness={0.4} />
        )}
      </mesh>
      {[new THREE.Vector3(0.72, 1.55, 0.44), new THREE.Vector3(-0.9, 1.62, 0.42)].map((position, index) => (
        <mesh key={index} position={position.toArray()} rotation={[0, 0, Math.PI / 2]}>
          <boxGeometry args={[0.16, 0.11, 0.09]} />
          <meshStandardMaterial color={color} metalness={0.46} roughness={0.3} />
        </mesh>
      ))}
      {removed && <mesh geometry={cableGeometry}><meshBasicMaterial color="#ee966d" wireframe transparent opacity={0.24} /></mesh>}
    </group>
  );
}

function GpuPowerCable({ selected, repaired, removed, onSelect }: {
  selected: boolean;
  repaired: boolean;
  removed: boolean;
  onSelect: (id: ClinicComponentId) => void;
}) {
  const cableGeometry = useMemo(() => new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
    new THREE.Vector3(1.18, -0.52, 0.78),
    new THREE.Vector3(1.42, -0.3, 0.92),
    new THREE.Vector3(1.52, 0.02, 0.98),
    new THREE.Vector3(1.48, 0.42, 0.98),
    new THREE.Vector3(1.14, 0.67, 0.82),
  ]), 36, 0.075, 10, false), []);
  const color = removed ? '#f3a376' : repaired ? '#70e6c5' : selected ? '#ffc66e' : '#dc8748';
  const selectCable = (event: ThreeEvent<MouseEvent>) => { event.stopPropagation(); onSelect('gpuPowerCable'); };
  return (
    <group onClick={selectCable} onPointerOver={() => { document.body.style.cursor = 'pointer'; }} onPointerOut={() => { document.body.style.cursor = 'default'; }}>
      {!removed && <>
        <mesh geometry={cableGeometry}>
          <meshStandardMaterial color={color} emissive={selected || repaired ? '#9b541c' : '#492911'} emissiveIntensity={selected ? 0.55 : repaired ? 0.32 : 0.18} metalness={0.3} roughness={0.42} />
        </mesh>
        {[new THREE.Vector3(1.18, -0.52, 0.78), new THREE.Vector3(1.14, 0.67, 0.82)].map((position, index) => (
          <mesh key={index} position={position.toArray()} rotation={[0, 0, Math.PI / 2]}>
            <boxGeometry args={[0.22, 0.18, 0.17]} />
            <meshStandardMaterial color={repaired ? '#a6e4d0' : '#303945'} metalness={0.62} roughness={0.3} emissive={selected ? '#7c4b23' : '#000000'} emissiveIntensity={0.34} />
          </mesh>
        ))}
      </>}
      {removed && <mesh geometry={cableGeometry}><meshBasicMaterial color="#ee966d" wireframe transparent opacity={0.68} /></mesh>}
    </group>
  );
}

function CpuPowerCable({ selected, repaired, removed, onSelect }: {
  selected: boolean;
  repaired: boolean;
  removed: boolean;
  onSelect: (id: ClinicComponentId) => void;
}) {
  const cableGeometry = useMemo(() => new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.82, -0.18, 0.53),
    new THREE.Vector3(1.32, 0.12, 0.42),
    new THREE.Vector3(1.34, 1.64, 0.29),
    new THREE.Vector3(0.82, 2.72, 0.28),
    new THREE.Vector3(-0.9, 2.72, 0.34),
  ]), 48, 0.045, 8, false), []);
  const color = removed ? '#f3a376' : repaired ? '#70e6c5' : selected ? '#ffc66e' : '#b7784a';
  const selectCable = (event: ThreeEvent<MouseEvent>) => { event.stopPropagation(); onSelect('cpuPowerCable'); };
  return (
    <group onClick={selectCable} onPointerOver={() => { document.body.style.cursor = 'pointer'; }} onPointerOut={() => { document.body.style.cursor = 'default'; }}>
      {!removed && <>
        <mesh geometry={cableGeometry}>
          <meshStandardMaterial color={color} emissive={selected || repaired ? '#75522c' : '#2c1d12'} emissiveIntensity={selected ? 0.55 : repaired ? 0.32 : 0.16} metalness={0.28} roughness={0.44} />
        </mesh>
        {[new THREE.Vector3(0.82, -0.18, 0.53), new THREE.Vector3(-0.9, 2.72, 0.34)].map((position, index) => (
          <mesh key={index} position={position.toArray()} rotation={[0, 0, Math.PI / 2]}>
            <boxGeometry args={[0.22, 0.16, 0.14]} />
            <meshStandardMaterial color={repaired ? '#a6e4d0' : '#303945'} metalness={0.58} roughness={0.34} />
          </mesh>
        ))}
      </>}
      {removed && <mesh geometry={cableGeometry}><meshBasicMaterial color="#ee966d" wireframe transparent opacity={0.65} /></mesh>}
    </group>
  );
}

function AtxPowerCable({ selected, repaired, removed, onSelect }: {
  selected: boolean;
  repaired: boolean;
  removed: boolean;
  onSelect: (id: ClinicComponentId) => void;
}) {
  const cableGeometry = useMemo(() => new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
    new THREE.Vector3(1.12, -0.23, 0.54),
    new THREE.Vector3(1.58, 0.08, 0.64),
    new THREE.Vector3(1.68, 0.66, 0.6),
    new THREE.Vector3(1.47, 1.18, 0.48),
    new THREE.Vector3(1.12, 1.43, 0.38),
  ]), 40, 0.052, 8, false), []);
  const color = removed ? '#f3a376' : repaired ? '#70e6c5' : selected ? '#ffc66e' : '#566d73';
  const selectCable = (event: ThreeEvent<MouseEvent>) => { event.stopPropagation(); onSelect('atxPowerCable'); };
  return (
    <group onClick={selectCable} onPointerOver={() => { document.body.style.cursor = 'pointer'; }} onPointerOut={() => { document.body.style.cursor = 'default'; }}>
      {!removed && <>
        <mesh geometry={cableGeometry}>
          <meshStandardMaterial color={color} emissive={selected || repaired ? '#285d51' : '#111d24'} emissiveIntensity={selected ? 0.5 : repaired ? 0.3 : 0.1} metalness={0.22} roughness={0.48} />
        </mesh>
        <group position={[1.12, 1.43, 0.38]} rotation={[0, 0, Math.PI / 2]}>
          <mesh>
            <boxGeometry args={[0.34, 0.14, 0.17]} />
            <meshStandardMaterial color={repaired ? '#a6e4d0' : '#333e46'} metalness={0.48} roughness={0.38} />
          </mesh>
          {Array.from({ length: 24 }, (_, pin) => (
            <mesh key={pin} position={[-0.143 + (pin % 12) * 0.026, -0.026 + Math.floor(pin / 12) * 0.052, 0.09]}>
              <boxGeometry args={[0.016, 0.014, 0.012]} />
              <meshStandardMaterial color={repaired ? '#7fe0c5' : '#d4bb76'} metalness={0.82} roughness={0.22} />
            </mesh>
          ))}
        </group>
      </>}
      {removed && <mesh geometry={cableGeometry}><meshBasicMaterial color="#ee966d" wireframe transparent opacity={0.65} /></mesh>}
    </group>
  );
}

function ComputerScene({
  selected,
  repairedComponents,
  removedComponents,
  availableComponents,
  installedPart,
  deviceFormFactor,
  powerMode,
  powerRatio,
  onSelect,
  showAtxReference,
  referencePart,
  onReferencePick,
  onReferenceStatus,
  onReferenceFailure,
}: {
  selected: ClinicComponentId;
  repairedComponents: ClinicComponentId[];
  removedComponents: ClinicComponentId[];
  availableComponents: ClinicComponentId[];
  installedPart?: BuildHardwarePart;
  deviceFormFactor: 'desktop' | 'laptop' | 'mini-pc';
  powerMode?: 'battery' | 'adapter';
  powerRatio?: number;
  onSelect: (id: ClinicComponentId) => void;
  showAtxReference: boolean;
  referencePart: string | null;
  onReferencePick: (id: string) => void;
  onReferenceStatus: (status: 'loading' | 'ready') => void;
  onReferenceFailure: () => void;
}) {
  const fanComponentId: ClinicComponentId = availableComponents.includes('fan') ? 'fan' : 'cooling';
  const motherboardAssembly = useRef<THREE.Group>(null);
  const motherboardHome = useMemo(() => new THREE.Vector3(0, 1.5, 0.18), []);
  const motherboardOut = useMemo(() => motherboardHome.clone().add(new THREE.Vector3(-0.9, 0.42, 1.05)), [motherboardHome]);
  const motherboardTarget = removedComponents.includes('motherboard') ? motherboardOut : motherboardHome;
  useFrame((_, delta) => {
    if (motherboardAssembly.current) motherboardAssembly.current.position.lerp(motherboardTarget, 1 - Math.exp(-delta * 8));
  });
  const caseGlow = useMemo(
    () => new THREE.Color(selected === 'case' ? '#1c6656' : repairedComponents.includes('case') ? '#174138' : '#492c27'),
    [repairedComponents, selected],
  );
  const laptopCableGeometry = useMemo(() => new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(-2.55, 0.22, 0.5),
      new THREE.Vector3(-2.25, 0.12, 0.25),
      new THREE.Vector3(-1.88, 0.12, 0.3),
    ]),
    24, 0.028, 7, false,
  ), []);

  if (showAtxReference && deviceFormFactor === 'desktop') {
    return <>
      <StudioEnvironment />
      <color attach="background" args={['#111922']} />
      <fog attach="fog" args={['#111922', 11, 22]} />
      <ambientLight intensity={1.5} />
      <directionalLight position={[4, 8, 7]} intensity={2.1} color="#e4f4ff" castShadow />
      <pointLight position={[-3, 2.5, 3]} intensity={5} color="#1ed8b1" />
      <ClinicAtxReference partId={referencePart} onPick={onReferencePick} onStatus={onReferenceStatus} onFailure={onReferenceFailure} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.82, 0]} receiveShadow>
        <planeGeometry args={[200, 200]} />
        <meshStandardMaterial color="#111922" roughness={0.92} />
      </mesh>
    </>;
  }

  if (deviceFormFactor === 'laptop') {
    return (
      <>
        <StudioEnvironment />
        <color attach="background" args={['#111922']} />
        <fog attach="fog" args={['#111922', 11, 22]} />
        <ambientLight intensity={1.7} />
        <directionalLight position={[4, 8, 7]} intensity={2.1} color="#e4f4ff" castShadow />
        <pointLight position={[-3, 2.5, 3]} intensity={7} color="#1ed8b1" />
        <pointLight position={[3, 3, -2]} intensity={5} color="#e17b4d" />
        <group position={[0, -0.2, 0]}>
          <mesh position={[0, 1.58, -1.18]} rotation={[-0.12, 0, 0]} castShadow>
            <boxGeometry args={[4.15, 2.35, 0.18]} />
            <meshStandardMaterial color="#263847" metalness={0.72} roughness={0.3} />
          </mesh>
          <mesh position={[0, 1.58, -1.075]} rotation={[-0.12, 0, 0]}>
            <boxGeometry args={[3.78, 2.02, 0.025]} />
            <meshStandardMaterial color="#14352f" emissive="#0e594c" emissiveIntensity={0.42} roughness={0.28} />
          </mesh>
          {availableComponents.includes('display') && <PartMesh id="display" position={[0, 1.58, -1.025]} size={[3.58, 1.84, 0.05]} color="#1a6258"
            selected={selected === 'display'} repaired={repairedComponents.includes('display')} removed={removedComponents.includes('display')} onSelect={onSelect} />}
          {availableComponents.includes('displayPanelCable') && <PartMesh id="displayPanelCable" position={[0, 0.99, -1.04]} size={[0.72, 0.075, 0.11]} color="#d99a58"
            selected={selected === 'displayPanelCable'} repaired={repairedComponents.includes('displayPanelCable')} removed={removedComponents.includes('displayPanelCable')} onSelect={onSelect} />}
          <mesh position={[0, 0.3, 0]} castShadow>
            <boxGeometry args={[4.6, 0.24, 3.05]} />
            <meshStandardMaterial color="#455664" metalness={0.68} roughness={0.32} />
          </mesh>
          <mesh position={[0, 0.434, 0.25]}>
            <boxGeometry args={[3.25, 0.035, 1.35]} />
            <meshStandardMaterial color="#182631" metalness={0.4} roughness={0.45} />
          </mesh>
          {Array.from({ length: 5 }, (_, row) => Array.from({ length: 13 }, (_, column) => (
            <mesh key={`${row}-${column}`} position={[-1.42 + column * 0.237, 0.46, -0.27 + row * 0.22]}>
              <boxGeometry args={[0.16, 0.025, 0.13]} />
              <meshStandardMaterial color="#a7bac3" metalness={0.35} roughness={0.55} />
            </mesh>
          )))}
          <mesh position={[0, 0.453, 1.02]}>
            <boxGeometry args={[1.05, 0.025, 0.46]} />
            <meshStandardMaterial color="#273945" roughness={0.45} />
          </mesh>
          <mesh position={[0, 0.444, -0.53]}>
            <boxGeometry args={[2.1, 0.025, 0.86]} />
            <meshStandardMaterial color="#173c35" metalness={0.42} roughness={0.46} />
          </mesh>
          <PartMesh id="battery" position={[0, 0.52, 0.74]} size={[2.15, 0.22, 0.62]} color="#42515d"
            selected={selected === 'battery'} repaired={repairedComponents.includes('battery')} removed={removedComponents.includes('battery')} onSelect={onSelect} />
          {availableComponents.includes('batteryManagement') && <PartMesh id="batteryManagement" position={[0.72, 0.68, 0.74]} size={[0.42, 0.08, 0.28]} color="#2d9c8d"
            selected={selected === 'batteryManagement'} repaired={repairedComponents.includes('batteryManagement')} removed={removedComponents.includes('batteryManagement')} onSelect={onSelect} />}
          {[-0.93, 0.93].map((x) => <group key={x} position={[x, 0.54, -0.55]}>
            <mesh><cylinderGeometry args={[0.34, 0.34, 0.1, 28]} /><meshStandardMaterial color="#566875" metalness={0.55} /></mesh>
            {[0, 1, 2].map((blade) => <mesh key={blade} position={[0, 0, 0.07]} rotation={[0, 0, blade * Math.PI * 2 / 3]}>
              <boxGeometry args={[0.11, 0.47, 0.045]} /><meshStandardMaterial color="#a6b7be" metalness={0.5} />
            </mesh>)}
          </group>)}
          {powerMode !== 'battery' && <mesh geometry={laptopCableGeometry}><meshStandardMaterial color="#e79b59" emissive="#7b4522" emissiveIntensity={0.22} /></mesh>}
          {powerMode && <LaptopPowerFlow mode={powerMode} ratio={powerRatio ?? 1} />}
          <PartMesh id="adapter" position={[-3.08, 0.22, 0.53]} size={[0.92, 0.34, 0.5]} color="#374650"
            selected={selected === 'adapter'} repaired={repairedComponents.includes('adapter')} removed={removedComponents.includes('adapter')} onSelect={onSelect} />
          {availableComponents.includes('dcJack') && <PartMesh id="dcJack" position={[-2.23, 0.45, 0.52]} size={[0.2, 0.14, 0.22]} color="#9aaeb8"
            selected={selected === 'dcJack'} repaired={repairedComponents.includes('dcJack')} removed={removedComponents.includes('dcJack')} onSelect={onSelect} />}
          {availableComponents.includes('usbPdController') && <PartMesh id="usbPdController" position={[0, 0.58, -0.53]} size={[0.46, 0.16, 0.32]} color="#2d9c8d"
            selected={selected === 'usbPdController'} repaired={repairedComponents.includes('usbPdController')} removed={removedComponents.includes('usbPdController')} onSelect={onSelect} />}
          {availableComponents.includes('usbPdCable') && <PartMesh id="usbPdCable" position={[2.48, 0.42, 0.5]} size={[0.58, 0.08, 0.12]} color="#db9254"
            selected={selected === 'usbPdCable'} repaired={repairedComponents.includes('usbPdCable')} removed={removedComponents.includes('usbPdCable')} onSelect={onSelect} />}
        </group>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.82, 0]} receiveShadow>
          <planeGeometry args={[200, 200]} /><meshStandardMaterial color="#111922" roughness={0.92} />
        </mesh>
      </>
    );
  }

  if (deviceFormFactor === 'mini-pc') {
    return (
      <>
        <StudioEnvironment />
        <color attach="background" args={['#111922']} />
        <fog attach="fog" args={['#111922', 11, 22]} />
        <ambientLight intensity={1.8} />
        <directionalLight position={[4, 8, 7]} intensity={2.2} color="#e4f4ff" castShadow />
        <pointLight position={[-3, 2.5, 3]} intensity={7} color="#20d9b4" />
        <pointLight position={[3, 3, -2]} intensity={5} color="#e17b4d" />

        <group position={[0, -0.15, 0]}>
          {/* A tight cabinet cubby makes the clearance problem visible before reading the case notes. */}
          <mesh position={[0, 1.27, -1.42]} castShadow>
            <boxGeometry args={[3.62, 2.58, 0.16]} />
            <meshStandardMaterial color="#202831" metalness={0.45} roughness={0.48} />
          </mesh>
          {[-1.74, 1.74].map((x) => <mesh key={x} position={[x, 1.27, -0.58]} castShadow>
            <boxGeometry args={[0.16, 2.58, 1.78]} />
            <meshStandardMaterial color="#35404a" metalness={0.48} roughness={0.4} />
          </mesh>)}
          <mesh position={[0, 2.49, -0.58]} castShadow>
            <boxGeometry args={[3.62, 0.16, 1.78]} />
            <meshStandardMaterial color="#49515a" metalness={0.42} roughness={0.38} />
          </mesh>
          <mesh position={[0, 0.06, -0.58]} receiveShadow>
            <boxGeometry args={[3.62, 0.12, 1.78]} />
            <meshStandardMaterial color="#303a43" roughness={0.58} />
          </mesh>
          <mesh position={[0, 2.385, -0.08]}>
            <boxGeometry args={[2.7, 0.025, 0.025]} />
            <meshStandardMaterial color="#e48e54" emissive="#8d3d20" emissiveIntensity={0.28} />
          </mesh>

          <group position={[0, 1.28, repairedComponents.includes('case') ? 0.72 : -0.55]}>
            <mesh position={[0, 0, -0.78]} castShadow>
              <boxGeometry args={[2.12, 1.53, 0.06]} />
              <meshStandardMaterial color="#222e38" metalness={0.62} roughness={0.32} />
            </mesh>
            <mesh position={[-1.075, 0, 0]} castShadow>
              <boxGeometry args={[0.06, 1.53, 1.5]} />
              <meshStandardMaterial color="#2b3741" metalness={0.6} roughness={0.34} />
            </mesh>
            {[-1.045, 1.045].map((x) => <mesh key={x} position={[x, 0, 0.77]}>
              <boxGeometry args={[0.07, 1.53, 0.06]} />
              <meshStandardMaterial color="#64717a" metalness={0.72} roughness={0.26} />
            </mesh>)}
            <mesh position={[0, 0.82, 0]} castShadow>
              <boxGeometry args={[2.13, 0.055, 1.54]} />
              <meshStandardMaterial color="#526270" metalness={0.74} roughness={0.26} />
            </mesh>
            <mesh position={[0, -0.82, 0]}>
              <boxGeometry args={[2.13, 0.055, 1.54]} />
              <meshStandardMaterial color="#35424d" metalness={0.64} roughness={0.32} />
            </mesh>
            {/* Semi-open service panel: the motherboard and cooler stay visible through the side. */}
            <mesh position={[1.105, 0, 0]} castShadow
              onClick={(event: ThreeEvent<MouseEvent>) => { event.stopPropagation(); onSelect('case'); }}
              onPointerOver={() => { document.body.style.cursor = 'pointer'; }}
              onPointerOut={() => { document.body.style.cursor = 'default'; }}>
              <boxGeometry args={[0.055, 1.53, 1.5]} />
              <meshStandardMaterial
                color={repairedComponents.includes('case') ? '#287865' : selected === 'case' ? '#397f75' : '#435362'}
                transparent
                opacity={selected === 'case' ? 0.34 : 0.22}
                metalness={0.62}
                roughness={0.28}
                emissive={repairedComponents.includes('case') || selected === 'case' ? '#0c8068' : '#000000'}
                emissiveIntensity={0.32}
              />
            </mesh>
            <mesh position={[0, 0, 0.81]}>
              <boxGeometry args={[1.98, 1.45, 0.035]} />
              <meshStandardMaterial color="#263743" metalness={0.55} roughness={0.4} />
            </mesh>
            {Array.from({ length: 8 }, (_, index) => <mesh key={index} position={[-0.72 + index * 0.205, 0, 0.84]}>
              <boxGeometry args={[0.032, 1.23, 0.018]} />
              <meshStandardMaterial color="#91a8ae" metalness={0.58} roughness={0.3} />
            </mesh>)}
            <mesh position={[-0.34, -0.2, -0.42]}>
              <boxGeometry args={[1.42, 0.08, 1.08]} />
              <meshStandardMaterial color="#17493f" metalness={0.55} roughness={0.42} />
            </mesh>
            {availableComponents.includes('cpu') && <PartMesh id="cpu" position={[0.05, 0.18, 0.08]} size={[0.46, 0.13, 0.46]} color="#9f7653"
              selected={selected === 'cpu'} repaired={repairedComponents.includes('cpu')} removed={removedComponents.includes('cpu')} onSelect={onSelect} />}
            {availableComponents.includes('cooling') && <PartMesh id="cooling" position={[0.05, 0.43, 0.08]} size={[0.76, 0.28, 0.75]} color="#657681"
              selected={selected === 'cooling'} repaired={repairedComponents.includes('cooling')} removed={removedComponents.includes('cooling')} onSelect={onSelect} />}
            {[0, 1, 2, 3, 4].map((index) => <mesh key={index} position={[0.05, 0.59 + index * 0.055, 0.08]}>
              <boxGeometry args={[0.76, 0.022, 0.75]} />
              <meshStandardMaterial color="#b2c0c4" metalness={0.7} roughness={0.24} />
            </mesh>)}
            {[0, 1, 2].map((index) => <mesh key={index} position={[0.05, 0.27, 0.08]}>
              <boxGeometry args={[0.74, 0.045, 0.04]} />
              <meshStandardMaterial color="#e39b5b" emissive="#813b1d" emissiveIntensity={0.2} />
            </mesh>)}
            <mesh position={[0.83, 0.02, -0.58]} rotation={[0, Math.PI / 2, 0]}>
              <torusGeometry args={[0.28, 0.035, 8, 28]} />
              <meshStandardMaterial color="#6c7b85" metalness={0.72} roughness={0.28} />
            </mesh>
            {[0, 1, 2, 3, 4].map((index) => <mesh key={index} position={[1.138, -0.48 + index * 0.22, -0.58]}>
              <boxGeometry args={[0.012, 0.12, 0.62]} />
              <meshStandardMaterial color="#8c9ca2" metalness={0.55} roughness={0.34} />
            </mesh>)}
          </group>

          {[-1, 0, 1].map((index) => <mesh key={index} position={[repairedComponents.includes('case') ? 1.48 : 0.95, 1.36, index * 0.28]}>
            <boxGeometry args={[0.68, 0.045, 0.045]} />
            <meshStandardMaterial
              color={repairedComponents.includes('case') ? '#67e9c6' : '#ed8057'}
              emissive={repairedComponents.includes('case') ? '#19a981' : '#b84023'}
              emissiveIntensity={0.76}
              transparent
              opacity={repairedComponents.includes('case') ? 0.92 : 0.48}
            />
          </mesh>)}
        </group>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.82, 0]} receiveShadow>
          <planeGeometry args={[200, 200]} /><meshStandardMaterial color="#111922" roughness={0.92} />
        </mesh>
      </>
    );
  }

  return (
    <>
      <StudioEnvironment />
      <color attach="background" args={['#111922']} />
      <fog attach="fog" args={['#111922', 11, 22]} />
      <ambientLight intensity={1.7} />
      <directionalLight
        position={[4, 8, 7]}
        intensity={2.1}
        color="#e4f4ff"
        castShadow
      />
      <pointLight position={[-3, 2.5, 3]} intensity={7} color="#1ed8b1" />
      <pointLight position={[3, 3, -2]} intensity={5} color="#e17b4d" />

      <group position={[0, -0.15, 0]}>
        <mesh position={[0, 1.5, -0.61]} castShadow>
          <boxGeometry args={[3.8, 4.4, 0.12]} />
          <meshStandardMaterial color="#263341" metalness={0.68} roughness={0.35} />
        </mesh>
        {[-1.85, 1.85].map((x) => (
          <mesh
            key={x}
            position={[x, 1.5, 0]}
            castShadow
            onClick={(event: ThreeEvent<MouseEvent>) => { event.stopPropagation(); onSelect('case'); }}
            onPointerOver={() => { document.body.style.cursor = 'pointer'; }}
            onPointerOut={() => { document.body.style.cursor = 'default'; }}
          >
            <boxGeometry args={[0.12, 4.4, 1.3]} />
            <meshStandardMaterial color={selected === 'case' || repairedComponents.includes('case') ? '#2d806e' : '#263341'} emissive={selected === 'case' ? caseGlow : '#000000'} emissiveIntensity={selected === 'case' || repairedComponents.includes('case') ? 0.26 : 0} metalness={0.68} roughness={0.35} />
          </mesh>
        ))}

        <mesh position={[0, 1.5, 0.68]}>
          <boxGeometry args={[3.54, 4.14, 0.07]} />
          <meshStandardMaterial
            color="#7da6b4"
            transparent
            opacity={0.1}
            metalness={0.4}
            roughness={0.2}
            depthWrite={false}
          />
        </mesh>

        <mesh position={[0, 1.5, 0.74]}>
          <boxGeometry args={[3.7, 4.3, 0.1]} />
          <meshStandardMaterial
            color={removedComponents.includes('case') ? '#ee966d' : '#243441'}
            emissive={caseGlow}
            emissiveIntensity={0.08}
            wireframe
          />
        </mesh>

        <group ref={motherboardAssembly} position={[0, 1.5, 0.18]} onClick={(event: ThreeEvent<MouseEvent>) => { event.stopPropagation(); onSelect('motherboard'); }} onPointerOver={() => { document.body.style.cursor = 'pointer'; }} onPointerOut={() => { document.body.style.cursor = 'default'; }}>
          <mesh castShadow>
            <boxGeometry args={[2.4, 3.35, 0.12]} />
          {removedComponents.includes('motherboard') ? <meshBasicMaterial color="#ffad79" wireframe transparent opacity={0.75} /> : (
              <meshStandardMaterial
                color={repairedComponents.includes('motherboard') ? '#236451' : selected === 'motherboard' ? '#68f1d1' : '#12382f'}
                emissive={selected === 'motherboard' || repairedComponents.includes('motherboard') ? '#087b69' : '#0a614d'}
                emissiveIntensity={selected === 'motherboard' ? 0.3 : repairedComponents.includes('motherboard') ? 0.2 : 0.12}
                metalness={0.45}
                roughness={0.52}
              />
            )}
          </mesh>
          {!removedComponents.includes('motherboard') && <mesh position={[-0.9, 0.1, 0.1]}>
            <boxGeometry args={[0.08, 2.65, 0.08]} />
            <meshStandardMaterial color="#38b796" emissive="#0a614d" emissiveIntensity={0.32} />
          </mesh>}
          {!removedComponents.includes('motherboard') && <group
            position={[0.78, -0.86, 0.16]}
            rotation={[Math.PI / 2, 0, 0]}
            onClick={(event: ThreeEvent<MouseEvent>) => {
              if (!availableComponents.includes('cmosBattery')) return;
              event.stopPropagation();
              onSelect('cmosBattery');
            }}
            onPointerOver={() => { if (availableComponents.includes('cmosBattery')) document.body.style.cursor = 'pointer'; }}
            onPointerOut={() => { document.body.style.cursor = 'default'; }}
          >
            {removedComponents.includes('cmosBattery') ? (
              <mesh>
                <cylinderGeometry args={[0.23, 0.23, 0.025, 32]} />
                <meshBasicMaterial color="#ffad79" wireframe transparent opacity={0.8} />
              </mesh>
            ) : (
              <>
                <mesh castShadow>
                  <cylinderGeometry args={[0.22, 0.22, 0.055, 32]} />
                  <meshStandardMaterial color={repairedComponents.includes('cmosBattery') ? '#c6eadf' : '#9caeb1'} metalness={0.86} roughness={0.24} emissive={selected === 'cmosBattery' ? '#1e8c78' : '#000000'} emissiveIntensity={selected === 'cmosBattery' ? 0.42 : 0.08} />
                </mesh>
                <mesh position={[0, 0.029, 0]}>
                  <cylinderGeometry args={[0.12, 0.12, 0.003, 24]} />
                  <meshStandardMaterial color="#e0e6d6" metalness={0.7} roughness={0.31} />
                </mesh>
              </>
            )}
          </group>}
        </group>
        {removedComponents.includes('motherboard') && <mesh position={[0, 1.5, 0.18]}>
          <boxGeometry args={[2.48, 3.42, 0.07]} />
          <meshBasicMaterial color="#ee966d" wireframe transparent opacity={0.38} />
        </mesh>}

        <PartMesh
          id="memory"
          position={[0.62, 2.18, 0.34]}
          size={[0.2, 0.9, 0.1]}
          color="#a89a67"
          selected={selected === 'memory'}
          repaired={repairedComponents.includes('memory')}
          removed={removedComponents.includes('memory')}
          installedPart={installedPart}
          onSelect={onSelect}
        />
        {availableComponents.includes('dimmChannel') && <group>
          <PartMesh
            id="dimmChannel"
            position={[0.78, 1.63, 0.44]}
            size={[0.58, 0.13, 0.12]}
            color="#27453f"
            selected={selected === 'dimmChannel'}
            repaired={repairedComponents.includes('dimmChannel')}
            removed={removedComponents.includes('dimmChannel')}
            onSelect={onSelect}
          />
          {!removedComponents.includes('dimmChannel') && [0.62, 0.93].map((x) => (
            <mesh key={x} position={[x, 1.64, 0.51]}>
              <boxGeometry args={[0.18, 0.035, 0.025]} />
              <meshStandardMaterial color={repairedComponents.includes('dimmChannel') ? '#71dec3' : '#d9b75e'} emissive={selected === 'dimmChannel' ? '#128a70' : '#000000'} emissiveIntensity={selected === 'dimmChannel' ? 0.4 : 0.05} metalness={0.6} roughness={0.32} />
            </mesh>
          ))}
        </group>}
        <PartMesh
          id="memory"
          position={[0.93, 2.18, 0.34]}
          size={[0.2, 0.9, 0.1]}
          color="#a89a67"
          selected={selected === 'memory'}
          repaired={repairedComponents.includes('memory')}
          removed={removedComponents.includes('memory')}
          installedPart={installedPart}
          onSelect={onSelect}
        />
        <PartMesh
          id="storage"
          position={[0.63, 1.55, 0.34]}
          size={[0.82, 0.2, 0.1]}
          color="#78949c"
          selected={selected === 'storage'}
          repaired={repairedComponents.includes('storage')}
          removed={removedComponents.includes('storage')}
          installedPart={installedPart}
          onSelect={onSelect}
        />

        {availableComponents.includes('networkDriver') && <PartMesh
          id="networkDriver"
          position={[-0.95, 1.08, 0.38]}
          size={[0.42, 0.3, 0.16]}
          color="#4a8d95"
          selected={selected === 'networkDriver'}
          repaired={repairedComponents.includes('networkDriver')}
          removed={removedComponents.includes('networkDriver')}
          onSelect={onSelect}
        />}

        {availableComponents.includes('network') && <PartMesh
          id="network"
          position={[0.96, 2.76, 0.36]}
          size={[0.4, 0.28, 0.14]}
          color="#537d91"
          selected={selected === 'network'}
          repaired={repairedComponents.includes('network')}
          removed={removedComponents.includes('network')}
          onSelect={onSelect}
        />}

        {availableComponents.includes('storageLink') && <M2StorageModule
          selected={selected === 'storageLink'}
          repaired={repairedComponents.includes('storageLink')}
          removed={removedComponents.includes('storageLink')}
          onSelect={() => onSelect('storageLink')}
        />}
        {availableComponents.includes('storageHeatsink') && <M2StorageHeatsink
          selected={selected === 'storageHeatsink'}
          repaired={repairedComponents.includes('storageHeatsink')}
          removed={removedComponents.includes('storageHeatsink')}
          onSelect={() => onSelect('storageHeatsink')}
        />}

        <PartMesh
          id="cpu"
          position={[-0.36, 2.35, 0.36]}
          size={[0.82, 0.64, 0.24]}
          color="#9cacb9"
          selected={selected === 'cpu'}
          repaired={repairedComponents.includes('cpu')}
          removed={removedComponents.includes('cpu')}
          onSelect={onSelect}
        />

        {!removedComponents.includes('cpu') && <mesh position={[-0.36, 2.35, 0.5]}>
          <boxGeometry args={[0.48, 0.32, 0.08]} />
          <meshStandardMaterial color="#d8e3e7" metalness={0.8} roughness={0.18} />
        </mesh>}

        {availableComponents.includes('waterPump') ? (
          <>
            <PartMesh
              id="waterPump"
              position={[-0.36, 2.35, 0.66]}
              size={[0.72, 0.34, 0.28]}
              color="#267e86"
              selected={selected === 'waterPump'}
              repaired={repairedComponents.includes('waterPump')}
              removed={removedComponents.includes('waterPump')}
              onSelect={onSelect}
            />
            <mesh position={[0.98, 2.35, 0.42]} castShadow>
              <boxGeometry args={[1.62, 0.34, 0.4]} />
              <meshStandardMaterial color="#344c59" metalness={0.72} roughness={0.34} />
            </mesh>
            {Array.from({ length: 12 }, (_, fin) => (
              <mesh key={fin} position={[0.25 + fin * 0.132, 2.35, 0.64]}>
                <boxGeometry args={[0.035, 0.26, 0.035]} />
                <meshStandardMaterial color="#9db4ba" metalness={0.54} roughness={0.38} />
              </mesh>
            ))}
            <CoolingFan
              componentId={fanComponentId}
              position={[1.02, 2.35, 0.73]}
              selected={selected === fanComponentId}
              repaired={repairedComponents.includes(fanComponentId)}
              removed={removedComponents.includes(fanComponentId)}
              onSelect={onSelect}
            />
            <mesh position={[0.2, 2.18, 0.56]} rotation={[0.08, 0, -0.08]}>
              <torusGeometry args={[0.72, 0.045, 10, 36, Math.PI * 0.72]} />
              <meshStandardMaterial color={repairedComponents.includes('waterPump') ? '#69e5c3' : '#3c9aab'} metalness={0.34} roughness={0.34} />
            </mesh>
            <mesh position={[0.2, 2.49, 0.56]} rotation={[-0.12, 0, 0.12]}>
              <torusGeometry args={[0.72, 0.045, 10, 36, Math.PI * 0.72]} />
              <meshStandardMaterial color={repairedComponents.includes('waterPump') ? '#69e5c3' : '#3c9aab'} metalness={0.34} roughness={0.34} />
            </mesh>
          </>
        ) : (
          <CoolingFan
            componentId={fanComponentId}
            position={[-0.36, 2.35, 0.62]}
            selected={selected === fanComponentId}
            repaired={repairedComponents.includes(fanComponentId)}
            removed={removedComponents.includes(fanComponentId)}
            onSelect={onSelect}
          />
        )}

        {availableComponents.includes('heatPipe') && <group>
          <PartMesh
            id="heatPipe"
            position={[0.22, 2.35, 0.69]}
            size={[1.38, 0.42, 0.18]}
            color={repairedComponents.includes('heatPipe') ? '#62b7a3' : '#b87547'}
            selected={selected === 'heatPipe'}
            repaired={repairedComponents.includes('heatPipe')}
            removed={removedComponents.includes('heatPipe')}
            onSelect={onSelect}
          />
          {!removedComponents.includes('heatPipe') && <>
            {[2.23, 2.47].map((y) => (
              <mesh key={y} position={[0.22, y, 0.78]} rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[0.035, 0.035, 1.16, 10]} />
                <meshStandardMaterial color={repairedComponents.includes('heatPipe') ? '#7bd4bf' : '#c7834e'} metalness={0.62} roughness={0.3} />
              </mesh>
            ))}
            <mesh position={[-0.35, 2.35, 0.8]}>
              <boxGeometry args={[0.24, 0.42, 0.12]} />
              <meshStandardMaterial color={repairedComponents.includes('heatPipe') ? '#7bd4bf' : '#c7834e'} metalness={0.62} roughness={0.3} />
            </mesh>
          </>}
        </group>}

        {availableComponents.includes('radiatorFins') && <group>
          <PartMesh
            id="radiatorFins"
            position={[0.98, 2.35, 0.62]}
            size={[0.66, 0.58, 0.2]}
            color={repairedComponents.includes('radiatorFins') ? '#427d6c' : '#65513d'}
            selected={selected === 'radiatorFins'}
            repaired={repairedComponents.includes('radiatorFins')}
            removed={removedComponents.includes('radiatorFins')}
            onSelect={onSelect}
          />
          {!removedComponents.includes('radiatorFins') && Array.from({ length: 9 }, (_, fin) => (
            <mesh key={fin} position={[0.72 + fin * 0.065, 2.35, 0.76]}>
              <boxGeometry args={[0.028, 0.5, 0.12]} />
              <meshStandardMaterial color={repairedComponents.includes('radiatorFins') ? '#9cd5c1' : '#9a7951'} metalness={0.48} roughness={repairedComponents.includes('radiatorFins') ? 0.35 : 0.78} />
            </mesh>
          ))}
        </group>}

        {availableComponents.includes('dustFilter') && <group>
          <PartMesh
            id="dustFilter"
            position={[1.28, 1.72, 0.78]}
            size={[0.16, 0.84, 0.54]}
            color={repairedComponents.includes('dustFilter') ? '#3c8176' : '#574638'}
            selected={selected === 'dustFilter'}
            repaired={repairedComponents.includes('dustFilter')}
            removed={removedComponents.includes('dustFilter')}
            onSelect={onSelect}
          />
          {!removedComponents.includes('dustFilter') && Array.from({ length: 8 }, (_, line) => (
            <mesh key={line} position={[1.37, 1.34 + line * 0.11, 0.79]}>
              <boxGeometry args={[0.018, 0.012, 0.48]} />
              <meshStandardMaterial color={repairedComponents.includes('dustFilter') ? '#8bd6c1' : '#a88552'} metalness={0.18} roughness={0.82} />
            </mesh>
          ))}
        </group>}

        <PartMesh
          id="gpu"
          position={[0.35, 0.75, 0.38]}
          size={[1.8, 0.62, 0.43]}
          color="#3e5365"
          selected={selected === 'gpu'}
          repaired={repairedComponents.includes('gpu')}
          removed={removedComponents.includes('gpu')}
          onSelect={onSelect}
        />

        {availableComponents.includes('gpuVrm') && <group>
          <PartMesh
            id="gpuVrm"
            position={[0.9, 0.94, 0.66]}
            size={[0.54, 0.14, 0.12]}
            color={repairedComponents.includes('gpuVrm') ? '#69d5b7' : '#d39b59'}
            selected={selected === 'gpuVrm'}
            repaired={repairedComponents.includes('gpuVrm')}
            removed={removedComponents.includes('gpuVrm')}
            onSelect={onSelect}
          />
          {!removedComponents.includes('gpuVrm') && Array.from({ length: 5 }, (_, fin) => (
            <mesh key={fin} position={[0.7 + fin * 0.1, 0.94, 0.75]}>
              <boxGeometry args={[0.035, 0.11, 0.1]} />
              <meshStandardMaterial color={repairedComponents.includes('gpuVrm') ? '#75d8bd' : '#d3a263'} metalness={0.62} roughness={0.34} />
            </mesh>
          ))}
        </group>}

        {availableComponents.includes('gpuMemory') && <group>
          <PartMesh
            id="gpuMemory"
            position={[-0.04, 0.74, 0.68]}
            size={[0.86, 0.26, 0.12]}
            color={repairedComponents.includes('gpuMemory') ? '#58b8a5' : '#bf785a'}
            selected={selected === 'gpuMemory'}
            repaired={repairedComponents.includes('gpuMemory')}
            removed={removedComponents.includes('gpuMemory')}
            onSelect={onSelect}
          />
          {!removedComponents.includes('gpuMemory') && Array.from({ length: 4 }, (_, chip) => (
            <mesh key={chip} position={[-0.36 + chip * 0.21, 0.75, 0.765]}>
              <boxGeometry args={[0.12, 0.17, 0.035]} />
              <meshStandardMaterial color={repairedComponents.includes('gpuMemory') ? '#77d9c5' : '#d49067'} metalness={0.54} roughness={0.42} />
            </mesh>
          ))}
        </group>}

        {availableComponents.includes('gpuPcieSlot') && <group>
          <PartMesh
            id="gpuPcieSlot"
            position={[0.35, 0.3, 0.62]}
            size={[1.28, 0.12, 0.16]}
            color="#26313a"
            selected={selected === 'gpuPcieSlot'}
            repaired={repairedComponents.includes('gpuPcieSlot')}
            removed={removedComponents.includes('gpuPcieSlot')}
            onSelect={onSelect}
          />
          {!removedComponents.includes('gpuPcieSlot') && Array.from({ length: 16 }, (_, lane) => (
            <mesh key={lane} position={[-0.24 + lane * 0.078, 0.3, 0.715]}>
              <boxGeometry args={[0.025, 0.035, 0.018]} />
              <meshStandardMaterial color={repairedComponents.includes('gpuPcieSlot') ? '#75d8bd' : '#cba35a'} metalness={0.68} roughness={0.31} />
            </mesh>
          ))}
        </group>}

        {!removedComponents.includes('gpu') && <mesh position={[0.35, 0.75, 0.62]}>
          <boxGeometry args={[1.47, 0.12, 0.05]} />
          <meshStandardMaterial color="#27343f" metalness={0.78} roughness={0.3} />
        </mesh>}

        {!removedComponents.includes('gpu') && [-0.12, 0.34, 0.8].map((x) => (
          <mesh key={x} position={[x, 0.75, 0.63]}>
            <torusGeometry args={[0.16, 0.025, 8, 24]} />
            <meshStandardMaterial color="#e7a36e" metalness={0.45} />
          </mesh>
        ))}

        <PartMesh
          id="psu"
          position={[0.62, -0.52, 0.32]}
          size={[1.58, 0.56, 0.6]}
          color="#202a36"
          selected={selected === 'psu'}
          repaired={repairedComponents.includes('psu')}
          removed={removedComponents.includes('psu')}
          installedPart={installedPart}
          onSelect={onSelect}
        />

        {availableComponents.includes('networkCable') && <NetworkCable
          selected={selected === 'networkCable'}
          repaired={repairedComponents.includes('networkCable')}
          removed={removedComponents.includes('networkCable')}
          onSelect={() => onSelect('networkCable')}
        />}
        {availableComponents.includes('wifiAntenna') && <WifiAntenna
          selected={selected === 'wifiAntenna'}
          repaired={repairedComponents.includes('wifiAntenna')}
          removed={removedComponents.includes('wifiAntenna')}
          onSelect={() => onSelect('wifiAntenna')}
        />}

        {!removedComponents.includes('psu') && <mesh position={[0.2, -0.51, 0.64]}>
          <circleGeometry args={[0.18, 28]} />
          <meshStandardMaterial
            color={repairedComponents.includes('psu') ? '#57ddba' : '#e98258'}
            emissive={repairedComponents.includes('psu') ? '#167d68' : '#8b3f2c'}
            emissiveIntensity={0.5}
          />
        </mesh>}

        {[-1.55, 1.55].map((x) => (
          <mesh key={x} position={[x, 1.5, 0.79]}>
            <boxGeometry args={[0.12, 4.3, 0.12]} />
            <meshStandardMaterial color="#7c8b97" metalness={0.72} roughness={0.26} />
          </mesh>
        ))}

        {[-0.57, 3.57].map((y) => (
          <mesh key={y} position={[0, y, 0.79]}>
            <boxGeometry args={[3.18, 0.12, 0.12]} />
            <meshStandardMaterial color="#7c8b97" metalness={0.72} roughness={0.26} />
          </mesh>
        ))}
      </group>

      {availableComponents.includes('displayCable') && <DisplayCable
        selected={selected === 'displayCable' || selected === 'display'}
        repaired={repairedComponents.includes('displayCable')}
        removed={removedComponents.includes('displayCable')}
        onSelect={onSelect}
      />}
      {availableComponents.includes('displayDock') && <DisplayDock
        selected={selected === 'displayDock' || selected === 'displayCable'}
        repaired={repairedComponents.includes('displayDock')}
        removed={removedComponents.includes('displayDock')}
        onSelect={onSelect}
      />}
      {availableComponents.includes('usbCable') && <UsbStorageCable
        selected={selected === 'usbCable' || selected === 'storage'}
        repaired={repairedComponents.includes('usbCable')}
        removed={removedComponents.includes('usbCable')}
        onSelect={onSelect}
      />}
      {availableComponents.includes('sataCable') && <SataStorageCable
        selected={selected === 'sataCable' || selected === 'storage'}
        repaired={repairedComponents.includes('sataCable')}
        removed={removedComponents.includes('sataCable')}
        onSelect={() => onSelect('sataCable')}
      />}
      {availableComponents.includes('gpuPowerCable') && <GpuPowerCable
        selected={selected === 'gpuPowerCable'}
        repaired={repairedComponents.includes('gpuPowerCable')}
        removed={removedComponents.includes('gpuPowerCable')}
        onSelect={onSelect}
      />}
      {availableComponents.includes('cpuPowerCable') && <CpuPowerCable
        selected={selected === 'cpuPowerCable'}
        repaired={repairedComponents.includes('cpuPowerCable')}
        removed={removedComponents.includes('cpuPowerCable')}
        onSelect={onSelect}
      />}
      {availableComponents.includes('atxPowerCable') && <AtxPowerCable
        selected={selected === 'atxPowerCable'}
        repaired={repairedComponents.includes('atxPowerCable')}
        removed={removedComponents.includes('atxPowerCable')}
        onSelect={onSelect}
      />}

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.82, 0]} receiveShadow>
        <planeGeometry args={[200, 200]} />
        <meshStandardMaterial color="#111922" roughness={0.92} />
      </mesh>
    </>
  );
}


type ComputerCanvasProps = {
  selected: ClinicComponentId;
  repairedComponents: ClinicComponentId[];
  removedComponents: ClinicComponentId[];
  availableComponents: ClinicComponentId[];
  installedPart?: BuildHardwarePart;
  onSelect: (id: ClinicComponentId) => void;
  deviceFormFactor: 'desktop' | 'laptop' | 'mini-pc';
  powerMode?: 'battery' | 'adapter';
  powerRatio?: number;
};

export default function ComputerCanvas({ selected, repairedComponents, removedComponents, availableComponents, installedPart, onSelect, deviceFormFactor, powerMode, powerRatio, controlHandle }: ComputerCanvasProps & { controlHandle: { current: ComputerSceneControls | null } }) {
  const profile = useRenderProfile();
  const [referencePart, setReferencePart] = useState<string | null>(null);
  const [showAtxReference, setShowAtxReference] = useState(false);
  const [referenceStatus, setReferenceStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  const referenceFailure = useCallback(() => {
    setReferenceStatus('failed');
    setShowAtxReference(false);
  }, []);
  const canShowAtxReference = deviceFormFactor === 'desktop' && profile.resolved !== 'performance';
  useEffect(() => {
    if (!canShowAtxReference) setShowAtxReference(false);
  }, [canShowAtxReference]);
  useEffect(() => {
    if (!showAtxReference || !canShowAtxReference || referenceStatus !== 'loading') return;
    const timeout = window.setTimeout(referenceFailure, 15000);
    return () => window.clearTimeout(timeout);
  }, [showAtxReference, canShowAtxReference, referenceStatus, referenceFailure]);

  return <div className="clinic-computer-canvas-frame">
    {showAtxReference && canShowAtxReference && referenceStatus === 'ready' && <ClinicAtxPartGuide partId={referencePart} />}
    {deviceFormFactor === 'desktop' && <div className="clinic-atx-reference-control">
      <button type="button" aria-pressed={showAtxReference && canShowAtxReference} disabled={!canShowAtxReference} onClick={() => { setReferencePart(null); setReferenceStatus('loading'); setShowAtxReference((open) => !open); }}>
        {showAtxReference && canShowAtxReference ? '返回诊断视图' : '查看通用 ATX 结构'}
      </button>
      {showAtxReference && canShowAtxReference && <span role="note">通用结构参考，不代表当前病例实机</span>}
      {showAtxReference && referenceStatus === 'loading' && <span role="status">正在载入 ATX 参考模型…</span>}
      {referenceStatus === 'failed' && <span role="alert">参考模型载入失败，已返回诊断视图。可再次尝试。</span>}
      {!canShowAtxReference && <span role="note">性能档沿用原诊断视图</span>}
    </div>}
    <Canvas
      key={profile.resolved}
      camera={{ position: [6.3, 4.2, 8], fov: 34 }}
      dpr={[1, profile.pixelRatioCap]}
      shadows={profile.shadows ? 'percentage' : false}
      gl={{ antialias: profile.antialias, alpha: false, powerPreference: profile.resolved === 'performance' ? 'low-power' : 'high-performance' }}
    >
      <RenderQualityMonitor />
      <SceneCameraControls controlHandleRef={controlHandle} />
      <ComputerScene selected={selected} repairedComponents={repairedComponents} removedComponents={removedComponents} availableComponents={availableComponents} installedPart={installedPart} deviceFormFactor={deviceFormFactor} powerMode={powerMode} powerRatio={powerRatio} onSelect={onSelect} showAtxReference={showAtxReference && canShowAtxReference} referencePart={referencePart} onReferencePick={setReferencePart} onReferenceStatus={setReferenceStatus} onReferenceFailure={referenceFailure} />
    </Canvas>
  </div>;
}
