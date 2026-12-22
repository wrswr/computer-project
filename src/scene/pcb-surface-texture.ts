import { useEffect, useMemo } from 'react';
import { CanvasTexture, ClampToEdgeWrapping, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace } from 'three';

type PcbSurfaceTextures = { color: CanvasTexture; roughness: CanvasTexture; normal: CanvasTexture };
const COLOR_SIZE = 1024;
const DATA_SIZE = 512;

function seededRandom(initialSeed: number) {
  let seed = initialSeed >>> 0;
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function getCanvas(size: number, fill: string) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d');
  if (!context) return null;
  context.fillStyle = fill;
  context.fillRect(0, 0, size, size);
  return { canvas, context };
}

type Route = { points: Array<[number, number]>; width: number; hue: number };
const routes: Route[] = [
  { points: [[78, 176], [238, 176], [274, 212], [418, 212], [466, 260], [672, 260]], width: 5, hue: 0 },
  { points: [[68, 204], [218, 204], [258, 244], [398, 244], [442, 288], [638, 288]], width: 3, hue: 1 },
  { points: [[74, 232], [194, 232], [244, 282], [362, 282], [412, 330], [612, 330]], width: 4, hue: 2 },
  { points: [[894, 154], [756, 154], [716, 192], [628, 192], [580, 238], [470, 238]], width: 4, hue: 1 },
  { points: [[920, 188], [800, 188], [764, 226], [660, 226], [620, 266], [510, 266]], width: 3, hue: 2 },
  { points: [[884, 522], [746, 522], [708, 482], [624, 482], [584, 438], [462, 438]], width: 5, hue: 0 },
  { points: [[912, 558], [784, 558], [742, 516], [654, 516], [612, 474], [500, 474]], width: 3, hue: 1 },
  { points: [[130, 808], [284, 808], [322, 768], [424, 768], [466, 724], [652, 724]], width: 4, hue: 2 },
  { points: [[104, 842], [246, 842], [288, 802], [396, 802], [436, 760], [610, 760]], width: 3, hue: 0 },
  { points: [[356, 72], [356, 146], [396, 186], [396, 332]], width: 4, hue: 1 },
  { points: [[676, 76], [676, 142], [638, 182], [638, 348]], width: 3, hue: 2 },
  { points: [[334, 946], [334, 858], [376, 816], [376, 630]], width: 3, hue: 0 },
  { points: [[706, 940], [706, 860], [664, 818], [664, 636]], width: 4, hue: 1 },
  { points: [[108, 404], [242, 404], [286, 362], [420, 362]], width: 3, hue: 2 },
  { points: [[912, 376], [778, 376], [738, 416], [602, 416]], width: 3, hue: 0 },
];
const componentIslands = [
  { x: 424, y: 332, width: 116, height: 112, pins: 13 },
  { x: 278, y: 558, width: 96, height: 78, pins: 11 },
  { x: 648, y: 354, width: 128, height: 88, pins: 15 },
  { x: 526, y: 614, width: 84, height: 94, pins: 9 },
  { x: 160, y: 514, width: 72, height: 58, pins: 8 },
  { x: 788, y: 666, width: 80, height: 62, pins: 9 },
];

