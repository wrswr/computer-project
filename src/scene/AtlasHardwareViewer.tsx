import { useEffect, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import * as THREE from 'three';
import { GameCanvas } from './GameCanvas';
import { StudioEnvironment } from './StudioEnvironment';
import { ArenaHardwareModel } from './ArenaHardwareModel';
import { AtlasNamedHardwareModel, type AtlasCpuFitPreview, type AtlasModelStatus } from './AtlasNamedHardwareModel';
import { useRenderProfile } from './render-quality';
import type { SimulationComponentId } from '../simulation/engine';
import type { BoardGroupId } from './atlas-board-groups';

export type ViewCommand = { id: number; action: 'left' | 'right' | 'reset' | 'vrm' | 'wires' | 'gpuPlug' | 'epsPlug' | 'rotor' | 'radiator' | 'boardFront' | 'boardPower' | 'boardStorage' };

function ViewerControls({ command, studio }: { command: ViewCommand | null; studio: boolean }) {
  const { camera, gl, invalidate } = useThree();
  const controls = useRef<OrbitControls | null>(null);
  useEffect(() => {
    const orbit = new OrbitControls(camera, gl.domElement);
    orbit.target.set(0, 1.56, 0);
    orbit.enableDamping = false;
    orbit.enablePan = studio;
    orbit.minDistance = studio ? 0.52 : 3;
    orbit.maxDistance = 9;
    orbit.update();
    orbit.saveState();
    const requestFrame = () => invalidate();
    orbit.addEventListener('change', requestFrame);
    controls.current = orbit;
    invalidate();
    return () => { controls.current = null; orbit.removeEventListener('change', requestFrame); orbit.dispose(); };
  }, [camera, gl, invalidate, studio]);
  useEffect(() => {
    const orbit = controls.current;
    if (!orbit || !command) return;
    if (command.action === 'reset') orbit.reset();
    else if (command.action === 'boardFront' || command.action === 'boardPower' || command.action === 'boardStorage') {
      const front = command.action === 'boardFront';
      const power = command.action === 'boardPower';
      if (front) orbit.target.set(0, 1.56, 0);
      else if (power) orbit.target.set(-0.48, 2.42, 0.02);
      else orbit.target.set(0.89, 0.72, 0);
      const aspect = gl.domElement.clientWidth / Math.max(1, gl.domElement.clientHeight);
      camera.position.copy(orbit.target).add(new THREE.Vector3(front ? 0 : 0.16, front ? 0 : -0.1,
        (front ? 4.05 : power ? 2.07 : 1.57) / Math.min(1, Math.max(0.46, aspect))));
      orbit.update();
    } else if (command.action === 'rotor' || command.action === 'radiator') {
      const rotor = command.action === 'rotor';
      if (rotor) orbit.target.set(-0.21, 1.96, 0.2);
      else orbit.target.set(-0.46, 1.38, 0.31);
      camera.position.copy(orbit.target).add(rotor ? new THREE.Vector3(0.96, 0.26, 0.83) : new THREE.Vector3(0.21, 0.14, 0.82));
      orbit.update();
    } else if (command.action === 'gpuPlug' || command.action === 'epsPlug') {
      const gpu = command.action === 'gpuPlug';
      if (gpu) orbit.target.set(-0.175, 1.43, 0.31);
      else orbit.target.set(-0.73, 2.43, -0.23);
      camera.position.copy(orbit.target).add(gpu ? new THREE.Vector3(0.38, 0.36, 0.69) : new THREE.Vector3(0.12, 0.06, 0.78));
      orbit.update();
    } else if (command.action === 'vrm' || command.action === 'wires') {
      if (command.action === 'vrm') orbit.target.set(-0.43, 2.16, 0.03);
      else orbit.target.set(0.31, 1.91, -0.12);
      camera.position.copy(orbit.target).add(new THREE.Vector3(0.33, 0.34, command.action === 'wires' ? 0.89 : 1.65));
      orbit.update();
    } else {
      const offset = camera.position.clone().sub(orbit.target);
      offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), command.action === 'left' ? Math.PI / 8 : -Math.PI / 8);
      camera.position.copy(orbit.target).add(offset);
      orbit.update();
    }
    invalidate();
  }, [command, camera, gl, invalidate]);
  return null;
}

