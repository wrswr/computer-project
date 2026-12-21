import { RealPcAssetBoundary } from './realPcV42/RealPcAssetBoundary';
import { RealPcModelEntry } from './RealPcModelEntry';
import { Component, useEffect, type ReactNode } from 'react';

const referenceProgress: Record<string, number> = {
  sidePanel: 0,
  backPanel: 1,
  motherboard: 1,
  cpu: 1,
  memory: 1,
  storage: 1,
  cooler: 1,
  psu: 1,
  gpu: 1,
  powerCabling: 1,
};

/** Generic desktop ATX reference only; it is not the current clinic machine. */
class ReferenceErrorBoundary extends Component<{ children: ReactNode; onFailure: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onFailure(); }
  render() { return this.state.failed ? null : this.props.children; }
}

function ReferenceStatus({ loaded, onStatus }: { loaded: boolean; onStatus: (status: 'loading' | 'ready') => void }) {
  useEffect(() => { onStatus(loaded ? 'ready' : 'loading'); }, [loaded, onStatus]);
  return null;
}

/** Generic desktop ATX reference only. Center it on the clinic orbit target. */
export function ClinicAtxReference({ onStatus, onFailure }: { onStatus: (status: 'loading' | 'ready') => void; onFailure: () => void }) {
  return <ReferenceErrorBoundary onFailure={onFailure}>
    <RealPcAssetBoundary fallback={<ReferenceStatus loaded={false} onStatus={onStatus} />}>
      <group position={[0, 1.45, 0.18]} scale={0.8}>
        <RealPcModelEntry progress={referenceProgress} selected={null} onPick={() => undefined} />
        <ReferenceStatus loaded onStatus={onStatus} />
      </group>
    </RealPcAssetBoundary>
  </ReferenceErrorBoundary>;
}
