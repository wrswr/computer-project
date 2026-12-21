import type { ComponentId } from '../game/types';
import { simulateStorageThermals } from './storage-thermal.ts';
import * as simulationV1 from './engine-v1.ts';

export { fingerprintStringsMatch, simulationFingerprint } from './fingerprint.ts';

export const LEGACY_SIMULATION_RULES_VERSION = 'pc-world-sim-1';
export const SIMULATION_RULES_VERSION = 'pc-world-sim-2';
export const SIMULATION_STEP_MS = 100;
export function isSupportedSimulationRulesVersion(value: unknown): value is ComputerState['rulesVersion'] {
  return value === LEGACY_SIMULATION_RULES_VERSION || value === SIMULATION_RULES_VERSION;
}
const MAX_EVENT_HISTORY = 500;

export type SimulationComponentId = ComponentId | 'network' | 'firmware' | 'operatingSystem' | 'driver' | 'display';
export type LaptopPowerComponentId = 'battery' | 'batteryManagement' | 'adapter' | 'usbPdController';
type ConfigurableComponentId = SimulationComponentId | LaptopPowerComponentId;
export type SimulationWorld =
  | 'overview' | 'cpu' | 'gpu' | 'memory' | 'storage' | 'cooling' | 'psu' | 'motherboard' | 'case'
  | 'network' | 'firmware' | 'operatingSystem' | 'driver' | 'display';
export type WorkloadId = 'desktop' | 'game-1080p' | 'creator-4k' | 'network-lab' | 'boot-check';
export type ExperimentVariable = 'resolution-scale' | 'working-set-gb' | 'texture-workset-gb' | 'storage-free-space-gb' | 'fan-curve' | 'network-distance-km';
export const simulationVariableBounds: Record<ExperimentVariable, readonly [number, number]> = {
  'resolution-scale': [0.5, 2],
  'working-set-gb': [1, 64],
  'texture-workset-gb': [0.5, 64],
  'storage-free-space-gb': [0, 10_000],
  'fan-curve': [0, 100],
  'network-distance-km': [1, 5000],
};
export type CpuCacheAccessPattern = 'repeated' | 'sequential' | 'random';

export type PortablePowerMetrics = {
  batteryRuntimeMinutes: number;
  batteryChargePercent: number;
  adapterAvailablePowerW: number;
  portablePowerDemandW: number;
  portablePowerRatio: number;
  portablePowerLimited: boolean;
};

export type SimulationMetrics = {
  fps: number;
  gpuRenderFps?: number;
  cpuUtilization: number;
  cpuCacheHitRatePercent?: number;
  cpuCacheAverageAccessNs?: number;
  cpuCacheEffectiveCapacityPercent?: number;
  cpuTemperature: number;
  cpuThrottle: number;
  gpuUtilization: number;
  memoryUtilization: number;
  memoryCommitChargeGb?: number;
  memoryCommitLimitGb?: number;
  memoryCommitPercent?: number;
  applicationLaunchBlocked?: boolean;
  vramUtilization: number;
  gpuMemoryOverflowGb: number;
  storageActivity: number;
  storageFreeSpaceGb: number;
  storageControllerTemperatureC?: number;
  storageThermalThrottlePercent?: number;
  storageHeatsinkEfficiencyPercent?: number;
  storageThermallyLimitedReadMbps?: number;
  storageMediaHealthPercent?: number;
  storageMediaRetryPercent?: number;
  storageMediaReadCapacityMbps?: number;
  writeFailure: boolean;
  gpuPowerLimit: number;
  gpuVrmTemperatureC?: number;
  gpuVrmPowerLimitPercent?: number;
  gpuVrmCoolingEfficiencyPercent?: number;
  gpuMemoryTemperatureC?: number;
  gpuMemoryRetryPercent?: number;
  gpuMemoryStallPercent?: number;
  gpuMemoryCoolingEfficiencyPercent?: number;
  gpuPowerConnectorIntegrityPercent?: number;
  cpuPowerConnectorIntegrityPercent?: number;
  atxMainPowerIntegrityPercent?: number;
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
  networkLatencyMs: number;
  packetLossPercent: number;
  systemPowerW: number;
  powerHeadroomW: number;
  stabilityScore: number;
  bootStatus: '就绪' | '主板自检失败' | '固件检查失败' | '未找到启动设备' | '驱动未就绪' | '启动顺序丢失';
  fanRpm?: number;
  waterPumpRpm?: number;
  coolantFlowPercent?: number;
  vrmTemperatureC?: number;
  vrmPowerLimitPercent?: number;
  cmosBatteryVoltageV?: number;
  firmwareSettingsRetained?: boolean;
  networkLinkSpeedMbps?: number;
  networkLinkErrorsPercent?: number;
  networkDriverCapacityPercent?: number;
  chipsetDriverCpuLimitPercent?: number;
  wifiSignalDbm?: number;
  wifiNegotiatedSpeedMbps?: number;
  storageLinkMaxReadMbps?: number;
  usbStorageLinkMaxReadMbps?: number;
  sataStorageLinkMaxReadMbps?: number;
  storageDriverReadCapacityMbps?: number;
  storageDriverDmaEnabled?: boolean;
  applicationWriteAllowed?: boolean;
  dnsResolutionMs?: number;
  networkServerReachable?: boolean;
  networkPolicyAllowsGameService?: boolean;
  osCpuPerformanceLimitPercent?: number;
  processAffinityAllowedLogicalProcessors?: number;
  processAffinitySystemLogicalProcessors?: number;
  processDeadlockDetected?: boolean;
  blockedProcessCount?: number;
  deadlockCycleLength?: number;
  processStarvationDetected?: boolean;
  processForegroundCpuSharePercent?: number;
  processSchedulerQueueDelayMs?: number;
  displayRefreshHz?: number;
  displayCableMaxRefreshHz?: number;
  displayDockMaxRefreshHz?: number;
  /** These fields exist only on laptop simulations to keep old desktop snapshots stable. */
  batteryRuntimeMinutes?: number;
  batteryChargePercent?: number;
  batteryManagementCapacityPercent?: number;
  adapterAvailablePowerW?: number;
  dcInputAvailablePowerW?: number;
  dcInputIntegrityPercent?: number;
  portablePowerDemandW?: number;
  portablePowerRatio?: number;
  portablePowerLimited?: boolean;
  usbPdCableRatedPowerW?: number;
  usbPdNegotiatedPowerW?: number;
};

export type ComputerProfile = {
  cpuCapacity: number;
  gpuCapacity: number;
  vramCapacityGb: number;
  memoryCapacityGb: number;
  storageReadMbps: number;
  psuCapacityW: number;
  coolingCapacityW: number;
  networkBandwidthMbps: number;
  networkBaseLatencyMs: number;
  displayRefreshHz: number;
};

export type SimulationComponent = { installed: boolean; health: number };
export type SimulationComponents = Record<SimulationComponentId, SimulationComponent> &
  Partial<Record<LaptopPowerComponentId, SimulationComponent>>;
export type PortablePowerState = {
  rulesVersion: 'laptop-power-v1' | 'laptop-power-v2';
  mode: 'battery' | 'adapter';
  batteryCapacityWh: number;
  batteryChargePercent: number;
  adapterRatedW: number;
  /** Maximum battery discharge output; absent older snapshots use platform demand. */
  batteryMaxDischargeW?: number;
  /** Optional DC-in connector delivery efficiency; defaults to a healthy 100%. */
  dcInputIntegrityPercent?: number;
  platformDemandW: number;
  minimumRuntimeMinutes?: number;
};
export type ThermalAssemblyState = {
  rulesVersion: 'thermal-assembly-v1';
  fanHealth: number;
  interfaceEfficiency: number;
  heatsinkEfficiency: number;
  /** Optional AIO pump health; absent legacy thermal assemblies keep the original air-cooling model. */
  pumpHealth?: number;
  /** Optional case intake filter airflow; absent legacy states keep unrestricted intake. */
  intakeAirflowEfficiency?: number;
};
export type HeatPipeTransferState = {
  rulesVersion: 'heatpipe-transfer-v1';
  efficiencyPercent: number;
};
export type FileSystemState = {
  rulesVersion: 'filesystem-repair-v1' | 'filesystem-repair-v2';
  mountMode: 'read-write' | 'read-only';
  /** Optional app-folder ACL state; absent legacy snapshots keep their original behavior. */
  applicationWriteAllowed?: boolean;
};
export type StorageLinkState = {
  rulesVersion: 'storage-link-v1';
  laneCount: 1 | 2 | 4;
};
export type UsbStorageLinkState = {
  rulesVersion: 'usb-storage-link-v1';
  negotiatedReadMbps: 35 | 300 | 1200;
};
export type SataStorageLinkState = {
  rulesVersion: 'sata-storage-link-v1';
  negotiatedReadMbps: 150 | 300 | 550;
};
export type StorageControllerDriverState = {
  rulesVersion: 'storage-controller-driver-v1';
  transferMode: 'pio-fallback' | 'dma-enabled';
};
/** Optional boot-critical storage driver binding; absent on historical states. */
export type BootStorageDriverState = {
  rulesVersion: 'boot-storage-driver-v1';
  binding: 'incompatible' | 'matched';
};

export type StorageThermalState = {
  rulesVersion: 'storage-thermal-v1';
  heatsinkEfficiencyPercent: number;
};
/** Optional SSD NAND-media model; absent on old snapshots preserves their storage equation. */
export type StorageMediaState = { rulesVersion: 'storage-media-v1' };
export type GpuPowerConnectorState = {
  rulesVersion: 'gpu-power-connector-v1';
  integrityPercent: number;
};
export type CpuPowerConnectorState = {
  rulesVersion: 'cpu-power-connector-v1';
  integrityPercent: number;
};
export type AtxMainPowerConnectorState = {
  rulesVersion: 'atx-main-power-connector-v1';
  integrityPercent: number;
};
export type MemoryTrainingProfileState = {
  rulesVersion: 'memory-training-profile-v1';
  profile: 'safe-default' | 'unstable-xmp-expo';
};
export type GraphicsRoutingState = {
  rulesVersion: 'graphics-routing-v1';
  profile: 'power-saving-integrated' | 'high-performance-discrete';
};
export type GameRuntimeProfileState = {
  rulesVersion: 'game-runtime-profile-v1';
  fpsLimitFps: 30 | 60 | 90 | 120 | 144 | 240 | null;
};
export type GpuPcieLinkState = {
  rulesVersion: 'gpu-pcie-link-v1';
  generation: 3 | 4;
  laneCount: 1 | 4 | 8 | 16;
  /** Simplified, explicit in-game transfer demand; it is not a benchmark. */
  transferDemandGbps: number;
};
export type MemoryChannelLinkState = {
  rulesVersion: 'memory-channel-v1';
  activeChannels: 1 | 2;
  bandwidthPerChannelGbps: number;
  transferDemandGbps: number;
};
export type NetworkStackState = {
  rulesVersion: 'network-stack-v1';
  resolverConfigured: boolean;
  /** Optional scoped firewall allowance; absent on legacy snapshots means allowed. */
  gameServiceAllowed?: boolean;
};
export type NetworkDriverState = {
  rulesVersion: 'network-driver-v1';
  profile: 'legacy-polling' | 'native-offload';
};
export type OperatingSystemUpdateState = {
  rulesVersion: 'os-update-v1';
  status: 'regressed' | 'rolled-back';
  cpuPerformanceLimitPercent: number;
};
export type ProcessAffinityState = {
  rulesVersion: 'process-affinity-v1';
  systemLogicalProcessors: number;
  allowedLogicalProcessors: number;
};
export type ProcessWaitGraphState = {
  rulesVersion: 'process-wait-graph-v1';
  cycleDetected: boolean;
  blockedProcessCount: number;
  cycleLength: number;
};
export type ProcessSchedulerState = {
  rulesVersion: 'process-scheduler-v1';
  backgroundPriority: 'high' | 'normal';
};
export type CpuCacheState = {
  rulesVersion: 'cpu-cache-v1' | 'cpu-cache-v2';
  enabled: boolean;
  cacheCapacityMb: number;
  workingSetMb: number;
  accessPattern: CpuCacheAccessPattern;
};
export type ChipsetDriverState = {
  rulesVersion: 'chipset-driver-v1';
  profile: 'compatibility-fallback' | 'oem-balanced';
  cpuCapacityLimitPercent: number;
};
export type UsbPeripheralDriverState = {
  rulesVersion: 'usb-peripheral-driver-v1';
  profile: 'long-dpc' | 'stable-dpc';
};
export type SoftwareServiceState = {
  rulesVersion: 'software-service-v1';
  status: 'running' | 'disabled';
  cpuDemand: number;
  memoryFootprintGb: number;
};
export type PagingFileState = {
  rulesVersion: 'paging-file-v1';
  mode: 'custom' | 'system-managed';
  capacityGb: number;
  commitChargeGb: number;
};
export type MotherboardPowerState = {
  rulesVersion: 'motherboard-power-v1';
  vrmCoolingEfficiency: number;
};
export type GpuVrmThermalState = {
  rulesVersion: 'gpu-vrm-thermal-v1';
  coolingEfficiencyPercent: number;
};
export type GpuMemoryThermalState = {
  rulesVersion: 'gpu-memory-thermal-v1';
  coolingEfficiencyPercent: number;
};
export type CmosBatteryState = {
  rulesVersion: 'cmos-battery-v1';
  healthPercent: number;
  bootOrderConfigured: boolean;
};
export type NetworkLinkState = {
  rulesVersion: 'network-link-v1';
  cableIntegrityPercent: number;
  negotiatedSpeedMbps: 10 | 100 | 1000;
};
export type WifiLinkState = {
  rulesVersion: 'wifi-link-v1';
  antennaIntegrityPercent: number;
};
export type DisplayLinkState = {
  rulesVersion: 'display-link-v1';
  cableMaxRefreshHz: 60 | 75 | 120 | 144 | 165 | 240 | 360;
  /** Optional dock output ceiling; absent means the dock is not in the display path. */
  dockMaxRefreshHz?: 60 | 75 | 120 | 144 | 165 | 240 | 360;
};
export type UsbPdLinkState = {
  rulesVersion: 'usb-pd-link-v1';
  sourcePowerW: number;
  cableRatedPowerW: number;
  negotiatedPowerW: number;
};
export type SimulationVariables = {
  resolutionScale: number;
  workingSetGb: number | null;
  textureWorkingSetGb: number | null;
  storageFreeSpaceGb: number;
  fanCurve: number;
  networkDistanceKm: number;
};

export type SimulationEvent = {
  id: string;
  tick: number;
  kind: 'cause' | 'recovered' | 'action' | 'observation' | 'world' | 'rejected';
  code: string;
  message: string;
  component?: SimulationComponentId;
};

