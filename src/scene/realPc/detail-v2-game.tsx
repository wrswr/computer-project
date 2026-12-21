import { createRoot } from 'react-dom/client';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { ACESFilmicToneMapping } from 'three';
import { useEffect, useRef } from 'react';
import { RealPcModel } from './RealPcModel';

// The isolated scene uses the same model component and lighting as preview.tsx.
// Sampling starts after loading and excludes the first 60 rendered frames.
function Sample() {
  const { gl } = useThree();
  const sample = useRef({ frames: 0, start: 0, done: false, calls: 0, triangles: 0 });
  useFrame(({ clock }) => {
    const s = sample.current;
    if (s.done) return;
    s.frames++;
    if (s.frames === 61) s.start = clock.elapsedTime;
    if (s.frames >= 61) {
      s.calls += gl.info.render.calls;
      s.triangles += gl.info.render.triangles;
    }
    if (s.frames === 180) {
      s.done = true;
      const metrics = {
        component: 'RealPcModel', context: 'isolated R3F scene, assembled, shadows enabled',
        width: gl.domElement.width, height: gl.domElement.height, sampleFrames: 120,
        millisecondsPerFrame: (clock.elapsedTime - s.start) * 1000 / 119,
        meanRenderCalls: s.calls / 120, meanTriangles: s.triangles / 120,
        userAgent: navigator.userAgent,
      };
      void fetch('/atx-game-metrics', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(metrics) })
        .then(response => { document.title = response.ok ? 'ATX R3F sample complete' : 'ATX R3F sample failed'; })
        .catch(() => { document.title = 'ATX R3F sample failed'; });
    }
  });
  return null;
}

function Scene() {
  useEffect(() => { document.title = 'ATX R3F sampling'; }, []);
  return <Canvas shadows dpr={1} style={{ width: 1280, height: 800 }}
    camera={{ position: [4.3, 2.25, 5.1], fov: 36, near: 0.05, far: 80 }}
    gl={{ antialias: true, powerPreference: 'high-performance', toneMapping: ACESFilmicToneMapping, toneMappingExposure: 0.85 }}>
    <color attach="background" args={['#101619']} />
    <hemisphereLight args={['#c2d6d0', '#182027', 0.72]} />
    <ambientLight intensity={0.24} />
    <directionalLight castShadow position={[4.2, 6.5, 5]} intensity={1.9} color="#f1f4eb" shadow-mapSize-width={1536} shadow-mapSize-height={1536} />
    <directionalLight position={[-4, 2.5, -3.5]} intensity={1.05} color="#9ab8d3" />
    <directionalLight position={[0, 3, 6]} intensity={0.48} color="#b7c8c4" />
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -1.63, 0]} receiveShadow>
      <planeGeometry args={[24, 24]} /><meshStandardMaterial color="#192125" roughness={0.86} metalness={0.12} />
    </mesh>
    <RealPcModel progress={{}} selected={null} onPick={() => {}} />
    <Sample />
  </Canvas>;
}

createRoot(document.getElementById('root')!).render(<Scene />);
