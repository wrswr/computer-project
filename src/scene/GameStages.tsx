import { useEffect, useMemo, useRef, type RefObject } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { defenseLanes, type DefenseLane } from '../simulation/tower-defense';
import type { RepairApproach } from '../game/adventure-rules';
import { useRenderProfile } from './render-quality';

const adventureWorlds = [
  { id: 'cpu', x: -6, z: 3, color: '#ff985f' },
  { id: 'gpu', x: -3, z: 3, color: '#8e83ff' },
  { id: 'memory', x: 0, z: 3, color: '#5fe0c5' },
  { id: 'storage', x: 3, z: 3, color: '#f0c75e' },
  { id: 'cooling', x: 6, z: 3, color: '#68d4ff' },
  { id: 'psu', x: 6, z: 0, color: '#ff727c' },
  { id: 'motherboard', x: 3, z: 0, color: '#5de1a5' },
  { id: 'case', x: 0, z: 0, color: '#6bb5ff' },
  { id: 'network', x: -3, z: 0, color: '#55d9e8' },
  { id: 'firmware', x: -6, z: 0, color: '#ffb55f' },
  { id: 'operatingSystem', x: -5, z: -3, color: '#a88aff' },
  { id: 'driver', x: -1.7, z: -3, color: '#f277ba' },
  { id: 'display', x: 1.7, z: -3, color: '#64d9ff' },
] as const;

type WorldId = typeof adventureWorlds[number]['id'];
type AdventureMapProps = { selected: WorldId; completed: string[]; failedWorld: WorldId | null; repairApproach: RepairApproach; onSelect: (world: WorldId) => void; focus: boolean; dronePosition: readonly [number, number]; beaconPosition: readonly [number, number]; scanPulseId: number; scannedBeaconPosition?: readonly [number, number]; labels: RefObject<Partial<Record<WorldId, HTMLButtonElement>>>; onScanBeacon?: () => void };

function ProjectAdventureLabels({ labels, selected }: Pick<AdventureMapProps, 'labels' | 'selected'>) {
  const point = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera }) => {
    camera.updateMatrixWorld();
    for (const { id, x, z } of adventureWorlds) {
      const label = labels.current[id];
      if (!label) continue;
      point.set(x, id === selected ? 1.18 : 1.08, z).project(camera);
      label.style.left = `${(point.x + 1) * 50}%`;
      label.style.top = `${(1 - point.y) * 50}%`;
      label.style.visibility = Math.abs(point.x) <= 1 && Math.abs(point.y) <= 1 && Math.abs(point.z) <= 1 ? 'visible' : 'hidden';
    }
  });
  return null;
}

function FitAdventureCamera({ selected, focus }: { selected: WorldId; focus: boolean }) {
  const { camera, size } = useThree();
  const desiredPosition = useRef(new THREE.Vector3(0, 14, 14));
  const desiredTarget = useRef(new THREE.Vector3());
  const currentTarget = useRef(new THREE.Vector3());
  const desiredZoom = useRef(43);
  useEffect(() => {
    if (!(camera instanceof THREE.OrthographicCamera)) return;
    const world = adventureWorlds.find((item) => item.id === selected) ?? adventureWorlds[0];
    const targetX = focus ? world.x + 0.8 : 0;
    const targetZ = focus ? world.z : size.height > size.width ? 7.2 : 1.1;
    const portraitPan = focus && size.height > size.width * 1.35 ? Math.min(1, size.height / size.width * 0.42) : 0;
    const panAxis = portraitPan * Math.SQRT1_2;
    desiredPosition.current.set(targetX, focus ? 11 - panAxis : 14, targetZ + (focus ? 11 + panAxis : 14));
    desiredTarget.current.set(targetX, -panAxis, targetZ + panAxis);
    desiredZoom.current = focus
      ? Math.min(136, Math.max(size.height > size.width * 1.35 ? 80 : 96, size.width / 9.3))
      : Math.min(43, size.width / 17);
  }, [camera, selected, focus, size.width, size.height]);
  useFrame((_, delta) => {
    if (!(camera instanceof THREE.OrthographicCamera)) return;
    const blend = 1 - Math.exp(-delta * 4.2);
    camera.position.lerp(desiredPosition.current, blend);
    currentTarget.current.lerp(desiredTarget.current, blend);
    camera.lookAt(currentTarget.current);
    const zoom = THREE.MathUtils.damp(camera.zoom, desiredZoom.current, 5.5, delta);
    if (Math.abs(camera.zoom - zoom) > 0.001) {
      camera.zoom = zoom;
      camera.updateProjectionMatrix();
    }
  });
  return null;
}