function drawRoutes(context: CanvasRenderingContext2D, scale: number, mode: 'color' | 'roughness' | 'normal') {
  context.save();
  context.scale(scale, scale);
  context.lineCap = 'round';
  context.lineJoin = 'round';
  for (const route of routes) {
    if (mode === 'color') {
      context.strokeStyle = '#617b69';
      context.lineWidth = route.width + 4;
      context.beginPath();
      route.points.forEach(([x, y], index) => index === 0 ? context.moveTo(x, y) : context.lineTo(x, y));
      context.stroke();
      context.strokeStyle = route.hue === 0 ? '#ceb77d' : route.hue === 1 ? '#97ae8b' : '#849e92';
      context.lineWidth = route.width;
      context.beginPath();
      route.points.forEach(([x, y], index) => index === 0 ? context.moveTo(x, y) : context.lineTo(x, y));
      context.stroke();
    } else if (mode === 'roughness') {
      context.strokeStyle = route.hue === 0 ? '#919191' : '#b3b3b3';
      context.lineWidth = route.width + 1;
      context.beginPath();
      route.points.forEach(([x, y], index) => index === 0 ? context.moveTo(x, y) : context.lineTo(x, y));
      context.stroke();
    } else {
      context.strokeStyle = route.hue === 0 ? '#8580fb' : route.hue === 1 ? '#7b83fb' : '#8583fa';
      context.lineWidth = Math.max(1, route.width * 0.55);
      context.beginPath();
      route.points.forEach(([x, y], index) => index === 0 ? context.moveTo(x, y) : context.lineTo(x, y));
      context.stroke();
    }
  }
  context.restore();
}

function drawVias(context: CanvasRenderingContext2D, scale: number, mode: 'color' | 'roughness' | 'normal') {
  const vias = [
    [78, 176], [274, 212], [466, 260], [68, 204], [258, 244], [442, 288], [74, 232], [244, 282],
    [412, 330], [894, 154], [716, 192], [580, 238], [920, 188], [764, 226], [620, 266], [884, 522],
    [708, 482], [584, 438], [912, 558], [742, 516], [612, 474], [130, 808], [322, 768], [466, 724],
    [104, 842], [288, 802], [436, 760], [356, 146], [396, 186], [676, 142], [638, 182], [334, 858],
    [376, 816], [706, 860], [664, 818], [242, 404], [286, 362], [778, 376], [738, 416],
  ];
  context.save();
  context.scale(scale, scale);
  for (let index = 0; index < vias.length; index++) {
    const [x, y] = vias[index];
    const radius = index % 4 === 0 ? 7 : 4.5;
    if (mode === 'color') {
      context.beginPath(); context.arc(x, y, radius + 3, 0, Math.PI * 2); context.fillStyle = '#617b69'; context.fill();
      context.beginPath(); context.arc(x, y, radius, 0, Math.PI * 2); context.fillStyle = '#d0b779'; context.fill();
      context.beginPath(); context.arc(x, y, radius * 0.46, 0, Math.PI * 2); context.fillStyle = '#5b7064'; context.fill();
    } else if (mode === 'roughness') {
      context.beginPath(); context.arc(x, y, radius + 1, 0, Math.PI * 2); context.fillStyle = '#767676'; context.fill();
      context.beginPath(); context.arc(x, y, radius * 0.5, 0, Math.PI * 2); context.fillStyle = '#c9c9c9'; context.fill();
    } else {
      context.beginPath(); context.arc(x - 1, y - 1, radius + 1, 0, Math.PI * 2); context.fillStyle = '#8685fb'; context.fill();
      context.beginPath(); context.arc(x, y, radius * 0.45, 0, Math.PI * 2); context.fillStyle = '#8080ff'; context.fill();
    }
  }
  context.restore();
}

function drawComponents(context: CanvasRenderingContext2D, scale: number, mode: 'color' | 'roughness' | 'normal') {
  context.save();
  context.scale(scale, scale);
  for (const component of componentIslands) {
    const left = component.x - component.width / 2;
    const top = component.y - component.height / 2;
    context.fillStyle = mode === 'color' ? '#33473c' : mode === 'roughness' ? '#dedede' : '#8080ff';
    context.strokeStyle = mode === 'color' ? '#c1aa72' : mode === 'roughness' ? '#8c8c8c' : '#777dff';
    context.lineWidth = mode === 'normal' ? 2 : 3;
    context.beginPath();
    context.roundRect(left, top, component.width, component.height, 9);
    context.fill();
    context.stroke();
    if (mode === 'color') {
      context.fillStyle = '#526b5a';
      context.fillRect(left + 9, top + 9, component.width - 18, component.height - 18);
      context.fillStyle = '#1b2924';
      context.fillRect(left + component.width * 0.34, top + component.height * 0.32, component.width * 0.32, component.height * 0.36);
      context.fillStyle = '#d5c28b';
      for (let pin = 0; pin < component.pins; pin++) {
        const px = left + 7 + (pin / Math.max(1, component.pins - 1)) * (component.width - 14);
        context.fillRect(px, top - 4, 2, 4);
        context.fillRect(px, top + component.height, 2, 4);
      }
    }
  }
  context.restore();
}