function IntegratedGraphicsFallback() {
  return <group position={[0, 1.56, 0]}>
    <mesh position={[-0.78, 0.08, 0]}><boxGeometry args={[0.82, 0.16, 0.82]} /><meshStandardMaterial color="#243d35" metalness={0.58} roughness={0.46} /></mesh>
    <mesh position={[-0.78, 0.18, 0]}><boxGeometry args={[0.45, 0.035, 0.45]} /><meshStandardMaterial color="#b8c2b6" metalness={0.72} roughness={0.34} /></mesh>
    <mesh position={[-0.78, 0.204, 0]}><boxGeometry args={[0.24, 0.012, 0.24]} /><meshStandardMaterial color="#4b7b77" metalness={0.38} roughness={0.42} /></mesh>
    <mesh position={[0.78, 0.06, 0]}><boxGeometry args={[0.72, 0.44, 0.22]} /><meshStandardMaterial color="#27383b" metalness={0.52} roughness={0.48} /></mesh>
    <mesh position={[0.78, 0.065, 0.124]}><boxGeometry args={[0.2, 0.12, 0.035]} /><meshStandardMaterial color="#87918d" metalness={0.62} roughness={0.4} /></mesh>
    <mesh position={[0.78, 0.065, 0.148]}><boxGeometry args={[0.12, 0.055, 0.012]} /><meshStandardMaterial color="#10191a" metalness={0.1} roughness={0.7} /></mesh>
    <mesh position={[0.78, -0.08, 0.124]}><boxGeometry args={[0.2, 0.12, 0.035]} /><meshStandardMaterial color="#87918d" metalness={0.62} roughness={0.4} /></mesh>
    <mesh position={[0.78, -0.08, 0.148]}><boxGeometry args={[0.12, 0.055, 0.012]} /><meshStandardMaterial color="#10191a" metalness={0.1} roughness={0.7} /></mesh>
    <mesh position={[0, 0.012, 0]}><boxGeometry args={[0.92, 0.025, 0.04]} /><meshStandardMaterial color="#54bfa2" emissive="#143b32" emissiveIntensity={0.35} roughness={0.5} /></mesh>
  </group>;
}

function StorageInterfaceFallback({ formFactor }: { formFactor: 'SATA' | 'M.2 NVMe' }) {
  if (formFactor === 'SATA') return <group position={[0, 1.56, 0]} rotation={[0.16, -0.22, 0]}>
    <mesh><boxGeometry args={[2.45, 0.14, 1.72]} /><meshStandardMaterial color="#252d31" metalness={0.62} roughness={0.48} /></mesh>
    <mesh position={[0, 0.078, 0]}><boxGeometry args={[2.22, 0.018, 1.48]} /><meshStandardMaterial color="#333b3d" metalness={0.46} roughness={0.56} /></mesh>
    <mesh position={[0, 0, 0.88]}><boxGeometry args={[0.9, 0.1, 0.08]} /><meshStandardMaterial color="#cfb873" metalness={0.78} roughness={0.3} /></mesh>
    <mesh position={[0.36, 0.092, -0.23]}><boxGeometry args={[0.66, 0.035, 0.48]} /><meshStandardMaterial color="#596d59" metalness={0.34} roughness={0.52} /></mesh>
  </group>;
  return <group position={[0, 1.56, 0]} rotation={[0.04, -0.16, 0]}>
    <mesh><boxGeometry args={[2.18, 0.065, 0.56]} /><meshStandardMaterial color="#24453b" metalness={0.38} roughness={0.56} /></mesh>
    <mesh position={[-0.82, 0.045, 0]}><boxGeometry args={[0.34, 0.018, 0.42]} /><meshStandardMaterial color="#bb9b45" metalness={0.74} roughness={0.34} /></mesh>
    <mesh position={[0.25, 0.045, 0]}><boxGeometry args={[0.42, 0.07, 0.34]} /><meshStandardMaterial color="#323a40" metalness={0.52} roughness={0.44} /></mesh>
    <mesh position={[0.78, 0.045, 0]}><boxGeometry args={[0.22, 0.052, 0.28]} /><meshStandardMaterial color="#171e22" metalness={0.45} roughness={0.48} /></mesh>
    <mesh position={[1.03, 0.045, 0]}><boxGeometry args={[0.08, 0.012, 0.46]} /><meshStandardMaterial color="#d1b76d" metalness={0.8} roughness={0.28} /></mesh>
  </group>;
}

