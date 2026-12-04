export type ComponentId = 'cooling' | 'cpu' | 'gpu' | 'memory' | 'storage' | 'psu' | 'motherboard' | 'case';

export type SimulationMetrics = {
  fps: number;
  cpuUtilization: number;
  cpuTemperature: number;
  cpuThrottle: number;
  gpuUtilization: number;
  memoryUtilization?: number;
  storageActivity?: number;
  gpuPowerLimit?: number;
  bootStatus?: string;
};

export type BenchmarkResult = SimulationMetrics & {
  seed: number;
  causeChain: string[];
  summary: string;
};

export type ComponentCondition = 'root' | 'complication' | 'normal';

export type DiagnosisChoice = {
  id: ComponentId;
  label: string;
  clue: string;
};

export type ReplacementPlan = {
  category: 'cpu' | 'memory' | 'storage' | 'psu';
  optionPartIds: string[];
  compatiblePartIds: string[];
  rejectionReasons: Record<string, string>;
};

export type PartReading = {
  role: string;
  initial: string;
  pending: string;
  repaired: string;
  currentConfiguration?: string;
  normalReference?: string;
  causeExplanation?: string;
  treatmentAdvice?: string;
  status: {
    initial: string;
    pending: string;
    repaired: string;
  };
};

export type GameCase = {
  id: string;
  name: string;
  headline: [string, string];
  description: string;
  symptom: string;
  targetFps: number;
  seed: number;
  rootCause: ComponentId;
  rootCauses?: ComponentId[];
  rootCauseExplanations?: Partial<Record<ComponentId, string>>;
  componentConditions: Partial<Record<ComponentId, ComponentCondition>>;
  initialMetrics: SimulationMetrics;
  repairedMetrics: SimulationMetrics;
  partReadings: Partial<Record<ComponentId, PartReading>>;
  choices: DiagnosisChoice[];
  wrongFeedback: Partial<Record<ComponentId, string>>;
  causeChain: {
    initial: string[];
    repaired: string[];
  };
  replacementPlan?: ReplacementPlan;
  repair: {
    /** Hardware-bench actions physically remove/service a component; system-console actions change settings, firmware, or software. */
    workflow: 'hardware-bench' | 'system-console' | 'in-place-service';
    title: string;
    detail: string;
    time: string;
    confirmation: string;
    pendingStatus: string;
    repairedStatus: string;
  };
  completionMessage: string;
  hint: string;
};

export function getRootCauses(gameCase: Pick<GameCase, 'rootCause' | 'rootCauses'>): ComponentId[] {
  return [...new Set([gameCase.rootCause, ...(gameCase.rootCauses ?? [])])];
}
