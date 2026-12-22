import { Suspense, lazy, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { GameCanvas as Canvas } from './GameCanvas';
import { StudioEnvironment } from './StudioEnvironment';
import * as THREE from 'three';
import { defenseLanes, type DefenseLane } from '../simulation/tower-defense';
import { scanBeaconPosition, type RepairApproach } from '../game/adventure-rules';
import { adventureBusEdgeKey, getAdventureBusPulsePhase, hardwareBusLinks } from '../game/adventure-bus';
import { useRenderProfile } from './render-quality';
import { RenderQualityMonitor } from './RenderQualityMonitor';
import { DefenseFeedback, useDefenseReducedMotion, type DefenseActionCue } from './DefenseFeedback';
import type { SimulationComponentId } from '../simulation/engine';
import { AdventureLandmarkModel, ArenaHardwareModel } from './ArenaHardwareModel';
import { MotherboardTerrain } from './MotherboardTerrain';
import { usePcbSurfaceTexture } from './pcb-surface-texture';
import { RepairDroneModel } from './RepairDroneModel';
import { CoreHardwareLandmark, CoreHardwareLandmarkBase } from './CoreHardwareLandmarks';
import { StorageThermalPowerLandmark } from './StorageThermalPowerLandmarks';
import { PlatformLandmarkDetails } from './PlatformLandmarkDetails';
import { AdventureLandmarkSignal, type AdventureLandmarkCue } from './AdventureLandmarkSignal';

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

const DefenseLeviathan = lazy(() => import('./DefenseLeviathan'));

type WorldId = typeof adventureWorlds[number]['id'];
type AdventureMapProps = { returnedRoute?: { from: WorldId; to: WorldId } | null; selected: WorldId; completed: string[]; unlockedWorlds: readonly WorldId[]; nextUnlockWorld: WorldId | null; failedWorld: WorldId | null; repairApproach: RepairApproach; onSelect: (world: WorldId) => void; focus: boolean; dronePosition: readonly [number, number]; droneFlightPath?: readonly (readonly [number, number])[]; beaconPosition: readonly [number, number]; scanPulseId: number; clearPulseId: number; clearPulseWorld: WorldId | null; scannedBeaconPosition?: readonly [number, number]; labels: RefObject<Partial<Record<WorldId, HTMLButtonElement>>>; onScanBeacon?: () => void; busXray: boolean; traceComponents: readonly WorldId[]; traceRevealed: boolean; traceCompleted: boolean; observedComponents?: readonly SimulationComponentId[]; judgmentPulseId?: number; judgmentAccepted?: boolean; ghostDronePosition?: readonly [number, number] | null; ghostDronePath?: readonly (readonly [number, number])[] };

function AdventureBusXray({ traceComponents, traceRevealed, traceCompleted }: Pick<AdventureMapProps, 'traceComponents' | 'traceRevealed' | 'traceCompleted'>) {
  const pulses = useRef<Array<THREE.Mesh | null>>([]);
  const reducedMotion = useRef(typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => { reducedMotion.current = preference.matches; };
    sync();
    preference.addEventListener('change', sync);
    return () => preference.removeEventListener('change', sync);
  }, []);
  const links = useMemo(() => {
    const routeEdges = new Set(traceComponents.slice(1).map((component, index) => adventureBusEdgeKey(traceComponents[index], component)));
    return hardwareBusLinks.map((link) => {
      const start = adventureWorlds.find((world) => world.id === link.from)!;
      const end = adventureWorlds.find((world) => world.id === link.to)!;
      const dx = end.x - start.x;
      const dz = end.z - start.z;
      const distance = Math.hypot(dx, dz) || 1;
      const inset = Math.min(0.92, distance * 0.28);
      const startPoint = new THREE.Vector3(start.x + dx / distance * inset, 0.14, start.z + dz / distance * inset);
      const endPoint = new THREE.Vector3(end.x - dx / distance * inset, 0.14, end.z - dz / distance * inset);
      const isCpuMemory = adventureBusEdgeKey(link.from, link.to) === adventureBusEdgeKey('cpu', 'memory');
      const curve = new THREE.CatmullRomCurve3([
        startPoint,
        new THREE.Vector3((startPoint.x + endPoint.x) / 2, 0.31,
          (startPoint.z + endPoint.z) / 2 - (isCpuMemory ? 1.2 : 0)),
        endPoint,
      ]);
      const key = adventureBusEdgeKey(link.from, link.to);
      const highlighted = traceRevealed && routeEdges.has(key);
      return {
        ...link,
        curve,
        key: `${link.from}>${link.to}`,
        highlighted,
      };
    });
  }, [traceComponents, traceRevealed]);
  const point = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ clock }) => {
    links.forEach((link, index) => {
      const pulse = pulses.current[index];
      if (!pulse || !link.highlighted) return;
      const phase = getAdventureBusPulsePhase(clock.elapsedTime, index, traceCompleted, reducedMotion.current);
      link.curve.getPointAt(phase, point);
      pulse.position.copy(point);
    });
  });
  return <>{links.map((link, index) => <group key={link.key}>
    <mesh>
      <tubeGeometry args={[link.curve, 24, link.highlighted ? 0.042 : 0.022, 5, false]} />
      <meshBasicMaterial
        color={link.highlighted ? traceCompleted ? '#72ffc0' : '#ffc06b' : link.color}
        transparent
        opacity={link.highlighted ? 0.94 : 0.32}
        depthWrite={false}
        toneMapped={false}
      />
    </mesh>
    {link.highlighted && <mesh ref={(mesh) => { pulses.current[index] = mesh; }}>
      <sphereGeometry args={[0.075, 8, 6]} />
      <meshBasicMaterial color={traceCompleted ? '#c3ffe0' : '#fff0ad'} toneMapped={false} />
    </mesh>}
  </group>)}</>;
}

function projectIslandLabels(camera: THREE.Camera, width: number, height: number, points: readonly THREE.Vector3[],
  labels: AdventureMapProps['labels'], selected: WorldId, nextUnlockWorld: WorldId | null) {
  if (!width || !height) return;
  for (const [index, { id, x, z }] of adventureWorlds.entries()) {
    points[index].set(x, id === selected ? 1.18 : 1.08, z).project(camera);
  }
  for (const [index, { id }] of adventureWorlds.entries()) {
    const label = labels.current[id];
    if (!label) continue;
    const point = points[index];
    const visible = Math.max(Math.abs(point.x), Math.abs(point.y), Math.abs(point.z)) <= 1;
    label.style.left = `${(point.x + 1) * 50}%`;
    label.style.top = `${(1 - point.y) * 50}%`;
    label.style.visibility = visible ? 'visible' : 'hidden';
    label.style.pointerEvents = visible ? '' : 'none';
    const route = id === selected ? 'current' : id === nextUnlockWorld ? 'next' : 'other';
    if (label.dataset.routeState !== route) label.dataset.routeState = route;
    let gap = 204;
    for (const other of points) {
      if (other === point || Math.abs(other.y - point.y) * height / 2 > 84) continue;
      gap = Math.min(gap, Math.abs(other.x - point.x) * width / 2);
    }
    const limit = `${Math.max(48, Math.floor(gap - 8))}px`;
    if (label.style.getPropertyValue('--projected-label-max-width') !== limit) {
      label.style.setProperty('--projected-label-max-width', limit);
    }
  }
}

