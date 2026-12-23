import { RealPcAssetBoundary } from '../scene/realPcV42/RealPcAssetBoundary';
import { useFrame, useThree } from '@react-three/fiber';
import { GameCanvas as Canvas } from '../scene/GameCanvas';
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { StudioEnvironment } from '../scene/StudioEnvironment';
import { AssemblyPartMarker } from '../scene/AssemblyPartMarker';
import { RenderQualityMonitor } from '../scene/RenderQualityMonitor';
import { useRenderProfile } from '../scene/render-quality';
import { Box3, NeutralToneMapping, PerspectiveCamera, Vector3, type Mesh } from 'three';
import {
  REAL_PC_PART_IDS,
  REAL_PC_INSTALL_ORDER,
  advanceRealPcWorkshop,
  checkRealPcAction,
  createRealPcWorkshopState,
  disconnectRealPcExternalPower,
  getRealPcPartLabel,
  pauseRealPcWorkshop,
  reconnectRealPcExternalPower,
  resetRealPcWorkshop,
  resumeRealPcWorkshop,
  reverseActiveRealPcAction,
  selectRealPcPart,
  startRealPcAutoplay,
  startRealPcManualAction,
  takeOverRealPcWorkshop,
  undoRealPcWorkshop,
  type RealPcPartId,
  type RealPcAssemblyDirection,
  type RealPcProgress,
  type RealPcWorkshopState,
} from '../game/real-pc-assembly';
import { REAL_PC_PART_GUIDANCE } from './real-assembly-guidance';
import { CpuSocketPractice } from './CpuSocketPractice';
import { RealAssemblyChallengeCard, type AssemblyChallengeProgress } from './RealAssemblyChallengeCard';
import { RealPcPreviewProvider, isRealPcPreviewPart, realPcPreviewOptions, useRealPcPreview, type RealPcPreviewPart } from './real-pc-preview-context';
import { workshopPresets, type WorkshopPresetId } from './real-pc-workshop-presets';
import './RealAssemblyWorkshop.css';

const AtlasModelViewer = lazy(() => import('./AtlasModelViewer').then(module => ({ default: module.AtlasModelViewer })));

export type RealAssemblyModelProps = {
  cpuModelId?: string;
  gpuModelId?: string;
  memoryModelId?: string;
  storageModelId?: string;
  progress: RealPcProgress;
  selected: RealPcPartId | string | null;
  onPick: (partId: string) => void;
};

type RealAssemblyWorkshopProps = {
  onClose: () => void;
  renderModel: (props: RealAssemblyModelProps) => ReactNode;
};

const REAL_PC_MODEL_GROUND_OFFSET = 1.495;
const DEFAULT_CAMERA_POSITION: [number, number, number] = [4.7, 3.98, 5.9];
const DEFAULT_CAMERA_TARGET: [number, number, number] = [0, 1.48, 0];
type WorkshopView = 'perspective' | 'front' | 'rear' | 'cables';
type InspectionCommand = 'left' | 'right' | 'in' | 'out';
const WORKSHOP_CAMERA_POSITIONS: Record<WorkshopView, [number, number, number]> = {
  perspective: DEFAULT_CAMERA_POSITION,
  front: [6.8, 1.9, 0],
  rear: [-6.8, 1.9, 0],
  cables: [0, 2.1, -6.8],
};
const WORKSHOP_FILL_POSITIONS: Record<WorkshopView, [number, number, number]> = {
  perspective: [3.0, 3.2, 6.0],
  front: [6.0, 3.2, 1.3],
  rear: [-6.0, 3.2, 1.6],
  cables: [1.4, 3.2, -6.0],
};

function WorkshopCamera({ reducedMotion, viewRequest, focusPart, cameraCommand, progress, selected }: {
  reducedMotion: boolean;
  viewRequest: { view: WorkshopView; revision: number };
  progress: RealPcProgress;
  selected: RealPcPartId | null;
  focusPart: RealPcPartId | null;
  cameraCommand: { command: InspectionCommand; revision: number } | null;
}) {
  const camera = useThree((state) => state.camera);
  const scene = useThree((state) => state.scene);
  const gl = useThree((state) => state.gl);
  const invalidate = useThree((state) => state.invalidate);
  const controls = useRef<OrbitControls | null>(null);
  const previousView = useRef<{ position: Vector3; target: Vector3; min: number; max: number } | null>(null);

  useEffect(() => {
    const instance = new OrbitControls(camera, gl.domElement);
    instance.target.set(...DEFAULT_CAMERA_TARGET);
    instance.dampingFactor = 0.08;
    instance.minDistance = 3.8;
    instance.maxDistance = 10;
    instance.maxPolarAngle = Math.PI * 0.82;
    const onChange = () => invalidate();
    instance.addEventListener('change', onChange);
    instance.update();
    controls.current = instance;
    return () => {
      instance.removeEventListener('change', onChange);
      instance.dispose();
      controls.current = null;
    };
  }, [camera, gl, invalidate]);

  useEffect(() => {
    if (!controls.current) return;
    controls.current.enableDamping = !reducedMotion;
    controls.current.update();
  }, [reducedMotion]);

  useEffect(() => {
    previousView.current = null;
    camera.position.set(...WORKSHOP_CAMERA_POSITIONS[viewRequest.view]);
    if (!controls.current) return;
    controls.current.minDistance = 3.8;
    controls.current.maxDistance = 10;
    controls.current.target.set(...DEFAULT_CAMERA_TARGET);
    controls.current.update();
    invalidate();
  }, [camera, invalidate, viewRequest]);

  useEffect(() => {
    const orbit = controls.current;
    if (!orbit) return;
    if (!focusPart) {
      const previous = previousView.current;
      if (!previous) return;
      camera.position.copy(previous.position);
      orbit.target.copy(previous.target);
      orbit.minDistance = previous.min;
      orbit.maxDistance = previous.max;
      previousView.current = null;
      orbit.update();
      invalidate();
      return;
    }
    if (!(camera instanceof PerspectiveCamera)) return;
    const target = scene.getObjectByName(`assembly-part-${focusPart}`);
    if (!target) return;
    target.updateWorldMatrix(true, true);
    // The cable's morph envelope spans its extraction path; fit its current pose.
    const bounds = new Box3().setFromObject(target, focusPart === 'powerCabling');
    if (bounds.isEmpty()) return;
    const center = bounds.getCenter(new Vector3());
    const radius = Math.max(bounds.getSize(new Vector3()).length() * 0.5, 0.16);
    const halfFov = camera.getEffectiveFOV() * Math.PI / 360;
    const fitAngle = Math.atan(Math.tan(halfFov) * Math.min(1, camera.aspect));
    const direction = camera.position.clone().sub(orbit.target).normalize();
    const distance = Math.max(0.5, radius * 1.2 / Math.sin(fitAngle));
    previousView.current ??= { position: camera.position.clone(), target: orbit.target.clone(), min: orbit.minDistance, max: orbit.maxDistance };
    orbit.minDistance = Math.max(0.25, distance * 0.25);
    orbit.maxDistance = Math.max(10, distance);
    orbit.target.copy(center);
    camera.position.copy(center).add(direction.multiplyScalar(distance));
    orbit.update();
    invalidate();
  }, [camera, focusPart, invalidate, scene]);

  useEffect(() => {
    const orbit = controls.current;
    if (!cameraCommand || !orbit || !previousView.current) return;
    const offset = camera.position.clone().sub(orbit.target);
    const command = cameraCommand.command;
    if (command === 'left' || command === 'right') {
      offset.applyAxisAngle(camera.up, (command === 'left' ? 1 : -1) * Math.PI / 12);
    } else {
      const distance = Math.max(orbit.minDistance, Math.min(orbit.maxDistance, offset.length() * (command === 'in' ? 0.8 : 1.25)));
      offset.setLength(distance);
    }
    camera.position.copy(orbit.target).add(offset);
    orbit.update();
    invalidate();
  }, [camera, cameraCommand, invalidate]);

  // The model interpolates its parts in useFrame. Request a frame for each
  // progress update while allowing the stationary workshop to remain idle.
  useEffect(() => {
    invalidate();
  }, [invalidate, progress, selected]);

  useFrame(() => controls.current?.update());
  return null;
}

