import { RealPcAssetBoundary } from './realPcV42/RealPcAssetBoundary';
import { useFrame, useThree } from '@react-three/fiber';
import { GameCanvas as Canvas } from './GameCanvas';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CanvasTexture, CatmullRomCurve3, SRGBColorSpace, Vector3, type Group, type Mesh, type MeshStandardMaterial, type Object3D } from 'three';
import { getBuildHardwarePart, type BuildComponentCategory, type GpuPart } from '../content/hardware';
import { BuildPartTrial, type BuildPartTrialResult } from '../components/BuildPartTrial';
import { BuildCoolingPowerCloseup } from '../components/BuildCoolingPowerCloseup';
import { BuildBoardPowerInspection } from '../components/BuildBoardPowerInspection';
import { BuildGpuPowerInspection } from '../components/BuildGpuPowerInspection';
import { RenderQualityMonitor } from './RenderQualityMonitor';
import { useRenderProfile } from './render-quality';
import { StudioEnvironment } from './StudioEnvironment';
import { AssemblyPartMarker } from './AssemblyPartMarker';
import { RealPcPreviewProvider, useRealPcPreview, type RealPcPreviewSelection } from '../components/real-pc-preview-context';

const RealAssemblyWorkshop = lazy(() => import('../components/RealAssemblyWorkshop').then((module) => ({ default: module.RealAssemblyWorkshop })));
const NotebookRepairWorkshop = lazy(() => import('../components/NotebookRepairWorkshop').then((module) => ({ default: module.NotebookRepairWorkshop })));
const RealPcModel = lazy(() => import('./RealPcModelEntry').then((module) => ({ default: module.RealPcModelEntry })));
const AtlasModelViewer = lazy(() => import('../components/AtlasModelViewer').then((module) => ({ default: module.AtlasModelViewer })));

const builderPreviewDefaults: Partial<RealPcPreviewSelection> = {
  cpu: import.meta.env.VITE_REAL_PC_CPU_CANDIDATE === 'true' ? 'candidate' : 'standard',
  gpu: import.meta.env.VITE_REAL_PC_GPU_CANDIDATE === 'true' ? 'candidate' : 'standard',
  motherboard: import.meta.env.VITE_REAL_PC_PBR_CANDIDATE === 'true' ? 'pbr' : import.meta.env.VITE_REAL_PC_VRM_CANDIDATE === 'true' ? 'candidate' : 'standard',
  memory: import.meta.env.VITE_REAL_PC_DIMM_CANDIDATE === 'true' ? 'candidate' : 'standard',
  storage: import.meta.env.VITE_REAL_PC_NVME_CANDIDATE === 'true' ? 'candidate' : 'standard',
  psu: import.meta.env.VITE_REAL_PC_PSU_CANDIDATE === 'true' ? 'candidate' : 'standard',
  cooler: import.meta.env.VITE_REAL_PC_COOLER_CANDIDATE === 'true' ? 'candidate' : 'standard',
  case: import.meta.env.VITE_REAL_PC_CASE_CANDIDATE === 'true' ? 'candidate' : 'standard',
  sidePanel: import.meta.env.VITE_REAL_PC_SIDE_PANEL_CANDIDATE === 'true' ? 'candidate' : 'standard',
  backPanel: import.meta.env.VITE_REAL_PC_BACK_PANEL_CANDIDATE === 'true' ? 'candidate' : 'standard',
  powerCabling: import.meta.env.VITE_REAL_PC_CABLING_CANDIDATE === 'true' ? 'candidate' : 'standard',
};

export type AssemblyPreviewPart = {
  id: BuildComponentCategory;
  label: string;
  name: string;
  issue: boolean;
  fanCount?: number;
  airflowCfm?: number;
  fanSizeMm?: number;
  atx24PinConnected?: boolean;
  cpuEpsConnected?: boolean;
  gpuPowerConnected?: boolean;
  gpuPowerConnector?: GpuPart['powerConnector'];
  heatsinkEfficiencyPercent?: number;
  vrmTemperatureC?: number;
  vrmPowerLimitPercent?: number;
  vrmCoolingEfficiencyPercent?: number;
  pcieSlotLanes?: 1 | 4;
  gpuPcieLanesWithCaptureCard?: 8 | 16;
  captureCardRequiredLanes?: 1 | 4;
  captureCardThroughputMbps?: number;
  resolutionWidthPx?: number;
  resolutionHeightPx?: number;
  refreshHz?: number;
  connectors?: string[];
  cableConnector?: string;
  cableMaxWidthPx?: number;
  cableMaxHeightPx?: number;
  cableMaxRefreshHz?: number;
  connectorMismatch?: boolean;
  cableBandwidthLimited?: boolean;
  displaySignalState?: 'disconnected' | 'limited' | 'ready';
  networkAdapterInterface?: '1GbE' | '2.5GbE' | 'Wi-Fi 6E';
  networkAdapterAntennaPorts?: 0 | 2;
  networkAntennaCount?: 0 | 1 | 2;
  networkSignalQualityPercent?: number;
  networkThroughputMbps?: number;
  networkLatencyMs?: number;
  compactCase?: boolean;
  miniItxBoard?: boolean;
  sfxPsu?: boolean;
  lowProfileCooler?: boolean;
  gpuLengthMm?: number;
  gpuClearanceMm?: number;
  coolerHeightMm?: number;
  coolerClearanceMm?: number;
  selectedId?: string;
  choices?: Array<{ id: string; name: string }>;
  issueMessage?: string;
  issueDetail?: string;
};

type BuilderAssemblyPreviewProps = {
  laptop: boolean;
  parts: AssemblyPreviewPart[];
  missionTitle: string;
  missionBrief: string;
  missionGap?: { title: string; detail: string };
  missionTelemetry?: string;
  passed: boolean;
  submitted: boolean;
  focusedPartId: BuildComponentCategory | null;
  onFocusPart: (category: BuildComponentCategory) => void;
  onChangePart: (category: BuildComponentCategory, id: string) => void;
  onPreviewPart: (category: BuildComponentCategory, id: string) => BuildPartTrialResult;
};

const partPalette: Record<BuildComponentCategory, string> = {
  cpu: '#f2a65a', motherboard: '#45d1ae', memory: '#51d9d0', gpu: '#e77b66', storage: '#9c8be8', secondaryStorage: '#d08fff', captureCard: '#c293ff', networkAdapter: '#58d7cb', networkAntenna: '#ffd17a',
  cooler: '#69bce8', psu: '#d2ad67', case: '#91a9b5', caseCooling: '#58d8ee', powerCabling: '#f0b454', ssdCooling: '#73e0d0', operatingSystem: '#b9c66c',
  monitor: '#4bc8e8', videoCable: '#d3a3ff',
  laptopPlatform: '#45d1ae', laptopMemory: '#51d9d0', battery: '#e0b553', adapter: '#71b5e5',
};

function InstallPart({ part, position, size, rotation = [0, 0, 0], focused, onFocusPart }: {
  part: AssemblyPreviewPart;
  position: [number, number, number];
  size: [number, number, number];
  rotation?: [number, number, number];
  focused: boolean;
  onFocusPart: (category: BuildComponentCategory) => void;
}) {
  const color = part.issue ? '#ff5b58' : partPalette[part.id];
  return (
    <group position={position} rotation={rotation}>
      <mesh castShadow onClick={(event) => { event.stopPropagation(); onFocusPart(part.id); }}>
        <boxGeometry args={size} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={part.issue ? 0.62 : focused ? 0.72 : 0.16} metalness={0.32} roughness={0.38} />
      </mesh>
      <mesh position={[0, size[1] * 0.53, size[2] * 0.52]}>
        <boxGeometry args={[size[0] * 0.74, 0.025, 0.025]} />
        <meshBasicMaterial color={part.issue ? '#ffd3c7' : '#dcfff6'} />
      </mesh>
      {part.id === 'memory' && <mesh onClick={(event) => { event.stopPropagation(); onFocusPart(part.id); }}>
        <boxGeometry args={[0.38, 0.76, 0.32]} />
        <meshBasicMaterial transparent opacity={0} colorWrite={false} depthWrite={false} />
      </mesh>}
      {(part.id === 'storage' || part.id === 'secondaryStorage') && <mesh onClick={(event) => { event.stopPropagation(); onFocusPart(part.id); }}>
        <boxGeometry args={[0.82, 0.38, 0.34]} />
        <meshBasicMaterial transparent opacity={0} colorWrite={false} depthWrite={false} />
      </mesh>}
    </group>
  );
}

function CaseFan({ part, position, radius, focused, onFocusPart }: {
  part: AssemblyPreviewPart;
  position: [number, number, number];
  radius: number;
  focused: boolean;
  onFocusPart: (category: BuildComponentCategory) => void;
}) {
  const rotor = useRef<Group>(null);
  const [reducedMotion, setReducedMotion] = useState(() => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReducedMotion(preference.matches);
    preference.addEventListener('change', update);
    return () => preference.removeEventListener('change', update);
  }, []);
  useFrame((_, delta) => {
    if (!reducedMotion && rotor.current) rotor.current.rotation.z += delta * (part.issue ? 1.15 : 5.2);
  });
  const fanColor = part.issue ? '#ff5b58' : partPalette.caseCooling;
  return (
    <group position={position} onClick={(event) => { event.stopPropagation(); onFocusPart('caseCooling'); }}>
      <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
        <cylinderGeometry args={[radius * 0.94, radius * 0.94, 0.08, 24]} />
        <meshStandardMaterial color={part.issue ? '#8f312f' : '#173f4c'} emissive={fanColor} emissiveIntensity={part.issue ? 0.82 : focused ? 0.72 : 0.2} metalness={0.66} roughness={0.3} />
      </mesh>
      <mesh><torusGeometry args={[radius * 0.82, 0.025, 6, 24]} /><meshBasicMaterial color={part.issue ? '#ffc3b8' : '#b8fbff'} /></mesh>
      <group ref={rotor} position={[0, 0, 0.045]}>
        {[0, 1, 2].map((blade) => <mesh key={blade} rotation={[0, 0, (blade * Math.PI * 2) / 3]}>
          <boxGeometry args={[radius * 0.7, 0.075, 0.025]} />
          <meshStandardMaterial color={part.issue ? '#ff665e' : '#61c6d5'} emissive={part.issue ? '#a92722' : '#1a6878'} emissiveIntensity={focused ? 0.42 : 0.16} metalness={0.28} roughness={0.42} />
        </mesh>)}
        <mesh rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[radius * 0.2, radius * 0.2, 0.11, 16]} /><meshStandardMaterial color={part.issue ? '#ffd0c8' : '#c7fbff'} emissive={fanColor} emissiveIntensity={0.5} metalness={0.5} /></mesh>
      </group>
    </group>
  );
}

