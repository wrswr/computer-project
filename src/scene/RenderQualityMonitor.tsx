import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { recordRenderPerformance, useRenderQualityPreference } from './render-quality';

const sampleWindowSeconds = 4;

export function RenderQualityMonitor({ onDemand = false }: { onDemand?: boolean }) {
  const preference = useRenderQualityPreference();
  const sample = useRef({ seconds: 0, frames: 0 });

  useFrame((_, delta) => {
    // A demand-rendered canvas can sleep between interactions. Idle time is
    // not a slow frame and must not affect automatic quality selection.
    if (preference !== 'auto' || document.hidden || !Number.isFinite(delta) || delta <= 0 || (onDemand && delta > 0.25)) {
      sample.current.seconds = 0;
      sample.current.frames = 0;
      return;
    }
    sample.current.seconds += delta;
    sample.current.frames += 1;
    if (sample.current.seconds < sampleWindowSeconds) return;
    recordRenderPerformance(sample.current.frames / sample.current.seconds);
    sample.current.seconds = 0;
    sample.current.frames = 0;
  });

  return null;
}
