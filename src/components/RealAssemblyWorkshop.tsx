import { RealPcAssetBoundary } from '../scene/realPcV42/RealPcAssetBoundary';
import { useFrame, useThree } from '@react-three/fiber';
import { GameCanvas as Canvas } from '../scene/GameCanvas';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RenderQualityMonitor } from '../scene/RenderQualityMonitor';
import { useRenderProfile } from '../scene/render-quality';
import type { Mesh } from 'three';
import {
  REAL_PC_PART_IDS,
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
  type RealPcProgress,
  type RealPcWorkshopState,
} from '../game/real-pc-assembly';
import { REAL_PC_PART_GUIDANCE } from './real-assembly-guidance';
import './RealAssemblyWorkshop.css';

export type RealAssemblyModelProps = {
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
const WORKSHOP_CAMERA_POSITIONS: Record<WorkshopView, [number, number, number]> = {
  perspective: DEFAULT_CAMERA_POSITION,
  front: [6.8, 1.9, 0],
  rear: [-6.8, 1.9, 0],
  cables: [0, 2.1, -6.8],
};

function WorkshopCamera({ reducedMotion, viewRequest, progress, selected }: {
  reducedMotion: boolean;
  viewRequest: { view: WorkshopView; revision: number };
  progress: RealPcProgress;
  selected: RealPcPartId | null;
}) {
  const camera = useThree((state) => state.camera);
  const gl = useThree((state) => state.gl);
  const invalidate = useThree((state) => state.invalidate);
  const controls = useRef<OrbitControls | null>(null);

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
    camera.position.set(...WORKSHOP_CAMERA_POSITIONS[viewRequest.view]);
    if (!controls.current) return;
    controls.current.target.set(...DEFAULT_CAMERA_TARGET);
    controls.current.update();
    invalidate();
  }, [camera, invalidate, viewRequest]);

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
    return () => {
      restoreCallbacks();
    };
  }, [invalidate, onReady, scene]);
  return null;
}

function getMotionDuration(reducedMotion: boolean) {
  return reducedMotion ? 100 : 760;
}

