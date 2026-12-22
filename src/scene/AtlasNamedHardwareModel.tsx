import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Box3, Vector3, type Group, type Mesh, type Texture } from 'three';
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
};

function CpuFitModel({ fit, stage, onStatus }: AtlasCpuFitPreview) {
  const model = useAtlasModel(fit.cpuPath, onStatus);
  const invalidate = useThree(state => state.invalidate);
  const pose = useRef<Group>(null);
  const motion = useRef<{ from: Vector3; to: Vector3; startedAt: number } | null>(null);
  const reducedMotion = useRef(false);

  useLayoutEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => {
      reducedMotion.current = preference.matches;
      if (preference.matches && pose.current && motion.current) {
        pose.current.position.copy(motion.current.to);
        motion.current = null;
        invalidate();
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
    const target = new Vector3().fromArray(stage === 'lowered' ? fit.demoStopPosition : fit.hoverPosition);
    // Every descent starts on the same authored vertical path.
    if (stage === 'lowered' && !reducedMotion.current) {
      const from = new Vector3().fromArray(fit.hoverPosition);
      group.position.copy(from);
      motion.current = { from, to: target, startedAt: performance.now() };
    } else {
      group.position.copy(target);
      motion.current = null;
    }
    invalidate();
  }, [fit, invalidate, model, stage]);

  useFrame(() => {
    if (!motion.current || !pose.current) return;
    const { from, to, startedAt } = motion.current;
    const progress = Math.min(1, (performance.now() - startedAt) / 360);
    pose.current.position.lerpVectors(from, to, progress * (2 - progress));
    if (progress < 1) invalidate();
    else motion.current = null;
  });

  if (!model) return null;
  return <group ref={pose} visible={stage !== 'selected'}>
    <primitive object={model.root} />
  </group>;
}

export function AtlasNamedHardwareModel({ path, onStatus, boardSelection, onBoardPick, cpuFit }: {
  path: string;
  onStatus: (status: AtlasModelStatus) => void;
  boardSelection?: BoardGroupId | null;
  onBoardPick?: (id: BoardGroupId) => void;
  cpuFit?: AtlasCpuFitPreview;
}) {
  const model = useAtlasModel(path, onStatus);
  const fitSocketExists = Boolean(cpuFit && model?.root.getObjectByName(cpuFit.fit.socketNodeName));
  const onCpuStatus = cpuFit?.onStatus;
  const cpuAttempt = cpuFit?.attempt;
  useEffect(() => {
    if (model && onCpuStatus && !fitSocketExists) onCpuStatus('failed');
  }, [cpuAttempt, fitSocketExists, model, onCpuStatus]);
  const highlight = useMemo(() => {
    if (!model || !boardSelection) return null;
    model.root.updateWorldMatrix(true, true);
    const inverse = model.root.matrixWorld.clone().invert();
    const bounds = new Box3();
    model.root.traverse(object => {
      if ((object as Mesh).isMesh && boardGroupFor(object) === boardSelection)
        bounds.union(new Box3().setFromObject(object));
    });
    return bounds.isEmpty() ? null : bounds.applyMatrix4(inverse).expandByScalar(0.0005);
  }, [model, boardSelection]);
  function pick(event: ThreeEvent<PointerEvent>) {
    if (!onBoardPick) return;
    const id = boardGroupFor(event.object);
    if (id) { event.stopPropagation(); onBoardPick(id); }
  }
  if (!model) return null;
  // Preserve the exported glTF axes and proportions. The orbit target is
  // the same center used by the generic atlas scene.
  return <group position={[0, 1.56, 0]} scale={model.scale} dispose={null}>
    <group position={[-model.center.x, -model.center.y, -model.center.z]}>
      <primitive object={model.root} onPointerDown={onBoardPick ? pick : undefined} />
      {cpuFit && fitSocketExists && <CpuFitModel key={cpuFit.fit.cpuId + ':' + cpuFit.attempt} {...cpuFit} />}
      {highlight && <box3Helper args={[highlight, 0x52e0c4]} />}
    </group>
  </group>;
}
