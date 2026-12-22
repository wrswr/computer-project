import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';

export const realPcPreviewParts = ['cpu', 'gpu', 'motherboard', 'memory', 'storage', 'psu', 'cooler', 'case', 'sidePanel', 'backPanel', 'powerCabling'] as const;
export type RealPcPreviewPart = typeof realPcPreviewParts[number];
// Only wired parts participate in selection and resource keys. Enable a reserved
// option after its loader, fallback status and standard selection are wired.
export const realPcPreviewOptions = [
  { id: 'cpu', label: 'CPU', candidateAvailable: true },
  { id: 'gpu', label: '显卡', candidateAvailable: true },
  { id: 'motherboard', label: '主板', candidateAvailable: true },
  { id: 'memory', label: 'DDR5 内存', candidateAvailable: true },
  { id: 'storage', label: 'M.2 SSD', candidateAvailable: true },
  { id: 'psu', label: '电源 PSU', candidateAvailable: true },
  { id: 'cooler', label: 'CPU 散热器', candidateAvailable: true },
  { id: 'case', label: '机箱机架', candidateAvailable: true },
  { id: 'sidePanel', label: '独立侧板', candidateAvailable: true },
  { id: 'backPanel', label: '背线盖板', candidateAvailable: true },
  { id: 'powerCabling', label: '供电线束', candidateAvailable: true },
] as const;
export function isRealPcPreviewPart(id: string): id is RealPcPreviewPart {
  return realPcPreviewParts.some(part => part === id);
}
export type RealPcPreviewSelection = {
  [P in RealPcPreviewPart]: 'standard' | 'candidate' | (P extends 'motherboard' | 'psu' ? 'pbr' : never);
};
type DisplayState = 'standard' | 'candidate' | 'standard-fallback' | 'legacy' | 'unavailable';
export type RealPcPreviewDisplay = {
  [P in RealPcPreviewPart]: DisplayState | (P extends 'motherboard' | 'psu' ? 'pbr' : never);
};
const standard: RealPcPreviewSelection = { cpu: 'standard', gpu: 'standard', motherboard: 'standard', memory: 'standard', storage: 'standard', psu: 'standard', cooler: 'standard', case: 'standard', sidePanel: 'standard', backPanel: 'standard', powerCabling: 'standard' };
type PreviewContext = {
  selection: RealPcPreviewSelection;
  resourceKey: string;
  display: RealPcPreviewDisplay | null;
  reportDisplay: (key: string, display: RealPcPreviewDisplay) => void;
  clearDisplay: (key: string) => void;
  select: <P extends RealPcPreviewPart>(part: P, value: RealPcPreviewSelection[P]) => void;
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
    select: (part, next) => {
      if (next === 'pbr' && part !== 'motherboard' && part !== 'psu') return;
      if (next === 'candidate' && !realPcPreviewOptions.some(option => option.id === part && option.candidateAvailable)) return;
      setReported(null);
      setSelection(current => ({ ...current, [part]: next }));
    },
    reset: () => { setReported(null); setSelection({ ...standard }); },
  }), [selection, resourceKey, reported, reportDisplay, clearDisplay]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useRealPcPreview() {
  const context = useContext(Context);
  if (!context) throw new Error('RealPcPreviewProvider is required');
  return context;
}