export type ComputerState = {
  rulesVersion: typeof SIMULATION_RULES_VERSION | typeof LEGACY_SIMULATION_RULES_VERSION;
  seed: number;
  tick: number;
  elapsedMs: number;
  activeWorld: SimulationWorld;
  workloadId: WorkloadId;
  components: SimulationComponents;
  profile: ComputerProfile;
  variables: SimulationVariables;
  metrics: SimulationMetrics;
  activeSignals: string[];
  events: SimulationEvent[];
  /** Optional versioned laptop-only model; absent on all historical desktop runs. */
  portablePower?: PortablePowerState;
  /** Optional versioned fan/thermal-transfer model; absent on historical hardware states. */
  thermalAssembly?: ThermalAssemblyState;
  /** Optional CPU heat-pipe path; absent on legacy states means no extra transfer loss. */
  heatPipe?: HeatPipeTransferState;
  /** Optional versioned filesystem state; absent on historical snapshots. */
  fileSystem?: FileSystemState;
  /** Optional versioned M.2/PCIe storage-link negotiation; absent on historical snapshots. */
  storageLink?: StorageLinkState;
  /** Optional versioned USB external-storage cable negotiation; absent on historical snapshots. */
  usbStorageLink?: UsbStorageLinkState;
  /** Optional versioned SATA data-cable negotiation; absent on historical snapshots. */
  sataStorageLink?: SataStorageLinkState;
  /** Optional storage-controller transfer mode; old snapshots retain their platform defaults. */
  storageControllerDriver?: StorageControllerDriverState;
  bootStorageDriver?: BootStorageDriverState;
  /** Optional SSD controller thermal path; absent on older cases and saves. */
  storageThermal?: StorageThermalState;
  /** Optional NAND wear/retry path; absent on historical snapshots. */
  storageMedia?: StorageMediaState;
  /** Optional GPU auxiliary-power lead model; absent from legacy snapshots means a healthy lead. */
  gpuPowerConnector?: GpuPowerConnectorState;
  /** Optional CPU EPS auxiliary-power lead model; absent on legacy runs. */
  cpuPowerConnector?: CpuPowerConnectorState;
  /** Optional ATX 24-pin main-board power connector; absent on legacy states. */
  atxMainPowerConnector?: AtxMainPowerConnectorState;
  /** Optional UEFI memory training profile; absent legacy runs keep default training behavior. */
  memoryTrainingProfile?: MemoryTrainingProfileState;
  /** Optional per-game graphics preference; absent legacy states keep the existing GPU model. */
  graphicsRouting?: GraphicsRoutingState;
  /** Optional per-game frame cap; absent legacy states remain uncapped by this model. */
  gameRuntimeProfile?: GameRuntimeProfileState;
  /** Optional graphics-card slot/link training model; absent legacy states have no slot penalty. */
  gpuPcieLink?: GpuPcieLinkState;
  /** Optional DIMM slot training model; absent legacy snapshots retain their original memory behavior. */
  memoryChannelLink?: MemoryChannelLinkState;
  /** Optional versioned background-service load; absent on historical snapshots. */
  softwareService?: SoftwareServiceState;
  /** Optional simplified OS commit-limit model; absent on historical snapshots. */
  pagingFile?: PagingFileState;
  /** Optional versioned motherboard VRM thermal model; absent on historical snapshots. */
  motherboardPower?: MotherboardPowerState;
  /** Optional graphics-card VRM thermal model; absent on legacy GPUs and saves. */
  gpuVrmThermal?: GpuVrmThermalState;
  /** Optional isolated graphics-memory thermal path; absent on legacy runs and saves. */
  gpuMemoryThermal?: GpuMemoryThermalState;
  /** Optional versioned RTC/CMOS coin-cell model; absent on historical snapshots. */
  cmosBattery?: CmosBatteryState;
  /** Optional Ethernet cable/port-negotiation model; absent on historical snapshots. */
  networkLink?: NetworkLinkState;
  /** Optional Wi-Fi antenna link model; absent on historical snapshots and wired cases. */
  wifiLink?: WifiLinkState;
  /** Optional OS resolver configuration model; absent on historical snapshots. */
  networkStack?: NetworkStackState;
  /** Optional NIC driver data path; absent on historical snapshots means native capability. */
  networkDriver?: NetworkDriverState;
  /** Optional isolated operating-system update rollback model. */
  operatingSystemUpdate?: OperatingSystemUpdateState;
  /** Optional per-process scheduler affinity; absent on historical runs uses the OS default. */
  processAffinity?: ProcessAffinityState;
  /** Optional wait-for graph model; absent on historical snapshots means no modeled process deadlock. */
  processWaitGraph?: ProcessWaitGraphState;
  /** Optional scheduler contention model; absent on historical snapshots keeps the OS default schedule. */
  processScheduler?: ProcessSchedulerState;
  /** Optional simplified cache teaching model; absent legacy snapshots keep original CPU capacity. */
  cpuCache?: CpuCacheState;
  /** Optional synthetic chipset power-policy driver model; absent on legacy runs. */
  chipsetDriver?: ChipsetDriverState;
  /** Optional USB peripheral interrupt-processing model; absent on legacy runs. */
  usbPeripheralDriver?: UsbPeripheralDriverState;
  displayLink?: DisplayLinkState;
  /** Optional USB-C Power Delivery contract, absent from historical snapshots. */
  usbPdLink?: UsbPdLinkState;
};

export type CurrentComputerState = Omit<ComputerState, 'rulesVersion'> & { rulesVersion: typeof SIMULATION_RULES_VERSION };

export type SimulationCommand =
  | { type: 'inspect'; component: SimulationComponentId }
  | { type: 'switch-world'; world: SimulationWorld }
  | { type: 'set-workload'; workload: WorkloadId }
  | { type: 'set-variable'; variable: ExperimentVariable; value: number }
  | { type: 'set-cpu-cache'; enabled: boolean; cacheCapacityMb: number; workingSetMb: number; accessPattern: CpuCacheAccessPattern; rulesVersion?: CpuCacheState['rulesVersion'] }
  | { type: 'set-process-scheduler'; backgroundPriority: ProcessSchedulerState['backgroundPriority'] }
  | { type: 'degrade-component'; component: SimulationComponentId; amount: number }
  | { type: 'set-paging-file'; mode: PagingFileState['mode']; capacityGb: number }
  | { type: 'repair-component'; component: SimulationComponentId };

export type TimedSimulationCommand = { atTick: number; command: unknown };
export type CommandResult = { accepted: boolean; state: ComputerState; reason?: string };
export type ReplayResult = { state: ComputerState; acceptedCommands: number; rejectedCommands: number };
export type SimulationSetup = {
  profile?: Partial<ComputerProfile>;
  variables?: Partial<SimulationVariables>;
  componentHealth?: Partial<Record<ConfigurableComponentId, number>>;
  portablePower?: Omit<PortablePowerState, 'rulesVersion'>;
  thermalAssembly?: Omit<ThermalAssemblyState, 'rulesVersion'>;
  heatPipe?: Omit<HeatPipeTransferState, 'rulesVersion'>;
  fileSystem?: Omit<FileSystemState, 'rulesVersion'>;
  storageLink?: Omit<StorageLinkState, 'rulesVersion'>;
  usbStorageLink?: Omit<UsbStorageLinkState, 'rulesVersion'>;
  sataStorageLink?: Omit<SataStorageLinkState, 'rulesVersion'>;
  storageControllerDriver?: Omit<StorageControllerDriverState, 'rulesVersion'>;
  bootStorageDriver?: Omit<BootStorageDriverState, 'rulesVersion'>;
  storageThermal?: Omit<StorageThermalState, 'rulesVersion'>;
  storageMedia?: Omit<StorageMediaState, 'rulesVersion'>;
  gpuPowerConnector?: Omit<GpuPowerConnectorState, 'rulesVersion'>;
  cpuPowerConnector?: Omit<CpuPowerConnectorState, 'rulesVersion'>;
  atxMainPowerConnector?: Omit<AtxMainPowerConnectorState, 'rulesVersion'>;
  memoryTrainingProfile?: Omit<MemoryTrainingProfileState, 'rulesVersion'>;
  graphicsRouting?: Omit<GraphicsRoutingState, 'rulesVersion'>;
  gameRuntimeProfile?: Omit<GameRuntimeProfileState, 'rulesVersion'>;
  gpuPcieLink?: Omit<GpuPcieLinkState, 'rulesVersion'>;
  memoryChannelLink?: Omit<MemoryChannelLinkState, 'rulesVersion'>;
  softwareService?: Omit<SoftwareServiceState, 'rulesVersion'>;
  pagingFile?: Omit<PagingFileState, 'rulesVersion'>;
  motherboardPower?: Omit<MotherboardPowerState, 'rulesVersion'>;
  gpuVrmThermal?: Omit<GpuVrmThermalState, 'rulesVersion'>;
  gpuMemoryThermal?: Omit<GpuMemoryThermalState, 'rulesVersion'>;
  cmosBattery?: Omit<CmosBatteryState, 'rulesVersion'>;
  networkLink?: Omit<NetworkLinkState, 'rulesVersion'>;
  wifiLink?: Omit<WifiLinkState, 'rulesVersion'>;
  networkStack?: Omit<NetworkStackState, 'rulesVersion'>;
  networkDriver?: Omit<NetworkDriverState, 'rulesVersion'>;
  operatingSystemUpdate?: Omit<OperatingSystemUpdateState, 'rulesVersion'>;
  processAffinity?: Omit<ProcessAffinityState, 'rulesVersion'>;
  processWaitGraph?: Omit<ProcessWaitGraphState, 'rulesVersion'>;
  processScheduler?: Omit<ProcessSchedulerState, 'rulesVersion'>;
  chipsetDriver?: Omit<ChipsetDriverState, 'rulesVersion'>;
  usbPeripheralDriver?: Omit<UsbPeripheralDriverState, 'rulesVersion'>;
  displayLink?: Omit<DisplayLinkState, 'rulesVersion'>;
  usbPdLink?: Omit<UsbPdLinkState, 'rulesVersion'>;
};

type Workload = {
  targetFps: number;
  cpuDemand: number;
  gpuDemand: number;
  workingSetGb: number;
  storageReadMbps: number;
  networkMbps: number;
};

const workloads: Record<WorkloadId, Workload> = {
  desktop: { targetFps: 60, cpuDemand: 24, gpuDemand: 18, workingSetGb: 6, storageReadMbps: 35, networkMbps: 8 },
  'game-1080p': { targetFps: 120, cpuDemand: 60, gpuDemand: 78, workingSetGb: 12, storageReadMbps: 180, networkMbps: 12 },
  'creator-4k': { targetFps: 60, cpuDemand: 82, gpuDemand: 86, workingSetGb: 28, storageReadMbps: 620, networkMbps: 20 },
  'network-lab': { targetFps: 60, cpuDemand: 20, gpuDemand: 10, workingSetGb: 4, storageReadMbps: 20, networkMbps: 240 },
  'boot-check': { targetFps: 30, cpuDemand: 8, gpuDemand: 5, workingSetGb: 2, storageReadMbps: 80, networkMbps: 0 },
};

const componentIds: SimulationComponentId[] = [
  'cooling', 'cpu', 'gpu', 'memory', 'storage', 'psu', 'motherboard', 'case',
  'network', 'firmware', 'operatingSystem', 'driver', 'display',
];
const configurableComponentIds: ConfigurableComponentId[] = [...componentIds, 'battery', 'batteryManagement', 'adapter', 'usbPdController'];
const worlds: SimulationWorld[] = [
  'overview', 'cpu', 'gpu', 'memory', 'storage', 'cooling', 'psu', 'motherboard', 'case',
  'network', 'firmware', 'operatingSystem', 'driver', 'display',
];
const workloadIds: WorkloadId[] = ['desktop', 'game-1080p', 'creator-4k', 'network-lab', 'boot-check'];
const experimentVariables: ExperimentVariable[] = ['resolution-scale', 'working-set-gb', 'texture-workset-gb', 'storage-free-space-gb', 'fan-curve', 'network-distance-km'];

function hasExactKeys(value: Record<string, unknown>, expected: string[]): boolean {
  const keys = Object.keys(value);
  return keys.length === expected.length && expected.every((key) => Object.hasOwn(value, key));
}
const initialProfile: ComputerProfile = {
  cpuCapacity: 78,
  gpuCapacity: 92,
  vramCapacityGb: 8,
  memoryCapacityGb: 16,
  storageReadMbps: 520,
  psuCapacityW: 650,
  coolingCapacityW: 180,
  networkBandwidthMbps: 300,
  networkBaseLatencyMs: 12,
  displayRefreshHz: 144,
};

const initialVariables: SimulationVariables = {
  resolutionScale: 1,
  workingSetGb: null,
  textureWorkingSetGb: null,
  storageFreeSpaceGb: 100,
  fanCurve: 68,
  networkDistanceKm: 100,
};