function AdaptiveWorkshopResolution({ pixelRatioCap, interactionScale }: {
  pixelRatioCap: number;
  interactionScale: number;
}) {
  const canvas = useThree((state) => state.gl.domElement);
  const setDpr = useThree((state) => state.setDpr);
  const invalidate = useThree((state) => state.invalidate);
  const preferredRatio = useRef(pixelRatioCap);

  useEffect(() => {
    const initialRatio = Math.min(window.devicePixelRatio, pixelRatioCap);
    preferredRatio.current = initialRatio;
    let restoreTimer: number | undefined;
    let reduced = false;
    let pointerActive = false;
    const interactionRatio = () => Math.max(0.5, preferredRatio.current * interactionScale);
    let resolutionQuery: MediaQueryList | null = null;
    const syncDeviceRatio = () => {
      const nextRatio = Math.min(window.devicePixelRatio, pixelRatioCap);
      if (Math.abs(nextRatio - preferredRatio.current) < 0.001) return;
      preferredRatio.current = nextRatio;
      setDpr(reduced ? interactionRatio() : nextRatio);
      invalidate();
    };
    const restore = () => {
      window.clearTimeout(restoreTimer);
      restoreTimer = undefined;
      syncDeviceRatio();
      if (!reduced) return;
      reduced = false;
      setDpr(preferredRatio.current);
      invalidate();
    };
    const restoreAfterInput = () => {
      window.clearTimeout(restoreTimer);
      if (pointerActive) return;
      restoreTimer = window.setTimeout(restore, 260);
    };
    const reduceForInput = () => {
      syncDeviceRatio();
      if (!reduced) {
        reduced = true;
        setDpr(interactionRatio());
        invalidate();
      }
      restoreAfterInput();
    };
    const handlePointerMove = (event: PointerEvent) => {
      if (event.buttons !== 0) reduceForInput();
    };
    const handlePointerDown = () => {
      pointerActive = true;
      window.clearTimeout(restoreTimer);
      reduceForInput();
    };
    const handlePointerEnd = () => {
      if (!pointerActive) return;
      pointerActive = false;
      restoreAfterInput();
    };
    const handleResize = () => {
      syncDeviceRatio();
      watchResolutionChange();
      invalidate();
    };
    const handleResolutionChange = () => {
      syncDeviceRatio();
      watchResolutionChange();
      invalidate();
    };
    const watchResolutionChange = () => {
      resolutionQuery?.removeEventListener('change', handleResolutionChange);
      resolutionQuery = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
      resolutionQuery.addEventListener('change', handleResolutionChange, { once: true });
    };

    setDpr(initialRatio);
    invalidate();
    watchResolutionChange();
    canvas.addEventListener('pointerdown', handlePointerDown, { passive: true });
    canvas.addEventListener('pointermove', handlePointerMove, { passive: true });
    canvas.addEventListener('wheel', reduceForInput, { passive: true });
    window.addEventListener('pointerup', handlePointerEnd);
    window.addEventListener('pointercancel', handlePointerEnd);
    window.addEventListener('blur', handlePointerEnd);
    window.addEventListener('resize', handleResize);
    return () => {
      window.clearTimeout(restoreTimer);
      canvas.removeEventListener('pointerdown', handlePointerDown);
      canvas.removeEventListener('pointermove', handlePointerMove);
      canvas.removeEventListener('wheel', reduceForInput);
      window.removeEventListener('pointerup', handlePointerEnd);
      window.removeEventListener('pointercancel', handlePointerEnd);
      window.removeEventListener('blur', handlePointerEnd);
      window.removeEventListener('resize', handleResize);
      resolutionQuery?.removeEventListener('change', handleResolutionChange);
    };
  }, [canvas, interactionScale, invalidate, pixelRatioCap, setDpr]);

  return null;
}

function WorkshopContactShadow({ hasShadowMap }: { hasShadowMap: boolean }) {
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.037, 0]}>
      <planeGeometry args={[3.5, 2.25]} />
      <shaderMaterial transparent depthWrite={false} toneMapped={false}
        uniforms={{ strength: { value: hasShadowMap ? 0.20 : 0.42 } }}
        vertexShader={`
          varying vec2 footprintUv;
          void main() {
            footprintUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `}
        fragmentShader={`
          varying vec2 footprintUv;
          uniform float strength;
          void main() {
            vec2 edge = max(abs(footprintUv - 0.5) - vec2(0.31, 0.22), 0.0);
            float opacity = strength * (1.0 - smoothstep(0.0, 0.18, length(edge)));
            gl_FragColor = vec4(0.0, 0.0, 0.0, opacity);
          }
        `} />
    </mesh>
  );
}

function ModelReadyObserver({ onReady }: { onReady: () => void }) {
  const scene = useThree((state) => state.scene);
  const invalidate = useThree((state) => state.invalidate);
  useEffect(() => {
    const model = scene.getObjectByName('real-pc-atx-model');
    if (!model) return;

    const drawTargets: Array<{ mesh: Mesh; previous: Mesh['onAfterRender'] }> = [];
    model.traverse((object) => {
      const mesh = object as Mesh;
      if (!mesh.isMesh || !mesh.visible) return;
      drawTargets.push({ mesh, previous: mesh.onAfterRender });
    });

    if (!drawTargets.length) return;
    let wasDrawn = false;
    const restoreCallbacks = () => {
      for (const { mesh, previous } of drawTargets) {
        if (mesh.onAfterRender !== previous) mesh.onAfterRender = previous;
      }
    };
    for (const { mesh, previous } of drawTargets) {
      mesh.onAfterRender = (...args) => {
        previous?.apply(mesh, args);
        if (wasDrawn) return;
        wasDrawn = true;
        restoreCallbacks();
        onReady();
      };
    }

    // The model may finish mounting after the demand canvas has rendered.
    invalidate();
    return restoreCallbacks;
  }, [invalidate, onReady, scene]);
  return null;
}