function FitAdventureCamera({ selected, focus, labels, nextUnlockWorld, onDemand }: Pick<AdventureMapProps, 'selected' | 'focus' | 'labels' | 'nextUnlockWorld'> & { onDemand: boolean }) {
  const { camera, size } = useThree();
  const points = useMemo(() => adventureWorlds.map(() => new THREE.Vector3()), []);
  const desiredPosition = useRef(new THREE.Vector3(0, 14, 14));
  const desiredTarget = useRef(new THREE.Vector3());
  const currentTarget = useRef(new THREE.Vector3());
  const desiredZoom = useRef(43);
  useLayoutEffect(() => {
    if (!(camera instanceof THREE.OrthographicCamera)) return;
    const world = adventureWorlds.find((item) => item.id === selected) ?? adventureWorlds[0];
    const targetX = focus ? world.x + 0.8 : 0;
    const narrowMap = size.height > size.width * 1.35;
    const overviewTargetZ = narrowMap ? 7.2 : size.width < 1200 ? 2.25 : 1.1;
    const targetZ = focus ? world.z : overviewTargetZ;
    const portraitPan = focus && size.height > size.width * 1.35 ? Math.min(1, size.height / size.width * 0.42) : 0;
    const panAxis = portraitPan * Math.SQRT1_2;
    desiredPosition.current.set(targetX, focus ? 11 - panAxis : 14, targetZ + (focus ? 11 + panAxis : 14));
    desiredTarget.current.set(targetX, -panAxis, targetZ + panAxis);
    desiredZoom.current = focus
      ? Math.min(136, Math.max(size.height > size.width * 1.35 ? 80 : 96, size.width / 9.3))
      : Math.min(43, size.width / (narrowMap ? 21 : 17), narrowMap ? 43 : size.height / 18);
    // Returning from a battle remounts the HTML marker buttons. Do not wait
    // for the first WebGL frame to place them: a paused/throttled frame loop
    // can otherwise leave every marker at the browser's default (-48, -39).
    // The map overview is static, so fit it and project the DOM hit targets
    // during the same layout commit that makes those buttons visible.
    if (!focus || onDemand) {
      camera.position.copy(desiredPosition.current);
      currentTarget.current.copy(desiredTarget.current);
      // oxlint-disable-next-line react/immutability -- R3F owns the mutable camera instance.
      camera.zoom = desiredZoom.current;
      camera.lookAt(currentTarget.current);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld(true);
      projectIslandLabels(camera, size.width, size.height, points, labels, selected, nextUnlockWorld);
    }
  }, [camera, selected, focus, labels, nextUnlockWorld, size.width, size.height, points, onDemand]);
  useFrame(({ gl }, delta) => {
    if (!(camera instanceof THREE.OrthographicCamera)) return;
    // The overview must be fitted before the HTML island controls are projected.
    // Battle close-ups still ease in, while returning to the map is immediate.
    const blend = focus && !onDemand ? 1 - Math.exp(-delta * 4.2) : 1;
    camera.position.lerp(desiredPosition.current, blend);
    currentTarget.current.lerp(desiredTarget.current, blend);
    camera.lookAt(currentTarget.current);
    const zoom = focus && !onDemand ? THREE.MathUtils.damp(camera.zoom, desiredZoom.current, 5.5, delta) : desiredZoom.current;
    if (Math.abs(camera.zoom - zoom) > 0.001) {
      // Three.js camera properties are mutable runtime state owned by R3F.
      // oxlint-disable-next-line react/immutability
      camera.zoom = zoom;
      camera.updateProjectionMatrix();
    }
    if (focus) return;
    camera.updateMatrixWorld();
    projectIslandLabels(camera, size.width, size.height, points, labels, selected, nextUnlockWorld);
    gl.domElement.dataset.adventureProjection = JSON.stringify({ position: camera.position.toArray(), zoom: camera.zoom, target: currentTarget.current.toArray(), width: size.width, height: size.height });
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
        <meshBasicMaterial color={index === 2 ? '#72d9cb' : '#4b9eaa'} transparent opacity={mapDetails ? 0.08 : index === 2 ? 0.42 : 0.32} />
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

function RepairDrone({ color, active, highDetail, repairApproach, position = [-0.47, 0.48, 0.4], flightPath = [] }: { color: string; active: boolean; highDetail: boolean; repairApproach: RepairApproach; position?: [number, number, number]; flightPath?: readonly (readonly [number, number])[] }) {
  const onDemand = useThree((state) => state.frameloop === 'demand');
  const drone = useRef<THREE.Group>(null);
  const aura = useRef<THREE.Group>(null);
  const leftRotor = useRef<THREE.Group>(null);
  const rightRotor = useRef<THREE.Group>(null);
  const reducedMotion = useRef(false);
  const flight = useRef<{ points: readonly (readonly [number, number])[]; startedAt: number; start: [number, number] } | null>(null);
  const targetX = position[0];
  const targetZ = position[2];
  const [spawnPosition] = useState(() => position);
  const rush = repairApproach === 'field-patch';
  const approachColor = rush ? '#ffab62' : '#63e5ca';
  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const syncPreference = () => { reducedMotion.current = preference.matches; };
    syncPreference();
    preference.addEventListener('change', syncPreference);
    return () => preference.removeEventListener('change', syncPreference);
  }, []);
  useEffect(() => {
    if (!flightPath.length) return;
    flight.current = {
      points: flightPath,
      startedAt: performance.now(),
      start: [drone.current?.position.x ?? targetX, drone.current?.position.z ?? targetZ],
    };
  }, [flightPath, targetX, targetZ]);
  useFrame(({ clock }, delta) => {
    const motionScale = reducedMotion.current ? 0 : 1;
    if (drone.current) {
      const currentFlight = flight.current;
      if (onDemand) {
        flight.current = null;
        drone.current.position.x = position[0];
        drone.current.position.z = position[2];
      } else if (currentFlight && motionScale > 0) {
        const segmentDuration = 0.18;
        const elapsed = Math.max(0, (performance.now() - currentFlight.startedAt) / 1000);
        const segment = Math.min(currentFlight.points.length - 1, Math.floor(elapsed / segmentDuration));
        const progress = Math.min(1, Math.max(0, (elapsed - segment * segmentDuration) / segmentDuration));
        const from = segment === 0 ? currentFlight.start : currentFlight.points[segment - 1];
        const to = currentFlight.points[segment];
        drone.current.position.x = THREE.MathUtils.lerp(from[0], to[0], progress);
        drone.current.position.z = THREE.MathUtils.lerp(from[1], to[1], progress);
        if (elapsed >= currentFlight.points.length * segmentDuration) flight.current = null;
      } else {
        flight.current = null;
        drone.current.position.x = THREE.MathUtils.damp(drone.current.position.x, position[0], 12, delta);
        drone.current.position.z = THREE.MathUtils.damp(drone.current.position.z, position[2], 12, delta);
      }
      drone.current.position.y = 0.48 + Math.sin(clock.elapsedTime * (rush ? 5.2 : 1.3)) * (rush ? 0.11 : 0.025) * motionScale;
      drone.current.rotation.y = Math.sin(clock.elapsedTime * (rush ? 2.1 : 0.7)) * (rush ? 0.2 : 0.08) * motionScale;
    }
    if (aura.current) {
      aura.current.scale.setScalar(reducedMotion.current ? 0.98 : rush ? 0.92 + Math.sin(clock.elapsedTime * 7.2) * 0.12 : 0.98 + Math.sin(clock.elapsedTime * 1.8) * 0.025);
      aura.current.rotation.y = clock.elapsedTime * (rush ? 1.4 : 0.24) * motionScale;
    }
    const rotorSpeed = (rush ? 24 : 14) * motionScale;
    if (leftRotor.current) leftRotor.current.rotation.y += delta * rotorSpeed;
    if (rightRotor.current) rightRotor.current.rotation.y -= delta * rotorSpeed;
  });
  return (
    <group ref={drone} position={spawnPosition} scale={active ? 1 : 0.8}>
      {active && <group ref={aura} position={[0, 0.04, 0]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[0.25, 0.34, 12]} /><meshBasicMaterial color={approachColor} transparent opacity={rush ? 0.86 : 0.48} toneMapped={false} /></mesh>
        <pointLight position={[0, 0.12, 0]} color={approachColor} intensity={rush ? 0.85 : 0.32} distance={1.35} />
      </group>}
      {highDetail ? <RepairDroneModel active={active} color={color} leftRotor={leftRotor} rightRotor={rightRotor} /> : <>
      <mesh position={[0, 0.18, 0]} castShadow><boxGeometry args={[0.28, 0.27, 0.22]} /><meshStandardMaterial color="#f5d38a" metalness={0.18} roughness={0.46} /></mesh>
      <mesh position={[0, 0.4, 0]}><sphereGeometry args={[0.19, 8, 6]} /><meshStandardMaterial color="#f4e8c9" roughness={0.5} /></mesh>
      <mesh position={[0, 0.42, 0.16]}><boxGeometry args={[0.22, 0.075, 0.045]} /><meshStandardMaterial color="#1c4755" emissive={color} emissiveIntensity={active ? 0.72 : 0.35} /></mesh>
      <mesh position={[0, 0.43, 0.193]}><sphereGeometry args={[0.043, 8, 6]} /><meshStandardMaterial color="#a9fff2" emissive="#63e5ca" emissiveIntensity={1.1} metalness={0.18} roughness={0.2} /></mesh>
      {active && <>
        <mesh position={[0, 0.27, 0]} rotation={[0, 0, Math.PI / 2]} castShadow><cylinderGeometry args={[0.045, 0.07, 0.62, 6]} /><meshStandardMaterial color="#315e65" metalness={0.68} roughness={0.28} /></mesh>
        {[-1, 1].map((side) => <group key={side} ref={side < 0 ? leftRotor : rightRotor} position={[side * 0.37, 0.38, 0]}>
          <mesh castShadow><cylinderGeometry args={[0.09, 0.12, 0.09, 8]} /><meshStandardMaterial color="#f3bd6c" metalness={0.62} roughness={0.28} /></mesh>
          <mesh position={[0, 0.052, 0]}><boxGeometry args={[0.36, 0.018, 0.055]} /><meshStandardMaterial color="#80f0df" emissive="#38cbbd" emissiveIntensity={0.48} transparent opacity={0.84} /></mesh>
          <mesh position={[0, 0.056, 0]} rotation={[0, Math.PI / 2, 0]}><boxGeometry args={[0.3, 0.014, 0.045]} /><meshStandardMaterial color="#c5fff6" emissive="#4ee1d3" emissiveIntensity={0.38} transparent opacity={0.7} /></mesh>
          <pointLight position={[0, 0.1, 0]} color="#62e7d5" intensity={0.22} distance={0.75} />
        </group>)}
        <group position={[0.23, 0.1, 0.23]} rotation={[0.24, 0, -0.34]}>
          <mesh position={[0, -0.08, 0]} rotation={[0, 0, -0.22]} castShadow><cylinderGeometry args={[0.025, 0.034, 0.2, 5]} /><meshStandardMaterial color="#d7ddc9" metalness={0.54} roughness={0.3} /></mesh>
          <mesh position={[0, -0.19, 0.045]} rotation={[0.2, 0, 0]}><torusGeometry args={[0.055, 0.016, 5, 8, Math.PI * 1.45]} /><meshStandardMaterial color="#ffc477" metalness={0.44} roughness={0.32} /></mesh>
          <pointLight position={[0, -0.1, 0.12]} color={approachColor} intensity={0.32} distance={0.52} />
        </group>
        <mesh position={[0, -0.01, 0]}><cylinderGeometry args={[0.12, 0.08, 0.035, 8]} /><meshBasicMaterial color={approachColor} transparent opacity={0.44} /></mesh>
      </>}
      {[-1, 1].map((side) => <group key={side} position={[side * 0.24, 0.18, 0]} rotation={[0, 0, side * -0.22]}>
        <mesh position={[side * 0.09, 0, 0]}><cylinderGeometry args={[0.025, 0.04, 0.2, 5]} /><meshStandardMaterial color="#b6d2c8" /></mesh>
        <mesh position={[side * 0.17, -0.09, 0]}><sphereGeometry args={[0.055, 6, 5]} /><meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.3} /></mesh>
      </group>)}
      <mesh position={[0, 0.64, 0]}><cylinderGeometry args={[0.025, 0.025, 0.16, 5]} /><meshStandardMaterial color="#d9d8bd" /></mesh>
      <mesh position={[0, 0.73, 0]}><sphereGeometry args={[0.055, 7, 5]} /><meshBasicMaterial color={active ? '#fff2a5' : color} /></mesh>
      </>}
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

function CircuitLink({ from, to, completed, active, frontier, failed, animate, routeDirection = 0 }: { from: readonly [number, number]; to: readonly [number, number]; completed: boolean; active: boolean; frontier: boolean; failed: boolean; animate: boolean; routeDirection?: number }) {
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
  const routeStarted = useRef<number | null>(null);
  useEffect(() => { routeStarted.current = null; }, [routeDirection]);
  const pulsePosition = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ clock }) => {
    if (animate && routeDirection && pulse.current) {
      if (routeStarted.current === null) routeStarted.current = clock.elapsedTime;
      const progress = Math.min(1, (clock.elapsedTime - routeStarted.current) / 1.2);
      pulse.current.visible = progress < 1;
      curve.getPointAt(routeDirection > 0 ? progress : 1 - progress, pulsePosition);
      pulse.current.position.copy(pulsePosition);
      return;
    }
    if (!pulse.current) return;
    pulse.current.visible = animate && (active || failed);
    if (!animate || (!active && !failed)) return;
    curve.getPointAt((clock.elapsedTime * (failed ? 0.56 : 0.42)) % 1, pulsePosition);
    pulse.current.position.copy(pulsePosition);
  });
  const color = failed ? '#ff5d75' : routeDirection && animate ? '#ffe08b' : active ? '#ffe08b' : frontier ? '#8cf5db' : completed ? '#4de4cf' : '#59aeb0';
  return <>
    <mesh geometry={bedGeometry}>
      <meshBasicMaterial color={failed ? '#571e32' : '#14363d'} transparent opacity={failed ? 0.48 : active || frontier ? 0.4 : 0.18} depthWrite={false} />
    </mesh>
    <mesh geometry={traceGeometry}>
      <meshBasicMaterial color={color} transparent opacity={failed ? 0.98 : active ? 0.96 : frontier ? 0.9 : completed ? 0.82 : 0.28} depthWrite={false} toneMapped={false} />
    </mesh>
    <mesh ref={pulse} visible={animate && Boolean(active || failed || routeDirection)} position={[0, -0.22, 0]}>
      <sphereGeometry args={[0.075, 8, 6]} />
      <meshBasicMaterial color={failed ? '#ff9cac' : '#fff0a6'} toneMapped={false} />
    </mesh>
  </>;
}
function LandmarkFan({ radius, highDetail }: { radius: number; highDetail: boolean }) {
  return <group>
    <mesh rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[radius, radius, 0.035, 12]} /><meshStandardMaterial color="#202d35" roughness={0.7} /></mesh>
    <mesh position={[0, 0, 0.022]}><torusGeometry args={[radius * 0.92, radius * 0.08, 4, 12]} /><meshStandardMaterial color="#71848a" metalness={0.55} roughness={0.4} /></mesh>
    {highDetail && [0, 1, 2, 3].map((index) => <mesh key={index} rotation={[0, 0, index * Math.PI / 4]} position={[0, 0, 0.027]}><boxGeometry args={[radius * 1.5, radius * 0.18, 0.018]} /><meshStandardMaterial color="#62747b" metalness={0.25} roughness={0.5} /></mesh>)}
    <mesh position={[0, 0, 0.04]}><sphereGeometry args={[radius * 0.25, 8, 5]} /><meshStandardMaterial color="#a5b3b5" metalness={0.55} roughness={0.35} /></mesh>
  </group>;
}

