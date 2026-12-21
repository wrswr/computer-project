import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';

export const realPcPreviewParts = ['cpu', 'gpu', 'motherboard', 'memory', 'storage'] as const;
export type RealPcPreviewPart = typeof realPcPreviewParts[number];
export type RealPcPreviewSelection = Record<RealPcPreviewPart, 'standard' | 'candidate'>;
const standard: RealPcPreviewSelection = { cpu: 'standard', gpu: 'standard', motherboard: 'standard', memory: 'standard', storage: 'standard' };
type PreviewContext = {
  selection: RealPcPreviewSelection;
  resourceKey: string;
  select: (part: RealPcPreviewPart, value: RealPcPreviewSelection[RealPcPreviewPart]) => void;
  reset: () => void;
};
const Context = createContext<PreviewContext | null>(null);
export const useOptionalRealPcPreview = () => useContext(Context);

export function RealPcPreviewProvider({ children }: { children: ReactNode }) {
  const [selection, setSelection] = useState<RealPcPreviewSelection>({ ...standard });
  const value = useMemo<PreviewContext>(() => ({
    selection,
    resourceKey: realPcPreviewParts.map(part => `${part}:${selection[part]}`).join('|'),
    select: (part, next) => setSelection(current => ({ ...current, [part]: next })),
    reset: () => setSelection({ ...standard }),
  }), [selection]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useRealPcPreview() {
  const context = useContext(Context);
  if (!context) throw new Error('RealPcPreviewProvider is required');
  return context;
}