function MotherboardDeck({ center }: { center: readonly [number, number] }) {
  const geometry = useMemo(() => {
    const shape = new THREE.Shape();
    shape.moveTo(-7.6, -3.8);
    shape.lineTo(5.8, -3.8);
    shape.lineTo(7.45, -2.25);
    shape.lineTo(7.45, 3.4);
    shape.lineTo(6.75, 3.95);
    shape.lineTo(-5.9, 3.95);
    shape.lineTo(-7.45, 2.4);
    shape.lineTo(-7.45, -2.55);
    shape.lineTo(-6.7, -3.2);
    shape.closePath();
    const board = new THREE.ExtrudeGeometry(shape, { depth: 0.34, bevelEnabled: true, bevelSegments: 1, bevelSize: 0.12, bevelThickness: 0.09 });
    board.computeVertexNormals();
    return board;
  }, []);
  return <group position={[center[0], -0.94, center[1]]}>
    <mesh geometry={geometry} rotation={[-Math.PI / 2, 0, 0]} castShadow receiveShadow>
      <meshStandardMaterial color="#10383e" emissive="#061a21" emissiveIntensity={0.42} roughness={0.58} metalness={0.32} />
    </mesh>
    {[-6.85, 6.85].flatMap((x) => [-3.25, 3.25].map((z) => <group key={`${x}:${z}`} position={[x, -0.51, z]}>
      <mesh><cylinderGeometry args={[0.19, 0.2, 0.08, 8]} /><meshStandardMaterial color="#273c43" metalness={0.64} roughness={0.38} /></mesh>
      <mesh position={[0, 0.045, 0]}><ringGeometry args={[0.11, 0.14, 8]} /><meshBasicMaterial color="#c88a54" /></mesh>
    </group>))}
  </group>;
}
function BoardFloor({ color = '#132b3b', center = [0, 0], mapDetails = true, imageBackedOcean = false }: { color?: string; center?: readonly [number, number]; mapDetails?: boolean; imageBackedOcean?: boolean }) {
  return (
    <group>
      {!imageBackedOcean && <MotherboardDeck center={center} />}
      <mesh position={[0, -1.25, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[80, 80]} />
        <meshStandardMaterial color={imageBackedOcean ? '#07171e' : color === '#132b3b' ? '#14556b' : color} roughness={imageBackedOcean ? 0.76 : 0.38} metalness={imageBackedOcean ? 0.04 : 0.12} transparent opacity={imageBackedOcean ? 0.22 : 0.9} />
      </mesh>
      <mesh position={[center[0], -1.08, center[1]]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[8.2, 8]} />
        <meshStandardMaterial color={imageBackedOcean ? '#0a3035' : '#217d83'} roughness={0.48} metalness={0.12} transparent opacity={imageBackedOcean ? 0.2 : 0.52} />
      </mesh>
      {[4.2, 6.2, 8.05].map((radius, index) => <mesh key={radius} position={[center[0], -1.02 + index * 0.012, center[1]]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[radius, radius + 0.045, 8]} />
        <meshBasicMaterial color={index === 2 ? '#72d9cb' : '#4b9eaa'} transparent opacity={index === 2 ? 0.42 : 0.32} />
      </mesh>)}
      {mapDetails && <>
        <mesh position={[-7.5, -1.1, 2.2]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[1.2, 1.24, 48]} /><meshBasicMaterial color="#286174" transparent opacity={0.38} /></mesh>
        <mesh position={[7.1, -1.1, -2.5]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[1.8, 1.84, 48]} /><meshBasicMaterial color="#314c7c" transparent opacity={0.35} /></mesh>
      </>}
    </group>
  );
}

function CircuitVent({ position, scale = 1 }: { position: [number, number, number]; scale?: number }) {
  return (
    <group position={position} scale={scale}>
      <mesh position={[0, 0.045, 0]} castShadow><cylinderGeometry args={[0.18, 0.23, 0.09, 6]} /><meshStandardMaterial color="#27353c" metalness={0.56} roughness={0.42} /></mesh>
      <mesh position={[0, 0.17, 0]} castShadow><cylinderGeometry args={[0.095, 0.14, 0.22, 6]} /><meshStandardMaterial color="#935d3d" metalness={0.58} roughness={0.38} /></mesh>
      <mesh position={[0, 0.3, 0]} castShadow><boxGeometry args={[0.2, 0.08, 0.2]} /><meshStandardMaterial color="#cf8a4d" metalness={0.54} roughness={0.34} /></mesh>
      <mesh position={[0, 0.37, 0]}><octahedronGeometry args={[0.085, 0]} /><meshStandardMaterial color="#70f1dc" emissive="#21d9da" emissiveIntensity={0.72} metalness={0.12} roughness={0.28} /></mesh>
      <pointLight position={[0, 0.44, 0]} color="#34e3df" intensity={0.3} distance={0.9} />
      <mesh position={[0, 0.32, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[0.15, 0.018, 5, 8]} /><meshBasicMaterial color="#f2a45e" /></mesh>
    </group>
  );
}

function RepairDrone({ color, active, repairApproach, position = [-0.47, 0.48, 0.4] }: { color: string; active: boolean; repairApproach: RepairApproach; position?: [number, number, number] }) {
  const drone = useRef<THREE.Group>(null);
  const aura = useRef<THREE.Group>(null);
  const spawnPosition = useRef(position);
  const rush = repairApproach === 'field-patch';
  const approachColor = rush ? '#ffab62' : '#63e5ca';
  useFrame(({ clock }, delta) => {
    if (drone.current) {
      drone.current.position.x = THREE.MathUtils.damp(drone.current.position.x, position[0], 12, delta);
      drone.current.position.z = THREE.MathUtils.damp(drone.current.position.z, position[2], 12, delta);
      drone.current.position.y = 0.48 + Math.sin(clock.elapsedTime * (rush ? 5.2 : 1.3)) * (rush ? 0.11 : 0.025);
      drone.current.rotation.y = Math.sin(clock.elapsedTime * (rush ? 2.1 : 0.7)) * (rush ? 0.2 : 0.08);
    }
    if (aura.current) {
      aura.current.scale.setScalar(rush ? 0.92 + Math.sin(clock.elapsedTime * 7.2) * 0.12 : 0.98 + Math.sin(clock.elapsedTime * 1.8) * 0.025);
      aura.current.rotation.y = clock.elapsedTime * (rush ? 1.4 : 0.24);
    }
  });
  return (
    <group ref={drone} position={spawnPosition.current} scale={active ? 1 : 0.8}>
      {active && <group ref={aura} position={[0, 0.04, 0]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[0.25, 0.34, 12]} /><meshBasicMaterial color={approachColor} transparent opacity={rush ? 0.86 : 0.48} toneMapped={false} /></mesh>
        <pointLight position={[0, 0.12, 0]} color={approachColor} intensity={rush ? 0.85 : 0.32} distance={1.35} />
      </group>}
      <mesh position={[0, 0.18, 0]} castShadow><boxGeometry args={[0.28, 0.27, 0.22]} /><meshStandardMaterial color="#f5d38a" metalness={0.18} roughness={0.46} /></mesh>
      <mesh position={[0, 0.4, 0]}><sphereGeometry args={[0.19, 8, 6]} /><meshStandardMaterial color="#f4e8c9" roughness={0.5} /></mesh>
      <mesh position={[0, 0.42, 0.16]}><boxGeometry args={[0.22, 0.075, 0.045]} /><meshStandardMaterial color="#1c4755" emissive={color} emissiveIntensity={active ? 0.72 : 0.35} /></mesh>
      {[-1, 1].map((side) => <group key={side} position={[side * 0.24, 0.18, 0]} rotation={[0, 0, side * -0.22]}>
        <mesh position={[side * 0.09, 0, 0]}><cylinderGeometry args={[0.025, 0.04, 0.2, 5]} /><meshStandardMaterial color="#b6d2c8" /></mesh>
        <mesh position={[side * 0.17, -0.09, 0]}><sphereGeometry args={[0.055, 6, 5]} /><meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.3} /></mesh>
      </group>)}
      <mesh position={[0, 0.64, 0]}><cylinderGeometry args={[0.025, 0.025, 0.16, 5]} /><meshStandardMaterial color="#d9d8bd" /></mesh>
      <mesh position={[0, 0.73, 0]}><sphereGeometry args={[0.055, 7, 5]} /><meshBasicMaterial color={active ? '#fff2a5' : color} /></mesh>
      {active && <pointLight position={[0, 0.38, 0.24]} color={approachColor} intensity={rush ? 0.82 : 0.44} distance={1.6} />}
    </group>
  );
}

function DriftCloud({ position, delay = 0 }: { position: [number, number, number]; delay?: number }) {
  const cloud = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (!cloud.current) return;
    cloud.current.position.y = position[1] + Math.sin(clock.elapsedTime * 0.5 + delay) * 0.12;
    cloud.current.position.x = position[0] + Math.sin(clock.elapsedTime * 0.18 + delay) * 0.22;
  });
  return <group ref={cloud} position={position}>
    {[-0.22, 0, 0.22].map((x, index) => <mesh key={x} position={[x, index === 1 ? 0.07 : 0, 0]} scale={index === 1 ? [1.35, 0.78, 0.85] : [1, 0.66, 0.72]}>
      <sphereGeometry args={[0.34, 7, 5]} /><meshStandardMaterial color="#d3f1e9" transparent opacity={0.42} roughness={1} />
    </mesh>)}
  </group>;
}