function HardwareLandmark({ world, failed, completed, highDetail, featured = false }: {
  world: 'cpu' | 'memory' | 'storage' | 'gpu' | 'cooling' | 'psu' | 'motherboard' | 'case' | 'network'; color: string; failed: boolean; completed: boolean; highDetail: boolean; featured?: boolean;
}) {
  const signal = failed ? '#ff6475' : completed ? '#87f4c5' : '#ffc178';
  const board = <mesh position={[0, 0.08, 0]}><boxGeometry args={[0.82, 0.12, 0.66]} /><meshStandardMaterial color="#21483e" roughness={0.68} metalness={0.2} /></mesh>;
  const indicator = <mesh position={world === 'cooling' ? [0.19, 0.17, 0.2] : world === 'psu' ? [-0.28, 0.2, 0.32] : world === 'gpu' ? [0.34, 0.22, 0.25] : world === 'case' ? [0.34, 0.14, 0.28] : world === 'network' ? [0.34, 0.23, 0.29] : [0.34, 0.2, 0.25]}><boxGeometry args={[0.1, 0.045, 0.065]} /><meshBasicMaterial color={signal} toneMapped={false} /></mesh>;
  if (world === 'motherboard') return <group>
    {board}
    <mesh position={[-0.13, 0.18, -0.1]}><boxGeometry args={[0.31, 0.09, 0.31]} /><meshStandardMaterial color="#a8b6ad" metalness={0.5} roughness={0.4} /></mesh>
    <mesh position={[-0.13, 0.23, -0.1]}><boxGeometry args={[0.21, 0.025, 0.21]} /><meshStandardMaterial color="#394a49" roughness={0.65} /></mesh>
    {[0.15, 0.27].map((x) => <mesh key={x} position={[x, 0.19, -0.06]}><boxGeometry args={[0.065, 0.09, 0.42]} /><meshStandardMaterial color="#25323a" roughness={0.6} /></mesh>)}
    <mesh position={[-0.06, 0.18, 0.2]}><boxGeometry args={[0.51, 0.07, 0.065]} /><meshStandardMaterial color="#d4a862" metalness={0.55} roughness={0.4} /></mesh>
    {highDetail && [-0.25, -0.13, -0.01].map((x) => <mesh key={x} position={[x, 0.19, -0.29]}><boxGeometry args={[0.09, 0.1, 0.09]} /><meshStandardMaterial color="#657e80" metalness={0.6} roughness={0.4} /></mesh>)}
    {indicator}
  </group>;
  if (world === 'case') return <group>
    <mesh position={[0, 0.08, 0]}><boxGeometry args={[0.75, 0.1, 0.54]} /><meshStandardMaterial color="#394b58" metalness={0.55} roughness={0.48} /></mesh>
    <AdventureLandmarkModel type="case" enabled={highDetail && featured} fallback={<>
    {[-0.32, 0.32].flatMap((x) => [-0.22, 0.22].map((z) => <mesh key={`${x}:${z}`} position={[x, 0.33, z]}><boxGeometry args={[0.055, 0.46, 0.055]} /><meshStandardMaterial color="#8299a3" metalness={0.62} roughness={0.38} /></mesh>))}
    {[-0.22, 0.22].map((z) => <mesh key={z} position={[0, 0.55, z]}><boxGeometry args={[0.69, 0.055, 0.055]} /><meshStandardMaterial color="#8299a3" metalness={0.62} roughness={0.38} /></mesh>)}
    <group position={[0, 0.32, 0.24]}><LandmarkFan radius={0.17} highDetail={highDetail} /></group>
    <PlatformLandmarkDetails world="case" highDetail={highDetail} />
    </>} />
    {indicator}
  </group>;
  if (world === 'network') return <group>
    <mesh position={[0, 0.15, 0]}><boxGeometry args={[0.8, 0.23, 0.52]} /><meshStandardMaterial color="#324955" metalness={0.38} roughness={0.48} /></mesh>
    {(highDetail ? [-0.27, -0.09, 0.09, 0.27] : [-0.25, 0, 0.25]).map((x) => <mesh key={x} position={[x, 0.16, 0.27]}><boxGeometry args={[0.13, 0.13, 0.035]} /><meshStandardMaterial color="#13262e" roughness={0.75} /></mesh>)}
    {[-0.3, 0.3].map((x) => <mesh key={x} position={[x, 0.4, -0.18]} rotation={[0, 0, x * 0.4]}><cylinderGeometry args={[0.025, 0.035, 0.32, 7]} /><meshStandardMaterial color="#6b8791" metalness={0.4} roughness={0.42} /></mesh>)}
    {highDetail && [-0.25, -0.08, 0.09].map((x) => <mesh key={x} position={[x, 0.285, 0.19]}><boxGeometry args={[0.055, 0.025, 0.045]} /><meshBasicMaterial color="#66d6c4" toneMapped={false} /></mesh>)}
    {indicator}
  </group>;
  if (world === 'gpu' || world === 'cpu' || world === 'memory') return <group>
    {world === 'gpu' ? board : <CoreHardwareLandmarkBase />}
    <AdventureLandmarkModel type={world} enabled={highDetail && featured}
      fallback={<CoreHardwareLandmark world={world} highDetail={highDetail} noBase />} />
    {indicator}
  </group>;
  if (world === 'cooling' || world === 'psu') return <group><StorageThermalPowerLandmark world={world} highDetail={highDetail} featured={featured} />{indicator}</group>;
  return <group><StorageThermalPowerLandmark world="storage" highDetail={highDetail} featured={featured} />{indicator}</group>;
}

function DigitalLandmark({ world, color, failed, completed, highDetail }: {
  world: 'firmware' | 'operatingSystem' | 'driver' | 'display'; color: string; failed: boolean; completed: boolean; highDetail: boolean;
}) {
  const signal = failed ? '#ff6475' : completed ? '#87f4c5' : '#ffc178';
  const base = <mesh position={[0, 0.075, 0]}><boxGeometry args={[0.82, 0.12, 0.62]} /><meshStandardMaterial color="#23443f" metalness={0.25} roughness={0.65} /></mesh>;
  const indicator = <mesh position={[0.34, 0.15, 0.25]}><boxGeometry args={[0.09, 0.04, 0.06]} /><meshBasicMaterial color={signal} toneMapped={false} /></mesh>;
  if (world === 'firmware') return <group>
    {base}
    <mesh position={[0, 0.19, -0.02]}><boxGeometry args={[0.47, 0.14, 0.4]} /><meshStandardMaterial color="#263239" metalness={0.35} roughness={0.5} /></mesh>
    <mesh position={[0, 0.266, -0.02]}><boxGeometry args={[0.32, 0.018, 0.26]} /><meshStandardMaterial color={color} metalness={0.4} roughness={0.38} /></mesh>
    {(highDetail ? [-0.18, -0.09, 0, 0.09, 0.18] : [-0.14, 0.14]).flatMap((x) => [-1, 1].map((side) => <mesh key={`${x}:${side}`} position={[x, 0.15, side * 0.25 - 0.02]}><boxGeometry args={[0.038, 0.045, 0.1]} /><meshStandardMaterial color="#d3aa67" metalness={0.65} roughness={0.34} /></mesh>))}
    {indicator}
  </group>;
  if (world === 'operatingSystem') return <group>
    {base}
    {[0.17, 0.31, 0.45].map((y, index) => <group key={y} position={[0, y, 0]}>
      <mesh><boxGeometry args={[0.58 - index * 0.06, 0.07, 0.43 - index * 0.04]} /><meshStandardMaterial color={index === 2 ? color : '#496672'} metalness={0.35} roughness={0.45} /></mesh>
      {highDetail && <mesh position={[0, 0.005, 0.22 - index * 0.02]}><boxGeometry args={[0.33, 0.025, 0.02]} /><meshBasicMaterial color="#89dfdf" toneMapped={false} /></mesh>}
    </group>)}
    {[-0.33, 0.33].map((x) => <mesh key={x} position={[x, 0.29, -0.08]}><cylinderGeometry args={[0.028, 0.028, 0.32, 7]} /><meshStandardMaterial color="#9bb2b3" metalness={0.6} roughness={0.35} /></mesh>)}
    {indicator}
  </group>;
  if (world === 'driver') return <group>
    {base}
    {[-0.24, 0.24].map((x) => <mesh key={x} position={[x, 0.23, -0.02]}><boxGeometry args={[0.25, 0.22, 0.36]} /><meshStandardMaterial color={x < 0 ? '#42616b' : color} metalness={0.42} roughness={0.46} /></mesh>)}
    <mesh position={[0, 0.2, 0]}><boxGeometry args={[0.25, 0.065, 0.16]} /><meshStandardMaterial color="#d4a764" metalness={0.55} roughness={0.35} /></mesh>
    {highDetail && [-0.28, -0.2, 0.2, 0.28].map((x) => <mesh key={x} position={[x, 0.24, 0.17]}><boxGeometry args={[0.045, 0.09, 0.035]} /><meshStandardMaterial color="#9bbfc1" metalness={0.55} roughness={0.4} /></mesh>)}
    {indicator}
  </group>;
  return <group>
    {base}
    <mesh position={[0, 0.2, 0]}><boxGeometry args={[0.12, 0.2, 0.12]} /><meshStandardMaterial color="#667e89" metalness={0.55} roughness={0.4} /></mesh>
    <mesh position={[0, 0.44, 0]}><boxGeometry args={[0.73, 0.43, 0.085]} /><meshStandardMaterial color="#283942" metalness={0.48} roughness={0.4} /></mesh>
    <mesh position={[0, 0.45, 0.048]}><boxGeometry args={[0.64, 0.34, 0.012]} /><meshStandardMaterial color={failed ? '#603842' : color} emissive={failed ? '#bd3549' : color} emissiveIntensity={0.3} roughness={0.35} /></mesh>
    {highDetail && [-0.1, 0, 0.1].map((y) => <mesh key={y} position={[-0.04, 0.45 + y, 0.057]}><boxGeometry args={[0.43, 0.012, 0.008]} /><meshBasicMaterial color="#b8f3f1" transparent opacity={0.68} toneMapped={false} /></mesh>)}
    {indicator}
  </group>;
}

function Landmark({ world, color, failed, completed, highDetail, featured }: { world: WorldId; color: string; failed: boolean; completed: boolean; highDetail: boolean; featured: boolean }) {
  if (world === 'network') return <group><HardwareLandmark world={world} color={color} failed={failed} completed={completed} highDetail={highDetail} /><PlatformLandmarkDetails world={world} highDetail={highDetail} /></group>;
  if (world === 'firmware' || world === 'operatingSystem' || world === 'driver' || world === 'display') return <group><DigitalLandmark world={world} color={color} failed={failed} completed={completed} highDetail={highDetail} /><PlatformLandmarkDetails world={world} highDetail={highDetail} /></group>;
  return <HardwareLandmark world={world} color={color} failed={failed} completed={completed} highDetail={highDetail} featured={featured} />;
}

