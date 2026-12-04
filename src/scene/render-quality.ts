import { useSyncExternalStore } from 'react';

export type RenderQuality = 'auto' | 'performance' | 'balanced' | 'cinematic';
export type ResolvedRenderQuality = Exclude<RenderQuality, 'auto'>;

export type RenderProfile = {
  resolved: ResolvedRenderQuality;
  pixelRatioCap: number;
  shadows: boolean;
  antialias: boolean;
  label: string;
};

const storageKey = 'pc-world.render-quality.v1';
const listeners = new Set<() => void>();
const qualities: RenderQuality[] = ['auto', 'performance', 'balanced', 'cinematic'];

function isRenderQuality(value: string | null): value is RenderQuality {
  return value !== null && qualities.includes(value as RenderQuality);
}

function readPreference(): RenderQuality {
  if (typeof window === 'undefined') return 'auto';
  try {
    const stored = window.localStorage.getItem(storageKey);
    return isRenderQuality(stored) ? stored : 'auto';
  } catch {
    return 'auto';
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === storageKey) listener();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

export function useRenderQualityPreference(): RenderQuality {
  return useSyncExternalStore(subscribe, readPreference, () => 'auto');
}

export function setRenderQualityPreference(quality: RenderQuality): void {
  try {
    window.localStorage.setItem(storageKey, quality);
  } catch {
    // Keep the setting usable for the current session when storage is unavailable.
  }
  for (const listener of listeners) listener();
}

export function nextRenderQuality(quality: RenderQuality): RenderQuality {
  const index = qualities.indexOf(quality);
  return qualities[(index + 1) % qualities.length];
}

export function renderQualityLabel(quality: RenderQuality): string {
  return {
    auto: '自动',
    performance: '性能',
    balanced: '均衡',
    cinematic: '精细',
  }[quality];
}

export function suggestedRenderQuality(): ResolvedRenderQuality {
  if (typeof window === 'undefined') return 'balanced';
  const device = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  const cores = navigator.hardwareConcurrency || 4;
  const memory = device.deviceMemory ?? 8;
  const narrowTouch = window.matchMedia('(max-width: 760px) and (pointer: coarse)').matches;
  if (device.connection?.saveData || memory <= 4 || cores <= 4 || narrowTouch) return 'performance';
  if (memory >= 16 && cores >= 12 && window.devicePixelRatio >= 1.25 && !narrowTouch) return 'cinematic';
  return 'balanced';
}

export function resolveRenderProfile(preference: RenderQuality): RenderProfile {
  const resolved = preference === 'auto' ? suggestedRenderQuality() : preference;
  if (resolved === 'performance') {
    return { resolved, pixelRatioCap: 1, shadows: false, antialias: false, label: '性能' };
  }
  if (resolved === 'cinematic') {
    return { resolved, pixelRatioCap: 1.5, shadows: true, antialias: true, label: '精细' };
  }
  return { resolved, pixelRatioCap: 1.25, shadows: true, antialias: false, label: '均衡' };
}

export function useRenderProfile(): RenderProfile {
  const preference = useRenderQualityPreference();
  return resolveRenderProfile(preference);
}
