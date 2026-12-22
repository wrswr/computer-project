import { useEffect, useMemo } from 'react';
import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, SRGBColorSpace } from 'three';

// Original, seeded solder-mask pattern. UVs use the ShapeGeometry XY coordinates.
function createPcbTexture() {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  let seed = 0x6b43a21;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  ctx.fillStyle = '#d2dfd8';
  ctx.fillRect(0, 0, 512, 512);
  // Fine solder-mask grain, generated once and mipmapped at distance.
  for (let i = 0; i < 16000; i++) {
    ctx.fillStyle = random() > 0.5 ? '#c6d6cc' : '#dce7df';
    ctx.fillRect(Math.floor(random() * 512), Math.floor(random() * 512), 1, 1);
  }
  for (let bank = 0; bank < 16; bank++) {
    const x = (bank % 4) * 128 + 10;
    const y = Math.floor(bank / 4) * 128 + 12;
    const direction = bank % 2 ? -1 : 1;
    for (let lane = 0; lane < 6; lane++) {
      const startY = y + lane * 5;
      const bend = 13 + Math.floor(random() * 12);
      ctx.beginPath();
      ctx.moveTo(x, startY);
      ctx.lineTo(x + 34, startY);
      ctx.lineTo(x + 34 + bend, startY + direction * bend);
      ctx.lineTo(x + 91, startY + direction * bend);
      ctx.strokeStyle = '#a5bcad';
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.strokeStyle = '#e1e5c6';
      ctx.lineWidth = 0.85;
      ctx.stroke();
      for (const [px, py] of [[x, startY], [x + 91, startY + direction * bend]]) {
        ctx.beginPath(); ctx.arc(px, py, 2.2, 0, Math.PI * 2);
        ctx.fillStyle = '#e4ce91'; ctx.fill();
        ctx.beginPath(); ctx.arc(px, py, 0.9, 0, Math.PI * 2);
        ctx.fillStyle = '#81988b'; ctx.fill();
      }
    }
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.repeat.set(0.5, 0.5);
  texture.offset.set(0.5, 0.5);
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  return texture;
}

let sharedTexture: CanvasTexture | null = null;
let users = 0;
export function usePcbSurfaceTexture(enabled: boolean) {
  const texture = useMemo(() => enabled ? (sharedTexture ??= createPcbTexture()) : null, [enabled]);
  useEffect(() => {
    if (!texture) return;
    users++;
    return () => {
      users--;
      // A StrictMode remount can reacquire the texture in the same commit.
      queueMicrotask(() => {
        if (users === 0 && sharedTexture === texture) {
          texture.dispose();
          sharedTexture = null;
        }
      });
    };
  }, [texture]);
  return texture;
}