function EvidenceJudgmentTrace({ components, pulseId, accepted, highDetail }: { components: readonly SimulationComponentId[]; pulseId: number; accepted: boolean; highDetail: boolean }) {
  const invalidate = useThree((state) => state.invalidate);
  const onDemand = useThree((state) => state.frameloop === 'demand');
  const reducedMotion = useRef(typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const seenPulse = useRef(pulseId);
  const startedAt = useRef<number | null>(null);
  const packet = useRef<THREE.Mesh>(null);
  const points = useMemo(() => components.map((component) => {
    const [x, z] = scanBeaconPosition(component);
    return new THREE.Vector3(x, 0.47, z);
  }), [components]);
  const curve = useMemo(() => points.length > 1 ? new THREE.CatmullRomCurve3(points) : null, [points]);
  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => { reducedMotion.current = preference.matches; invalidate(); };
    sync();
    preference.addEventListener('change', sync);
    return () => preference.removeEventListener('change', sync);
  }, [invalidate]);
  useEffect(() => { invalidate(); }, [pulseId, accepted, points, invalidate]);
  useFrame(({ clock }) => {
    if (pulseId !== seenPulse.current) {
      seenPulse.current = pulseId;
      startedAt.current = clock.elapsedTime;
    }
    const progress = startedAt.current === null ? 1 : (clock.elapsedTime - startedAt.current) / 0.7;
    const active = Boolean(curve) && pulseId > 0 && !reducedMotion.current && progress >= 0 && progress < 1;
    if (packet.current) {
      packet.current.visible = active;
      if (active && curve) curve.getPointAt(progress, packet.current.position);
    }
    if (onDemand && active) invalidate();
  });
  if (!pulseId || points.length === 0) return null;
  const color = accepted ? '#78ffc1' : '#ff9a69';
  return <group>
    {points.map((point, index) => <mesh key={index} position={[point.x, point.y, point.z]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[0.17, 0.2, highDetail ? 12 : 8]} /><meshBasicMaterial color={color} toneMapped={false} depthWrite={false} /></mesh>)}
    {curve && <mesh><tubeGeometry args={[curve, highDetail ? 20 : 8, 0.024, highDetail ? 5 : 3, false]} /><meshBasicMaterial color={color} transparent opacity={0.88} toneMapped={false} depthWrite={false} /></mesh>}
    <mesh ref={packet} visible={false}><octahedronGeometry args={[0.065, 0]} /><meshBasicMaterial color={color} toneMapped={false} /></mesh>
  </group>;
}

function MissionBeacon({ position, color, dronePosition, scanPulseId, scannedPosition, onScan }: { position: readonly [number, number]; color: string; dronePosition: readonly [number, number]; scanPulseId: number; scannedPosition?: readonly [number, number]; onScan?: () => void }) {
  const canvas = useThree((state) => state.gl.domElement);
  const onDemand = useThree((state) => state.frameloop === 'demand');
  const invalidate = useThree((state) => state.invalidate);
  const reducedMotion = useRef(typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => { reducedMotion.current = preference.matches; invalidate(); };
    sync();
    preference.addEventListener('change', sync);
    return () => preference.removeEventListener('change', sync);
  }, [invalidate]);
  useEffect(() => { invalidate(); }, [scanPulseId, invalidate]);
  const canScan = Boolean(onScan);
  useEffect(() => () => { canvas.style.removeProperty('cursor'); }, [canvas, canScan]);
  const beacon = useRef<THREE.Group>(null);
  const scanWave = useRef<THREE.Mesh>(null);
  const scanWaveMaterial = useRef<THREE.MeshBasicMaterial>(null);
  const scanBeam = useRef<THREE.Mesh>(null);
  const scanBeamMaterial = useRef<THREE.MeshBasicMaterial>(null);
  const returnPacket = useRef<THREE.Mesh>(null);
  const seenPulseId = useRef(scanPulseId);
  const pulseStartedAt = useRef<number | null>(null);
  const beamStart = new THREE.Vector3(dronePosition[0], 0.65, dronePosition[1]);
  const lastScan = scannedPosition ?? position;
  const beamEnd = new THREE.Vector3(lastScan[0], 0.5, lastScan[1]);
  const beamVector = beamEnd.clone().sub(beamStart);
  const beamLength = beamVector.length();
  const beamPosition = beamStart.clone().add(beamEnd).multiplyScalar(0.5);
  const beamQuaternion = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), beamVector.normalize());
  useFrame(({ clock }) => {
    if (beacon.current && !reducedMotion.current) {
      beacon.current.rotation.y = clock.elapsedTime * 0.7;
      beacon.current.scale.setScalar(0.92 + Math.sin(clock.elapsedTime * 4) * 0.08);
    }
    if (scanPulseId !== seenPulseId.current) {
      seenPulseId.current = scanPulseId;
      pulseStartedAt.current = clock.elapsedTime;
    }
    const progress = pulseStartedAt.current === null ? 1 : (clock.elapsedTime - pulseStartedAt.current) / 0.82;
    const pulseActive = Boolean(scannedPosition) && !reducedMotion.current && progress >= 0 && progress < 1;
    if (onDemand && pulseActive) invalidate();
    if (returnPacket.current) {
      returnPacket.current.visible = pulseActive;
      returnPacket.current.position.copy(beamEnd).lerp(beamStart, Math.min(1, Math.max(0, progress)));
    }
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
    {onScan && <mesh position={[0, 0.18, 0]}
      onPointerOver={(event) => { event.stopPropagation(); canvas.style.setProperty('cursor', 'pointer'); }}
      onPointerOut={() => canvas.style.removeProperty('cursor')}
      onClick={(event) => { event.stopPropagation(); onScan(); }}>
      <sphereGeometry args={[0.29, 8, 6]} /><meshBasicMaterial visible={false} />
    </mesh>}
    <mesh rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[0.16, 0.22, 8]} /><meshBasicMaterial color={color} transparent opacity={0.9} /></mesh>
    <mesh position={[0, 0.18, 0]}><octahedronGeometry args={[0.12, 0]} /><meshStandardMaterial color="#fff0a5" emissive={color} emissiveIntensity={0.85} /></mesh>
    <mesh position={[0, 0.34, 0]}><cylinderGeometry args={[0.012, 0.035, 0.3, 6, 1, true]} /><meshBasicMaterial color={color} transparent opacity={0.34} side={THREE.DoubleSide} /></mesh>
    <pointLight position={[0, 0.2, 0]} color={color} intensity={0.8} distance={1.8} />
    </group>
    {scannedPosition && <mesh position={[lastScan[0], 0.44, lastScan[1]]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[0.12, 0.16, 12]} /><meshBasicMaterial color="#86f4c5" toneMapped={false} depthWrite={false} /></mesh>}
    <mesh ref={scanWave} position={[lastScan[0], 0.45, lastScan[1]]} rotation={[-Math.PI / 2, 0, 0]} visible={false}><ringGeometry args={[0.17, 0.23, 16]} /><meshBasicMaterial ref={scanWaveMaterial} color="#d9ffff" transparent opacity={0} toneMapped={false} depthWrite={false} /></mesh>
    <mesh ref={scanBeam} position={beamPosition} quaternion={beamQuaternion} scale={[1, Math.max(0.001, beamLength), 1]} visible={false}><cylinderGeometry args={[0.012, 0.055, 1, 7, 1, true]} /><meshBasicMaterial ref={scanBeamMaterial} color="#93ffff" transparent opacity={0} toneMapped={false} depthWrite={false} /></mesh>
    <mesh ref={returnPacket} visible={false}><octahedronGeometry args={[0.07, 0]} /><meshBasicMaterial color="#b8ffe2" toneMapped={false} /></mesh>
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

function GhostTrail({ points }: { points: readonly (readonly [number, number])[] }) {
  const geometry = useMemo(() => {
    if (points.length < 2) return null;
    const curve = new THREE.CatmullRomCurve3(points.map(([x, z]) => new THREE.Vector3(x, 0.235, z)));
    return new THREE.TubeGeometry(curve, Math.max(16, points.length * 8), 0.032, 5, false);
  }, [points]);
  useEffect(() => () => geometry?.dispose(), [geometry]);
  if (!geometry) return null;
  return <mesh geometry={geometry}>
    <meshBasicMaterial color="#7dfff0" transparent opacity={0.46} depthWrite={false} toneMapped={false} />
  </mesh>;
}

function GhostDrone({ position }: { position: readonly [number, number] }) {
  const drone = useRef<THREE.Group>(null);
  const [spawnPosition] = useState(() => position);
  const reduceMotion = useMemo(() => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches, []);
  useFrame(({ clock }, delta) => {
    if (!drone.current) return;
    drone.current.position.x = reduceMotion ? position[0] : THREE.MathUtils.damp(drone.current.position.x, position[0], 8, delta);
    drone.current.position.z = reduceMotion ? position[1] : THREE.MathUtils.damp(drone.current.position.z, position[1], 8, delta);
    drone.current.position.y = 0.93 + (reduceMotion ? 0 : Math.sin(clock.elapsedTime * 2.3) * 0.035);
    drone.current.rotation.y = reduceMotion ? 0 : Math.sin(clock.elapsedTime * 1.4) * 0.16;
  });
  return <group ref={drone} position={[spawnPosition[0], 0.93, spawnPosition[1]]}>
    <mesh rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[0.26, 0.32, 10]} /><meshBasicMaterial color="#9affee" transparent opacity={0.76} toneMapped={false} /></mesh>
    <mesh position={[0, 0.15, 0]}><octahedronGeometry args={[0.2, 0]} /><meshBasicMaterial color="#9affee" wireframe transparent opacity={0.78} toneMapped={false} /></mesh>
    <mesh position={[0, 0.18, 0.16]}><sphereGeometry args={[0.045, 7, 5]} /><meshBasicMaterial color="#fff2b1" toneMapped={false} /></mesh>
    <pointLight position={[0, 0.2, 0]} color="#5effe4" intensity={0.38} distance={1.6} />
  </group>;
}