const emptyMetrics: SimulationMetrics = {
  fps: 0,
  cpuUtilization: 0,
  cpuTemperature: 35,
  cpuThrottle: 0,
  gpuUtilization: 0,
  memoryUtilization: 0,
  vramUtilization: 75,
  gpuMemoryOverflowGb: 0,
  storageActivity: 0,
  storageFreeSpaceGb: 100,
  writeFailure: false,
  gpuPowerLimit: 0,
  networkLatencyMs: 12,
  packetLossPercent: 0,
  systemPowerW: 0,
  powerHeadroomW: 650,
  stabilityScore: 100,
  bootStatus: '就绪',
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function rounded(value: number, decimals = 1): number {
  const scale = 10 ** decimals;
  return Math.round(value * scale) / scale;
}

export function calculateCpuCacheMetrics(cache: CpuCacheState): Pick<SimulationMetrics,
  'cpuCacheHitRatePercent' | 'cpuCacheAverageAccessNs' | 'cpuCacheEffectiveCapacityPercent'> {
  const coverage = clamp(cache.cacheCapacityMb / cache.workingSetMb, 0, 1);
  const localityBias = cache.accessPattern === 'repeated' ? 0.82 : cache.accessPattern === 'sequential' ? 0.35 : 0.06;
  const hitRate = cache.enabled ? Math.min(0.995, coverage + (1 - coverage) * localityBias) : 0;
  const averageAccessNs = hitRate * 12 + (1 - hitRate) * 95;
  // v1 is frozen for existing experiments. v2 makes random long-latency
  // misses a stronger bottleneck for the CPU campaign encounter.
  const effectiveCapacityPercent = cache.rulesVersion === 'cpu-cache-v2'
    ? 40 + hitRate * 60
    : 72 + hitRate * 28;
  return {
    cpuCacheHitRatePercent: rounded(hitRate * 100),
    cpuCacheAverageAccessNs: rounded(averageAccessNs, 1),
    cpuCacheEffectiveCapacityPercent: rounded(effectiveCapacityPercent, 1),
  };
}

function makeComponents(): SimulationComponents {
  return Object.fromEntries(componentIds.map((id) => [id, { installed: true, health: 100 }])) as SimulationComponents;
}

function appendEvents(state: ComputerState, additions: SimulationEvent[]): ComputerState {
  if (additions.length === 0) return state;
  return { ...state, events: [...state.events, ...additions].slice(-MAX_EVENT_HISTORY) };
}

function event(state: ComputerState, kind: SimulationEvent['kind'], code: string, message: string, component?: SimulationComponentId): SimulationEvent {
  return {
    id: `${state.seed}:${state.tick}:${state.events.length}:${kind}:${code}`,
    tick: state.tick,
    kind,
    code,
    message,
    ...(component ? { component } : {}),
  };
}

function seededUnit(seed: number, tick: number): number {
  let value = (seed ^ Math.imul(tick + 1, 0x9e3779b1)) >>> 0;
  value = Math.imul(value ^ (value >>> 16), 0x21f0aaad);
  value = Math.imul(value ^ (value >>> 15), 0x735a2d97);
  value ^= value >>> 15;
  return (value >>> 0) / 0x1_0000_0000;
}

function healthFactor(components: SimulationComponents, id: ConfigurableComponentId): number {
  const component = components[id];
  if (!component && (id === 'battery' || id === 'batteryManagement' || id === 'adapter')) return 1;
  if (!component) return 0;
  return component.installed ? clamp(component.health, 0, 100) / 100 : 0;
}

function calculateMetrics(state: ComputerState, tick: number): SimulationMetrics {
  const workload = workloads[state.workloadId];
  const profile = state.profile;
  const components = state.components;
  const portablePower = state.portablePower;
  const thermalAssembly = state.thermalAssembly;
  const softwareService = state.softwareService?.status === 'running' ? state.softwareService : undefined;
  const operatingSystemUpdate = state.operatingSystemUpdate;
  const processAffinity = state.processAffinity;
  const processScheduler = state.processScheduler;
  const chipsetDriver = state.chipsetDriver;
  const motherboardPower = state.motherboardPower;
  const cmosBattery = state.cmosBattery;
  const cmosBatteryVoltageV = cmosBattery ? 3 * cmosBattery.healthPercent / 100 : undefined;
  const firmwareSettingsRetained = cmosBattery
    ? (cmosBatteryVoltageV ?? 0) >= 2.5 && cmosBattery.bootOrderConfigured
    : undefined;
  const batteryHealth = healthFactor(components, 'battery');
  const batteryManagementHealth = healthFactor(components, 'batteryManagement');
  const adapterHealth = healthFactor(components, 'adapter');
  const adapterAvailablePowerW = portablePower
    ? portablePower.mode === 'adapter'
      ? portablePower.adapterRatedW * adapterHealth
      : 0
    : 0;
  const dcInputIntegrityPercent = portablePower?.dcInputIntegrityPercent ?? 100;
  const usbPdAdapterPowerW = state.usbPdLink
    ? Math.min(adapterAvailablePowerW, state.usbPdLink.sourcePowerW)
    : adapterAvailablePowerW;
  const usbPdCableRatedPowerW = state.usbPdLink?.cableRatedPowerW;
  const usbPdNegotiatedPowerW = state.usbPdLink?.negotiatedPowerW;
  const connectorInputPowerW = state.usbPdLink
    ? Math.min(usbPdAdapterPowerW, usbPdCableRatedPowerW ?? usbPdAdapterPowerW, usbPdNegotiatedPowerW ?? 0)
    : adapterAvailablePowerW;
  const dcInputAvailablePowerW = connectorInputPowerW * dcInputIntegrityPercent / 100;
  const portablePowerDemandW = portablePower?.platformDemandW ?? 0;
  const availablePortablePowerW = !portablePower ? 0 : portablePower.mode === 'battery'
    ? Math.min(portablePower.platformDemandW, portablePower.batteryMaxDischargeW ?? portablePower.platformDemandW * batteryHealth) * batteryManagementHealth
    : dcInputAvailablePowerW + (portablePower.batteryChargePercent > 0
      ? Math.min(60, Math.max(0, portablePower.platformDemandW - dcInputAvailablePowerW)) * portablePower.batteryChargePercent / 100 * batteryManagementHealth
      : 0);
  const portablePowerRatio = portablePower
    ? clamp(availablePortablePowerW / Math.max(portablePower.platformDemandW, 1), 0, 1)
    : 1;
  const batteryRuntimeMinutes = !portablePower ? undefined : portablePower.mode === 'battery'
    ? portablePower.batteryCapacityWh * batteryHealth * batteryManagementHealth * 60 / Math.max(portablePower.platformDemandW, 1)
    : portablePower.platformDemandW > dcInputAvailablePowerW && portablePower.batteryChargePercent > 0
      ? portablePower.batteryCapacityWh * batteryHealth * batteryManagementHealth * portablePower.batteryChargePercent / 100 * 60 /
        Math.max(portablePower.platformDemandW - dcInputAvailablePowerW, 1)
      : 0;
  const osCpuPerformanceLimitPercent = operatingSystemUpdate?.cpuPerformanceLimitPercent;
  const processAffinityRatio = processAffinity
    ? processAffinity.allowedLogicalProcessors / processAffinity.systemLogicalProcessors
    : 1;
  const chipsetDriverCpuLimitPercent = chipsetDriver?.cpuCapacityLimitPercent ?? 100;
  const cpuCacheMetrics = state.cpuCache ? calculateCpuCacheMetrics(state.cpuCache) : undefined;
  const cpuConnectorCapacityFactor = state.cpuPowerConnector ? state.cpuPowerConnector.integrityPercent / 100 : 1;
  const nominalCpuCapacity = profile.cpuCapacity * healthFactor(components, 'cpu') * portablePowerRatio * cpuConnectorCapacityFactor *
    (osCpuPerformanceLimitPercent === undefined ? 1 : osCpuPerformanceLimitPercent / 100) * processAffinityRatio * chipsetDriverCpuLimitPercent / 100 *
    (cpuCacheMetrics?.cpuCacheEffectiveCapacityPercent ?? 100) / 100;
  const requestedCpuDemand = workload.cpuDemand + (softwareService?.cpuDemand ?? 0);
  const nominalCpuUtilization = nominalCpuCapacity > 0 ? clamp((requestedCpuDemand / nominalCpuCapacity) * 100, 0, 100) : 100;
  const vrmTemperatureC = motherboardPower
    ? clamp(35 + nominalCpuUtilization * 0.75 + (1 - motherboardPower.vrmCoolingEfficiency / 100) * 85, 25, 180)
    : undefined;
  const vrmPowerLimitPercent = vrmTemperatureC === undefined ? undefined :
    vrmTemperatureC <= 105 ? 0 : clamp((vrmTemperatureC - 105) * 1.6, 0, 75);
  const cpuCapacity = nominalCpuCapacity * (1 - (vrmPowerLimitPercent ?? 0) / 100);
  const gpuConnectorCapacityFactor = state.gpuPowerConnector ? state.gpuPowerConnector.integrityPercent / 100 : 1;
  const gpuPcieLinkCapacityGbps = state.gpuPcieLink
    ? state.gpuPcieLink.laneCount * (state.gpuPcieLink.generation === 3 ? 1 : 2)
    : undefined;
  const gpuPcieLinkUtilizationPercent = state.gpuPcieLink && gpuPcieLinkCapacityGbps !== undefined
    ? state.gpuPcieLink.transferDemandGbps / Math.max(gpuPcieLinkCapacityGbps, 0.001) * 100
    : undefined;
  const gpuPcieTransferCapacityRatio = state.gpuPcieLink && gpuPcieLinkCapacityGbps !== undefined
    ? clamp(gpuPcieLinkCapacityGbps / Math.max(state.gpuPcieLink.transferDemandGbps, 0.001), 0, 1)
    : 1;
  const memoryBandwidthCapacityGbps = state.memoryChannelLink
    ? state.memoryChannelLink.activeChannels * state.memoryChannelLink.bandwidthPerChannelGbps
    : undefined;
  const memoryBandwidthUtilizationPercent = state.memoryChannelLink && memoryBandwidthCapacityGbps !== undefined
    ? state.memoryChannelLink.transferDemandGbps / Math.max(memoryBandwidthCapacityGbps, 0.001) * 100
    : undefined;
  const memoryBandwidthRatio = state.memoryChannelLink && memoryBandwidthCapacityGbps !== undefined
    ? clamp(memoryBandwidthCapacityGbps / Math.max(state.memoryChannelLink.transferDemandGbps, 0.001), 0, 1)
    : 1;
  const requestedGpuDemand = workload.gpuDemand * state.variables.resolutionScale ** 2;
  const graphicsRouteCapacityFactor = state.graphicsRouting?.profile === 'power-saving-integrated' ? 0.32 : 1;
  const nominalGpuCapacity = profile.gpuCapacity * healthFactor(components, 'gpu') * healthFactor(components, 'driver') * portablePowerRatio * gpuConnectorCapacityFactor * gpuPcieTransferCapacityRatio * graphicsRouteCapacityFactor;
  const nominalGpuUtilization = clamp((requestedGpuDemand / Math.max(nominalGpuCapacity, 1)) * 100, 0, 100);
  const gpuVrmTemperatureC = state.gpuVrmThermal
    ? clamp(32 + nominalGpuUtilization * 0.42 + (1 - state.gpuVrmThermal.coolingEfficiencyPercent / 100) * 62, 25, 180)
    : undefined;
  // This is an intentionally simplified training model, independent from the
  // GPU core temperature and the motherboard CPU-VRM model above.
  const gpuVrmPowerLimitPercent = gpuVrmTemperatureC === undefined
    ? undefined
    : gpuVrmTemperatureC <= 100 ? 0 : clamp((gpuVrmTemperatureC - 100) * 3, 0, 70);
  const vramCapacityGb = profile.vramCapacityGb * healthFactor(components, 'gpu');
  const memoryCapacity = profile.memoryCapacityGb * healthFactor(components, 'memory');
  const storageCapacity = profile.storageReadMbps * healthFactor(components, 'storage');
  const storageMediaHealthPercent = state.storageMedia ? components.storage.health : undefined;
  // Training-only wear/retry curve. It is intentionally opt-in so historical storage cases
  // keep their original deterministic performance and replay fingerprints.
  const storageMediaRetryPercent = storageMediaHealthPercent === undefined
    ? undefined
    : clamp((100 - storageMediaHealthPercent) * 0.75, 0, 75);
  const storageMediaReadCapacityMbps = storageMediaRetryPercent === undefined
    ? undefined
    : profile.storageReadMbps * (1 - storageMediaRetryPercent / 100);
  const requestedTextureGb = state.variables.textureWorkingSetGb ?? 6;
  const gpuMemoryOverflowGb = Math.max(0, requestedTextureGb - vramCapacityGb);
  const requestedMemoryGb = (state.variables.workingSetGb ?? workload.workingSetGb) + gpuMemoryOverflowGb * 1.5 + (softwareService?.memoryFootprintGb ?? 0);
  const memoryCommitLimitGb = memoryCapacity + (state.pagingFile?.capacityGb ?? 0);
  const memoryCommitPercent = state.pagingFile
    ? state.pagingFile.commitChargeGb / Math.max(memoryCommitLimitGb, 0.001) * 100
    : undefined;
  const applicationLaunchBlocked = Boolean(state.pagingFile && state.pagingFile.commitChargeGb > memoryCommitLimitGb);
  const vramUtilization = vramCapacityGb > 0 ? (requestedTextureGb / vramCapacityGb) * 100 : 100;
  const gpuMemoryTemperatureC = state.gpuMemoryThermal
    ? clamp(32 + nominalGpuUtilization * 0.38 + clamp(vramUtilization, 0, 100) * 0.15 + (1 - state.gpuMemoryThermal.coolingEfficiencyPercent / 100) * 64, 25, 180)
    : undefined;
  const gpuMemoryRetryPercent = gpuMemoryTemperatureC === undefined
    ? undefined
    : gpuMemoryTemperatureC <= 95 ? 0 : clamp((gpuMemoryTemperatureC - 95) * 1.75, 0, 70);
  const gpuMemoryStallPercent = gpuMemoryRetryPercent === undefined ? 0 : gpuMemoryRetryPercent * 0.7;
  // Training signal for heat-related VRAM instability; not a universal sensor or failure threshold.
  const gpuCapacity = nominalGpuCapacity * (1 - (gpuVrmPowerLimitPercent ?? 0) / 100) * (1 - gpuMemoryStallPercent / 100);
  const cpuDemand = requestedCpuDemand;
  const cpuUtilization = cpuCapacity > 0 ? clamp((cpuDemand / cpuCapacity) * 100, 0, 100) : 100;
  const cpuSupplyRatio = cpuDemand > 0 ? clamp(cpuCapacity / cpuDemand, 0, 1) : 1;
  const gpuSupplyRatio = requestedGpuDemand > 0 ? clamp(gpuCapacity / requestedGpuDemand, 0, 1) : 1;
  const memoryUtilization = memoryCapacity > 0 ? clamp((requestedMemoryGb / memoryCapacity) * 100, 0, 100) : 100;
  const fileSystemReadOnly = state.fileSystem?.mountMode === 'read-only';
  const applicationWriteAllowed = state.fileSystem?.applicationWriteAllowed ?? true;
  const writeFailure = state.variables.storageFreeSpaceGb < 5 || fileSystemReadOnly || !applicationWriteAllowed;
  const pagingMbps = Math.max(0, requestedMemoryGb - memoryCapacity) * 95;
  const storageDemand = workload.storageReadMbps + pagingMbps + (writeFailure ? 520 : 0);
  const storageThermalReferenceCapacity = state.storageMedia ? profile.storageReadMbps : storageCapacity;
  const storageThermals = state.storageThermal
    ? simulateStorageThermals(storageThermalReferenceCapacity, storageDemand, state.storageThermal.heatsinkEfficiencyPercent)
    : undefined;
  const storageControllerTemperatureC = storageThermals?.controllerTemperatureC;
  const storageThermalThrottlePercent = storageThermals?.throttlePercent;
  const storageThermallyLimitedReadMbps = storageThermals?.thermallyLimitedReadMbps;
  const storageLinkMaxReadMbps = state.storageLink ? state.storageLink.laneCount * 300 : undefined;
  const usbStorageLinkMaxReadMbps = state.usbStorageLink?.negotiatedReadMbps;
  const sataStorageLinkMaxReadMbps = state.sataStorageLink?.negotiatedReadMbps;
  const storageDriverReadCapacityMbps = state.storageControllerDriver
    ? state.storageControllerDriver.transferMode === 'dma-enabled' ? 550 : 150
    : undefined;
  const mediaLimitedStorageCapacity = storageMediaReadCapacityMbps ?? storageCapacity;
  const effectiveStorageCapacity = Math.min(mediaLimitedStorageCapacity, storageThermallyLimitedReadMbps ?? storageThermalReferenceCapacity, storageLinkMaxReadMbps ?? storageCapacity, usbStorageLinkMaxReadMbps ?? storageCapacity, sataStorageLinkMaxReadMbps ?? storageCapacity, storageDriverReadCapacityMbps ?? storageCapacity);
  const storageRatio = storageDemand > 0 ? clamp(effectiveStorageCapacity / storageDemand, 0, 1) : 1;
  const memoryRatio = Math.min(requestedMemoryGb > 0 ? clamp(memoryCapacity / requestedMemoryGb, 0, 1) : 1, memoryBandwidthRatio);
  const vramRatio = requestedTextureGb > 0 ? clamp(vramCapacityGb / requestedTextureGb, 0, 1) : 1;
  const fanHealthFactor = thermalAssembly ? thermalAssembly.fanHealth / 100 : 1;
  const pumpHealthFactor = thermalAssembly?.pumpHealth === undefined ? 1 : thermalAssembly.pumpHealth / 100;
  const heatPipeFactor = state.heatPipe ? state.heatPipe.efficiencyPercent / 100 : 1;
  const thermalTransferFactor = (thermalAssembly
    ? (thermalAssembly.interfaceEfficiency / 100) * (thermalAssembly.heatsinkEfficiency / 100) * pumpHealthFactor
    : 1) * heatPipeFactor;
  const intakeAirflowFactor = thermalAssembly?.intakeAirflowEfficiency === undefined ? 1 : thermalAssembly.intakeAirflowEfficiency / 100;
  const fanEfficiency = healthFactor(components, 'cooling') * healthFactor(components, 'case') * fanHealthFactor * intakeAirflowFactor * (0.45 + state.variables.fanCurve / 180);
  const estimatedCpuPowerW = 38 + cpuUtilization * 1.12;
  const coolingRatio = estimatedCpuPowerW / Math.max(profile.coolingCapacityW * fanEfficiency * thermalTransferFactor, 1);
  const coolingFaultPenalty = (1 - healthFactor(components, 'cooling')) * 38;
  const caseFaultPenalty = (1 - healthFactor(components, 'case')) * 24;
  const cpuTemperature = clamp(36 + cpuUtilization * 0.34 + Math.max(0, coolingRatio - 0.65) * 20 + coolingFaultPenalty + caseFaultPenalty - state.variables.fanCurve * 0.04, 25, 125);
  const cpuThrottle = cpuTemperature <= 86 ? 0 : clamp((cpuTemperature - 86) * 2.5, 0, 80);
  const thermalRatio = 1 - cpuThrottle / 100;
  const processSchedulerSharePercent = processScheduler
    ? processScheduler.backgroundPriority === 'high' ? 18 : 72
    : undefined;
  const processSchedulerFactor = (processSchedulerSharePercent ?? 72) / 72;
  const processSchedulerQueueDelayMs = processScheduler
    ? processScheduler.backgroundPriority === 'high' ? 480 : 18
    : state.usbPeripheralDriver
      ? state.usbPeripheralDriver.profile === 'long-dpc' ? 72 : 9
      : undefined;
  const usbPeripheralDriverFrameFactor = state.usbPeripheralDriver?.profile === 'long-dpc' ? 0.4 : 1;
  const gpuUtilization = clamp((requestedGpuDemand / Math.max(gpuCapacity, 1)) * 100 * cpuSupplyRatio * processSchedulerFactor * thermalRatio, 0, 100);
  const estimatedGpuPowerW = 42 + gpuUtilization * 2.05;
  const estimatedSystemPowerW = estimatedCpuPowerW + estimatedGpuPowerW + 78;
  // Laptop power-chain v2 reports draw from the same source that gates
  // performance. The old model showed a desktop-tower estimate beside a
  // 65–180 W laptop battery/adapter budget.
  const systemPowerW = portablePower?.rulesVersion === 'laptop-power-v2'
    ? Math.min(portablePowerDemandW, availablePortablePowerW)
    : estimatedSystemPowerW;
  const psuCapacityW = profile.psuCapacityW * healthFactor(components, 'psu');
  const psuRatio = systemPowerW > 0 ? clamp(psuCapacityW / systemPowerW, 0, 1) : 1;
  // Keep PSU capacity separate from the GPU's auxiliary cable: both can limit
  // performance, but reporting a cable fault as a PSU fault teaches the wrong repair.
  const gpuPowerLimit = (1 - psuRatio) * 100;
  const networkHealth = healthFactor(components, 'network');
  const networkDistanceLatency = state.variables.networkDistanceKm * 0.012;
  const networkLink = state.networkLink;
  const wifiLink = state.wifiLink;
  const networkStack = state.networkStack;
  const networkDriverCapacityPercent = state.networkDriver
    ? state.networkDriver.profile === 'legacy-polling' ? 10 : 100
    : undefined;
  const networkDriverCapacityFactor = (networkDriverCapacityPercent ?? 100) / 100;
  const networkLinkSpeedMbps = networkLink?.negotiatedSpeedMbps;
  const networkLinkErrorsPercent = networkLink
    ? rounded((1 - networkLink.cableIntegrityPercent / 100) * 10)
    : undefined;
  const wifiQuality = wifiLink ? wifiLink.antennaIntegrityPercent / 100 : 1;
  const wifiNegotiatedSpeedMbps = wifiLink ? Math.round(30 + wifiQuality * 270) : undefined;
  const wifiSignalDbm = wifiLink ? -96 + wifiQuality * 41 : undefined;
  const networkCapacity = Math.min(profile.networkBandwidthMbps, networkLinkSpeedMbps ?? wifiNegotiatedSpeedMbps ?? profile.networkBandwidthMbps) * networkHealth * networkDriverCapacityFactor;
  const networkLoad = workload.networkMbps / Math.max(networkCapacity, 1);
  const networkLatencyMs = profile.networkBaseLatencyMs + networkDistanceLatency + Math.max(0, networkLoad - 0.7) * 95 +
    (networkLink ? (1 - networkLink.cableIntegrityPercent / 100) * 25 : 0) +
    (wifiLink ? (1 - wifiQuality) * 38 : 0);
  const packetLossPercent = clamp((networkLoad - 1) * 22 + (1 - networkHealth) * 15 +
    (networkLinkErrorsPercent ?? 0) * 0.8 + (wifiLink ? (1 - wifiQuality) * 8 : 0), 0, 60);
  const atxMainPowerUnavailable = state.workloadId === 'boot-check' && state.atxMainPowerConnector && state.atxMainPowerConnector.integrityPercent < 90;
  const memoryTrainingUnstable = state.workloadId === 'boot-check' && state.memoryTrainingProfile?.profile === 'unstable-xmp-expo';
  const baseBootStatus = atxMainPowerUnavailable || memoryTrainingUnstable || !components.motherboard.installed || healthFactor(components, 'motherboard') < 0.2 ||
      (state.workloadId === 'boot-check' && healthFactor(components, 'memory') < 0.2)
    ? '主板自检失败'
    : !components.firmware.installed || healthFactor(components, 'firmware') < 0.25
      ? '固件检查失败'
      : !components.storage.installed || healthFactor(components, 'storage') < 0.2
        ? '未找到启动设备'
        : !components.operatingSystem.installed || healthFactor(components, 'operatingSystem') < 0.2
          ? '未找到启动设备'
          : (state.workloadId === 'boot-check' && state.bootStorageDriver?.binding === 'incompatible') || !components.driver.installed || healthFactor(components, 'driver') < 0.2
            ? '驱动未就绪'
            : '就绪';
  const bootStatus = baseBootStatus === '就绪' && state.workloadId === 'boot-check' &&
      firmwareSettingsRetained === false
    ? '启动顺序丢失'
    : baseBootStatus;
  const panelRefreshCap = profile.displayRefreshHz * healthFactor(components, 'display');
  const displayCableMaxRefreshHz = state.displayLink?.cableMaxRefreshHz;
  const displayDockMaxRefreshHz = state.displayLink?.dockMaxRefreshHz;
  const displayRefreshHz = Math.min(panelRefreshCap, displayCableMaxRefreshHz ?? panelRefreshCap, displayDockMaxRefreshHz ?? panelRefreshCap);
  const processWaitFactor = state.processWaitGraph?.cycleDetected
    ? Math.max(0.05, 1 - state.processWaitGraph.blockedProcessCount * 0.45)
    : 1;
  const renderRatio = Math.min(cpuSupplyRatio * processSchedulerFactor, gpuSupplyRatio, memoryRatio, vramRatio, storageRatio, psuRatio, thermalRatio, processWaitFactor, usbPeripheralDriverFrameFactor, applicationLaunchBlocked ? 0 : 1);
  const effectiveRatio = Math.min(renderRatio, panelRefreshCap / Math.max(workload.targetFps, 1));
  const jitter = 0.985 + seededUnit(state.seed, tick) * 0.03;
  const bootPenalty = state.workloadId === 'boot-check' && bootStatus !== '就绪' ? 0 : 1;
  const fps = workload.targetFps * effectiveRatio * jitter * bootPenalty;
  const gpuRenderFps = workload.targetFps * renderRatio * jitter * bootPenalty;
  const stabilityScore = clamp(100 - Math.max(0, systemPowerW - psuCapacityW) / Math.max(systemPowerW, 1) * 100 - cpuThrottle * 0.45 - packetLossPercent * 0.35 - (1 - portablePowerRatio) * 35, 0, 100);

  return {
    fps: rounded(Math.min(fps, state.gameRuntimeProfile?.fpsLimitFps ?? Infinity)),
    gpuRenderFps: rounded(gpuRenderFps),
    cpuUtilization: rounded(cpuUtilization),
    ...(cpuCacheMetrics ?? {}),
    cpuTemperature: rounded(cpuTemperature),
    cpuThrottle: rounded(cpuThrottle),
    gpuUtilization: rounded(gpuUtilization),
    memoryUtilization: rounded(memoryUtilization),
    ...(state.pagingFile ? {
      memoryCommitChargeGb: rounded(state.pagingFile.commitChargeGb),
      memoryCommitLimitGb: rounded(memoryCommitLimitGb),
      memoryCommitPercent: rounded(memoryCommitPercent ?? 0),
      applicationLaunchBlocked,
    } : {}),
    vramUtilization: rounded(vramUtilization),
    gpuMemoryOverflowGb: rounded(gpuMemoryOverflowGb),
    storageActivity: rounded(effectiveStorageCapacity > 0 ? clamp((storageDemand / effectiveStorageCapacity) * 100, 0, 100) : 100),
    storageFreeSpaceGb: rounded(state.variables.storageFreeSpaceGb),
    ...(storageControllerTemperatureC === undefined ? {} : {
      storageControllerTemperatureC: rounded(storageControllerTemperatureC),
      storageThermalThrottlePercent: rounded(storageThermalThrottlePercent ?? 0),
      storageHeatsinkEfficiencyPercent: rounded(state.storageThermal?.heatsinkEfficiencyPercent ?? 100),
      storageThermallyLimitedReadMbps: rounded(storageThermallyLimitedReadMbps ?? storageCapacity),
    }),
    ...(storageMediaHealthPercent === undefined ? {} : {
      storageMediaHealthPercent: rounded(storageMediaHealthPercent),
      storageMediaRetryPercent: rounded(storageMediaRetryPercent ?? 0),
      storageMediaReadCapacityMbps: rounded(storageMediaReadCapacityMbps ?? 0),
    }),
    writeFailure,
    ...(state.fileSystem?.applicationWriteAllowed === undefined ? {} : { applicationWriteAllowed }),
    gpuPowerLimit: rounded(gpuPowerLimit),
    ...(gpuVrmTemperatureC === undefined ? {} : {
      gpuVrmTemperatureC: rounded(gpuVrmTemperatureC),
      gpuVrmPowerLimitPercent: rounded(gpuVrmPowerLimitPercent ?? 0),
      gpuVrmCoolingEfficiencyPercent: rounded(state.gpuVrmThermal?.coolingEfficiencyPercent ?? 100),
    }),
    ...(gpuMemoryTemperatureC === undefined ? {} : {
      gpuMemoryTemperatureC: rounded(gpuMemoryTemperatureC),
      gpuMemoryRetryPercent: rounded(gpuMemoryRetryPercent ?? 0),
      gpuMemoryStallPercent: rounded(gpuMemoryStallPercent),
      gpuMemoryCoolingEfficiencyPercent: rounded(state.gpuMemoryThermal?.coolingEfficiencyPercent ?? 100),
    }),
    ...(state.gpuPowerConnector ? { gpuPowerConnectorIntegrityPercent: rounded(state.gpuPowerConnector.integrityPercent) } : {}),
    ...(state.cpuPowerConnector ? { cpuPowerConnectorIntegrityPercent: rounded(state.cpuPowerConnector.integrityPercent) } : {}),
    ...(state.atxMainPowerConnector ? { atxMainPowerIntegrityPercent: rounded(state.atxMainPowerConnector.integrityPercent) } : {}),
    ...(state.gpuPcieLink && gpuPcieLinkCapacityGbps !== undefined && gpuPcieLinkUtilizationPercent !== undefined ? {
      gpuPcieLinkCapacityGbps: rounded(gpuPcieLinkCapacityGbps, 2),
      gpuPcieTransferDemandGbps: rounded(state.gpuPcieLink.transferDemandGbps, 2),
      gpuPcieLinkUtilizationPercent: rounded(gpuPcieLinkUtilizationPercent, 1),
      gpuPcieGeneration: state.gpuPcieLink.generation,
      gpuPcieLaneCount: state.gpuPcieLink.laneCount,
    } : {}),
    ...(state.memoryChannelLink && memoryBandwidthCapacityGbps !== undefined && memoryBandwidthUtilizationPercent !== undefined ? {
      memoryChannelCount: state.memoryChannelLink.activeChannels,
      memoryBandwidthCapacityGbps: rounded(memoryBandwidthCapacityGbps, 2),
      memoryBandwidthDemandGbps: rounded(state.memoryChannelLink.transferDemandGbps, 2),
      memoryBandwidthUtilizationPercent: rounded(memoryBandwidthUtilizationPercent, 1),
    } : {}),
    networkLatencyMs: rounded(networkLatencyMs),
    packetLossPercent: rounded(packetLossPercent),
    systemPowerW: rounded(systemPowerW),
    powerHeadroomW: rounded(portablePower?.rulesVersion === 'laptop-power-v2'
      ? availablePortablePowerW - portablePowerDemandW
      : psuCapacityW - systemPowerW),
    stabilityScore: rounded(stabilityScore),
    bootStatus,
    ...(cmosBatteryVoltageV !== undefined ? {
      cmosBatteryVoltageV: rounded(cmosBatteryVoltageV, 2),
      firmwareSettingsRetained: firmwareSettingsRetained ?? false,
    } : {}),
    ...(networkLink ? {
      networkLinkSpeedMbps: networkLinkSpeedMbps ?? profile.networkBandwidthMbps,
      networkLinkErrorsPercent: networkLinkErrorsPercent ?? 0,
    } : {}),
    ...(networkDriverCapacityPercent === undefined ? {} : { networkDriverCapacityPercent: rounded(networkDriverCapacityPercent) }),
    ...(wifiLink ? {
      wifiSignalDbm: rounded(wifiSignalDbm ?? -96),
      wifiNegotiatedSpeedMbps: wifiNegotiatedSpeedMbps ?? 0,
    } : {}),
    ...(state.storageLink ? { storageLinkMaxReadMbps: storageLinkMaxReadMbps ?? 0 } : {}),
    ...(state.usbStorageLink ? { usbStorageLinkMaxReadMbps: usbStorageLinkMaxReadMbps ?? 0 } : {}),
    ...(state.sataStorageLink ? { sataStorageLinkMaxReadMbps: sataStorageLinkMaxReadMbps ?? 0 } : {}),
    ...(state.storageControllerDriver ? {
      storageDriverReadCapacityMbps: storageDriverReadCapacityMbps ?? 0,
      storageDriverDmaEnabled: state.storageControllerDriver.transferMode === 'dma-enabled',
    } : {}),
    ...(networkStack ? {
      dnsResolutionMs: networkStack.resolverConfigured ? 18 : 1800,
      networkPolicyAllowsGameService: networkStack.gameServiceAllowed ?? true,
      networkServerReachable: networkStack.resolverConfigured && (networkStack.gameServiceAllowed ?? true) && networkHealth >= 0.8 && packetLossPercent < 20,
    } : {}),
    ...(osCpuPerformanceLimitPercent !== undefined ? { osCpuPerformanceLimitPercent } : {}),
    ...(processAffinity ? {
      processAffinityAllowedLogicalProcessors: processAffinity.allowedLogicalProcessors,
      processAffinitySystemLogicalProcessors: processAffinity.systemLogicalProcessors,
    } : {}),
    ...(state.processWaitGraph ? {
      processDeadlockDetected: state.processWaitGraph.cycleDetected,
      blockedProcessCount: state.processWaitGraph.blockedProcessCount,
      deadlockCycleLength: state.processWaitGraph.cycleLength,
    } : {}),
    ...(processScheduler || state.usbPeripheralDriver ? {
      ...(processScheduler ? {
        processStarvationDetected: processScheduler.backgroundPriority === 'high',
        processForegroundCpuSharePercent: processSchedulerSharePercent,
      } : {}),
      processSchedulerQueueDelayMs,
    } : {}),
    ...(chipsetDriver ? { chipsetDriverCpuLimitPercent: rounded(chipsetDriver.cpuCapacityLimitPercent) } : {}),
    displayRefreshHz: rounded(displayRefreshHz),
    ...(state.displayLink ? { displayCableMaxRefreshHz: displayCableMaxRefreshHz ?? profile.displayRefreshHz } : {}),
    ...(displayDockMaxRefreshHz === undefined ? {} : { displayDockMaxRefreshHz }),
    ...(vrmTemperatureC !== undefined ? {
      vrmTemperatureC: rounded(vrmTemperatureC),
      vrmPowerLimitPercent: rounded(vrmPowerLimitPercent ?? 0),
    } : {}),
    ...(portablePower ? {
      batteryRuntimeMinutes: rounded(batteryRuntimeMinutes ?? 0),
      batteryChargePercent: rounded(portablePower.batteryChargePercent),
      ...(components.batteryManagement ? { batteryManagementCapacityPercent: rounded(batteryManagementHealth * 100) } : {}),
      adapterAvailablePowerW: rounded(adapterAvailablePowerW),
      ...(portablePower.dcInputIntegrityPercent !== undefined ? {
        dcInputAvailablePowerW: rounded(dcInputAvailablePowerW),
        dcInputIntegrityPercent: rounded(dcInputIntegrityPercent),
      } : {}),
      portablePowerDemandW: rounded(portablePowerDemandW),
      portablePowerRatio: rounded(portablePowerRatio, 3),
      portablePowerLimited: portablePowerRatio < 0.98,
      ...(state.usbPdLink ? {
        usbPdCableRatedPowerW: rounded(state.usbPdLink.cableRatedPowerW),
        usbPdNegotiatedPowerW: rounded(state.usbPdLink.negotiatedPowerW),
      } : {}),
    } : {}),
    ...(thermalAssembly ? { fanRpm: rounded((300 + state.variables.fanCurve * 25) * fanHealthFactor) } : {}),
    ...(thermalAssembly ? { heatsinkEfficiencyPercent: rounded(thermalAssembly.heatsinkEfficiency) } : {}),
    ...(thermalAssembly?.intakeAirflowEfficiency === undefined ? {} : { intakeAirflowEfficiencyPercent: rounded(thermalAssembly.intakeAirflowEfficiency) }),
    ...(thermalAssembly?.pumpHealth === undefined ? {} : {
      waterPumpRpm: rounded(30 * thermalAssembly.pumpHealth),
      coolantFlowPercent: rounded(thermalAssembly.pumpHealth),
    }),
    ...(state.heatPipe ? { heatPipeTransferEfficiencyPercent: rounded(state.heatPipe.efficiencyPercent) } : {}),
  };
}

function currentSignals(state: ComputerState, metrics: SimulationMetrics): string[] {
  const signals: string[] = [];
  const workload = workloads[state.workloadId];
  const targetFps = workload.targetFps;
  const vramCapacityGb = state.profile.vramCapacityGb * healthFactor(state.components, 'gpu');
  const requestedTextureGb = state.variables.textureWorkingSetGb ?? 6;
  const requestedMemoryGb = (state.variables.workingSetGb ?? workload.workingSetGb) +
    Math.max(0, requestedTextureGb - vramCapacityGb) * 1.5 +
    (state.softwareService?.status === 'running' ? state.softwareService.memoryFootprintGb : 0);
  const memoryCapacityGb = state.profile.memoryCapacityGb * healthFactor(state.components, 'memory');
  if (metrics.cpuThrottle >= 5) signals.push('cpu-thermal-throttle');
  if (state.thermalAssembly && state.variables.fanCurve <= 10 && metrics.cpuThrottle >= 5) {
    signals.push('fan-curve-too-conservative');
  }
  if (state.thermalAssembly?.pumpHealth !== undefined && state.thermalAssembly.pumpHealth < 80) signals.push('water-pump-circulation-failure');
  if (state.heatPipe && state.heatPipe.efficiencyPercent < 80) signals.push('heat-pipe-transfer-limit');
  if (state.thermalAssembly && state.thermalAssembly.heatsinkEfficiency < 80) signals.push('radiator-fin-transfer-limit');
  if (state.thermalAssembly?.intakeAirflowEfficiency !== undefined && state.thermalAssembly.intakeAirflowEfficiency < 80) signals.push('case-intake-airflow-limit');
  if (metrics.cpuUtilization >= 95 && metrics.fps < targetFps * 0.9) signals.push('cpu-bound');
  const serviceCausesPaging = state.softwareService?.status === 'running' && requestedMemoryGb > memoryCapacityGb;
  if (metrics.memoryUtilization >= 95 && (serviceCausesPaging || metrics.storageActivity >= 95 || metrics.writeFailure)) signals.push('memory-pressure');
  if (metrics.storageActivity >= 95) signals.push('storage-saturation');
  if ((metrics.storageThermalThrottlePercent ?? 0) >= 5) signals.push('storage-controller-thermal-throttle');
  if (state.storageMedia && (metrics.storageMediaRetryPercent ?? 0) >= 20) signals.push('storage-media-retry');
  if (state.variables.storageFreeSpaceGb < 5) signals.push('storage-full');
  if (state.fileSystem?.mountMode === 'read-only') signals.push('file-system-read-only');
  if (state.fileSystem?.applicationWriteAllowed === false) signals.push('application-save-permission-denied');
  if (state.storageLink && state.storageLink.laneCount < 4) signals.push('storage-link-bandwidth-limit');
  if (state.usbStorageLink && state.usbStorageLink.negotiatedReadMbps < 1200) signals.push('usb-storage-link-bandwidth-limit');
  if (state.sataStorageLink && state.sataStorageLink.negotiatedReadMbps < 550) signals.push('sata-storage-link-bandwidth-limit');
  if (state.storageControllerDriver?.transferMode === 'pio-fallback') signals.push('storage-driver-pio-fallback');
  if (state.workloadId === 'boot-check' && state.bootStorageDriver?.binding === 'incompatible') signals.push('boot-storage-driver-mismatch');
  if (state.usbPeripheralDriver?.profile === 'long-dpc') signals.push('usb-peripheral-driver-latency');
  if (state.gpuPowerConnector && state.gpuPowerConnector.integrityPercent < 90) signals.push('gpu-power-connector-limit');
  if (state.cpuPowerConnector && state.cpuPowerConnector.integrityPercent < 90) signals.push('cpu-power-connector-limit');
  if (state.atxMainPowerConnector && state.atxMainPowerConnector.integrityPercent < 90) signals.push('atx-main-power-connection-loss');
  if (state.memoryTrainingProfile?.profile === 'unstable-xmp-expo') signals.push('memory-training-profile-unstable');
  if (state.graphicsRouting?.profile === 'power-saving-integrated') signals.push('game-routed-to-integrated-graphics');
  if (state.gameRuntimeProfile?.fpsLimitFps !== null && state.gameRuntimeProfile?.fpsLimitFps !== undefined &&
      state.gameRuntimeProfile.fpsLimitFps < targetFps) signals.push('game-frame-cap-limit');
  if (state.gpuPcieLink && (metrics.gpuPcieLinkCapacityGbps ?? 0) < state.gpuPcieLink.transferDemandGbps) signals.push('gpu-pcie-link-bandwidth-limit');
  if (state.memoryChannelLink && (metrics.memoryBandwidthCapacityGbps ?? 0) < state.memoryChannelLink.transferDemandGbps) signals.push('memory-channel-bandwidth-limit');
  if (state.softwareService?.status === 'running' && (state.softwareService.cpuDemand >= 10 || state.softwareService.memoryFootprintGb >= 2)) {
    signals.push('background-service-overload');
  }
  if (metrics.applicationLaunchBlocked) signals.push('memory-commit-limit-exceeded');
  if ((metrics.vrmPowerLimitPercent ?? 0) >= 5) signals.push('vrm-power-delivery-limit');
  if (metrics.firmwareSettingsRetained === false) signals.push('cmos-settings-reset');
  if (state.networkLink && (state.networkLink.cableIntegrityPercent < 80 ||
      state.networkLink.negotiatedSpeedMbps < state.profile.networkBandwidthMbps)) signals.push('damaged-network-link');
  if (healthFactor(state.components, 'network') < 0.8) signals.push('network-adapter-degraded');
  if (state.wifiLink && state.wifiLink.antennaIntegrityPercent < 80) signals.push('weak-wifi-antenna');
  if (state.networkStack && !state.networkStack.resolverConfigured) signals.push('network-name-resolution-failure');
  if (state.networkStack?.gameServiceAllowed === false) signals.push('network-firewall-policy-block');
  if (state.networkDriver?.profile === 'legacy-polling') signals.push('network-driver-compatibility-limit');
  if (state.operatingSystemUpdate?.status === 'regressed') signals.push('operating-system-update-regression');
  if (state.chipsetDriver?.profile === 'compatibility-fallback' && state.chipsetDriver.cpuCapacityLimitPercent < 100) {
    signals.push('chipset-driver-performance-cap');
  }
  if (state.processAffinity && state.processAffinity.allowedLogicalProcessors < state.processAffinity.systemLogicalProcessors &&
      metrics.cpuUtilization >= 95 && metrics.fps < targetFps * 0.9) signals.push('process-affinity-restriction');
  if (state.processWaitGraph?.cycleDetected) signals.push('process-deadlock-cycle');
  if (state.processScheduler?.backgroundPriority === 'high') signals.push('process-scheduler-starvation');
  const panelRefreshHz = state.profile.displayRefreshHz * healthFactor(state.components, 'display');
  const outputRefreshHz = Math.min(panelRefreshHz, state.displayLink?.cableMaxRefreshHz ?? panelRefreshHz);
  if (state.displayLink && outputRefreshHz < panelRefreshHz) signals.push('display-link-bandwidth-limit');
  const dockOutputRefreshHz = Math.min(panelRefreshHz, state.displayLink?.dockMaxRefreshHz ?? panelRefreshHz);
  if (state.displayLink?.dockMaxRefreshHz !== undefined && dockOutputRefreshHz < panelRefreshHz) signals.push('display-dock-bandwidth-limit');
  if (metrics.vramUtilization >= 100) signals.push('vram-pressure');
  if (metrics.gpuPowerLimit >= 5) signals.push('psu-power-limit');
  if ((metrics.gpuVrmPowerLimitPercent ?? 0) >= 5) signals.push('gpu-vrm-thermal-limit');
  if ((metrics.gpuMemoryRetryPercent ?? 0) >= 5) signals.push('gpu-memory-thermal-instability');
  if ((metrics.gpuMemoryRetryPercent ?? 0) >= 5) signals.push('gpu-memory-thermal-instability');
  if (healthFactor(state.components, 'driver') < 0.8 && metrics.fps < targetFps * 0.9) signals.push('graphics-driver-degraded');
  if (metrics.portablePowerLimited) signals.push('portable-power-limit');
  if (state.components.batteryManagement && healthFactor(state.components, 'batteryManagement') < 0.95) signals.push('battery-management-discharge-limit');
  if (state.portablePower?.mode === 'adapter' && (state.portablePower.dcInputIntegrityPercent ?? 100) < 90) signals.push('dc-input-contact-loss');
  if (state.usbPdLink && state.usbPdLink.negotiatedPowerW < Math.min(state.usbPdLink.sourcePowerW, state.usbPdLink.cableRatedPowerW) * 0.8) {
    signals.push('usb-pd-negotiation-failure');
  }
  if (state.portablePower?.mode === 'battery' &&
      metrics.batteryRuntimeMinutes !== undefined && metrics.batteryRuntimeMinutes < (state.portablePower.minimumRuntimeMinutes ?? 0)) {
    signals.push('battery-runtime-low');
  }
  if (metrics.gpuUtilization >= 95 && metrics.fps < targetFps * 0.9) signals.push('gpu-bound');
  if (panelRefreshHz < targetFps && healthFactor(state.components, 'display') < 1) signals.push('display-refresh-limit');
  if (metrics.packetLossPercent >= 2 || metrics.networkLatencyMs >= 120) signals.push('network-congestion');
  if (metrics.bootStatus !== '就绪') signals.push('boot-chain-failure');
  return signals;
}

const signalMessages: Record<string, { cause: string; recovered: string }> = {
  'cpu-thermal-throttle': { cause: '散热余量不足，CPU 温度升高并触发保护性降频。', recovered: 'CPU 温度回到安全区间，热降频已解除。' },
  'fan-curve-too-conservative': { cause: 'UEFI 训练档案把风扇响应压在极安静区间；风扇本体、散热器和风道正常，但持续负载时转速爬升不足并触发热降频。该曲线刻度仅用于本案例，不是通用风扇转速或温度标准。', recovered: '恢复适合持续负载的平衡风扇响应后，风扇转速、CPU 温度和保护性降频回到本训练台目标范围。' },
  'memory-pressure': { cause: '当前工作集超过可用内存，系统开始压缩或换页。', recovered: '工作集回到可用内存范围，内存压力已解除。' },
  'storage-saturation': { cause: '存储请求超过可持续读取能力，队列与等待时间上升。', recovered: '存储负载回到设备可持续范围。' },
  'storage-full': { cause: '系统盘可用空间低于安全余量，应用缓存与页面文件写入失败。', recovered: '系统盘恢复可用空间，缓存和页面文件可以继续写入。' },
  'file-system-read-only': { cause: '文件系统因日志/元数据不一致进入只读保护；磁盘仍在线且有剩余空间，但系统写入被拒绝。', recovered: '文件系统元数据修复并重新挂载为读写，应用写入恢复。' },
  'application-save-permission-denied': { cause: '游戏存档目录的访问控制列表没有授予游戏进程所需写入权限；卷仍以读写方式挂载，剩余空间充足。', recovered: '恢复游戏目录所需的最小写入权限后，存档写入恢复；不需要授予全盘或所有用户完全控制。' },
  'battery-management-discharge-limit': { cause: '电池电芯仍健康，但电池管理控制器只许可部分持续放电功率；平台保护因此限制 CPU/GPU，并压低估算续航。', recovered: '电池管理控制器恢复放电许可后，健康电芯可按额定能力供电；同一离电负载下性能与续航恢复。' },
  'water-pump-circulation-failure': { cause: '水冷泵转速和冷却液循环不足；冷排风扇仍正常转动，但 CPU 热量无法有效传至冷排，持续负载触发保护性降频。', recovered: '更换并排气后水冷泵恢复额定转速与流量；原风扇和冷排继续使用，同一持续负载下温度与帧率恢复。' },
  'heat-pipe-transfer-limit': { cause: 'CPU 导热界面和风扇均正常，但热管传热效率过低，热量无法及时从底座送到鳍片；持续负载触发 CPU 保护性降频。', recovered: '热管传热效率恢复；同一负载下热量重新送达散热鳍片，CPU 温度和降频回到安全范围。' },
  'memory-channel-bandwidth-limit': { cause: '内存容量足够且工作集未触发换页，但 DIMM 插槽训练只启用一个内存通道；持续游戏负载需要的带宽超过单通道上限。', recovered: 'DIMM 重新安装到匹配通道插槽并完成训练后，双通道带宽恢复；容量和工作集未改变，同一负载下帧率恢复。' },
  'radiator-fin-transfer-limit': { cause: '风扇转速、CPU 接触面和热管传热均正常，但散热鳍片/防尘网被灰尘堵塞，空气无法有效带走热量；持续负载触发保护性降频。', recovered: '清洁鳍片并恢复无遮挡气流后，散热器换热能力回升；风扇、热管和导热界面不变，同一负载的温度、降频与帧率恢复。' },
  'case-intake-airflow-limit': { cause: '机箱前置进风防尘网被灰尘堵塞，风扇转速正常但进气量不足；散热鳍片和热管健康，持续负载仍会因空气供应受限而过热降频。', recovered: '清洁并晾干机箱进风滤网后，进气量恢复；鳍片、风扇转速和热管保持不变，同一负载下温度与帧率恢复。' },
  'storage-link-bandwidth-limit': { cause: 'M.2 SSD 与主板插槽的 PCIe 链路只训练到较少通道，队列负载超过当前链路吞吐；SSD 本体与文件系统仍健康。', recovered: '重新安装 NVMe SSD 并确认固定螺柱/金手指接触后，PCIe 链路训练恢复到预期通道数，存储队列回落。' },
  'usb-storage-link-bandwidth-limit': { cause: '外置 SSD 使用的 USB-C 线材只协商到 USB 2.0 级别，读入速度受连接线限制；外置 SSD、主机控制器、系统盘和文件系统都健康。', recovered: '换用支持 USB 3.2 Gen 2 数据传输的合格线材并重新连接后，外置 SSD 链路恢复高速协商，资产流送等待下降。' },
  'sata-storage-link-bandwidth-limit': { cause: 'SATA SSD 与主板之间的串行数据线接点损坏，链路回落到低速档；SSD 闪存、控制器、SATA 端口和存储驱动均正常。', recovered: '断电后更换合格 SATA 数据线并确认两端卡扣到位，同一负载下链路恢复 SATA 6 Gb/s 教学档，存储队列与资源等待下降。' },
  'storage-driver-pio-fallback': { cause: 'SATA 物理链路仍为 6 Gb/s，设备和端口健康；操作系统存储控制器驱动被配置为 PIO 兼容传输，吞吐受软件模式限制。', recovered: '在虚拟维护台核对设备、线缆和事件日志均正常后，恢复控制器 DMA 传输模式；SATA 链路与硬件保持不变，存储吞吐恢复。' },
  'boot-storage-driver-mismatch': { cause: '启动卷已被固件识别，但虚拟系统未加载与存储控制器匹配的启动驱动。', recovered: '匹配的虚拟存储控制器驱动已恢复，启动链继续进入系统。' },
  'storage-controller-thermal-throttle': { cause: 'M.2 NVMe 控制器在持续读写负载中超过教学模型的热降速阈值；SSD 健康、PCIe 链路与存储驱动正常，散热片/导热垫接触不良使控制器无法散热。', recovered: '重新安装匹配的 M.2 散热片并确认导热垫与控制器接触后，控制器温度回落、热降速解除；SSD、PCIe 链路、驱动与同一负载均保持不变。' },
  'storage-media-retry': { cause: '训练用 SSD 介质健康度下降，读取重试占用吞吐；控制器温度、PCIe 链路与驱动正常。请先保护素材，再判断是否需要更换存储。', recovered: '训练用介质更换后健康读数恢复，读取重试归零；在同一素材负载下复测确认吞吐恢复。' },
  'gpu-power-connector-limit': { cause: '显卡 PCIe 辅助供电线束或插头接触电阻过高，GPU 供电能力下降并触发显卡自身功率保护；整机电源输出和 CPU 均正常。', recovered: '断电后检查并更换/重新固定符合显卡规格的 PCIe 辅助供电线，确认插头完全锁止；保留原电源和显卡后同负载复测。' },
  'cpu-power-connector-limit': { cause: '训练机 CPU EPS 供电线束与主板 8-pin 接口接触不良；本教学模型中处理器可用性能容量下降，而整机电源额定能力、主板 VRM 温度与 CPU 核心健康均保持正常对照。', recovered: '关闭并断开交流电，按主板/电源手册核对 EPS/CPU 插头与线束，检查锁扣和端子；只使用该电源对应的原厂/兼容 CPU 线束，完全锁止后保留 CPU、主板和电源进行同负载复测。该性能比例为虚拟教学模型，不代表通用故障读数。' },
  'atx-main-power-connection-loss': { cause: '本虚拟训练机把 ATX 24-pin 主板主供电接点异常设置为无法完成 POST；ATX 接点完整度百分比是该模拟案例的抽象状态，不是现实电气测试读数。电源额定输出和主板自检硬件保持健康对照。', recovered: '关机并拔除交流电后，按主板和 PSU 厂商说明检查 ATX 24-pin 插头两端锁扣/端子；模块化电源线仅使用该 PSU 型号匹配的原厂线束。重新可靠连接后用原 CPU、主板、电源执行 POST 复测；不带电插拔，也不混用其他线缆。' },
  'gpu-pcie-link-bandwidth-limit': { cause: '显卡金手指与 PCIe 插槽接触不稳，链路只以较少通道训练；高画质场景的资源传输超过当前简化模型链路能力，GPU、辅助供电、驱动和主板均正常。', recovered: '断电后重新安装显卡并确认卡扣锁止、插槽无异物；链路训练恢复到目标代际与通道数，同一图形负载下帧率恢复。' },
  'background-service-overload': { cause: '一个随系统启动的后台服务持续占用 CPU 与内存，挤压游戏前台工作集和计算时间。', recovered: '已停用故障服务的自启动并结束当前进程，释放出的 CPU/内存可供游戏使用。' },
  'memory-commit-limit-exceeded': { cause: '虚拟训练机的应用提交需求超过物理内存与分页文件共同形成的提交上限；此读数是简化教学模型，不代表实际系统阈值。', recovered: '恢复系统管理分页文件后，训练模型中的提交上限覆盖本次应用需求；物理内存仍是独立资源，分页文件不等于 RAM。' },
  'vrm-power-delivery-limit': { cause: '主板 VRM 供电级散热异常，持续负载下温度触发处理器供电保护；CPU 核心温度和整机电源余量仍正常。', recovered: '主板 VRM 热传导恢复，处理器供电限制解除；原 CPU 与电源可继续稳定运行。' },
  'gpu-vrm-thermal-limit': { cause: '显卡板载 VRM 热传导效率过低，持续图形负载时 VRM 温度触发显卡供电保护；GPU 核心自检、核心散热、PCIe 辅助供电线与整机电源保持正常。', recovered: '恢复显卡 VRM 散热垫与散热片接触后，板载 VRM 供电限制解除；保留原 GPU 核心、风扇、供电线和整机电源，同一图形负载复测。' },
  'gpu-memory-thermal-instability': { cause: '训练模型中的 GPU 显存热传递效率过低，持续高纹理负载时产生重试与帧等待；显存容量仍足够，GPU 核心、VRM 供电和系统内存保持健康对照。', recovered: '恢复该训练显卡显存散热垫/散热片的接触后，模型中的显存重试与帧等待消失；显存容量、GPU 核心和供电路径不变，同一负载复测。' },
  'cmos-settings-reset': { cause: 'RTC/CMOS 备用电池电压过低，断电后无法可靠保留时间和启动顺序。', recovered: '更换备用电池并重新设置日期与启动顺序后，固件设置已保留。' },
  'damaged-network-link': { cause: '网线或 RJ45 接触状态异常导致链路降速并产生物理层误码；网卡仍正常工作。', recovered: '更换/压接合格网线并确认接口卡扣到位后，链路重新协商到千兆且误码清零。' },
  'network-adapter-degraded': { cause: '网卡控制器模块自身或其插槽接触不稳，设备在持续网络负载下产生控制器错误与接口重置；网线、驱动、DNS 和安全规则保持正常。', recovered: '断电并做好静电防护后，检查网卡模块与插槽、清洁触点并重新固定；控制器在同一负载下恢复稳定收发。' },
  'weak-wifi-antenna': { cause: '无线天线馈线或铰链连接异常，接收信号和协商带宽下降，造成无线高延迟与丢包；网卡、驱动和路由器工作正常。', recovered: '重新固定/更换无线天线组件后，信号强度与协商速率恢复，同一无线网络负载下的延迟和丢包下降。' },
  'network-name-resolution-failure': { cause: '系统网络栈中的 DNS 解析器配置缺失或失效；网关和公网 IP 链路正常，但游戏服务器域名无法解析。', recovered: '恢复经过批准的 DNS 解析器并清除旧缓存后，域名解析恢复；网卡、网线和游戏文件均未更换。' },
  'network-firewall-policy-block': { cause: '操作系统防火墙中一条过宽的出站规则误拦截游戏资源服务；DNS、网关、网卡和驱动均正常。', recovered: '删除或修正该条误拦截规则，仅恢复已验证的游戏资源服务出站权限；防火墙仍保持开启。' },
  'network-driver-compatibility-limit': { cause: '网卡、网线、DNS 与安全策略均正常；系统恢复后加载旧版兼容轮询驱动，关闭硬件卸载并把有效网络吞吐限制到额定能力的 10%，高负载因此产生排队、延迟与丢包。', recovered: '在虚拟系统维护台核验设备 ID 与签名后安装匹配的 OEM 网卡驱动，恢复受支持的硬件卸载；保留网卡、网线、接入点与安全策略。' },
  'operating-system-update-regression': { cause: '最近的系统兼容性更新错误地把 CPU 性能策略上限设为 45%；处理器、散热、主板供电和驱动均正常，固定游戏负载因此受到软件限速。', recovered: '仅回滚造成回归的兼容性更新并恢复系统还原点中的性能策略；保留安全定义和设备防护，等待修正版再安装。' },
  'process-affinity-restriction': { cause: '训练启动器给游戏进程保留的处理器亲和性掩码过窄；硬件仍健康，但该进程只能在少数逻辑处理器上运行。', recovered: '清除训练启动器的过窄亲和性覆盖并恢复系统默认调度；同负载下游戏进程可在全部逻辑处理器上运行。' },
  'process-deadlock-cycle': { cause: '两个虚拟工作线程各自持有另一个线程需要的锁，等待关系形成闭环；调度器无法让该环自行前进，处理器和内存仍可正常工作。', recovered: '在虚拟维护台按等待链定位到引入锁顺序冲突的插件版本，隔离该版本并重启受影响的训练应用；等待环解除，原硬件和其他服务保持不变。' },
  'process-scheduler-starvation': { cause: '虚拟后台采集任务持续以高优先级进入就绪队列，游戏前台线程长期得不到足够时间片；CPU 仍在工作，但渲染任务排队。', recovered: '把冲突的后台采集任务恢复为普通优先级后，前台游戏线程重新获得调度时间；保留任务、硬件和其他服务。' },
  'chipset-driver-performance-cap': { cause: '本训练案例的芯片组驱动回退到了兼容电源配置，将 CPU 性能上限压低；CPU、主板和散热健康，异常在虚拟系统维护链。', recovered: '从隔离恢复点恢复匹配平台的签名芯片组驱动配置后，CPU 性能上限回到本案例基准；该限制只属于本模拟案例。' },
  'display-link-bandwidth-limit': { cause: '显示链路中的外接视频线或笔记本内屏排线带宽低于当前显示模式；GPU 仍按原速度渲染，但屏幕收到的刷新率受限。', recovered: '更换匹配设备形态与显示模式的合格排线/视频线后，显示链路恢复目标刷新率，GPU 渲染帧率本身不变。' },
  'display-dock-bandwidth-limit': { cause: 'USB-C 扩展坞的视频输出能力低于当前屏幕模式；GPU 渲染帧率与视频线带宽正常，受限发生在扩展坞内部的显示通道。', recovered: '换用明确支持当前分辨率/刷新率的扩展坞后，屏幕输出达到目标刷新率；GPU 渲染帧率与视频线保持不变。' },
  'vram-pressure': { cause: '图形纹理工作集超过独立显存容量，溢出数据需要通过共享路径访问。', recovered: '纹理工作集回到显存容量内，显存溢出已解除。' },
  'psu-power-limit': { cause: '整机瞬时功耗超过供电余量，部件受到功率限制。', recovered: '供电恢复余量，功率限制已解除。' },
  'portable-power-limit': { cause: '笔记本电池或适配器无法提供当前工况所需功率，处理器与显卡受到平台供电限制。', recovered: '笔记本供电恢复到当前工况所需余量。' },
  'dc-input-contact-loss': { cause: '笔记本 DC-in 电源插孔接触电阻升高，额定功率充足的适配器仍在插孔处丢失可用功率；电池、适配器本体与系统负载均正常。', recovered: '清理并更换损坏的 DC-in 插孔组件后，适配器功率能稳定传入主板，平台供电限制解除。' },
  'usb-pd-negotiation-failure': { cause: 'USB-C 充电器与 5 A 供电线均支持 100 W，但笔记本 PD 控制器未建立高压大电流合同，只退回安全的 15 W 默认供电档；电池、适配器和线缆均正常。', recovered: '重新固定/更换 USB-C PD 控制器板并重新协商后，笔记本与原 100 W 适配器、线缆建立额定供电合同。' },
  'graphics-driver-degraded': { cause: '显卡驱动未启用完整硬件加速路径，图形任务退回低效兼容模式。', recovered: '显卡驱动已恢复硬件加速，图形提交路径正常。' },
  'battery-runtime-low': { cause: '电池可用容量无法满足本案的移动续航目标。', recovered: '同一负载下的估算续航已达到本案目标。' },
  'gpu-bound': { cause: '图形工作量已占满 GPU，帧率受图形处理能力限制。', recovered: 'GPU 工作量已有余量，图形瓶颈已解除。' },
  'network-congestion': { cause: '网络负载、链路距离或网卡状态正在增加延迟与丢包。', recovered: '网络延迟和丢包回到当前链路的正常范围。' },
  'boot-chain-failure': { cause: '虚拟启动链检查失败，需沿固件、启动设备、系统和驱动逐项排查。', recovered: '虚拟启动链各阶段均已通过检查。' },
  'memory-training-profile-unstable': { cause: '训练台 UEFI 的 XMP/EXPO 内存超频档案无法稳定完成训练；本案内存模块健康，使用 JEDEC 默认配置可作为对照。', recovered: '恢复稳定的 JEDEC 默认内存训练档案后，POST 通过；性能档案需在硬件兼容性与稳定性验证后再逐步启用。' },
  'game-routed-to-integrated-graphics': { cause: '本案例中的游戏进程被系统节能图形偏好分配给集成显卡；独立显卡与驱动均保持健康。性能影响是独立训练模型，不是通用 FPS 预测。', recovered: '游戏图形偏好切换到高性能独立显卡后，固定负载的渲染能力恢复；其它应用仍可按需使用节能图形路径。' },
  'game-frame-cap-limit': { cause: '当前游戏自己的配置文件将帧率限制在低于训练目标的上限；GPU 渲染能力高于实际帧率，硬件没有饱和。', recovered: '仅清除当前游戏配置文件中的帧率上限后，实际帧率恢复到显示与渲染路径可支持的范围；其它游戏配置保持不变。' },
};

export function createComputerState(seed: number, workloadId: WorkloadId = 'desktop', setup: SimulationSetup = {}): CurrentComputerState {
  const safeSeed = Number.isSafeInteger(seed) ? seed >>> 0 : 1;
  const base: ComputerState = {
    rulesVersion: SIMULATION_RULES_VERSION,
    seed: safeSeed,
    tick: 0,
    elapsedMs: 0,
    activeWorld: 'overview',
    workloadId,
    components: makeComponents(),
    profile: { ...initialProfile },
    variables: { ...initialVariables },
    metrics: { ...emptyMetrics, networkLatencyMs: initialProfile.networkBaseLatencyMs, powerHeadroomW: initialProfile.psuCapacityW },
    activeSignals: [],
    events: [],
  };
  return configureComputerState(base, setup) as CurrentComputerState;
}

/** Recalculate a persisted v1 machine under current v2 rules for new gameplay. */
export function upgradeComputerState(state: ComputerState): CurrentComputerState {
  if (state.rulesVersion === SIMULATION_RULES_VERSION) return state as CurrentComputerState;
  const current = { ...state, rulesVersion: SIMULATION_RULES_VERSION } as CurrentComputerState;
  const metrics = calculateMetrics(current, current.tick);
  return { ...current, metrics, activeSignals: currentSignals(current, metrics) };
}

/**
 * Applies trusted scenario content to the virtual machine and recalculates its
 * observable state. Player submitted changes must continue to use validated
 * SimulationCommand values instead.
 */
export function configureComputerState(state: ComputerState, setup: SimulationSetup, actionMessage?: string): ComputerState {
  if (state.rulesVersion === LEGACY_SIMULATION_RULES_VERSION) {
    return simulationV1.configureComputerState(state as unknown as simulationV1.ComputerState, setup as simulationV1.SimulationSetup, actionMessage) as unknown as ComputerState;
  }
  if (!setup || typeof setup !== 'object') throw new TypeError('Simulation setup must be an object');

  const portablePower = setup.portablePower
    ? { ...state.portablePower, ...setup.portablePower, rulesVersion: 'laptop-power-v2' as const }
    : state.portablePower;
  if (portablePower) {
    const validNumber = (value: number, minimum: number, maximum: number) =>
      Number.isFinite(value) && value >= minimum && value <= maximum;
    if (!['battery', 'adapter'].includes(portablePower.mode) ||
        !validNumber(portablePower.batteryCapacityWh, 10, 150) ||
        !validNumber(portablePower.batteryChargePercent, 0, 100) ||
        !validNumber(portablePower.adapterRatedW, 20, 500) ||
        !validNumber(portablePower.platformDemandW, 10, 500) ||
        (portablePower.batteryMaxDischargeW !== undefined && !validNumber(portablePower.batteryMaxDischargeW, 10, 500)) ||
        (portablePower.dcInputIntegrityPercent !== undefined && !validNumber(portablePower.dcInputIntegrityPercent, 0, 100)) ||
        (portablePower.minimumRuntimeMinutes !== undefined && !validNumber(portablePower.minimumRuntimeMinutes, 0, 600))) {
      throw new RangeError('Invalid laptop power profile');
    }
  }

  const profile = { ...state.profile, ...(setup.profile ?? {}) };
  for (const [key, value] of Object.entries(profile)) {
    if (!Number.isFinite(value) || value <= 0) throw new RangeError('Invalid simulation profile value: ' + key);
  }

  const variables = { ...state.variables, ...(setup.variables ?? {}) };
  const variableBounds: Record<keyof SimulationVariables, [number, number]> = {
    resolutionScale: [0.5, 2],
    workingSetGb: [1, 64],
    textureWorkingSetGb: [0.5, 64],
    storageFreeSpaceGb: [0, 10_000],
    fanCurve: [0, 100],
    networkDistanceKm: [1, 5000],
  };
  for (const [key, value] of Object.entries(variables) as [keyof SimulationVariables, number | null][]) {
    if (value === null && (key === 'workingSetGb' || key === 'textureWorkingSetGb')) continue;
    const [minimum, maximum] = variableBounds[key];
    if (typeof value !== 'number' || !Number.isFinite(value) || value < minimum || value > maximum) {
      throw new RangeError('Invalid simulation variable value: ' + key);
    }
  }

  const components: SimulationComponents = { ...state.components };
  if (portablePower) {
    components.battery ??= { installed: true, health: 100 };
    components.adapter ??= { installed: true, health: 100 };
    if (Object.hasOwn(setup.componentHealth ?? {}, 'batteryManagement')) components.batteryManagement ??= { installed: true, health: 100 };
    if (setup.usbPdLink || state.usbPdLink) components.usbPdController ??= { installed: true, health: 100 };
  }
  for (const [componentId, health] of Object.entries(setup.componentHealth ?? {}) as [ConfigurableComponentId, number][]) {
    if (!configurableComponentIds.includes(componentId) || !Number.isFinite(health) || health < 0 || health > 100) {
      throw new RangeError('Invalid component health: ' + componentId);
    }
    if ((componentId === 'battery' || componentId === 'batteryManagement' || componentId === 'adapter') && !portablePower) {
      throw new RangeError('Laptop-only component configured without a laptop power model: ' + componentId);
    }
    const existing = components[componentId] ?? { installed: true, health: 100 };
    components[componentId] = { ...existing, health };
  }

  const thermalAssembly = setup.thermalAssembly
    ? { ...setup.thermalAssembly, rulesVersion: 'thermal-assembly-v1' as const }
    : state.thermalAssembly;
  if (thermalAssembly && [thermalAssembly.fanHealth, thermalAssembly.interfaceEfficiency, thermalAssembly.heatsinkEfficiency, ...(thermalAssembly.pumpHealth === undefined ? [] : [thermalAssembly.pumpHealth]), ...(thermalAssembly.intakeAirflowEfficiency === undefined ? [] : [thermalAssembly.intakeAirflowEfficiency])]
    .some((value) => !Number.isFinite(value) || value < 0 || value > 100)) {
    throw new RangeError('Invalid thermal assembly profile');
  }
  const heatPipe = setup.heatPipe
    ? { ...setup.heatPipe, rulesVersion: 'heatpipe-transfer-v1' as const }
    : state.heatPipe;
  if (heatPipe && (!Number.isFinite(heatPipe.efficiencyPercent) || heatPipe.efficiencyPercent < 0 || heatPipe.efficiencyPercent > 100)) {
    throw new RangeError('Invalid heat-pipe transfer profile');
  }

  const fileSystem = setup.fileSystem
    ? {
        ...setup.fileSystem,
        rulesVersion: setup.fileSystem.applicationWriteAllowed === undefined
          ? 'filesystem-repair-v1' as const
          : 'filesystem-repair-v2' as const,
      }
    : state.fileSystem;
  if (fileSystem && (!['read-write', 'read-only'].includes(fileSystem.mountMode) ||
      (fileSystem.applicationWriteAllowed !== undefined && typeof fileSystem.applicationWriteAllowed !== 'boolean'))) {
    throw new RangeError('Invalid filesystem mount mode');
  }
  const storageLink = setup.storageLink
    ? { ...setup.storageLink, rulesVersion: 'storage-link-v1' as const }
    : state.storageLink;
  if (storageLink && ![1, 2, 4].includes(storageLink.laneCount)) {
    throw new RangeError('Invalid storage link profile');
  }
  const usbStorageLink = setup.usbStorageLink
    ? { ...setup.usbStorageLink, rulesVersion: 'usb-storage-link-v1' as const }
    : state.usbStorageLink;
  if (usbStorageLink && ![35, 300, 1200].includes(usbStorageLink.negotiatedReadMbps)) {
    throw new RangeError('Invalid USB storage link profile');
  }
  const sataStorageLink = setup.sataStorageLink
    ? { ...setup.sataStorageLink, rulesVersion: 'sata-storage-link-v1' as const }
    : state.sataStorageLink;
  if (sataStorageLink && ![150, 300, 550].includes(sataStorageLink.negotiatedReadMbps)) {
    throw new RangeError('Invalid SATA storage link profile');
  }
  const storageControllerDriver = setup.storageControllerDriver
    ? { ...setup.storageControllerDriver, rulesVersion: 'storage-controller-driver-v1' as const }
    : state.storageControllerDriver;
  if (storageControllerDriver && !['pio-fallback', 'dma-enabled'].includes(storageControllerDriver.transferMode)) {
    throw new RangeError('Invalid storage controller driver profile');
  }
  const bootStorageDriver = setup.bootStorageDriver
    ? { ...setup.bootStorageDriver, rulesVersion: 'boot-storage-driver-v1' as const }
    : state.bootStorageDriver;
  if (bootStorageDriver && !['incompatible', 'matched'].includes(bootStorageDriver.binding)) {
    throw new RangeError('Invalid boot storage driver binding');
  }
  const storageThermal = setup.storageThermal
    ? { ...setup.storageThermal, rulesVersion: 'storage-thermal-v1' as const }
    : state.storageThermal;
  if (storageThermal && (!Number.isFinite(storageThermal.heatsinkEfficiencyPercent) ||
      storageThermal.heatsinkEfficiencyPercent < 0 || storageThermal.heatsinkEfficiencyPercent > 100)) {
    throw new RangeError('Invalid SSD heatsink thermal profile');
  }
  const storageMedia = setup.storageMedia
    ? { ...setup.storageMedia, rulesVersion: 'storage-media-v1' as const }
    : state.storageMedia;
  if (storageMedia && storageMedia.rulesVersion !== 'storage-media-v1') {
    throw new RangeError('Invalid SSD media wear profile');
  }
  const gpuPowerConnector = setup.gpuPowerConnector
    ? { ...setup.gpuPowerConnector, rulesVersion: 'gpu-power-connector-v1' as const }
    : state.gpuPowerConnector;
  if (gpuPowerConnector && (!Number.isFinite(gpuPowerConnector.integrityPercent) || gpuPowerConnector.integrityPercent < 0 || gpuPowerConnector.integrityPercent > 100)) {
    throw new RangeError('Invalid GPU power connector profile');
  }
  const cpuPowerConnector = setup.cpuPowerConnector
    ? { ...setup.cpuPowerConnector, rulesVersion: 'cpu-power-connector-v1' as const }
    : state.cpuPowerConnector;
  if (cpuPowerConnector && (!Number.isFinite(cpuPowerConnector.integrityPercent) || cpuPowerConnector.integrityPercent < 0 || cpuPowerConnector.integrityPercent > 100)) {
    throw new RangeError('Invalid CPU EPS power connector profile');
  }
  const atxMainPowerConnector = setup.atxMainPowerConnector
    ? { ...setup.atxMainPowerConnector, rulesVersion: 'atx-main-power-connector-v1' as const }
    : state.atxMainPowerConnector;
  if (atxMainPowerConnector && (!Number.isFinite(atxMainPowerConnector.integrityPercent) || atxMainPowerConnector.integrityPercent < 0 || atxMainPowerConnector.integrityPercent > 100)) {
    throw new RangeError('Invalid ATX 24-pin main power connector profile');
  }
  const memoryTrainingProfile = setup.memoryTrainingProfile
    ? { ...setup.memoryTrainingProfile, rulesVersion: 'memory-training-profile-v1' as const }
    : state.memoryTrainingProfile;
  if (memoryTrainingProfile && !['safe-default', 'unstable-xmp-expo'].includes(memoryTrainingProfile.profile)) {
    throw new RangeError('Invalid UEFI memory training profile');
  }
  const graphicsRouting = setup.graphicsRouting
    ? { ...setup.graphicsRouting, rulesVersion: 'graphics-routing-v1' as const }
    : state.graphicsRouting;
  if (graphicsRouting && !['power-saving-integrated', 'high-performance-discrete'].includes(graphicsRouting.profile)) {
    throw new RangeError('Invalid per-game graphics route');
  }
  const gameRuntimeProfile = setup.gameRuntimeProfile
    ? { ...setup.gameRuntimeProfile, rulesVersion: 'game-runtime-profile-v1' as const }
    : state.gameRuntimeProfile;
  if (gameRuntimeProfile && ![null, 30, 60, 90, 120, 144, 240].includes(gameRuntimeProfile.fpsLimitFps)) {
    throw new RangeError('Invalid per-game frame cap');
  }
  const gpuPcieLink = setup.gpuPcieLink
    ? { ...setup.gpuPcieLink, rulesVersion: 'gpu-pcie-link-v1' as const }
    : state.gpuPcieLink;
  if (gpuPcieLink && (![3, 4].includes(gpuPcieLink.generation) || ![1, 4, 8, 16].includes(gpuPcieLink.laneCount) ||
      !Number.isFinite(gpuPcieLink.transferDemandGbps) || gpuPcieLink.transferDemandGbps <= 0 || gpuPcieLink.transferDemandGbps > 512)) {
    throw new RangeError('Invalid GPU PCIe link profile');
  }
  const memoryChannelLink = setup.memoryChannelLink
    ? { ...setup.memoryChannelLink, rulesVersion: 'memory-channel-v1' as const }
    : state.memoryChannelLink;
  if (memoryChannelLink && (![1, 2].includes(memoryChannelLink.activeChannels) ||
      !Number.isFinite(memoryChannelLink.bandwidthPerChannelGbps) || memoryChannelLink.bandwidthPerChannelGbps <= 0 || memoryChannelLink.bandwidthPerChannelGbps > 256 ||
      !Number.isFinite(memoryChannelLink.transferDemandGbps) || memoryChannelLink.transferDemandGbps <= 0 || memoryChannelLink.transferDemandGbps > 1024)) {
    throw new RangeError('Invalid memory channel link profile');
  }

  const softwareService = setup.softwareService
    ? { ...setup.softwareService, rulesVersion: 'software-service-v1' as const }
    : state.softwareService;
  if (softwareService && (!['running', 'disabled'].includes(softwareService.status) ||
      !Number.isFinite(softwareService.cpuDemand) || softwareService.cpuDemand < 0 || softwareService.cpuDemand > 100 ||
      !Number.isFinite(softwareService.memoryFootprintGb) || softwareService.memoryFootprintGb < 0 || softwareService.memoryFootprintGb > 32)) {
    throw new RangeError('Invalid software service profile');
  }
  const pagingFile = setup.pagingFile
    ? { ...setup.pagingFile, rulesVersion: 'paging-file-v1' as const }
    : state.pagingFile;
  if (pagingFile && (!['custom', 'system-managed'].includes(pagingFile.mode) ||
      !Number.isFinite(pagingFile.capacityGb) || pagingFile.capacityGb < 0 || pagingFile.capacityGb > 256 ||
      !Number.isFinite(pagingFile.commitChargeGb) || pagingFile.commitChargeGb < 0 || pagingFile.commitChargeGb > 512)) {
    throw new RangeError('Invalid OS paging-file model');
  }

  const motherboardPower = setup.motherboardPower
    ? { ...setup.motherboardPower, rulesVersion: 'motherboard-power-v1' as const }
    : state.motherboardPower;
  if (motherboardPower && (!Number.isFinite(motherboardPower.vrmCoolingEfficiency) ||
      motherboardPower.vrmCoolingEfficiency < 0 || motherboardPower.vrmCoolingEfficiency > 100)) {
    throw new RangeError('Invalid motherboard power profile');
  }

  const gpuVrmThermal = setup.gpuVrmThermal
    ? { ...setup.gpuVrmThermal, rulesVersion: 'gpu-vrm-thermal-v1' as const }
    : state.gpuVrmThermal;
  if (gpuVrmThermal && (!Number.isFinite(gpuVrmThermal.coolingEfficiencyPercent) ||
      gpuVrmThermal.coolingEfficiencyPercent < 0 || gpuVrmThermal.coolingEfficiencyPercent > 100)) {
    throw new RangeError('Invalid GPU VRM thermal profile');
  }

  const gpuMemoryThermal = setup.gpuMemoryThermal
    ? { ...setup.gpuMemoryThermal, rulesVersion: 'gpu-memory-thermal-v1' as const }
    : state.gpuMemoryThermal;
  if (gpuMemoryThermal && (!Number.isFinite(gpuMemoryThermal.coolingEfficiencyPercent) ||
      gpuMemoryThermal.coolingEfficiencyPercent < 0 || gpuMemoryThermal.coolingEfficiencyPercent > 100)) {
    throw new RangeError('Invalid GPU memory thermal profile');
  }

  const cmosBattery = setup.cmosBattery
    ? { ...setup.cmosBattery, rulesVersion: 'cmos-battery-v1' as const }
    : state.cmosBattery;
  if (cmosBattery && (!Number.isFinite(cmosBattery.healthPercent) || cmosBattery.healthPercent < 0 || cmosBattery.healthPercent > 100 ||
      typeof cmosBattery.bootOrderConfigured !== 'boolean')) {
    throw new RangeError('Invalid CMOS battery profile');
  }

  const networkLink = setup.networkLink
    ? { ...setup.networkLink, rulesVersion: 'network-link-v1' as const }
    : state.networkLink;
  if (networkLink && (!Number.isFinite(networkLink.cableIntegrityPercent) || networkLink.cableIntegrityPercent < 0 ||
      networkLink.cableIntegrityPercent > 100 || ![10, 100, 1000].includes(networkLink.negotiatedSpeedMbps))) {
    throw new RangeError('Invalid network link profile');
  }
  const wifiLink = setup.wifiLink
    ? { ...setup.wifiLink, rulesVersion: 'wifi-link-v1' as const }
    : state.wifiLink;
  if (wifiLink && (!Number.isFinite(wifiLink.antennaIntegrityPercent) ||
      wifiLink.antennaIntegrityPercent < 0 || wifiLink.antennaIntegrityPercent > 100)) {
    throw new RangeError('Invalid Wi-Fi antenna profile');
  }
  const displayLink = setup.displayLink
    ? { ...setup.displayLink, rulesVersion: 'display-link-v1' as const }
    : state.displayLink;
  const allowedDisplayRates = [60, 75, 120, 144, 165, 240, 360];
  if (displayLink && (!allowedDisplayRates.includes(displayLink.cableMaxRefreshHz) ||
      displayLink.cableMaxRefreshHz > profile.displayRefreshHz ||
      (displayLink.dockMaxRefreshHz !== undefined && (!allowedDisplayRates.includes(displayLink.dockMaxRefreshHz) || displayLink.dockMaxRefreshHz > profile.displayRefreshHz)))) {
    throw new RangeError('Invalid display link profile');
  }
  const usbPdLink = setup.usbPdLink
    ? { ...setup.usbPdLink, rulesVersion: 'usb-pd-link-v1' as const }
    : state.usbPdLink;
  if (usbPdLink && (![usbPdLink.sourcePowerW, usbPdLink.cableRatedPowerW, usbPdLink.negotiatedPowerW].every((value) =>
      Number.isFinite(value) && value >= 5 && value <= 240) ||
      usbPdLink.negotiatedPowerW > Math.min(usbPdLink.sourcePowerW, usbPdLink.cableRatedPowerW))) {
    throw new RangeError('Invalid USB-C PD contract profile');
  }
  if (usbPdLink && !portablePower) throw new RangeError('USB-C PD contract requires the laptop power model');
  const networkStack = setup.networkStack
    ? { ...setup.networkStack, rulesVersion: 'network-stack-v1' as const }
    : state.networkStack;
  if (networkStack && (typeof networkStack.resolverConfigured !== 'boolean' ||
      (networkStack.gameServiceAllowed !== undefined && typeof networkStack.gameServiceAllowed !== 'boolean'))) {
    throw new RangeError('Invalid network stack profile');
  }
  const networkDriver = setup.networkDriver
    ? { ...setup.networkDriver, rulesVersion: 'network-driver-v1' as const }
    : state.networkDriver;
  if (networkDriver && !['legacy-polling', 'native-offload'].includes(networkDriver.profile)) {
    throw new RangeError('Invalid network driver profile');
  }
  const operatingSystemUpdate = setup.operatingSystemUpdate
    ? { ...setup.operatingSystemUpdate, rulesVersion: 'os-update-v1' as const }
    : state.operatingSystemUpdate;
  if (operatingSystemUpdate && (!['regressed', 'rolled-back'].includes(operatingSystemUpdate.status) ||
      !Number.isFinite(operatingSystemUpdate.cpuPerformanceLimitPercent) ||
      operatingSystemUpdate.cpuPerformanceLimitPercent < 10 || operatingSystemUpdate.cpuPerformanceLimitPercent > 100 ||
      (operatingSystemUpdate.status === 'regressed' && operatingSystemUpdate.cpuPerformanceLimitPercent >= 100) ||
      (operatingSystemUpdate.status === 'rolled-back' && operatingSystemUpdate.cpuPerformanceLimitPercent !== 100))) {
    throw new RangeError('Invalid operating-system update profile');
  }

  const processAffinity = setup.processAffinity
    ? { ...setup.processAffinity, rulesVersion: 'process-affinity-v1' as const }
    : state.processAffinity;
  if (processAffinity && (!Number.isSafeInteger(processAffinity.systemLogicalProcessors) ||
      !Number.isSafeInteger(processAffinity.allowedLogicalProcessors) ||
      processAffinity.systemLogicalProcessors < 1 || processAffinity.systemLogicalProcessors > 64 ||
      processAffinity.allowedLogicalProcessors < 1 ||
      processAffinity.allowedLogicalProcessors > processAffinity.systemLogicalProcessors)) {
    throw new RangeError('Invalid process affinity profile');
  }
  const processWaitGraph = setup.processWaitGraph
    ? { ...setup.processWaitGraph, rulesVersion: 'process-wait-graph-v1' as const }
    : state.processWaitGraph;
  if (processWaitGraph && (typeof processWaitGraph.cycleDetected !== 'boolean' ||
      !Number.isSafeInteger(processWaitGraph.blockedProcessCount) || processWaitGraph.blockedProcessCount < 0 || processWaitGraph.blockedProcessCount > 64 ||
      !Number.isSafeInteger(processWaitGraph.cycleLength) || processWaitGraph.cycleLength < 0 || processWaitGraph.cycleLength > 64 ||
      (processWaitGraph.cycleDetected && (processWaitGraph.cycleLength < 2 || processWaitGraph.blockedProcessCount < processWaitGraph.cycleLength)) ||
      (!processWaitGraph.cycleDetected && processWaitGraph.cycleLength !== 0))) {
    throw new RangeError('Invalid process wait graph profile');
  }
  const processScheduler = setup.processScheduler
    ? { ...setup.processScheduler, rulesVersion: 'process-scheduler-v1' as const }
    : state.processScheduler;
  if (processScheduler && !['high', 'normal'].includes(processScheduler.backgroundPriority)) {
    throw new RangeError('Invalid process scheduler profile');
  }
  const chipsetDriver = setup.chipsetDriver
    ? { ...setup.chipsetDriver, rulesVersion: 'chipset-driver-v1' as const }
    : state.chipsetDriver;
  if (chipsetDriver && (!['compatibility-fallback', 'oem-balanced'].includes(chipsetDriver.profile) ||
      !Number.isFinite(chipsetDriver.cpuCapacityLimitPercent) || chipsetDriver.cpuCapacityLimitPercent < 20 || chipsetDriver.cpuCapacityLimitPercent > 100 ||
      (chipsetDriver.profile === 'compatibility-fallback' && chipsetDriver.cpuCapacityLimitPercent >= 100) ||
      (chipsetDriver.profile === 'oem-balanced' && chipsetDriver.cpuCapacityLimitPercent !== 100))) {
    throw new RangeError('Invalid chipset driver profile');
  }
  const usbPeripheralDriver = setup.usbPeripheralDriver
    ? { ...setup.usbPeripheralDriver, rulesVersion: 'usb-peripheral-driver-v1' as const }
    : state.usbPeripheralDriver;
  if (usbPeripheralDriver && !['long-dpc', 'stable-dpc'].includes(usbPeripheralDriver.profile)) {
    throw new RangeError('Invalid USB peripheral driver profile');
  }

  const configured = { ...state, profile, variables, components, ...(portablePower ? { portablePower } : {}), ...(thermalAssembly ? { thermalAssembly } : {}), ...(heatPipe ? { heatPipe } : {}), ...(fileSystem ? { fileSystem } : {}), ...(storageLink ? { storageLink } : {}), ...(usbStorageLink ? { usbStorageLink } : {}), ...(sataStorageLink ? { sataStorageLink } : {}), ...(storageControllerDriver ? { storageControllerDriver } : {}), ...(bootStorageDriver ? { bootStorageDriver } : {}), ...(storageThermal ? { storageThermal } : {}), ...(storageMedia ? { storageMedia } : {}), ...(gpuPowerConnector ? { gpuPowerConnector } : {}), ...(cpuPowerConnector ? { cpuPowerConnector } : {}), ...(atxMainPowerConnector ? { atxMainPowerConnector } : {}), ...(memoryTrainingProfile ? { memoryTrainingProfile } : {}), ...(graphicsRouting ? { graphicsRouting } : {}), ...(gameRuntimeProfile ? { gameRuntimeProfile } : {}), ...(gpuPcieLink ? { gpuPcieLink } : {}), ...(memoryChannelLink ? { memoryChannelLink } : {}), ...(softwareService ? { softwareService } : {}), ...(pagingFile ? { pagingFile } : {}), ...(processWaitGraph ? { processWaitGraph } : {}), ...(processScheduler ? { processScheduler } : {}), ...(motherboardPower ? { motherboardPower } : {}), ...(gpuVrmThermal ? { gpuVrmThermal } : {}), ...(gpuMemoryThermal ? { gpuMemoryThermal } : {}), ...(cmosBattery ? { cmosBattery } : {}), ...(networkLink ? { networkLink } : {}), ...(wifiLink ? { wifiLink } : {}), ...(networkStack ? { networkStack } : {}), ...(networkDriver ? { networkDriver } : {}), ...(operatingSystemUpdate ? { operatingSystemUpdate } : {}), ...(processAffinity ? { processAffinity } : {}), ...(chipsetDriver ? { chipsetDriver } : {}), ...(usbPeripheralDriver ? { usbPeripheralDriver } : {}), ...(displayLink ? { displayLink } : {}), ...(usbPdLink ? { usbPdLink } : {}) };
  const metrics = calculateMetrics(configured, configured.tick);
  const activeSignals = currentSignals(configured, metrics);
  let next = { ...configured, metrics, activeSignals };

  if (actionMessage) {
    if (actionMessage.length > 120) throw new RangeError('Scenario action message is too long');
    next = appendEvents(next, [event(next, 'action', 'scenario-intervention', actionMessage)]);
  }
  for (const signal of state.activeSignals) {
    if (!activeSignals.includes(signal)) {
      const description = signalMessages[signal]?.recovered;
      if (description) next = appendEvents(next, [event(next, 'recovered', signal, description)]);
    }
  }
  for (const signal of activeSignals) {
    if (!state.activeSignals.includes(signal)) {
      const description = signalMessages[signal]?.cause;
      if (description) next = appendEvents(next, [event(next, 'cause', signal, description)]);
    }
  }
  return next;
}

export function parseSimulationCommand(input: unknown): SimulationCommand | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const value = input as Record<string, unknown>;
  if (value.type === 'inspect' && hasExactKeys(value, ['type', 'component']) && componentIds.includes(value.component as SimulationComponentId)) {
    return { type: 'inspect', component: value.component as SimulationComponentId };
  }
  if (value.type === 'switch-world' && hasExactKeys(value, ['type', 'world']) && worlds.includes(value.world as SimulationWorld)) {
    return { type: 'switch-world', world: value.world as SimulationWorld };
  }
  if (value.type === 'set-workload' && hasExactKeys(value, ['type', 'workload']) && workloadIds.includes(value.workload as WorkloadId)) {
    return { type: 'set-workload', workload: value.workload as WorkloadId };
  }
  if (value.type === 'set-variable' && hasExactKeys(value, ['type', 'variable', 'value']) && experimentVariables.includes(value.variable as ExperimentVariable) && typeof value.value === 'number' && Number.isFinite(value.value)) {
    const [min, max] = simulationVariableBounds[value.variable as ExperimentVariable];
    if (value.value < min || value.value > max) return null;
    return { type: 'set-variable', variable: value.variable as ExperimentVariable, value: value.value };
  }
  const cacheKeys = ['type', 'enabled', 'cacheCapacityMb', 'workingSetMb', 'accessPattern'];
  const hasCacheRuleVersion = value.rulesVersion !== undefined;
  if (value.type === 'set-cpu-cache' && hasExactKeys(value, hasCacheRuleVersion ? [...cacheKeys, 'rulesVersion'] : cacheKeys) &&
      (!hasCacheRuleVersion || value.rulesVersion === 'cpu-cache-v1' || value.rulesVersion === 'cpu-cache-v2') &&
      typeof value.enabled === 'boolean' && typeof value.cacheCapacityMb === 'number' && Number.isFinite(value.cacheCapacityMb) &&
      value.cacheCapacityMb >= 1 && value.cacheCapacityMb <= 64 && Number.isInteger(value.cacheCapacityMb) &&
      typeof value.workingSetMb === 'number' && Number.isFinite(value.workingSetMb) && value.workingSetMb >= 16 && value.workingSetMb <= 4096 &&
      Number.isInteger(value.workingSetMb) && typeof value.accessPattern === 'string' &&
      ['repeated', 'sequential', 'random'].includes(value.accessPattern)) {
    return {
      type: 'set-cpu-cache',
      enabled: value.enabled,
      cacheCapacityMb: value.cacheCapacityMb,
      workingSetMb: value.workingSetMb,
      accessPattern: value.accessPattern as CpuCacheAccessPattern,
      ...(hasCacheRuleVersion ? { rulesVersion: value.rulesVersion as CpuCacheState['rulesVersion'] } : {}),
    };
  }
  if (value.type === 'set-process-scheduler' && hasExactKeys(value, ['type', 'backgroundPriority']) &&
      typeof value.backgroundPriority === 'string' && ['high', 'normal'].includes(value.backgroundPriority)) {
    return { type: 'set-process-scheduler', backgroundPriority: value.backgroundPriority as ProcessSchedulerState['backgroundPriority'] };
  }
  if (value.type === 'degrade-component' && hasExactKeys(value, ['type', 'component', 'amount']) && componentIds.includes(value.component as SimulationComponentId) && typeof value.amount === 'number' && Number.isFinite(value.amount) && value.amount > 0 && value.amount <= 100) {
    return { type: 'degrade-component', component: value.component as SimulationComponentId, amount: value.amount };
  }
  if (value.type === 'repair-component' && hasExactKeys(value, ['type', 'component']) && componentIds.includes(value.component as SimulationComponentId)) {
    return { type: 'repair-component', component: value.component as SimulationComponentId };
  }
  if (value.type === 'set-paging-file' && hasExactKeys(value, ['type', 'mode', 'capacityGb']) &&
      typeof value.mode === 'string' && ['custom', 'system-managed'].includes(value.mode) && typeof value.capacityGb === 'number' &&
      Number.isFinite(value.capacityGb) && value.capacityGb >= 0 && value.capacityGb <= 256) {
    return { type: 'set-paging-file', mode: value.mode as PagingFileState['mode'], capacityGb: value.capacityGb };
  }
  return null;
}

