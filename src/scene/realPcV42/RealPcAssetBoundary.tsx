import { createContext, Suspense, useContext, useEffect, useState, type ReactNode } from 'react';
import type { ModelAttempt } from './modelResource';

// Own the in-flight load above Suspense. Suspended children may never run an effect.
function createOwner() {
  let mounted = false;
  let activate!: () => void;
  const ready = new Promise<void>(resolve => { activate = resolve; });
  let committed: ModelAttempt | undefined;
  let incoming: ModelAttempt | undefined;
  let occupants = 0;
  function releaseIfEmpty() {
    // Allow a fallback, the resolved model, or StrictMode to take over in this commit.
    queueMicrotask(() => {
      if (mounted && occupants > 0) return;
      incoming?.dispose();
      committed?.dispose();
      incoming = committed = undefined;
    });
  }
  return {
    occupy() {
      occupants++;
      return () => {
        occupants--;
        releaseIfEmpty();
      };
    },
    mount() {
      mounted = true;
      activate();
      return () => {
        mounted = false;
        releaseIfEmpty();
      };
    },
    attempt(key: string, create: () => ModelAttempt) {
      if (!mounted) throw ready;
      if (committed?.key === key) return committed;
      if (incoming?.key !== key) {
        incoming?.dispose();
        incoming = create();
      }
      return incoming;
    },
    commit(next: ModelAttempt) {
      if (next === incoming) {
        committed?.dispose();
        committed = next;
        incoming = undefined;
      } else if (next === committed) {
        incoming?.dispose();
        incoming = undefined;
      }
    },
  };
}

const Owner = createContext<ReturnType<typeof createOwner> | null>(null);
export const useModelOwner = () => useContext(Owner);

function PendingModel() {
  const owner = useModelOwner()!;
  useEffect(owner.occupy, [owner]);
  return null;
}

/** One ATX model per boundary. Keep the first-draw observer inside the same Suspense. */
export function RealPcAssetBoundary({ children, fallback }: { children: ReactNode; fallback: ReactNode }) {
  const [owner] = useState(createOwner);
  useEffect(owner.mount, [owner]);
  return (
    <Owner.Provider value={owner}>
      <Suspense fallback={<><PendingModel />{fallback}</>}>{children}</Suspense>
    </Owner.Provider>
  );
}