function getMotionDuration(reducedMotion: boolean) {
  return reducedMotion ? 100 : 760;
}

function findAvailablePrerequisites(
  progress: RealPcProgress,
  partId: RealPcPartId,
  direction: 'install' | 'remove',
): RealPcPartId[] {
  const visited = new Set<RealPcPartId>([partId]);
  const available: RealPcPartId[] = [];
  function visit(candidate: RealPcPartId) {
    if (visited.has(candidate)) return;
    visited.add(candidate);
    const check = checkRealPcAction(progress, candidate, direction);
    if (check.allowed) {
      available.push(candidate);
    } else {
      check.missingParts?.forEach(visit);
    }
  }
  const check = checkRealPcAction(progress, partId, direction);
  if (!check.allowed) check.missingParts?.forEach(visit);
  return available;
}

export function RealAssemblyWorkshop(props: RealAssemblyWorkshopProps) {
  const profile = useRenderProfile();
  const previewAvailable = import.meta.env.VITE_REAL_PC_MODEL_VERSION !== 'v41';
  return <RealPcPreviewProvider defaultPsuCandidate={previewAvailable} defaultMotherboardPbr={previewAvailable && profile.resolved === 'cinematic'}><RealAssemblyWorkshopContent {...props} /></RealPcPreviewProvider>;
}

