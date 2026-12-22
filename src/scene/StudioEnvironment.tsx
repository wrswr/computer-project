import { useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import {
  BackSide,
  BoxGeometry,
  Color,
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  PMREMGenerator,
  PlaneGeometry,
  Scene,
  type WebGLRenderTarget,
  type WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { useRenderProfile } from './render-quality';

type EnvironmentKind = 'room' | 'workshop-product';
type CachedEnvironment = { target: WebGLRenderTarget; refs: number };
const environments = new WeakMap<WebGLRenderer, Map<string, CachedEnvironment>>();
const environmentSettings = {
  balanced: { size: 64, intensity: 0.58, ambient: 0.72 },
  cinematic: { size: 128, intensity: 0.78, ambient: 0.48 },
} as const;
const productEnvironmentSettings = {
  balanced: { size: 64, intensity: 0.5, ambient: 0.72 },
  cinematic: { size: 128, intensity: 0.64, ambient: 0.48 },
} as const;

function createProductPhotoEnvironment() {
  const scene = new Scene();
  scene.background = new Color('#131b24');
  const shell = new Mesh(
    new BoxGeometry(20, 20, 20),
    new MeshBasicMaterial({ color: '#29333d', side: BackSide, toneMapped: false }),
  );
  scene.add(shell);

  const addSoftbox = (
    name: string,
    width: number,
    height: number,
    position: [number, number, number],
    rotation: [number, number, number],
    color: string,
  ) => {
    const panel = new Mesh(
      new PlaneGeometry(width, height),
      new MeshBasicMaterial({ color, side: DoubleSide, toneMapped: false }),
    );
    panel.name = name;
    panel.position.set(...position);
    panel.rotation.set(...rotation);
    scene.add(panel);
  };
  // Broad ceiling reflection, a vertical key strip, and a cooler edge strip.
  // They are baked into PMREM and add no lights or per-frame work to the game.
  addSoftbox('workshop-photo-ceiling-softbox', 7.2, 2.6, [0, 5.8, -1.2], [Math.PI / 2, 0, 0], '#f4e9d7');
  addSoftbox('workshop-photo-key-strip', 2.2, 5.6, [-5.8, 0.8, 1.6], [0, -Math.PI / 2, 0], '#f3f5f6');
  addSoftbox('workshop-photo-edge-strip', 1.3, 5.2, [5.8, 0.5, 0.4], [0, Math.PI / 2, 0], '#b9d9ef');
  addSoftbox('workshop-photo-front-bounce', 4.6, 2.0, [1.2, -2.2, -5.8], [0, 0, 0], '#d9e3ea');
  return scene;
}

function disposeEnvironmentScene(scene: Scene) {
  scene.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    object.geometry.dispose();
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    materials.forEach(material => material.dispose());
  });
}

function acquireEnvironment(renderer: WebGLRenderer, size: 64 | 128, kind: EnvironmentKind): CachedEnvironment {
  let byKind = environments.get(renderer);
  if (!byKind) {
    byKind = new Map();
    environments.set(renderer, byKind);
  }
  const key = `${kind}:${size}`;
  const existing = byKind.get(key);
  if (existing) {
    existing.refs += 1;
    return existing;
  }
  const source = kind === 'workshop-product' ? createProductPhotoEnvironment() : new RoomEnvironment();
  let generator: PMREMGenerator | null = null;
  try {
    generator = new PMREMGenerator(renderer);
    const target = generator.fromScene(source, 0.04, 0.1, 100, { size });
    const created = { target, refs: 1 };
    byKind.set(key, created);
    return created;
  } finally {
    generator?.dispose();
    if (source instanceof RoomEnvironment) source.dispose();
    else disposeEnvironmentScene(source);
  }
}

function releaseEnvironment(renderer: WebGLRenderer, kind: EnvironmentKind, size: 64 | 128, cached: CachedEnvironment) {
  const byKind = environments.get(renderer);
  const key = `${kind}:${size}`;
  if (!byKind || byKind.get(key) !== cached) return;
  cached.refs -= 1;
  if (cached.refs <= 0) {
    cached.target.dispose();
    byKind.delete(key);
    if (byKind.size === 0) environments.delete(renderer);
  }
}

export function StudioEnvironment({ variant = 'room' }: { variant?: EnvironmentKind }) {
  const renderer = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);
  const invalidate = useThree((state) => state.invalidate);
  const profile = useRenderProfile();

  useEffect(() => {
    if (profile.resolved === 'performance') return;
    const settings = variant === 'workshop-product'
      ? productEnvironmentSettings[profile.resolved]
      : environmentSettings[profile.resolved];
    const previousEnvironment = scene.environment;
    const previousIntensity = scene.environmentIntensity;
    const ambientLights = scene.children.filter((child) => child.type === 'AmbientLight') as import('three').AmbientLight[];
    const previousAmbient = ambientLights.map((light) => light.intensity);
    let cached: CachedEnvironment;
    let acquiredKind = variant;
    let appliedIntensity = settings.intensity;
    try {
      cached = acquireEnvironment(renderer, settings.size, variant);
    } catch {
      // Keep the familiar RoomEnvironment as a fallback for the workshop.
      if (variant !== 'workshop-product') return;
      acquiredKind = 'room';
      appliedIntensity = environmentSettings[profile.resolved].intensity;
      try {
        cached = acquireEnvironment(renderer, settings.size, acquiredKind);
      } catch {
        return;
      }
    }
    scene.environment = cached.target.texture;
    scene.environmentIntensity = appliedIntensity;
    ambientLights.forEach((light) => { light.intensity = settings.ambient; });
    invalidate();

    return () => {
      if (scene.environment === cached.target.texture) {
        scene.environment = previousEnvironment;
        scene.environmentIntensity = previousIntensity;
      }
      ambientLights.forEach((light, index) => { light.intensity = previousAmbient[index] ?? light.intensity; });
      releaseEnvironment(renderer, acquiredKind, settings.size, cached);
    };
  }, [renderer, scene, invalidate, profile.resolved, variant]);

  return null;
}
