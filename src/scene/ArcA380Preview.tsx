import { useEffect, useState } from 'react';
import { useThree } from '@react-three/fiber';
import { Box3, Group, Vector3, type Mesh, type Texture } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GameCanvas } from './GameCanvas';

function release(root: Group) {
  const released = new Set<object>();
  const dispose = (item: { dispose: () => void }) => {
    if (!released.has(item)) { released.add(item); item.dispose(); }
  };
  root.traverse(object => {
    const mesh = object as Mesh;
    if (!mesh.isMesh) return;
    dispose(mesh.geometry);
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      for (const value of Object.values(material)) {
        if (value && typeof value === 'object' && (value as Texture).isTexture) dispose(value as Texture);
      }
      dispose(material);
    }
  });
}

function Orbit() {
  const { camera, gl, invalidate } = useThree();
  useEffect(() => {
    const controls = new OrbitControls(camera, gl.domElement);
    controls.enableDamping = false;
    controls.minDistance = 1.5;
    controls.maxDistance = 7;
    const redraw = () => invalidate();
    controls.addEventListener('change', redraw);
    controls.update();
    return () => { controls.removeEventListener('change', redraw); controls.dispose(); };
  }, [camera, gl, invalidate]);
  return null;
}

export function ArcA380Preview() {
  const [model, setModel] = useState<Group | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let owned: Group | undefined;
    setFailed(false);
    setModel(null);
    void (async () => {
      try {
        const url = `${import.meta.env.BASE_URL}models/arc-a380-preview/gpu.glb`;
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) throw new Error('模型不可用');
        const asset = await new GLTFLoader().parseAsync(await response.arrayBuffer(), '');
        if (controller.signal.aborted) { release(asset.scene); return; }
        owned = asset.scene;
        const bounds = new Box3().setFromObject(owned);
        const center = bounds.getCenter(new Vector3());
        const size = bounds.getSize(new Vector3());
        const frame = new Group();
        owned.position.sub(center);
        frame.add(owned);
        frame.scale.setScalar(2.2 / Math.max(size.x, size.y, size.z, 0.001));
        setModel(frame);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    })();
    return () => { controller.abort(); if (owned) release(owned); };
  }, [attempt]);
  return <div>
    <p>单风扇结构候选 · 独立观察样件。风罩与接口细节为近似设计，装配舱仍使用标准模型。</p>
    {failed ? <p role="status">候选资源不可用，请继续使用标准装配视图。 <button type="button" onClick={() => setAttempt(n => n + 1)}>重试</button></p>
      : !model ? <p role="status">正在加载候选模型…</p>
      : <div style={{ height: 300 }}>
        <GameCanvas frameloop="demand" camera={{ position: [3, 2, 3], fov: 38 }}>
          <color attach="background" args={['#10212b']} />
          <ambientLight intensity={1.5} />
          <directionalLight position={[3, 5, 4]} intensity={3} />
          <directionalLight position={[-3, 2, -4]} intensity={2} />
          <primitive object={model} />
          <Orbit />
        </GameCanvas>
      </div>}
    <small>拖动旋转，滚轮缩放。</small>
  </div>;
}

export function ArcA380Candidate() {
  const [open, setOpen] = useState(false);
  return <details onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>近看 A380 单风扇候选</summary>
    {open && <ArcA380Preview />}
  </details>;
}