export function RealAssemblyWorkshop({ onClose, renderModel }: RealAssemblyWorkshopProps) {
  const profile = useRenderProfile();
  const [workshop, setWorkshop] = useState<RealPcWorkshopState>(() => createRealPcWorkshopState(true));
  const [reducedMotion, setReducedMotion] = useState(() => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [viewRequest, setViewRequest] = useState<{ view: WorkshopView; revision: number }>({ view: 'perspective', revision: 0 });
  const requestView = (view: WorkshopView) => setViewRequest((current) => ({ view, revision: current.revision + 1 }));
  const [modelReadyForProfile, setModelReadyForProfile] = useState<string | null>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const dialogRef = useRef<HTMLElement | null>(null);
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
        onCloseRef.current();
        return;
      }
      if (event.key === 'Tab') {
        const focusable = dialogRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled), summary, a[href], input:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex="-1"])');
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
  const allInstalled = !activePart && Object.values(workshop.progress).every((progress) => progress >= 0.999);
  const allRemoved = !activePart && Object.values(workshop.progress).every((progress) => progress <= 0.001);
  const settledInstalledCount = REAL_PC_PART_IDS.filter((partId) => partId !== activePart && workshop.progress[partId] >= 0.999).length;
  const modelProps: RealAssemblyModelProps = {
    progress: workshop.progress,
    selected,
    onPick: (id) => {
      if (id === 'case') {
        setWorkshop((current) => ({ ...current, message: '机架为固定结构；选择可移动部件进行拆装。' }));
        return;
      }
      const partId = REAL_PC_PART_IDS.find((candidate) => candidate === id);
      if (partId) setWorkshop((current) => selectRealPcPart(current, partId));
    },
  };

  const update = (operation: (state: RealPcWorkshopState) => RealPcWorkshopState) => {
    setWorkshop((current) => operation(current));
  };
  const modelReady = modelReadyForProfile === profile.resolved;
  const markModelReady = useCallback(() => setModelReadyForProfile(profile.resolved), [profile.resolved]);

  return (
    <div className="real-assembly-backdrop">
      <section ref={dialogRef} className="real-assembly-dialog" role="dialog" aria-modal="true" aria-labelledby="real-assembly-title" data-workshop-only="true" data-real-assembly-dialog>
        <header className="real-assembly-header">
          <div>
            <span className="real-assembly-eyebrow">HARDWARE BAY / HANDS-ON MODE</span>
            <h2 id="real-assembly-title">ATX 拆装工坊</h2>
            <p>在独立练习架上拆装真实比例机箱；本工坊不提交比赛成绩，也不改写战役电脑。</p>
          </div>
          <button type="button" className="real-assembly-close" data-real-workshop-close onClick={onClose} aria-label="关闭拆装工坊">关闭 ×</button>
        </header>

        <div className="real-assembly-main">
          <div className="real-assembly-scene-wrap" data-real-pc-model-ready={modelReady ? 'true' : 'false'} data-real-pc-model-state={modelReady ? 'drawn' : 'loading'} data-render-profile={profile.resolved} data-render-pixel-ratio-cap={profile.pixelRatioCap} data-render-shadows={profile.shadows ? 'true' : 'false'} data-render-antialias={profile.antialias ? 'true' : 'false'}>
            <Canvas key={profile.resolved} frameloop="demand" shadows={profile.shadows ? 'percentage' : false} camera={{ position: DEFAULT_CAMERA_POSITION, fov: 36, near: 0.1, far: 50 }} dpr={[0.5, profile.pixelRatioCap]} gl={{ antialias: profile.antialias, alpha: false, powerPreference: profile.resolved === 'performance' ? 'low-power' : 'high-performance', toneMappingExposure: 1.12 }}>
              <RenderQualityMonitor onDemand />
              <AdaptiveWorkshopResolution pixelRatioCap={profile.pixelRatioCap} interactionScale={profile.resolved === 'performance' ? 0.5 : profile.resolved === 'balanced' ? 0.68 : 0.78} />
              <color attach="background" args={['#10202c']} />
              <hemisphereLight args={['#c7e6ff', '#405565', 2]} />
              <ambientLight intensity={profile.resolved === 'performance' ? 1.15 : 1.35} color="#d8e8f5" />
              <directionalLight position={[-4, 7, 5]} intensity={profile.resolved === 'performance' ? 2.4 : 3.1} color="#ffe6c7" castShadow={profile.shadows} shadow-mapSize-width={1024} shadow-mapSize-height={1024} />
              {(viewRequest.view === 'cables' || viewRequest.view === 'rear' || viewRequest.view === 'front') &&
                <directionalLight position={viewRequest.view === 'cables' ? [1, 4, -6] : viewRequest.view === 'rear' ? [-6, 4, 1] : [6, 4, 1]} intensity={3.2} color="#d8edff" />}
              {profile.resolved !== 'performance' && <directionalLight position={[4, 3.6, 7]} intensity={3.4} color="#d8f0ff" />}
              <pointLight position={[0.1, 1.05, 0.35]} intensity={2.8} color="#e3f1ff" distance={3.2} decay={1.5} />
              {profile.resolved !== 'performance' && <>
                <pointLight position={[2.4, 3.2, 5]} intensity={2} color="#70e6dd" distance={14} />
                <pointLight position={[-4, 3.5, -2.5]} intensity={1.4} color="#789cff" distance={13} />
                <pointLight position={[-0.5, 1.55, 2.2]} intensity={2.8} color="#c8f4ff" distance={6} decay={1.6} />
              </>}
              <WorkshopCamera reducedMotion={reducedMotion} viewRequest={viewRequest} progress={workshop.progress} selected={workshop.selected} />
              <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.04, 0]} receiveShadow>
                <planeGeometry args={[10, 8]} />
                <meshStandardMaterial color="#172a35" roughness={0.86} />
              </mesh>
              <group name="grounded-atx-assembly" position={[0, REAL_PC_MODEL_GROUND_OFFSET, 0]}>
                <RealPcAssetBoundary fallback={null}>
                  {renderModel(modelProps)}
                  <ModelReadyObserver onReady={markModelReady} />
                </RealPcAssetBoundary>
              </group>
            </Canvas>
            {!modelReady && <div className="real-assembly-model-loading" role="status">正在装入完整 ATX 机箱模型…</div>}
            <div className="real-assembly-view-presets" role="group" aria-label="机箱视角">
              <button type="button" data-view-preset="front" onClick={() => requestView('front')}>前端</button>
              <button type="button" data-view-preset="rear" onClick={() => requestView('rear')}>后端</button>
              <button type="button" data-view-preset="cables" onClick={() => requestView('cables')}>背线侧</button>
            </div>
            <div className="real-assembly-scene-hint">拖动旋转 · 滚轮缩放 · 点选机箱或托盘零件</div>
            <button className="real-assembly-view-reset" type="button" data-action="reset-view" onClick={() => requestView('perspective')}>重置视角</button>
          </div>

          <aside className="real-assembly-console" aria-label="拆装操作台">
            <div className={`real-assembly-power ${workshop.externalPowerDisconnected ? 'is-disconnected' : 'is-connected'}`}>
              <span><i />{workshop.externalPowerDisconnected ? '已断电 · 可安全拆装' : '外接电源已连接 · 拆装锁定'}</span>
              {workshop.externalPowerDisconnected
                ? <button type="button" data-action="reconnect-power" onClick={() => update(reconnectRealPcExternalPower)} disabled={!allInstalled || Boolean(activePart)}>接通电源</button>
                : <button type="button" data-action="disconnect-power" onClick={() => update(disconnectRealPcExternalPower)} disabled={Boolean(activePart)}>关机并拔线</button>}
            </div>

            <div className="real-assembly-auto-actions">
              <button type="button" data-action="auto-remove" onClick={() => update((state) => startRealPcAutoplay(state, 'remove', getMotionDuration(reducedMotion)))} disabled={allRemoved || Boolean(activePart)}>一键拆机 <span>反向依赖顺序</span></button>
              <button type="button" data-action="auto-install" onClick={() => update((state) => startRealPcAutoplay(state, 'install', getMotionDuration(reducedMotion)))} disabled={allInstalled || Boolean(activePart)}>一键装机 <span>按安装顺序</span></button>
            </div>

            <div className="real-assembly-playback" aria-label="自动流程控制">
              {workshop.playing
                ? <button type="button" data-action="pause" onClick={() => update(pauseRealPcWorkshop)}>暂停</button>
                : <button type="button" data-action="resume" onClick={() => update(resumeRealPcWorkshop)} disabled={!activePart}>继续当前件</button>}
              <button type="button" data-action="takeover" onClick={() => update(takeOverRealPcWorkshop)} disabled={workshop.mode !== 'auto' || !activePart}>接管操作</button>
              <button type="button" data-action="reverse" onClick={() => update((state) => reverseActiveRealPcAction(state, getMotionDuration(reducedMotion)))} disabled={!activePart}>反向当前件</button>
              <button type="button" data-action="undo" onClick={() => update((state) => undoRealPcWorkshop(state, getMotionDuration(reducedMotion)))} disabled={!workshop.history.length || Boolean(activePart)}>撤销一步</button>
              <button type="button" data-action="reset" onClick={() => { setWorkshop(resetRealPcWorkshop()); requestView('perspective'); }}>复位</button>
            </div>

            <div className="real-assembly-parts" role="group" aria-label="选择一个零件">
              {REAL_PC_PART_IDS.map((partId) => {
                const progress = workshop.progress[partId];
                const label = getRealPcPartLabel(partId);
                const status = activePart === partId
                  ? `移动 ${Math.round(progress * 100)}%`
                  : progress >= 0.999 ? '已安装' : progress <= 0.001 ? '在托盘' : `移动 ${Math.round(progress * 100)}%`;
                return (
                  <button type="button" key={partId} data-part-id={partId} aria-label={`${label}，${status}`} className={`${selected === partId ? 'is-selected ' : ''}${activePart === partId ? 'is-moving' : ''}`} aria-pressed={selected === partId} onClick={() => update((state) => selectRealPcPart(state, partId))}>
                    <span>{label}</span><small>{status}</small>
                  </button>
                );
              })}
            </div>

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
              <div>
                <button type="button" data-action="manual-install" onClick={() => update((state) => startRealPcManualAction(state, 'install', getMotionDuration(reducedMotion)))} disabled={!selected || workshop.mode === 'auto' || Boolean(activePart) || !workshop.externalPowerDisconnected}>逐件装入</button>
                <button type="button" data-action="manual-remove" onClick={() => update((state) => startRealPcManualAction(state, 'remove', getMotionDuration(reducedMotion)))} disabled={!selected || workshop.mode === 'auto' || Boolean(activePart) || !workshop.externalPowerDisconnected}>逐件拆下</button>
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
