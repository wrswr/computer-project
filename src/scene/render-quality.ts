import { useSyncExternalStore } from 'react';

export type RenderQuality = 'auto' | 'performance' | 'balanced' | 'cinematic';
export type ResolvedRenderQuality = Exclude<RenderQuality, 'auto'>;

export type RenderProfile = {
  resolved: ResolvedRenderQuality;
  autoAdjusted: boolean;
  pixelRatioCap: number;
  shadows: boolean;
  antialias: boolean;
  label: string;
};

const storageKey = 'pc-world.render-quality.v1';
const listeners = new Set<() => void>();
const qualities: RenderQuality[] = ['auto', 'performance', 'balanced', 'cinematic'];
let automaticOverride: ResolvedRenderQuality | null = null;
let lowFrameWindows = 0;
let healthyFrameWindows = 0;

function resetAdaptiveWindows(): void {
  lowFrameWindows = 0;
  healthyFrameWindows = 0;
}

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
    if (event.key !== storageKey) return;
    automaticOverride = null;
    resetAdaptiveWindows();
    listener();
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
  automaticOverride = null;
  resetAdaptiveWindows();
  for (const listener of listeners) listener();
}

/** Called once per four-second render window by a monitor inside the active R3F canvas. */
export function recordRenderPerformance(framesPerSecond: number): void {
  if (readPreference() !== 'auto' || !Number.isFinite(framesPerSecond)) return;
  const suggested = suggestedRenderQuality();
  const current = automaticOverride ?? suggested;

  if (framesPerSecond < 40) {
    if (current === 'performance') {
      resetAdaptiveWindows();
      return;
    }
    lowFrameWindows += 1;
    healthyFrameWindows = 0;
    if (lowFrameWindows < 2) return;

    lowFrameWindows = 0;
    automaticOverride = current === 'cinematic' ? 'balanced' : 'performance';
    resetAdaptiveWindows();
    for (const listener of listeners) listener();
    return;
  }

  lowFrameWindows = 0;
  const recoveryThreshold = current === 'performance' ? 55 : 58;
  if (framesPerSecond < recoveryThreshold) {
    healthyFrameWindows = 0;
    return;
  }

  healthyFrameWindows += 1;
  const recoveryWindows = current === 'performance' ? 3 : 4;
  if (current === 'cinematic') {
    healthyFrameWindows = 0;
    return;
  }
  if (healthyFrameWindows < recoveryWindows) return;

  automaticOverride = current === 'performance' ? 'balanced' : 'cinematic';
  resetAdaptiveWindows();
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
  // Do not inspect host CPU, RAM, display scale, or network settings. Automatic
  // mode starts from the same baseline and adapts only to frames measured in
  // the active game canvas.
  return 'balanced';
}

export function resolveRenderProfile(preference: RenderQuality, autoOverride = automaticOverride): RenderProfile {
  const suggested = suggestedRenderQuality();
  const resolved = preference === 'auto' ? autoOverride ?? suggested : preference;
  const autoAdjusted = preference === 'auto' && resolved !== suggested;
  if (resolved === 'performance') {
    return { resolved, autoAdjusted, pixelRatioCap: 1, shadows: false, antialias: false, label: '性能' };
  }
  if (resolved === 'cinematic') {
    return { resolved, autoAdjusted, pixelRatioCap: 1.5, shadows: true, antialias: true, label: '精细' };
  }
  return { resolved, autoAdjusted, pixelRatioCap: 1.25, shadows: true, antialias: false, label: '均衡' };
}

export function useRenderProfile(): RenderProfile {
  const preference = useRenderQualityPreference();
  const autoOverride = useSyncExternalStore(subscribe, () => automaticOverride, () => null);
  return resolveRenderProfile(preference, autoOverride);
}
