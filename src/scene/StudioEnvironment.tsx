import { useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import { PMREMGenerator, type WebGLRenderer } from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { useRenderProfile } from './render-quality';

type CachedEnvironment = { target: import('three').WebGLRenderTarget; refs: number };
const environments = new WeakMap<WebGLRenderer, CachedEnvironment>();

function acquireEnvironment(renderer: WebGLRenderer): CachedEnvironment {
  const existing = environments.get(renderer);
  if (existing) {
    existing.refs += 1;
    return existing;
  }
  const room = new RoomEnvironment();
  const generator = new PMREMGenerator(renderer);
  try {
    const target = generator.fromScene(room, 0.04, 0.1, 100, { size: 128 });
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
    const previousEnvironment = scene.environment;
    const previousIntensity = scene.environmentIntensity;
    let cached: CachedEnvironment;
    try {
      cached = acquireEnvironment(renderer);
    } catch {
      return;
    }
    scene.environment = cached.target.texture;
    scene.environmentIntensity = 0.65;
    invalidate();

    return () => {
      if (scene.environment === cached.target.texture) {
        scene.environment = previousEnvironment;
        scene.environmentIntensity = previousIntensity;
      }
      cached.refs -= 1;
      if (cached.refs === 0) {
        cached.target.dispose();
        environments.delete(renderer);
      }
    };
  }, [renderer, scene, invalidate, profile.resolved]);

  return null;
}
