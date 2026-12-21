import { Component, Suspense, useEffect, useRef, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { ACESFilmicToneMapping, PMREMGenerator } from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RealPcModel } from './RealPcModel';

const params = new URLSearchParams(location.search);
const revision = params.get('revision') === 'v2' ? 'v2' : 'blender';
const requestedView = params.get('view');
const view = requestedView === 'assembled' || requestedView === 'board' || requestedView === 'rear'
  ? requestedView : 'open';
const name = `${revision}-${view}`;
class PreviewBoundary extends Component<{ children: ReactNode }, { error: string }> {
  state = { error: '' };
  static getDerivedStateFromError(error: Error) { return { error: error.message }; }
  render() {
    return this.state.error ? <pre style={{ color: 'white', padding: 32 }}>{this.state.error}</pre> : this.props.children;
  }
}
function Stage() {
  const { camera, gl, scene } = useThree();
  const frames = useRef(0);
  const start = useRef(0);
  useEffect(() => {
    document.getElementById('status')!.style.display = 'none';
    const room = new RoomEnvironment();
    const pmrem = new PMREMGenerator(gl);
    const environment = pmrem.fromScene(room, 0.04);
    scene.environment = environment.texture;
    scene.environmentIntensity = 0.85;
    if (view !== 'assembled') {
      for (const id of ['sidePanel', 'backPanel']) {
        const part = scene.getObjectByName('assembly-part-' + id);
        if (part) part.visible = false;
      }
    }
    if (view === 'board') {
      for (const id of ['cooler', 'cpu', 'memory', 'gpu', 'storage', 'powerCabling']) {
        const part = scene.getObjectByName('assembly-part-' + id);
        if (part) part.visible = false;
      }
      camera.position.set(0.5, 0.9, 2.7);
      camera.lookAt(-0.5, 0.05, -0.15);
    } else if (view === 'rear') {
      camera.position.set(0.5, 0.6, -3.5);
      camera.lookAt(0, 0, -0.4);
    } else {
      camera.position.set(4.3, 2.25, 5.1);
      camera.lookAt(0, 0, 0);
    }
    return () => {
      scene.environment = null;
      environment.dispose(); pmrem.dispose(); room.dispose();
    };
  }, [camera, gl, scene]);
  useFrame(({ clock }) => {
    frames.current++;
    if (frames.current === 5) start.current = clock.elapsedTime;
    if (frames.current !== 13) return;
    const metrics = { revision, view, width: gl.domElement.width, height: gl.domElement.height,
      millisecondsPerFrame: (clock.elapsedTime - start.current) * 1000 / 8,
      calls: gl.info.render.calls, triangles: gl.info.render.triangles, sampleFrames: 8 };
    void fetch('/board-check-capture', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, metrics, png: gl.domElement.toDataURL('image/png') }) })
      .then(r => { document.title = r.ok ? 'ATX check saved' : 'ATX check failed'; });
  });
  return null;
}
function App() {
  useEffect(() => { document.getElementById('status')!.textContent = 'Waiting for WebGL / assets…'; }, []);
  const progress: Record<string, number> = {};
  return <Canvas style={{ width: 960, height: 600 }} dpr={1} shadows
    gl={{ antialias: true, preserveDrawingBuffer: true, toneMapping: ACESFilmicToneMapping, toneMappingExposure: 0.85 }}
    camera={{ fov: 36, near: 0.05, far: 80 }}>
    <color attach="background" args={['#101619']} />
    <hemisphereLight args={['#c2d6d0', '#182027', 0.9]} />
    <ambientLight intensity={0.3} />
    <directionalLight castShadow position={[4.2, 6.5, 5]} intensity={1.9} color="#f1f4eb" />
    <directionalLight position={[-4, 2.5, -3.5]} intensity={1.05} color="#9ab8d3" />
    <Suspense fallback={null}>
      <RealPcModel progress={progress} selected={null} onPick={() => {}} boardRevision={revision} />
      <Stage />
    </Suspense>
  </Canvas>;
}
createRoot(document.getElementById('root')!).render(<PreviewBoundary><App /></PreviewBoundary>);
