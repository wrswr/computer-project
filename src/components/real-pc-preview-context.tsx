import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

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
  [P in RealPcPreviewPart]: 'standard' | 'candidate' | (P extends 'motherboard' | 'psu' | 'cooler' | 'case' | 'sidePanel' ? 'pbr' : never);
};
type DisplayState = 'standard' | 'candidate' | 'standard-fallback' | 'legacy' | 'unavailable';
export type RealPcPreviewDisplay = {
  [P in RealPcPreviewPart]: DisplayState | (P extends 'motherboard' | 'psu' | 'cooler' | 'case' | 'sidePanel' ? 'pbr' : never);
};
function createDefaultSelection(psuCandidate: boolean, motherboardPbr: boolean): RealPcPreviewSelection {
  return { cpu: 'standard', gpu: 'standard', motherboard: motherboardPbr ? 'pbr' : 'standard', memory: 'standard', storage: 'standard', psu: psuCandidate ? 'candidate' : 'standard', cooler: 'standard', case: 'standard', sidePanel: 'standard', backPanel: 'standard', powerCabling: 'standard' };
}
type PreviewContext = {
  selection: RealPcPreviewSelection;
  isDefault: boolean;
  productShowcaseActive: boolean;
  resourceKey: string;
  display: RealPcPreviewDisplay | null;
  reportDisplay: (key: string, display: RealPcPreviewDisplay) => void;
  clearDisplay: (key: string) => void;
  select: <P extends RealPcPreviewPart>(part: P, value: RealPcPreviewSelection[P]) => void;
  applyProductShowcase: (options?: {
    preserveParts?: readonly RealPcPreviewPart[];
    standardParts?: readonly RealPcPreviewPart[];
    pbrParts?: readonly RealPcPreviewPart[];
  }) => void;
  reset: () => void;
};
const Context = createContext<PreviewContext | null>(null);
export const useOptionalRealPcPreview = () => useContext(Context);

export function RealPcPreviewProvider({ children, defaultPsuCandidate = true, defaultMotherboardPbr = false, defaultOverrides }: { children: ReactNode; defaultPsuCandidate?: boolean; defaultMotherboardPbr?: boolean; defaultOverrides?: Partial<RealPcPreviewSelection> }) {
  const defaultSelection = useMemo(() => ({ ...createDefaultSelection(defaultPsuCandidate, defaultMotherboardPbr), ...defaultOverrides }), [defaultMotherboardPbr, defaultOverrides, defaultPsuCandidate]);
  const previousDefault = useRef(defaultSelection);
  const [selection, setSelection] = useState<RealPcPreviewSelection>(() => ({ ...defaultSelection }));
  const [manualParts, setManualParts] = useState<ReadonlySet<RealPcPreviewPart>>(() => new Set());
  const [productShowcaseActive, setProductShowcaseActive] = useState(false);
  useEffect(() => {
    const previous = previousDefault.current;
    if (previous === defaultSelection) return;
    setSelection(current => {
      let changed = false;
      const next = { ...current };
      for (const part of realPcPreviewParts) {
        if (!manualParts.has(part) && current[part] === previous[part] && current[part] !== defaultSelection[part]) {
          Object.assign(next, { [part]: defaultSelection[part] });
          changed = true;
        }
      }
      return changed ? next : current;
    });
    previousDefault.current = defaultSelection;
  }, [defaultSelection, manualParts]);
  const isDefault = manualParts.size === 0 && realPcPreviewParts.every(part => selection[part] === defaultSelection[part]);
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
    isDefault,
    productShowcaseActive,
    resourceKey,
    display: reported?.key === resourceKey ? reported.display : null,
    reportDisplay,
    clearDisplay,
    select: (part, next) => {
      if (next === 'pbr' && part !== 'motherboard' && part !== 'psu' && part !== 'cooler' && part !== 'case' && part !== 'sidePanel') return;
      if (next === 'candidate' && !realPcPreviewOptions.some(option => option.id === part && option.candidateAvailable)) return;
      setReported(null);
      setProductShowcaseActive(false);
      setManualParts(current => new Set([...current, part]));
      setSelection(current => ({ ...current, [part]: next }));
    },
    applyProductShowcase: ({ preserveParts = [], standardParts = [], pbrParts = [] } = {}) => {
      const preserved = new Set(preserveParts);
      const forcedStandard = new Set(standardParts);
      const requestedPbr = new Set(pbrParts);
      setReported(null);
      setSelection(current => {
        const next = { ...current };
        for (const part of realPcPreviewParts) {
          if (preserved.has(part)) continue;
          if (forcedStandard.has(part)) {
            Object.assign(next, { [part]: 'standard' });
            continue;
          }
          const option = realPcPreviewOptions.find(candidate => candidate.id === part);
          if (!option?.candidateAvailable) continue;
          const pbrAllowed = requestedPbr.has(part) &&
            (part === 'motherboard' || part === 'psu' || part === 'cooler' || part === 'case' || part === 'sidePanel');
          Object.assign(next, { [part]: pbrAllowed ? 'pbr' : 'candidate' });
        }
        return next;
      });
      setManualParts(new Set(realPcPreviewParts));
      setProductShowcaseActive(true);
    },
    reset: () => {
      setReported(null);
      setManualParts(new Set());
      setSelection({ ...defaultSelection });
      setProductShowcaseActive(false);
    },
  }), [selection, isDefault, productShowcaseActive, resourceKey, reported, reportDisplay, clearDisplay, defaultSelection]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useRealPcPreview() {
  const context = useContext(Context);
  if (!context) throw new Error('RealPcPreviewProvider is required');
  return context;
}