function RealAssemblyWorkshopContent({ onClose, renderModel }: RealAssemblyWorkshopProps) {
  const { selection: previewSelection, isDefault: isDefaultPreview, productShowcaseActive, display: previewDisplay, resourceKey, select: selectPreview, applyProductShowcase, reset: resetPreview } = useRealPcPreview();
  const previewAvailable = import.meta.env.VITE_REAL_PC_MODEL_VERSION !== 'v41';
  const profile = useRenderProfile();
  const isPerformance = profile.resolved === 'performance';
  const shadowSize = profile.resolved === 'cinematic' ? 1024 : 512;
  const [workshop, setWorkshop] = useState<RealPcWorkshopState>(() => createRealPcWorkshopState(true));
  const [coolerReferenceOpen, setCoolerReferenceOpen] = useState(false);
  const [presetId, setPresetId] = useState<WorkshopPresetId>('standard');
  const preset = workshopPresets[presetId];
  const showcasePreservedParts: RealPcPreviewPart[] = presetId === 'standard' ? [] : ['cpu', 'gpu', 'memory', 'storage'];
  const showcaseParts = realPcPreviewOptions
    .filter(option => option.candidateAvailable && !showcasePreservedParts.includes(option.id as RealPcPreviewPart))
    .map(option => option.id as RealPcPreviewPart);
  const showcaseLoadedCount = previewDisplay
    ? showcaseParts.filter(part => previewDisplay[part] === 'candidate' || previewDisplay[part] === 'pbr').length
    : 0;
  const showcaseFallbackCount = previewDisplay
    ? showcaseParts.filter(part => previewDisplay[part] === 'standard-fallback').length
    : 0;
  const showcaseUnavailableCount = previewDisplay
    ? showcaseParts.filter(part => previewDisplay[part] === 'unavailable' || previewDisplay[part] === 'legacy').length
    : 0;
  const modelIds = 'cpuModelId' in preset ? {
    cpuModelId: preset.cpuModelId, gpuModelId: preset.gpuModelId,
    memoryModelId: preset.memoryModelId, storageModelId: preset.storageModelId,
  } : {};
  const [challengeStart, setChallengeStart] = useState<{ part: 'memory' | 'gpu'; historyIndex: number } | null>(null);
  const [alignmentPreview, setAlignmentPreview] = useState<{
    part: 'memory' | 'gpu';
    from: number;
    value: number;
    direction: RealPcAssemblyDirection;
  } | null>(null);
  const [reducedMotion, setReducedMotion] = useState(() => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [viewRequest, setViewRequest] = useState<{ view: WorkshopView; revision: number }>({ view: 'perspective', revision: 0 });
  const [focusRequest, setFocusRequest] = useState<{ part: RealPcPartId | null; revision: number }>({ part: null, revision: 0 });
  const [cameraCommand, setCameraCommand] = useState<{ command: InspectionCommand; revision: number } | null>(null);
  const focusPart = focusRequest.part === workshop.selected && !workshop.activeAction && workshop.mode !== 'auto'
    ? focusRequest.part : null;
  const [showFocusedGuidance, setShowFocusedGuidance] = useState(false);
  const [cpuPracticeOpen, setCpuPracticeOpen] = useState(false);
  const [cpuPracticeDirection, setCpuPracticeDirection] = useState<RealPcAssemblyDirection>('remove');
  const requestView = (view: WorkshopView) => {
    setFocusRequest({ part: null, revision: 0 });
    setCameraCommand(null);
    setViewRequest((current) => ({ view, revision: current.revision + 1 }));
  };

  // Leaving inspection never changes the selected part or assembly state.
  useEffect(() => {
    if (focusRequest.part && !focusPart) {
      setFocusRequest({ part: null, revision: 0 });
      setCameraCommand(null);
    }
  }, [focusPart, focusRequest.part]);
  const [modelReadyForProfile, setModelReadyForProfile] = useState<string | null>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const dialogRef = useRef<HTMLElement | null>(null);
  const coolerReferenceWasOpen = useRef(false);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const active = document.activeElement;
    previousFocus.current = active instanceof HTMLElement ? active : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialogRef.current?.querySelector<HTMLElement>('[data-real-workshop-close]')?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        const referenceClose = dialogRef.current?.querySelector<HTMLButtonElement>('[data-close-cooler-reference]');
        if (referenceClose) { referenceClose.click(); return; }
        const inspection = dialogRef.current?.querySelector<HTMLButtonElement>('[data-action="focus-selected"][aria-pressed="true"]');
        if (inspection) { inspection.click(); inspection.focus(); return; }
        onCloseRef.current();
        return;
      }
      if (event.key === 'Tab') {
        const focusScope = dialogRef.current?.querySelector<HTMLElement>('[data-cooler-reference]') ?? dialogRef.current;
        const focusable = focusScope?.querySelectorAll<HTMLElement>('button:not(:disabled), summary, a[href], input:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex="-1"])');
        if (!focusable?.length) {
          event.preventDefault();
          return;
        }
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
      previousFocus.current?.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    if (!coolerReferenceOpen) return;
    coolerReferenceWasOpen.current = true;
    const workshop = dialogRef.current;
    const reference = workshop?.querySelector<HTMLElement>('[data-cooler-reference]');
    if (!workshop || !reference) return;

    const backgroundChildren = Array.from(workshop.children)
      .filter((child): child is HTMLElement => child instanceof HTMLElement && child !== reference)
      .map(element => ({ element, wasInert: element.inert }));
    backgroundChildren.forEach(({ element }) => { element.inert = true; });

    return () => {
      backgroundChildren.forEach(({ element, wasInert }) => { element.inert = wasInert; });
    };
  }, [coolerReferenceOpen]);

  useEffect(() => {
    if (coolerReferenceOpen || !coolerReferenceWasOpen.current) return;
    coolerReferenceWasOpen.current = false;
    dialogRef.current?.querySelector<HTMLButtonElement>('.real-assembly-reference-toggle')?.focus({ preventScroll: true });
  }, [coolerReferenceOpen]);

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReducedMotion(preference.matches);
    preference.addEventListener('change', update);
    return () => preference.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    if (!workshop.playing) return;
    let frame = 0;
    let previous = performance.now();
    const advance = (now: number) => {
      const delta = Math.min(250, Math.max(0, now - previous));
      previous = now;
      setWorkshop((current) => advanceRealPcWorkshop(current, delta));
      frame = requestAnimationFrame(advance);
    };
    frame = requestAnimationFrame(advance);
    return () => cancelAnimationFrame(frame);
  }, [workshop.playing]);

  const activeAction = workshop.activeAction;
  const activePart = activeAction?.partId ?? null;
  const selected = workshop.selected;
  const selectedProgress = selected ? workshop.progress[selected] : 0;
  const guidance = selected ? REAL_PC_PART_GUIDANCE[selected] : null;
  const direction = activeAction && activePart === selected
    ? activeAction.direction
    : selectedProgress >= 0.999 ? 'remove' : 'install';
  const actionCheck = selected ? checkRealPcAction(workshop.progress, selected, direction) : null;
  let manualBlocker = '';
  if (workshop.mode === 'auto') {
    manualBlocker = '自动流程中。选择“接管操作”可切换到手动。';
  } else if (activePart && activePart !== selected) {
    manualBlocker = `先完成或反向${getRealPcPartLabel(activePart)}的当前动作。`;
  } else if (!workshop.externalPowerDisconnected) {
    manualBlocker = '先关机并拔下外接电源线。';
  } else if (!activePart && actionCheck?.allowed === false) {
    manualBlocker = actionCheck.reason;
  }
  const canRunCpuPracticeAction = selected === 'cpu' && workshop.mode === 'manual' && !activePart &&
    workshop.externalPowerDisconnected && actionCheck?.allowed === true;
  function selectWorkshopPart(partId: RealPcPartId) {
    setAlignmentPreview(null);
    if (partId === 'cpu' && activePart === 'cpu') return;
    if (activePart && activePart !== partId) {
      setWorkshop((current) => selectRealPcPart(current, partId));
      return;
    }
    setWorkshop((current) => selectRealPcPart(current, partId));
    setCpuPracticeOpen(partId === 'cpu');
    if (partId === 'cpu') setCpuPracticeDirection(workshop.activeAction?.partId === 'cpu'
      ? workshop.activeAction.direction : workshop.progress.cpu >= 0.999 ? 'remove' : 'install');
  }
  const canPreviewAlignment = selected !== null && (selected === 'memory' || selected === 'gpu') &&
    workshop.mode === 'manual' && !activePart &&
    (selectedProgress <= 0.001 || selectedProgress >= 0.999);
  const previewProgress: RealPcProgress = alignmentPreview
    ? { ...workshop.progress, [alignmentPreview.part]: alignmentPreview.value }
    : workshop.progress;
  function beginAlignmentPreview() {
    if (!canPreviewAlignment || !selected || (selected !== 'memory' && selected !== 'gpu')) return;
    setAlignmentPreview({
      part: selected,
      from: selectedProgress,
      value: selectedProgress,
      direction: selectedProgress >= 0.999 ? 'remove' : 'install',
    });
  }
  function commitAlignmentPreview() {
    const preview = alignmentPreview;
    if (!preview) return;
    setAlignmentPreview(null);
    setWorkshop((current) => {
      if (current.selected !== preview.part || current.activeAction || current.mode !== 'manual' ||
          Math.abs(current.progress[preview.part] - preview.from) > 0.001) {
        return { ...current, message: '工坊状态已变化；预览已取消，请重新选择部件。' };
      }
      return startRealPcManualAction(current, preview.direction, getMotionDuration(reducedMotion));
    });
  }
  const availablePrerequisites = selected && workshop.mode === 'manual' && !activePart &&
    workshop.externalPowerDisconnected && actionCheck?.allowed === false
    ? findAvailablePrerequisites(workshop.progress, selected, direction)
    : [];
  const allInstalled = !activePart && Object.values(workshop.progress).every((progress) => progress >= 0.999);
  const canSwitchPreset = allInstalled && workshop.mode === 'manual' && !workshop.playing &&
    !challengeStart && !alignmentPreview && workshop.externalPowerDisconnected;
  function switchPreset(next: WorkshopPresetId) {
    if (!canSwitchPreset || next === presetId || (!previewAvailable && next !== 'standard')) return;
    setPresetId(next);
    setWorkshop(disconnectRealPcExternalPower(createRealPcWorkshopState(true)));
    setCpuPracticeOpen(false);
    setModelReadyForProfile(null);
    resetPreview();
    setFocusRequest({ part: null, revision: 0 });
    setCameraCommand(null);
    setViewRequest(current => ({ view: 'perspective', revision: current.revision + 1 }));
  }
  const allRemoved = !activePart && Object.values(workshop.progress).every((progress) => progress <= 0.001);
  const challengeActive = challengeStart !== null;
  const challengeActions = challengeStart === null ? [] : workshop.history.slice(challengeStart.historyIndex);
  const challengePart = challengeStart?.part;
  const removalIndex = challengePart ? challengeActions.findIndex((action) =>
    action.partId === challengePart && action.direction === 'remove' && action.from >= 0.999 && action.to <= 0.001) : -1;
  const challengeRemoved = removalIndex >= 0;
  const challengeReinstalled = challengePart && challengeRemoved ? challengeActions.slice(removalIndex + 1).some((action) =>
    action.partId === challengePart && action.direction === 'install' && action.from <= 0.001 && action.to >= 0.999) : false;
  const challengeComplete = challengeActive && challengeRemoved && challengeReinstalled && allInstalled;
  const challengeHint = !challengePart ? '' : challengeComplete
    ? `挑战完成！${getRealPcPartLabel(challengePart!)}已手动取下并装回，整机十件均已就位。`
    : !workshop.externalPowerDisconnected ? '先关机并拔下外接电源线。'
    : activePart ? `完成当前${getRealPcPartLabel(activePart)}的动作后继续。`
    : !challengeRemoved ? `选中${getRealPcPartLabel(challengePart!)}，按前置提示拆开相关零件，再将其完整取下。`
    : !challengeReinstalled || workshop.progress[challengePart!] < 0.999 ? `从托盘选中${getRealPcPartLabel(challengePart!)}，按正确顺序装回。`
    : '按前置提示装回其余零件，直至全部就位。';
  const challengeNextPart = challengeRemoved && challengeReinstalled
    ? REAL_PC_INSTALL_ORDER.find((partId) => workshop.progress[partId] < 0.999)
    : challengePart;
  const challengeNextDirection = challengeRemoved ? 'install' : 'remove';
  const challengePrerequisites: AssemblyChallengeProgress['prerequisites'] =
    challengeNextPart && workshop.externalPowerDisconnected && !activePart
    ? (checkRealPcAction(workshop.progress, challengeNextPart, challengeNextDirection).allowed
      ? [challengeNextPart]
      : findAvailablePrerequisites(workshop.progress, challengeNextPart, challengeNextDirection))
        .map((partId) => ({ partId, label: getRealPcPartLabel(partId), direction: challengeNextDirection }))
    : [];
  const makeChallengeProgress = (part: 'memory' | 'gpu'): AssemblyChallengeProgress => ({
    canStart: !alignmentPreview && !challengeActive && allInstalled && workshop.mode === 'manual' && !activePart,
    active: challengeActive && challengeStart?.part === part,
    complete: challengeComplete && challengeStart?.part === part,
    start: () => setChallengeStart({ part, historyIndex: workshop.history.length }),
    exit: () => setChallengeStart(null),
    hint: challengeHint,
    unavailableReason: alignmentPreview ? '请先取消或正式执行路径预演。'
      : challengeActive ? '请先退出当前挑战。'
      : workshop.mode === 'auto' ? '自动流程中，请接管后再开始。'
      : activePart ? '请先完成当前零件移动。'
      : !allInstalled ? '挑战要求从全部零件已安装的状态开始，请先复原整机。'
      : '当前无法开始挑战。',
    prerequisites: challengeActive && challengeStart?.part === part ? challengePrerequisites : [],
    locate: locateChallengePart,
    steps: [
      { label: `安全取下${getRealPcPartLabel(part)}`, done: challengeRemoved },
      { label: `手动装回${getRealPcPartLabel(part)}`, done: challengeReinstalled },
      { label: '复原整机', done: challengeComplete },
    ],
  });
  const settledInstalledCount = REAL_PC_PART_IDS.filter((partId) => partId !== activePart && workshop.progress[partId] >= 0.999).length;
  const modelProps: RealAssemblyModelProps = {
    ...modelIds,
    progress: previewProgress,
    selected,
    onPick: (id) => {
      if (id === 'case') {
        setAlignmentPreview(null);
        setWorkshop((current) => ({ ...current, message: '机架为固定结构；选择可移动部件进行拆装。' }));
        return;
      }
      const partId = REAL_PC_PART_IDS.find((candidate) => candidate === id);
      if (partId) selectWorkshopPart(partId);
    },
  };

  const update = (operation: (state: RealPcWorkshopState) => RealPcWorkshopState) => {
    setWorkshop((current) => operation(current));
  };
  function locatePrerequisite(partId: RealPcPartId) {
    setAlignmentPreview(null);
    update((current) => {
      if (current.mode !== 'manual' || current.activeAction || !current.externalPowerDisconnected ||
          !current.selected || !findAvailablePrerequisites(current.progress, current.selected, direction).includes(partId)) {
        return current;
      }
      return selectRealPcPart(current, partId);
    });
    setCpuPracticeOpen(false);
    // The suggestion disappears after selection; move focus to the persistent tray button.
    dialogRef.current?.querySelector<HTMLButtonElement>(`[data-part-id="${partId}"]`)?.focus();
  }
  function locateChallengePart(partId: RealPcPartId) {
    setAlignmentPreview(null);
    update((current) => {
      if (!challengeStart || current.mode !== 'manual' || current.activeAction || !current.externalPowerDisconnected ||
          !challengeNextPart) {
        return current;
      }
      const legalNextParts = checkRealPcAction(current.progress, challengeNextPart, challengeNextDirection).allowed
        ? [challengeNextPart]
        : findAvailablePrerequisites(current.progress, challengeNextPart, challengeNextDirection);
      if (!legalNextParts.includes(partId)) {
        return current;
      }
      return selectRealPcPart(current, partId);
    });
    dialogRef.current?.querySelector<HTMLButtonElement>(`[data-part-id="${partId}"]`)?.focus();
  }
  const modelReadyKey = `${profile.resolved}:${resourceKey}:${presetId}`;
  const modelReady = modelReadyForProfile === modelReadyKey;
  const modelUnavailable = previewDisplay?.cpu === 'unavailable';
  const markModelReady = useCallback(() => setModelReadyForProfile(modelReadyKey), [modelReadyKey]);

  return (
    <div className="real-assembly-backdrop">
      <section ref={dialogRef} className={'real-assembly-dialog' + (previewAvailable ? ' real-assembly-with-preview' : '')} role="dialog" aria-modal="true" aria-labelledby="real-assembly-title" data-workshop-only="true" data-real-assembly-dialog>
        <header className="real-assembly-header">
          <div>
            <span className="real-assembly-eyebrow">HARDWARE BAY / HANDS-ON MODE</span>
            <h2 id="real-assembly-title">ATX 拆装工坊</h2>
            <p>在独立练习架上拆装真实比例机箱；本工坊不提交比赛成绩，也不改写战役电脑。</p>
          </div>
          <button type="button" className="real-assembly-close" data-real-workshop-close onClick={onClose} aria-label="关闭拆装工坊">关闭 ×</button>
        </header>

        <section className="real-assembly-preview-options" aria-label="拆装练习配置">
          <div><strong>练习配置</strong><small>{preset.description}</small></div>
          <label>选择整机
            <select value={presetId} disabled={!canSwitchPreset} onChange={event => switchPreset(event.target.value as WorkshopPresetId)}>
              {Object.entries(workshopPresets).map(([id, entry]) => <option key={id} value={id} disabled={!previewAvailable && id !== 'standard'}>{entry.label}</option>)}
            </select>
          </label>
          <small>{canSwitchPreset ? '切换会重置本工坊操作记录，保持断电。' : '请先退出挑战、完成或复位拆装并拔下外接电源，再切换配置。'}</small>
          <small>型号用于外观观察，装拆路径为 AM5 / M.2 教学近似。实际 BIOS、插槽与供电线材需核对设备规格。</small>
          {!previewAvailable && <small>当前回退模型版本仅支持标准练习架。</small>}
          <button type="button" className="real-assembly-reference-toggle" aria-expanded={coolerReferenceOpen} aria-controls="real-assembly-cooler-reference" onClick={() => setCoolerReferenceOpen(open => !open)}>
            {coolerReferenceOpen ? '关闭散热器观察位' : '独立观察 Noctua NH-D14 样件'}
          </button>
        </section>

        {coolerReferenceOpen && <section className="real-assembly-cooler-reference" id="real-assembly-cooler-reference" data-cooler-reference role="dialog" aria-modal="true" aria-label="独立散热器参考样件观察位">
          <div className="real-assembly-cooler-reference__heading">
            <div><strong>Noctua NH-D14 · 独立教学样件</strong><small>旋转近看双塔、风扇与热管。样件不代表本局已选 SKU，也不进入主装配位。</small></div>
            <button type="button" autoFocus data-close-cooler-reference onClick={() => { setCoolerReferenceOpen(false); }}>返回装拆工位</button>
          </div>
          <p>外观和尺寸为近似几何，风扇正面局部为 CC BY 2.0 照片投影。此观察位不改当前拆装步骤、选件、评分或规则。</p>
          {isPerformance && <p role="status">当前性能档遵循图鉴的低资源策略，不创建额外 3D 画布。切换到均衡或精细档后可旋转观察；工坊主装配状态不会随画质切换复位。</p>}
          <Suspense fallback={<p role="status">正在载入独立观察器…</p>}>
            <AtlasModelViewer partId="cooling" name="Noctua NH-D14 参考样件" initialModelId="reference-noctua-nh-d14-photo" />
          </Suspense>
        </section>}

        {previewAvailable && <div className="real-assembly-preview-options" role="group" aria-label="写实模型预览选件">
          <div><strong>写实模型预览</strong><small>切换显示资源，不改变当前画质档。候选加载失败时自动使用标准模型。</small></div>
          <button type="button" className="real-assembly-product-showcase" aria-pressed={productShowcaseActive}
            onClick={() => {
              setModelReadyForProfile(null);
              applyProductShowcase({
                preserveParts: showcasePreservedParts,
                pbrParts: profile.resolved === 'cinematic' ? ['motherboard'] : [],
              });
            }}>
            一键产品展示
          </button>
          {productShowcaseActive && <p className="real-assembly-showcase-status" role="status" aria-live="polite" aria-atomic="true">
            {!previewDisplay ? '产品展示资源正在载入，各部件状态会在场景就绪后更新。' :
              `产品展示资源已加载 ${showcaseLoadedCount}/${showcaseParts.length} 项` +
              (showcaseFallbackCount ? `，${showcaseFallbackCount} 项已回退标准模型` : '，没有标准模型回退。') +
              (showcaseUnavailableCount ? `，${showcaseUnavailableCount} 项基础模型不可用或处于旧版模式。` : '')}
            {showcasePreservedParts.length > 0 && ' 当前练习的 CPU、显卡、内存和存储品牌型号保持不变。'}
            {profile.resolved !== 'cinematic' && ' 当前画质档保持不变，主板使用常规候选材质。'}
          </p>}
          {realPcPreviewOptions.map(option => {
            const part = isRealPcPreviewPart(option.id) ? option.id : null;
            const namedPart = presetId !== 'standard' && (part === 'cpu' || part === 'gpu' || part === 'memory' || part === 'storage');
            const available = part !== null && option.candidateAvailable && !namedPart;
            const selectedOption = part ? previewSelection[part] : 'standard';
            const display = part ? previewDisplay?.[part] : undefined;
            return <fieldset key={option.id}>
              <legend>{option.label}</legend>
              <button type="button" aria-pressed={selectedOption === 'standard'} disabled={!part || namedPart}
                onClick={() => { if (part && selectedOption !== 'standard') { setModelReadyForProfile(null); selectPreview(part, 'standard'); } }}>标准</button>
              <button type="button" aria-pressed={selectedOption === 'candidate'} disabled={!available}
                onClick={() => { if (part && available && selectedOption !== 'candidate') { setModelReadyForProfile(null); selectPreview(part, 'candidate'); } }}>{part === 'motherboard' ? 'VRM 候选' : part === 'psu' ? '后板 V2' : part === 'cooler' ? '结构 V2' : part === 'case' ? '前脸 V4' : part === 'sidePanel' ? '金属玻璃 V3' : '候选'}</button>
              {(part === 'motherboard' || part === 'psu' || part === 'cooler' || part === 'case' || part === 'sidePanel') && <button type="button" aria-pressed={selectedOption === 'pbr'} disabled={!previewAvailable}
                onClick={() => { if (selectedOption !== 'pbr') { setModelReadyForProfile(null); selectPreview(part, 'pbr'); } }}>{part === 'psu' ? 'PBR V1' : 'PBR'}</button>}
              <small>{namedPart && display === 'candidate' ? '品牌型号外观已加载' :
                namedPart && !display ? '品牌型号正在载入' :
                display === 'standard-fallback' ? (selectedOption === 'pbr' ? 'PBR 加载失败 · 已回退标准' : namedPart ? '型号外观加载失败 · 已回退标准' : '候选失败 · 已回退标准') :
                  display === 'legacy' ? (namedPart ? '品牌型号路径回退 · 基础模型' : '基础模型') : display === 'unavailable' ? '模型不可用' :
                  display === 'pbr' ? 'PBR 已加载' :
                  display === 'candidate' ? '候选已加载' : display === 'standard' ? '标准已加载' :
                    !available ? '仅标准 · 候选待接入' : selectedOption === 'pbr' ? 'PBR 加载中' : '加载中'}</small>
            </fieldset>;
          })}
          <button type="button" disabled={isDefaultPreview} onClick={() => { setModelReadyForProfile(null); resetPreview(); }}>恢复默认预览</button>
        </div>}
        <div className="real-assembly-main">
          <div className="real-assembly-scene-wrap" data-real-pc-model-ready={modelReady && !modelUnavailable ? 'true' : 'false'} data-real-pc-model-state={modelUnavailable ? 'unavailable' : modelReady ? 'drawn' : 'loading'} data-render-profile={profile.resolved} data-render-pixel-ratio-cap={profile.pixelRatioCap} data-render-shadows={profile.shadows ? 'true' : 'false'} data-render-antialias={profile.antialias ? 'true' : 'false'}>
            <Canvas key={profile.resolved} frameloop="demand" shadows={profile.shadows ? 'percentage' : false} camera={{ position: DEFAULT_CAMERA_POSITION, fov: 36, near: 0.1, far: 50 }} dpr={[0.5, profile.pixelRatioCap]} gl={{ antialias: profile.antialias, alpha: false, powerPreference: isPerformance ? 'low-power' : 'high-performance', toneMapping: NeutralToneMapping, toneMappingExposure: 1 }}>
              <RenderQualityMonitor onDemand />
              <AdaptiveWorkshopResolution pixelRatioCap={profile.pixelRatioCap} interactionScale={profile.resolved === 'performance' ? 0.5 : profile.resolved === 'balanced' ? 0.68 : 0.78} />
              <color attach="background" args={['#282b30']} />
              <StudioEnvironment variant="workshop-product" />
              <hemisphereLight args={['#f2f3f6', '#716d66', isPerformance ? 1.05 : 0.48]} />
              <directionalLight position={[-3.5, 6, 4.0]} intensity={isPerformance ? 2.5 : 2.25} color="#fffbf5"
                castShadow={profile.shadows} shadow-mapSize-width={shadowSize} shadow-mapSize-height={shadowSize}
                shadow-camera-left={-3.6} shadow-camera-right={3.6} shadow-camera-top={3.6} shadow-camera-bottom={-3.6}
                shadow-camera-near={0.5} shadow-camera-far={16} shadow-bias={-0.00015}
                shadow-normalBias={0.025} shadow-intensity={0.65} />
              <directionalLight position={WORKSHOP_FILL_POSITIONS[viewRequest.view]} intensity={viewRequest.view === 'perspective' ? 0.75 : 1.05} color="#f3f5fa" />
              {!isPerformance && <directionalLight position={[3.8, 4.8, -4.2]} intensity={1.0} color="#f5f6f8" />}
              <WorkshopCamera reducedMotion={reducedMotion} viewRequest={viewRequest} focusPart={focusPart} cameraCommand={focusPart ? cameraCommand : null} progress={previewProgress} selected={workshop.selected} />
              <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.04, 0]} receiveShadow={profile.shadows}>
                <planeGeometry args={[20, 20]} />
                <meshStandardMaterial color="#37393d" roughness={0.92} metalness={0} />
              </mesh>
              <WorkshopContactShadow hasShadowMap={profile.shadows} />
              <group name="grounded-atx-assembly" position={[0, REAL_PC_MODEL_GROUND_OFFSET, 0]}>
                <RealPcAssetBoundary key={resourceKey + ':' + presetId} fallback={null}>
                  {renderModel(modelProps)}
                  <ModelReadyObserver onReady={markModelReady} />
                </RealPcAssetBoundary>
                <AssemblyPartMarker partId={selected} conflict={Boolean(manualBlocker && !activePart)} moving={activePart === selected} />
              </group>
            </Canvas>
            {!modelReady && !modelUnavailable && <div className="real-assembly-model-loading" role="status">正在装入完整 ATX 机箱模型…</div>}
            {modelUnavailable && <div className="real-assembly-model-unavailable" role="status">3D 模型暂不可用。请使用画布重试按钮，或关闭后重新打开工坊。</div>}
            <div className="real-assembly-view-presets" role="group" aria-label="机箱视角">
              <button type="button" data-view-preset="front" onClick={() => requestView('front')}>前端</button>
              <button type="button" data-view-preset="rear" onClick={() => requestView('rear')}>后端</button>
              <button type="button" data-view-preset="cables" onClick={() => requestView('cables')}>背线侧</button>
            </div>
            {selected && guidance && <div className={`real-assembly-scene-state${manualBlocker && !activePart ? ' is-blocked' : ''}`} role="status" aria-live="polite" aria-atomic="true">
              <strong>{getRealPcPartLabel(selected)} · {activePart === selected
                ? `${workshop.playing ? '正在' : '暂停'}${direction === 'install' ? '装入' : '拆出'}`
                : selectedProgress >= 0.999 ? '已安装' : selectedProgress <= 0.001 ? '在托盘' : '移动中'}</strong>
              {(selected === 'memory' || selected === 'gpu') && selectedProgress < 0.999 &&
                <span>青色准星指向模型落位中心，不代表插槽边界尺寸。</span>}
              <span>{manualBlocker && !activePart ? manualBlocker : selected === 'powerCabling'
                ? '沿背线侧查看供电线束。'
                : activePart === selected ? `${guidance.pathHint ?? '角标跟随零件移动。'}`
                  : `${guidance.interfaceLabel} · ${guidance.pathHint ?? '角标标示选中位置。'}`}</span>
            </div>}
            <button className="real-assembly-focus-selected" type="button" data-action="focus-selected"
              aria-pressed={Boolean(focusPart)} disabled={!focusPart && (!selected || !modelReady || Boolean(activePart) || workshop.mode === 'auto')}
              onClick={() => {
                setCameraCommand(null);
                setFocusRequest((current) => ({ part: focusPart ? null : selected, revision: current.revision + 1 }));
              }}>
              {focusPart ? '返回整机视角' : '聚焦选中件'}
            </button>
            {focusPart && <div className="real-assembly-inspection-controls" role="group" aria-label="近看视角控制">
              {([['left', '向左旋转'], ['right', '向右旋转'], ['in', '放大'], ['out', '缩小']] as const).map(([command, label]) =>
                <button key={command} type="button" onClick={() => setCameraCommand((current) => ({ command, revision: (current?.revision ?? 0) + 1 }))}>{label}</button>)}
            </div>}
            <button className="real-assembly-scene-hint-toggle" type="button" aria-expanded={showFocusedGuidance}
              onClick={() => setShowFocusedGuidance((visible) => !visible)}>
              {showFocusedGuidance ? '隐藏操作提示' : '操作提示'}
            </button>
            {showFocusedGuidance && <div className="real-assembly-scene-hint" role="status">
              {selected && guidance ? <>
                <strong>{guidance.interfaceLabel} · {activePart === selected ? (workshop.playing ? '移动中' : '暂停') : selectedProgress >= 0.999 ? '已安装' : '在托盘'}</strong>
                <span>{guidance[direction]}</span>
                {guidance.pathHint && <span>{guidance.pathHint}</span>}
              </> : '鼠标拖动旋转 · 滚轮缩放 · 点击零件选择'}
            </div>}
            <button className="real-assembly-view-reset" type="button" data-action="reset-view" onClick={() => requestView('perspective')}>重置视角</button>
          </div>

          <aside className="real-assembly-console" aria-label="拆装操作台">
            <RealAssemblyChallengeCard part="memory" progress={makeChallengeProgress('memory')} />
            <RealAssemblyChallengeCard part="gpu" progress={makeChallengeProgress('gpu')} />
            <div className={`real-assembly-power ${workshop.externalPowerDisconnected ? 'is-disconnected' : 'is-connected'}`}>
              <span><i />{workshop.externalPowerDisconnected ? '已断电 · 可安全拆装' : '外接电源已连接 · 拆装锁定'}</span>
              {workshop.externalPowerDisconnected
                ? <button type="button" data-action="reconnect-power" onClick={() => update(reconnectRealPcExternalPower)} disabled={!allInstalled || Boolean(activePart) || Boolean(alignmentPreview)}>接通电源</button>
                : <button type="button" data-action="disconnect-power" onClick={() => update(disconnectRealPcExternalPower)} disabled={Boolean(activePart)}>关机并拔线</button>}
            </div>

            <div className="real-assembly-auto-actions">
              <button type="button" data-action="auto-remove" onClick={() => { setAlignmentPreview(null); setCpuPracticeOpen(false); update((state) => startRealPcAutoplay(state, 'remove', getMotionDuration(reducedMotion))); }} disabled={Boolean(alignmentPreview) || challengeActive || allRemoved || Boolean(activePart)}>一键拆机 <span>{challengeActive ? '挑战期间使用手动拆装' : '反向依赖顺序'}</span></button>
              <button type="button" data-action="auto-install" onClick={() => { setAlignmentPreview(null); setCpuPracticeOpen(false); update((state) => startRealPcAutoplay(state, 'install', getMotionDuration(reducedMotion))); }} disabled={Boolean(alignmentPreview) || challengeActive || allInstalled || Boolean(activePart)}>一键装机 <span>{challengeActive ? '挑战期间使用手动拆装' : '按安装顺序'}</span></button>
            </div>

            <div className="real-assembly-playback" aria-label="自动流程控制">
              {workshop.playing
                ? <button type="button" data-action="pause" onClick={() => update(pauseRealPcWorkshop)}>暂停</button>
                : <button type="button" data-action="resume" onClick={() => update(resumeRealPcWorkshop)} disabled={!activePart}>继续当前件</button>}
              <button type="button" data-action="takeover" onClick={() => update(takeOverRealPcWorkshop)} disabled={workshop.mode !== 'auto' || !activePart}>接管操作</button>
              <button type="button" data-action="reverse" onClick={() => update((state) => reverseActiveRealPcAction(state, getMotionDuration(reducedMotion)))} disabled={!activePart}>反向当前件</button>
              <button type="button" data-action="undo" onClick={() => update((state) => undoRealPcWorkshop(state, getMotionDuration(reducedMotion)))} disabled={Boolean(alignmentPreview) || workshop.history.length <= (challengeStart?.historyIndex ?? 0) || Boolean(activePart) || (challengeActive && !workshop.externalPowerDisconnected)}>撤销一步</button>
              <button type="button" data-action="reset" onClick={() => { setAlignmentPreview(null); setChallengeStart(null); setCpuPracticeOpen(false); setWorkshop(resetRealPcWorkshop()); requestView('perspective'); }}>复位</button>
            </div>

            <div className="real-assembly-parts" role="group" aria-label="选择一个零件">
              {REAL_PC_PART_IDS.map((partId) => {
                const progress = workshop.progress[partId];
                const label = getRealPcPartLabel(partId);
                const status = activePart === partId
                  ? `移动 ${Math.round(progress * 100)}%`
                  : progress >= 0.999 ? '已安装' : progress <= 0.001 ? '在托盘' : `移动 ${Math.round(progress * 100)}%`;
                return (
                  <button type="button" key={partId} data-part-id={partId} aria-label={`${label}，${status}`} className={`${selected === partId ? 'is-selected ' : ''}${activePart === partId ? 'is-moving' : ''}`} aria-pressed={selected === partId} onClick={() => selectWorkshopPart(partId)}>
                    <span>{label}</span><small>{status}</small>
                  </button>
                );
              })}
            </div>

            {selected === 'cpu' && (cpuPracticeOpen
              ? <CpuSocketPractice direction={cpuPracticeDirection}
                  canAct={canRunCpuPracticeAction} blocker={manualBlocker} active={activePart === 'cpu'} progress={workshop.progress.cpu}
                  onStart={() => update((state) => startRealPcManualAction(state, cpuPracticeDirection, getMotionDuration(reducedMotion)))}
                  onRestart={() => setCpuPracticeDirection(workshop.progress.cpu >= 0.999 ? 'remove' : 'install')}
                  onClose={() => setCpuPracticeOpen(false)} />
              : <button className="real-assembly-cpu-practice-open" type="button" onClick={() => {
                setCpuPracticeDirection(workshop.activeAction?.partId === 'cpu'
                  ? workshop.activeAction.direction : workshop.progress.cpu >= 0.999 ? 'remove' : 'install');
                setCpuPracticeOpen(true);
              }}>打开 CPU 插座分步练习</button>)}

            <div className="real-assembly-manual-actions">
              <strong>{selected
                ? `${activePart === selected ? (workshop.playing ? '正在' : '已暂停 · ') : '当前步骤 · '}${direction === 'install' ? '装入' : '拆下'}${getRealPcPartLabel(selected)}`
                : '从机箱或零件托盘选择部件'}</strong>
              {guidance && (
                <p className="real-assembly-step">
                  <span>{guidance.interfaceLabel}</span>
                  {guidance[direction]}
                </p>
              )}
              {selected && manualBlocker && <p className="real-assembly-prerequisite">{manualBlocker}</p>}
              {(selected === 'memory' || selected === 'gpu') && (
                <section className="real-assembly-alignment-preview" aria-label="显卡与内存路径预演">
                  {!alignmentPreview ? <button type="button" data-action="alignment-preview" onClick={beginAlignmentPreview}
                    disabled={!canPreviewAlignment}>
                    拖动预演{getRealPcPartLabel(selected)}路径
                  </button> : <>
                    <label htmlFor="real-assembly-alignment-range">
                      临时路径位置 · {alignmentPreview.value <= 0.001 ? '托盘' : alignmentPreview.value >= 0.999 ? '安装点' : `${Math.round(alignmentPreview.value * 100)}%`}
                    </label>
                    <input id="real-assembly-alignment-range" data-action="alignment-preview-range" type="range"
                      min="0" max="1" step="0.01" value={alignmentPreview.value}
                      aria-label={`${getRealPcPartLabel(alignmentPreview.part)}临时路径位置`}
                      onChange={(event) => {
                        const value = Number(event.currentTarget.value);
                        setAlignmentPreview((current) => current ? { ...current, value } : current);
                      }} />
                    <p>鼠标拖动或用方向键预演。滑块位置不会写入拆装状态，正式执行会从原位置完整拆装，并走断电与依赖检查。</p>
                    <div>
                      <button type="button" data-action="alignment-preview-cancel" onClick={() => setAlignmentPreview(null)}>取消预演</button>
                      <button type="button" data-action="alignment-preview-commit" onClick={commitAlignmentPreview}
                        disabled={!workshop.externalPowerDisconnected || actionCheck?.allowed !== true}>
                        正式{alignmentPreview.direction === 'install' ? '装入' : '拆下'}{getRealPcPartLabel(alignmentPreview.part)}
                      </button>
                    </div>
                  </>}
                </section>
              )}
              {availablePrerequisites.length > 0 && (
                <section className="real-assembly-prerequisite-picker" aria-label="可先操作的零件">
                  <span>可先{direction === 'install' ? '装入' : '拆下'} · 选择后在机箱中定位</span>
                  <div>
                    {availablePrerequisites.map((partId) => (
                      <button type="button" key={partId} data-prerequisite-part={partId}
                        onClick={() => locatePrerequisite(partId)}>
                        定位{getRealPcPartLabel(partId)}
                      </button>
                    ))}
                  </div>
                </section>
              )}
              <div>
                <button type="button" data-action="manual-install" onClick={() => update((state) => startRealPcManualAction(state, 'install', getMotionDuration(reducedMotion)))} disabled={Boolean(alignmentPreview) || !selected || workshop.mode === 'auto' || Boolean(activePart) || !workshop.externalPowerDisconnected || selected === 'cpu' && cpuPracticeOpen}>逐件装入</button>
                <button type="button" data-action="manual-remove" onClick={() => update((state) => startRealPcManualAction(state, 'remove', getMotionDuration(reducedMotion)))} disabled={Boolean(alignmentPreview) || !selected || workshop.mode === 'auto' || Boolean(activePart) || !workshop.externalPowerDisconnected || selected === 'cpu' && cpuPracticeOpen}>逐件拆下</button>
              </div>
              {guidance && (
                <details className="real-assembly-guidance">
                  <summary>看操作原因</summary>
                  <p>{guidance.reason}</p>
                  <small>装拆顺序按本工坊样板。实物接口和扣具以设备说明为准。</small>
                </details>
              )}
            </div>
          </aside>
        </div>

        <footer className="real-assembly-footer" data-workshop-progress={allInstalled ? 'installed' : allRemoved ? 'removed' : 'partial'}>
          <span role="status" aria-live="polite">{workshop.message}</span>
          <span>{allInstalled ? '整机装好' : allRemoved ? '机箱已拆空' : `${settledInstalledCount}/10 件就位`}</span>
          <span>{reducedMotion ? '减少动态效果：低动效' : '练习状态仅保留在当前窗口'}</span>
        </footer>
      </section>
    </div>
  );
}
