import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

const params = new URLSearchParams(location.search);
const view = params.get('view') || 'rear';
const rear = view === 'rear';
const before = params.get('version') === 'before';
const renderer = new THREE.WebGLRenderer({ canvas: document.querySelector('canvas'), antialias: true, preserveDrawingBuffer: true });
renderer.setSize(1280, 800);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.95;
const scene = new THREE.Scene();
scene.background = new THREE.Color('#172126');
const pmrem = new THREE.PMREMGenerator(renderer);
const room = new RoomEnvironment();
scene.environment = pmrem.fromScene(room, 0.04).texture;
room.dispose();
pmrem.dispose();
scene.add(new THREE.HemisphereLight(0xd6e7ef, 0x273039, 1.1));
for (const [color, intensity, position] of [[0xffffff, 2.2, [-3, 5, -4]], [0xa6d5ff, 1.1, [4, 2, 3]]]) {
  const light = new THREE.DirectionalLight(color, intensity);
  light.position.set(...position);
  scene.add(light);
}
const camera = new THREE.PerspectiveCamera(36, 1280 / 800, 0.05, 50);
camera.position.set(...(rear ? [-1.65, 0.95, -3.65] : view === 'slots' ? [0.15, 0.48, 1.28] : view === 'gpu' ? [-1.6, -1.2, 2] : [1.3, 0.8, 3.4]));
camera.lookAt(...(rear ? [0, -0.05, -0.6] : view === 'slots' ? [-0.38, 0.15, -0.35] : view === 'gpu' ? [-0.35, -0.35, 0] : [-0.25, -0.05, -0.1]));
const url = before ? '/src/scene/realPc/atx-detail-v2-before.glb' : '/models/real-pc/pc-world-atx-tower.glb';
const gltf = await new GLTFLoader().loadAsync(url);
for (const id of ['sidePanel', 'backPanel']) gltf.scene.getObjectByName(id).visible = false;
if (view === 'slots') for (const id of ['cooler', 'memory', 'gpu']) gltf.scene.getObjectByName(id).visible = false;
scene.add(gltf.scene);
let frames = 0;
let start = 0;
function render(time) {
  renderer.render(scene, camera);
  if (!start) start = time;
  frames++;
  if (frames === 60) {
    window.detailResult = {
      millisecondsPerFrame: (time - start) / 59,
      drawCalls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      width: 1280, height: 800,
    };
    const sequence = ['rear-before', 'rear-after', 'front-before', 'front-after', 'slots-after', 'gpu-after'];
    const key = view + '-' + (before ? 'before' : 'after');
    fetch('/atx-capture', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ key, metrics: window.detailResult, png: renderer.domElement.toDataURL('image/png') }) })
      .then(response => {
        if (!response.ok) throw new Error('Capture failed');
        const next = sequence[sequence.indexOf(key) + 1];
        if (next) {
          const [nextView, version] = next.split('-');
          location.href = '?view=' + nextView + '&version=' + version;
        } else document.title = 'ATX capture complete';
      }).catch(console.error);
  }
  requestAnimationFrame(render);
}
requestAnimationFrame(render);