function CircuitLink({ from, to, completed, active, failed }: { from: readonly [number, number]; to: readonly [number, number]; completed: boolean; active: boolean; failed: boolean }) {
  const curve = useMemo(() => {
    const dx = to[0] - from[0];
    const dz = to[1] - from[1];
    const distance = Math.hypot(dx, dz) || 1;
    const padding = Math.min(0.96, distance * 0.34);
    const startX = from[0] + dx / distance * padding;
    const startZ = from[1] + dz / distance * padding;
    const endX = to[0] - dx / distance * padding;
    const endZ = to[1] - dz / distance * padding;
    const traceY = -0.22;
    return new THREE.CatmullRomCurve3([
      new THREE.Vector3(startX, traceY, startZ),
      new THREE.Vector3((startX + endX) / 2, traceY, (startZ + endZ) / 2),
      new THREE.Vector3(endX, traceY, endZ),
    ]);
  }, [from, to]);
  const bedGeometry = useMemo(() => new THREE.TubeGeometry(curve, 18, 0.052, 5, false), [curve]);
  const traceGeometry = useMemo(() => new THREE.TubeGeometry(curve, 18, 0.017, 5, false), [curve]);
  const pulse = useRef<THREE.Mesh>(null);
  const pulsePosition = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ clock }) => {
    if ((!active && !failed) || !pulse.current) return;
    curve.getPointAt((clock.elapsedTime * (failed ? 0.56 : 0.42)) % 1, pulsePosition);
    pulse.current.position.copy(pulsePosition);
  });
  const color = failed ? '#ff5d75' : active ? '#ffe08b' : completed ? '#4de4cf' : '#59aeb0';
  return <>
    <mesh geometry={bedGeometry}>
      <meshBasicMaterial color={failed ? '#571e32' : '#14363d'} transparent opacity={failed ? 0.48 : active ? 0.4 : 0.18} depthWrite={false} />
    </mesh>
    <mesh geometry={traceGeometry}>
      <meshBasicMaterial color={color} transparent opacity={failed ? 0.98 : active ? 0.96 : completed ? 0.82 : 0.28} depthWrite={false} toneMapped={false} />
    </mesh>
    <mesh ref={pulse} visible={active || failed} position={[0, -0.22, 0]}>
      <sphereGeometry args={[0.075, 8, 6]} />
      <meshBasicMaterial color={failed ? '#ff9cac' : '#fff0a6'} toneMapped={false} />
    </mesh>
  </>;
}
function Landmark({ world, color }: { world: WorldId; color: string }) {
  const base = <mesh position={[0, 0.18, 0]}><boxGeometry args={[0.72, 0.36, 0.56]} /><meshStandardMaterial color={color} roughness={0.5} metalness={0.28} /></mesh>;
  if (world === 'gpu') return <group>{base}{[-0.23, 0.23].map((x) => <group key={x} position={[x, 0.4, 0]}><mesh rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.16, 0.16, 0.06, 10]} /><meshStandardMaterial color="#bcb7ff" metalness={0.5} /></mesh><mesh rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[0.18, 0.025, 5, 12]} /><meshStandardMaterial color="#272d52" /></mesh></group>)}</group>;
  if (world === 'memory') return <group>{[-0.24, 0, 0.24].map((x) => <mesh key={x} position={[x, 0.41, 0]}><boxGeometry args={[0.12, 0.42, 0.2]} /><meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.18} /></mesh>)}</group>;
  if (world === 'cooling') return <group>{[-0.22, 0, 0.22].map((x) => <mesh key={x} position={[x, 0.36, 0]}><coneGeometry args={[0.13, 0.42, 5]} /><meshStandardMaterial color="#c0f2ff" roughness={0.36} /></mesh>)}</group>;
  if (world === 'storage') return <group>{base}<mesh position={[0, 0.46, 0]} rotation={[0, 0, -0.04]}><boxGeometry args={[0.65, 0.07, 0.19]} /><meshStandardMaterial color="#ffe08b" metalness={0.42} /></mesh><mesh position={[0.22, 0.51, 0]}><sphereGeometry args={[0.04, 8, 6]} /><meshBasicMaterial color="#fff0b5" /></mesh></group>;
  if (world === 'psu') return <group>{base}<mesh position={[0, 0.42, 0]}><cylinderGeometry args={[0.2, 0.2, 0.1, 8]} /><meshStandardMaterial color="#ffb3b3" /></mesh></group>;
  if (world === 'display') return <group><mesh position={[0, 0.42, 0]}><boxGeometry args={[0.56, 0.42, 0.07]} /><meshStandardMaterial color="#b5f2ff" emissive="#39c5f5" emissiveIntensity={0.3} /></mesh><mesh position={[0, 0.19, 0]}><boxGeometry args={[0.12, 0.1, 0.12]} /><meshStandardMaterial color="#647f90" /></mesh></group>;
  if (world === 'network') return <group>{base}{[-0.22, 0, 0.22].map((x) => <mesh key={x} position={[x, 0.54, 0]}><sphereGeometry args={[0.08, 7, 5]} /><meshStandardMaterial color="#a4f6ff" emissive="#54e4ff" emissiveIntensity={0.6} /></mesh>)}</group>;
  if (world === 'firmware' || world === 'operatingSystem' || world === 'driver') return <group>{base}<mesh position={[0, 0.47, 0]}><octahedronGeometry args={[0.23, 0]} /><meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.22} /></mesh></group>;
  return <group>{base}<mesh position={[0, 0.45, 0]}><boxGeometry args={[0.34, 0.14, 0.34]} /><meshStandardMaterial color="#e0e5d3" metalness={0.35} /></mesh>{[-0.2, 0.2].flatMap((x) => [-0.2, 0.2].map((z) => <mesh key={x + ':' + z} position={[x, 0.38, z]}><boxGeometry args={[0.06, 0.14, 0.06]} /><meshStandardMaterial color="#f3c66a" /></mesh>))}</group>;
}

function MissionBeacon({ position, color, dronePosition, scanPulseId, scannedPosition = position, onScan }: { position: readonly [number, number]; color: string; dronePosition: readonly [number, number]; scanPulseId: number; scannedPosition?: readonly [number, number]; onScan?: () => void }) {
  const beacon = useRef<THREE.Group>(null);
  const scanWave = useRef<THREE.Mesh>(null);
  const scanWaveMaterial = useRef<THREE.MeshBasicMaterial>(null);
  const scanBeam = useRef<THREE.Mesh>(null);
  const scanBeamMaterial = useRef<THREE.MeshBasicMaterial>(null);
  const seenPulseId = useRef(scanPulseId);
  const pulseStartedAt = useRef<number | null>(null);
  const beamStart = new THREE.Vector3(dronePosition[0], 0.65, dronePosition[1]);
  const beamEnd = new THREE.Vector3(scannedPosition[0], 0.5, scannedPosition[1]);
  const beamVector = beamEnd.clone().sub(beamStart);
  const beamLength = beamVector.length();
  const beamPosition = beamStart.clone().add(beamEnd).multiplyScalar(0.5);
  const beamQuaternion = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), beamVector.normalize());
  useFrame(({ clock }) => {
    if (beacon.current) {
      beacon.current.rotation.y = clock.elapsedTime * 0.7;
      beacon.current.scale.setScalar(0.92 + Math.sin(clock.elapsedTime * 4) * 0.08);
    }
    if (scanPulseId !== seenPulseId.current) {
      seenPulseId.current = scanPulseId;
      pulseStartedAt.current = clock.elapsedTime;
    }
    const progress = pulseStartedAt.current === null ? 1 : (clock.elapsedTime - pulseStartedAt.current) / 0.82;
    const pulseActive = progress >= 0 && progress < 1;
    if (scanWave.current) {
      scanWave.current.visible = pulseActive;
      scanWave.current.scale.setScalar(1 + Math.max(0, progress) * 2.8);
    }
    if (scanWaveMaterial.current) scanWaveMaterial.current.opacity = Math.max(0, 1 - progress);
    if (scanBeam.current) scanBeam.current.visible = pulseActive;
    if (scanBeamMaterial.current) scanBeamMaterial.current.opacity = Math.max(0, (1 - progress) * 0.68);
  });
  return <group>
    <group ref={beacon} position={[position[0], 0.38, position[1]]}>
    {onScan && <mesh position={[0, 0.18, 0]} onClick={(event) => { event.stopPropagation(); onScan(); }}>
      <sphereGeometry args={[0.29, 8, 6]} /><meshBasicMaterial visible={false} />
    </mesh>}
    <mesh rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[0.16, 0.22, 8]} /><meshBasicMaterial color={color} transparent opacity={0.9} /></mesh>
    <mesh position={[0, 0.18, 0]}><octahedronGeometry args={[0.12, 0]} /><meshStandardMaterial color="#fff0a5" emissive={color} emissiveIntensity={0.85} /></mesh>
    <mesh position={[0, 0.34, 0]}><cylinderGeometry args={[0.012, 0.035, 0.3, 6, 1, true]} /><meshBasicMaterial color={color} transparent opacity={0.34} side={THREE.DoubleSide} /></mesh>
    <pointLight position={[0, 0.2, 0]} color={color} intensity={0.8} distance={1.8} />
    </group>
    <mesh ref={scanWave} position={[scannedPosition[0], 0.45, scannedPosition[1]]} rotation={[-Math.PI / 2, 0, 0]} visible={false}><ringGeometry args={[0.17, 0.23, 16]} /><meshBasicMaterial ref={scanWaveMaterial} color="#d9ffff" transparent opacity={0} toneMapped={false} depthWrite={false} /></mesh>
    <mesh ref={scanBeam} position={beamPosition} quaternion={beamQuaternion} scale={[1, Math.max(0.001, beamLength), 1]} visible={false}><cylinderGeometry args={[0.012, 0.055, 1, 7, 1, true]} /><meshBasicMaterial ref={scanBeamMaterial} color="#93ffff" transparent opacity={0} toneMapped={false} depthWrite={false} /></mesh>
  </group>;
}