export function applySimulationCommand(state: ComputerState, input: unknown): CommandResult {
  if (state.rulesVersion === LEGACY_SIMULATION_RULES_VERSION) {
    return simulationV1.applySimulationCommand(state as unknown as simulationV1.ComputerState, input) as unknown as CommandResult;
  }
  const command = parseSimulationCommand(input);
  if (!command) {
    const rejected = appendEvents(state, [event(state, 'rejected', 'invalid-command', '命令格式不在模拟白名单内。')]);
    return { accepted: false, state: rejected, reason: '命令格式或参数不在模拟白名单内' };
  }

  let next = state;
  switch (command.type) {
    case 'inspect':
      next = appendEvents(state, [event(state, 'observation', `inspect-${command.component}`, `已读取${command.component}的虚拟状态：健康度 ${state.components[command.component].health}%。`, command.component)]);
      break;
    case 'switch-world':
      next = appendEvents({ ...state, activeWorld: command.world }, [event(state, 'world', `world-${command.world}`, `切换到${command.world}世界；整机状态与运行计时保持连续。`)]);
      break;
    case 'set-workload':
      next = { ...state, workloadId: command.workload };
      next = appendEvents(next, [event(next, 'action', `workload-${command.workload}`, `工作负载切换为 ${command.workload}。`)]);
      next = { ...next, metrics: calculateMetrics(next, next.tick) };
      break;
    case 'set-variable': {
      const keyByVariable: Record<ExperimentVariable, keyof SimulationVariables> = {
        'resolution-scale': 'resolutionScale',
        'working-set-gb': 'workingSetGb',
        'texture-workset-gb': 'textureWorkingSetGb',
        'storage-free-space-gb': 'storageFreeSpaceGb',
        'fan-curve': 'fanCurve',
        'network-distance-km': 'networkDistanceKm',
      };
      const key = keyByVariable[command.variable];
      next = { ...state, variables: { ...state.variables, [key]: command.value } };
      next = appendEvents(next, [event(next, 'action', `variable-${command.variable}`, `实验变量 ${command.variable} 已设为 ${command.value}。`)]);
      next = { ...next, metrics: calculateMetrics(next, next.tick) };
      break;
    }
    case 'set-cpu-cache': {
      const cpuCache: CpuCacheState = {
        rulesVersion: command.rulesVersion ?? 'cpu-cache-v1',
        enabled: command.enabled,
        cacheCapacityMb: command.cacheCapacityMb,
        workingSetMb: command.workingSetMb,
        accessPattern: command.accessPattern,
      };
      next = { ...state, cpuCache };
      next = appendEvents(next, [event(next, 'action', 'cpu-cache-configured',
        `${command.enabled ? '已启用' : '已关闭'}简化缓存模型：${command.cacheCapacityMb} MB 缓存、${command.workingSetMb} MB 工作集、${command.accessPattern} 访问。`)]);
      next = { ...next, metrics: calculateMetrics(next, next.tick) };
      break;
    }
    case 'set-process-scheduler': {
      const processScheduler: ProcessSchedulerState = {
        rulesVersion: 'process-scheduler-v1',
        backgroundPriority: command.backgroundPriority,
      };
      next = { ...state, processScheduler };
      next = appendEvents(next, [event(next, 'action', 'process-scheduler-priority',
        `虚拟后台采集任务优先级已设为${command.backgroundPriority === 'high' ? '高' : '普通'}。`)]);
      next = { ...next, metrics: calculateMetrics(next, next.tick) };
      break;
    }
    case 'degrade-component': {
      const component = state.components[command.component];
      next = {
        ...state,
        components: {
          ...state.components,
          [command.component]: { ...component, health: rounded(clamp(component.health - command.amount, 0, 100)) },
        },
      };
      next = appendEvents(next, [event(next, 'action', `degrade-${command.component}`, `${command.component}虚拟健康度下降 ${command.amount}%。`, command.component)]);
      next = { ...next, metrics: calculateMetrics(next, next.tick) };
      break;
    }
    case 'repair-component': {
      const component = state.components[command.component];
      next = {
        ...state,
        components: {
          ...state.components,
          [command.component]: { ...component, installed: true, health: 100 },
        },
      };
      next = appendEvents(next, [event(next, 'action', `repair-${command.component}`, `${command.component}虚拟组件已恢复到正常状态。`, command.component)]);
      next = { ...next, metrics: calculateMetrics(next, next.tick) };
      break;
    }
    case 'set-paging-file': {
      if (!state.pagingFile) {
        const rejected = appendEvents(state, [event(state, 'rejected', 'paging-file-unavailable', '当前训练场景没有配置分页文件模型。')]);
        return { accepted: false, state: rejected, reason: '当前训练场景没有分页文件模型' };
      }
      next = {
        ...state,
        pagingFile: { ...state.pagingFile, mode: command.mode, capacityGb: rounded(command.capacityGb) },
      };
      next = appendEvents(next, [event(next, 'action', 'paging-file-configured', `虚拟分页文件已设为${command.mode === 'system-managed' ? '系统管理' : '自定义'}，容量 ${command.capacityGb} GB。`, 'operatingSystem')]);
      next = { ...next, metrics: calculateMetrics(next, next.tick) };
      break;
    }
  }
  return { accepted: true, state: next };
}

