import { Suspense, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Canvas, useThree } from '@react-three/fiber';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { ACESFilmicToneMapping, PMREMGenerator } from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RealPcModel, type RealPcPartId } from './RealPcModel';
import './preview.css';

type PreviewCase = {
  id: string;
  label: string;
  values: Partial<Record<RealPcPartId, number>>;
  view: 'glass' | 'cable' | 'detail';
};

const cases: PreviewCase[] = [
  { id: 'assembled', label: '合盖整机', values: {}, view: 'glass' },
  { id: 'open', label: '拆下玻璃侧板', values: { sidePanel: 0 }, view: 'glass' },
  { id: 'cables', label: '背面理线仓', values: { sidePanel: 0, backPanel: 0 }, view: 'cable' },
  { id: 'gpu', label: '显卡拆卸中', values: { sidePanel: 0, gpu: 0.42 }, view: 'glass' },
  { id: 'slot-empty', label: '显卡已拆／空 PCIe 槽', values: { sidePanel: 0, gpu: 0 }, view: 'detail' },
  { id: 'cpu', label: 'CPU 已拆／看触点与压框', values: { sidePanel: 0, cooler: 0, cpu: 0 }, view: 'detail' },
];

const movable: RealPcPartId[] = [
  'sidePanel', 'backPanel', 'motherboard', 'cpu', 'memory', 'storage', 'cooler', 'psu', 'gpu', 'powerCabling',
];

const views = {
  glass: { position: [4.3, 2.25, 5.1] as [number, number, number], target: [0, 0, 0] as [number, number, number] },
  cable: { position: [-3.6, 1.65, -4.6] as [number, number, number], target: [0, 0, 0] as [number, number, number] },
  detail: { position: [1.1, 0.9, 2.35] as [number, number, number], target: [-0.47, 0.15, -0.2] as [number, number, number] },
};

async function saveSceneCapture(name: string) {
  const canvas = document.querySelector<HTMLCanvasElement>('.real-pc-preview canvas');
  if (!canvas) throw new Error('3D canvas is unavailable');
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((value) => value ? resolve(value) : reject(new Error('PNG capture failed')), 'image/png');
  });
  const response = await fetch(`http://127.0.0.1:5190/capture?name=${encodeURIComponent(name)}`, {
    method: 'POST',
    headers: { 'content-type': 'image/png' },
    body: blob,
  });
  if (!response.ok) throw new Error(`PNG save failed with HTTP ${response.status}`);
  const result = await response.json() as { path: string };
  return result.path;
}

function OrbitRig({ view }: { view: keyof typeof views }) {
  const { camera, gl } = useThree();
  useEffect(() => {
    const controls = new OrbitControls(camera, gl.domElement);
    controls.target.set(...views[view].target);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 1.25;
    controls.maxDistance = 8;
    controls.maxPolarAngle = Math.PI * 0.91;
    controls.update();
    return () => controls.dispose();
  }, [camera, gl.domElement, view]);
  return null;
}

function StudioReflections() {
  const { gl, scene } = useThree();
  useEffect(() => {
    const generator = new PMREMGenerator(gl);
    const room = new RoomEnvironment();
    const target = generator.fromScene(room, 0.04);
    const previous = scene.environment;
    // oxlint-disable-next-line react/immutability -- The isolated preview owns this temporary lighting override.
    scene.environment = target.texture;
    return () => {
      scene.environment = previous;
      target.dispose();
      room.dispose();
      generator.dispose();
    };
  }, [gl, scene]);
  return null;
}