function createIslandOutline(world: WorldId) {
  const worldIndex = adventureWorlds.findIndex((item) => item.id === world);
  const sides = 8 + (worldIndex % 3);
  const offset = worldIndex * 0.417;
  const shape = new THREE.Shape();
  for (let index = 0; index < sides; index += 1) {
    const angle = index / sides * Math.PI * 2 + offset;
    const wave = (Math.sin((worldIndex + 3) * (index + 1) * 1.73) + 1) * 0.5;
    const radius = 0.76 + wave * 0.2;
    const pointX = Math.cos(angle) * radius * (1 + Math.sin(worldIndex * 0.61) * 0.08);
    const pointY = Math.sin(angle) * radius * (1 + Math.cos(worldIndex * 0.53) * 0.07);
    if (index === 0) shape.moveTo(pointX, pointY);
    else shape.lineTo(pointX, pointY);
  }
  shape.closePath();
  return shape;
}

function WorldIsland({ world, x, z, color, selected, spotlight, completed, failed, repairApproach, highDetail, onSelect, dronePosition, beaconPosition, scanPulseId = 0, scannedBeaconPosition, onScanBeacon }: { world: WorldId; x: number; z: number; color: string; selected: boolean; spotlight: boolean; completed: boolean; failed: boolean; repairApproach: RepairApproach; highDetail: boolean; onSelect?: () => void; dronePosition?: readonly [number, number]; beaconPosition?: readonly [number, number]; scanPulseId?: number; scannedBeaconPosition?: readonly [number, number]; onScanBeacon?: () => void }) {
  const island = useRef<THREE.Group>(null);
  const failurePulse = useRef<THREE.Group>(null);
  const terrain = useMemo(() => {
    const geometry = new THREE.ExtrudeGeometry(createIslandOutline(world), { depth: 0.46, steps: 1, bevelEnabled: true, bevelSegments: 1, bevelSize: 0.055, bevelThickness: 0.07, curveSegments: 1 });
    geometry.rotateX(-Math.PI / 2);
    geometry.computeVertexNormals();
    return geometry;
  }, [world]);
  const surface = useMemo(() => {
    const geometry = new THREE.ShapeGeometry(createIslandOutline(world), 1);
    geometry.rotateX(-Math.PI / 2);
    geometry.computeVertexNormals();
    return geometry;
  }, [world]);
  useEffect(() => () => { terrain.dispose(); surface.dispose(); }, [terrain, surface]);
  useFrame(({ clock }) => {
    if (island.current) island.current.position.y = 0.06 + Math.sin(clock.elapsedTime * 1.2 + x) * 0.055;
    if (failurePulse.current) {
      failurePulse.current.scale.setScalar(0.94 + Math.sin(clock.elapsedTime * 4.8) * 0.11);
      failurePulse.current.rotation.y = clock.elapsedTime * 1.1;
    }
  });
  return (
    <group ref={island} position={[x, 0, z]} scale={spotlight ? 1.14 : selected ? 1.08 : 1} onClick={onSelect ? (event) => { event.stopPropagation(); onSelect(); } : undefined}>
      {selected && <mesh position={[0, -0.03, 0]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[1.02, 1.24, 8]} /><meshBasicMaterial color="#fff0a0" /></mesh>}
      <mesh position={[0, -0.285, 0]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[0.79, 1.015, 8]} /><meshBasicMaterial color={failed ? '#ff5d75' : completed ? '#49d7bf' : selected ? '#e2a76d' : '#5b8b84'} transparent opacity={failed ? 0.9 : completed ? 0.72 : selected ? 0.78 : 0.28} depthWrite={false} /></mesh>
      {[[-1, 0], [1, 0], [0, -1], [0, 1]].map(([dockX, dockZ], index) => <mesh key={'dock-' + index} position={[dockX * 0.92, -0.263, dockZ * 0.92]}><boxGeometry args={[dockX === 0 ? 0.16 : 0.1, 0.028, dockZ === 0 ? 0.1 : 0.16]} /><meshStandardMaterial color={selected ? '#d99b63' : completed ? '#65d9b7' : '#66827b'} metalness={0.5} roughness={0.44} emissive={completed ? '#247b69' : '#1b3f3d'} emissiveIntensity={selected ? 0.32 : completed ? 0.2 : 0.08} /></mesh>)}
      <mesh position={[0, -0.45, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={[1.12, 0.82, 1]}><circleGeometry args={[0.9, 12]} /><meshBasicMaterial color="#06191d" transparent opacity={0.3} depthWrite={false} /></mesh>
      <mesh position={[0, -0.421, 0]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[0.89, 1.02, 8]} /><meshBasicMaterial color={completed ? '#49d7bf' : selected ? '#e2a76d' : '#3d908b'} transparent opacity={completed ? 0.58 : selected ? 0.56 : 0.25} depthWrite={false} /></mesh>
      <mesh geometry={terrain} position={[0, -0.15, 0]} castShadow receiveShadow><meshStandardMaterial color={completed ? '#334e49' : '#303d45'} roughness={0.74} metalness={0.16} /></mesh>
      <mesh geometry={surface} position={[0, 0.322, 0]} rotation={[0, (adventureWorlds.findIndex((item) => item.id === world) % 3) * 0.16, 0]}><meshStandardMaterial color={failed ? '#633c48' : completed ? '#426453' : selected ? '#315e5e' : '#344e4e'} roughness={0.84} metalness={0.12} /></mesh>
      {highDetail && [[-0.36, -0.44, 0.12], [0.28, -0.48, -0.22], [0.06, -0.39, 0.43]].map(([shardX, shardY, shardZ], index) => <mesh key={`shard-${index}`} position={[shardX, shardY, shardZ]} rotation={[Math.PI, index * 0.7, 0]} castShadow><coneGeometry args={[index === 1 ? 0.17 : 0.12, index === 1 ? 0.42 : 0.3, 5]} /><meshStandardMaterial color={index === 1 ? '#253c47' : '#365055'} roughness={0.82} metalness={0.12} /></mesh>)}
      <mesh position={[0, 0.412, 0]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[0.57, 0.6, 7]} /><meshBasicMaterial color={selected ? '#ffc37b' : completed ? '#53deb4' : '#39b9bd'} transparent opacity={0.86} /></mesh>
      {Array.from({ length: 7 }, (_, index) => {
        const angle = (index / 7) * Math.PI * 2;
        return <mesh key={index} position={[Math.cos(angle) * 0.67, 0.4, Math.sin(angle) * 0.67]}><boxGeometry args={[0.095, 0.024, 0.045]} /><meshStandardMaterial color="#d29355" metalness={0.62} roughness={0.35} /></mesh>;
      })}
      <CircuitVent position={[-0.42, 0.4, -0.22]} scale={0.72} />
      <CircuitVent position={[0.48, 0.4, -0.17]} scale={0.6} />
      <CircuitVent position={[0.25, 0.4, 0.42]} scale={0.52} />
      <RepairDrone color={color} active={spotlight} repairApproach={repairApproach} position={dronePosition ? [dronePosition[0], 0.48, dronePosition[1]] : undefined} />
      {spotlight && beaconPosition && <MissionBeacon position={beaconPosition} color={color} dronePosition={dronePosition ?? [0, 0]} scanPulseId={scanPulseId} scannedPosition={scannedBeaconPosition} onScan={onScanBeacon} />}
      <group position={[0, 0.22, 0]} scale={1.12}><Landmark world={world} color={color} /></group>
      {[-1, 1].map((side) => <mesh key={side} position={[side * 0.54, 0.34, 0.31]}><sphereGeometry args={[0.075, 7, 5]} /><meshStandardMaterial color={color} emissive={color} emissiveIntensity={selected ? 0.75 : 0.3} /></mesh>)}
      <mesh position={[0, 0.84, 0]}><sphereGeometry args={[failed ? 0.115 : selected ? 0.105 : 0.08, 8, 6]} /><meshBasicMaterial color={failed ? '#ff667d' : completed ? '#a9ffda' : color} /></mesh>
      {failed && <group ref={failurePulse} position={[0, 1.08, 0]}>
        <mesh><torusGeometry args={[0.22, 0.026, 6, 14]} /><meshBasicMaterial color="#ff647a" transparent opacity={0.88} toneMapped={false} /></mesh>
        <mesh position={[0, 0.04, 0]}><octahedronGeometry args={[0.1, 0]} /><meshStandardMaterial color="#ff6178" emissive="#e62950" emissiveIntensity={1.15} /></mesh>
        <pointLight position={[0, 0.08, 0]} color="#ff3f61" intensity={0.9} distance={2.4} />
      </group>}
      {completed && !failed && <mesh position={[0.52, 0.52, 0.4]}><octahedronGeometry args={[0.15, 0]} /><meshBasicMaterial color="#d7ff9b" /></mesh>}
    </group>
  );
}

function SignalRunner({ active }: { active: boolean }) {
  const orb = useRef<THREE.Mesh>(null);
  const curve = useMemo(() => new THREE.CatmullRomCurve3([
    new THREE.Vector3(-7, 0.12, 3), new THREE.Vector3(-4.2, 0.15, 3.3), new THREE.Vector3(-1.5, 0.12, 3),
    new THREE.Vector3(1.5, 0.12, 3.25), new THREE.Vector3(4.2, 0.15, 3), new THREE.Vector3(6, 0.14, 1.3),
    new THREE.Vector3(4, 0.14, 0), new THREE.Vector3(1, 0.14, 0), new THREE.Vector3(-2, 0.14, 0),
    new THREE.Vector3(-5, 0.14, 0), new THREE.Vector3(-5.4, 0.14, -2.2), new THREE.Vector3(-2, 0.14, -3),
    new THREE.Vector3(1, 0.14, -3),
  ]), []);
  useFrame(({ clock }) => { if (orb.current) { const point = curve.getPoint((clock.elapsedTime * 0.035) % 1); orb.current.position.copy(point); } });
  return <mesh ref={orb} visible={active}><sphereGeometry args={[0.11, 8, 6]} /><meshBasicMaterial color="#fff2a6" /></mesh>;
}

export function AdventureMapScene({ selected, completed, failedWorld, repairApproach, onSelect, focus, dronePosition, beaconPosition, scanPulseId, scannedBeaconPosition, labels, onScanBeacon }: AdventureMapProps) {
  const profile = useRenderProfile();
  const completedSet = new Set(completed);
  const focusWorld = adventureWorlds.find((item) => item.id === selected) ?? adventureWorlds[0];
  return (
    <Canvas key={profile.resolved} shadows={profile.shadows} orthographic camera={{ position: [0, 14, 14], zoom: 43, near: 0.1, far: 80 }} dpr={[1, profile.pixelRatioCap]} gl={{ antialias: profile.antialias, alpha: true, powerPreference: profile.resolved === 'performance' ? 'low-power' : 'high-performance' }}>
      <FitAdventureCamera selected={selected} focus={focus} />
      {!focus && <ProjectAdventureLabels labels={labels} selected={selected} />}
      <ambientLight intensity={0.82} color="#a8c6d2" />
      <directionalLight castShadow position={[-5, 10, 6]} intensity={1.55} color="#ffe0bd" shadow-mapSize-width={1024} shadow-mapSize-height={1024} />
      <pointLight position={[-5, 3, 2]} intensity={1.2} color="#23dbe8" distance={18} />
      <pointLight position={[5, 2, -2]} intensity={1.1} color="#dc854a" distance={15} />
      <BoardFloor center={focus ? [focusWorld.x, focusWorld.z] : [0, 0]} mapDetails={!focus} imageBackedOcean />
      {!focus && adventureWorlds.slice(0, -1).map((item, index) => {
        const next = adventureWorlds[index + 1];
        return <CircuitLink key={item.id} from={[item.x, item.z]} to={[next.x, next.z]} completed={completedSet.has(item.id)} active={selected === item.id && !completedSet.has(next.id)} failed={failedWorld === item.id || failedWorld === next.id} />;
      })}
      {!focus && <SignalRunner active={completed.length > 0} />}
      <DriftCloud position={[-7.4, 2.5, 4.4]} delay={0.4} />
      <DriftCloud position={[7.1, 2.8, -3.8]} delay={1.8} />
      {focus
        ? <WorldIsland world={focusWorld.id} x={focusWorld.x} z={focusWorld.z} color={focusWorld.color} selected spotlight completed={completedSet.has(focusWorld.id)} failed={failedWorld === focusWorld.id} repairApproach={repairApproach} highDetail={profile.resolved !== 'performance'} dronePosition={dronePosition} beaconPosition={beaconPosition} scanPulseId={scanPulseId} scannedBeaconPosition={scannedBeaconPosition} onScanBeacon={onScanBeacon} />
        : adventureWorlds.map((item) => <WorldIsland key={item.id} world={item.id} x={item.x} z={item.z} color={selected === item.id || completedSet.has(item.id) ? item.color : '#546f74'} selected={selected === item.id} spotlight={false} completed={completedSet.has(item.id)} failed={failedWorld === item.id} repairApproach={repairApproach} highDetail={profile.resolved !== 'performance'} onSelect={() => onSelect(item.id)} />)}
      <mesh position={[7.3, 0.02, -3.2]}><torusGeometry args={[0.48, 0.07, 5, 8]} /><meshBasicMaterial color="#83e9cf" /></mesh>
    </Canvas>
  );
}

type DefenseSceneProps = { nodes: Array<{ lane: DefenseLane; level: number } | null>; loads: Partial<Record<DefenseLane, number>>; residual: Partial<Record<DefenseLane, number>>; selectedSlot: number; engaged: boolean; integrity: number; impact: boolean; onSelectSlot: (slot: number) => void };

function DefenseNodeModel({ lane, color, height }: { lane: DefenseLane; color: string; height: number }) {
  if (lane === 'memory') {
    return <group>{[-1, 0, 1].map((offset) => <group key={offset} position={[offset * 0.2, 0, 0]}>
      <mesh position={[0, height * 0.48, 0]} castShadow><boxGeometry args={[0.13, height * 0.9, 0.26]} /><meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.18} metalness={0.18} /></mesh>
      <mesh position={[0, height * 0.83, 0.14]}><boxGeometry args={[0.08, 0.1, 0.035]} /><meshBasicMaterial color="#fff0a5" /></mesh>
    </group>)}</group>;
  }
  if (lane === 'gpu') {
    return <group>
      <mesh position={[0, 0.24, 0]} castShadow><boxGeometry args={[0.95, 0.3, 0.55]} /><meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.16} metalness={0.3} /></mesh>
      {[-0.25, 0.25].map((offset) => <group key={offset} position={[offset, 0.43, 0]}><mesh><cylinderGeometry args={[0.16, 0.16, 0.06, 10]} /><meshStandardMaterial color="#e4e1ff" metalness={0.45} /></mesh><mesh><torusGeometry args={[0.17, 0.025, 5, 10]} /><meshBasicMaterial color={color} /></mesh></group>)}
      <mesh position={[0, 0.52, 0]}><octahedronGeometry args={[0.11, 0]} /><meshBasicMaterial color="#fff0a5" /></mesh>
    </group>;
  }
  if (lane === 'storage') {
    return <group>
      <mesh position={[0, 0.22, 0]} castShadow><boxGeometry args={[0.66, 0.27, 0.5]} /><meshStandardMaterial color={color} metalness={0.36} roughness={0.4} /></mesh>
      <mesh position={[0, 0.42, 0]}><cylinderGeometry args={[0.2, 0.2, 0.07, 10]} /><meshStandardMaterial color="#f4df9e" metalness={0.5} /></mesh>
      <mesh position={[0, 0.47, 0]}><sphereGeometry args={[0.065, 8, 6]} /><meshBasicMaterial color="#fff0a5" /></mesh>
    </group>;
  }
  if (lane === 'cooling') {
    return <group>
      <mesh position={[0, 0.18, 0]} castShadow><boxGeometry args={[0.64, 0.25, 0.52]} /><meshStandardMaterial color="#537c83" metalness={0.3} /></mesh>
      {[-0.23, 0, 0.23].map((offset) => <mesh key={offset} position={[offset, 0.52, 0]}><boxGeometry args={[0.09, 0.48, 0.38]} /><meshStandardMaterial color={color} metalness={0.5} /></mesh>)}
      <mesh position={[0, 0.82, 0]}><cylinderGeometry args={[0.18, 0.18, 0.08, 8]} /><meshBasicMaterial color="#c8f3ff" /></mesh>
    </group>;
  }
  if (lane === 'psu') {
    return <group>
      <mesh position={[0, height * 0.48, 0]} castShadow><boxGeometry args={[0.56, height * 0.9, 0.52]} /><meshStandardMaterial color={color} metalness={0.28} /></mesh>
      <mesh position={[0, height * 0.48, 0.27]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.17, 0.17, 0.04, 10]} /><meshStandardMaterial color="#f1d99c" /></mesh>
      <mesh position={[0, height + 0.1, 0]}><octahedronGeometry args={[0.12, 0]} /><meshBasicMaterial color="#fff0a5" /></mesh>
    </group>;
  }
  return <group>
    <mesh position={[0, height * 0.48, 0]} castShadow><boxGeometry args={[0.58, height * 0.9, 0.58]} /><meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.13} metalness={0.3} /></mesh>
    <mesh position={[0, height + 0.11, 0]}><cylinderGeometry args={[0.24, 0.24, 0.08, 8]} /><meshStandardMaterial color="#e4d79d" metalness={0.42} /></mesh>
    <mesh position={[0, height + 0.26, 0]}><octahedronGeometry args={[0.16, 0]} /><meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.6} /></mesh>
  </group>;
}