function PowerCableBundle({ part, focused, onFocusPart }: {
  part: AssemblyPreviewPart;
  focused: boolean;
  onFocusPart: (category: BuildComponentCategory) => void;
}) {
  const curves = useMemo(() => ({
    atx: new CatmullRomCurve3([
      new Vector3(0.86, 0.38, 0.34), new Vector3(0.67, 0.6, 0.34), new Vector3(0.88, 0.92, 0.33), new Vector3(1.02, 1.28, 0.29),
    ]),
    eps: new CatmullRomCurve3([
      new Vector3(0.78, 0.4, 0.35), new Vector3(0.38, 0.67, 0.36), new Vector3(-0.1, 1.05, 0.32), new Vector3(-0.36, 1.7, 0.26),
    ]),
    gpu: new CatmullRomCurve3([
      new Vector3(0.78, 0.36, 0.38), new Vector3(1.24, 0.47, 0.37), new Vector3(1.42, 0.69, 0.35), new Vector3(1.14, 0.78, 0.32),
    ]),
  }), []);
  const cableBase = part.issue ? '#ff5b58' : focused ? '#fff1c9' : '#d7ae70';
  return (
    <group onClick={(event) => { event.stopPropagation(); onFocusPart('powerCabling'); }}>
      {part.atx24PinConnected && <mesh castShadow><tubeGeometry args={[curves.atx, 18, 0.032, 7, false]} /><meshStandardMaterial color={cableBase} emissive={part.issue ? '#a31d27' : '#573b20'} emissiveIntensity={focused ? 0.44 : 0.16} metalness={0.32} roughness={0.52} /></mesh>}
      {part.cpuEpsConnected && <mesh castShadow><tubeGeometry args={[curves.eps, 18, 0.026, 7, false]} /><meshStandardMaterial color={part.issue ? '#ff5b58' : '#61d2bd'} emissive={part.issue ? '#a31d27' : '#164b4c'} emissiveIntensity={focused ? 0.54 : 0.2} metalness={0.24} roughness={0.55} /></mesh>}
      {part.gpuPowerConnected && <mesh castShadow><tubeGeometry args={[curves.gpu, 18, 0.034, 7, false]} /><meshStandardMaterial color={part.issue ? '#ff5b58' : '#8aa7e8'} emissive={part.issue ? '#a31d27' : '#26365c'} emissiveIntensity={focused ? 0.56 : 0.22} metalness={0.3} roughness={0.48} /></mesh>}
    </group>
  );
}

function SsdHeatsink({ part, position = [0.68, 1.31, -0.11], focused, onFocusPart }: {
  part: AssemblyPreviewPart;
  position?: [number, number, number];
  focused: boolean;
  onFocusPart: (category: BuildComponentCategory) => void;
}) {
  const color = part.issue ? '#ff625b' : partPalette.ssdCooling;
  return (
    <group position={position} onClick={(event) => { event.stopPropagation(); onFocusPart('ssdCooling'); }}>
      <mesh castShadow>
        <boxGeometry args={[0.7, 0.055, 0.23]} />
        <meshStandardMaterial color={part.issue ? '#8f302d' : '#23545a'} emissive={color} emissiveIntensity={part.issue ? 0.74 : focused ? 0.8 : 0.28} metalness={0.74} roughness={0.28} />
      </mesh>
      {Array.from({ length: 6 }, (_, index) => (
        <mesh key={'ssd-fin-' + index} position={[-0.27 + index * 0.108, 0.085, 0]} castShadow>
          <boxGeometry args={[0.035, 0.12, 0.19]} />
          <meshStandardMaterial color={part.issue ? '#ff746b' : '#68bfc0'} emissive={color} emissiveIntensity={part.issue ? 0.55 : focused ? 0.52 : 0.12} metalness={0.78} roughness={0.26} />
        </mesh>
      ))}
      <mesh position={[0, 0.16, 0]}><boxGeometry args={[0.44, 0.018, 0.025]} /><meshBasicMaterial color={part.issue ? '#ffd1c8' : '#d6ffef'} /></mesh>
    </group>
  );
}

function VrmHeatsink({ part, focused, onFocusPart }: {
  part: AssemblyPreviewPart;
  focused: boolean;
  onFocusPart: (category: BuildComponentCategory) => void;
}) {
  const overheated = (part.vrmTemperatureC ?? 0) > 105 || part.vrmPowerLimitPercent !== undefined && part.vrmPowerLimitPercent > 0;
  const accent = overheated ? '#ff655e' : '#6de0bd';
  return (
    <group position={[-0.88, 1.88, -0.08]} onClick={(event) => { event.stopPropagation(); onFocusPart('motherboard'); }}>
      <mesh position={[0, 0.01, 0]} castShadow>
        <boxGeometry args={[0.58, 0.16, 0.28]} />
        <meshStandardMaterial color={overheated ? '#773b36' : '#344c50'} emissive={accent} emissiveIntensity={overheated ? 0.8 : focused ? 0.68 : 0.24} metalness={0.7} roughness={0.3} />
      </mesh>
      {Array.from({ length: 5 }, (_, index) => <mesh key={'vrm-fin-' + index} position={[-0.22 + index * 0.11, 0.12, 0]} castShadow>
        <boxGeometry args={[0.035, 0.16, 0.25]} />
        <meshStandardMaterial color={overheated ? '#c45148' : '#78aaa0'} emissive={accent} emissiveIntensity={overheated ? 0.54 : focused ? 0.42 : 0.1} metalness={0.66} roughness={0.28} />
      </mesh>)}
      <mesh position={[0, 0.21, 0]}>
        <boxGeometry args={[0.38, 0.025, 0.025]} />
        <meshBasicMaterial color={overheated ? '#ffe1bb' : '#caffec'} />
      </mesh>
      <mesh>
        <boxGeometry args={[0.72, 0.38, 0.36]} />
        <meshBasicMaterial transparent opacity={0} colorWrite={false} depthWrite={false} />
      </mesh>
    </group>
  );
}