export function stepSimulation(state: ComputerState): ComputerState {
  if (state.rulesVersion === LEGACY_SIMULATION_RULES_VERSION) {
    return simulationV1.stepSimulation(state as unknown as simulationV1.ComputerState) as unknown as ComputerState;
  }
  const tick = state.tick + 1;
  const interim: ComputerState = { ...state, tick, elapsedMs: tick * SIMULATION_STEP_MS };
  const metrics = calculateMetrics(interim, tick);
  const signals = currentSignals(interim, metrics);
  const additions: SimulationEvent[] = [];
  for (const signal of signals) {
    if (!state.activeSignals.includes(signal)) {
      const message = signalMessages[signal]?.cause;
      if (message) additions.push(event(interim, 'cause', signal, message));
    }
  }
  for (const signal of state.activeSignals) {
    if (!signals.includes(signal)) {
      const message = signalMessages[signal]?.recovered;
      if (message) additions.push(event(interim, 'recovered', signal, message));
    }
  }
  return {
    ...interim,
    metrics,
    activeSignals: signals,
    events: [...state.events, ...additions].slice(-MAX_EVENT_HISTORY),
  };
}

export function advanceSimulation(state: ComputerState, steps: number): ComputerState {
  if (state.rulesVersion === LEGACY_SIMULATION_RULES_VERSION) {
    return simulationV1.advanceSimulation(state as unknown as simulationV1.ComputerState, steps) as unknown as ComputerState;
  }
  if (!Number.isSafeInteger(steps) || steps < 0 || steps > 100_000) throw new RangeError('steps 必须是 0 到 100000 之间的整数');
  let current = state;
  for (let index = 0; index < steps; index += 1) current = stepSimulation(current);
  return current;
}