function DefenseTower({ x, node, selected, onSelect }: { x: number; node: { lane: DefenseLane; level: number } | null; selected: boolean; onSelect: () => void }) {
  const towerColor: Record<string, string> = { memory: '#5de0c5', storage: '#ffd369', cpu: '#ff9b61', gpu: '#a194ff', cooling: '#71dbff', psu: '#ff7887' };
  const color = node ? towerColor[node.lane] ?? '#75e3ce' : '#4d7380';
  const height = node?.level === 2 ? 0.92 : 0.65;
  return (
    <group position={[x, 0, 1.25]} onClick={(event) => { event.stopPropagation(); onSelect(); }}>
      <mesh position={[0, 0.04, 0]}><cylinderGeometry args={[0.9, 1.05, 0.2, 8]} /><meshStandardMaterial color={selected ? '#756d4b' : '#315a62'} /></mesh>
      {node ? <DefenseNodeModel lane={node.lane} color={color} height={height} /> : <mesh position={[0, 0.24, 0]}><torusGeometry args={[0.3, 0.045, 5, 8]} /><meshBasicMaterial color="#9ac4bb" /></mesh>}
      <mesh position={[0, 0.014, 0]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[0.75, 0.87, 8]} /><meshBasicMaterial color={selected ? '#fff0a0' : color} /></mesh>
      {node?.level === 2 && <mesh position={[0, 0.82, 0]}><torusGeometry args={[0.65, 0.035, 5, 10]} /><meshBasicMaterial color="#fff0a0" /></mesh>}
    </group>
  );
}