function WorldIsland({ world, x, z, color, selected, spotlight, completed, available, nextUnlock, failed, repairApproach, highDetail, onSelect, dronePosition, droneFlightPath, beaconPosition, scanPulseId = 0, clearPulseId = 0, scannedBeaconPosition, onScanBeacon, observedComponents, judgmentPulseId = 0, judgmentAccepted = false, ghostDronePosition, ghostDronePath }: { world: WorldId; x: number; z: number; color: string; selected: boolean; spotlight: boolean; completed: boolean; available: boolean; nextUnlock: boolean; failed: boolean; repairApproach: RepairApproach; highDetail: boolean; onSelect?: () => void; dronePosition?: readonly [number, number]; droneFlightPath?: readonly (readonly [number, number])[]; beaconPosition?: readonly [number, number]; scanPulseId?: number; clearPulseId?: number; scannedBeaconPosition?: readonly [number, number]; onScanBeacon?: () => void; observedComponents?: readonly SimulationComponentId[]; judgmentPulseId?: number; judgmentAccepted?: boolean; ghostDronePosition?: readonly [number, number] | null; ghostDronePath?: readonly (readonly [number, number])[] }) {
  const onDemand = useThree((state) => state.frameloop === 'demand');
  const island = useRef<THREE.Group>(null);
  const failurePulse = useRef<THREE.Group>(null);
  const selectedPulse = useRef<THREE.Mesh>(null);
  const frontierPulse = useRef<THREE.Mesh>(null);
  const clearWave = useRef<THREE.Mesh>(null);
  const clearWaveMaterial = useRef<THREE.MeshBasicMaterial>(null);
  const clearFragments = useRef<THREE.Group>(null);
  const selectedPulseMaterial = useRef<THREE.MeshBasicMaterial>(null);
  const reduceMotion = useRef(false);
  const seenClearPulseId = useRef(0);
  const clearPulseStartedAt = useRef<number | null>(null);
  const dormant = !available && !completed && !nextUnlock && !selected;
  const boardOutline = useMemo(() => world === 'motherboard' ? createIslandOutline(world) : null, [world]);
  const pcbTexture = usePcbSurfaceTexture(highDetail && !dormant);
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
  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const syncPreference = () => { reduceMotion.current = preference.matches; };
    syncPreference();
    preference.addEventListener('change', syncPreference);
    return () => preference.removeEventListener('change', syncPreference);
  }, []);
  useFrame(({ clock }) => {
    const motion = reduceMotion.current ? 0 : 1;
    if (island.current) island.current.position.y = 0.06 + Math.sin(clock.elapsedTime * 1.2 + x) * 0.055 * motion;
    if (failurePulse.current) {
      failurePulse.current.scale.setScalar(reduceMotion.current ? 1 : 0.94 + Math.sin(clock.elapsedTime * 4.8) * 0.11);
      failurePulse.current.rotation.y = clock.elapsedTime * 1.1 * motion;
    }
    if (selectedPulse.current && selectedPulseMaterial.current) {
      const pulse = 1 + Math.sin(clock.elapsedTime * 2.8) * 0.055 * motion;
      selectedPulse.current.scale.setScalar(pulse);
      selectedPulseMaterial.current.opacity = reduceMotion.current ? 0.64 : 0.58 + Math.sin(clock.elapsedTime * 2.8) * 0.16;
    }
    if (frontierPulse.current) frontierPulse.current.scale.setScalar(1 + Math.sin(clock.elapsedTime * 1.8) * 0.035 * motion);
    if (clearPulseId < seenClearPulseId.current) {
      seenClearPulseId.current = clearPulseId;
    } else if (clearPulseId > seenClearPulseId.current) {
      seenClearPulseId.current = clearPulseId;
      clearPulseStartedAt.current = clock.elapsedTime;
    }
    const clearProgress = clearPulseStartedAt.current === null ? 1 : (clock.elapsedTime - clearPulseStartedAt.current) / 0.82;
    const clearActive = !onDemand && !reduceMotion.current && clearProgress >= 0 && clearProgress < 1;
    if (clearWave.current) {
      clearWave.current.visible = clearActive;
      clearWave.current.scale.setScalar(0.9 + Math.max(0, clearProgress) * 4.6);
    }
    if (clearWaveMaterial.current) clearWaveMaterial.current.opacity = clearActive ? (1 - clearProgress) * 0.92 : 0;
    const fragments = clearFragments.current;
    if (fragments) {
      fragments.visible = clearActive;
      if (clearActive) {
        const eased = 1 - (1 - clearProgress) * (1 - clearProgress);
        const fragmentCount = fragments.children.length;
        fragments.children.forEach((fragment, index) => {
          const angle = (index / fragmentCount) * Math.PI * 2 - Math.PI / 2;
          const radius = 0.24 + eased * 1.56;
          const arc = Math.sin(clearProgress * Math.PI) * (0.7 + (index % 3) * 0.11);
          fragment.position.set(Math.cos(angle) * radius, 0.08 + arc, Math.sin(angle) * radius);
          fragment.rotation.set(clearProgress * (2 + index % 3), clearProgress * (3 + index % 2), clearProgress * (1.5 + index % 4));
          fragment.scale.setScalar((1 - clearProgress) * (0.94 + (index % 3) * 0.1));
          const material = (fragment as THREE.Mesh).material;
          if (material instanceof THREE.MeshBasicMaterial) material.opacity = Math.min(1, (1 - clearProgress) * 1.35);
        });
      }
    }
  });
  return (
    <group ref={island} position={[x, 0, z]} scale={spotlight ? 1.14 : selected ? 1.08 : dormant ? 0.62 : 1} onClick={onSelect ? (event) => { event.stopPropagation(); onSelect(); } : undefined}>
      {selected && <mesh ref={selectedPulse} position={[0, -0.03, 0]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[1.02, 1.24, 8]} /><meshBasicMaterial ref={selectedPulseMaterial} color={completed ? '#78ffd0' : '#ffe09a'} transparent opacity={0.62} toneMapped={false} /></mesh>}
      <mesh ref={clearWave} position={[0, 0.46, 0]} rotation={[-Math.PI / 2, 0, 0]} visible={false}><ringGeometry args={[0.26, 0.34, 24]} /><meshBasicMaterial ref={clearWaveMaterial} color="#dffff0" transparent opacity={0} toneMapped={false} depthWrite={false} /></mesh>
      <group ref={clearFragments} position={[0, 0.5, 0]} visible={false}>
        {Array.from({ length: highDetail ? 14 : 7 }, (_, index) => <mesh key={index}>
          <octahedronGeometry args={[0.21 + (index % 3) * 0.028, 0]} />
          <meshBasicMaterial color={['#ffe19b', '#86f6df', '#9fd8ff', '#ffc082'][index % 4]} transparent opacity={0} depthTest={false} depthWrite={false} toneMapped={false} />
        </mesh>)}
      </group>
      {nextUnlock && !selected && <mesh ref={frontierPulse} position={[0, -0.03, 0]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[0.98, 1.06, 8]} /><meshBasicMaterial color="#82d6cf" transparent opacity={0.26} depthWrite={false} /></mesh>}
      {!dormant && <mesh position={[0, -0.285, 0]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[0.79, 1.015, 8]} /><meshBasicMaterial color={failed ? '#ff5d75' : completed ? '#49d7bf' : selected ? '#e2a76d' : nextUnlock ? '#6fb8b2' : '#5b8b84'} transparent opacity={failed ? 0.9 : completed ? 0.72 : selected ? 0.78 : nextUnlock ? 0.32 : 0.28} depthWrite={false} /></mesh>}
      {highDetail && !dormant && [[-1, 0], [1, 0], [0, -1], [0, 1]].map(([dockX, dockZ], index) => <mesh key={'dock-' + index} position={[dockX * 0.92, -0.263, dockZ * 0.92]}><boxGeometry args={[dockX === 0 ? 0.16 : 0.1, 0.028, dockZ === 0 ? 0.1 : 0.16]} /><meshStandardMaterial color={selected ? '#d99b63' : completed ? '#65d9b7' : '#66827b'} metalness={0.5} roughness={0.44} emissive={completed ? '#247b69' : selected ? '#1b3f3d' : '#111d21'} emissiveIntensity={selected ? 0.32 : completed ? 0.2 : 0.04} /></mesh>)}
      {!dormant && <mesh position={[0, -0.45, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={[1.12, 0.82, 1]}><circleGeometry args={[0.9, 12]} /><meshBasicMaterial color="#06191d" transparent opacity={0.3} depthWrite={false} /></mesh>}
      {!dormant && <mesh position={[0, -0.421, 0]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[0.89, 1.02, 8]} /><meshBasicMaterial color={completed ? '#49d7bf' : selected ? '#e2a76d' : '#3d908b'} transparent opacity={completed ? 0.58 : selected ? 0.56 : 0.25} depthWrite={false} /></mesh>}
      <mesh geometry={terrain} position={[0, -0.15, 0]} castShadow receiveShadow><meshStandardMaterial color={dormant ? '#46545a' : completed ? '#334e49' : '#303d45'} transparent={dormant} opacity={dormant ? 0.42 : 1} depthWrite={!dormant} roughness={0.74} metalness={0.16} /></mesh>
      <mesh geometry={surface} position={[0, 0.322, 0]} rotation={[0, (adventureWorlds.findIndex((item) => item.id === world) % 3) * 0.16, 0]}><meshStandardMaterial map={pcbTexture?.color} roughnessMap={pcbTexture?.roughness} normalMap={pcbTexture?.normal} normalScale={[0.14, 0.14]} color={dormant ? '#667176' : failed ? '#633c48' : completed ? '#426453' : selected ? '#315e5e' : available ? '#344e4e' : '#313f43'} transparent={dormant} opacity={dormant ? 0.3 : 1} depthWrite={!dormant} roughness={0.84} metalness={0.12} /></mesh>
      {boardOutline && !dormant && (available || completed || nextUnlock || selected) && <MotherboardTerrain outline={boardOutline} highDetail={highDetail} />}
      {highDetail && (available || completed || nextUnlock) && [[-0.36, -0.44, 0.12], [0.28, -0.48, -0.22], [0.06, -0.39, 0.43]].map(([shardX, shardY, shardZ], index) => <mesh key={`shard-${index}`} position={[shardX, shardY, shardZ]} rotation={[Math.PI, index * 0.7, 0]} castShadow><coneGeometry args={[index === 1 ? 0.17 : 0.12, index === 1 ? 0.42 : 0.3, 5]} /><meshStandardMaterial color={index === 1 ? '#253c47' : '#365055'} roughness={0.82} metalness={0.12} /></mesh>)}
      {!dormant && <mesh position={[0, 0.412, 0]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[0.57, 0.6, 7]} /><meshBasicMaterial color={selected ? '#ffc37b' : completed ? '#53deb4' : nextUnlock ? '#77cbc0' : '#39b9bd'} transparent opacity={selected || completed ? 0.86 : nextUnlock ? 0.3 : 0.42} /></mesh>}
      {highDetail && !dormant && Array.from({ length: 7 }, (_, index) => {
        const angle = (index / 7) * Math.PI * 2;
        return <mesh key={index} position={[Math.cos(angle) * 0.67, 0.4, Math.sin(angle) * 0.67]}><boxGeometry args={[0.095, 0.024, 0.045]} /><meshStandardMaterial color="#d29355" metalness={0.62} roughness={0.35} /></mesh>;
      })}
      {highDetail && (available || completed || nextUnlock) && <>
        <CircuitVent position={[-0.42, 0.4, -0.22]} scale={0.72} />
        <CircuitVent position={[0.48, 0.4, -0.17]} scale={0.6} />
        <CircuitVent position={[0.25, 0.4, 0.42]} scale={0.52} />
      </>}
      {spotlight && ghostDronePath && <GhostTrail points={ghostDronePath} />}
      {(spotlight || selected) && <RepairDrone color={color} active={spotlight || selected} highDetail={highDetail} repairApproach={repairApproach} position={dronePosition ? [dronePosition[0], 0.48, dronePosition[1]] : undefined} flightPath={droneFlightPath} />}
      {spotlight && ghostDronePosition && <GhostDrone position={ghostDronePosition} />}
      {spotlight && beaconPosition && <MissionBeacon position={beaconPosition} color={color} dronePosition={dronePosition ?? [0, 0]} scanPulseId={scanPulseId} scannedPosition={scannedBeaconPosition} onScan={onScanBeacon} />}
      {spotlight && observedComponents && <EvidenceJudgmentTrace components={observedComponents} pulseId={judgmentPulseId} accepted={judgmentAccepted} highDetail={highDetail} />}
      {(available || completed || selected) && <group position={[0, 0.22, 0]} scale={1.12}><Landmark world={world} color={color} failed={failed} completed={completed} highDetail={highDetail} featured={selected || spotlight} /></group>}
      {highDetail && !dormant && [-1, 1].map((side) => <mesh key={side} position={[side * 0.54, 0.34, 0.31]}><sphereGeometry args={[0.075, 7, 5]} /><meshStandardMaterial color={color} emissive={color} emissiveIntensity={selected ? 0.75 : completed ? 0.45 : 0.24} /></mesh>)}
      {!dormant && <mesh position={[0, 0.84, 0]}><sphereGeometry args={[failed ? 0.115 : selected ? 0.105 : 0.08, 8, 6]} /><meshBasicMaterial color={failed ? '#ff667d' : completed ? '#a9ffda' : color} /></mesh>}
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

export function AdventureMapScene({ returnedRoute, selected, completed, unlockedWorlds, nextUnlockWorld, failedWorld, repairApproach, onSelect, focus, dronePosition, droneFlightPath, beaconPosition, scanPulseId, clearPulseId, clearPulseWorld, scannedBeaconPosition, labels, onScanBeacon, busXray, traceComponents, traceRevealed, traceCompleted, observedComponents, judgmentPulseId, judgmentAccepted, ghostDronePosition, ghostDronePath, landmarkCue }: AdventureMapProps & { landmarkCue?: AdventureLandmarkCue | null }) {
  const profile = useRenderProfile();
  const [reducedMotion, setReducedMotion] = useState(() => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReducedMotion(preference.matches);
    sync();
    preference.addEventListener('change', sync);
    return () => preference.removeEventListener('change', sync);
  }, []);
  const animateRoutes = profile.resolved !== 'performance' && !reducedMotion;
  const onDemand = profile.resolved === 'performance' || reducedMotion;
  const completedSet = new Set(completed);
  const unlockedSet = new Set(unlockedWorlds);
  const focusWorld = adventureWorlds.find((item) => item.id === selected) ?? adventureWorlds[0];
  return (
    <Canvas key={profile.resolved} frameloop={onDemand ? 'demand' : 'always'} shadows={profile.shadows ? 'percentage' : false} orthographic camera={{ position: [0, 14, 14], zoom: 43, near: 0.1, far: 80 }} dpr={[1, profile.pixelRatioCap]} gl={{ antialias: profile.antialias, alpha: true, powerPreference: profile.resolved === 'performance' ? 'low-power' : 'high-performance' }}>
      <RenderQualityMonitor onDemand={onDemand} />
      <StudioEnvironment />
      <FitAdventureCamera selected={selected} focus={focus} labels={labels} nextUnlockWorld={nextUnlockWorld} onDemand={onDemand} />
      <ambientLight intensity={0.82} color="#a8c6d2" />
      <directionalLight castShadow position={[-5, 10, 6]} intensity={1.55} color="#ffe0bd" shadow-mapSize-width={1024} shadow-mapSize-height={1024} />
      <pointLight position={[-5, 3, 2]} intensity={1.2} color="#23dbe8" distance={18} />
      <pointLight position={[5, 2, -2]} intensity={1.1} color="#dc854a" distance={15} />
      <BoardFloor center={focus ? [focusWorld.x, focusWorld.z] : [0, 0]} mapDetails={!focus} imageBackedOcean />
      {landmarkCue && landmarkCue.world === selected && <group position={[focusWorld.x, 0.24, focusWorld.z]} scale={1.26}>
        <AdventureLandmarkSignal cue={landmarkCue} />
      </group>}
      {!focus && busXray && <AdventureBusXray traceComponents={traceComponents} traceRevealed={traceRevealed} traceCompleted={traceCompleted} />}
      {!focus && adventureWorlds.slice(0, -1).map((item, index) => {
        const next = adventureWorlds[index + 1];
        const restored = completedSet.has(item.id) && completedSet.has(next.id);
        const connected = unlockedSet.has(next.id) && !completedSet.has(next.id);
        const active = selected === item.id && connected;
        const frontier = completedSet.has(item.id) && connected && !active;
        const direction = returnedRoute?.from === item.id && returnedRoute.to === next.id ? 1
          : returnedRoute?.from === next.id && returnedRoute.to === item.id ? -1 : 0;
        return <CircuitLink key={item.id} from={[item.x, item.z]} to={[next.x, next.z]} completed={restored} active={active} frontier={frontier} failed={failedWorld === item.id || failedWorld === next.id} animate={animateRoutes} routeDirection={direction} />;
      })}
      {!focus && animateRoutes && <SignalRunner active={completed.length > 0} />}
      <DriftCloud position={[-7.4, 2.5, 4.4]} delay={0.4} />
      <DriftCloud position={[7.1, 2.8, -3.8]} delay={1.8} />
      {focus
        ? <WorldIsland world={focusWorld.id} x={focusWorld.x} z={focusWorld.z} color={focusWorld.color} selected={true} spotlight={true} completed={completedSet.has(focusWorld.id)} available={unlockedSet.has(focusWorld.id)} nextUnlock={nextUnlockWorld === focusWorld.id} failed={failedWorld === focusWorld.id} repairApproach={repairApproach} highDetail={profile.resolved !== 'performance'} dronePosition={dronePosition} droneFlightPath={droneFlightPath} beaconPosition={beaconPosition} scanPulseId={scanPulseId} clearPulseId={clearPulseWorld === focusWorld.id ? clearPulseId : 0} scannedBeaconPosition={scannedBeaconPosition} onScanBeacon={onScanBeacon} observedComponents={observedComponents} judgmentPulseId={judgmentPulseId} judgmentAccepted={judgmentAccepted} ghostDronePosition={ghostDronePosition} ghostDronePath={ghostDronePath} />
        : adventureWorlds.map((item) => <WorldIsland key={item.id} world={item.id} x={item.x} z={item.z} color={selected === item.id || completedSet.has(item.id) ? item.color : unlockedSet.has(item.id) ? '#6e8987' : '#47565c'} selected={selected === item.id} spotlight={selected === item.id} completed={completedSet.has(item.id)} available={unlockedSet.has(item.id)} nextUnlock={nextUnlockWorld === item.id} failed={failedWorld === item.id} repairApproach={repairApproach} highDetail={profile.resolved !== 'performance'} onSelect={unlockedSet.has(item.id) ? () => onSelect(item.id) : undefined} dronePosition={dronePosition} droneFlightPath={droneFlightPath} beaconPosition={beaconPosition} scanPulseId={scanPulseId} clearPulseId={clearPulseWorld === item.id ? clearPulseId : 0} scannedBeaconPosition={scannedBeaconPosition} onScanBeacon={selected === item.id ? onScanBeacon : undefined} />)}
      <mesh position={[7.3, 0.02, -3.2]}><torusGeometry args={[0.48, 0.07, 5, 8]} /><meshBasicMaterial color="#83e9cf" /></mesh>
    </Canvas>
  );
}

type DefenseSceneProps = {
  nodes: Array<{ lane: DefenseLane; level: number } | null>;
  loads: Partial<Record<DefenseLane, number>>;
  residual: Partial<Record<DefenseLane, number>>;
  selectedSlot: number;
  reviewLane?: DefenseLane | null;
  focusedSlot?: number | null;
  actionCue?: DefenseActionCue | null;
  engaged: boolean;
  integrity: number;
  impact: boolean;
  showBoss?: boolean;
  bossAttacking?: boolean;
  proposedPlan?: { slot: number; lane: DefenseLane; kind: 'deploy' | 'replace' | 'upgrade' } | null;
  onSelectSlot: (slot: number) => void;
  maintenanceMenu?: RefObject<HTMLDivElement | null>;
};

function DefenseSlotMenuAnchor({ slot, target }: { slot: number; target: RefObject<HTMLDivElement | null> }) {
  const { camera, size } = useThree();
  const anchor = useMemo(() => new THREE.Vector3([-4.4, 0, 4.4][slot], 1.45, 1.25), [slot]);
  const projected = useMemo(() => new THREE.Vector3(), []);

  useFrame(() => {
    const element = target.current;
    if (!element) return;
    // oxlint-disable-next-line react/immutability
    projected.copy(anchor).project(camera);
    const x = (projected.x + 1) * size.width / 2;
    const y = (-projected.y + 1) * size.height / 2;
    const halfMenu = Math.min(150, size.width / 2 - 12);
    // oxlint-disable-next-line react/immutability -- update the DOM anchor outside React rendering in the R3F frame loop.
    element.style.left = `${Math.max(halfMenu + 12, Math.min(size.width - halfMenu - 12, x))}px`;
    const menuHeight = element.offsetHeight || 226;
    const placeBelow = y < menuHeight + 28;
    element.dataset.placement = placeBelow ? 'below' : 'above';
    element.style.top = placeBelow
      ? `${Math.max(14, Math.min(size.height - menuHeight - 14, y + 16))}px`
      : `${Math.max(menuHeight + 28, Math.min(size.height - 18, y))}px`;
    element.style.visibility = projected.z < 1 ? 'visible' : 'hidden';
  });

  return null;
}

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

function DefenseTower({ x, node, selected, focused, reviewSelected, proposal, onSelect }: { x: number; node: { lane: DefenseLane; level: number } | null; selected: boolean; focused: boolean; reviewSelected?: boolean; proposal?: { lane: DefenseLane; kind: 'deploy' | 'replace' | 'upgrade' } | null; onSelect: () => void }) {
  const [hovered, setHovered] = useState(false);
  const canvas = useThree((state) => state.gl.domElement);
  useEffect(() => () => { if (hovered) canvas.style.removeProperty('cursor'); }, [canvas, hovered]);
  const towerColor: Record<string, string> = { memory: '#5de0c5', storage: '#ffd369', cpu: '#ff9b61', gpu: '#a194ff', cooling: '#71dbff', psu: '#ff7887' };
  const color = node ? towerColor[node.lane] ?? '#75e3ce' : '#4d7380';
  const height = node?.level === 2 ? 0.92 : 0.65;
  return (
    <group position={[x, 0, 1.25]} onPointerOver={(event) => { event.stopPropagation(); setHovered(true); canvas.style.cursor = 'pointer'; }} onPointerOut={() => { setHovered(false); canvas.style.removeProperty('cursor'); }} onClick={(event) => { event.stopPropagation(); onSelect(); }}>
      <mesh position={[0, 0.04, 0]}><cylinderGeometry args={[0.9, 1.05, 0.2, 8]} /><meshStandardMaterial color={selected ? '#756d4b' : '#315a62'} /></mesh>
      {node ? <DefenseNodeModel lane={node.lane} color={color} height={height} /> : <mesh position={[0, 0.24, 0]}><torusGeometry args={[0.3, 0.045, 5, 8]} /><meshBasicMaterial color="#9ac4bb" /></mesh>}
      <mesh position={[0, 0.014, 0]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[0.75, 0.87, 8]} /><meshBasicMaterial color={selected ? '#fff0a0' : color} /></mesh>
      {(focused || hovered) && <mesh position={[0, 0.17, 0]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[0.95, 1.02, 12]} /><meshBasicMaterial color="#fff2b7" toneMapped={false} depthWrite={false} /></mesh>}
      {reviewSelected && <mesh position={[0, 0.19, 0]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[1.08, 1.17, 16]} /><meshBasicMaterial color="#b5ffe4" toneMapped={false} depthWrite={false} /></mesh>}
      {node?.level === 2 && <mesh position={[0, 0.82, 0]}><torusGeometry args={[0.65, 0.035, 5, 10]} /><meshBasicMaterial color="#fff0a0" /></mesh>}
      {proposal && <>
        <mesh position={[0, 0.205, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={proposal.kind === 'upgrade' ? [1.18, 1.28, 12] : [1.12, 1.24, 12]} />
          <meshBasicMaterial color={proposal.kind === 'upgrade' ? '#fff0a0' : towerColor[proposal.lane]} transparent opacity={0.95} toneMapped={false} depthWrite={false} />
        </mesh>
        {proposal.kind === 'upgrade' ? <mesh position={[0, 1.02, 0]}>
          <torusGeometry args={[0.66, 0.045, 5, 10]} />
          <meshBasicMaterial color="#fff0a0" transparent opacity={0.9} toneMapped={false} depthWrite={false} />
        </mesh> : <group position={[0, 0.1, -0.12]}>
          <mesh position={[0, 0.3, 0]}>
            <cylinderGeometry args={[0.31, 0.44, 0.6, 6]} />
            <meshBasicMaterial color={towerColor[proposal.lane]} transparent opacity={0.34} toneMapped={false} depthWrite={false} />
          </mesh>
          <mesh position={[0, 0.64, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.36, 0.44, 8]} />
            <meshBasicMaterial color={towerColor[proposal.lane]} transparent opacity={0.85} toneMapped={false} depthWrite={false} />
          </mesh>
        </group>}
      </>}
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

function DefenseReviewRoute({ lane, nodes, residual, simple }: { lane: DefenseLane; nodes: Array<{ lane: DefenseLane } | null>; residual: Partial<Record<DefenseLane, number>>; simple: boolean }) {
  const slot = nodes.findIndex(node => node?.lane === lane);
  const x = [-4.4, 0, 4.4][slot];
  const z = defenseLaneRouteZ[lane];
  const points: Array<[number, number]> = [[-7.05, z], [slot >= 0 ? x : 7.1, z]];
  if (slot >= 0) points.push([x, 1.25]);
  else points.push([7.1, -1.35]);
  if (slot >= 0 && (residual[lane] ?? 0) > 0) points.push([x, z], [7.1, z], [7.1, -1.35]);
  return <group>
    {points.slice(1).map(([endX, endZ], index) => {
      const [startX, startZ] = points[index];
      const dx = endX - startX;
      const dz = endZ - startZ;
      const length = Math.hypot(dx, dz);
      if (length < 0.001) return null;
      return <mesh key={index} position={[(startX + endX) / 2, 0.16, (startZ + endZ) / 2]} rotation={[-Math.PI / 2, 0, -Math.atan2(dz, dx)]}>
        <planeGeometry args={[length, simple ? 0.12 : 0.16]} /><meshBasicMaterial color={defenseLaneColors[lane]} transparent opacity={0.9} toneMapped={false} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>;
    })}
    <mesh position={[-7.05, 0.2, z]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[0.22, 0.34, 12]} /><meshBasicMaterial color="#b5ffe4" toneMapped={false} depthWrite={false} /></mesh>
  </group>;
}

function IncomingPackets({ active, nodes, loads, residual, reduced }: {
  active: boolean;
  nodes: Array<{ lane: DefenseLane; level: number } | null>;
  loads: Partial<Record<DefenseLane, number>>;
  residual: Partial<Record<DefenseLane, number>>;
  reduced: boolean;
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
      const t = reduced ? Math.min(0.85, 0.2 + packet.delay) : (clock.elapsedTime * 0.55 + packet.delay) % 1;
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

function DefenseBolts({ nodes, active, loads, residual, reduced }: {
  nodes: Array<{ lane: DefenseLane; level: number } | null>;
  active: boolean;
  loads: Partial<Record<DefenseLane, number>>;
  residual: Partial<Record<DefenseLane, number>>;
  reduced: boolean;
}) {
  const bolts = useRef<Array<THREE.Mesh | null>>([null, null, null]);
  const starts = [-4.4, 0, 4.4];
  useFrame(({ clock }) => {
    bolts.current.forEach((bolt, index) => {
      if (!bolt) return;
      const node = nodes[index];
      if (!node) { bolt.visible = false; return; }
      const pressure = Math.max(loads[node.lane] ?? 0, residual[node.lane] ?? 0);
      const t = reduced ? 0.65 : (clock.elapsedTime * (node.level === 2 ? 1.45 : 1.12) + index * 0.29) % 1;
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

function DefenseCore({ integrity, impact, reduced }: { integrity: number; impact: boolean; reduced: boolean }) {
  const shield = useRef<THREE.Mesh>(null);
  const ring = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    const safeRatio = Math.max(0, Math.min(100, integrity)) / 100;
    const pulse = reduced ? 1 : 1 + Math.sin(clock.elapsedTime * (integrity < 45 ? 4.2 : 2.1)) * 0.045;
    if (shield.current) {
      shield.current.scale.setScalar(pulse * (0.78 + safeRatio * 0.1));
      const material = shield.current.material as THREE.MeshStandardMaterial;
      material.color.set(impact || integrity < 45 ? '#ff7880' : '#7af2d2');
      material.opacity = integrity < 45 && !reduced ? 0.08 + Math.abs(Math.sin(clock.elapsedTime * 4.2)) * 0.13 : 0.13 + safeRatio * 0.08;
    }
    if (ring.current) ring.current.rotation.y = reduced ? 0 : clock.elapsedTime * 0.7;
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
    // oxlint-disable-next-line react/immutability
    camera.zoom = Math.max(1, Math.min(41, (size.width - 24) / 18, (size.height - 106) / 14));
    camera.updateProjectionMatrix();
  }, [camera, size.width, size.height]);
  return null;
}

export function DefenseMapScene({ nodes, loads, residual, selectedSlot, reviewLane, focusedSlot, actionCue, engaged, integrity, impact, showBoss = false, bossAttacking = false, proposedPlan, onSelectSlot, maintenanceMenu }: DefenseSceneProps) {
  const profile = useRenderProfile();
  const reduced = useDefenseReducedMotion();
  return (
    <Canvas key={profile.resolved} frameloop={reduced || profile.resolved === 'performance' ? 'demand' : 'always'} shadows={profile.shadows ? 'percentage' : false} orthographic camera={{ position: [0, 11, 12], zoom: 41, near: 0.1, far: 80 }} dpr={[1, profile.pixelRatioCap]} gl={{ antialias: profile.antialias, alpha: true, powerPreference: profile.resolved === 'performance' ? 'low-power' : 'high-performance' }}>
      <RenderQualityMonitor />
      <StudioEnvironment />
      <FitDefenseCamera />
      <ambientLight intensity={1.35} />
      <directionalLight castShadow position={[-4, 9, 5]} intensity={2.4} color="#fff5d4" shadow-mapSize-width={1024} shadow-mapSize-height={1024} />
      <pointLight position={[-4, 4, 1]} intensity={1.35} color="#57e0c9" distance={15} />
      <BoardFloor color="#198695" imageBackedOcean />
      <DefenseDeck />
      <DefenseVent position={[-5.65, 0, -3.65]} color="#7ee5d1" />
      <DefenseVent position={[-1.95, 0, -3.9]} color="#9ad8ff" />
      <DefenseVent position={[2.1, 0, -3.85]} color="#a89aff" />
      <DefenseVent position={[4.65, 0, 3.85]} color="#ffd27a" />
      <DefenseCitadel />
      <Suspense fallback={null}>{showBoss && <DefenseLeviathan attacking={bossAttacking} />}</Suspense>
      {nodes.map((node, index) => <DefenseTower key={index} x={[-4.4, 0, 4.4][index]} node={node} selected={selectedSlot === index} focused={focusedSlot === index} reviewSelected={Boolean(reviewLane && node?.lane === reviewLane)} proposal={proposedPlan?.slot === index ? { lane: proposedPlan.lane, kind: proposedPlan.kind } : null} onSelect={() => onSelectSlot(index)} />)}
      {reviewLane && <DefenseReviewRoute lane={reviewLane} nodes={nodes} residual={residual} simple={profile.resolved === 'performance'} />}
      {maintenanceMenu && <DefenseSlotMenuAnchor slot={selectedSlot} target={maintenanceMenu} />}
      <IncomingPackets active={engaged} nodes={nodes} loads={loads} residual={residual} reduced={reduced} />
      <DefenseBolts nodes={nodes} active={engaged} loads={loads} residual={residual} reduced={reduced} />
      <DefenseCore integrity={integrity} impact={impact} reduced={reduced} />
      <DefenseFeedback nodes={nodes} loads={loads} residual={residual} engaged={engaged} cue={actionCue} reduced={reduced} />
    </Canvas>
  );
}

type ArenaNodeId = 'cpu' | 'gpu' | 'memory' | 'storage' | 'psu' | 'cooling' | 'motherboard' | 'case' | 'network' | 'firmware' | 'operatingSystem' | 'driver' | 'display';
export type ArenaSceneCue = { id: number; kind: 'scan' | 'repair' | 'adjust' | 'lock' | 'victory' | 'defeat'; target: SimulationComponentId | null };
const arenaCueColors: Record<ArenaSceneCue['kind'], string> = { scan: '#69e7ed', repair: '#ffc16d', adjust: '#85b8ff', lock: '#ffe093', victory: '#80f3c8', defeat: '#ff9278' };
type ArenaSceneProps = { selected: ArenaNodeId; predictionLocked: boolean; completed: boolean; onPick?: (id: SimulationComponentId) => void; actionCue?: ArenaSceneCue };

const arenaTargetLayout: Array<{ type: ArenaNodeId; x: number; z: number; color: string }> = [
  { type: 'cpu', x: -3.3, z: -1.6, color: '#ff9a62' },
  { type: 'gpu', x: 3.3, z: -1.6, color: '#a194ff' },
  { type: 'memory', x: 0, z: 3.05, color: '#64e1bf' },
  { type: 'storage', x: -4.3, z: 2.1, color: '#ffd369' },
  { type: 'psu', x: 4.3, z: 2.1, color: '#ff7887' },
  { type: 'cooling', x: 0, z: -4.1, color: '#71dbff' },
  { type: 'motherboard', x: -2.2, z: 4.22, color: '#63e4a4' },
  { type: 'case', x: 2.2, z: 4.22, color: '#6db9ff' },
  { type: 'network', x: -5, z: -1.2, color: '#60dce9' },
  { type: 'firmware', x: -2.2, z: -4.25, color: '#ffbf66' },
  { type: 'operatingSystem', x: 2.2, z: -4.25, color: '#b396ff' },
  { type: 'driver', x: 5, z: -1.2, color: '#f17abd' },
  { type: 'display', x: 0, z: 5.25, color: '#6bdfff' },
];

function ArenaCameraFit() {
  const camera = useThree((state) => state.camera);
  const size = useThree((state) => state.size);
  const canvas = useThree((state) => state.gl.domElement);
  const invalidate = useThree((state) => state.invalidate);
  useLayoutEffect(() => {
    if (!('isOrthographicCamera' in camera) || !camera.isOrthographicCamera) return;
    const orthographicCamera = camera as THREE.OrthographicCamera;
    const fittedZoom = Math.max(1, Math.min(42, (size.width - 24) / 14, (size.height - 56) / 10.8));
    // oxlint-disable-next-line react/immutability -- R3F camera zoom is mutable scene state and must track the viewport.
    orthographicCamera.zoom = fittedZoom;
    orthographicCamera.updateProjectionMatrix();
    orthographicCamera.updateMatrixWorld();
    // Expose the actual scene projection for browser hit-test verification.
    canvas.dataset.arenaTargets = JSON.stringify(Object.fromEntries(arenaTargetLayout.map(({ type, x, z }) => {
      const point = new THREE.Vector3(x, 0.56, z).project(orthographicCamera);
      return [type, { x: point.x, y: point.y }];
    })));
    invalidate();
  }, [camera, canvas, invalidate, size.height, size.width]);
  return null;
}

function ArenaDeckTraces() {
  const traces = useRef<THREE.InstancedMesh>(null);
  const invalidate = useThree((state) => state.invalidate);
  const matrices = useMemo(() => arenaTargetLayout.map(({ x, z }) => {
    const transform = new THREE.Object3D();
    const length = Math.hypot(x, z);
    const inset = 1.12;
    const midpoint = (length + inset) / 2;
    transform.position.set(x / length * midpoint, -0.062, z / length * midpoint);
    transform.rotation.y = Math.atan2(x, z);
    transform.scale.set(1, 1, Math.max(0.1, length - inset));
    transform.updateMatrix();
    return transform.matrix.clone();
  }), []);
  useEffect(() => {
    if (!traces.current) return;
    matrices.forEach((matrix, index) => traces.current?.setMatrixAt(index, matrix));
    traces.current.instanceMatrix.needsUpdate = true;
    invalidate();
  }, [invalidate, matrices]);
  return <instancedMesh ref={traces} args={[undefined, undefined, matrices.length]}>
    <boxGeometry args={[0.045, 0.018, 1]} />
    <meshStandardMaterial color="#4e8891" emissive="#1b5158" emissiveIntensity={0.22} metalness={0.4} roughness={0.5} />
  </instancedMesh>;
}

function ArenaTarget({ x, z, color, focus, type, detailed, onPick }: { x: number; z: number; color: string; focus: boolean; type: ArenaNodeId; detailed: boolean; onPick?: (id: SimulationComponentId) => void }) {
  const moduleShape: [number, number, number] = type === 'gpu' ? [0.74, 0.27, 0.32]
    : type === 'memory' ? [0.16, 0.48, 0.2]
    : type === 'display' ? [0.48, 0.34, 0.08]
    : type === 'motherboard' ? [0.58, 0.11, 0.46]
    : type === 'network' ? [0.48, 0.13, 0.34]
    : type === 'firmware' || type === 'driver' ? [0.34, 0.14, 0.34]
    : type === 'operatingSystem' ? [0.45, 0.11, 0.36]
    : type === 'case' ? [0.34, 0.52, 0.28]
    : [0.46, 0.46, 0.46];
  return <group position={[x, 0.1, z]}
    onClick={onPick ? (event) => { event.stopPropagation(); onPick(type); } : undefined}
    onPointerOver={onPick ? (event) => {
      event.stopPropagation();
      if (event.nativeEvent.target instanceof HTMLCanvasElement) event.nativeEvent.target.style.cursor = 'pointer';
    } : undefined}
    onPointerOut={(event) => { if (event.nativeEvent.target instanceof HTMLCanvasElement) event.nativeEvent.target.style.removeProperty('cursor'); }}>
    {focus && <mesh position={[0, 0.14, 0]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[0.79, 0.88, 6]} /><meshBasicMaterial color="#fff1ae" /></mesh>}
    <mesh position={[0, 0.03, 0]}><cylinderGeometry args={[0.76, 0.9, 0.18, 6]} /><meshStandardMaterial color={focus ? '#78543e' : '#1c4a59'} emissive={focus ? color : '#000000'} emissiveIntensity={focus ? 0.12 : 0} /></mesh>
    <ArenaHardwareModel type={type} enabled={focus && detailed} fallback={<>
    <mesh position={[0, 0.46, 0]}><boxGeometry args={moduleShape} /><meshStandardMaterial color={color} emissive={focus ? color : '#000000'} emissiveIntensity={focus ? 0.48 : 0.06} metalness={0.3} roughness={0.42} /></mesh>
    {type === 'gpu' && [-0.2, 0.2].map((dx) => <mesh key={dx} position={[dx, 0.48, 0.18]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.11, 0.11, 0.06, 8]} /><meshBasicMaterial color="#eee7ff" /></mesh>)}
    {type === 'motherboard' && <>{[-0.18, 0.18].map((dx) => <mesh key={dx} position={[dx, 0.54, 0]}><boxGeometry args={[0.12, 0.05, 0.16]} /><meshBasicMaterial color="#e6c77d" /></mesh>)}</>}
    {type === 'case' && <mesh position={[0, 0.46, 0]}><boxGeometry args={[0.31, 0.5, 0.25]} /><meshBasicMaterial color="#c9e9ff" wireframe transparent opacity={0.74} /></mesh>}
    {type === 'network' && [-0.12, 0.12].map((dx) => <mesh key={dx} position={[dx, 0.72, -0.09]} rotation={[0, 0, -0.18]}><cylinderGeometry args={[0.018, 0.018, 0.34, 5]} /><meshStandardMaterial color="#e0f6f0" metalness={0.65} /></mesh>)}
    {(type === 'firmware' || type === 'driver') && <>{[-0.22, 0.22].flatMap((dx) => [-0.14, 0.14].map((dz) => <mesh key={`${dx}-${dz}`} position={[dx, 0.47, dz]}><boxGeometry args={[0.09, 0.045, 0.045]} /><meshBasicMaterial color="#f4d98b" /></mesh>))}</>}
    {type === 'operatingSystem' && <mesh position={[0, 0.55, 0]}><octahedronGeometry args={[0.15, 0]} /><meshBasicMaterial color="#ecddff" /></mesh>}
    {type === 'display' && <mesh position={[0, 0.47, 0.055]}><planeGeometry args={[0.32, 0.22]} /><meshStandardMaterial color="#b7f4ff" emissive="#69d9ff" emissiveIntensity={0.5} /></mesh>}
    {type === 'storage' && <mesh position={[0.18, 0.71, 0]}><sphereGeometry args={[0.04, 7, 5]} /><meshBasicMaterial color="#fff0a5" /></mesh>}
    {type === 'psu' && <mesh position={[0, 0.75, 0]}><torusGeometry args={[0.16, 0.035, 5, 8]} /><meshBasicMaterial color="#ffe2a1" /></mesh>}
    {type === 'cooling' && <mesh position={[0, 0.75, 0]}><coneGeometry args={[0.17, 0.3, 5]} /><meshBasicMaterial color="#c5f4ff" /></mesh>}
    </>} />
    <mesh position={[0, 0.78, 0]}><sphereGeometry args={[0.055, 7, 5]} /><meshBasicMaterial color={focus ? '#fff2a5' : color} /></mesh>
    {focus && <pointLight position={[0, 0.6, 0]} color={color} intensity={0.58} distance={2.8} />}
  </group>;
}

function ArenaActionSignal({ cue, reduced, simple }: { cue: ArenaSceneCue; reduced: boolean; simple: boolean }) {
  const group = useRef<THREE.Group>(null);
  const started = useRef(performance.now());
  const invalidate = useThree(state => state.invalidate);
  const target = cue.target ? arenaTargetLayout.find(item => item.type === cue.target) : undefined;
  const color = arenaCueColors[cue.kind];
  useEffect(() => { invalidate(); }, [invalidate]);
  useFrame(() => {
    if (!group.current || reduced || simple) return;
    const phase = Math.min(1, (performance.now() - started.current) / 650);
    group.current.scale.set(1 + phase * 0.22, 1, 1 + phase * 0.22);
    if (phase < 1) invalidate();
  });
  return <group position={[target?.x ?? 0, target ? 0.17 : 0.22, target?.z ?? 0]}>
    <group ref={group}>
      {cue.kind === 'scan' && <>{[0.89, 1.08].map(radius => <mesh key={radius} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[radius, radius + 0.045, 20]} /><meshBasicMaterial color={color} toneMapped={false} side={THREE.DoubleSide} /></mesh>)}</>}
      {cue.kind === 'repair' && <>
        <mesh rotation={[-Math.PI / 2, 0, Math.PI / 4]}><ringGeometry args={[1.05, 1.14, 4]} /><meshBasicMaterial color={color} toneMapped={false} /></mesh>
        <mesh position={[0, 0.78, 0]}><octahedronGeometry args={[0.12, 0]} /><meshBasicMaterial color={color} /></mesh>
      </>}
      {cue.kind === 'adjust' && <>{[0, 1, 2, 3].map(index => {
        const angle = index * Math.PI / 2;
        return <mesh key={index} position={[Math.cos(angle) * 0.98, 0.06, Math.sin(angle) * 0.98]} rotation={[0, -angle, 0]}><boxGeometry args={[0.3, 0.08, 0.14]} /><meshBasicMaterial color={color} /></mesh>;
      })}</>}
      {(cue.kind === 'lock' || cue.kind === 'victory' || cue.kind === 'defeat') && <mesh rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[1.24, 1.38, 6]} /><meshBasicMaterial color={color} toneMapped={false} /></mesh>}
    </group>
  </group>;
}

export function ArenaScene({ selected, predictionLocked, completed, onPick, actionCue }: ArenaSceneProps) {
  const profile = useRenderProfile();
  const [activeCue, setActiveCue] = useState<ArenaSceneCue | null>(null);
  const [reducedMotion, setReducedMotion] = useState(() => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setReducedMotion(preference.matches);
    preference.addEventListener('change', onChange);
    return () => preference.removeEventListener('change', onChange);
  }, []);
  useEffect(() => {
    if (!actionCue?.id) { setActiveCue(null); return; }
    setActiveCue(actionCue);
    const timer = window.setTimeout(() => setActiveCue(null), 700);
    return () => window.clearTimeout(timer);
  }, [actionCue]);
  const active = predictionLocked ? selected : null;
  return (
    <Canvas key={profile.resolved} frameloop="demand" shadows={profile.shadows ? 'percentage' : false} orthographic camera={{ position: [0, 12, 12], zoom: 42, near: 0.1, far: 80 }} dpr={[1, profile.pixelRatioCap]} gl={{ antialias: profile.antialias, alpha: true, powerPreference: profile.resolved === 'performance' ? 'low-power' : 'high-performance' }}>
      <RenderQualityMonitor onDemand />
      <StudioEnvironment />
      <ArenaCameraFit />
      <ambientLight intensity={1.3} />
      <directionalLight castShadow position={[-5, 9, 6]} intensity={2} color="#fff0dc" shadow-mapSize-width={1024} shadow-mapSize-height={1024} />
      <mesh position={[0, -0.3, 0]}><cylinderGeometry args={[6.5, 6.9, 0.42, 8]} /><meshStandardMaterial color="#253c4d" /></mesh>
      <ArenaDeckTraces />
      <mesh position={[0, -0.055, 0]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[5.55, 5.64, 13]} /><meshBasicMaterial color={completed ? '#69f0c5' : predictionLocked ? '#ffd06b' : '#52778b'} /></mesh>
      <mesh position={[0, 0.1, 0]}><cylinderGeometry args={[1.05, 1.25, 0.38, 6]} /><meshStandardMaterial color="#395e6a" /></mesh>
      <mesh position={[0, 0.47, 0]}><octahedronGeometry args={[0.57, 0]} /><meshStandardMaterial color={activeCue ? arenaCueColors[activeCue.kind] : completed ? '#80f3c8' : '#f1bb69'} emissive={activeCue ? arenaCueColors[activeCue.kind] : '#e9a64f'} emissiveIntensity={0.26} /></mesh>
      <mesh position={[0, 0.99, 0]}><torusGeometry args={[0.81, 0.045, 5, 8]} /><meshBasicMaterial color={activeCue ? arenaCueColors[activeCue.kind] : completed ? '#8ff6cf' : '#ffcc74'} /></mesh>
      {arenaTargetLayout.map(({ type, x, z, color }) => <ArenaTarget key={type} x={x} z={z} type={type} color={color} focus={active === type} detailed={profile.resolved !== 'performance'} onPick={onPick} />)}
      {activeCue && <ArenaActionSignal key={activeCue.id} cue={activeCue} reduced={reducedMotion} simple={profile.resolved === 'performance'} />}
    </Canvas>
  );
}