function PcAssembly({ parts, focusedPartId, onFocusPart }: Pick<BuilderAssemblyPreviewProps, 'parts' | 'focusedPartId' | 'onFocusPart'>) {
  const partById = Object.fromEntries(parts.map((part) => [part.id, part])) as Partial<Record<BuildComponentCategory, AssemblyPreviewPart>>;
  const shellColor = partById.case?.issue ? '#a44948' : focusedPartId === 'case' ? '#7cbeb1' : '#52636a';
  const caseCooling = partById.caseCooling;
  const powerCabling = partById.powerCabling;
  const ssdCooling = partById.ssdCooling;
  const networkAdapter = partById.networkAdapter;
  const networkAntenna = partById.networkAntenna;
  const monitor = partById.monitor;
  const videoCable = partById.videoCable;
  const gpuPart = partById.gpu;
  const coolerPart = partById.cooler;
  const fanCount = Math.min(caseCooling?.fanCount ?? 0, 3);
  const compactCase = partById.case?.compactCase === true;
  const gpuClearanceConflict = gpuPart?.gpuLengthMm !== undefined && gpuPart.gpuClearanceMm !== undefined && gpuPart.gpuLengthMm > gpuPart.gpuClearanceMm;
  const coolerClearanceConflict = coolerPart?.coolerHeightMm !== undefined && coolerPart.coolerClearanceMm !== undefined && coolerPart.coolerHeightMm > coolerPart.coolerClearanceMm;
  const fanRadius = caseCooling?.fanSizeMm === 140 ? 0.29 : 0.245;
  const fanYPositions = Array.from({ length: fanCount }, (_, index) => 1.26 + (index - (fanCount - 1) / 2) * 0.66);
  const install = (part: AssemblyPreviewPart | undefined, position: [number, number, number], size: [number, number, number]) => part
    ? <InstallPart part={part} position={position} size={size} focused={focusedPartId === part.id} onFocusPart={onFocusPart} />
    : null;
  const screenAspect = monitor?.resolutionWidthPx && monitor.resolutionHeightPx ? monitor.resolutionWidthPx / monitor.resolutionHeightPx : 16 / 9;
  const screenWidth = 1.56;
  const screenHeight = screenWidth / screenAspect;
  const connectorMismatch = videoCable?.connectorMismatch === true;
  const signalLimited = monitor?.displaySignalState === 'limited';
  const signalDisconnected = connectorMismatch || monitor?.displaySignalState === 'disconnected';
  const panelSignalColor = signalDisconnected ? '#ff5b58' : signalLimited ? '#f0b454' : '#45d7c5';
  const panelFaceColor = signalDisconnected ? '#17242d' : signalLimited ? '#60472d' : '#126b70';
  const videoLineColor = videoCable?.issue ? '#ff5b58' : videoCable?.cableConnector === 'DisplayPort' ? '#ba93ff' : '#5dcad9';
  const videoRoute = useMemo(() => new CatmullRomCurve3([
    new Vector3(connectorMismatch ? 2.96 : 2.48, 1.1, connectorMismatch ? 1.58 : 1.81),
    new Vector3(2.3, 0.72, 1.3), new Vector3(2.02, 0.16, 0.78), new Vector3(1.56, 0.42, 0.35),
  ]), [connectorMismatch]);
  return (
    <group rotation={[0, -0.2, 0]} scale={compactCase ? [0.8, 0.8, 0.8] : [1, 1, 1]}>
      <mesh position={[0, 1.26, -0.44]} castShadow>
        <boxGeometry args={[2.85, 2.2, 0.1]} /><meshStandardMaterial color="#1b3437" metalness={0.28} roughness={0.64} />
      </mesh>
      <mesh position={[0, 1.26, -0.36]}>
        <boxGeometry args={[2.3, 1.68, 0.035]} /><meshStandardMaterial color="#123b37" emissive="#0c5548" emissiveIntensity={0.16} />
      </mesh>
      {[-1.52, 1.52].map((x) => <mesh key={x} position={[x, 1.26, -0.02]} castShadow onClick={(event) => { event.stopPropagation(); onFocusPart('case'); }}><boxGeometry args={[0.16, 2.52, 1.38]} /><meshStandardMaterial color={shellColor} emissive={partById.case?.issue ? '#8f241f' : '#173e40'} emissiveIntensity={focusedPartId === 'case' || partById.case?.issue ? 0.34 : 0.08} metalness={0.76} roughness={0.3} transparent opacity={0.84} /></mesh>)}
      {[-0.02, 2.54].map((y) => <mesh key={y} position={[0, y, -0.02]} castShadow onClick={(event) => { event.stopPropagation(); onFocusPart('case'); }}><boxGeometry args={[3.2, 0.16, 1.38]} /><meshStandardMaterial color={shellColor} emissive={partById.case?.issue ? '#8f241f' : '#173e40'} emissiveIntensity={focusedPartId === 'case' || partById.case?.issue ? 0.34 : 0.08} metalness={0.76} roughness={0.3} transparent opacity={0.84} /></mesh>)}
      <mesh position={[0, 1.26, 0.59]}><boxGeometry args={[2.86, 2.2, 0.04]} /><meshStandardMaterial color="#8bd6cb" transparent opacity={0.08} metalness={0.72} roughness={0.14} /></mesh>
      {caseCooling && fanYPositions.map((y, fanIndex) => <CaseFan key={`case-fan-${fanIndex}`} part={caseCooling} position={[1.17, y, 0.46]} radius={fanRadius} focused={focusedPartId === 'caseCooling'} onFocusPart={onFocusPart} />)}
      {powerCabling && <PowerCableBundle part={powerCabling} focused={focusedPartId === 'powerCabling'} onFocusPart={onFocusPart} />}
      {install(partById.motherboard, [0, 1.38, -0.27], partById.motherboard?.miniItxBoard ? [1.48, 1.2, 0.08] : [2.18, 1.55, 0.08])}
      {partById.motherboard?.vrmCoolingEfficiencyPercent !== undefined && <VrmHeatsink part={partById.motherboard} focused={focusedPartId === 'motherboard'} onFocusPart={onFocusPart} />}
      {install(partById.cpu, [-0.42, 1.72, -0.13], [0.48, 0.42, 0.18])}
      {partById.cooler && <group position={[-0.42, 1.72, 0.015]} onClick={(event) => { event.stopPropagation(); onFocusPart('cooler'); }}>
        {partById.cooler.lowProfileCooler
          ? <mesh rotation={[Math.PI / 2, 0, 0]} castShadow><cylinderGeometry args={[0.32, 0.32, 0.08, 16]} /><meshStandardMaterial color={partById.cooler.issue ? '#ff5b58' : partPalette.cooler} emissive={partById.cooler.issue ? '#ff5b58' : '#26647f'} emissiveIntensity={partById.cooler.issue ? 0.62 : focusedPartId === 'cooler' ? 0.75 : 0.35} metalness={0.58} /></mesh>
          : <mesh castShadow><boxGeometry args={[0.46, 0.64, 0.38]} /><meshStandardMaterial color={partById.cooler.issue ? '#ff5b58' : partPalette.cooler} emissive={partById.cooler.issue ? '#ff5b58' : '#26647f'} emissiveIntensity={partById.cooler.issue ? 0.62 : focusedPartId === 'cooler' ? 0.75 : 0.35} metalness={0.58} /></mesh>}
        <mesh rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[0.28, 0.025, 5, 12]} /><meshBasicMaterial color={partById.cooler.issue ? '#ffd3c7' : '#c5fbff'} /></mesh>
      </group>}
      {coolerClearanceConflict && coolerPart?.coolerHeightMm !== undefined && coolerPart.coolerClearanceMm !== undefined && (() => {
        const railBottom = 1.42;
        const railTop = 2.1;
        const limit = railBottom + (railTop - railBottom) * Math.max(0, Math.min(1, coolerPart.coolerClearanceMm / coolerPart.coolerHeightMm));
        return <group>
          <mesh raycast={() => {}} position={[-0.83, (railBottom + railTop) / 2, 0.24]}><boxGeometry args={[0.025, railTop - railBottom, 0.025]} /><meshBasicMaterial color="#8eaaa9" /></mesh>
          <mesh raycast={() => {}} position={[-0.83, (limit + railTop) / 2, 0.265]}><boxGeometry args={[0.08, Math.max(0.035, railTop - limit), 0.045]} /><meshStandardMaterial color="#ff655e" emissive="#db342e" emissiveIntensity={0.9} transparent opacity={0.78} /></mesh>
          <mesh raycast={() => {}} position={[-0.83, limit, 0.29]}><boxGeometry args={[0.2, 0.025, 0.045]} /><meshBasicMaterial color="#ffd985" /></mesh>
        </group>;
      })()}
      {partById.memory && [-0.02, 0.19].map((x) => <InstallPart key={x} part={partById.memory!} position={[x, 1.75, -0.08]} size={[0.11, 0.61, 0.18]} focused={focusedPartId === 'memory'} onFocusPart={onFocusPart} />)}
      {install(partById.gpu, [0.3, 0.72, 0.04], [1.94, 0.42, 0.58])}
      {gpuClearanceConflict && gpuPart?.gpuLengthMm !== undefined && gpuPart.gpuClearanceMm !== undefined && (() => {
        const start = -0.67;
        const end = 1.27;
        const limit = start + (end - start) * Math.max(0, Math.min(1, gpuPart.gpuClearanceMm / gpuPart.gpuLengthMm));
        return <group>
          <mesh raycast={() => {}} position={[(start + end) / 2, 0.98, 0.4]}><boxGeometry args={[end - start, 0.025, 0.025]} /><meshBasicMaterial color="#8eaaa9" /></mesh>
          <mesh raycast={() => {}} position={[(limit + end) / 2, 0.98, 0.425]}><boxGeometry args={[Math.max(0.035, end - limit), 0.08, 0.045]} /><meshStandardMaterial color="#ff655e" emissive="#db342e" emissiveIntensity={0.9} transparent opacity={0.78} /></mesh>
          <mesh raycast={() => {}} position={[limit, 0.98, 0.45]}><boxGeometry args={[0.025, 0.2, 0.045]} /><meshBasicMaterial color="#ffd985" /></mesh>
        </group>;
      })()}
      {partById.captureCard && <group position={[0.05, 0.23, 0.18]} onClick={(event) => { event.stopPropagation(); onFocusPart('captureCard'); }}>
        <mesh castShadow><boxGeometry args={[1.28, 0.16, 0.25]} /><meshStandardMaterial color={partById.captureCard.issue ? '#ff5b58' : partPalette.captureCard} emissive={partById.captureCard.issue ? '#ff5b58' : '#713ca3'} emissiveIntensity={partById.captureCard.issue ? 0.72 : focusedPartId === 'captureCard' ? 0.78 : 0.28} metalness={0.54} roughness={0.34} /></mesh>
        <mesh position={[-0.59, 0, 0.05]}><boxGeometry args={[0.08, 0.25, 0.32]} /><meshStandardMaterial color={partById.captureCard.issue ? '#ff766c' : '#bac4ca'} metalness={0.72} roughness={0.3} /></mesh>
        {[ -0.34, -0.14, 0.06, 0.26 ].map((x) => <mesh key={x} position={[x, 0.087, 0.02]}><boxGeometry args={[0.13, 0.018, 0.11]} /><meshStandardMaterial color="#273a49" metalness={0.62} /></mesh>)}
        <mesh position={[0.43, 0.086, 0.02]}><boxGeometry args={[0.22, 0.018, 0.1]} /><meshStandardMaterial color="#162932" emissive={partById.captureCard.issue ? '#d93931' : '#43d1bd'} emissiveIntensity={focusedPartId === 'captureCard' ? 0.8 : 0.2} /></mesh>
      </group>}
      {networkAdapter && <group position={[-0.58, 0.27, 0.29]} onClick={(event) => { event.stopPropagation(); onFocusPart('networkAdapter'); }}>
        <mesh castShadow>
          <boxGeometry args={[0.88, 0.095, 0.34]} />
          <meshStandardMaterial color={networkAdapter.issue ? '#8e3b38' : '#244d52'} emissive={networkAdapter.issue ? '#ff534b' : '#38d3c5'} emissiveIntensity={networkAdapter.issue ? 0.85 : focusedPartId === 'networkAdapter' ? 0.8 : 0.26} metalness={0.58} roughness={0.34} />
        </mesh>
        <mesh position={[-0.38, 0, 0]}><boxGeometry args={[0.12, 0.2, 0.36]} /><meshStandardMaterial color="#aebdc0" metalness={0.76} /></mesh>
        {networkAdapter.networkAdapterAntennaPorts === 2 && [-0.22, 0.22].map((x) => <mesh key={x} position={[x, 0.065, -0.11]}><cylinderGeometry args={[0.035, 0.035, 0.045, 10]} /><meshStandardMaterial color={networkAdapter.issue ? '#ff665b' : '#f3cb78'} emissive={networkAdapter.issue ? '#bd2924' : '#745522'} emissiveIntensity={focusedPartId === 'networkAdapter' ? 0.72 : 0.2} metalness={0.62} /></mesh>)}
        <mesh position={[0.23, 0.055, 0.03]}><boxGeometry args={[0.18, 0.025, 0.055]} /><meshBasicMaterial color={networkAdapter.issue ? '#ff6a60' : '#8dffe1'} /></mesh>
        <mesh><boxGeometry args={[1.02, 0.3, 0.48]} /><meshBasicMaterial transparent opacity={0} colorWrite={false} depthWrite={false} /></mesh>
      </group>}
      {networkAntenna && <group position={[1.82, 2.12, -0.72]} onClick={(event) => { event.stopPropagation(); onFocusPart('networkAntenna'); }}>
        <mesh position={[-0.34, -0.1, 0.14]} rotation={[0, 0, -0.16]}>
          <boxGeometry args={[0.52, 0.11, 0.16]} />
          <meshStandardMaterial color="#536a70" metalness={0.74} roughness={0.3} />
        </mesh>
        {([ -0.16, 0.16 ] as const).map((x, index) => {
          const connected = index < (networkAntenna.networkAntennaCount ?? 0);
          return <group key={x} position={[x, 0, 0]}>
            <mesh position={[0, -0.2, 0]}><cylinderGeometry args={[0.052, 0.052, 0.08, 10]} /><meshStandardMaterial color={networkAntenna.issue ? '#ff5b58' : connected ? '#d6ad67' : '#75858c'} emissive={networkAntenna.issue ? '#ce342e' : connected ? '#745522' : '#252e32'} emissiveIntensity={networkAntenna.issue ? 0.8 : focusedPartId === 'networkAntenna' ? 0.72 : 0.2} metalness={0.72} /></mesh>
            {connected && <mesh position={[0, 0.14, 0]} rotation={[0, 0, index === 0 ? -0.12 : 0.12]} castShadow><cylinderGeometry args={[0.028, 0.038, 0.58, 10]} /><meshStandardMaterial color={networkAntenna.issue ? '#ff6258' : '#d9e7e6'} emissive={networkAntenna.issue ? '#b32e2a' : '#3d7779'} emissiveIntensity={focusedPartId === 'networkAntenna' ? 0.52 : 0.12} metalness={0.62} roughness={0.28} /></mesh>}
            {connected && <mesh position={[0, 0.44, 0]}><sphereGeometry args={[0.045, 10, 8]} /><meshBasicMaterial color={networkAntenna.networkSignalQualityPercent && networkAntenna.networkSignalQualityPercent >= 95 ? '#79ffd8' : '#ffc46c'} /></mesh>}
          </group>;
        })}
        <mesh position={[0, 0, 0]}><boxGeometry args={[0.52, 0.78, 0.26]} /><meshBasicMaterial transparent opacity={0} colorWrite={false} depthWrite={false} /></mesh>
      </group>}
      {install(partById.storage, [0.68, 1.2, -0.11], [0.65, 0.12, 0.17])}
      {install(partById.secondaryStorage, [-0.12, 1.08, -0.11], [0.65, 0.11, 0.17])}
      {ssdCooling && <SsdHeatsink part={ssdCooling} focused={focusedPartId === 'ssdCooling'} onFocusPart={onFocusPart} />}
      {ssdCooling?.issue && <group position={[0.68, 1.57, 0.4]} onClick={(event) => { event.stopPropagation(); onFocusPart('ssdCooling'); }}>
        <mesh position={[0, 0.1, 0]}>
          <sphereGeometry args={[0.12, 16, 12]} />
          <meshStandardMaterial color="#ffd477" emissive="#ff873b" emissiveIntensity={1.45} metalness={0.2} roughness={0.28} />
        </mesh>
        <mesh position={[0, -0.08, 0]} rotation={[Math.PI, 0, 0]}>
          <coneGeometry args={[0.075, 0.18, 4]} />
          <meshBasicMaterial color="#ffe5a0" />
        </mesh>
      </group>}
      {install(partById.psu, [0.79, 0.22, -0.18], partById.psu?.sfxPsu ? [0.68, 0.32, 0.6] : [1.03, 0.39, 0.86])}
      {partById.operatingSystem && <group position={[1.19, 0.47, 0.36]}>
        <mesh onClick={(event) => { event.stopPropagation(); onFocusPart('operatingSystem'); }}><boxGeometry args={[0.1, 0.1, 0.1]} /><meshBasicMaterial color={partById.operatingSystem.issue ? '#ff5b58' : partPalette.operatingSystem} /></mesh>
        <pointLight color={partById.operatingSystem.issue ? '#ff504c' : '#9bf7d0'} intensity={0.48} distance={1.4} />
      </group>}
      {monitor && <group position={[1.7, 0.98, 1.9]} onClick={(event) => { event.stopPropagation(); onFocusPart('monitor'); }}>
        <mesh position={[0, screenHeight * 0.54, 0]} castShadow>
          <boxGeometry args={[screenWidth + 0.12, screenHeight + 0.12, 0.12]} />
          <meshStandardMaterial color={monitor.issue ? '#5d3031' : '#213943'} emissive={panelSignalColor} emissiveIntensity={focusedPartId === 'monitor' ? 0.36 : 0.13} metalness={0.66} roughness={0.3} />
        </mesh>
        <mesh position={[0, screenHeight * 0.54, 0.068]}>
          <planeGeometry args={[screenWidth, screenHeight]} />
          <meshBasicMaterial color={panelFaceColor} />
        </mesh>
        <mesh position={[0, screenHeight * 0.54, 0.074]}>
          <planeGeometry args={[screenWidth * 0.82, screenHeight * 0.1]} />
          <meshBasicMaterial color={panelSignalColor} transparent opacity={0.78} />
        </mesh>
        {signalDisconnected ? <group position={[0, screenHeight * 0.54, 0.079]}>
          <mesh rotation={[0, 0, Math.PI / 4]}><boxGeometry args={[screenHeight * 0.54, 0.055, 0.012]} /><meshBasicMaterial color="#ff625d" /></mesh>
          <mesh rotation={[0, 0, -Math.PI / 4]}><boxGeometry args={[screenHeight * 0.54, 0.055, 0.012]} /><meshBasicMaterial color="#ff625d" /></mesh>
        </group> : <group position={[-screenWidth * 0.31, screenHeight * 0.82, 0.079]}>
          {Array.from({ length: signalLimited ? 1 : 3 }, (_, index) => (
            <mesh key={'display-signal-bar-' + index} position={[index * 0.14, 0, 0]}>
              <boxGeometry args={[0.07, 0.07, 0.012]} />
              <meshBasicMaterial color={panelSignalColor} />
            </mesh>
          ))}
          <mesh position={[screenWidth * 0.38, -screenHeight * 0.52, 0]}><boxGeometry args={[screenWidth * 0.3, 0.035, 0.012]} /><meshBasicMaterial color={panelSignalColor} transparent opacity={0.68} /></mesh>
        </group>}
        <mesh position={[0.76, 0.12, -0.075]}><boxGeometry args={[0.16, 0.1, 0.08]} /><meshStandardMaterial color={connectorMismatch ? '#ff5954' : '#728992'} emissive={connectorMismatch ? '#ff332c' : '#29484c'} emissiveIntensity={connectorMismatch ? 1.1 : 0.26} metalness={0.68} roughness={0.28} /></mesh>
        <mesh position={[0, -0.12, -0.005]} castShadow><boxGeometry args={[0.13, 0.3, 0.13]} /><meshStandardMaterial color="#71858d" metalness={0.68} roughness={0.3} /></mesh>
        <mesh position={[0, -0.27, 0.04]} castShadow><boxGeometry args={[0.65, 0.07, 0.38]} /><meshStandardMaterial color="#667e87" metalness={0.72} roughness={0.3} /></mesh>
        <mesh position={[0, screenHeight * 0.54, 0.085]}>
          <boxGeometry args={[screenWidth + 0.32, screenHeight + 0.32, 0.035]} />
          <meshBasicMaterial transparent opacity={0} colorWrite={false} depthWrite={false} />
        </mesh>
      </group>}
      {videoCable && <group onClick={(event) => { event.stopPropagation(); onFocusPart('videoCable'); }}>
        <mesh castShadow><tubeGeometry args={[videoRoute, 28, 0.055, 8, false]} /><meshStandardMaterial color={videoLineColor} emissive={videoLineColor} emissiveIntensity={focusedPartId === 'videoCable' ? 0.66 : 0.22} metalness={0.22} roughness={0.45} /></mesh>
        <mesh onClick={(event) => { event.stopPropagation(); onFocusPart('videoCable'); }}>
          <tubeGeometry args={[videoRoute, 28, 0.15, 8, false]} />
          <meshBasicMaterial transparent opacity={0} colorWrite={false} depthWrite={false} />
        </mesh>
        <mesh position={[connectorMismatch ? 2.96 : 2.48, 1.1, connectorMismatch ? 1.58 : 1.81]}><sphereGeometry args={[0.105, 12, 10]} /><meshStandardMaterial color={videoLineColor} emissive={videoLineColor} emissiveIntensity={0.72} metalness={0.4} /></mesh>
        <mesh position={[1.56, 0.42, 0.35]}><sphereGeometry args={[0.105, 12, 10]} /><meshStandardMaterial color={videoLineColor} emissive={videoLineColor} emissiveIntensity={0.52} metalness={0.4} /></mesh>
        {connectorMismatch && <mesh position={[2.72, 1.1, 1.7]} rotation={[0, 0, Math.PI / 4]}><octahedronGeometry args={[0.12, 0]} /><meshStandardMaterial color="#ff665d" emissive="#ff392f" emissiveIntensity={1.4} /></mesh>}
      </group>}
      {partById.case && <mesh position={[-1.33, 0.25, 0.55]} onClick={(event) => { event.stopPropagation(); onFocusPart('case'); }}><boxGeometry args={[0.12, 0.12, 0.12]} /><meshStandardMaterial color={partById.case.issue ? '#ff5b58' : partPalette.case} emissive={partPalette.case} emissiveIntensity={focusedPartId === 'case' ? 0.76 : 0.14} metalness={0.6} /></mesh>}
    </group>
  );
}