const defenseLaneColors: Record<DefenseLane, string> = {
  memory: '#5de0c5',
  storage: '#ffd369',
  cpu: '#ff9b61',
  gpu: '#a194ff',
  cooling: '#71dbff',
  psu: '#ff7887',
};
const defenseLaneRouteZ: Record<DefenseLane, number> = {
  memory: -0.1,
  storage: 0.05,
  cpu: 0.2,
  gpu: 0.35,
  cooling: 0.5,
  psu: 0.2,
};

function IncomingPackets({ active, nodes, loads, residual }: {
  active: boolean;
  nodes: Array<{ lane: DefenseLane; level: number } | null>;
  loads: Partial<Record<DefenseLane, number>>;
  residual: Partial<Record<DefenseLane, number>>;
}) {
  const packets = useMemo(() => defenseLanes.flatMap((lane, laneIndex) => {
    const pressure = Math.max(loads[lane] ?? 0, residual[lane] ?? 0);
    if (pressure <= 0) return [];
    const count = pressure;
    const leaking = residual[lane] ?? 0;
    const slotIndex = nodes.findIndex((node) => node?.lane === lane);
    return Array.from({ length: count }, (_, packetIndex) => ({
      lane,
      slotIndex,
      blocked: slotIndex >= 0 && packetIndex < count - leaking,
      delay: laneIndex * 0.12 + packetIndex * 0.055,
    }));
  }), [loads, residual, nodes]);
  const refs = useRef<Array<THREE.Mesh | null>>([]);
  useFrame(({ clock }) => {
    packets.forEach((packet, index) => {
      const mesh = refs.current[index];
      if (!mesh) return;
      const t = (clock.elapsedTime * 0.55 + packet.delay) % 1;
      const interceptorX = [-4.4, 0, 4.4][packet.slotIndex] ?? 7.05;
      const pathDistance = t * 15.75;
      const interceptAt = (interceptorX + 7.1) / 15.75;
      mesh.visible = active && !(packet.blocked && t > interceptAt);
      const turn = Math.max(0, (pathDistance - 14.2) / 1.55);
      mesh.position.set(
        -7.1 + Math.min(pathDistance, 14.2),
        0.25 + Math.sin(t * Math.PI * 8) * 0.07,
        THREE.MathUtils.lerp(defenseLaneRouteZ[packet.lane], -1.35, turn),
      );
      mesh.rotation.set(t * 4, t * 5, t * 3);
      mesh.scale.setScalar(0.82 + Math.min(loads[packet.lane] ?? 0, 5) * 0.08);
    });
    refs.current.slice(packets.length).forEach((mesh) => { if (mesh) mesh.visible = false; });
  });
  return <>{packets.map((packet, index) => <mesh key={packet.lane + ':' + index} ref={(mesh) => { refs.current[index] = mesh; }} visible={false}>
    <icosahedronGeometry args={[0.13, 0]} />
    <meshStandardMaterial color={defenseLaneColors[packet.lane]} emissive={defenseLaneColors[packet.lane]} emissiveIntensity={0.48} toneMapped={false} />
  </mesh>)}</>;
}

function DefenseBolts({ nodes, active, loads, residual }: {
  nodes: Array<{ lane: DefenseLane; level: number } | null>;
  active: boolean;
  loads: Partial<Record<DefenseLane, number>>;
  residual: Partial<Record<DefenseLane, number>>;
}) {
  const bolts = useRef<Array<THREE.Mesh | null>>([null, null, null]);
  const starts = [-4.4, 0, 4.4];
  useFrame(({ clock }) => {
    bolts.current.forEach((bolt, index) => {
      if (!bolt) return;
      const node = nodes[index];
      if (!node) { bolt.visible = false; return; }
      const pressure = Math.max(loads[node.lane] ?? 0, residual[node.lane] ?? 0);
      const t = (clock.elapsedTime * (node.level === 2 ? 1.45 : 1.12) + index * 0.29) % 1;
      bolt.visible = active && pressure > 0;
      bolt.position.set(starts[index], 0.58 + Math.sin(t * Math.PI * 2) * 0.08, 1.12 + (defenseLaneRouteZ[node.lane] - 1.12) * t);
      bolt.rotation.set(0.7, t * 5, t * 3);
      bolt.scale.setScalar((node.level === 2 ? 1.25 : 1) * (0.82 + Math.min(pressure, 5) * 0.06));
    });
  });
  return <>{starts.map((x, index) => {
    const lane = nodes[index]?.lane ?? 'memory';
    const color = defenseLaneColors[lane];
    return <mesh key={x} ref={(mesh) => { bolts.current[index] = mesh; }} visible={false}>
      <icosahedronGeometry args={[0.15, 0]} />
      <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.86} toneMapped={false} />
    </mesh>;
  })}</>;
}