export default function AtlasHardwareViewer({ part, command, modelPath, initialQuaternion, status, onStatus, attempt, boardSelection, onBoardPick, cpuFit, coinCellStage, gpuSelection, onGpuPartPick, powerConnectorSelection, onPowerConnectorPick, integratedGraphicsReference = false, storageFallbackInterface }: {
  part: SimulationComponentId | 'battery';
  command: ViewCommand | null;
  modelPath?: string;
  initialQuaternion?: [number, number, number, number];
  status: AtlasModelStatus;
  onStatus: (status: AtlasModelStatus) => void;
  attempt: number;
  boardSelection?: BoardGroupId | null;
  onBoardPick?: (id: BoardGroupId) => void;
  cpuFit?: AtlasCpuFitPreview;
  coinCellStage?: 'seated' | 'lifted';
  gpuSelection?: 'core' | 'vram' | null;
  onGpuPartPick?: (selection: 'core' | 'vram') => void;
  powerConnectorSelection?: 'atx24' | 'eps8' | 'pcie6plus2' | '12v2x6' | null;
  onPowerConnectorPick?: (selection: 'atx24' | 'eps8' | 'pcie6plus2' | '12v2x6') => void;
  integratedGraphicsReference?: boolean;
  storageFallbackInterface?: 'SATA' | 'M.2 NVMe';
}) {
  const profile = useRenderProfile();
  const studio = modelPath?.startsWith('models/atx-studio-v3/') === true || modelPath === 'models/msi-pro-b650m-a-wifi-preview/gallery-front.glb';
  return <GameCanvas key={profile.resolved} frameloop="demand" camera={{ position: studio ? [1.65, 2.85, 4.75] : [3.5, 3.6, 4.5], fov: 40 }} dpr={[1, profile.pixelRatioCap]} gl={{ antialias: profile.antialias, powerPreference: 'low-power' }}>
    <ambientLight intensity={1.8} /><directionalLight position={[4, 7, 5]} intensity={2.5} />
    <StudioEnvironment variant={studio ? 'workshop-product' : 'room'} />
    {modelPath && status !== 'failed'
      ? <AtlasNamedHardwareModel key={modelPath + ':' + attempt} path={modelPath} initialQuaternion={initialQuaternion} onStatus={onStatus} boardSelection={boardSelection} onBoardPick={onBoardPick} cpuFit={cpuFit} coinCellStage={coinCellStage} gpuSelection={gpuSelection} onGpuPartPick={onGpuPartPick} powerConnectorSelection={powerConnectorSelection} onPowerConnectorPick={onPowerConnectorPick} />
      : integratedGraphicsReference ? <IntegratedGraphicsFallback />
      : part === 'storage' && storageFallbackInterface ? <StorageInterfaceFallback formFactor={storageFallbackInterface} />
      : part === 'battery' ? <group position={[0, 1.56, 0]}>
        <mesh><boxGeometry args={[2.5, 0.13, 1.1]} /><meshStandardMaterial color="#39474e" roughness={0.65} /></mesh>
        <mesh position={[1.28, 0, 0]}><boxGeometry args={[0.17, 0.08, 0.25]} /><meshStandardMaterial color="#b0a38a" /></mesh>
      </group> : <group scale={3}><ArenaHardwareModel type={part} enabled fallback={<mesh position={[0, 0.52, 0]}><boxGeometry args={[0.8, 0.2, 0.6]} /><meshStandardMaterial color="#63b9bb" wireframe /></mesh>} /></group>}
    <ViewerControls command={command} studio={studio} />
  </GameCanvas>;
}
