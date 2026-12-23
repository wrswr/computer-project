import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Box3, Quaternion, Vector3, type Group, type Mesh, type Object3D, type Texture } from 'three';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { boardGroupFor, type BoardGroupId } from './atlas-board-groups';
import type { AtlasCpuFit, CpuFitStage } from './atlas-cpu-fit';

export type AtlasModelStatus = 'loading' | 'ready' | 'failed';

// Each request owns its parsed scene. Shared loader caches are left untouched.
function releaseModel(root: Group) {
  const released = new Set<object>();
  const release = (resource: { dispose: () => void }) => {
    if (!released.has(resource)) { released.add(resource); resource.dispose(); }
  };
  root.traverse(object => {
    const mesh = object as Mesh;
    if (!mesh.isMesh) return;
    release(mesh.geometry);
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      for (const value of Object.values(material)) {
        if (value && typeof value === 'object' && (value as Texture).isTexture) release(value as Texture);
      }
      release(material);
    }
  });
}

function useAtlasModel(path: string, onStatus: (status: AtlasModelStatus) => void) {
  const [model, setModel] = useState<{ root: Group; center: Vector3; scale: number } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    let owned: Group | undefined;
    const timeout = window.setTimeout(() => {
      controller.abort();
      onStatus('failed');
    }, 25_000);
    onStatus('loading');
    void (async () => {
      try {
        const response = await fetch(import.meta.env.BASE_URL + path, { signal: controller.signal });
        if (!response.ok) throw new Error('模型不可用');
        const gltf = await new GLTFLoader().parseAsync(await response.arrayBuffer(), '');
        if (controller.signal.aborted) { releaseModel(gltf.scene); return; }
        owned = gltf.scene;
        const bounds = new Box3().setFromObject(owned);
        const size = bounds.getSize(new Vector3());
        const center = bounds.getCenter(new Vector3());
        const extent = Math.max(size.x, size.y, size.z);
        if (!Number.isFinite(extent) || extent <= 0) throw new Error('模型范围无效');
        setModel({ root: owned, center, scale: 2.7 / extent });
        onStatus('ready');
      } catch {
        if (owned) { releaseModel(owned); owned = undefined; }
        if (!controller.signal.aborted) onStatus('failed');
      } finally { window.clearTimeout(timeout); }
    })();
    return () => {
      controller.abort();
      window.clearTimeout(timeout);
      if (owned) releaseModel(owned);
    };
  }, [path, onStatus]);
  return model;
}

export type AtlasCpuFitPreview = {
  fit: AtlasCpuFit;
  stage: CpuFitStage;
  attempt: number;
  onStatus: (status: AtlasModelStatus) => void;
  onResetAtPark?: () => void;
};

function CpuFitModel({ fit, stage, onStatus, onResetAtPark }: AtlasCpuFitPreview) {
  const model = useAtlasModel(fit.cpuPath, onStatus);
  const invalidate = useThree(state => state.invalidate);
  const pose = useRef<Group>(null);
  const motion = useRef<{ from: Vector3; to: Vector3; startedAt: number; reset: boolean } | null>(null);
  const onResetAtParkRef = useRef(onResetAtPark);
  const reducedMotion = useRef(false);
  onResetAtParkRef.current = onResetAtPark;

  useLayoutEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => {
      reducedMotion.current = preference.matches;
      if (preference.matches && pose.current && motion.current) {
        pose.current.position.copy(motion.current.to);
        const completedReset = motion.current.reset;
        motion.current = null;
        invalidate();
        if (completedReset) onResetAtParkRef.current?.();
      }
    };
    sync();
    preference.addEventListener('change', sync);
    return () => preference.removeEventListener('change', sync);
  }, [invalidate]);

  useLayoutEffect(() => {
    if (!model || !pose.current) return;
    const group = pose.current;
    group.quaternion.fromArray(fit.cpuQuaternionXYZW).normalize();
    group.scale.setScalar(fit.cpuScale);
    let targetPosition: number[];
    if (fit.workflow === 'guided-retention') {
      targetPosition = stage === 'parked' || stage === 'lever-open' || stage === 'frame-open' || stage === 'resetting'
        ? fit.cpuParkPosition
        : stage === 'aligned' ? fit.cpuHoverPosition : fit.cpuDemoStopPosition;
    } else targetPosition = stage === 'lowered' ? fit.demoStopPosition : fit.hoverPosition;
    const target = new Vector3().fromArray(targetPosition);
    const animate = fit.workflow === 'guided-retention'
      ? stage === 'aligned' || stage === 'lowered' || stage === 'resetting'
      : stage === 'lowered';
    if (animate && !reducedMotion.current) {
      const from = group.position.clone();
      // A freshly loaded model begins at Park, even when the selected stage is later.
      if (from.lengthSq() < 1e-12) {
        if (fit.workflow === 'guided-retention') from.fromArray(fit.cpuParkPosition);
        else from.fromArray(fit.hoverPosition);
      }
      group.position.copy(from);
      motion.current = { from, to: target, startedAt: performance.now(), reset: stage === 'resetting' };
    } else {
      group.position.copy(target);
      motion.current = null;
      if (stage === 'resetting') onResetAtParkRef.current?.();
    }
    invalidate();
  }, [fit, invalidate, model, stage]);

  useFrame(() => {
    if (!motion.current || !pose.current) return;
    const { from, to, startedAt } = motion.current;
    const progress = Math.min(1, (performance.now() - startedAt) / 360);
    pose.current.position.lerpVectors(from, to, progress * (2 - progress));
    if (progress < 1) invalidate();
    else {
      const completedReset = motion.current.reset;
      motion.current = null;
      if (completedReset) onResetAtParkRef.current?.();
    }
  });

  if (!model) return null;
  return <group ref={pose} visible={fit.workflow === 'guided-retention' || stage !== 'selected'}>
    <primitive object={model.root} />
  </group>;
}

