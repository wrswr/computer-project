import { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { CanvasTexture, ClampToEdgeWrapping, LinearFilter, LinearMipmapLinearFilter } from 'three';
import { useRenderProfile } from './render-quality';

type WaterTextures = { normal: CanvasTexture; roughness: CanvasTexture; refs: number };
let sharedWaterTextures: WaterTextures | null = null;

function makeWaterTextures(): WaterTextures | null {
  if (typeof document === 'undefined') return null;
  const size = 512;
  const normalCanvas = document.createElement('canvas');
  const roughnessCanvas = document.createElement('canvas');
  normalCanvas.width = normalCanvas.height = size;
  roughnessCanvas.width = roughnessCanvas.height = size;
  const normalContext = normalCanvas.getContext('2d');
  const roughnessContext = roughnessCanvas.getContext('2d');
  if (!normalContext || !roughnessContext) return null;

  normalContext.fillStyle = '#8080ff';
  normalContext.fillRect(0, 0, size, size);
  const roughnessBase = roughnessContext.createLinearGradient(0, 0, 0, size);
  roughnessBase.addColorStop(0, '#c9c9c9');
  roughnessBase.addColorStop(0.52, '#e7e7e7');
  roughnessBase.addColorStop(1, '#d3d3d3');
  roughnessContext.fillStyle = roughnessBase;
  roughnessContext.fillRect(0, 0, size, size);

  let seed = 0x51a7c3d;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x100000000;
  };

  // Long, gently offset water streaks create a broad scale without a tiled grid.
  for (let index = 0; index < 28; index += 1) {
    const startY = random() * size;
    const drift = (random() - 0.5) * 150;
    const bend = (random() - 0.5) * 100;
    const width = 1 + random() * 3.2;
    const normalHue = random() > 0.5 ? '#678dff' : '#9580ff';
    normalContext.beginPath();
    normalContext.moveTo(-24, startY);
    normalContext.bezierCurveTo(size * 0.26, startY + drift, size * 0.68, startY + bend, size + 24, startY + drift * 0.35);
    normalContext.strokeStyle = normalHue;
    normalContext.globalAlpha = 0.44;
    normalContext.lineWidth = width;
    normalContext.lineCap = 'round';
    normalContext.stroke();

    roughnessContext.beginPath();
    roughnessContext.moveTo(-24, startY);
    roughnessContext.bezierCurveTo(size * 0.26, startY + drift, size * 0.68, startY + bend, size + 24, startY + drift * 0.35);
    roughnessContext.strokeStyle = index % 3 === 0 ? '#bcbcbc' : '#f1f1f1';
    roughnessContext.globalAlpha = 0.52;
    roughnessContext.lineWidth = width * 1.4;
    roughnessContext.lineCap = 'round';
    roughnessContext.stroke();
  }
  normalContext.globalAlpha = 1;
  roughnessContext.globalAlpha = 1;

  const normal = new CanvasTexture(normalCanvas);
  normal.wrapS = normal.wrapT = ClampToEdgeWrapping;
  normal.minFilter = LinearMipmapLinearFilter;
  normal.magFilter = LinearFilter;
  normal.generateMipmaps = true;
  normal.needsUpdate = true;

  const roughness = new CanvasTexture(roughnessCanvas);
  roughness.wrapS = roughness.wrapT = ClampToEdgeWrapping;
  roughness.minFilter = LinearMipmapLinearFilter;
  roughness.magFilter = LinearFilter;
  roughness.generateMipmaps = true;
  roughness.needsUpdate = true;
  return { normal, roughness, refs: 0 };
}

function acquireWaterTextures(): WaterTextures | null {
  if (!sharedWaterTextures) sharedWaterTextures = makeWaterTextures();
  if (!sharedWaterTextures) return null;
  sharedWaterTextures.refs += 1;
  return sharedWaterTextures;
}

function releaseWaterTextures(textures: WaterTextures): void {
  textures.refs -= 1;
  if (textures.refs > 0 || sharedWaterTextures !== textures) return;
  textures.normal.dispose();
  textures.roughness.dispose();
  sharedWaterTextures = null;
}

export function OceanWaterSurface() {
  const profile = useRenderProfile();
  const enabled = profile.resolved !== 'performance';
  const [textures, setTextures] = useState<WaterTextures | null>(null);
  const normalScale = useMemo(() => new THREE.Vector2(0.16, 0.16), []);
  useEffect(() => {
    if (!enabled) return;
    const acquired = acquireWaterTextures();
    if (!acquired) return;
    setTextures(acquired);
    return () => releaseWaterTextures(acquired);
  }, [enabled]);

  if (!enabled || !textures) return null;
  return <mesh position={[0, -1.238, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={1}>
    <planeGeometry args={[80, 80]} />
    <meshStandardMaterial
      color="#b4d1cf"
      transparent
      opacity={0.105}
      depthWrite={false}
      metalness={0.08}
      roughness={0.76}
      roughnessMap={textures.roughness}
      normalMap={textures.normal}
      normalScale={normalScale}
    />
  </mesh>;
}