function LaptopAssembly({ parts, focusedPartId, onFocusPart }: Pick<BuilderAssemblyPreviewProps, 'parts' | 'focusedPartId' | 'onFocusPart'>) {
  const partById = Object.fromEntries(parts.map((part) => [part.id, part])) as Partial<Record<BuildComponentCategory, AssemblyPreviewPart>>;
  return (
    <group rotation={[0, -0.18, 0]}>
      <mesh position={[0, 0.53, 0.28]} castShadow><boxGeometry args={[3.05, 0.19, 1.88]} /><meshStandardMaterial color="#6b7c88" metalness={0.76} roughness={0.28} /></mesh>
      <mesh position={[0, 0.64, 0.34]}><boxGeometry args={[2.46, 0.025, 1.28]} /><meshStandardMaterial color="#182b37" metalness={0.38} /></mesh>
      <mesh position={[0, 0.66, 0.86]}><boxGeometry args={[1.25, 0.012, 0.3]} /><meshStandardMaterial color="#82959b" metalness={0.55} /></mesh>
      <mesh position={[0, 1.72, -0.53]} rotation={[-0.13, 0, 0]} castShadow><boxGeometry args={[3.05, 2.07, 0.14]} /><meshStandardMaterial color="#536872" metalness={0.65} roughness={0.31} /></mesh>
      <mesh position={[0, 1.72, -0.435]} rotation={[-0.13, 0, 0]}><boxGeometry args={[2.78, 1.78, 0.025]} /><meshStandardMaterial color="#102d39" emissive="#0d4c59" emissiveIntensity={0.45} roughness={0.3} /></mesh>
      {partById.laptopPlatform && <InstallPart part={partById.laptopPlatform} position={[-0.88, 0.69, 0.27]} size={[0.49, 0.06, 0.55]} focused={focusedPartId === 'laptopPlatform'} onFocusPart={onFocusPart} />}
      {partById.laptopMemory && [-0.38, -0.12].map((x) => <InstallPart key={x} part={partById.laptopMemory!} position={[x, 0.7, -0.12]} size={[0.12, 0.07, 0.55]} focused={focusedPartId === 'laptopMemory'} onFocusPart={onFocusPart} />)}
      {partById.battery && <InstallPart part={partById.battery} position={[0.9, 0.69, 0.28]} size={[0.88, 0.11, 0.58]} focused={focusedPartId === 'battery'} onFocusPart={onFocusPart} />}
      {partById.adapter && <group position={[2.16, 0.25, 0.52]}>
        <InstallPart part={partById.adapter} position={[0, 0, 0]} size={[0.55, 0.23, 0.28]} focused={focusedPartId === 'adapter'} onFocusPart={onFocusPart} />
        <mesh position={[-0.47, 0.09, 0]}><boxGeometry args={[0.42, 0.026, 0.026]} /><meshBasicMaterial color={partById.adapter.issue ? '#ff716a' : '#76dfcd'} /></mesh>
      </group>}
    </group>
  );
}

function StorageInspection({ parts, focusedPartId, onFocusPart }: Pick<BuilderAssemblyPreviewProps, 'parts' | 'focusedPartId' | 'onFocusPart'>) {
  const drive = parts.find((part) => part.id === 'storage' && part.name);
  const heatsink = parts.find((part) => part.id === 'ssdCooling' && part.name);
  return (
    <group position={[0, 0.52, 0]}>
      <mesh receiveShadow>
        <boxGeometry args={[3.45, 0.22, 1.65]} />
        <meshStandardMaterial color="#1f3943" metalness={0.52} roughness={0.46} />
      </mesh>
      {[-0.92, 0.92].map((x) => <mesh key={x} position={[x, 0.13, 0]}>
        <boxGeometry args={[1.49, 0.04, 0.86]} />
        <meshStandardMaterial color="#132631" emissive="#1a5356" emissiveIntensity={0.32} />
      </mesh>)}
      {drive && <InstallPart part={drive} position={[-0.92, 0.23, 0]} size={[1.34, 0.13, 0.55]} focused={focusedPartId === 'storage'} onFocusPart={onFocusPart} />}
      {heatsink && <group position={[0.92, 0.23, 0]} scale={1.8}>
        <SsdHeatsink part={heatsink} position={[0, 0, 0]} focused={focusedPartId === 'ssdCooling'} onFocusPart={onFocusPart} />
        <mesh onClick={(event) => { event.stopPropagation(); onFocusPart('ssdCooling'); }}>
          <boxGeometry args={[0.72, 0.2, 0.42]} />
          <meshBasicMaterial transparent opacity={0} colorWrite={false} depthWrite={false} />
        </mesh>
      </group>}
    </group>
  );
}

