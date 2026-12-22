import { useEffect, useMemo, useState } from 'react';
import { Box3, Vector3, type Group, type Mesh, type Texture } from 'three';
import type { ThreeEvent } from '@react-three/fiber';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { boardGroupFor, type BoardGroupId } from './atlas-board-groups';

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

export function AtlasNamedHardwareModel({ path, onStatus, boardSelection, onBoardPick }: {
  path: string;
  onStatus: (status: AtlasModelStatus) => void;
  boardSelection?: BoardGroupId | null;
  onBoardPick?: (id: BoardGroupId) => void;
}) {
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
      {highlight && <box3Helper args={[highlight, 0x52e0c4]} />}
    </group>
  </group>;
}
