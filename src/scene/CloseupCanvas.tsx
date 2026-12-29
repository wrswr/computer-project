import type { CanvasProps } from '@react-three/fiber';
import { GameCanvas } from './GameCanvas';
import { useRenderProfile } from './render-quality';
import { StudioEnvironment } from './StudioEnvironment';

export function CloseupCanvas({ children, ...props }: Omit<CanvasProps, 'dpr' | 'gl' | 'ref'>) {
  const profile = useRenderProfile();
  // Antialiasing is fixed at WebGL context creation. Remount only the canvas.
  return <GameCanvas
    {...props}
    key={profile.resolved}
    dpr={[1, profile.pixelRatioCap]}
    gl={{ antialias: profile.antialias, powerPreference: profile.resolved === 'performance' ? 'low-power' : 'high-performance' }}
  >
    <StudioEnvironment />
    {children}
  </GameCanvas>;
}