const realPreviewParts = new Set<BuildComponentCategory>(['case', 'motherboard', 'cpu', 'memory', 'storage', 'cooler', 'psu', 'gpu', 'powerCabling']);

function HarnessLight({ root, warning }: { root: React.RefObject<Group | null>; warning: boolean }) {
  const canvas = useThree(state => state.gl.domElement);
  const invalidate = useThree(state => state.invalidate);
  useEffect(() => () => { delete canvas.dataset.harnessView; }, [canvas]);
  useFrame(() => {
    const wires = root.current?.getObjectByName('assembly-part-powerCabling');
    if (!wires) return;
    wires.traverse(node => {
      const mesh = node as Mesh;
      if (!mesh.isMesh) return;
      for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
        const surface = material as MeshStandardMaterial;
        if (!surface.emissive) continue;
        surface.emissive.set(warning ? '#ff522c' : '#30dabe');
        surface.emissiveIntensity = warning ? 0.92 : 0.52;
      }
    });
    if (canvas.dataset.harnessView !== 'ready') {
      canvas.dataset.harnessView = 'ready';
      invalidate();
    }
  });
  return null;
}

type ModelVisualStatus = 'loading' | 'model' | 'fallback';
function RealPcPreviewModel({ progress, selected, issue, rear, cableIssue, onPick, onStorageModelStatus, onMemoryModelStatus, onCpuModelStatus, gpuModelId, cpuModelId, memoryModelId, storageModelId, coolerModelId, psuModelId }: { gpuModelId?: string; cpuModelId?: string; memoryModelId?: string; storageModelId?: string; coolerModelId?: string; psuModelId?: string; onStorageModelStatus?: (modelId: string, status: ModelVisualStatus) => void; onMemoryModelStatus?: (modelId: string, status: ModelVisualStatus) => void; onCpuModelStatus?: (modelId: string, status: ModelVisualStatus) => void; rear: boolean; cableIssue: boolean; progress: Record<string, number>; selected: BuildComponentCategory | null; issue: boolean; onPick: (id: string) => void }) {
  const root = useRef<Group>(null);
  const storagePart = storageModelId ? getBuildHardwarePart('storage', storageModelId) : undefined;
  const storageInterface = storagePart?.category === 'storage' ? storagePart.interface : undefined;
  return <group ref={root} position={[0, 1.52, 0]}>
    <RealPcModel progress={progress} selected={selected} onPick={onPick} onStorageModelStatus={onStorageModelStatus} onMemoryModelStatus={onMemoryModelStatus} onCpuModelStatus={onCpuModelStatus} gpuModelId={gpuModelId} cpuModelId={cpuModelId} memoryModelId={memoryModelId} storageModelId={storageModelId} storageInterface={storageInterface} coolerModelId={coolerModelId} psuModelId={psuModelId} hidePhysicalGpu={gpuModelId === 'gpu-integrated'} />
    {progress.cpu >= 1 && <RealPcLocator category="cpu" label="CPU" anchor={[-0.62, 0.54, 0.1]} badgeOffset={[0.4, 0.28, 0]} selected={selected === 'cpu'} issue={issue && selected === 'cpu'} onPick={onPick} />}
    {storageInterface === 'SATA'
      ? <StorageModelLocator formFactor="SATA" installed={progress.storage >= 1} selected={selected === 'storage'} issue={issue && selected === 'storage'} onPick={onPick} />
      : progress.storage >= 1 && <RealPcLocator category="storage" label={storageInterface === 'M.2 NVMe' ? 'M.2 NVMe' : '存储'} anchor={[-0.53, 0.07, 0.12]} badgeOffset={[0.8, 0.23, 0]} selected={selected === 'storage'} issue={issue && selected === 'storage'} onPick={onPick} />}
    {(rear || selected === 'powerCabling') && <HarnessLight root={root} warning={cableIssue} />}
    <AssemblyPartMarker partId={selected} conflict={issue} />
  </group>;
}

function StorageModelLocator({ installed, selected, issue, onPick }: {
  formFactor: 'SATA';
  installed: boolean; selected: boolean; issue: boolean; onPick: (id: string) => void;
}) {
  const scene = useThree(state => state.scene);
  const group = useRef<Group>(null);
  const target = useRef<Object3D | null>(null);
  const point = useMemo(() => new Vector3(), []);
  const [sata, setSata] = useState(false);
  const lastSata = useRef(false);
  const hiddenObject = useRef<Object3D | null>(null);
  const previousVisibility = useRef(true);
  useFrame(() => {
    let object = target.current;
    let ancestor = object;
    while (ancestor && ancestor !== scene) ancestor = ancestor.parent;
    if (!ancestor) object = null;
    if (!object) object = scene.getObjectByName('assembly-part-storage') ?? null;
    target.current = object;
    const isSata = object?.userData.sataStorage === true;
    if (isSata !== lastSata.current) {
      lastSata.current = isSata;
      setSata(isSata);
    }
    if (hiddenObject.current && hiddenObject.current !== object) {
      hiddenObject.current.visible = previousVisibility.current;
      hiddenObject.current = null;
    }
    if (object && !isSata) {
      if (hiddenObject.current !== object) {
        hiddenObject.current = object;
        previousVisibility.current = object.visible;
      }
      if (object.visible) object.visible = false;
    } else if (hiddenObject.current === object && object) {
      object.visible = previousVisibility.current;
      hiddenObject.current = null;
    }
    if (group.current?.parent && object && isSata) {
      object.getWorldPosition(point);
      group.current.parent.worldToLocal(point);
      group.current.position.copy(point);
    } else if (group.current?.parent && object && !installed) {
      object.getWorldPosition(point);
      group.current.parent.worldToLocal(point);
      group.current.position.copy(point);
    } else if (group.current?.parent && installed) {
      group.current.position.set(0.9, -1.08, -0.25);
    }
  });
  useEffect(() => () => {
    if (hiddenObject.current) hiddenObject.current.visible = previousVisibility.current;
  }, []);
  return <group ref={group}>
    {!sata && <group>
      <mesh><boxGeometry args={[0.62, 0.038, 0.44]} /><meshStandardMaterial color="#303a3e" metalness={0.58} roughness={0.52} /></mesh>
      <mesh position={[0, 0.024, 0]}><boxGeometry args={[0.57, 0.012, 0.39]} /><meshStandardMaterial color="#465054" metalness={0.36} roughness={0.66} /></mesh>
      <mesh position={[0, 0.004, 0.235]}><boxGeometry args={[0.15, 0.018, 0.04]} /><meshStandardMaterial color="#c8af6b" metalness={0.76} roughness={0.32} /></mesh>
    </group>}
    <RealPcLocator category="storage" label="SATA 2.5" anchor={sata ? [0, 0, 0.05] : [0, 0.05, 0.2]} badgeOffset={[0.34, 0.23, 0]} selected={selected} issue={issue} onPick={onPick} />
  </group>;
}

function RealPcLocator({ category, label, anchor, badgeOffset, selected, issue, onPick }: {
  category: 'cpu' | 'storage';
  label: string;
  anchor: [number, number, number];
  badgeOffset: [number, number, number];
  selected: boolean;
  issue: boolean;
  onPick: (id: string) => void;
}) {
  const texture = useMemo(() => {
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = 192;
    canvas.height = 64;
    const context = canvas.getContext('2d');
    if (!context) return null;
    context.fillStyle = '#0b1b24';
    context.strokeStyle = '#67d9c3';
    context.lineWidth = 5;
    context.beginPath();
    context.roundRect(3, 3, 186, 58, 17);
    context.fill();
    context.stroke();
    context.fillStyle = '#e7fff8';
    context.font = '700 34px Arial, sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(label, 96, 33);
    const result = new CanvasTexture(canvas);
    result.colorSpace = SRGBColorSpace;
    return result;
  }, [label]);
  useEffect(() => () => texture?.dispose(), [texture]);
  const color = issue ? '#ff766c' : selected ? '#ffe08a' : '#71f4d1';
  return <group position={anchor} userData={{ partId: category, locator: true }} onClick={(event) => { event.stopPropagation(); onPick(category); }} onPointerOver={() => { document.body.style.cursor = 'pointer'; }} onPointerOut={() => { document.body.style.cursor = 'default'; }}>
    <mesh><octahedronGeometry args={[0.055, 0]} /><meshBasicMaterial color={color} toneMapped={false} /></mesh>
    <mesh position={[badgeOffset[0] * 0.5, badgeOffset[1] * 0.5, badgeOffset[2] * 0.5]} rotation={[0, 0, -Math.atan2(badgeOffset[0], badgeOffset[1])]}><cylinderGeometry args={[0.008, 0.008, Math.hypot(badgeOffset[0], badgeOffset[1], badgeOffset[2]), 6]} /><meshBasicMaterial color={color} toneMapped={false} /></mesh>
    <sprite position={badgeOffset} scale={[0.42, 0.16, 1]} renderOrder={18}>
      <spriteMaterial map={texture ?? undefined} transparent depthTest={false} toneMapped={false} />
    </sprite>
  </group>;
}

type RealPartCloseup = 'gpu' | 'memory';
const realPartCloseupTargets: Record<RealPartCloseup, { target: [number, number, number]; camera: [number, number, number]; zoom: number }> = {
  gpu: { target: [-0.62, 1.33, -0.05], camera: [-0.15, 1.95, 2.35], zoom: 2.25 },
  memory: { target: [0.03, 1.97, -0.42], camera: [0.48, 2.42, 1.8], zoom: 2.6 },
};