export function replaySimulationFrom(initialState: ComputerState, commands: TimedSimulationCommand[], finalTick: number): ReplayResult {
  if (initialState.rulesVersion === LEGACY_SIMULATION_RULES_VERSION) {
    return simulationV1.replaySimulationFrom(initialState as unknown as simulationV1.ComputerState, commands, finalTick) as unknown as ReplayResult;
  }
  if (initialState.rulesVersion !== SIMULATION_RULES_VERSION ||
      !Number.isSafeInteger(finalTick) || finalTick < initialState.tick || finalTick > 100_000) {
    throw new RangeError('回放初始状态或 finalTick 超出范围');
  }
  let state = initialState;
  let acceptedCommands = 0;
  let rejectedCommands = 0;
  let lastTick = state.tick;
  for (const item of commands) {
    if (!Number.isSafeInteger(item.atTick) || item.atTick < lastTick || item.atTick > finalTick) {
      rejectedCommands += 1;
      continue;
    }
    while (state.tick < item.atTick) state = stepSimulation(state);
    const result = applySimulationCommand(state, item.command);
    state = result.state;
    if (result.accepted) acceptedCommands += 1;
    else rejectedCommands += 1;
    lastTick = item.atTick;
  }
  while (state.tick < finalTick) state = stepSimulation(state);
  return { state, acceptedCommands, rejectedCommands };
}

export function replaySimulation(seed: number, commands: TimedSimulationCommand[], finalTick: number): ReplayResult {
  return replaySimulationFrom(createComputerState(seed), commands, finalTick);
}
