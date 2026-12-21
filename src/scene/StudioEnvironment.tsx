import { useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import { PMREMGenerator, type WebGLRenderer } from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { useRenderProfile } from './render-quality';

type CachedEnvironment = { target: import('three').WebGLRenderTarget; refs: number };
const environments = new WeakMap<WebGLRenderer, CachedEnvironment>();
const environmentSettings = {
  balanced: { size: 64, intensity: 0.58, ambient: 0.72 },
  cinematic: { size: 128, intensity: 0.78, ambient: 0.48 },
} as const;

function acquireEnvironment(renderer: WebGLRenderer, size: 64 | 128): CachedEnvironment {
  const existing = environments.get(renderer);
  if (existing) {
    existing.refs += 1;
    return existing;
  }
  const room = new RoomEnvironment();
  const generator = new PMREMGenerator(renderer);
  try {
    const target = generator.fromScene(room, 0.04, 0.1, 100, { size });
    const created = { target, refs: 1 };
    environments.set(renderer, created);
    return created;
  } finally {
    generator.dispose();
    room.dispose();
  }
}

export function StudioEnvironment() {
  const renderer = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);
  const invalidate = useThree((state) => state.invalidate);
  const profile = useRenderProfile();

  useEffect(() => {
    if (profile.resolved === 'performance') return;
    const settings = environmentSettings[profile.resolved];
    const previousEnvironment = scene.environment;
    const previousIntensity = scene.environmentIntensity;
    const ambientLights = scene.children.filter((child) => child.type === 'AmbientLight') as import('three').AmbientLight[];
    const previousAmbient = ambientLights.map((light) => light.intensity);
    let cached: CachedEnvironment;
    try {
      cached = acquireEnvironment(renderer, settings.size);
    } catch {
      return;
    }
    scene.environment = cached.target.texture;
    scene.environmentIntensity = settings.intensity;
    ambientLights.forEach((light) => { light.intensity = settings.ambient; });
    invalidate();

    return () => {
      if (scene.environment === cached.target.texture) {
        scene.environment = previousEnvironment;
        scene.environmentIntensity = previousIntensity;
      }
      ambientLights.forEach((light, index) => { light.intensity = previousAmbient[index] ?? light.intensity; });
      cached.refs -= 1;
      if (cached.refs === 0) {
        cached.target.dispose();
        environments.delete(renderer);
      }
    };
  }, [renderer, scene, invalidate, profile.resolved]);

  return null;
}