function AssemblyScene({ laptop, parts, passed, submitted, focusedPartId, onFocusPart, inspectingStorage, realView, productShowcase, panelOpen, rear, closeupPart, onTogglePanel, onStorageModelStatus, onMemoryModelStatus, onCpuModelStatus }: Pick<BuilderAssemblyPreviewProps, 'laptop' | 'parts' | 'passed' | 'submitted' | 'focusedPartId' | 'onFocusPart'> & { inspectingStorage: boolean; realView: boolean; productShowcase: boolean; panelOpen: boolean; rear: boolean; closeupPart: RealPartCloseup | null; onTogglePanel: () => void; onStorageModelStatus?: (modelId: string, status: ModelVisualStatus) => void; onMemoryModelStatus?: (modelId: string, status: ModelVisualStatus) => void; onCpuModelStatus?: (modelId: string, status: ModelVisualStatus) => void }) {
  const passedColor = submitted ? '#7affcb' : '#3acbb6';
  const boardId = parts.find(part => part.id === 'motherboard')?.selectedId;
  const board = boardId ? getBuildHardwarePart('motherboard', boardId) : undefined;
  const selectedCpuId = parts.find(part => part.id === 'cpu')?.selectedId;
  const selectedCpu = selectedCpuId ? getBuildHardwarePart('cpu', selectedCpuId) : undefined;
  const cpuModelId = board && selectedCpu && 'socket' in board && 'socket' in selectedCpu && board.socket === selectedCpu.socket
    ? selectedCpu.id : undefined;
  const realProgress = useMemo(() => {
    const progress: Record<string, number> = { sidePanel: panelOpen ? 0 : 1, backPanel: rear ? 0 : 1 };
    for (const part of parts) {
      if (realPreviewParts.has(part.id) && part.id !== 'case') progress[part.id] = part.name ? 1 : 0;
    }
    return progress;
  }, [parts, panelOpen, rear]);
  return (
    <>
      <StudioEnvironment variant={realView && productShowcase ? 'workshop-product' : 'room'} />
      <color attach="background" args={['#0a131c']} />
      <ambientLight intensity={1.4} color="#bad5e2" />
      <directionalLight position={[-4, 7, 6]} intensity={2.3} color="#ffe0bb" />
      <pointLight position={[3, 2.5, 1.8]} intensity={2.4} color={submitted ? '#54ffc7' : passed ? '#67ebbf' : '#30dbdc'} distance={8} />
      {realView && <>
        <hemisphereLight args={['#e0efff', '#84939d', 2.2]} />
        <directionalLight position={[3, 4, 6]} intensity={2.8} color="#e0edff" castShadow shadow-mapSize={[1024, 1024]} shadow-bias={-0.0003} />
        <pointLight position={[0, 1.8, 2.5]} intensity={8} color="#d3eaff" distance={7} />
      </>}
      <RenderQualityMonitor onDemand={realView} />
      <AssemblyCameraAim realView={realView} closeupPart={closeupPart} />
      {realView && <BuilderRealCameraControls rear={rear} closeupPart={closeupPart} />}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.03, 0]} receiveShadow><planeGeometry args={[12, 8]} /><meshStandardMaterial color="#101c26" roughness={0.94} /></mesh>
      {Array.from({ length: 15 }, (_, index) => <mesh key={`grid-x-${index}`} position={[-5.6 + index * 0.8, -0.015, 0]}><boxGeometry args={[0.012, 0.008, 7.2]} /><meshBasicMaterial color="#24424b" transparent opacity={0.56} /></mesh>)}
      {Array.from({ length: 10 }, (_, index) => <mesh key={`grid-z-${index}`} position={[0, -0.014, -3.6 + index * 0.8]}><boxGeometry args={[11.2, 0.008, 0.012]} /><meshBasicMaterial color="#24424b" transparent opacity={0.56} /></mesh>)}
      {inspectingStorage
        ? <StorageInspection parts={parts} focusedPartId={focusedPartId} onFocusPart={onFocusPart} />
        : laptop ? <LaptopAssembly parts={parts} focusedPartId={focusedPartId} onFocusPart={onFocusPart} /> : realView ?
          <RealPcAssetBoundary fallback={<PcAssembly parts={parts} focusedPartId={focusedPartId} onFocusPart={onFocusPart} />}>
              <RealPcPreviewModel gpuModelId={parts.find(part => part.id === 'gpu')?.selectedId} cpuModelId={cpuModelId} memoryModelId={parts.find(part => part.id === 'memory')?.selectedId} storageModelId={parts.find(part => part.id === 'storage')?.selectedId} coolerModelId={parts.find(part => part.id === 'cooler')?.selectedId} psuModelId={parts.find(part => part.id === 'psu')?.selectedId} onStorageModelStatus={onStorageModelStatus} onMemoryModelStatus={onMemoryModelStatus} onCpuModelStatus={onCpuModelStatus} rear={rear} cableIssue={Boolean(parts.find(part => part.id === 'powerCabling')?.issue)} progress={realProgress} selected={focusedPartId} issue={Boolean(parts.find((part) => part.id === focusedPartId)?.issue)} onPick={(id) => {
                if (id === 'sidePanel') { onTogglePanel(); return; }
                const category = id === 'backPanel' ? 'case' : id as BuildComponentCategory;
                if (realPreviewParts.has(category) && parts.some((part) => part.id === category)) onFocusPart(category);
              }} />
          </RealPcAssetBoundary> : <PcAssembly parts={parts} focusedPartId={focusedPartId} onFocusPart={onFocusPart} />}
      {submitted && <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, 0]}>
        <torusGeometry args={[2.15, 0.035, 5, 48]} /><meshBasicMaterial color={passedColor} transparent opacity={0.8} />
      </mesh>}
      <mesh position={[-3.1, 0.03, -2.45]}><boxGeometry args={[0.42, 0.06, 0.42]} /><meshBasicMaterial color={submitted ? '#67ffbf' : '#39d6c4'} /></mesh>
    </>
  );
}

function AssemblyCameraAim({ realView, closeupPart }: { realView: boolean; closeupPart: RealPartCloseup | null }) {
  const camera = useThree((state) => state.camera);
  const width = useThree((state) => state.size.width);
  const height = useThree((state) => state.size.height);
  useEffect(() => {
    const closeup = realView && closeupPart ? realPartCloseupTargets[closeupPart] : null;
    // oxlint-disable-next-line react/immutability -- R3F camera zoom must follow the desktop stage viewport.
    camera.zoom = realView ? Math.min(height / 4.15, width / 6.6) * (closeup?.zoom ?? 1) : width >= 1100 ? 84 : 66;
    const [targetX, targetY, targetZ] = closeup?.target ?? [0, realView ? 1.52 : 1.1, 0];
    camera.lookAt(targetX, targetY, targetZ);
    camera.updateProjectionMatrix();
  }, [camera, width, height, realView, closeupPart]);
  return null;
}

function BuilderRealCameraControls({ rear, closeupPart }: { rear: boolean; closeupPart: RealPartCloseup | null }) {
  const camera = useThree((state) => state.camera);
  const gl = useThree((state) => state.gl);
  const invalidate = useThree((state) => state.invalidate);
  const controls = useRef<OrbitControls | null>(null);
  useEffect(() => {
    const closeup = closeupPart ? realPartCloseupTargets[closeupPart] : null;
    if (rear) camera.position.set(-1.6, 2.1, -7.7);
    else if (closeup) camera.position.set(...closeup.camera);
    else camera.position.set(4.6, 3.55, 6.5);
    const [targetX, targetY, targetZ] = closeup && !rear ? closeup.target : [0, 1.52, 0];
    const target = new Vector3(targetX, targetY, targetZ);
    camera.lookAt(target);
    const instance = new OrbitControls(camera, gl.domElement);
    instance.target.copy(target);
    instance.enableDamping = false;
    instance.enablePan = false;
    instance.enableZoom = true;
    instance.minDistance = closeup && !rear ? 1.8 : 4.7;
    instance.maxDistance = 11.5;
    instance.minPolarAngle = 0.22;
    instance.maxPolarAngle = Math.PI * 0.78;
    instance.rotateSpeed = 0.72;
    const onChange = () => invalidate();
    instance.addEventListener('change', onChange);
    instance.update();
    invalidate();
    controls.current = instance;
    return () => {
      instance.removeEventListener('change', onChange);
      instance.dispose();
      controls.current = null;
    };
  }, [camera, gl, invalidate, rear, closeupPart]);
  return null;
}