function createPcbTextures(): PcbSurfaceTextures | null {
  if (typeof document === 'undefined') return null;
  const color = getCanvas(COLOR_SIZE, '#bdcbbf');
  const roughness = getCanvas(DATA_SIZE, '#d9d9d9');
  const normal = getCanvas(DATA_SIZE, '#8080ff');
  if (!color || !roughness || !normal) return null;
  const random = seededRandom(0x6b43a21);
  for (let index = 0; index < 36000; index++) {
    const x = Math.floor(random() * COLOR_SIZE);
    const y = Math.floor(random() * COLOR_SIZE);
    color.context.fillStyle = random() > 0.5 ? '#b5c4b8' : '#c8d1c8';
    color.context.fillRect(x, y, 1, 1);
  }
  // A single asymmetric circuit layout spans the full UV island, avoiding the
  // repeated 4-by-4 banks and half-tile repeat of the earlier surface texture.
  drawRoutes(color.context, 1, 'color');
  drawVias(color.context, 1, 'color');
  drawComponents(color.context, 1, 'color');
  drawRoutes(roughness.context, COLOR_SIZE / DATA_SIZE, 'roughness');
  drawVias(roughness.context, COLOR_SIZE / DATA_SIZE, 'roughness');
  drawComponents(roughness.context, COLOR_SIZE / DATA_SIZE, 'roughness');
  drawRoutes(normal.context, COLOR_SIZE / DATA_SIZE, 'normal');
  drawVias(normal.context, COLOR_SIZE / DATA_SIZE, 'normal');
  drawComponents(normal.context, COLOR_SIZE / DATA_SIZE, 'normal');
  // Subtle mask relief and pin-sized texture grain, generated from a fixed seed.
  const normalRandom = seededRandom(0x26c89d4b);
  for (let index = 0; index < 1200; index++) {
    const x = Math.floor(normalRandom() * DATA_SIZE);
    const y = Math.floor(normalRandom() * DATA_SIZE);
    normal.context.fillStyle = normalRandom() > 0.5 ? '#8283fc' : '#7e7dfb';
    normal.context.fillRect(x, y, 1, 1);
  }

  const createTexture = (canvas: HTMLCanvasElement, isColor: boolean) => {
    const texture = new CanvasTexture(canvas);
    if (isColor) texture.colorSpace = SRGBColorSpace;
    texture.wrapS = texture.wrapT = ClampToEdgeWrapping;
    // ShapeGeometry uses the outline's local XY coordinates as UVs (about
    // -1.04 to 1.04). Map them into the atlas rather than clamping half the island.
    texture.repeat.set(0.46, 0.46);
    texture.offset.set(0.5, 0.5);
    texture.magFilter = LinearFilter;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.needsUpdate = true;
    return texture;
  };
  return {
    color: createTexture(color.canvas, true),
    roughness: createTexture(roughness.canvas, false),
    normal: createTexture(normal.canvas, false),
  };
}

let sharedTextures: PcbSurfaceTextures | null = null;
let users = 0;
export function usePcbSurfaceTexture(enabled: boolean) {
  const textures = useMemo(() => enabled ? (sharedTextures ??= createPcbTextures()) : null, [enabled]);
  useEffect(() => {
    if (!textures) return;
    users++;
    return () => {
      users--;
      // StrictMode may reacquire these shared textures in the same commit.
      queueMicrotask(() => {
        if (users === 0 && sharedTextures === textures) {
          textures.color.dispose();
          textures.roughness.dispose();
          textures.normal.dispose();
          sharedTextures = null;
        }
      });
    };
  }, [textures]);
  return textures;
}