function PreviewScene({
  progress,
  selected,
  onPick,
  view,
}: {
  progress: Record<string, number>;
  selected: string | null;
  onPick: (id: string) => void;
  view: keyof typeof views;
}) {
  return (
    <Canvas
      shadows
      dpr={[1, 1.5]}
      camera={{ position: views[view].position, fov: view === 'detail' ? 42 : 36, near: 0.05, far: 80 }}
      gl={{ antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance', toneMapping: ACESFilmicToneMapping, toneMappingExposure: 0.85 }}
    >
      <color attach="background" args={['#101619']} />
      <StudioReflections />
      <hemisphereLight args={['#c2d6d0', '#182027', 0.72]} />
      <ambientLight intensity={0.24} />
      <directionalLight castShadow position={[4.2, 6.5, 5]} intensity={1.9} color="#f1f4eb" shadow-mapSize-width={1536} shadow-mapSize-height={1536} />
      <directionalLight position={[-4, 2.5, -3.5]} intensity={1.05} color="#9ab8d3" />
      <directionalLight position={[0, 3, 6]} intensity={0.48} color="#b7c8c4" />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -1.63, 0]} receiveShadow>
        <planeGeometry args={[24, 24]} />
        <meshStandardMaterial color="#192125" roughness={0.86} metalness={0.12} />
      </mesh>
      <Suspense fallback={null}>
        <RealPcModel progress={progress} selected={selected} onPick={onPick} />
      </Suspense>
      <OrbitRig view={view} />
    </Canvas>
  );
}

export function PreviewApp() {
  const { clean, firstCase } = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    return { clean: params.get('clean') === '1', firstCase: cases.find((item) => item.id === params.get('case')) ?? cases[1] };
  }, []);
  const [activeCase, setActiveCase] = useState(firstCase);
  const [overrides, setOverrides] = useState<Partial<Record<RealPcPartId, number>>>({});
  const [selected, setSelected] = useState<string | null>(null);
  const [captureStatus, setCaptureStatus] = useState('');
  const progress = useMemo(() => {
    const values: Record<string, number> = { case: 1 };
    for (const id of movable) values[id] = overrides[id] ?? activeCase.values[id] ?? 1;
    return values;
  }, [activeCase, overrides]);

  const chooseCase = (item: PreviewCase) => {
    setActiveCase(item);
    setOverrides({});
  };

  return (
    <main className="real-pc-preview">
      <PreviewScene
        key={activeCase.view}
        progress={progress}
        selected={selected}
        onPick={setSelected}
        view={activeCase.view}
      />
      {!clean && (
        <section className="preview-panel" aria-label="模型验收控制">
          <header className="preview-heading">
            <div>
              <p className="eyebrow">PC WORLD · ASSEMBLY BAY</p>
              <h1>ATX 中塔装配样机</h1>
            </div>
            <span className="preview-badge">无品牌原创模型</span>
          </header>
          <div className="preview-scenarios" aria-label="模型状态">
            {cases.map((item) => (
              <button
                key={item.id}
                type="button"
                className={activeCase.id === item.id ? 'scenario active' : 'scenario'}
                onClick={() => chooseCase(item)}
              >
                {item.label}
              </button>
            ))}
          </div>
          <details className="preview-adjustments">
            <summary>连续拆装进度</summary>
            <div className="progress-sliders">
              {movable.map((id) => (
                <label key={id}>
                  <span>{id}</span>
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.01"
                    value={progress[id]}
                    onChange={(event) => setOverrides((current) => ({ ...current, [id]: Number(event.currentTarget.value) }))}
                  />
                  <output>{progress[id].toFixed(2)}</output>
                </label>
              ))}
            </div>
          </details>
          <footer className="preview-status">
            <span>场景点选：{selected ?? '尚未选择'}</span>
            <span>拖动旋转 · 滚轮缩放</span>
          </footer>
          <button
            type="button"
            className="capture-button"
            onClick={() => {
              setCaptureStatus('正在保存截图…');
              void saveSceneCapture(`real-pc-${activeCase.id}`)
                .then((savedPath) => setCaptureStatus(`截图已保存：${savedPath.split(/[\\/]/).at(-1)}`))
                .catch(() => setCaptureStatus('截图保存失败，请确认临时证据接收器仍在运行。'));
            }}
          >
            保存当前模型截图
          </button>
          {captureStatus && <p className="capture-status" role="status">{captureStatus}</p>}
        </section>
      )}
    </main>
  );
}

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('Preview root element is missing.');
const root = createRoot(rootElement);
root.render(<PreviewApp />);

if (import.meta.hot) {
  import.meta.hot.dispose(() => root.unmount());
}