function BuilderAssemblyPreviewContent({ laptop, parts, missionTitle, missionBrief, missionGap, missionTelemetry, passed, submitted, focusedPartId, onFocusPart, onChangePart, onPreviewPart }: BuilderAssemblyPreviewProps) {
  const { productShowcaseActive, display: previewDisplay, applyProductShowcase, reset: resetPreview } = useRealPcPreview();
  const profile = useRenderProfile();
  const [storageModelVisualStatus, setStorageModelVisualStatus] = useState<{ modelId: string; status: ModelVisualStatus } | null>(null);
  const [memoryModelVisualStatus, setMemoryModelVisualStatus] = useState<{ modelId: string; status: ModelVisualStatus } | null>(null);
  const [cpuModelVisualStatus, setCpuModelVisualStatus] = useState<{ modelId: string; status: ModelVisualStatus } | null>(null);
  const onStorageModelStatus = useMemo(() => (modelId: string, status: ModelVisualStatus) => {
    setStorageModelVisualStatus({ modelId, status });
  }, []);
  const onMemoryModelStatus = useMemo(() => (modelId: string, status: ModelVisualStatus) => {
    setMemoryModelVisualStatus({ modelId, status });
  }, []);
  const onCpuModelStatus = useMemo(() => (modelId: string, status: ModelVisualStatus) => {
    setCpuModelVisualStatus({ modelId, status });
  }, []);
  const [storageInspectionOpen, setStorageInspectionOpen] = useState(false);
  const [realAssemblyOpen, setRealAssemblyOpen] = useState(false);
  const [notebookWorkshopOpen, setNotebookWorkshopOpen] = useState(false);
  const [msiBoardInspecting, setMsiBoardInspecting] = useState(false);
  const [studioOpen, setStudioOpen] = useState(false);
  const studioTrigger = useRef<HTMLButtonElement>(null);
  const [rearRequested, setRearRequested] = useState(false);
  const [closeupPart, setCloseupPart] = useState<RealPartCloseup | null>(null);
  const rear = rearRequested && parts.some(part => part.id === 'powerCabling');
  const [preferRealView, setPreferRealView] = useState(true);
  const [panelOverride, setPanelOverride] = useState<{ part: BuildComponentCategory | null; open: boolean } | null>(null);
  const supportsRealView = !laptop && !parts.some((part) => part.compactCase || part.miniItxBoard || part.sfxPsu);
  const focusedInRealView = !focusedPartId || realPreviewParts.has(focusedPartId);
  const hasStorageInspection = parts.some((part) => part.id === 'ssdCooling');
  const inspectingStorage = hasStorageInspection && storageInspectionOpen;
  const realView = supportsRealView && preferRealView && focusedInRealView && !inspectingStorage;
  const selectedBoardId = parts.find((part) => part.id === 'motherboard')?.selectedId;
  const canInspectMsiBoard = realView && focusedPartId === 'motherboard' && selectedBoardId === 'board-msi-pro-b650m-a-wifi';
  useEffect(() => {
    if (!realView) setStudioOpen(false);
    if (msiBoardInspecting && !canInspectMsiBoard) setMsiBoardInspecting(false);
  }, [msiBoardInspecting, canInspectMsiBoard, realView]);
  const panelOpen = panelOverride && panelOverride.part === focusedPartId ? panelOverride.open
    : Boolean(focusedPartId && realPreviewParts.has(focusedPartId) && focusedPartId !== 'case' && focusedPartId !== 'psu');
  function togglePanel() {
    setPanelOverride({ part: focusedPartId, open: !panelOpen });
  }
  function focusPart(category: BuildComponentCategory) {
    if (category !== closeupPart) setCloseupPart(null);
    if (category !== 'powerCabling') setRearRequested(false);
    if (realPreviewParts.has(category) && category !== 'case' && category !== 'psu') setPanelOverride({ part: category, open: true });
    onFocusPart(category);
  }
  const issueCount = parts.filter((part) => part.issue).length;
  const installedCount = parts.filter((part) => Boolean(part.name)).length;
  const emptyCount = parts.length - installedCount;
  const storageNeedsInspection = parts.some((part) => part.id === 'ssdCooling' && part.issue);
  const clearanceWarnings = parts.flatMap<{ id: 'gpu' | 'cooler'; label: string; actual: number; limit: number; unit: string }>((part) => {
    if (!part.issue) return [];
    if (part.id === 'gpu' && part.gpuLengthMm !== undefined && part.gpuClearanceMm !== undefined && part.gpuLengthMm > part.gpuClearanceMm) {
      return [{ id: 'gpu' as const, label: '显卡长度', actual: part.gpuLengthMm, limit: part.gpuClearanceMm, unit: 'mm' }];
    }
    if (part.id === 'cooler' && part.coolerHeightMm !== undefined && part.coolerClearanceMm !== undefined && part.coolerHeightMm > part.coolerClearanceMm) {
      return [{ id: 'cooler' as const, label: '散热器高度', actual: part.coolerHeightMm, limit: part.coolerClearanceMm, unit: 'mm' }];
    }
    return [];
  });
  const focusedPart = parts.find((part) => part.id === focusedPartId);
  const selectedStorageId = parts.find(part => part.id === 'storage')?.selectedId;
  const storageCandidate = selectedStorageId ? getBuildHardwarePart('storage', selectedStorageId) : undefined;
  const selectedStorage = storageCandidate?.category === 'storage' ? storageCandidate : undefined;
  const selectedMemoryId = parts.find(part => part.id === 'memory')?.selectedId;
  const kingstonMemoryModelSelected = selectedMemoryId === 'memory-kingston-kf432c16bb1k2-32';
  const selectedCpuId = parts.find(part => part.id === 'cpu')?.selectedId;
  const selectedBoard = selectedBoardId ? getBuildHardwarePart('motherboard', selectedBoardId) : undefined;
  const selectedCpu = selectedCpuId ? getBuildHardwarePart('cpu', selectedCpuId) : undefined;
  const cpuFitsSelectedBoard = Boolean(selectedBoard && selectedCpu && 'socket' in selectedBoard && 'socket' in selectedCpu && selectedBoard.socket === selectedCpu.socket);
  const ryzen9700xReferenceSelected = selectedCpuId === 'cpu-r7-9700x';
  const ryzen5600gSelected = selectedCpuId === 'cpu-r5-5600g' && cpuFitsSelectedBoard;
  const selectedPsuId = parts.find(part => part.id === 'psu')?.selectedId;
  const selectedGpuId = parts.find(part => part.id === 'gpu')?.selectedId;
  const integratedGraphicsSelected = selectedGpuId === 'gpu-integrated';
  const standardShowcaseParts = (['cpu', 'gpu', 'memory', 'storage'] as const).filter(id => {
    const part = parts.find(candidate => candidate.id === id);
    return !part?.name || (id === 'gpu' && integratedGraphicsSelected);
  });
  const intelReferenceSelected = selectedCpuId === 'cpu-i5-12400';
  const storageAppearanceHint = selectedStorageId === 'storage-kingston-nv3-1tb'
    ? storageModelVisualStatus?.modelId === selectedStorageId && storageModelVisualStatus.status === 'model'
      ? 'Kingston NV3 型号外观 · 教学近似'
      : ''
    : selectedStorage?.interface === 'SATA'
    ? selectedStorageId === 'storage-samsung-870-evo-1tb'
      ? 'Samsung 870 EVO 型号外观参考'
      : 'SATA 2.5 英寸外形参考 · 非所选 SKU 精确模型'
    : selectedStorage?.interface === 'M.2 NVMe'
      ? selectedStorageId === 'storage-samsung-990-pro-1tb'
        ? storageModelVisualStatus?.modelId === selectedStorageId && storageModelVisualStatus.status === 'model'
          ? 'Samsung 990 PRO 加厚结构候选 · 1.5 mm 板芯与缺口为通用近似，模型未验收'
          : storageModelVisualStatus?.modelId === selectedStorageId && storageModelVisualStatus.status === 'loading'
            ? 'Samsung 990 PRO 外观候选加载中'
            : 'Samsung 990 PRO 外观候选未显示，当前为标准 M.2 形态示意'
        : selectedStorageId === 'storage-wd-sn580-1tb'
        ? 'WD SN580 型号外观参考'
        : 'M.2 NVMe 外形参考 · 非所选 SKU 精确模型'
      : '';
  const gpuPowerConnector = parts.find((part) => part.id === 'gpu')?.gpuPowerConnector;
  const productFallbackCount = previewDisplay ? Object.values(previewDisplay).filter(value => value === 'standard-fallback').length : 0;
  const productUnavailableCount = previewDisplay ? Object.values(previewDisplay).filter(value => value === 'unavailable' || value === 'legacy').length : 0;
  const preserveShowcaseParts = [
    ...(parts.some(part => part.id === 'cpu' && part.name) ? ['cpu' as const] : []),
    ...(parts.some(part => part.id === 'gpu' && part.name && !integratedGraphicsSelected) ? ['gpu' as const] : []),
    ...(parts.some(part => part.id === 'memory' && part.name) ? ['memory' as const] : []),
    ...(parts.some(part => part.id === 'storage' && part.name) ? ['storage' as const] : []),
  ];
  const stagePart = focusedPart ?? parts.find((part) => part.issue) ?? parts[0];
  return (
    <section className={`builder-assembly-stage ${submitted ? 'assembly-stage-submitted' : ''}`} aria-label="整机装配预览">
      <div className="assembly-stage-title">
        <div><span>WORKSHOP / LIVE BUILD</span><strong>{inspectingStorage ? 'M.2 散热检查台' : laptop ? '移动设备装配台' : parts.some((part) => part.compactCase) ? '12 L 迷你主机装配舱' : '实机装配舱'}</strong></div>
        <div className={`assembly-stage-status ${submitted ? 'assembly-status-success' : issueCount ? 'assembly-status-warning' : passed ? 'assembly-status-ready' : ''}`} aria-live="polite" aria-atomic="true">
          <i />{submitted ? 'POST 已通过' : issueCount ? `${issueCount} 个部件位待修复` : emptyCount ? `${emptyCount} 个插槽未选型` : passed ? '整机待交付' : '零件实时装入'}
        </div>
        {supportsRealView && focusedInRealView && !inspectingStorage && <button type="button" className="assembly-view-toggle" aria-pressed={realView} onClick={() => { if (realView) setCloseupPart(null); setPreferRealView(!realView); }}>{realView ? '切换示意视图' : '切换真机视图'}</button>}
        {supportsRealView && realView && !inspectingStorage && <button type="button" className="assembly-view-toggle" aria-pressed={productShowcaseActive} onClick={() => productShowcaseActive ? resetPreview() : applyProductShowcase({ preserveParts: preserveShowcaseParts, standardParts: standardShowcaseParts, pbrParts: profile.resolved === 'cinematic' ? ['motherboard'] : [] })}>{productShowcaseActive ? '恢复默认外观' : '产品展示'}</button>}
        {realView && !msiBoardInspecting && <button type="button" ref={studioTrigger} className="assembly-view-toggle" aria-pressed={studioOpen} onClick={() => setStudioOpen(open => !open)}>{studioOpen ? '返回装机' : '主板与接线近看'}</button>}
        {canInspectMsiBoard && !studioOpen && !msiBoardInspecting && <button type="button" className="assembly-view-toggle" onClick={() => setMsiBoardInspecting(true)}>进入 MSI 主板近看</button>}
        {realView && parts.some(part => part.id === 'powerCabling') && <button type="button" className="assembly-view-toggle assembly-rear-toggle" aria-pressed={rear} onClick={() => { setCloseupPart(null); setRearRequested(!rear); }}>{rear ? '返回正面' : '查看背线'}</button>}
        {realView && !rear && <button type="button" className="assembly-view-toggle assembly-panel-toggle" aria-pressed={panelOpen} onClick={() => { setCloseupPart(null); togglePanel(); }}>{panelOpen ? '合上侧板' : '打开侧板'}</button>}
        {supportsRealView && (['gpu', 'memory'] as const).filter((id) => parts.some((part) => part.id === id && part.name)).map((id) => {
          const active = realView && !rear && closeupPart === id;
          const name = id === 'gpu' ? '显卡' : '内存';
          return <button key={`assembly-closeup-${id}`} type="button" className="assembly-view-toggle assembly-part-closeup-toggle" aria-pressed={active} onClick={() => {
          if (active) setCloseupPart(null);
          else {
            setStorageInspectionOpen(false);
            setRearRequested(false);
            setPreferRealView(true);
            focusPart(id);
            setCloseupPart(id);
          }
        }}>{active ? '返回整机视角' : `近看${name}整件`}</button>;
        })}
        {!laptop && !parts.some((part) => part.compactCase) && <button className="assembly-workshop-launch" type="button" data-open-real-assembly onClick={() => setRealAssemblyOpen(true)} aria-label="打开独立 ATX 真机拆装工坊，不影响本局计分与存档">拆装工坊 <span>↗</span></button>}
        {laptop && !notebookWorkshopOpen && <button className="assembly-workshop-launch" type="button" onClick={() => setNotebookWorkshopOpen(true)}>笔记本维修工作台 <span>↗</span></button>}
      </div>
      {hasStorageInspection && <button className="secondary-button assembly-inspection-toggle" type="button" aria-pressed={inspectingStorage} onClick={() => { setCloseupPart(null); setStorageInspectionOpen((open) => !open); }}>{inspectingStorage ? '返回整机装配' : '检查 M.2 散热'}</button>}
      {studioOpen && realView ? <div className="assembly-stage-world assembly-stage-world-msi-reference">
        <Suspense fallback={<p role="status">正在打开主板与接线近看…</p>}>
          <AtlasModelViewer partId="motherboard" name="PC WORLD 实物结构示意" initialModelId="studio-msi-b650m-front" initiallyOpen onExit={() => { setStudioOpen(false); studioTrigger.current?.focus(); }} />
        </Suspense>
      </div> : msiBoardInspecting && canInspectMsiBoard ? <div className="assembly-stage-world assembly-stage-world-msi-reference">
        <Suspense fallback={<p role="status">正在载入 MSI 主板近看…</p>}>
          <AtlasModelViewer key={selectedBoardId} partId="motherboard" name="MSI PRO B650M-A WIFI 独立参考" initialModelId="reference-msi-pro-b650m-a-wifi" initiallyOpen onExit={() => setMsiBoardInspecting(false)} />
        </Suspense>
      </div> : laptop && notebookWorkshopOpen ? <Suspense fallback={<p role="status">正在加载笔记本维修工作台…</p>}><NotebookRepairWorkshop onBack={() => setNotebookWorkshopOpen(false)} /></Suspense> : <div className={`assembly-stage-world${realView ? ' assembly-stage-world-real' : ''}`}>
        <Canvas key={profile.resolved} frameloop={realAssemblyOpen ? 'never' : realView ? 'demand' : 'always'} shadows={profile.shadows ? 'percentage' : false} orthographic camera={{ position: [4.6, 3.55, 6.5], zoom: 66, near: 0.1, far: 100 }} dpr={[1, profile.pixelRatioCap]} gl={{ antialias: profile.antialias, alpha: false, powerPreference: profile.resolved === 'performance' ? 'low-power' : 'high-performance' }}>
          <AssemblyScene laptop={laptop} parts={parts} passed={passed} submitted={submitted} focusedPartId={focusedPartId} onFocusPart={focusPart} inspectingStorage={inspectingStorage} realView={realView} productShowcase={productShowcaseActive} rear={rear} panelOpen={panelOpen} closeupPart={realView && !rear ? closeupPart : null} onStorageModelStatus={onStorageModelStatus} onMemoryModelStatus={onMemoryModelStatus} onCpuModelStatus={onCpuModelStatus} onTogglePanel={() => { setCloseupPart(null); togglePanel(); }} />
        </Canvas>
      <div className="assembly-stage-caption"><span>{inspectingStorage ? '左侧 · M.2 固态硬盘' : `安装槽位 ${installedCount}/${parts.length}`}</span><span>{inspectingStorage ? '右侧 · M.2 散热片' : realView && focusedPart
        ? `${focusedPart.label} · ${focusedPart.issue ? '冲突 · 查看选件提示' : focusedPart.name ? '已就位' : '未选型 · 等待装入'}${focusedPart.id === 'powerCabling' ? ' · 查看背线' : ''}`
        : realView && rear ? '已打开背板 · 点选亮起的线束检查接头' : realView ? 'ATX 通用模型 · 拖拽旋转 · 滚轮缩放 · 点选部件' : '点选 3D 部件或下方槽位定位配置'}</span></div>
        {realView && productShowcaseActive && <div className="assembly-stage-storage-note" role="status" aria-live="polite" aria-atomic="true">{!previewDisplay ? '产品展示模型正在按当前装配状态载入。' : `产品展示资源已响应${productFallbackCount ? `，${productFallbackCount} 项已回退原标准模型` : '，未报告标准模型回退'}${productUnavailableCount ? `，${productUnavailableCount} 项当前不可用` : ''}。`} 显示预设不改变部件选型、装配进度、兼容判定、评分或存档。{integratedGraphicsSelected ? ' 集成显卡保持无独立显卡的标准外形。' : !selectedGpuId ? ' 当前没有已选显卡，保持标准空槽外观。' : ''}</div>}
        {realView && focusedPart?.id === 'storage' && storageAppearanceHint && <div className="assembly-stage-storage-note" role="status">{selectedStorage?.interface} · {storageAppearanceHint}。示意外形不参与兼容判定或评分。{selectedStorageId === 'storage-samsung-990-pro-1tb' && <span> 模型基于 lime.ball.animations.official 的作品改编，采用 <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>。<a href={`${import.meta.env.BASE_URL}models/samsung-990-pro-thickness-candidate/ATTRIBUTION.md`} target="_blank" rel="noreferrer">来源与改动说明</a></span>}</div>}
        {realView && focusedPart?.id === 'memory' && kingstonMemoryModelSelected && <div className="assembly-stage-storage-note" role="status">{memoryModelVisualStatus?.modelId === selectedMemoryId && memoryModelVisualStatus.status === 'model' ? 'Kingston FURY Beast DDR4 · 2×16 GB 套装，以两条单条模型展示' : memoryModelVisualStatus?.modelId === selectedMemoryId && memoryModelVisualStatus.status === 'fallback' ? 'Kingston FURY Beast DDR4 · 当前显示标准内存示意' : 'Kingston FURY Beast DDR4 · 型号外观加载中'}。模型用于外形教学，插槽贴合未验证，不参与兼容判定或评分。</div>}
        {realView && focusedPart?.id === 'cpu' && intelReferenceSelected && <div className="assembly-stage-storage-note" role="status">{cpuModelVisualStatus?.modelId === selectedCpuId && cpuModelVisualStatus.status === 'model' ? 'Intel Core i5-12400 外观参考已加载，停留在独立待装观察位' : cpuModelVisualStatus?.modelId === selectedCpuId && cpuModelVisualStatus.status === 'fallback' ? 'i5-12400 参考模型不可用，当前显示标准 CPU 模型' : 'i5-12400 参考外观加载中'}。该处理器为 LGA1700，当前装配场景为 AM5；它不会随装配动作进入插座，兼容冲突与评分仍由原规则处理。</div>}
        {realView && focusedPart?.id === 'cpu' && ryzen9700xReferenceSelected && <div className="assembly-stage-storage-note" role="status">Ryzen 7 9700X 原创外观近似参考按 AM5 CPU 局部坐标展示。顶盖纹理为程序生成，底面焊盘只是平面教学图案，不代表 1718 个触点的位置或电气定义；外观不参与兼容判断或评分，资源不可用时回退标准 CPU 示意。</div>}
        {realView && focusedPart?.id === 'cpu' && ryzen5600gSelected && <div className="assembly-stage-storage-note" role="status">{cpuModelVisualStatus?.modelId === selectedCpuId && cpuModelVisualStatus.status === 'model' ? 'Ryzen 5 5600G AM4 外观样件已载入' : cpuModelVisualStatus?.modelId === selectedCpuId && cpuModelVisualStatus.status === 'fallback' ? 'Ryzen 5 5600G 样件不可用，当前显示标准 CPU 示意' : 'Ryzen 5 5600G 外观样件载入中'}。底部规则 PGA 针阵只是外观示意，不代表实际针位。只在已有平台兼容规则允许该 CPU 与当前主板组合时展示，外观模型不改变兼容判定或评分。</div>}
        {realView && focusedPart?.id === 'psu' && selectedPsuId === 'psu-corsair-rm850x-2021-cp9020200-na' && <div className="assembly-stage-storage-note" role="status">RM850x 2021 后板 V2 是外观结构参考，不是精确 SKU 模型。样件沿用 140 mm 项目包络，厂商机身长度为 160 mm；未验证净空，模型不参与兼容判定或评分。资源失败时回退标准电源示意。</div>}
        <aside className={`assembly-mission-overlay ${missionGap ? 'assembly-mission-overlay-issue' : ''}`} aria-label="本局任务目标">
          <span>MISSION / BUILD OBJECTIVE</span>
          <strong>{missionTitle}</strong>
          <p>{missionBrief}</p>
          <div>
            <small>{missionGap ? '当前差距' : '任务状态'}</small>
            <b>{missionGap?.title ?? (passed ? '配置已达标' : '检查装配方案')}</b>
            {missionGap && <p>{missionGap.detail}</p>}
          </div>
          {missionTelemetry && <p className="assembly-mission-telemetry">{missionTelemetry}</p>}
          {storageNeedsInspection && !inspectingStorage && <button className="assembly-inspection-cta" type="button" onClick={() => {
            setStorageInspectionOpen(true);
            onFocusPart('ssdCooling');
          }}>查看 M.2 散热片 <span aria-hidden="true">↗</span></button>}
        </aside>
        {clearanceWarnings.length > 0 && <aside className="assembly-clearance-locator" aria-label="机箱空间冲突定位">
          <strong>空间冲突定位</strong>
          {clearanceWarnings.map((warning) => <div key={warning.id}>
            <span>{warning.label} · {warning.actual} {warning.unit} / 可用 {warning.limit} {warning.unit}</span>
            <b>超出 {warning.actual - warning.limit} {warning.unit}</b>
            <button type="button" onClick={() => focusPart(warning.id)}>定位并查看候选</button>
          </div>)}
          <small>尺寸来自当前选件目录；标尺为装配示意，不代表实机比例。替换前请核对该型号公开规格。</small>
        </aside>}
      </div>}
      {stagePart?.choices && <div className={`assembly-focus-picker ${focusedPart ? 'assembly-focus-picker-active' : 'assembly-focus-picker-preview'} ${stagePart.issue ? 'assembly-focus-picker-issue' : ''}`}>
        <div className="assembly-focus-picker-heading">
          <label htmlFor="builder-stage-part-select">{focusedPart ? '正在操作' : '建议检查'} · {stagePart.label}</label>
          <span title={stagePart.issueMessage}>{stagePart.issue ? stagePart.issueMessage ?? '需要核对此部件' : '模型即时预览'}</span>
        </div>
        <strong className="assembly-focus-picker-current">{stagePart.name || '尚未选择'}</strong>
        {stagePart.issue && stagePart.issueDetail && <small className="assembly-focus-picker-detail">{stagePart.issueDetail}</small>}
        <select id="builder-stage-part-select" aria-label={`装配舱选件：${stagePart.label}`} value={stagePart.selectedId ?? ''} onChange={(event) => onChangePart(stagePart.id, event.target.value)}>
          {stagePart.choices.map((choice) => <option value={choice.id} key={choice.id}>{choice.name}</option>)}
        </select>
      </div>}
      <div className="assembly-installed-list" aria-label="当前安装部件">
        {parts.map((part) => <button type="button" className={`${part.issue ? 'assembly-part-issue ' : ''}${!part.name ? 'assembly-slot-empty ' : ''}${focusedPartId === part.id ? 'assembly-part-focused' : ''}`} key={part.id} data-component-id={part.id} title={part.name || `${part.label} 尚未选择`} aria-label={`${part.label}：${part.name || '尚未选择'}，${part.issue ? '冲突' : part.name ? '已安装' : '空槽'}`} aria-pressed={focusedPartId === part.id} onClick={() => focusPart(part.id)}><i style={{ background: part.issue ? '#ff6961' : part.name ? partPalette[part.id] : '#6e7e82' }} />{part.label}<strong>{part.issue ? '冲突' : part.name ? '已装' : '空槽'}</strong></button>)}
      </div>
      {focusedPart?.choices && focusedPart.choices.length > 1 && <BuildPartTrial key={`${focusedPart.id}:${focusedPart.selectedId}`} label={focusedPart.label} choices={focusedPart.choices} selectedId={focusedPart.selectedId ?? ''} preview={(id) => onPreviewPart(focusedPart.id, id)} apply={(id) => onChangePart(focusedPart.id, id)} />}
      {(focusedPart?.id === 'cooler' || focusedPart?.id === 'caseCooling' || focusedPart?.id === 'psu') &&
        <BuildCoolingPowerCloseup key={focusedPart.id} part={focusedPart.id} />}
      {!laptop && (focusedPart?.id === 'powerCabling' || focusedPart?.id === 'motherboard') &&
        <BuildBoardPowerInspection />}
      {!laptop && gpuPowerConnector && (focusedPart?.id === 'gpu' || focusedPart?.id === 'powerCabling') &&
        <BuildGpuPowerInspection key={gpuPowerConnector} current={gpuPowerConnector} />}
      {realAssemblyOpen && <Suspense fallback={<div className="real-assembly-loading" role="status">正在加载真机拆装工坊与模型…</div>}>
        <RealAssemblyWorkshop onClose={() => setRealAssemblyOpen(false)} renderModel={(modelProps) => <RealPcModel {...modelProps} progress={modelProps.progress as Record<string, number>} />} />
      </Suspense>}
    </section>
  );
}

export function BuilderAssemblyPreview(props: BuilderAssemblyPreviewProps) {
  return <RealPcPreviewProvider defaultPsuCandidate={false} defaultMotherboardPbr={false} defaultOverrides={builderPreviewDefaults}><BuilderAssemblyPreviewContent {...props} /></RealPcPreviewProvider>;
}
