import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';

export const realPcPreviewParts = ['cpu', 'gpu', 'motherboard', 'memory', 'storage', 'psu', 'cooler', 'case'] as const;
export type RealPcPreviewPart = typeof realPcPreviewParts[number];
export type RealPcPreviewSelection = Record<RealPcPreviewPart, 'standard' | 'candidate'>;
export type RealPcPreviewDisplay = Record<RealPcPreviewPart, 'standard' | 'candidate' | 'standard-fallback' | 'legacy' | 'unavailable'>;
const standard: RealPcPreviewSelection = { cpu: 'standard', gpu: 'standard', motherboard: 'standard', memory: 'standard', storage: 'standard', psu: 'standard', cooler: 'standard', case: 'standard' };
type PreviewContext = {
  selection: RealPcPreviewSelection;
  resourceKey: string;
  display: RealPcPreviewDisplay | null;
  reportDisplay: (key: string, display: RealPcPreviewDisplay) => void;
  clearDisplay: (key: string) => void;
  select: (part: RealPcPreviewPart, value: RealPcPreviewSelection[RealPcPreviewPart]) => void;
  reset: () => void;
};
const Context = createContext<PreviewContext | null>(null);
export const useOptionalRealPcPreview = () => useContext(Context);

export function RealPcPreviewProvider({ children }: { children: ReactNode }) {
  const [selection, setSelection] = useState<RealPcPreviewSelection>({ ...standard });
  const resourceKey = realPcPreviewParts.map(part => `${part}:${selection[part]}`).join('|');
  const currentKey = useRef(resourceKey);
  currentKey.current = resourceKey;
  const [reported, setReported] = useState<{ key: string; display: RealPcPreviewDisplay } | null>(null);
  const reportDisplay = useCallback((key: string, display: RealPcPreviewDisplay) => {
    if (currentKey.current === key) setReported({ key, display });
  }, []);
  const clearDisplay = useCallback((key: string) => {
    if (currentKey.current === key) setReported(null);
  }, []);
  const value = useMemo<PreviewContext>(() => ({
    selection,
    resourceKey,
    display: reported?.key === resourceKey ? reported.display : null,
    reportDisplay,
    clearDisplay,
    select: (part, next) => { setReported(null); setSelection(current => ({ ...current, [part]: next })); },
    reset: () => { setReported(null); setSelection({ ...standard }); },
  }), [selection, resourceKey, reported, reportDisplay, clearDisplay]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useRealPcPreview() {
  const context = useContext(Context);
  if (!context) throw new Error('RealPcPreviewProvider is required');
  return context;
}
