import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

import type { HardwarePart } from '../content/hardware';
import type { ComponentId } from '../game/types';
import { useRenderProfile } from './render-quality';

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

function replacementAccent(part?: HardwarePart): string | undefined {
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
  id: ComponentId;
  position: [number, number, number];
  size: [number, number, number];
  color: string;
  selected: boolean;
  repaired: boolean;
  removed: boolean;
  installedPart?: HardwarePart;
  onSelect: (id: ComponentId) => void;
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

function CoolingFan({
  position,
  selected,
  repaired,
  removed,
  onSelect,
}: {
  position: [number, number, number];
  selected: boolean;
  repaired: boolean;
  removed: boolean;
  onSelect: (id: ComponentId) => void;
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
        onClick={(event: ThreeEvent<MouseEvent>) => { event.stopPropagation(); onSelect('cooling'); }}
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

function ComputerScene({
  selected,
  repairedComponents,
  removedComponents,
  installedPart,
  onSelect,
}: {
  selected: ComponentId;
  repairedComponents: ComponentId[];
  removedComponents: ComponentId[];
  installedPart?: HardwarePart;
  onSelect: (id: ComponentId) => void;
}) {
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

  return (
    <>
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

        <CoolingFan
          position={[-0.36, 2.35, 0.62]}
          selected={selected === 'cooling'}
          repaired={repairedComponents.includes('cooling')}
          removed={removedComponents.includes('cooling')}
          onSelect={onSelect}
        />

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

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.82, 0]} receiveShadow>
        <planeGeometry args={[200, 200]} />
        <meshStandardMaterial color="#111922" roughness={0.92} />
      </mesh>
    </>
  );
}


type ComputerCanvasProps = {
  selected: ComponentId;
  repairedComponents: ComponentId[];
  removedComponents: ComponentId[];
  installedPart?: HardwarePart;
  onSelect: (id: ComponentId) => void;
};

export default function ComputerCanvas({ selected, repairedComponents, removedComponents, installedPart, onSelect, controlHandle }: ComputerCanvasProps & { controlHandle: { current: ComputerSceneControls | null } }) {
  const profile = useRenderProfile();

  return (
    <Canvas
      key={profile.resolved}
      camera={{ position: [6.3, 4.2, 8], fov: 34 }}
      dpr={[1, profile.pixelRatioCap]}
      shadows={profile.shadows}
      gl={{ antialias: profile.antialias, alpha: false, powerPreference: profile.resolved === 'performance' ? 'low-power' : 'high-performance' }}
    >
      <SceneCameraControls controlHandleRef={controlHandle} />
      <ComputerScene selected={selected} repairedComponents={repairedComponents} removedComponents={removedComponents} installedPart={installedPart} onSelect={onSelect} />
    </Canvas>
  );
}