function DefenseCore({ integrity, impact }: { integrity: number; impact: boolean }) {
  const shield = useRef<THREE.Mesh>(null);
  const ring = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    const safeRatio = Math.max(0, Math.min(100, integrity)) / 100;
    const pulse = 1 + Math.sin(clock.elapsedTime * (integrity < 45 ? 4.2 : 2.1)) * 0.045;
    if (shield.current) {
      shield.current.scale.setScalar(pulse * (0.78 + safeRatio * 0.1));
      const material = shield.current.material as THREE.MeshStandardMaterial;
      material.color.set(impact || integrity < 45 ? '#ff7880' : '#7af2d2');
      material.opacity = integrity < 45 ? 0.08 + Math.abs(Math.sin(clock.elapsedTime * 4.2)) * 0.13 : 0.13 + safeRatio * 0.08;
    }
    if (ring.current) ring.current.rotation.y = clock.elapsedTime * 0.7;
  });
  return <group position={[7.2, 0.31, -1.35]}>
    <mesh position={[0, 0.03, 0]}><cylinderGeometry args={[0.52, 0.68, 0.62, 6]} /><meshStandardMaterial color={impact || integrity < 45 ? '#ec5968' : '#4fd9b6'} emissive={impact || integrity < 45 ? '#e4425c' : '#39cfa9'} emissiveIntensity={impact ? 0.72 : 0.32} /></mesh>
    <mesh ref={shield} position={[0, 0.34, 0]}><sphereGeometry args={[0.72, 10, 8]} /><meshStandardMaterial color="#7af2d2" emissive="#4fe4c6" emissiveIntensity={0.5} transparent opacity={0.18} depthWrite={false} /></mesh>
    <mesh ref={ring} position={[0, 0.34, 0]}><torusGeometry args={[0.73, 0.055, 5, 10]} /><meshBasicMaterial color={impact || integrity < 45 ? '#ff6c75' : '#80f2cb'} /></mesh>
  </group>;
}

function DefenseVent({ position, color }: { position: [number, number, number]; color: string }) {
  return <group position={position}>
    <mesh position={[0, 0.09, 0]} castShadow><boxGeometry args={[1.24, 0.18, 0.72]} /><meshStandardMaterial color="#28606b" metalness={0.38} roughness={0.48} /></mesh>
    {[-2, -1, 0, 1, 2].map((fin) => <mesh key={fin} position={[fin * 0.19, 0.26, 0]} rotation={[0, 0, -0.12]} castShadow><boxGeometry args={[0.075, 0.3, 0.5]} /><meshStandardMaterial color={color} metalness={0.48} roughness={0.35} emissive={color} emissiveIntensity={0.08} /></mesh>)}
    <mesh position={[0, 0.13, 0.39]}><boxGeometry args={[0.52, 0.08, 0.055]} /><meshBasicMaterial color="#ffe49a" /></mesh>
    <mesh position={[0, 0.39, 0]}><sphereGeometry args={[0.07, 7, 5]} /><meshBasicMaterial color="#fff0a5" /></mesh>
  </group>;
}

function DefenseCitadel() {
  return <group position={[6.12, 0, -1.15]}>
    <mesh position={[0, 0.1, 0]} castShadow receiveShadow><cylinderGeometry args={[1.47, 1.68, 0.22, 8]} /><meshStandardMaterial color="#365e66" metalness={0.32} roughness={0.56} /></mesh>
    <mesh position={[0, 0.23, 0]}><cylinderGeometry args={[1.31, 1.43, 0.11, 8]} /><meshStandardMaterial color="#d7b977" metalness={0.15} roughness={0.72} /></mesh>
    <mesh position={[-0.35, 0.45, 0.15]} castShadow><boxGeometry args={[1.15, 0.36, 1.06]} /><meshStandardMaterial color="#476e72" metalness={0.34} roughness={0.42} /></mesh>
    <mesh position={[-0.35, 0.66, 0.15]}><boxGeometry args={[0.82, 0.09, 0.76]} /><meshStandardMaterial color="#213f4e" metalness={0.45} roughness={0.35} /></mesh>
    <mesh position={[-0.35, 0.74, 0.15]}><boxGeometry args={[0.52, 0.045, 0.48]} /><meshStandardMaterial color="#5ce0bd" emissive="#4bd7b1" emissiveIntensity={0.38} metalness={0.22} /></mesh>
    <mesh position={[-0.35, 0.83, 0.15]}><octahedronGeometry args={[0.14, 0]} /><meshStandardMaterial color="#fff0a5" emissive="#ffe28d" emissiveIntensity={0.48} /></mesh>
    {[-0.9, 0.2].map((x) => <group key={x} position={[x, 0.28, -0.53]}>
      <mesh position={[0, 0.25, 0]} castShadow><boxGeometry args={[0.13, 0.46, 0.13]} /><meshStandardMaterial color="#8de4cf" metalness={0.3} emissive="#50daba" emissiveIntensity={0.18} /></mesh>
      <mesh position={[0, 0.5, 0]}><sphereGeometry args={[0.09, 7, 5]} /><meshBasicMaterial color="#e5ffe1" /></mesh>
    </group>)}
    <mesh position={[-0.05, 0.245, 0.1]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[1.06, 1.1, 8]} /><meshBasicMaterial color="#9ef5d7" transparent opacity={0.72} /></mesh>
  </group>;
}

function DefenseDeck() {
  const crystals = [[-6.35, -3.35], [-5.9, 3.1], [5.7, 3.45], [3.2, -4.5]] as const;
  return <group>
    <mesh position={[0, -0.58, 0]} castShadow receiveShadow><cylinderGeometry args={[8.05, 8.7, 0.72, 10]} /><meshStandardMaterial color="#3b4545" roughness={0.95} /></mesh>
    <mesh position={[0, -0.17, 0]}><cylinderGeometry args={[8.08, 8.18, 0.16, 10]} /><meshStandardMaterial color="#94603b" roughness={0.8} /></mesh>
    <mesh position={[0, -0.07, 0]} receiveShadow><cylinderGeometry args={[7.96, 8.08, 0.13, 10]} /><meshStandardMaterial color="#485d59" roughness={0.92} /></mesh>
    <mesh position={[0, 0.005, 0]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[7.15, 7.22, 10]} /><meshBasicMaterial color="#c88448" transparent opacity={0.7} /></mesh>
    <mesh position={[0, 0.02, 0.2]}><boxGeometry args={[14.3, 0.08, 0.76]} /><meshStandardMaterial color="#173b45" roughness={0.55} metalness={0.2} /></mesh>
    <mesh position={[0, 0.07, 0.2]}><boxGeometry args={[14.2, 0.025, 0.12]} /><meshBasicMaterial color="#f08a3e" /></mesh>
    <mesh position={[7.1, 0.03, -0.58]}><boxGeometry args={[0.5, 0.09, 2.05]} /><meshStandardMaterial color="#173b45" roughness={0.55} metalness={0.2} /></mesh>
    <mesh position={[7.1, 0.08, -0.58]}><boxGeometry args={[0.12, 0.025, 2.0]} /><meshBasicMaterial color="#f08a3e" /></mesh>
    {[-5.7, -3.1, -0.5, 2.1, 4.7].map((x) => <mesh key={x} position={[x, 0.105, 0.2]} rotation={[0, 0, -Math.PI / 2]}><coneGeometry args={[0.12, 0.3, 4]} /><meshBasicMaterial color="#fff0a5" /></mesh>)}
    {crystals.map(([x, z], index) => <mesh key={index} position={[x, 0.16, z]} rotation={[0.2, index, 0]}><dodecahedronGeometry args={[0.42, 0]} /><meshStandardMaterial color={index % 2 ? '#596960' : '#586a70'} roughness={0.9} /></mesh>)}
    <mesh position={[-7.05, 0.14, 0.2]}><torusGeometry args={[0.42, 0.07, 6, 10]} /><meshBasicMaterial color="#fff0a5" /></mesh>
  </group>;
}

