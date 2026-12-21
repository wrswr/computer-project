export type ComponentId = 'cooling' | 'cpu' | 'gpu' | 'memory' | 'storage' | 'psu' | 'motherboard' | 'case';
export type ClinicComponentId = ComponentId | 'network' | 'networkCable' | 'networkDriver' | 'wifiAntenna' | 'storageLink' | 'storageHeatsink' | 'gpuPcieSlot' | 'gpuVrm' | 'gpuMemory' | 'dimmChannel' | 'radiatorFins' | 'dustFilter' | 'heatPipe' | 'usbCable' | 'usbPdCable' | 'usbPdController' | 'sataCable' | 'gpuPowerCable' | 'cpuPowerCable' | 'atxPowerCable' | 'display' | 'displayCable' | 'displayPanelCable' | 'displayDock' | 'battery' | 'batteryManagement' | 'waterPump' | 'cmosBattery' | 'adapter' | 'dcJack' | 'firmware' | 'operatingSystem' | 'driver' | 'fan';

export type SimulationMetrics = {
  fps: number;
  gpuRenderFps?: number;
  cpuUtilization: number;
  cpuTemperature: number;
  cpuThrottle: number;
  gpuUtilization: number;
  vramUtilization?: number;
  gpuMemoryOverflowGb?: number;
  gpuVrmTemperatureC?: number;
  gpuVrmPowerLimitPercent?: number;
  gpuVrmCoolingEfficiencyPercent?: number;
  gpuMemoryTemperatureC?: number;
  gpuMemoryRetryPercent?: number;
  gpuMemoryStallPercent?: number;
  gpuMemoryCoolingEfficiencyPercent?: number;
  memoryUtilization?: number;
  memoryCommitChargeGb?: number;
  memoryCommitLimitGb?: number;
  memoryCommitPercent?: number;
  applicationLaunchBlocked?: boolean;
  storageActivity?: number;
  gpuPowerLimit?: number;
  systemPowerW?: number;
  powerHeadroomW?: number;
  bootStatus?: string;
  fanRpm?: number;
  networkLatencyMs?: number;
  packetLossPercent?: number;
  networkLinkSpeedMbps?: number;
  networkLinkErrorsPercent?: number;
  usbPdCableRatedPowerW?: number;
  usbPdNegotiatedPowerW?: number;
  networkDriverCapacityPercent?: number;
  chipsetDriverCpuLimitPercent?: number;
  wifiSignalDbm?: number;
  wifiNegotiatedSpeedMbps?: number;
  storageLinkMaxReadMbps?: number;
  storageControllerTemperatureC?: number;
  storageThermalThrottlePercent?: number;
  storageHeatsinkEfficiencyPercent?: number;
  storageThermallyLimitedReadMbps?: number;
  storageMediaHealthPercent?: number;
  storageMediaRetryPercent?: number;
  storageMediaReadCapacityMbps?: number;
  gpuPcieLinkCapacityGbps?: number;
  gpuPcieTransferDemandGbps?: number;
  gpuPcieLinkUtilizationPercent?: number;
  gpuPcieGeneration?: number;
  gpuPcieLaneCount?: number;
  memoryChannelCount?: number;
  memoryBandwidthCapacityGbps?: number;
  memoryBandwidthDemandGbps?: number;
  memoryBandwidthUtilizationPercent?: number;
  heatsinkEfficiencyPercent?: number;
  intakeAirflowEfficiencyPercent?: number;
  heatPipeTransferEfficiencyPercent?: number;
  usbStorageLinkMaxReadMbps?: number;
  sataStorageLinkMaxReadMbps?: number;
  gpuPowerConnectorIntegrityPercent?: number;
  cpuPowerConnectorIntegrityPercent?: number;
  atxMainPowerIntegrityPercent?: number;
  storageDriverReadCapacityMbps?: number;
  storageDriverDmaEnabled?: boolean;
  applicationWriteAllowed?: boolean;
  dnsResolutionMs?: number;
  networkServerReachable?: boolean;
  osCpuPerformanceLimitPercent?: number;
  processAffinityAllowedLogicalProcessors?: number;
  processAffinitySystemLogicalProcessors?: number;
  displayRefreshHz?: number;
  displayCableMaxRefreshHz?: number;
  displayDockMaxRefreshHz?: number;
  batteryManagementCapacityPercent?: number;
  waterPumpRpm?: number;
  coolantFlowPercent?: number;
};

export type BenchmarkResult = SimulationMetrics & {
  seed: number;
  causeChain: string[];
  summary: string;
};

export type ComponentCondition = 'root' | 'complication' | 'normal';
export type RepairDomain = 'hardware' | 'software' | 'firmware' | 'configuration';

export type DiagnosisChoice = {
  id: ClinicComponentId;
  label: string;
  clue: string;
};

export type ReplacementPlan = {
  category: 'cpu' | 'memory' | 'storage' | 'psu' | 'battery' | 'adapter' | 'batteryManagement' | 'waterPump' | 'miniPcFan';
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
  rootCause: ClinicComponentId;
  rootCauses?: ClinicComponentId[];
  rootCauseExplanations?: Partial<Record<ClinicComponentId, string>>;
  componentConditions: Partial<Record<ClinicComponentId, ComponentCondition>>;
  initialMetrics: SimulationMetrics;
  repairedMetrics: SimulationMetrics;
  partReadings: Partial<Record<ClinicComponentId, PartReading>>;
  choices: DiagnosisChoice[];
  wrongFeedback: Partial<Record<ClinicComponentId, string>>;
  causeChain: {
    initial: string[];
    repaired: string[];
  };
  replacementPlan?: ReplacementPlan;
  /** Physical device family; omitted legacy cases use a desktop tower. */
  deviceFormFactor?: 'desktop' | 'laptop' | 'mini-pc';
  /** Laptop battery cases must pass this same-workload runtime threshold. */
  targetBatteryRuntimeMinutes?: number;
  /** Network service cases may use latency/loss goals instead of FPS alone. */
  targetNetworkLatencyMs?: number;
  targetPacketLossPercent?: number;
  /** Optional evidence and action choices for virtual software/firmware service. */
  maintenanceConsole?: {
    station: string;
    evidence: string[];
    actions: Array<{ id: string; label: string; detail: string; correct: boolean; feedback: string }>;
  };
  repair: {
    /** Hardware-bench actions physically remove/service a component; system-console actions change settings, firmware, or software. */
    workflow: 'hardware-bench' | 'system-console' | 'in-place-service';
    /** Optional for legacy published cases; new cases declare the player's repair discipline explicitly. */
    domain?: RepairDomain;
    title: string;
    detail: string;
    time: string;
    confirmation: string;
    pendingStatus: string;
    repairedStatus: string;
    /** Safety steps that must be explicitly completed before the bench action can proceed. */
    preRepairChecks?: Array<{ id: string; label: string }>;
  };
  completionMessage: string;
  hint: string;
};

export function getRootCauses(gameCase: Pick<GameCase, 'rootCause' | 'rootCauses'>): ClinicComponentId[] {
  return [...new Set([gameCase.rootCause, ...(gameCase.rootCauses ?? [])])];
}
