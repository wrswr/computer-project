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

export type ViewCommand = { id: number; action: 'left' | 'right' | 'reset' };

function ViewerControls({ command }: { command: ViewCommand | null }) {
  const { camera, gl, invalidate } = useThree();
  const controls = useRef<OrbitControls | null>(null);
  useEffect(() => {
    const orbit = new OrbitControls(camera, gl.domElement);
    orbit.target.set(0, 1.56, 0);
    orbit.enableDamping = false;
    orbit.enablePan = false;
    orbit.minDistance = 3;
    orbit.maxDistance = 9;
    orbit.update();
    orbit.saveState();
    const requestFrame = () => invalidate();
    orbit.addEventListener('change', requestFrame);
    controls.current = orbit;
    invalidate();
    return () => { controls.current = null; orbit.removeEventListener('change', requestFrame); orbit.dispose(); };
  }, [camera, gl, invalidate]);
  useEffect(() => {
    const orbit = controls.current;
    if (!orbit || !command) return;
    if (command.action === 'reset') orbit.reset();
    else {
      const offset = camera.position.clone().sub(orbit.target);
      offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), command.action === 'left' ? Math.PI / 8 : -Math.PI / 8);
      camera.position.copy(orbit.target).add(offset);
      orbit.update();
    }
    invalidate();
  }, [command, camera, invalidate]);
  return null;
}

export default function AtlasHardwareViewer({ part, command, modelPath, status, onStatus, attempt, boardSelection, onBoardPick, cpuFit, coinCellStage, gpuSelection, onGpuPartPick, powerConnectorSelection, onPowerConnectorPick }: {
  part: SimulationComponentId | 'battery';
  command: ViewCommand | null;
  modelPath?: string;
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
}) {
  const profile = useRenderProfile();
  return <GameCanvas key={profile.resolved} frameloop="demand" camera={{ position: [3.5, 3.6, 4.5], fov: 40 }} dpr={[1, profile.pixelRatioCap]} gl={{ antialias: profile.antialias, powerPreference: 'low-power' }}>
    <ambientLight intensity={1.8} /><directionalLight position={[4, 7, 5]} intensity={2.5} />
    <StudioEnvironment />
    {modelPath && status !== 'failed'
      ? <AtlasNamedHardwareModel key={modelPath + ':' + attempt} path={modelPath} onStatus={onStatus} boardSelection={boardSelection} onBoardPick={onBoardPick} cpuFit={cpuFit} coinCellStage={coinCellStage} gpuSelection={gpuSelection} onGpuPartPick={onGpuPartPick} powerConnectorSelection={powerConnectorSelection} onPowerConnectorPick={onPowerConnectorPick} />
      : part === 'battery' ? <group position={[0, 1.56, 0]}>
        <mesh><boxGeometry args={[2.5, 0.13, 1.1]} /><meshStandardMaterial color="#39474e" roughness={0.65} /></mesh>
        <mesh position={[1.28, 0, 0]}><boxGeometry args={[0.17, 0.08, 0.25]} /><meshStandardMaterial color="#b0a38a" /></mesh>
      </group> : <group scale={3}><ArenaHardwareModel type={part} enabled fallback={<mesh position={[0, 0.52, 0]}><boxGeometry args={[0.8, 0.2, 0.6]} /><meshStandardMaterial color="#63b9bb" wireframe /></mesh>} /></group>}
    <ViewerControls command={command} />
  </GameCanvas>;
}