function FitDefenseCamera() {
  const { camera, size } = useThree();
  useEffect(() => {
    if (!(camera instanceof THREE.OrthographicCamera)) return;
    // Fit the island and leave room for the status and deployment controls.
    camera.zoom = Math.max(1, Math.min(41, (size.width - 24) / 18, (size.height - 106) / 14));
    camera.updateProjectionMatrix();
  }, [camera, size.width, size.height]);
  return null;
}

export function DefenseMapScene({ nodes, loads, residual, selectedSlot, engaged, integrity, impact, onSelectSlot }: DefenseSceneProps) {
  const profile = useRenderProfile();
  return (
    <Canvas key={profile.resolved} shadows={profile.shadows} orthographic camera={{ position: [0, 11, 12], zoom: 41, near: 0.1, far: 80 }} dpr={[1, profile.pixelRatioCap]} gl={{ antialias: profile.antialias, alpha: true, powerPreference: profile.resolved === 'performance' ? 'low-power' : 'high-performance' }}>
      <FitDefenseCamera />
      <color attach="background" args={['#257e8e']} />
      <ambientLight intensity={1.35} />
      <directionalLight castShadow position={[-4, 9, 5]} intensity={2.4} color="#fff5d4" shadow-mapSize-width={1024} shadow-mapSize-height={1024} />
      <pointLight position={[-4, 4, 1]} intensity={1.35} color="#57e0c9" distance={15} />
      <BoardFloor color="#198695" />
      <DefenseDeck />
      <DefenseVent position={[-5.65, 0, -3.65]} color="#7ee5d1" />
      <DefenseVent position={[-1.95, 0, -3.9]} color="#9ad8ff" />
      <DefenseVent position={[2.1, 0, -3.85]} color="#a89aff" />
      <DefenseVent position={[4.65, 0, 3.85]} color="#ffd27a" />
      <DefenseCitadel />
      {nodes.map((node, index) => <DefenseTower key={index} x={[-4.4, 0, 4.4][index]} node={node} selected={selectedSlot === index} onSelect={() => onSelectSlot(index)} />)}
      <IncomingPackets active={engaged} nodes={nodes} loads={loads} residual={residual} />
      <DefenseBolts nodes={nodes} active={engaged} loads={loads} residual={residual} />
      <DefenseCore integrity={integrity} impact={impact} />
    </Canvas>
  );
}

type ArenaNodeId = 'cpu' | 'gpu' | 'memory' | 'storage' | 'psu' | 'cooling';
type ArenaSceneProps = { root: ArenaNodeId; predictionLocked: boolean; completed: boolean };

function ArenaCameraFit() {
  const camera = useThree((state) => state.camera);
  const size = useThree((state) => state.size);
  useEffect(() => {
    if (!(camera instanceof THREE.OrthographicCamera)) return;
    const fitScale = Math.min(1, size.width / 1260, size.height / 290);
    // oxlint-disable-next-line react/immutability -- R3F camera zoom is mutable scene state and must track the viewport.
    camera.zoom = 42 * fitScale;
    camera.updateProjectionMatrix();
  }, [camera, size.height, size.width]);
  return null;
}

function ArenaTarget({ x, z, color, focus, type }: { x: number; z: number; color: string; focus: boolean; type: ArenaNodeId }) {
  const group = useRef<THREE.Group>(null);
  useFrame(({ clock }) => { if (group.current) group.current.position.y = 0.1 + Math.sin(clock.elapsedTime * 1.7 + x) * 0.06; });
  return <group ref={group} position={[x, 0, z]}><mesh position={[0, 0.03, 0]}><cylinderGeometry args={[0.76, 0.9, 0.18, 6]} /><meshStandardMaterial color={focus ? '#773e45' : '#1c4a59'} /></mesh><mesh position={[0, 0.46, 0]}><boxGeometry args={type === 'gpu' ? [0.74, 0.27, 0.32] : type === 'memory' ? [0.16, 0.48, 0.2] : [0.46, 0.46, 0.46]} /><meshStandardMaterial color={color} emissive={focus ? color : '#000000'} emissiveIntensity={focus ? 0.34 : 0.06} /></mesh>{type === 'gpu' && [-0.2, 0.2].map((dx) => <mesh key={dx} position={[dx, 0.48, 0.18]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.11, 0.11, 0.06, 8]} /><meshBasicMaterial color="#eee7ff" /></mesh>)}{type === 'storage' && <mesh position={[0.18, 0.71, 0]}><sphereGeometry args={[0.04, 7, 5]} /><meshBasicMaterial color="#fff0a5" /></mesh>}{type === 'psu' && <mesh position={[0, 0.75, 0]}><torusGeometry args={[0.16, 0.035, 5, 8]} /><meshBasicMaterial color="#ffe2a1" /></mesh>}{type === 'cooling' && <mesh position={[0, 0.75, 0]}><coneGeometry args={[0.17, 0.3, 5]} /><meshBasicMaterial color="#c5f4ff" /></mesh>}<mesh position={[0, 0.78, 0]}><sphereGeometry args={[0.055, 7, 5]} /><meshBasicMaterial color={focus ? '#fff2a5' : color} /></mesh></group>;
}

export function ArenaScene({ root, predictionLocked, completed }: ArenaSceneProps) {
  const profile = useRenderProfile();
  const active = root;
  return (
    <Canvas key={profile.resolved} shadows={profile.shadows} orthographic camera={{ position: [0, 12, 12], zoom: 42, near: 0.1, far: 80 }} dpr={[1, profile.pixelRatioCap]} gl={{ antialias: profile.antialias, alpha: true, powerPreference: profile.resolved === 'performance' ? 'low-power' : 'high-performance' }}>
      <ArenaCameraFit />
      <ambientLight intensity={1.3} />
      <directionalLight castShadow position={[-5, 9, 6]} intensity={2} color="#fff0dc" shadow-mapSize-width={1024} shadow-mapSize-height={1024} />
      <mesh position={[0, -0.3, 0]}><cylinderGeometry args={[6.5, 6.9, 0.42, 8]} /><meshStandardMaterial color="#253c4d" /></mesh>
      <mesh position={[0, -0.055, 0]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[4.3, 4.38, 8]} /><meshBasicMaterial color={completed ? '#69f0c5' : predictionLocked ? '#ffd06b' : '#52778b'} /></mesh>
      <mesh position={[0, 0.1, 0]}><cylinderGeometry args={[1.05, 1.25, 0.38, 6]} /><meshStandardMaterial color="#395e6a" /></mesh>
      <mesh position={[0, 0.47, 0]}><octahedronGeometry args={[0.57, 0]} /><meshStandardMaterial color={completed ? '#80f3c8' : '#f1bb69'} emissive="#e9a64f" emissiveIntensity={0.26} /></mesh>
      <mesh position={[0, 0.99, 0]}><torusGeometry args={[0.81, 0.045, 5, 8]} /><meshBasicMaterial color={completed ? '#8ff6cf' : '#ffcc74'} /></mesh>
      <ArenaTarget x={-3.3} z={-1.6} type="cpu" color="#ff9a62" focus={active === 'cpu'} />
      <ArenaTarget x={3.3} z={-1.6} type="gpu" color="#a194ff" focus={active === 'gpu'} />
      <ArenaTarget x={0} z={3} type="memory" color="#64e1bf" focus={active === 'memory'} />
      <ArenaTarget x={-4.3} z={2.1} type="storage" color="#ffd369" focus={active === 'storage'} />
      <ArenaTarget x={4.3} z={2.1} type="psu" color="#ff7887" focus={active === 'psu'} />
      <ArenaTarget x={0} z={-4.1} type="cooling" color="#71dbff" focus={active === 'cooling'} />
    </Canvas>
  );
}