function RetentionPose({ root, fit, stage }: { root: Group; fit: AtlasCpuFit; stage: CpuFitStage }) {
  const invalidate = useThree(state => state.invalidate);
  const reducedMotion = useRef(false);
  const motion = useRef<{ parts: Array<{ node: Object3D; from: Quaternion; to: Quaternion; delay: number }>; startedAt: number } | null>(null);
  useLayoutEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => {
      reducedMotion.current = preference.matches;
      if (preference.matches && motion.current) {
        for (const part of motion.current.parts) part.node.quaternion.copy(part.to);
        motion.current = null;
        invalidate();
      }
    };
    sync();
    preference.addEventListener('change', sync);
    return () => preference.removeEventListener('change', sync);
  }, [invalidate]);
  useLayoutEffect(() => {
    if (fit.workflow !== 'guided-retention') return;
    // Keep the mechanism in its current pose while the CPU returns to Park.
    if (stage === 'resetting') { motion.current = null; return; }
    const retentionFit = fit;
    const parts = retentionFit.movingNodes.flatMap(spec => {
      const node = root.getObjectByName(spec.name);
      if (!node) return [];
      const lever = spec.name.endsWith('release-lever-pivot');
      const open = lever
        ? stage !== 'parked'
        : stage === 'frame-open' || stage === 'aligned' || stage === 'lowered';
      const delay = stage === 'parked' && lever && node.quaternion.angleTo(new Quaternion()) > 0.01 ? 260 : 0;
      return [{ node, from: node.quaternion.clone(), to: new Quaternion().setFromAxisAngle(new Vector3().fromArray(spec.axis), open ? spec.openRadians : 0), delay }];
    });
    if (parts.length !== retentionFit.movingNodes.length || reducedMotion.current) {
      for (const part of parts) part.node.quaternion.copy(part.to);
      motion.current = null;
      invalidate();
    } else {
      motion.current = { parts, startedAt: performance.now() };
      invalidate();
    }
  }, [fit, invalidate, root, stage]);
  useFrame(() => {
    if (!motion.current) return;
    const elapsed = performance.now() - motion.current.startedAt;
    let complete = true;
    for (const part of motion.current.parts) {
      const progress = Math.max(0, Math.min(1, (elapsed - part.delay) / 260));
      part.node.quaternion.slerpQuaternions(part.from, part.to, progress * (2 - progress));
      if (progress < 1) complete = false;
    }
    if (complete) motion.current = null;
    else invalidate();
  });
  return null;
}

export function AtlasNamedHardwareModel({ path, initialQuaternion, onStatus, boardSelection, onBoardPick, cpuFit, coinCellStage, gpuSelection, onGpuPartPick, powerConnectorSelection, onPowerConnectorPick }: {
  path: string;
  initialQuaternion?: [number, number, number, number];
  onStatus: (status: AtlasModelStatus) => void;
  boardSelection?: BoardGroupId | null;
  onBoardPick?: (id: BoardGroupId) => void;
  cpuFit?: AtlasCpuFitPreview;
  coinCellStage?: 'seated' | 'lifted';
  gpuSelection?: 'core' | 'vram' | null;
  onGpuPartPick?: (selection: 'core' | 'vram') => void;
  powerConnectorSelection?: 'atx24' | 'eps8' | 'pcie6plus2' | '12v2x6' | null;
  onPowerConnectorPick?: (selection: 'atx24' | 'eps8' | 'pcie6plus2' | '12v2x6') => void;
}) {
  const model = useAtlasModel(path, onStatus);
  const invalidate = useThree(state => state.invalidate);
  const fitSocketExists = Boolean(cpuFit && model?.root.getObjectByName(cpuFit.fit.socketNodeName));
  const onCpuStatus = cpuFit?.onStatus;
  const cpuAttempt = cpuFit?.attempt;
  useEffect(() => {
    if (model && onCpuStatus && !fitSocketExists) onCpuStatus('failed');
  }, [cpuAttempt, fitSocketExists, model, onCpuStatus]);
  useEffect(() => {
    if (!model || !coinCellStage) return;
    const batteryPieces: Object3D[] = [];
    model.root.traverse(object => {
      if (object.name === 'cr2032-negative-can' || object.name === 'cr2032-positive-cap' || object.name === 'cr2032-insulating-gasket')
        batteryPieces.push(object);
    });
    const seatedPositions = batteryPieces.map(object => object.position.clone());
    const liftOffset = new Vector3(0.012, 0.009, 0);
    batteryPieces.forEach((object, index) => {
      object.position.copy(seatedPositions[index]);
      if (coinCellStage === 'lifted') object.position.add(liftOffset);
    });
    invalidate();
    return () => {
      batteryPieces.forEach((object, index) => object.position.copy(seatedPositions[index]));
      invalidate();
    };
  }, [coinCellStage, invalidate, model]);
  const highlight = useMemo(() => {
    if (!model || (!boardSelection && !gpuSelection && !powerConnectorSelection)) return null;
    model.root.updateWorldMatrix(true, true);
    const inverse = model.root.matrixWorld.clone().invert();
    const bounds = new Box3();
    model.root.traverse(object => {
      if (boardSelection && (object as Mesh).isMesh && boardGroupFor(object) === boardSelection)
        bounds.union(new Box3().setFromObject(object));
      if (gpuSelection && (object as Mesh).isMesh &&
          (gpuSelection === 'core' ? object.name.startsWith('gpu-core-') : object.name.startsWith('gpu-vram-')))
        bounds.union(new Box3().setFromObject(object));
      if (powerConnectorSelection && (object as Mesh).isMesh &&
          object.name.startsWith('power-' + powerConnectorSelection + '-'))
        bounds.union(new Box3().setFromObject(object));
    });
    return bounds.isEmpty() ? null : bounds.applyMatrix4(inverse).expandByScalar(0.0005);
  }, [model, boardSelection, gpuSelection, powerConnectorSelection]);
  function pick(event: ThreeEvent<PointerEvent>) {
    if (onBoardPick) {
      const id = boardGroupFor(event.object);
      if (id) { event.stopPropagation(); onBoardPick(id); return; }
    }
    if (onGpuPartPick) {
      let object: Object3D | null = event.object;
      while (object) {
        if (object.name.startsWith('gpu-core-')) { event.stopPropagation(); onGpuPartPick('core'); return; }
        if (object.name.startsWith('gpu-vram-')) { event.stopPropagation(); onGpuPartPick('vram'); return; }
        object = object.parent;
      }
    }
    if (onPowerConnectorPick) {
      let object: Object3D | null = event.object;
      while (object) {
        const match = /^power-(atx24|eps8|pcie6plus2|12v2x6)-/.exec(object.name);
        if (match) {
          event.stopPropagation();
          onPowerConnectorPick(match[1] as 'atx24' | 'eps8' | 'pcie6plus2' | '12v2x6');
          return;
        }
        object = object.parent;
      }
    }
  }
  if (!model) return null;
  // Preserve the exported glTF axes and proportions. The orbit target is
  // the same center used by the generic atlas scene.
  return <group position={[0, 1.56, 0]} scale={model.scale} quaternion={initialQuaternion} dispose={null}>
    <group position={[-model.center.x, -model.center.y, -model.center.z]}>
      <primitive object={model.root} onPointerDown={onBoardPick || onGpuPartPick || onPowerConnectorPick ? pick : undefined} />
      {cpuFit && fitSocketExists && <CpuFitModel key={cpuFit.fit.cpuId + ':' + cpuFit.attempt} {...cpuFit} />}
      {cpuFit?.fit.workflow === 'guided-retention' && <RetentionPose root={model.root} fit={cpuFit.fit} stage={cpuFit.stage} />}
      {highlight && <box3Helper args={[highlight, 0x52e0c4]} />}
    </group>
  </group>;
}
