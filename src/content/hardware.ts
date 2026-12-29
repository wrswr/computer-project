import { defaultBuildSelection } from './build-default-selection.ts';
export type HardwareCategory =
  | 'cpu'
  | 'motherboard'
  | 'memory'
  | 'gpu'
  | 'storage'
  | 'cooler'
  | 'psu'
  | 'case'
  | 'operatingSystem';
export type LaptopCategory = 'laptopPlatform' | 'laptopMemory' | 'battery' | 'adapter';
export type CaseCoolingCategory = 'caseCooling';
export type PowerCablingCategory = 'powerCabling';
export type SsdCoolingCategory = 'ssdCooling';
export type DisplayCategory = 'monitor' | 'videoCable';
export type CaptureCardCategory = 'captureCard';
export type SecondaryStorageCategory = 'secondaryStorage';
export type NetworkAdapterCategory = 'networkAdapter';
export type NetworkAntennaCategory = 'networkAntenna';
export type DesktopOptionalCategory = CaseCoolingCategory | PowerCablingCategory | SsdCoolingCategory | DisplayCategory | CaptureCardCategory | SecondaryStorageCategory | NetworkAdapterCategory | NetworkAntennaCategory;
export type BuildComponentCategory = HardwareCategory | LaptopCategory | DesktopOptionalCategory;

export type HardwarePartBase<C extends HardwareCategory | DisplayCategory> = {
  id: string;
  category: C;
  name: string;
  summary: string;
  detail: string;
  specSourceUrl?: string;
  specCheckedAt?: string;
};

export type HardwareCatalogVersion = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 | 19 | 20 | 21 | 22 | 23 | 24 | 25 | 26 | 27 | 28 | 29 | 30 | 31 | 32 | 33 | 34 | 35 | 36 | 37 | 38 | 39 | 40 | 41;
export const CURRENT_HARDWARE_CATALOG_VERSION: HardwareCatalogVersion = 41;

export function isHardwareCatalogVersion(value: unknown): value is HardwareCatalogVersion {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= CURRENT_HARDWARE_CATALOG_VERSION;
}

export type CpuPart = HardwarePartBase<'cpu'> & {
  socket: string;
  tier: number;
  cores: number;
  tdpW: number;
  memoryGenerations: Array<'DDR4' | 'DDR5'>;
  memoryChannels: number;
  /** Manufacturer-listed CPU memory ceiling. Undefined means the source page did not specify it. */
  maxMemoryGb?: number;
  /** Manufacturer-published total L3 capacity for optional educational comparison. */
  l3CacheMb?: number;
  /** Architecture label only; no cache-derived performance multiplier is applied. */
  l3CacheDesign?: 'standard' | '3d-v-cache';
  /** Undefined means unverified, null means confirmed no integrated graphics. */
  integratedGraphics?: { name: string; unitCount?: number; unitType?: 'EU' | 'CU'; sourceUrl?: string } | null;
};
export type MotherboardPart = HardwarePartBase<'motherboard'> & {
  socket: string;
  formFactor: 'Mini-ITX' | 'mATX' | 'ATX';
  memoryGeneration: 'DDR4' | 'DDR5';
  memoryChannels: number;
  memorySlotsPerChannel: number;
  memorySlots: number;
  maxMemoryGb: number;
  m2Slots: number;
  sataPorts: number;
  /** Simplified in-game VRM heat-management profile; not a real board benchmark. */
  vrmCoolingEfficiencyPercent?: number;
  /** Fictional V10 training topology. Values describe the modeled slot with a capture card installed. */
  secondaryPcieSlotLanes?: 1 | 4;
  gpuPcieLanesWithCaptureCard?: 8 | 16;
  /** Fictional training topology: installing an NVMe in M.2_2 disables these SATA ports. */
  m2Slot2DisablesSataPorts?: Array<1 | 2 | 3 | 4 | 5 | 6>;
  /** Teaching board outputs wired to CPU graphics. Missing means unknown. */
  cpuVideoOutputs?: Array<'HDMI' | 'DisplayPort'>;
  m2PcieGeneration?: 3 | 4;
};
export type MemoryPart = HardwarePartBase<'memory'> & {
  generation: 'DDR4' | 'DDR5';
  capacityGb: number;
  sticks: number;
  /** Rated profile transfer rate. Actual speed depends on platform and settings. */
  ratedMtps?: number;
  ratedProfile?: 'JEDEC' | 'XMP';
};
export type GpuPart = HardwarePartBase<'gpu'> & {
  tier: number;
  vramGb: number;
  lengthMm: number;
  tdpW: number;
  requiredPsuW: number;
  powerConnector: '8-pin' | '12VHPWR' | 'none';
};
export type StoragePart = HardwarePartBase<'storage'> & {
  interface: 'M.2 NVMe' | 'SATA';
  capacityGb: number;
  readSpeedMb: number;
  /** Manufacturer's peak sequential read, not measured application throughput. */
  readSpeedBasis?: 'manufacturer-sequential';
  pcieGeneration?: 3 | 4;
};
export type CoolerPart = HardwarePartBase<'cooler'> & {
  sockets: string[];
  capacityW: number;
  heightMm: number;
};
export type PsuPart = HardwarePartBase<'psu'> & {
  wattageW: number;
  connectors: string[];
  cableFamily: string;
  modular: boolean;
  formFactor?: 'ATX' | 'SFX';
};
export type CasePart = HardwarePartBase<'case'> & {
  formFactors: Array<'Mini-ITX' | 'mATX' | 'ATX'>;
  psuFormFactors?: Array<'ATX' | 'SFX'>;
  volumeLiters?: number;
  gpuClearanceMm: number;
  coolerClearanceMm: number;
  supportedFanSizesMm: Array<120 | 140>;
  fanMounts120mm: number;
  fanMounts140mm: number;
};

export type OperatingSystemPart = HardwarePartBase<'operatingSystem'> & {
  architecture: '32-bit' | '64-bit';
  maxUsableMemoryGb: number;
};
export type CaseCoolingPart = {
  id: string;
  category: 'caseCooling';
  name: string;
  summary: string;
  detail: string;
  fanSizeMm: 120 | 140;
  fanCount: number;
  airflowCfm: number;
  connector: '3-pin DC' | '4-pin PWM';
  specSourceUrl?: string;
  specCheckedAt?: string;
};
export type PowerCablingPart = {
  id: string;
  category: 'powerCabling';
  name: string;
  summary: string;
  detail: string;
  compatiblePsuCableFamilies: string[];
  atx24PinConnected: boolean;
  cpuEpsConnector: 'EPS-8-pin' | 'PCIe-8-pin' | 'none';
  gpuConnectors: string[];
  dedicatedGpuCables: number;
  contactIntegrityPercent: number;
};
export type SsdCoolingPart = {
  id: string;
  category: 'ssdCooling';
  name: string;
  summary: string;
  detail: string;
  compatibleStorageInterfaces: StoragePart['interface'][];
  heatsinkEfficiencyPercent: number;
};
export type MonitorPart = HardwarePartBase<'monitor'> & {
  resolutionWidthPx: number;
  resolutionHeightPx: number;
  refreshHz: number;
  connectors: Array<'HDMI' | 'DisplayPort'>;
};
export type VideoCablePart = HardwarePartBase<'videoCable'> & {
  connector: 'HDMI' | 'DisplayPort';
  maxWidthPx: number;
  maxHeightPx: number;
  maxRefreshHz: number;
};
export type CaptureCardPart = {
  id: string;
  category: 'captureCard';
  name: string;
  summary: string;
  detail: string;
  requiredPcieLanes: 1 | 4;
  streamThroughputMbps: number;
};
export type SecondaryStoragePart = Omit<StoragePart, 'category'> & { category: 'secondaryStorage' };
export type NetworkAdapterPart = {
  specSourceUrl?: string;
  specCheckedAt?: string;
  id: string;
  category: 'networkAdapter';
  name: string;
  summary: string;
  detail: string;
  interface: '1GbE' | '2.5GbE' | 'Wi-Fi 6E';
  nominalLinkMbps: number;
  usableThroughputMbps: number;
  baseLatencyMs: number;
  antennaPorts: 0 | 2;
};
export type NetworkAntennaPart = {
  id: string;
  category: 'networkAntenna';
  name: string;
  summary: string;
  detail: string;
  connectedAntennas: 0 | 1 | 2;
  modeledSignalQualityPercent: number;
};

export type LaptopPlatformPart = {
  id: string;
  category: 'laptopPlatform';
  name: string;
  summary: string;
  detail: string;
  cpuTier: number;
  gpuTier: number;
  memoryGeneration: 'DDR5' | 'LPDDR5';
  memoryForm: 'SO-DIMM' | 'LPDDR5-soldered';
  memoryChannels: number;
  memorySlots: number;
  maxMemoryGb: number;
  vramGb: number;
  storageInterfaces: Array<'M.2 NVMe' | 'SATA'>;
  batteryFamily: string;
  adapterConnector: string;
  minimumAdapterW: number;
  systemPowerW: number;
  mobileWorkloadPowerW: number;
  coolingCapacityW: number;
};
export type LaptopMemoryPart = {
  id: string;
  category: 'laptopMemory';
  name: string;
  summary: string;
  detail: string;
  generation: 'DDR5' | 'LPDDR5';
  form: 'SO-DIMM' | 'LPDDR5-soldered';
  capacityGb: number;
  sticks: number;
};
export type LaptopBatteryPart = {
  id: string;
  category: 'battery';
  name: string;
  summary: string;
  detail: string;
  family: string;
  capacityWh: number;
  healthPercent: number;
  maxDischargeW: number;
  cycleCount: number;
};
export type LaptopAdapterPart = {
  id: string;
  category: 'adapter';
  name: string;
  summary: string;
  detail: string;
  connector: string;
  wattageW: number;
};
export type BatteryManagementPart = {
  id: string;
  category: 'batteryManagement';
  name: string;
  summary: string;
  detail: string;
  compatibleBatteryFamily: string;
  dischargePermissionPercent: number;
};

export type WaterPumpServicePart = {
  id: string;
  category: 'waterPump';
  name: string;
  summary: string;
  detail: string;
  loopFormat: 'AIO-240mm' | 'custom-loop';
  ratedVoltageV: number;
  connector: string;
  ratedRpm: number;
  coolantFlowPercent: number;
};

export type MiniPcFanServicePart = {
  id: string;
  category: 'miniPcFan';
  name: string;
  summary: string;
  detail: string;
  shroudSizeMm: number;
  ratedVoltageV: number;
  connector: string;
  fanHealthPercent: number;
};

export type LaptopHardwarePart = LaptopPlatformPart | LaptopMemoryPart | LaptopBatteryPart | LaptopAdapterPart;
export type ClinicReplacementCategory = BuildComponentCategory | 'batteryManagement' | 'waterPump' | 'miniPcFan';

export type HardwarePart =
  | CpuPart
  | MotherboardPart
  | MemoryPart
  | GpuPart
  | StoragePart
  | CoolerPart
  | PsuPart
  | CasePart
  | OperatingSystemPart;

export type BuildHardwarePart = HardwarePart | CaseCoolingPart | PowerCablingPart | SsdCoolingPart | MonitorPart | VideoCablePart | CaptureCardPart | SecondaryStoragePart | NetworkAdapterPart | NetworkAntennaPart | LaptopHardwarePart | BatteryManagementPart | WaterPumpServicePart | MiniPcFanServicePart;

type PartOf<C extends HardwareCategory> = Extract<HardwarePart, { category: C }>;

export type BuildSelection = Record<HardwareCategory, string> & Partial<Record<LaptopCategory | DesktopOptionalCategory, string>> & {
  /** Explicit system-drive SATA port, selected only by V41+ storage-topology challenges. */
  primarySataPort?: 1 | 2 | 3 | 4 | 5 | 6;
};

export type BuildEvaluation = {
  performanceScore: number;
  stabilityScore: number;
  efficiencyScore: number;
  estimatedSystemPowerW: number;
  powerHeadroomW: number;
  usableMemoryGb: number;
  memoryBandwidthGBs?: number;
  batteryRuntimeMinutes?: number;
  adapterHeadroomW?: number;
  caseAirflowCfm?: number;
  powerCableIntegrityPercent?: number;
  storageControllerTemperatureC?: number;
  storageThermalThrottlePercent?: number;
  storageHeatsinkEfficiencyPercent?: number;
  storageThermallyLimitedReadMbps?: number;
  displayWidthPx?: number;
  displayHeightPx?: number;
  displayRefreshHz?: number;
  motherboardVrmTemperatureC?: number;
  motherboardVrmPowerLimitPercent?: number;
  motherboardVrmCoolingEfficiencyPercent?: number;
  effectiveCpuTier?: number;
  networkThroughputMbps?: number;
  networkLatencyMs?: number;
  networkPacketLossPercent?: number;
};

export type BuildSubmission = BuildEvaluation & {
  selection: BuildSelection;
  score: number;
  challengeSnapshot?: BuildChallenge;
  contentVersion?: string;
  hardwareCatalogVersion?: HardwareCatalogVersion;
};

export const hardwareCategories: Array<{ id: HardwareCategory; label: string; hint: string }> = [
  { id: 'cpu', label: '处理器', hint: '决定通用计算与游戏逻辑能力' },
  { id: 'motherboard', label: '主板', hint: '连接部件并提供插槽与协议' },
  { id: 'memory', label: '内存', hint: '为正在运行的程序提供工作空间' },
  { id: 'gpu', label: '显卡', hint: '处理图形计算与画面渲染' },
  { id: 'storage', label: '存储', hint: '保存系统、游戏和个人文件' },
  { id: 'cooler', label: '散热器', hint: '把处理器产生的热量带离核心' },
  { id: 'psu', label: '电源', hint: '为整机提供稳定且足够的功率' },
  { id: 'case', label: '机箱', hint: '容纳部件并提供安装空间与风道' },
  { id: 'operatingSystem', label: '操作系统', hint: '系统架构决定可使用的硬件能力上限' },
];

export const laptopBuildCategories: Array<{ id: LaptopCategory | HardwareCategory; label: string; hint: string }> = [
  { id: 'laptopPlatform', label: '笔记本平台', hint: '集成 CPU、GPU、内存插槽布局、散热与供电接口' },
  { id: 'laptopMemory', label: '笔记本内存', hint: '核对 DDR5 SO-DIMM 或板载 LPDDR5 形式和容量' },
  { id: 'storage', label: '笔记本硬盘', hint: '确认 M.2 或 SATA 插槽与容量、速度' },
  { id: 'battery', label: '电池', hint: '核对电池家族、健康度、放电能力与续航' },
  { id: 'adapter', label: '电源适配器', hint: '核对接口、协议和额定功率' },
  { id: 'operatingSystem', label: '操作系统', hint: '确认系统可寻址的内存容量' },
];

export const caseCoolingBuildCategory = {
  id: 'caseCooling',
  label: '机箱风扇',
  hint: '核对风扇尺寸、机箱安装位和游戏模型额定风量',
} as const;
export const powerCablingBuildCategory = {
  id: 'powerCabling',
  label: '电源线束',
  hint: '连接主板 24-pin、CPU/EPS 与显卡 PCIe，并核对模块化电源线材家族',
} as const;
export const ssdCoolingBuildCategory = {
  id: 'ssdCooling',
  label: 'M.2 散热片',
  hint: '检查导热垫与 NVMe 控制器贴合，避免持续读写热降速',
} as const;
export const monitorBuildCategory = {
  id: 'monitor',
  label: '显示器',
  hint: '面板分辨率与刷新率决定可见画面规格；更高刷新率不代表 GPU 会自动渲染更多帧',
} as const;
export const videoCableBuildCategory = {
  id: 'videoCable',
  label: '视频线缆',
  hint: '核对接口和本局信号模式上限；渲染帧率、面板刷新率与传输链路是不同环节',
} as const;
export const captureCardBuildCategory = {
  id: 'captureCard',
  label: 'PCIe 采集卡',
  hint: '核对扩展槽可用通道、GPU 通道共享关系和流送能力教学值',
} as const;
export const secondaryStorageBuildCategory = {
  id: 'secondaryStorage',
  label: '第二块硬盘',
  hint: '确认新增 NVMe 的 M.2_2 槽会不会禁用原 SATA 盘所在端口',
} as const;
export const hardwareCatalog = {
  cpu: [
    {
      id: 'cpu-i5-12400f', category: 'cpu', name: 'Core i5-12400F',
      summary: 'LGA1700 · 6 核 · 65 W · 性能等级 2',
      detail: '适合主流游戏与日常多任务；内存控制器最多双通道、128 GB，具体 DDR4/DDR5 取决于主板。', socket: 'LGA1700', tier: 2, cores: 6, tdpW: 65,
      memoryGenerations: ['DDR4', 'DDR5'], memoryChannels: 2, maxMemoryGb: 128,
      integratedGraphics: null,
      specSourceUrl: 'https://www.intel.com/content/www/us/en/products/sku/134587/intel-core-i512400f-processor-18m-cache-up-to-4-40-ghz/specifications.html',
      specCheckedAt: '2026-12-04',
    },
    {
      id: 'cpu-r5-7500f', category: 'cpu', name: 'Ryzen 5 7500F',
      summary: 'AM5 · 6 核 · 65 W · 性能等级 3',
      detail: '新平台的主流游戏处理器；内存控制器最多双通道、128 GB，只支持 DDR5。', socket: 'AM5', tier: 3, cores: 6, tdpW: 65,
      memoryGenerations: ['DDR5'], memoryChannels: 2, maxMemoryGb: 128,
      integratedGraphics: null,
      specSourceUrl: 'https://www.amd.com/en/products/processors/desktops/ryzen/7000-series/amd-ryzen-5-7500f.html',
      specCheckedAt: '2026-12-04',
    },
    {
      id: 'cpu-i5-12400', category: 'cpu', name: 'Core i5-12400',
      summary: 'LGA1700 · 6 核 12 线程 · 65 W · UHD 730',
      detail: '第 12 代，支持 DDR4 或 DDR5，取决于主板。65 W 为处理器基础功耗，最大睿频功耗为 117 W。性能等级为游戏教学值。',
      socket: 'LGA1700', tier: 2, cores: 6, tdpW: 65,
      memoryGenerations: ['DDR4', 'DDR5'], memoryChannels: 2, maxMemoryGb: 128,
      integratedGraphics: {
        name: 'Intel UHD Graphics 730', unitCount: 24, unitType: 'EU',
        sourceUrl: 'https://www.intel.com/content/www/us/en/products/sku/134586/intel-core-i512400-processor-18m-cache-up-to-4-40-ghz/specifications.html',
      },
      specSourceUrl: 'https://www.intel.com/content/www/us/en/products/sku/134586/intel-core-i512400-processor-18m-cache-up-to-4-40-ghz/specifications.html',
      specCheckedAt: '2026-12-20',
    },
    {
      id: 'cpu-i5-13600k', category: 'cpu', name: 'Core i5-13600K',
      summary: 'LGA1700 · 14 核 20 线程 · 125 W · UHD 770',
      detail: '第 13 代，6 个性能核与 8 个能效核。基础功耗 125 W，最大睿频功耗 181 W。主板可能需要更新固件，且内存类型取决于主板。性能等级为教学值。',
      socket: 'LGA1700', tier: 4, cores: 14, tdpW: 125,
      memoryGenerations: ['DDR4', 'DDR5'], memoryChannels: 2, maxMemoryGb: 192,
      integratedGraphics: {
        name: 'Intel UHD Graphics 770', unitCount: 32, unitType: 'EU',
        sourceUrl: 'https://www.intel.com/content/www/us/en/products/sku/230493/intel-core-i513600k-processor-24m-cache-up-to-5-10-ghz/specifications.html',
      },
      specSourceUrl: 'https://www.intel.com/content/www/us/en/products/sku/230493/intel-core-i513600k-processor-24m-cache-up-to-5-10-ghz/specifications.html',
      specCheckedAt: '2026-12-20',
    },
    {
      id: 'cpu-r5-8600g', category: 'cpu', name: 'Ryzen 5 8600G',
      summary: 'AM5 · 6 核 12 线程 · 65 W · Radeon 760M',
      detail: 'Zen 4 桌面处理器，支持双通道 DDR5。65 W 为默认 TDP，游戏性能等级为教学值。',
      socket: 'AM5', tier: 3, cores: 6, tdpW: 65,
      memoryGenerations: ['DDR5'], memoryChannels: 2, maxMemoryGb: 256,
      integratedGraphics: {
        name: 'AMD Radeon 760M', unitCount: 8, unitType: 'CU',
        sourceUrl: 'https://www.amd.com/en/products/processors/desktops/ryzen/8000-series/amd-ryzen-5-8600g.html',
      },
      specSourceUrl: 'https://www.amd.com/en/products/processors/desktops/ryzen/8000-series/amd-ryzen-5-8600g.html',
      specCheckedAt: '2026-12-20',
    },
    {
      id: 'cpu-r7-8700g', category: 'cpu', name: 'Ryzen 7 8700G',
      summary: 'AM5 · 8 核 16 线程 · 65 W · Radeon 780M',
      detail: 'Zen 4 桌面处理器，支持双通道 DDR5。65 W 为默认 TDP，游戏性能等级为教学值。',
      socket: 'AM5', tier: 4, cores: 8, tdpW: 65,
      memoryGenerations: ['DDR5'], memoryChannels: 2, maxMemoryGb: 256,
      integratedGraphics: {
        name: 'AMD Radeon 780M', unitCount: 12, unitType: 'CU',
        sourceUrl: 'https://www.amd.com/en/products/processors/desktops/ryzen/8000-series/amd-ryzen-7-8700g.html',
      },
      specSourceUrl: 'https://www.amd.com/en/products/processors/desktops/ryzen/8000-series/amd-ryzen-7-8700g.html',
      specCheckedAt: '2026-12-20',
    },
    {
      id: 'cpu-r7-7700', category: 'cpu', name: 'Ryzen 7 7700',
      summary: 'AM5 · 8 核 16 线程 · 65 W · Radeon Graphics',
      detail: 'Zen 4 桌面处理器。官方规格为 8 核 16 线程、65 W 默认 TDP、双通道 DDR5-5200（2 条内存配置）和 2 CU Radeon Graphics。游戏性能等级为教学估值，不是实测。',
      socket: 'AM5', tier: 4, cores: 8, tdpW: 65,
      memoryGenerations: ['DDR5'], memoryChannels: 2, maxMemoryGb: 128,
      integratedGraphics: {
        name: 'AMD Radeon Graphics', unitCount: 2, unitType: 'CU',
        sourceUrl: 'https://www.amd.com/en/products/processors/desktops/ryzen/7000-series/amd-ryzen-7-7700.html',
      },
      specSourceUrl: 'https://www.amd.com/en/products/processors/desktops/ryzen/7000-series/amd-ryzen-7-7700.html',
      specCheckedAt: '2026-12-22',
    },
    {
      id: 'cpu-i7-13700k', category: 'cpu', name: 'Core i7-13700K',
      summary: 'LGA1700 · 16 核 24 线程 · 125 W · UHD 770',
      detail: '第 13 代，8 个性能核与 8 个能效核。125 W 为处理器基础功耗，最大睿频功耗为 253 W。支持 DDR4 或 DDR5，取决于主板。游戏性能等级为教学估值，不是实测。',
      socket: 'LGA1700', tier: 5, cores: 16, tdpW: 125,
      memoryGenerations: ['DDR4', 'DDR5'], memoryChannels: 2, maxMemoryGb: 192,
      integratedGraphics: {
        name: 'Intel UHD Graphics 770', unitCount: 32, unitType: 'EU',
        sourceUrl: 'https://www.intel.com/content/www/us/en/products/sku/230500/intel-core-i713700k-processor-30m-cache-up-to-5-40-ghz/specifications.html',
      },
      specSourceUrl: 'https://www.intel.com/content/www/us/en/products/sku/230500/intel-core-i713700k-processor-30m-cache-up-to-5-40-ghz/specifications.html',
      specCheckedAt: '2026-12-22',
    },
    {
      id: 'cpu-r5-9600x', category: 'cpu', name: 'Ryzen 5 9600X',
      summary: 'AM5 · Zen 5 · 6 核 12 线程 · 65 W · Radeon Graphics',
      detail: 'Ryzen 9000 桌面处理器，Zen 5，6 核 12 线程，默认 TDP 65 W。AMD 标称双通道 DDR5，最高内存速率会随 DIMM rank 与插槽数量变化：2×1R/2×2R 为 DDR5-5600，4×1R/4×2R 为 DDR5-3600；AMD 当前规格页列最大内存容量 256 GB。集成 Radeon Graphics，2 CU。性能 tier 为教学等级，不代表跑分。B650 主板可能需要适配的 BIOS 版本，现有规则不检查最低 BIOS。',
      socket: 'AM5', tier: 4, cores: 6, tdpW: 65,
      memoryGenerations: ['DDR5'], memoryChannels: 2, maxMemoryGb: 256,
      integratedGraphics: {
        name: 'AMD Radeon Graphics', unitCount: 2, unitType: 'CU',
        sourceUrl: 'https://www.amd.com/en/products/processors/desktops/ryzen/9000-series/amd-ryzen-5-9600x.html',
      },
      specSourceUrl: 'https://www.amd.com/en/products/processors/desktops/ryzen/9000-series/amd-ryzen-5-9600x.html',
      specCheckedAt: '2026-12-22',
    },
    {
      id: 'cpu-r7-9700x', category: 'cpu', name: 'Ryzen 7 9700X',
      summary: 'AM5 · Zen 5 · 8 核 16 线程 · 65 W · Radeon Graphics',
      detail: 'Ryzen 9000 桌面处理器，Zen 5，8 核 16 线程，默认 TDP 65 W。AMD 标称双通道 DDR5，最高内存速率会随 DIMM rank 与插槽数量变化：2×1R/2×2R 为 DDR5-5600，4×1R/4×2R 为 DDR5-3600；最大内存容量 256 GB。集成 Radeon Graphics，2 CU。性能 tier 为教学等级，不代表跑分。B650 主板可能需要适配的 BIOS 版本，现有规则不检查最低 BIOS。',
      socket: 'AM5', tier: 5, cores: 8, tdpW: 65, l3CacheMb: 32, l3CacheDesign: 'standard',
      memoryGenerations: ['DDR5'], memoryChannels: 2, maxMemoryGb: 256,
      integratedGraphics: {
        name: 'AMD Radeon Graphics', unitCount: 2, unitType: 'CU',
        sourceUrl: 'https://www.amd.com/en/products/processors/desktops/ryzen/9000-series/amd-ryzen-7-9700x.html',
      },
      specSourceUrl: 'https://www.amd.com/en/products/processors/desktops/ryzen/9000-series/amd-ryzen-7-9700x.html',
      specCheckedAt: '2026-12-22',
    },
    {
      id: 'cpu-r7-7800x3d', category: 'cpu', name: 'Ryzen 7 7800X3D',
      summary: 'AM5 · Zen 4 · 8 核 16 线程 · 120 W · 96 MB L3 · 3D V-Cache',
      detail: 'AMD 官方规格列出 8 核 16 线程、AM5、默认 TDP 120 W、96 MB L3 与 AMD 3D V-Cache 技术。官方参考内存为双通道 DDR5，2 条 DIMM 时最高 DDR5-5200，4 条配置时最高 DDR5-3600；规格页列最大容量 128 GB。3D V-Cache 扩大可用的 L3 缓存，但对游戏或应用的收益取决于工作负载、软件访问模式与平台设置，不代表固定帧率提升。性能等级仍是本游戏的教学估值。',
      socket: 'AM5', tier: 5, cores: 8, tdpW: 120, l3CacheMb: 96, l3CacheDesign: '3d-v-cache',
      memoryGenerations: ['DDR5'], memoryChannels: 2, maxMemoryGb: 128,
      integratedGraphics: {
        name: 'AMD Radeon Graphics', unitCount: 2, unitType: 'CU',
        sourceUrl: 'https://www.amd.com/en/products/processors/desktops/ryzen/7000-series/amd-ryzen-7-7800X3D.html',
      },
      specSourceUrl: 'https://www.amd.com/en/products/processors/desktops/ryzen/7000-series/amd-ryzen-7-7800X3D.html',
      specCheckedAt: '2026-12-23',
    },
    {
      id: 'cpu-r5-5600g', category: 'cpu', name: 'Ryzen 5 5600G',
      summary: 'AM4 · Zen 3 · 6 核 12 线程 · 65 W · Radeon Graphics',
      detail: '真实桌面处理器。AMD 官方规格列 Zen 3、AM4、6 核 12 线程、默认 TDP 65 W、PCIe 3.0、双通道 DDR4-3200 与 Radeon Graphics 7 个 graphics cores（目录以 7 CU 教学字段表示）。AMD 当前规格页未列最大内存容量，因此该 CPU 字段留空；在本目录唯一匹配的 B550-F 板组合中，由主板官方 128 GB 上限约束。游戏性能 tier 与集显 tier 为教学估值，不是跑分。',
      socket: 'AM4', tier: 2, cores: 6, tdpW: 65, l3CacheMb: 16,
      memoryGenerations: ['DDR4'], memoryChannels: 2,
      integratedGraphics: {
        name: 'AMD Radeon Graphics', unitCount: 7, unitType: 'CU',
        sourceUrl: 'https://www.amd.com/en/support/downloads/drivers.html/processors/ryzen/ryzen-5000-series/amd-ryzen-5-5600g.html',
      },
      specSourceUrl: 'https://www.amd.com/en/support/downloads/drivers.html/processors/ryzen/ryzen-5000-series/amd-ryzen-5-5600g.html',
      specCheckedAt: '2026-12-23',
    },
  ] satisfies CpuPart[],
  motherboard: [
    {
      id: 'board-asus-tuf-gaming-b650m-plus-wifi', category: 'motherboard', name: 'ASUS TUF GAMING B650M-PLUS WIFI',
      summary: 'AM5 · mATX · DDR5 · 4 DIMM / 双通道 · 256 GB · 2 M.2 / 4 SATA',
      detail: '真实型号。ASUS 当前规格页列 AM5、Micro-ATX、双通道 DDR5、4 个 DIMM、最大 256 GB、2 个 M.2 与 4 个 SATA。2022 年用户手册曾列 128 GB，目录采用 2026-12-22 核对的当前产品页上限；具体内存套装与 BIOS 支持仍需查 ASUS QVL。M.2_1 对 Ryzen 7000/9000 为 PCIe 5.0 x4、对 Ryzen 8000 为 PCIe 4.0 x4；M.2_2 对 Ryzen 7000/9000 为 PCIe 4.0 x4，对 Ryzen 8000 为 PCIe 4.0 x4/x2。CPU 世代与 BIOS 支持需查看对应 CPU 支持表。板载 HDMI 2.1 与 DisplayPort 1.4 仅在处理器带可用集显时输出。目录模型不表达各 CPU 世代的 M.2 代际差异、资源共享或 BIOS 最低版本。未设 VRM 教学效率值，避免把散热器外观推导为实测成绩。',
      socket: 'AM5', formFactor: 'mATX', memoryGeneration: 'DDR5', memoryChannels: 2,
      memorySlotsPerChannel: 2, memorySlots: 4, maxMemoryGb: 256, m2Slots: 2, sataPorts: 4,
      cpuVideoOutputs: ['HDMI', 'DisplayPort'],
      specSourceUrl: 'https://www.asus.com/motherboards-components/motherboards/tuf-gaming/tuf-gaming-b650m-plus-wifi/techspec/', specCheckedAt: '2026-12-22',
    },
    {
      id: 'board-msi-pro-b650m-a-wifi', category: 'motherboard', name: 'MSI PRO B650M-A WIFI',
      summary: 'AM5 · mATX · DDR5 · 4 DIMM / 双通道 · 256 GB · 2 M.2 / 4 SATA',
      detail: '真实型号。MSI 规格列 AM5、mATX、双通道 DDR5、4 个 DIMM、最大 256 GB、2 个 M.2 与 4 个 SATA。M.2_1 最高 PCIe 4.0 x4，M.2_2 最高 PCIe 4.0 x4；M.2_2 在 Ryzen 8500/8300 系列处理器上不可用。板载 HDMI 2.1 与 DisplayPort 仅在处理器具备集显时可用，具体显示能力随 CPU 而异。CPU 支持与所需 BIOS 版本须按 SKU/处理器查询。当前通用目录模型不能表达 M.2_2 的 CPU 代际禁用条件、其他资源共享或 BIOS 最低版本。未设置 VRM 教学效率值，避免无实测依据推断主板表现。',
      socket: 'AM5', formFactor: 'mATX', memoryGeneration: 'DDR5', memoryChannels: 2,
      memorySlotsPerChannel: 2, memorySlots: 4, maxMemoryGb: 256, m2Slots: 2, sataPorts: 4,
      cpuVideoOutputs: ['HDMI', 'DisplayPort'],
      specSourceUrl: 'https://www.msi.com/Motherboard/PRO-B650M-A-WIFI/Specification', specCheckedAt: '2026-12-22',
    },
    {
      id: 'board-asus-rog-strix-b550-f-gaming', category: 'motherboard', name: 'ASUS ROG STRIX B550-F GAMING',
      summary: 'AM4 · ATX · DDR4 · 4 DIMM / 双通道 · 128 GB · 2 M.2 / 6 SATA',
      detail: '真实非 Wi-Fi 型号。ASUS 官方规格列 AM4、ATX、双通道 DDR4、4 个 DIMM、最高 128 GB、2 个 M.2、6 个 SATA、HDMI 2.1 与 DisplayPort 1.2。处理器 iGPU 存在且可用时，板载视频接口才可输出。与 Ryzen 5 5600G 组合时，CPU 官方 PCIe 3.0 能力会限制 CPU 侧显卡和 M.2_1 链路，尽管主板对部分 CPU 标称 PCIe 4.0。M.2_1 支持 PCIe 4.0 x4/SATA 模式，M.2_2 支持 PCIe 3.0 x4/SATA 模式；填入 M.2_2 会禁用 SATA6G_5/6。V41 起，明确选择 SATA_5 或 SATA_6 作为现有系统盘端口并安装 M.2_2 NVMe 时，确定性拓扑会提示冲突；V40 及更早版本仍保留原有固定端口语义。当前兼容模型只能用一个 PCIe 代际表示存储链路，无法分别表达两个 M.2 插槽各自模式。ASUS CPU 支持表列出 Ryzen 5 5600G 自 BIOS 1401 起验证；规则不检查 BIOS 版本，装机前仍需核对主板实际 BIOS。未设置 VRM 教学效率值。',
      socket: 'AM4', formFactor: 'ATX', memoryGeneration: 'DDR4', memoryChannels: 2,
      memorySlotsPerChannel: 2, memorySlots: 4, maxMemoryGb: 128, m2Slots: 2, sataPorts: 6,
      cpuVideoOutputs: ['HDMI', 'DisplayPort'], m2PcieGeneration: 3, m2Slot2DisablesSataPorts: [5, 6],
      specSourceUrl: 'https://rog.asus.com/motherboards/rog-strix/rog-strix-b550-f-gaming-model/spec/', specCheckedAt: '2026-12-23',
    },
    {
      id: 'board-training-b650-m2-gen3', category: 'motherboard', name: '训练板 B650 · M.2 PCIe 3.0 x4',
      summary: '虚构教学板 · AM5 · DDR5 · M.2 PCIe 3.0 x4',
      detail: '虚构主板，主 M.2 插槽支持 NVMe PCIe 3.0 x4，另有 SATA 接口。',
      socket: 'AM5', formFactor: 'mATX', memoryGeneration: 'DDR5', memoryChannels: 2,
      memorySlotsPerChannel: 2, memorySlots: 4, maxMemoryGb: 128, m2Slots: 2, sataPorts: 4, m2PcieGeneration: 3,
    },
    {
      id: 'board-training-b650-m2-gen4', category: 'motherboard', name: '训练板 B650 · M.2 PCIe 4.0 x4',
      summary: '虚构教学板 · AM5 · DDR5 · M.2 PCIe 4.0 x4',
      detail: '虚构主板，主 M.2 插槽支持 NVMe PCIe 4.0 x4，另有 SATA 接口。',
      socket: 'AM5', formFactor: 'mATX', memoryGeneration: 'DDR5', memoryChannels: 2,
      memorySlotsPerChannel: 2, memorySlots: 4, maxMemoryGb: 128, m2Slots: 2, sataPorts: 4, m2PcieGeneration: 4,
    },
    {
      id: 'board-training-b660-video', category: 'motherboard', name: '训练板 B660 · CPU HDMI',
      summary: '虚构教学板 · LGA1700 · DDR4 · HDMI',
      detail: '教学拓扑提供连接到处理器图形的 HDMI 输出；需要处理器具有可用集显并匹配固件。',
      socket: 'LGA1700', formFactor: 'mATX', memoryGeneration: 'DDR4', memoryChannels: 2,
      memorySlotsPerChannel: 2, memorySlots: 4, maxMemoryGb: 128, m2Slots: 2, sataPorts: 4,
      cpuVideoOutputs: ['HDMI'],
    },
    {
      id: 'board-training-b650-video', category: 'motherboard', name: '训练板 B650 · CPU HDMI / DP',
      summary: '虚构教学板 · AM5 · DDR5 · HDMI / DP',
      detail: '教学拓扑提供连接到处理器图形的 HDMI 和 DisplayPort；主板接口本身不生成图像。',
      socket: 'AM5', formFactor: 'mATX', memoryGeneration: 'DDR5', memoryChannels: 2,
      memorySlotsPerChannel: 2, memorySlots: 4, maxMemoryGb: 128, m2Slots: 2, sataPorts: 4,
      cpuVideoOutputs: ['HDMI', 'DisplayPort'],
    },
    {
      id: 'board-training-b650-headless', category: 'motherboard', name: '训练板 B650 · 无显示输出',
      summary: '虚构教学板 · AM5 · DDR5 · 无 CPU 视频输出',
      detail: '教学拓扑没有连接到处理器图形的视频接口，用于区分集显存在与显示输出可用。',
      socket: 'AM5', formFactor: 'mATX', memoryGeneration: 'DDR5', memoryChannels: 2,
      memorySlotsPerChannel: 2, memorySlots: 4, maxMemoryGb: 128, m2Slots: 2, sataPorts: 4,
      cpuVideoOutputs: [],
    },
    {
      id: 'board-b660m-d4', category: 'motherboard', name: 'B660M DDR4',
      summary: 'LGA1700 · mATX · DDR4 · 双通道 · 4 个插槽',
      detail: '支持第 12 代 LGA1700 处理器与 DDR4 内存。VRM 效率值仅用于游戏内主板热管理教学。', socket: 'LGA1700', formFactor: 'mATX',
      memoryGeneration: 'DDR4', memoryChannels: 2, memorySlotsPerChannel: 2, memorySlots: 4, maxMemoryGb: 128, m2Slots: 2, sataPorts: 4,
      vrmCoolingEfficiencyPercent: 86,
    },
    {
      id: 'board-b650m-d5', category: 'motherboard', name: 'B650M DDR5',
      summary: 'AM5 · mATX · DDR5 · 双通道 · 4 个插槽',
      detail: '支持 AM5 处理器与 DDR5 内存。VRM 热管理为入门教学档；该效率值是游戏模型参数，不是实测数据。', socket: 'AM5', formFactor: 'mATX',
      memoryGeneration: 'DDR5', memoryChannels: 2, memorySlotsPerChannel: 2, memorySlots: 4, maxMemoryGb: 128, m2Slots: 2, sataPorts: 4,
      vrmCoolingEfficiencyPercent: 72,
    },
    {
      id: 'board-b650i-d5', category: 'motherboard', name: 'B650I Mini-ITX DDR5',
      summary: 'AM5 · Mini-ITX · DDR5 · 双通道 · 2 个插槽',
      detail: '虚构的教学型号。Mini-ITX 主板外形更小，通常扩展插槽和内存插槽更少；安装前仍需核对机箱、散热器和接口布局。', socket: 'AM5', formFactor: 'Mini-ITX',
      memoryGeneration: 'DDR5', memoryChannels: 2, memorySlotsPerChannel: 1, memorySlots: 2, maxMemoryGb: 96, m2Slots: 2, sataPorts: 2,
      vrmCoolingEfficiencyPercent: 78,
    },
    {
      id: 'board-training-b650m-vrm-heatsink', category: 'motherboard', name: '训练板 B650M · 双鳍 VRM 散热',
      summary: '虚构教学型号 · AM5 · mATX · DDR5 · VRM 热管理 96%',
      detail: '虚构训练板，不对应在售商品。96% 是本游戏用于比较 VRM 热管理的教学参数，不是主板实测效率、供电相数或性能等级。', socket: 'AM5', formFactor: 'mATX',
      memoryGeneration: 'DDR5', memoryChannels: 2, memorySlotsPerChannel: 2, memorySlots: 4, maxMemoryGb: 128, m2Slots: 2, sataPorts: 4,
      vrmCoolingEfficiencyPercent: 96,
    },
    {
      id: 'board-training-x870-vrm-atx', category: 'motherboard', name: '训练板 X870 ATX · 加厚 VRM 散热',
      summary: '虚构教学型号 · AM5 · ATX · DDR5 · VRM 热管理 98%',
      detail: '虚构训练板，不对应在售商品。98% 是本游戏用于对比的教学参数，不代表真实主板规格或实测表现。', socket: 'AM5', formFactor: 'ATX',
      memoryGeneration: 'DDR5', memoryChannels: 2, memorySlotsPerChannel: 2, memorySlots: 4, maxMemoryGb: 128, m2Slots: 3, sataPorts: 4,
      vrmCoolingEfficiencyPercent: 98,
    },
    {
      id: 'board-training-b650m-pcie-shared', category: 'motherboard', name: '训练板 B650M · PCIe 通道共享',
      summary: '虚构教学型号 · mATX · 扩展槽 x4 · 插卡后 GPU x8',
      detail: '虚构 V10 训练板，不对应在售商品。第二条扩展槽有 4 条教学通道，但与显卡通道共享资源；装入扩展卡后，本局 GPU 链路教学值降为 x8。不是任何实际主板的通道规格。',
      socket: 'AM5', formFactor: 'mATX', memoryGeneration: 'DDR5', memoryChannels: 2, memorySlotsPerChannel: 2, memorySlots: 4, maxMemoryGb: 128, m2Slots: 2, sataPorts: 4,
      secondaryPcieSlotLanes: 4, gpuPcieLanesWithCaptureCard: 8,
    },
    {
      id: 'board-training-x870-pcie-independent', category: 'motherboard', name: '训练板 X870 ATX · 独立扩展通道',
      summary: '虚构教学型号 · ATX · 扩展槽 x4 · GPU x16 独立保持',
      detail: '虚构 V10 训练板，不对应在售商品。第二条扩展槽可为扩展卡提供 4 条教学通道，同时保留 GPU x16 教学链路。通道布局仅用于本关对照练习。',
      socket: 'AM5', formFactor: 'ATX', memoryGeneration: 'DDR5', memoryChannels: 2, memorySlotsPerChannel: 2, memorySlots: 4, maxMemoryGb: 128, m2Slots: 3, sataPorts: 4,
      secondaryPcieSlotLanes: 4, gpuPcieLanesWithCaptureCard: 16,
    },
    {
      id: 'board-training-b650m-storage-shared', category: 'motherboard', name: '训练板 B650M · M.2/SATA 共享',
      summary: '虚构 V11 教学型号 · 2 个 M.2 · M.2_2 与 SATA_2 共用通道',
      detail: '虚构训练板，不对应在售商品。本关装入 M.2_2 NVMe 后，SATA_2 端口不可用；如果系统 SATA 盘接在该端口，整机将找不到系统盘。此规则仅用于明确展示资源共享关系，不代表任何实际板型。',
      socket: 'AM5', formFactor: 'mATX', memoryGeneration: 'DDR5', memoryChannels: 2, memorySlotsPerChannel: 2, memorySlots: 4, maxMemoryGb: 128, m2Slots: 2, sataPorts: 4,
      m2Slot2DisablesSataPorts: [2],
    },
    {
      id: 'board-training-b650m-storage-independent', category: 'motherboard', name: '训练板 B650M · 独立存储通道',
      summary: '虚构 V11 教学型号 · 2 个 M.2 · SATA_2 保持可用',
      detail: '虚构训练板，不对应在售商品。本关的 M.2_2 与 SATA_2 使用独立教学通道，可同时保留系统 SATA 盘并安装 NVMe 扩展盘。',
      socket: 'AM5', formFactor: 'mATX', memoryGeneration: 'DDR5', memoryChannels: 2, memorySlotsPerChannel: 2, memorySlots: 4, maxMemoryGb: 128, m2Slots: 2, sataPorts: 4,
    },
    {
      id: 'board-training-x870-storage-independent', category: 'motherboard', name: '训练板 X870 ATX · 双盘独立布局',
      summary: '虚构 V11 教学型号 · 3 个 M.2 · 4 个 SATA 独立可用',
      detail: '虚构训练板，不对应在售商品。本关的 M.2_2 与 SATA_2 使用独立教学通道；此配置用于比较更宽裕的平台布局。',
      socket: 'AM5', formFactor: 'ATX', memoryGeneration: 'DDR5', memoryChannels: 2, memorySlotsPerChannel: 2, memorySlots: 4, maxMemoryGb: 128, m2Slots: 3, sataPorts: 4,
    },
  ] satisfies MotherboardPart[],
  memory: [
    {
      id: 'memory-crucial-ct2k16g48c40u5', category: 'memory', name: 'Crucial CT2K16G48C40U5',
      summary: 'DDR5 · 2 × 16 GB · 4800 MT/s',
      detail: '32 GB 双条 DDR5 桌面套装，标称 4800 MT/s。双条需要安装到对应通道。',
      generation: 'DDR5', capacityGb: 32, sticks: 2, ratedMtps: 4800, ratedProfile: 'JEDEC',
      specSourceUrl: 'https://formulatv.ru/files/catalog/crucial-classic-ct2k16g48c40u5-ddr5-2kh-32gb-4800-mgc-dimm-rtl_14060.pdf',
      specCheckedAt: '2026-12-20',
    },
    {
      id: 'memory-kingston-kf432c16bb1k2-32', category: 'memory', name: 'Kingston FURY Beast KF432C16BB1K2/32',
      summary: 'DDR4 · 2 × 16 GB · 3200 MT/s XMP',
      detail: '32 GB 双条套装，3200 MT/s 为 XMP 档，默认 JEDEC 档为 2400 MT/s。按主板推荐槽位安装可启用双通道。',
      generation: 'DDR4', capacityGb: 32, sticks: 2, ratedMtps: 3200, ratedProfile: 'XMP',
      specSourceUrl: 'https://www.kingston.com/dataSheets/KF432C16BB1K2_32.pdf', specCheckedAt: '2026-12-20',
    },
    {
      id: 'memory-corsair-cmk32gx5m2b6000c36', category: 'memory', name: 'Corsair Vengeance CMK32GX5M2B6000C36',
      summary: 'DDR5 · 2 × 16 GB · 6000 MT/s XMP',
      detail: '32 GB 双条套装，标称超频档 6000 MT/s，实际速率取决于主板、CPU 与固件设置。双条需安装在对应通道。',
      generation: 'DDR5', capacityGb: 32, sticks: 2, ratedMtps: 6000, ratedProfile: 'XMP',
      specSourceUrl: 'https://www.corsair.com/ww/en/p/memory/cmk32gx5m2b6000c36/vengeance-32gb-2x16gb-ddr5-dram-6000mhz-c36-memory-kit-black-cmk32gx5m2b6000c36',
      specCheckedAt: '2026-12-20',
    },
    {
      id: 'memory-kingston-kf556c40bb-16', category: 'memory', name: 'Kingston FURY Beast KF556C40BB-16',
      summary: 'DDR5 · 1 × 16 GB · 5600 MT/s XMP',
      detail: '16 GB 单条，XMP 档 5600 MT/s，默认 JEDEC 档为 4800 MT/s。单条不等于双通道配置。',
      generation: 'DDR5', capacityGb: 16, sticks: 1, ratedMtps: 5600, ratedProfile: 'XMP',
      specSourceUrl: 'https://www.kingston.com/datasheets/KF556C40BB-16.pdf', specCheckedAt: '2026-12-20',
    },
    {
      id: 'memory-crucial-ct16g56c46u5', category: 'memory', name: 'Crucial CT16G56C46U5',
      summary: 'DDR5 · 1 × 16 GB · 5600 MT/s',
      detail: '16 GB 桌面 UDIMM 单条。实际运行速率受处理器和主板支持限制，双通道需按平台要求配置。',
      generation: 'DDR5', capacityGb: 16, sticks: 1, ratedMtps: 5600, ratedProfile: 'JEDEC',
      specSourceUrl: 'https://cdn.cs.1worldsync.com/69/c8/69c86711-a7da-491a-8a77-eb91f49c0e25.pdf', specCheckedAt: '2026-12-20',
    },
    {
      id: 'memory-kingston-kf432c16bb1-16', category: 'memory', name: 'Kingston FURY Beast KF432C16BB1/16',
      summary: 'DDR4 · 1 × 16 GB · XMP 3200 MT/s · JEDEC 2400 MT/s',
      detail: '单条 16 GB DDR4-3200 CL16 UDIMM。厂商数据表将 3200 MT/s 16-18-18 @ 1.35 V 列为 XMP 2.0 档，SPD 默认 JEDEC 为 DDR4-2400 CL17 @ 1.2 V；单条不等于双通道。游戏 tier 为教学等级，不代表实测性能。',
      generation: 'DDR4', capacityGb: 16, sticks: 1, ratedMtps: 3200, ratedProfile: 'XMP',
      specSourceUrl: 'https://www.kingston.com/datasheets/kf432c16bb1_16.pdf', specCheckedAt: '2026-12-22',
    },
    {
      id: 'memory-kingston-kf556c40bbk2-64', category: 'memory', name: 'Kingston FURY Beast KF556C40BBK2-64',
      summary: 'DDR5 · 2 × 32 GB · XMP 5600 MT/s · JEDEC 4800 MT/s',
      detail: '64 GB DDR5-5600 CL40 双条套装。厂商数据表列 XMP 3.0 5600 MT/s 40-40-40 @ 1.25 V，SPD 默认 JEDEC 为 DDR5-4800 40-39-39 @ 1.1 V；支持 Intel XMP，不标注为 AMD EXPO 套装。双条要安装在主板建议槽位，仍需查看 CPU 与主板对容量和速率的支持。游戏 tier 为教学等级，不代表实测性能。',
      generation: 'DDR5', capacityGb: 64, sticks: 2, ratedMtps: 5600, ratedProfile: 'XMP',
      specSourceUrl: 'https://www.kingston.com/dataSheets/KF556C40BBK2-64.pdf', specCheckedAt: '2026-12-22',
    },
    {
      id: 'memory-ddr5-16-single', category: 'memory', name: 'DDR5-5600 16 GB 单条',
      summary: 'DDR5 · 1 × 16 GB · 单通道', detail: '容量够用，但只插一条时通常只启用一个内存通道；适合比较单通道与双通道带宽取舍。',
      generation: 'DDR5', capacityGb: 16, sticks: 1,
    },
    {
      id: 'memory-ddr5-16', category: 'memory', name: 'DDR5-5600 16 GB 套装',
      summary: 'DDR5 · 2 × 8 GB · 双通道', detail: '入门容量，满足本挑战的基础要求。',
      generation: 'DDR5', capacityGb: 16, sticks: 2,
    },
    {
      id: 'memory-ddr5-32', category: 'memory', name: 'DDR5-6000 32 GB 套装',
      summary: 'DDR5 · 2 × 16 GB · 双通道', detail: '为游戏和多任务留出更充足空间。',
      generation: 'DDR5', capacityGb: 32, sticks: 2,
    },
    {
      id: 'memory-ddr4-32', category: 'memory', name: 'DDR4-3200 32 GB 套装',
      summary: 'DDR4 · 2 × 16 GB · 双通道', detail: '适配 DDR4 主板的主流容量。',
      generation: 'DDR4', capacityGb: 32, sticks: 2,
    },
  ] satisfies MemoryPart[],
  gpu: [
    {
      id: 'gpu-sapphire-rx-6400-pulse', category: 'gpu', name: 'SAPPHIRE PULSE Radeon RX 6400 4GB',
      summary: 'RDNA 2 · 4 GB · 170 mm · 插槽供电 · 建议 350 W',
      detail: '厂商标注板卡功耗 55 W，尺寸 170 × 56.2 × 17.2 mm。此型号从 PCIe 插槽取电，无外接供电；性能等级为教学值。',
      tier: 1, vramGb: 4, lengthMm: 170, tdpW: 55, requiredPsuW: 350, powerConnector: 'none',
      specSourceUrl: 'https://www.sapphiretech.com/en/consumer/pulse-radeon-rx-6400-4g-gddr6',
      specCheckedAt: '2026-12-20',
    },
    {
      id: 'gpu-arc-a380-cli', category: 'gpu', name: 'ASRock Intel Arc A380 Challenger ITX 6GB OC',
      summary: 'Arc A380 · 6 GB · 190 mm · 8-pin · 建议 500 W',
      detail: '厂商规格为 190 × 124 × 39 mm、6 GB GDDR6、单 8-pin。75 W 为本游戏功耗估算，板卡实际功耗需实测；性能等级为教学值。',
      tier: 2, vramGb: 6, lengthMm: 190, tdpW: 75, requiredPsuW: 500, powerConnector: '8-pin',
      specSourceUrl: 'https://www.asrock.com/Graphics-Card/Intel/Intel%20Arc%20A380%20Challenger%20ITX%206GB%20OC/',
      specCheckedAt: '2026-12-20',
    },
    {
      id: 'gpu-sapphire-rx-6600-pulse', category: 'gpu', name: 'SAPPHIRE PULSE Radeon RX 6600 8GB',
      summary: 'RDNA 2 · 8 GB · 193 mm · 8-pin · 建议 500 W',
      detail: '厂商标注板卡功耗 140 W，尺寸 193 × 120.05 × 40.05 mm。性能等级为游戏教学值。',
      tier: 2, vramGb: 8, lengthMm: 193, tdpW: 140, requiredPsuW: 500, powerConnector: '8-pin',
      specSourceUrl: 'https://www.sapphiretech.com/en/consumer/pulse-radeon-rx-6600-8g-gddr6',
      specCheckedAt: '2026-12-20',
    },
    {
      id: 'gpu-integrated', category: 'gpu', name: '使用处理器集显',
      summary: 'CPU 集显 · 共享系统内存',
      detail: '仅在允许集显的练习中使用。性能取决于处理器集显、内存通道与主板输出；无独立显存或额外显卡供电。',
      tier: 0, vramGb: 0, lengthMm: 0, tdpW: 0, requiredPsuW: 0, powerConnector: 'none',
    },
    {
      id: 'gpu-rtx-3050', category: 'gpu', name: 'MSI RTX 3050 VENTUS 2X J 8G OC',
      summary: '游戏性能等级 2 · 8 GB · 212 mm · 厂商建议 550 W',
      detail: '具体商品：MSI GeForce RTX 3050 VENTUS 2X J 8G OC。性能等级是游戏内相对指标，不是厂商跑分。', tier: 2, vramGb: 8,
      lengthMm: 212, tdpW: 130, requiredPsuW: 550, powerConnector: '8-pin',
      specSourceUrl: 'https://jp.msi.com/Graphics-Card/GeForce-RTX-3050-VENTUS-2X-J-8G-OC/Specification', specCheckedAt: '2026-12-04',
    },
    {
      id: 'gpu-rtx-4060', category: 'gpu', name: 'MSI RTX 4060 VENTUS 2X BLACK 8G OC',
      summary: '游戏性能等级 3 · 8 GB · 199 mm · 厂商建议 550 W',
      detail: '具体商品：MSI GeForce RTX 4060 VENTUS 2X BLACK 8G OC。厂商标注功耗 115 W（MSI Center 模式最高 120 W）；性能等级是游戏内相对指标。', tier: 3, vramGb: 8,
      lengthMm: 199, tdpW: 115, requiredPsuW: 550, powerConnector: '8-pin',
      specSourceUrl: 'https://www.msi.com/Graphics-Card/GeForce-RTX-4060-VENTUS-2X-BLACK-8G-OC/Specification', specCheckedAt: '2026-12-04',
    },
    {
      id: 'gpu-rx-7600', category: 'gpu', name: 'AMD Radeon RX 7600 参考规格',
      summary: '游戏性能等级 3 · 8 GB · 204 mm · 厂商建议 550 W',
      detail: '按 AMD 公布的参考规格建模；零售商用卡的外形尺寸可能不同。性能等级是游戏内相对指标，不是厂商跑分。', tier: 3, vramGb: 8,
      lengthMm: 204, tdpW: 165, requiredPsuW: 550, powerConnector: '8-pin',
      specSourceUrl: 'https://www.amd.com/en/products/graphics/desktops/radeon/7000-series/amd-radeon-rx-7600.html', specCheckedAt: '2026-12-04',
    },
    {
      id: 'gpu-virtual-12gb', category: 'gpu', name: '虚拟教学显卡 V12 · 12 GB',
      summary: '教学型号 · 12 GB 显存 · 295 mm · 建议 650 W',
      detail: '虚构的教学规格，用于体验高纹理工作集对显存容量的要求，不对应真实商品或跑分。', tier: 3, vramGb: 12,
      lengthMm: 295, tdpW: 220, requiredPsuW: 650, powerConnector: '12VHPWR',
    },
    {
      id: 'gpu-rtx-4070-super-fe', category: 'gpu', name: 'NVIDIA GeForce RTX 4070 SUPER Founders Edition 参考规格',
      summary: 'Ada · 12 GB GDDR6X · 244 mm · 16-pin · 厂商建议 650 W',
      detail: 'NVIDIA Founders Edition 参考规格：总显卡功耗 220 W、12 GB GDDR6X、卡长 244 mm、厂商系统电源建议 650 W。供电为 16-pin PCIe Gen 5 接口，可使用随卡双 8-pin 转接器；不同品牌零售卡的尺寸和插头可能不同。游戏性能等级为教学值，不代表跑分。',
      tier: 5, vramGb: 12, lengthMm: 244, tdpW: 220, requiredPsuW: 650, powerConnector: '12VHPWR',
      specSourceUrl: 'https://www.nvidia.com/en-us/geforce/graphics-cards/40-series/rtx-4070-family/',
      specCheckedAt: '2026-12-21',
    },
    {
      id: 'gpu-rx-7800-xt-reference', category: 'gpu', name: 'AMD Radeon RX 7800 XT 参考规格',
      summary: 'RDNA 3 · 16 GB GDDR6 · 267 mm · 双 8-pin · 厂商建议 700 W',
      detail: 'AMD 参考规格：典型板卡功耗 263 W、16 GB GDDR6、卡长 267 mm、2.5 槽、双 8-pin 辅助供电，最低系统电源建议 700 W。零售品牌卡的尺寸可能不同。游戏性能等级为教学值，不代表跑分。',
      tier: 5, vramGb: 16, lengthMm: 267, tdpW: 263, requiredPsuW: 700, powerConnector: '8-pin',
      specSourceUrl: 'https://www.amd.com/en/products/graphics/desktops/radeon/7000-series/amd-radeon-rx-7800-xt.html',
      specCheckedAt: '2026-12-21',
    },
    {
      id: 'gpu-rx-6800-xt-reference', category: 'gpu', name: 'AMD Radeon RX 6800 XT 公版参考规格',
      summary: 'RDNA 2 · 16 GB GDDR6 · 267 mm · 双 8-pin · 厂商建议 750 W',
      detail: 'AMD 公版参考规格：16 GB GDDR6、典型板卡功耗 300 W、卡长 267 mm、2.5 槽、2×8-pin 辅助供电，最低系统电源建议 750 W。目录接口字段仅能记录 8-pin 类别，不能表示双插头数量或证明线束已连接。RX 6800 XT 照片模型是未验收近似外观参考，不用于尺寸兼容。游戏性能等级为教学值，不代表跑分。',
      tier: 5, vramGb: 16, lengthMm: 267, tdpW: 300, requiredPsuW: 750, powerConnector: '8-pin',
      specSourceUrl: 'https://www.amd.com/en/products/graphics/desktops/radeon/6000-series/amd-radeon-rx-6800-xt.html',
      specCheckedAt: '2026-12-22',
    },
    {
      id: 'gpu-asus-dual-rx-6600-xt', category: 'gpu', name: 'ASUS Dual Radeon RX 6600 XT OC 8GB',
      summary: 'RDNA 2 · 8 GB GDDR6 · 243 mm · 单 8-pin · 教学参考规格',
      detail: '具体型号 Dual-RX6600XT-O8G。ASUS 规格列出 243 × 134 × 49 mm、2.5 槽、8 GB GDDR6、1 个 8-pin。游戏性能等级、165 W 功耗估算与 500 W 系统电源目标为教学模型，不是实测或独立兼容验证。独立 Blender 外观参考尚未通过资产 QA，不用于机箱净空或实际装配结论。',
      tier: 3, vramGb: 8, lengthMm: 243, tdpW: 165, requiredPsuW: 500, powerConnector: '8-pin',
      specSourceUrl: 'https://www.asus.com/motherboards-components/graphics-cards/dual/dual-rx6600xt-o8g/techspec/',
      specCheckedAt: '2026-12-23',
    },
  ] satisfies GpuPart[],
  storage: [
    {
      id: 'storage-samsung-870-evo-1tb', category: 'storage', name: 'Samsung 870 EVO MZ-77E1T0BW',
      summary: 'SATA 2.5 英寸 · 1 TB · 最高顺序读取 560 MB/s',
      detail: 'SATA 6 Gb/s 连接，需 SATA 数据线及供电。560 MB/s 为厂商最高顺序读取值，实际加载时间还受随机访问与系统影响。',
      interface: 'SATA', capacityGb: 1000, readSpeedMb: 560, readSpeedBasis: 'manufacturer-sequential',
      specSourceUrl: 'https://download.semiconductor.samsung.com/resources/data-sheet/Samsung_SSD_870_EVO_Data_Sheet_Rev1.1_230509_10129505074839.pdf',
      specCheckedAt: '2026-12-20',
    },
    {
      id: 'storage-wd-sn580-1tb', category: 'storage', name: 'WD Blue SN580 WDS100T3B0E',
      summary: 'M.2 2280 NVMe · 1 TB · 最高顺序读取 4,150 MB/s',
      detail: 'PCIe 4.0 NVMe SSD。厂商顺序读取最高 4,150 MB/s，实际速度受链路与负载影响。',
      interface: 'M.2 NVMe', capacityGb: 1000, readSpeedMb: 4150, readSpeedBasis: 'manufacturer-sequential', pcieGeneration: 4,
      specSourceUrl: 'https://documents.westerndigital.com/content/dam/doc-library/en_us/assets/public/western-digital/product/internal-drives/wd-blue-ssd/product-brief-wd-blue-sn580-nvme-ssd.pdf',
      specCheckedAt: '2026-12-20',
    },
    {
      id: 'storage-kingston-nv3-1tb', category: 'storage', name: 'Kingston NV3 SNV3S/1000G',
      summary: 'M.2 2280 NVMe · 1 TB · 最高顺序读取 6,000 MB/s',
      detail: 'PCIe 4.0 x4 NVMe SSD。6,000 MB/s 是厂商最高顺序读取值，游戏中的加载与持续写入表现不能由该值直接推算。',
      interface: 'M.2 NVMe', capacityGb: 1000, readSpeedMb: 6000, readSpeedBasis: 'manufacturer-sequential', pcieGeneration: 4,
      specSourceUrl: 'https://www.kingston.com/datasheets/snv3s_en.pdf', specCheckedAt: '2026-12-20',
    },
    {
      id: 'storage-samsung-990-pro-1tb', category: 'storage', name: 'Samsung 990 PRO MZ-V9P1T0B/AM',
      summary: 'M.2 2280 NVMe · PCIe 4.0 x4 · 1 TB · 最高顺序读取 7,450 MB/s · 无散热片版',
      detail: 'Samsung 990 PRO 1 TB，SKU MZ-V9P1T0B/AM。厂商数据表列 PCIe 4.0 x4、NVMe 2.0、M.2 2280、1 GB LPDDR4 DRAM，裸盘最大尺寸 80 × 22 × 2.3 mm；这是无散热片版本，带散热片版为单独产品。7,450 MB/s 顺序读取和 6,900 MB/s 顺序写入是 Samsung 指定测试配置下的最高值，不代表游戏加载、随机 I/O 或本机实际速度。目录的 readSpeedMb 沿用现有装机教学输入，不改变评分公式。',
      interface: 'M.2 NVMe', capacityGb: 1000, readSpeedMb: 7450, readSpeedBasis: 'manufacturer-sequential', pcieGeneration: 4,
      specSourceUrl: 'https://www.samsung.com/us/business/memory-storage/nvme-ssd/990-pro-pcie-4-0-nvme-ssd-1tb-sku-mz-v9p1t0b-am/',
      specCheckedAt: '2026-12-23',
    },
    {
      id: 'storage-seagate-barracuda-st2000dm008', category: 'storage', name: 'Seagate BarraCuda ST2000DM008',
      summary: '3.5 英寸 SATA HDD · 2 TB · 7200 RPM · 厂商最高持续顺序读取 220 MB/s',
      detail: 'Seagate BarraCuda 3.5-inch 型号 ST2000DM008。厂商数据表列 SATA 6 Gb/s、7200 RPM、256 MB 缓存、最高持续顺序读取（外圈）220 MB/s。此读数是厂商特定测试口径，不代表持续写入、随机 I/O 或游戏加载时间；机械盘寻道与随机访问特征也不能从该峰值读数推出。3.5 英寸台式机盘需机箱安装位、SATA 数据线和电源 SATA 供电。',
      interface: 'SATA', capacityGb: 2000, readSpeedMb: 220, readSpeedBasis: 'manufacturer-sequential',
      specSourceUrl: 'https://www.seagate.com/content/dam/seagate/en/content-fragments/products/datasheets/barracuda-3-5/3-5-barracudaDS2131-1-2302-AMER-en_US.pdf',
      specCheckedAt: '2026-12-22',
    },
    {
      id: 'storage-nvme-512', category: 'storage', name: 'NVMe SSD 512 GB',
      summary: 'M.2 NVMe · 512 GB · 约 3,000 MB/s',
      detail: '读写速度较快，但空间低于任务要求。', interface: 'M.2 NVMe', capacityGb: 512, readSpeedMb: 3000,
    },
    {
      id: 'storage-sata-1tb', category: 'storage', name: 'SATA SSD 1 TB',
      summary: 'SATA · 1 TB · 约 550 MB/s',
      detail: '容量足够，速度低于 NVMe 固态硬盘。', interface: 'SATA', capacityGb: 1000, readSpeedMb: 550,
    },
    {
      id: 'storage-nvme-1tb', category: 'storage', name: 'NVMe SSD 1 TB',
      summary: 'M.2 NVMe · 1 TB · 约 5,000 MB/s',
      detail: '满足容量目标，适合安装系统和常玩游戏。', interface: 'M.2 NVMe', capacityGb: 1000, readSpeedMb: 5000,
    },
    {
      id: 'storage-nvme-2tb', category: 'storage', name: 'NVMe SSD 2 TB',
      summary: 'M.2 NVMe · 2 TB · 约 5,000 MB/s',
      detail: '为大型素材库和多款游戏提供更充足空间。', interface: 'M.2 NVMe', capacityGb: 2000, readSpeedMb: 5000,
    },
  ] satisfies StoragePart[],
  cooler: [
    {
      id: 'cooler-stock', category: 'cooler', name: '随盒下压式散热器',
      summary: '支持 AM5 / LGA1700 · 95 W · 高 54 mm',
      detail: '兼容本任务的 65 W 处理器，不额外计价。', sockets: ['AM5', 'LGA1700'], capacityW: 95, heightMm: 54,
    },
    {
      id: 'cooler-tower', category: 'cooler', name: '单塔风冷散热器',
      summary: '支持 AM5 / LGA1700 · 180 W · 高 155 mm',
      detail: '散热余量更大，需要确认机箱限高。', sockets: ['AM5', 'LGA1700'], capacityW: 180, heightMm: 155,
    },
    {
      id: 'cooler-deepcool-ak400-r-ak400-bknnmn-g-1', category: 'cooler', name: 'DeepCool AK400 · R-AK400-BKNNMN-G-1',
      summary: '单塔 · AM5 / LGA1700 · 产品高 155 mm · 游戏散热估值 190 W',
      detail: '真实规格：四根热管、单个 120 mm 风扇，产品尺寸 127 × 97 × 155 mm；厂商列出 AM5 与 LGA1700，并说明使用随附金属安装支架完成多平台安装。190 W 是 PC WORLD 兼容教学模型值，不是厂商 TDP 或实测散热等级。装机还需核对机箱限高、内存与主板周边净空及对应扣具。',
      sockets: ['AM5', 'LGA1700'], capacityW: 190, heightMm: 155,
      specSourceUrl: 'https://deepcool.com/products/Cooling/cpuaircoolers/AK400-Performance-CPU-Cooler-1851-1700-AM5/2024/15222.shtml',
      specCheckedAt: '2026-12-22',
    },
    {
      id: 'cooler-deepcool-ak620-r-ak620-bknnmt-g', category: 'cooler', name: 'DeepCool AK620 · R-AK620-BKNNMT-G',
      summary: '双塔双风扇 · AM5 / LGA1700 · 产品高 160 mm · 游戏散热估值 245 W',
      detail: '真实规格：六根热管、两个 120 mm 风扇，产品尺寸 129 × 138 × 160 mm；厂商列出 AM5 与 LGA1700，并说明使用随附全金属安装支架。厂商给出的 RAM 高度空间为 43 mm，单风扇配置为 59 mm。245 W 是 PC WORLD 兼容教学模型值，不是厂商 TDP 或实测散热等级。双塔体积更大，需另核对机箱限高、内存高度、主板周边间距和随附扣具。',
      sockets: ['AM5', 'LGA1700'], capacityW: 245, heightMm: 160,
      specSourceUrl: 'https://global.deepcool.com/products/Cooling/cpuaircoolers/AK620-High-Performance-CPU-Cooler-1851-1700-AM5/2024/13067.shtml',
      specCheckedAt: '2026-12-22',
    },
    {
      id: 'cooler-noctua-nh-d14', category: 'cooler', name: 'Noctua NH-D14 · 双塔双风扇',
      summary: '已停产 · AM5 · 带风扇高 160 mm · 游戏散热估值 215 W',
      detail: '真实型号 NH-D14 已停产。Noctua 标称六根 6 mm 热管，含一只 140 mm 与一只 120 mm 风扇；带风扇尺寸约 140 × 158 × 160 mm，无风扇深度 130 mm，官方性能标记为 NSPR 161。NSPR 不是瓦数或 CPU TDP，不能据此换算散热能力。`capacityW: 215` 仅是 PC WORLD 现有装机模型的教学估值，用于既有散热余量公式，不代表厂商额定值、实测或可承受 CPU 功耗。Noctua 说明该型号自 2019 年起包含 AM4/AM5 安装件；更早库存可能需核对 NM-AM4/5 扣具。LGA1700 需另购与 83 mm 安装孔距匹配的 NM-i17xx-MP83 升级套件，当前目录没有配件选择字段，因此不将 LGA1700 加入自动兼容插座。此目录记录按 AM5 安装件版本教学。160 mm 只参与现有机箱限高检查；内存、主板散热片、显卡干涉、旧款配件包和具体主板净空仍需逐台核实。照片纹理观察样件不是安装几何或尺寸测量依据。',
      sockets: ['AM5'], capacityW: 215, heightMm: 160,
      specSourceUrl: 'https://www.noctua.at/en/products/nh-d14/specifications',
      specCheckedAt: '2026-12-23',
    },
  ] satisfies CoolerPart[],
  psu: [
    {
      id: 'psu-450', category: 'psu', name: '450 W 电源',
      summary: '额定 450 W · 固定线材 · 8-pin 显卡供电', detail: '适合低功耗入门配置；固定线材不可拆换。', wattageW: 450, connectors: ['8-pin'], cableFamily: 'pcw-fixed-450', modular: false,
    },
    {
      id: 'psu-650', category: 'psu', name: '650 W 电源',
      summary: '额定 650 W · 模块化线材 · 8-pin / 12VHPWR', detail: '为主流独立显卡留出供电余量；模块化线材必须使用本型号线材家族，不能因插头相似而跨电源混用。', wattageW: 650, connectors: ['8-pin', '12VHPWR'], cableFamily: 'pcw-modular-650-v1', modular: true,
    },
    {
      id: 'psu-sfx-650', category: 'psu', name: '650 W SFX 电源',
      summary: '额定 650 W · SFX · 模块化线材 · 8-pin / 12VHPWR', detail: '虚构的教学型号。SFX 是更小的电源外形规格，不能仅凭额定功率判断能否装入机箱；本型号线束家族独立，不能与其他模块化电源混用。', wattageW: 650, connectors: ['8-pin', '12VHPWR'], cableFamily: 'pcw-sfx-modular-650-v1', modular: true, formFactor: 'SFX',
    },
    {
      id: 'psu-corsair-cv650-cp9020236', category: 'psu', name: 'CORSAIR CV650 · CP-9020236-NA',
      summary: '650 W · 80 PLUS Bronze · 固定线材 · ATX',
      detail: '厂商型号 CP-9020236-NA。650 W 连续额定输出，80 PLUS Bronze，非模组固定线材，ATX 外形；官网标注机身长度 125 mm、ATX12V v2.31，+12 V 输出为 52 A / 624 W。原配 PCIe 线为 1 根线缆、带 2 个 6+2-pin 插头。目录的 8-pin 仅表示接口类别，现有规则不逐头验证；此固定线束不可拆换或与其他电源混用。',
      wattageW: 650, connectors: ['8-pin'], cableFamily: 'corsair-cv650-cp9020236-na', modular: false, formFactor: 'ATX',
      specSourceUrl: 'https://www.corsair.com/us/en/p/psu/cp-9020236-na/cv-series-cv650-650-watt-80-plus-bronze-certified-psu-cp-9020236-na',
      specCheckedAt: '2026-12-22',
    },
    {
      id: 'psu-corsair-rm750x-2021-cp9020199', category: 'psu', name: 'CORSAIR RM750x 2021 · CP-9020199-NA',
      summary: '750 W · 80 PLUS Gold · 全模组 · ATX12V 2.4',
      detail: '厂商型号 CP-9020199-NA。750 W 连续额定输出，80 PLUS Gold，全模组 Type 4 线材，ATX 外形。机身 160 × 150 × 86 mm，ATX12V v2.4 / EPS12V v2.92；2021 系列指南列出 2 根 PCIe 6+2-pin 线缆及 2 根 CPU/EPS 4+4-pin 线缆。模块化线材只与指定电源型号/线材家族配套，不能按插头外观混用。',
      wattageW: 750, connectors: ['8-pin'], cableFamily: 'corsair-rm750x-2021-cp9020199-na', modular: true, formFactor: 'ATX',
      specSourceUrl: 'https://www.corsair.com/us/en/p/psu/cp-9020199-na/rmx-series-rm750x-750-watt-80-plus-gold-fully-modular-atx-psu-cp-9020199-na',
      specCheckedAt: '2026-12-22',
    },
    {
      id: 'psu-corsair-rm850x-2021-cp9020200-na', category: 'psu', name: 'CORSAIR RM850x 2021 · CP-9020200-NA',
      summary: '850 W · 80 PLUS Gold · 全模组 Type 4 · ATX · 160 mm 长',
      detail: '真实零售型号 CP-9020200-NA（RM850x 2021）。Corsair 官方资料列出 850 W、ATX 外形、全模组 Type 4 线材，机身 160 × 150 × 86 mm；2021 快速指南列出 3 根 CPU/EPS 4+4-pin 线缆和 2 根 PCIe 6+2-pin 线缆（PCIe 线缆各带分支插头）。目录 connectors 仅表示接口类别，评分模型不逐头检查插头或线缆连接。Type 4 不能据“同品牌/插头外观相同”推断任意 PSU 线束都兼容，必须采用明确匹配的线材家族。既有计算仍按教学负载估算，不把认证等级当性能或稳定性测量。主装配外观是 RM850x 后板结构参考 V2，其项目包络长 140 mm，与实物 160 mm 不同，不参与机箱净空或兼容判断。',
      wattageW: 850, connectors: ['8-pin'], cableFamily: 'corsair-rm850x-2021-cp9020200-na', modular: true, formFactor: 'ATX',
      specSourceUrl: 'https://www.corsair.com/us/en/p/psu/cp-9020200-na/rmx-series-rm850x-850-watt-80-plus-gold-fully-modular-atx-psu-cp-9020200-na',
      specCheckedAt: '2026-12-23',
    },
    {
      id: 'psu-seasonic-focus-plus-gold-750-ssr750fx', category: 'psu', name: 'Seasonic FOCUS Plus Gold 750 · SSR-750FX（旧版）',
      summary: '750 W · 80 PLUS Gold · 全模组 · ATX',
      detail: 'Seasonic FOCUS Plus Gold 750，型号 SSR-750FX（旧版 ATX 12V；部分后续渠道名称作 FOCUS GX-750，不应与现行 ATX 3.1 版混同）。Seasonic 系列规格列出 4 个 PCIe 6+2-pin 端头、分属 2 根线缆；目录的 8-pin 仅表示接口类别，规则不逐个核验端头和接线。全模组线材必须属于该电源匹配的 Seasonic 线材家族。此 SKU 不以 12V-2×6 或 12VHPWR 表示，也不套用新款 ATX 3.1 接口清单。80 PLUS Gold 是认证标识，不是游戏评分。',
      wattageW: 750, connectors: ['8-pin'], cableFamily: 'seasonic-focus-plus-gold-750-ssr750fx', modular: true, formFactor: 'ATX',
      specSourceUrl: 'https://seasonic.com/wp-content/uploads/2024/04/FOCUS-GX-FX.pdf',
      specCheckedAt: '2026-12-22',
    },
  ] satisfies PsuPart[],
  case: [
    {
      id: 'case-compact', category: 'case', name: '紧凑型 mATX 机箱',
      summary: '支持 Mini-ITX / mATX · 显卡限长 255 mm · 散热器限高 155 mm · 最多 3 个 120 mm 风扇',
      detail: '占地较小，长显卡可能无法安装；最多提供 3 个 120 mm 风扇位，不支持 140 mm 风扇。', formFactors: ['Mini-ITX', 'mATX'], volumeLiters: 28, gpuClearanceMm: 255, coolerClearanceMm: 155, supportedFanSizesMm: [120], fanMounts120mm: 3, fanMounts140mm: 0,
    },
    {
      id: 'case-mid-tower', category: 'case', name: '中塔机箱',
      summary: '支持 Mini-ITX / mATX / ATX · 显卡限长 330 mm · 散热器限高 170 mm · 最多 6 个 120 mm / 4 个 140 mm 风扇',
      detail: '为扩展卡、塔式散热器和多风扇风道留出更大安装空间。', formFactors: ['Mini-ITX', 'mATX', 'ATX'], volumeLiters: 42, gpuClearanceMm: 330, coolerClearanceMm: 170, supportedFanSizesMm: [120, 140], fanMounts120mm: 6, fanMounts140mm: 4,
    },
    {
      id: 'case-sff-12l', category: 'case', name: '12 L SFF 迷你机箱',
      summary: '12 L · Mini-ITX · SFX 电源 · 显卡限长 205 mm · 散热器限高 65 mm',
      detail: '虚构的教学机箱规格。小体积换来更严格的显卡长度、散热器高度与电源外形限制；每项都要独立核对，Mini-ITX 主板也不代表所有小机箱都兼容。', formFactors: ['Mini-ITX'], psuFormFactors: ['SFX'], volumeLiters: 12, gpuClearanceMm: 205, coolerClearanceMm: 65, supportedFanSizesMm: [120], fanMounts120mm: 2, fanMounts140mm: 0,
    },
    {
      id: 'case-corsair-4000d-airflow-cc9011200ww', category: 'case', name: 'CORSAIR 4000D AIRFLOW · CC-9011200-WW',
      summary: 'ATX 中塔 · ATX 电源最长 220 mm · 显卡限长 360 mm · 散热器限高 170 mm',
      detail: '真实型号 CORSAIR 4000D AIRFLOW，外廓 453 × 230 × 466 mm，支持 ATX / Micro-ATX / Mini-ITX 主板、ATX 电源；厂商标注显卡最长 360 mm、CPU 散热器最高 170 mm、电源最长 220 mm。风扇安装位为前置 3 × 120 或 2 × 140 mm、顶部 2 × 120 或 2 × 140 mm、后置 1 × 120 mm。前置散热排、风扇厚度和 PSU 线束空间会改变实际可用净空；顶部安装空间还受内存高度影响。目录字段只表达机箱基线限制，不计算组合安装后的净空。',
      formFactors: ['Mini-ITX', 'mATX', 'ATX'], psuFormFactors: ['ATX'], gpuClearanceMm: 360, coolerClearanceMm: 170, supportedFanSizesMm: [120, 140], fanMounts120mm: 6, fanMounts140mm: 4,
      specSourceUrl: 'https://www.corsair.com/us/en/p/pc-case/cc-9011200-ww/4000d-airflow-tempered-glass-mid-tower-atx-case-cc-9011200-ww', specCheckedAt: '2026-12-22',
    },
    {
      id: 'case-fractal-north-tg-fd-c-nor1c-01', category: 'case', name: 'Fractal Design North TG · FD-C-NOR1C-01',
      summary: 'ATX 木质前面板中塔 · ATX 电源 · 1 托架时最长 255 mm · 显卡限长 355 mm',
      detail: '真实型号 Fractal Design North Tempered Glass，SKU FD-C-NOR1C-01，外廓 447 × 215 × 469 mm，支持 ATX / Micro-ATX / Mini-ITX 主板及 ATX 电源。显卡最长 355 mm（前置风扇配置），若安装 360 mm 前置散热排则最长 300 mm；CPU 散热器最高 170 mm。电源长度按硬盘托架位置变化，使用一个托架时最长 255 mm，两个托架时最长 155 mm。TG 版本风扇位为前 3 × 120 或 2 × 140 mm、顶部 2 × 120/140 mm、后 1 × 120 mm；侧置风扇支架只适用于 Mesh 版本，因此没有计入此项。以上为按指定风扇/托架条件的机箱规格，实际显卡、散热器与线材仍需核对。',
      formFactors: ['Mini-ITX', 'mATX', 'ATX'], psuFormFactors: ['ATX'], volumeLiters: 42, gpuClearanceMm: 355, coolerClearanceMm: 170, supportedFanSizesMm: [120, 140], fanMounts120mm: 6, fanMounts140mm: 4,
      specSourceUrl: 'https://www.fractal-design.com/products/cases/north-series/north/north-charcoal-black/', specCheckedAt: '2026-12-22',
    },
  ] satisfies CasePart[],
  operatingSystem: [
    { id: 'os-training-64', category: 'operatingSystem', name: 'PC WORLD 64 位训练系统', summary: '64 位 · 教学可用内存上限 128 GB', detail: '可使用本挑战要求的内存空间；此处上限是简化的教学模型。', architecture: '64-bit', maxUsableMemoryGb: 128 },
    { id: 'os-training-32', category: 'operatingSystem', name: 'PC WORLD 32 位旧系统', summary: '32 位 · 教学可用内存上限约 4 GB', detail: '旧式 32 位客户端可受地址空间限制；内存条仍已安装，但超出部分不能直接供系统使用。此处为简化教学模型。', architecture: '32-bit', maxUsableMemoryGb: 4 },
  ] satisfies OperatingSystemPart[],
} satisfies Record<HardwareCategory, HardwarePart[]>;

export const secondaryStorageCatalog: SecondaryStoragePart[] = hardwareCatalog.storage.map((part) => ({
  ...part,
  category: 'secondaryStorage',
}));

export const networkAdapterCatalog: NetworkAdapterPart[] = [
  { id: 'network-adapter-tp-link-tx201', category: 'networkAdapter', name: 'TP-Link TX201 · 2.5G PCIe 网卡',
    summary: '2.5GBASE-T · PCIe 2.1 ×1 · RJ45 · 教学吞吐 2,200 Mbps',
    detail: '真实型号 TP-Link TX201。厂商规格列 2.5GBASE-T / 1000BASE-T / 100BASE-TX，自适应协商，接口为 PCI Express 2.1 ×1 与单个 RJ45 端口。2,500 Mbps 是链路协商标称上限，需交换机/路由器、网线与对端也支持 2.5GbE。`usableThroughputMbps=2200` 与 `baseLatencyMs=3` 是 PC WORLD 确定性教学模型参数，不是 TP-Link 标称值或实测吞吐/延迟。',
    interface: '2.5GbE', nominalLinkMbps: 2500, usableThroughputMbps: 2200, baseLatencyMs: 3, antennaPorts: 0,
    specSourceUrl: 'https://www.tp-link.com/us/home-networking/pci-adapter/tx201/v1/', specCheckedAt: '2026-12-22' },
  { id: 'network-adapter-tp-link-archer-txe75e', category: 'networkAdapter', name: 'TP-Link Archer TXE75E · Wi-Fi 6E PCIe 网卡',
    summary: '三频 Wi-Fi 6E · 每频段最高 2402 / 2402 / 574 Mbps · 双天线',
    detail: '真实型号 TP-Link Archer TXE75E。厂商列 6 GHz 最高 2402 Mbps、5 GHz 最高 2402 Mbps、2.4 GHz 最高 574 Mbps，采用两个外置高增益天线及磁吸底座；数字是不同频段的 PHY 链路上限，不应相加当成单连接吞吐。6 GHz 需要兼容 AP/路由器与当地允许的频段支持。`nominalLinkMbps=2402` 仅代表一个频段的最高标称速率。`usableThroughputMbps=1200` 和 `baseLatencyMs=12` 是确定性无线教学模型参数，不是厂商承诺或实测数据，实际受信道、距离、障碍、干扰和 AP 限制。',
    interface: 'Wi-Fi 6E', nominalLinkMbps: 2402, usableThroughputMbps: 1200, baseLatencyMs: 12, antennaPorts: 2,
    specSourceUrl: 'https://www.tp-link.com/us/home-networking/pci-adapter/archer-txe75e/', specCheckedAt: '2026-12-22' },
  { id: 'network-adapter-1gbe', category: 'networkAdapter', name: '千兆有线网卡', summary: '1GbE · 稳态教学吞吐 940 Mbps · 基础延迟 5 ms', detail: '虚构训练部件。标称 1 Gbps 是链路速率，协议开销后本关模型的可用吞吐为 940 Mbps，低于 1,200 Mbps 战术回传目标。教学数据不代表实机测量。', interface: '1GbE', nominalLinkMbps: 1000, usableThroughputMbps: 940, baseLatencyMs: 5, antennaPorts: 0 },
  { id: 'network-adapter-25gbe', category: 'networkAdapter', name: '2.5G 有线网卡', summary: '2.5GbE · 稳态教学吞吐 2,350 Mbps · 基础延迟 4 ms', detail: '虚构训练部件。以有线链路提供更高吞吐并避开无线信号衰减；最终仍取决于交换机、网线与对端能力，本关只比较固定教学值。', interface: '2.5GbE', nominalLinkMbps: 2500, usableThroughputMbps: 2350, baseLatencyMs: 4, antennaPorts: 0 },
  { id: 'network-adapter-wifi6e', category: 'networkAdapter', name: 'Wi-Fi 6E 双天线网卡', summary: '标称链路 2,400 Mbps · 两个天线接口 · 可用吞吐受信号影响', detail: '虚构训练部件。标称链路速率不等于应用可用吞吐；本关还会根据已连接天线计算简化信号质量、延迟和丢包趋势。实际无线性能受距离、墙体、频段、信道和路由器影响。', interface: 'Wi-Fi 6E', nominalLinkMbps: 2400, usableThroughputMbps: 1600, baseLatencyMs: 8, antennaPorts: 2 },
];

export const networkAntennaCatalog: NetworkAntennaPart[] = [
  { id: 'network-antenna-none', category: 'networkAntenna', name: '天线未连接', summary: '0 / 2 根 · 无线信号弱', detail: 'Wi-Fi 网卡能被系统识别，不代表无线链路质量良好；本关将未连接天线设为低信号教学状态。', connectedAntennas: 0, modeledSignalQualityPercent: 30 },
  { id: 'network-antenna-single', category: 'networkAntenna', name: '单根 Wi-Fi 天线', summary: '1 / 2 根 · 信号中等', detail: '只连接一根天线会降低本关的信号质量与可用吞吐；天线数量本身不能代替对频段、摆位和环境的检查。', connectedAntennas: 1, modeledSignalQualityPercent: 72 },
  { id: 'network-antenna-dual', category: 'networkAntenna', name: '双天线底座', summary: '2 / 2 根 · 信号完整', detail: '将两根天线连接到对应接口并展开摆放。固定训练模型会提升信号质量；真实效果依赖无线环境，不保证现实网络达到同一数值。', connectedAntennas: 2, modeledSignalQualityPercent: 100 },
];

export const laptopHardwareCatalog: Record<LaptopCategory, LaptopHardwarePart[]> = {
  laptopPlatform: [
    { id: 'laptop-gaming-16', category: 'laptopPlatform', name: '霜刃 16 教学游戏本', summary: 'CPU 3 级 · GPU 3 级 · 8 GB 显存 · DDR5 双 SO-DIMM · 游戏负载 65 W', detail: '虚构教学型号。支持双通道 DDR5 SO-DIMM；游戏负载下使用电池会限制性能，满载适配器需求为 180 W。', cpuTier: 3, gpuTier: 3, memoryGeneration: 'DDR5', memoryForm: 'SO-DIMM', memoryChannels: 2, memorySlots: 2, maxMemoryGb: 64, vramGb: 8, storageInterfaces: ['M.2 NVMe'], batteryFamily: 'GAMING-6S', adapterConnector: 'Barrel-20V', minimumAdapterW: 180, systemPowerW: 160, mobileWorkloadPowerW: 65, coolingCapacityW: 190 },
    { id: 'laptop-office-14', category: 'laptopPlatform', name: '云杉 14 教学轻薄本', summary: 'CPU 2 级 · 集显 1 级 · 2 GB 共享显存 · LPDDR5 板载', detail: '虚构教学型号。内存焊接在主板上，不可更换；低功耗但图形性能和散热能力不足以完成本局高画质任务。', cpuTier: 2, gpuTier: 1, memoryGeneration: 'LPDDR5', memoryForm: 'LPDDR5-soldered', memoryChannels: 2, memorySlots: 0, maxMemoryGb: 16, vramGb: 2, storageInterfaces: ['M.2 NVMe'], batteryFamily: 'OFFICE-4S', adapterConnector: 'USB-C-PD-20V', minimumAdapterW: 90, systemPowerW: 65, mobileWorkloadPowerW: 20, coolingCapacityW: 75 },
    { id: 'laptop-creator-16', category: 'laptopPlatform', name: '远航 16 教学创作本', summary: 'CPU 3 级 · GPU 2 级 · 6 GB 显存 · LPDDR5 板载', detail: '虚构教学型号。32 GB LPDDR5 焊接内存不可升级；支持 USB-C PD 100 W 供电。', cpuTier: 3, gpuTier: 2, memoryGeneration: 'LPDDR5', memoryForm: 'LPDDR5-soldered', memoryChannels: 2, memorySlots: 0, maxMemoryGb: 32, vramGb: 6, storageInterfaces: ['M.2 NVMe', 'SATA'], batteryFamily: 'CREATOR-4S', adapterConnector: 'USB-C-PD-20V', minimumAdapterW: 100, systemPowerW: 100, mobileWorkloadPowerW: 45, coolingCapacityW: 115 },
  ],
  laptopMemory: [
    { id: 'laptop-memory-ddr5-8', category: 'laptopMemory', name: 'DDR5 SO-DIMM 8 GB 单条', summary: 'DDR5 SO-DIMM · 8 GB · 单条', detail: '安装在笔记本小型内存插槽中；容量低于本局要求且只启用一个通道。', generation: 'DDR5', form: 'SO-DIMM', capacityGb: 8, sticks: 1 },
    { id: 'laptop-memory-ddr5-16', category: 'laptopMemory', name: 'DDR5 SO-DIMM 16 GB 套装', summary: 'DDR5 SO-DIMM · 2 × 8 GB · 双通道', detail: '适配霜刃 16 的两个 SO-DIMM 插槽，满足本局内存底线。', generation: 'DDR5', form: 'SO-DIMM', capacityGb: 16, sticks: 2 },
    { id: 'laptop-memory-ddr5-32', category: 'laptopMemory', name: 'DDR5 SO-DIMM 32 GB 套装', summary: 'DDR5 SO-DIMM · 2 × 16 GB · 双通道', detail: '兼容霜刃 16，给大型游戏与后台程序留出空间。', generation: 'DDR5', form: 'SO-DIMM', capacityGb: 32, sticks: 2 },
    { id: 'laptop-memory-lpddr5-16', category: 'laptopMemory', name: 'LPDDR5 16 GB 板载内存', summary: 'LPDDR5 · 板载 · 不可拆换', detail: '只适用于内存焊接在主板上的机型，不能插入 SO-DIMM 插槽。', generation: 'LPDDR5', form: 'LPDDR5-soldered', capacityGb: 16, sticks: 2 },
    { id: 'laptop-memory-lpddr5-32', category: 'laptopMemory', name: 'LPDDR5 32 GB 板载内存', summary: 'LPDDR5 · 板载 · 不可拆换', detail: '适用于远航 16 的板载内存布局，不适配 SO-DIMM 插槽。', generation: 'LPDDR5', form: 'LPDDR5-soldered', capacityGb: 32, sticks: 2 },
  ],
  battery: [
    { id: 'battery-gaming-80-new', category: 'battery', name: 'GAMING-6S 80 Wh 新电池', summary: '80 Wh · 健康度 95% · 最大放电 120 W · 120 次循环', detail: '与霜刃 16 的电压家族匹配，健康度与放电能力可以支撑本局移动游戏负载。', family: 'GAMING-6S', capacityWh: 80, healthPercent: 95, maxDischargeW: 120, cycleCount: 120 },
    { id: 'battery-gaming-80-worn', category: 'battery', name: 'GAMING-6S 老化电池', summary: '80 Wh 标称 · 健康度 62% · 最大放电 48 W · 920 次循环', detail: '电芯仍能识别，但容量衰减且放电能力不足；高负载时可能掉电或触发降频。', family: 'GAMING-6S', capacityWh: 80, healthPercent: 62, maxDischargeW: 48, cycleCount: 920 },
    { id: 'battery-office-56', category: 'battery', name: 'OFFICE-4S 56 Wh 电池', summary: '56 Wh · 健康度 92% · 最大放电 60 W · 260 次循环', detail: '属于轻薄本电池家族，与霜刃 16 的电压布局不兼容。', family: 'OFFICE-4S', capacityWh: 56, healthPercent: 92, maxDischargeW: 60, cycleCount: 260 },
    { id: 'battery-creator-72', category: 'battery', name: 'CREATOR-4S 72 Wh 电池', summary: '72 Wh · 健康度 90% · 最大放电 90 W · 240 次循环', detail: '适配远航 16 教学创作本；不可跨电压家族替换。', family: 'CREATOR-4S', capacityWh: 72, healthPercent: 90, maxDischargeW: 90, cycleCount: 240 },
  ],
  adapter: [
    { id: 'adapter-gaming-180', category: 'adapter', name: '180 W Barrel-20V 原装适配器', summary: 'Barrel-20V · 180 W', detail: '接口和功率都满足霜刃 16 的持续负载需求。', connector: 'Barrel-20V', wattageW: 180 },
    { id: 'adapter-usbc-100', category: 'adapter', name: '100 W USB-C PD 适配器', summary: 'USB-C PD 20V · 100 W', detail: 'USB-C PD 协议本身可正确协商，但霜刃 16 需要 Barrel-20V 且满载至少 180 W。', connector: 'USB-C-PD-20V', wattageW: 100 },
    { id: 'adapter-gaming-120', category: 'adapter', name: '120 W Barrel-20V 适配器', summary: 'Barrel-20V · 120 W', detail: '接口匹配，但低于霜刃 16 的满载供电要求。', connector: 'Barrel-20V', wattageW: 120 },
    { id: 'adapter-creator-100', category: 'adapter', name: '100 W USB-C PD 创作适配器', summary: 'USB-C PD 20V · 100 W', detail: '适配远航 16 教学创作本。', connector: 'USB-C-PD-20V', wattageW: 100 },
    { id: 'adapter-office-90', category: 'adapter', name: '90 W USB-C PD 轻薄本适配器', summary: 'USB-C PD 20V · 90 W', detail: '适配云杉 14 教学轻薄本。', connector: 'USB-C-PD-20V', wattageW: 90 },
  ],
};

export const batteryManagementRepairCatalog: BatteryManagementPart[] = [
  { id: 'bms-gaming-6s-calibrated', category: 'batteryManagement', name: 'GAMING-6S 校准 BMS 控制子板', summary: '适配 GAMING-6S · 放电许可 100% · 温度与过流保护有效', detail: 'PC WORLD 虚构教学备件。控制子板须与训练电池包电压家族匹配；装入后以同一离电负载复测。禁止短接保护回路。', compatibleBatteryFamily: 'GAMING-6S', dischargePermissionPercent: 100 },
  { id: 'bms-office-4s-calibrated', category: 'batteryManagement', name: 'OFFICE-4S 轻薄本 BMS 控制子板', summary: '适配 OFFICE-4S · 放电许可 100%', detail: 'PC WORLD 虚构教学备件。电压家族与 GAMING-6S 训练电池包不同，不能互换。', compatibleBatteryFamily: 'OFFICE-4S', dischargePermissionPercent: 100 },
];

export const waterPumpRepairCatalog: WaterPumpServicePart[] = [
  { id: 'aio-240-pump-12v-pwm', category: 'waterPump', name: 'AIO-240 12 V PWM 独立泵头', summary: '240 mm 一体式水冷 · 12 V · 4-pin PWM · 3000 RPM', detail: 'PC WORLD 虚构教学备件。泵头尺寸、供电和控制接口匹配本案独立式 240 mm 一体水冷训练回路；安装后按训练流程排气，并用相同持续负载检查流量与温度。', loopFormat: 'AIO-240mm', ratedVoltageV: 12, connector: '4-pin PWM', ratedRpm: 3000, coolantFlowPercent: 100 },
  { id: 'custom-loop-ddc-pump-24v', category: 'waterPump', name: 'DDC-24 V 分体水冷泵', summary: '分体式水冷 · 24 V · 独立控制插头', detail: 'PC WORLD 虚构教学备件。此泵用于带独立水箱的分体回路，供电电压和泵体/管路接口都与 240 mm 一体式训练组件不匹配。', loopFormat: 'custom-loop', ratedVoltageV: 24, connector: '2-pin DC + reservoir fitting', ratedRpm: 4500, coolantFlowPercent: 100 },
];

export const miniPcFanRepairCatalog: MiniPcFanServicePart[] = [
  { id: 'mini-pc-blower-45mm-5v-pwm', category: 'miniPcFan', name: '45 mm · 5 V 低矮鼓风机', summary: '45 × 45 mm · 5 V · 4-pin 微型 PWM · 100% 教学健康度', detail: 'PC WORLD 虚构训练备件，匹配本案 12 L 迷你主机的低矮导风罩。安装前核对风机标签、电压、插座针脚和导风罩方向；数字仅用于教学模拟。', shroudSizeMm: 45, ratedVoltageV: 5, connector: '4-pin micro PWM', fanHealthPercent: 100 },
  { id: 'mini-pc-blower-60mm-12v', category: 'miniPcFan', name: '60 mm · 12 V 鼓风机', summary: '60 × 60 mm · 12 V · 4-pin PWM · 尺寸与电压不匹配', detail: '外形接近但超过训练导风罩空间，额定电压也不同。不可通过转接线强行安装。', shroudSizeMm: 60, ratedVoltageV: 12, connector: '4-pin PWM', fanHealthPercent: 100 },
  { id: 'desktop-fan-120mm-12v', category: 'miniPcFan', name: '120 mm · 12 V 桌面机箱风扇', summary: '120 × 120 mm · 12 V · 4-pin PWM · 无法装入迷你机导风罩', detail: '标准桌面机箱风扇在尺寸、安装孔位、电压和风道形式上均不适用于本案微型风机位。', shroudSizeMm: 120, ratedVoltageV: 12, connector: '4-pin PWM', fanHealthPercent: 100 },
];

export function getClinicReplacementParts(category: ClinicReplacementCategory) {
  if (category === 'batteryManagement') return batteryManagementRepairCatalog;
  if (category === 'waterPump') return waterPumpRepairCatalog;
  if (category === 'miniPcFan') return miniPcFanRepairCatalog;
  return getBuildParts(category);
}

export const caseCoolingCatalog: CaseCoolingPart[] = [
  {
    id: 'case-fan-noctua-nf-a12x25-pwm', category: 'caseCooling', name: 'Noctua NF-A12x25 PWM 单风扇',
    summary: '1 × 120 mm · 厂商最大风量 60.09 CFM · 4-pin PWM',
    detail: '真实单风扇型号 NF-A12x25 PWM（不是双风扇或散热器套装）。Noctua 标称最大风量 102.1 m³/h / 60.09 CFM，最高 2000 rpm，最大噪声 22.6 dB(A)，最大静压 2.34 mm H₂O，4-pin PWM。目录 airflowCfm 是厂商最大规格，不代表装入任意机箱后的实际风量；噪声/静压仅作规格认知，未进入本局评分。',
    fanSizeMm: 120, fanCount: 1, airflowCfm: 60.09, connector: '4-pin PWM',
    specSourceUrl: 'https://www.noctua.at/en/products/nf-a12x25-pwm/specifications', specCheckedAt: '2026-12-22',
  },
  {
    id: 'case-fan-arctic-p12-pwm-pst', category: 'caseCooling', name: 'ARCTIC P12 PWM PST 单风扇',
    summary: '1 × 120 mm · 厂商最大风量 56.30 CFM · 4-pin PWM PST',
    detail: '真实单风扇型号 P12 PWM PST（不是三风扇装）。ARCTIC 标称最大风量 95.70 m³/h / 56.30 CFM，转速 200–1800 rpm，最大静压 2.20 mm H₂O、噪声 0.3 Sone；4-pin PWM 输入另带 PST 4-pin 输出插座，可串接兼容风扇。目录 connector 只表示 PWM 类别，不模拟串接电流预算或主板针脚负载。最大风量是厂商规格，不等于实际机箱风量，也不能单独用于同一风道的实际性能结论。',
    fanSizeMm: 120, fanCount: 1, airflowCfm: 56.30, connector: '4-pin PWM',
    specSourceUrl: 'https://www.arctic.de/en/P12-PWM-PST/ACFAN00120A', specCheckedAt: '2026-12-22',
  },
  {
    id: 'case-fans-120-2pack', category: 'caseCooling', name: '120 mm 双风扇基础套件',
    summary: '2 × 120 mm · 额定合计 76 CFM · 3-pin DC',
    detail: '适合入门机箱的前进后出基础风道。额定 CFM 是自由空气规格的简化总值；本局把它作为教学参数，不等同实际机箱风量。',
    fanSizeMm: 120, fanCount: 2, airflowCfm: 76, connector: '3-pin DC',
  },
  {
    id: 'case-fans-120-3pack-pwm', category: 'caseCooling', name: '120 mm 三风扇 PWM 套件',
    summary: '3 × 120 mm · 额定合计 132 CFM · 4-pin PWM',
    detail: '可按任务设置风扇转速；较高风量有助于机箱内部热空气排出，但风量、噪声和灰尘需要权衡。实际效果取决于滤网、阻力、布局和风扇曲线。',
    fanSizeMm: 120, fanCount: 3, airflowCfm: 132, connector: '4-pin PWM',
  },
  {
    id: 'case-fans-140-2pack-pwm', category: 'caseCooling', name: '140 mm 双风扇静音套件',
    summary: '2 × 140 mm · 额定合计 116 CFM · 4-pin PWM',
    detail: '较大的风扇可在较低转速下提供训练用额定风量；安装前仍要核对机箱对应位置是否支持 140 mm。',
    fanSizeMm: 140, fanCount: 2, airflowCfm: 116, connector: '4-pin PWM',
  },
  {
    id: 'case-fans-140-3pack-pwm', category: 'caseCooling', name: '140 mm 三风扇高风量套件',
    summary: '3 × 140 mm · 额定合计 174 CFM · 4-pin PWM',
    detail: '适合支持多个 140 mm 安装位的中塔机箱；更高训练风量会提高本挑战的持续散热余量评分。',
    fanSizeMm: 140, fanCount: 3, airflowCfm: 174, connector: '4-pin PWM',
  },
];

export const powerCablingCatalog: PowerCablingPart[] = [
  {
    id: 'power-cables-corsair-cv650-cp9020236', category: 'powerCabling', name: 'CORSAIR CV650 CP-9020236 原配固定线束',
    summary: '固定线材 · PCIe 6+2-pin 原配线缆 × 1 · 不可拆换',
    detail: '按 Corsair 型号资料记录原配线束类别：ATX 24-pin、CPU/EPS 4+4-pin，以及 1 根 PCIe 6+2-pin 线缆（该线缆带两个 6+2-pin 插头）。线束固定连接于该电源，不可移植。插头数量写在说明里，既有练习模型只比较线束数和接口类别，不逐个验证插头是否已连接。',
    compatiblePsuCableFamilies: ['corsair-cv650-cp9020236-na'], atx24PinConnected: true, cpuEpsConnector: 'EPS-8-pin', gpuConnectors: ['8-pin'], dedicatedGpuCables: 1, contactIntegrityPercent: 100,
  },
  {
    id: 'power-cables-corsair-rm750x-2021-cp9020199', category: 'powerCabling', name: 'CORSAIR RM750x 2021 CP-9020199 原配模组线束',
    summary: 'Type 4 模组线材 · PCIe 6+2-pin 专用线 × 2',
    detail: '按 Corsair 2021 系列指南记录：ATX 24-pin、CPU/EPS 4+4-pin、2 根 PCIe 6+2-pin 线缆。仅作为 CP-9020199 线材家族的教学目录项；模块化 PSU 端针脚不保证跨型号相同，不得拿其他电源的线替代。既有模拟不核验插头逐个连接状态。',
    compatiblePsuCableFamilies: ['corsair-rm750x-2021-cp9020199-na'], atx24PinConnected: true, cpuEpsConnector: 'EPS-8-pin', gpuConnectors: ['8-pin'], dedicatedGpuCables: 2, contactIntegrityPercent: 100,
  },
  {
    id: 'power-cables-corsair-rm850x-2021-cp9020200', category: 'powerCabling', name: 'CORSAIR RM850x 2021 CP-9020200 原配模组线束',
    summary: 'Type 4 模组线材 · PCIe 6+2-pin 专用线 × 2',
    detail: '按 Corsair RMx 2021 官方快速指南为 CP-9020200-NA 记录：ATX 24-pin、CPU/EPS 4+4-pin 线缆及 2 根 PCIe 6+2-pin 线缆（每根 PCIe 线带分支插头）。该目录项仅匹配 RM850x 2021 Type 4 家族；不代表每个分支插头已接入 GPU，也不逐头验证。请按具体显卡与 PSU 指南连接，不将分支双头误解为两根独立线缆。',
    compatiblePsuCableFamilies: ['corsair-rm850x-2021-cp9020200-na'], atx24PinConnected: true, cpuEpsConnector: 'EPS-8-pin', gpuConnectors: ['8-pin'], dedicatedGpuCables: 2, contactIntegrityPercent: 100,
  },
  {
    id: 'power-cables-seasonic-focus-plus-gold-750-ssr750fx', category: 'powerCabling', name: 'Seasonic FOCUS Plus Gold 750 SSR-750FX 原配模组线束',
    summary: '全模组 · PCIe 6+2-pin × 4 端头 · 2 根线缆',
    detail: '限定 FOCUS Plus Gold 750 SSR-750FX 旧款的 PCIe 线束：Seasonic 系列规格表列出 4 个 PCIe 6+2-pin 端头、2 根线缆。只兼容与该电源匹配的线材家族，不代表每个端头已连接；现有规则只检查接口类别与线束目录项，不检查逐头接线。不可将新款 ATX 3.x 的 12V-2×6 线缆清单套用到本 SKU。',
    compatiblePsuCableFamilies: ['seasonic-focus-plus-gold-750-ssr750fx'], atx24PinConnected: true, cpuEpsConnector: 'EPS-8-pin', gpuConnectors: ['8-pin'], dedicatedGpuCables: 2, contactIntegrityPercent: 100,
  },
  {
    id: 'power-cables-650-complete', category: 'powerCabling', name: '650 W 原配完整线束',
    summary: '模块化家族匹配 · ATX 24-pin / CPU EPS / GPU PCIe 均接好 · 接触完整度 100%',
    detail: '正确安装主板 24-pin 主供电、CPU/EPS 8-pin 和显卡专用 PCIe 供电线。线束只适配 PCW 模块化 650 W 电源；不同模块化电源的电源端针脚定义可能不同，不能跨型号复用。',
    compatiblePsuCableFamilies: ['pcw-modular-650-v1'], atx24PinConnected: true, cpuEpsConnector: 'EPS-8-pin', gpuConnectors: ['8-pin', '12VHPWR'], dedicatedGpuCables: 2, contactIntegrityPercent: 100,
  },
  {
    id: 'power-cables-450-fixed', category: 'powerCabling', name: '450 W 固定线束',
    summary: '固定线材匹配 · 24-pin / EPS / 8-pin GPU 已接 · 接触完整度 100%',
    detail: '线材固定在 450 W 电源上，不能拆下移植到模块化电源。线束完整且接口正确，但整机是否有足够功率余量仍需单独检查。',
    compatiblePsuCableFamilies: ['pcw-fixed-450'], atx24PinConnected: true, cpuEpsConnector: 'EPS-8-pin', gpuConnectors: ['8-pin'], dedicatedGpuCables: 1, contactIntegrityPercent: 100,
  },
  {
    id: 'power-cables-cross-family', category: 'powerCabling', name: '其他模块化电源拆下的线束',
    summary: '模块化线材家族不匹配 · 插头看似相同 · 接触完整度 100%',
    detail: '这组线束属于另一款 650 W 模块化电源。模块化电源机身端针脚定义并无通用保证；不能只看插头外形相同就跨型号使用，错误线束可能损坏设备。',
    compatiblePsuCableFamilies: ['pcw-modular-650-v0'], atx24PinConnected: true, cpuEpsConnector: 'EPS-8-pin', gpuConnectors: ['8-pin', '12VHPWR'], dedicatedGpuCables: 2, contactIntegrityPercent: 100,
  },
  {
    id: 'power-cables-eps-pcie-mixup', category: 'powerCabling', name: 'CPU 与 PCIe 线缆混接',
    summary: 'CPU 供电位尝试接入 PCIe 8-pin · 不可交付',
    detail: 'CPU/EPS 8-pin 与 GPU PCIe 8-pin 用途不同，针脚与键位不可互换。不要强行插入；本训练配置记录为错误线型。',
    compatiblePsuCableFamilies: ['pcw-modular-650-v1'], atx24PinConnected: true, cpuEpsConnector: 'PCIe-8-pin', gpuConnectors: ['8-pin', '12VHPWR'], dedicatedGpuCables: 2, contactIntegrityPercent: 100,
  },
  {
    id: 'power-cables-loose-contact', category: 'powerCabling', name: '接点松动的老化线束',
    summary: '接口类型正确 · 接触完整度 48% · 高负载不稳定',
    detail: '线型和电源家族都匹配，但接头未完全插到底且触点磨损。高负载下可能掉电、重启或局部过热；断电后检查并牢固重新连接。',
    compatiblePsuCableFamilies: ['pcw-modular-650-v1'], atx24PinConnected: true, cpuEpsConnector: 'EPS-8-pin', gpuConnectors: ['8-pin', '12VHPWR'], dedicatedGpuCables: 2, contactIntegrityPercent: 48,
  },
  {
    id: 'power-cables-missing-24pin', category: 'powerCabling', name: '遗漏主板 ATX 24-pin',
    summary: 'CPU/GPU 供电线正确 · 主板主供电未连接',
    detail: 'ATX 24-pin 为主板提供主要电源输入；缺失时系统无法正常完成上电自检。',
    compatiblePsuCableFamilies: ['pcw-modular-650-v1'], atx24PinConnected: false, cpuEpsConnector: 'EPS-8-pin', gpuConnectors: ['8-pin', '12VHPWR'], dedicatedGpuCables: 2, contactIntegrityPercent: 100,
  },
  {
    id: 'power-cables-missing-gpu', category: 'powerCabling', name: '遗漏显卡辅助供电线',
    summary: 'ATX 24-pin / EPS 正常 · GPU 专用线缺失',
    detail: 'PCIe 插槽供电不能代替显卡要求的辅助供电。确认显卡接口规格并连接电源提供的专用线，不要用 CPU/EPS 线替代。',
    compatiblePsuCableFamilies: ['pcw-modular-650-v1'], atx24PinConnected: true, cpuEpsConnector: 'EPS-8-pin', gpuConnectors: [], dedicatedGpuCables: 0, contactIntegrityPercent: 100,
  },
];

export const ssdCoolingCatalog: SsdCoolingPart[] = [
  {
    id: 'ssd-cooling-misaligned-pad', category: 'ssdCooling', name: '错位导热垫 · 接触不良',
    summary: 'M.2 NVMe · 散热效率 55% · 贴合位置偏移',
    detail: '导热垫没有覆盖 SSD 控制器，金属片看似安装完成但热量传递有限；持续读写时会触发控制器降速。',
    compatibleStorageInterfaces: ['M.2 NVMe'], heatsinkEfficiencyPercent: 55,
  },
  {
    id: 'ssd-cooling-board-heatsink', category: 'ssdCooling', name: '主板 M.2 散热片 · 正确贴合',
    summary: 'M.2 NVMe · 散热效率 90% · 单面导热垫完整覆盖',
    detail: '使用与插槽匹配的主板 M.2 散热片，取下保护膜并让导热垫覆盖控制器。效率是本局固定训练参数。',
    compatibleStorageInterfaces: ['M.2 NVMe'], heatsinkEfficiencyPercent: 90,
  },
  {
    id: 'ssd-cooling-copper-spreader', category: 'ssdCooling', name: '低矮铜合金散热甲 · 双面贴合',
    summary: 'M.2 NVMe · 散热效率 100% · 控制器与颗粒双面接触',
    detail: '高负载素材盘使用低矮双面散热甲，并确认导热垫覆盖控制器和颗粒。效率是教学模型档位，不是实际产品跑分。',
    compatibleStorageInterfaces: ['M.2 NVMe'], heatsinkEfficiencyPercent: 100,
  },
];

// These are PC WORLD teaching profiles, not universal product-interface specifications.
export const monitorCatalog: MonitorPart[] = [
  {
    id: 'monitor-dell-p2422h', category: 'monitor', name: 'Dell P2422H · 23.8 英寸办公显示器',
    summary: '1920 × 1080 · 最高 60 Hz · HDMI / DisplayPort',
    detail: '官方规格为 23.8 英寸 IPS、1920 × 1080 @ 60 Hz。输入包括 HDMI 1.4、DisplayPort 1.2 和 VGA；本目录只列可用于当前数字链路教学的 HDMI / DisplayPort。各输入的显示模式与视频源能力仍需按厂商手册确认。60 Hz 是面板最高标称模式，不代表游戏渲染帧率。',
    resolutionWidthPx: 1920, resolutionHeightPx: 1080, refreshHz: 60, connectors: ['HDMI', 'DisplayPort'],
    specSourceUrl: 'https://dl.dell.com/manuals/all-products/esuprt_electronics_accessories/esuprt_electronics_accessories_monitor/esuprt_monitor_p_series/dell-p2422h-monitor_User%27s-Guide_en-us.pdf', specCheckedAt: '2026-12-22',
  },
  {
    id: 'monitor-dell-g2724d', category: 'monitor', name: 'Dell G2724D · 27 英寸 QHD 游戏显示器',
    summary: '2560 × 1440 · DP 165 Hz / HDMI 144 Hz · DisplayPort / HDMI',
    detail: '官方规格为 27 英寸 QHD Fast IPS。最高模式按输入不同：DisplayPort 1.4 为 2560 × 1440 @ 165 Hz，HDMI 为 2560 × 1440 @ 144 Hz；产品列出 VESA Adaptive-Sync、NVIDIA G-SYNC Compatible 与 AMD FreeSync Premium。目录 refreshHz 记产品最高的 165 Hz，实际模式需核对输入、显卡输出、线材及显示器 OSD 设置。165 Hz 面板模式不保证游戏达到 165 FPS。',
    resolutionWidthPx: 2560, resolutionHeightPx: 1440, refreshHz: 165, connectors: ['DisplayPort', 'HDMI'],
    specSourceUrl: 'https://www.dell.com/en-us/shop/dell-27-gaming-monitor-g2724d/apd/210-bhxc/monitors-monitor-accessories', specCheckedAt: '2026-12-22',
  },
  {
    id: 'monitor-office-1080p-60', category: 'monitor', name: '巡检屏 · 1080p / 60 Hz',
    summary: '1920 × 1080 · 60 Hz · HDMI / DisplayPort',
    detail: '适合基础桌面显示。刷新率表示面板每秒可更新的次数；即使显卡渲染更多帧，这块面板也不能完整显示每一帧。能力值为教学档位。',
    resolutionWidthPx: 1920, resolutionHeightPx: 1080, refreshHz: 60, connectors: ['HDMI', 'DisplayPort'],
  },
  {
    id: 'monitor-arena-qhd-144', category: 'monitor', name: '竞技屏 · 1440p / 144 Hz',
    summary: '2560 × 1440 · 144 Hz · HDMI / DisplayPort',
    detail: '达到本挑战目标的面板方案。实际可用模式仍取决于显卡输出、显示器输入、线材、色深和设置；本局只运行固定教学模式。',
    resolutionWidthPx: 2560, resolutionHeightPx: 1440, refreshHz: 144, connectors: ['HDMI', 'DisplayPort'],
  },
  {
    id: 'monitor-arena-qhd-165', category: 'monitor', name: '竞技屏 Pro · 1440p / 165 Hz',
    summary: '2560 × 1440 · 165 Hz · DisplayPort',
    detail: '面板刷新余量高于本局 144 Hz 目标。它不会让 GPU 自动渲染更多帧；请同时检查整机性能等级与视频链路。能力值为教学档位。',
    resolutionWidthPx: 2560, resolutionHeightPx: 1440, refreshHz: 165, connectors: ['DisplayPort'],
  },
  {
    id: 'monitor-cinema-4k-60', category: 'monitor', name: '影院屏 · 4K / 60 Hz',
    summary: '3840 × 2160 · 60 Hz · HDMI / DisplayPort',
    detail: '分辨率更高但刷新率只有 60 Hz。本局需要 1440p 高刷新输出；分辨率高不等于刷新率高。能力值为教学档位。',
    resolutionWidthPx: 3840, resolutionHeightPx: 2160, refreshHz: 60, connectors: ['HDMI', 'DisplayPort'],
  },
];

export const videoCableCatalog: VideoCablePart[] = [
  {
    id: 'video-cable-hdmi-basic', category: 'videoCable', name: '基础 HDMI 教学线 · 1080p / 60 Hz',
    summary: 'HDMI · 教学上限 1920 × 1080 @ 60 Hz',
    detail: '本训练关把它设为基础信号档位，无法通过本局 1440p 高刷新要求。真实接口能力会随 HDMI 版本、设备端口、线材认证、色深等条件变化，不能只凭插头外形判断。',
    connector: 'HDMI', maxWidthPx: 1920, maxHeightPx: 1080, maxRefreshHz: 60,
  },
  {
    id: 'video-cable-hdmi-arena', category: 'videoCable', name: '高速 HDMI 教学线 · 1440p / 144 Hz',
    summary: 'HDMI · 教学上限 2560 × 1440 @ 144 Hz',
    detail: '与本局 HDMI 竞技屏教学模式匹配。实际模式要核对 GPU 与显示器端口、线材能力和显示设置；本参数仅供游戏规则演示。',
    connector: 'HDMI', maxWidthPx: 2560, maxHeightPx: 1440, maxRefreshHz: 144,
  },
  {
    id: 'video-cable-displayport-arena', category: 'videoCable', name: 'DisplayPort 教学线 · 1440p / 165 Hz',
    summary: 'DisplayPort · 教学上限 2560 × 1440 @ 165 Hz',
    detail: '与本局 DisplayPort 竞技屏方案匹配，并为 144 Hz 目标留出刷新余量。实际能力还取决于两端设备、线材和模式设置；并非所有同名接口都相同。',
    connector: 'DisplayPort', maxWidthPx: 2560, maxHeightPx: 1440, maxRefreshHz: 165,
  },
];

export const captureCardCatalog: CaptureCardPart[] = [
  {
    id: 'capture-card-x1-basic', category: 'captureCard', name: '单通道轻量采集卡',
    summary: 'PCIe x1 · 流送能力 600 教学 Mbps',
    detail: '虚构训练卡。x1 低占用扩展卡，能插入 x4 物理槽，但本局流送教学能力低于任务目标。数值是固定游戏参数，不代表真实采集卡规格或视频码率。',
    requiredPcieLanes: 1, streamThroughputMbps: 600,
  },
  {
    id: 'capture-card-x4-stream', category: 'captureCard', name: '四通道直播采集卡',
    summary: 'PCIe x4 · 流送能力 1,100 教学 Mbps',
    detail: '虚构训练卡，需要至少 x4 电气通道；本关固定流送能力 1,100 教学 Mbps，可满足 900 Mbps 任务目标。该数值只用于规则比较，不是实测带宽。',
    requiredPcieLanes: 4, streamThroughputMbps: 1100,
  },
  {
    id: 'capture-card-x4-pro', category: 'captureCard', name: '四通道竞技采集卡 Pro',
    summary: 'PCIe x4 · 流送能力 1,400 教学 Mbps',
    detail: '虚构训练卡，需要至少 x4 电气通道；提供更高的本局流送能力余量。教学 Mbps 不映射到实际产品传输速率。',
    requiredPcieLanes: 4, streamThroughputMbps: 1400,
  },
];

export const networkAdapterBuildCategory = {
  id: 'networkAdapter',
  label: '网卡',
  hint: '区分链路标称速率与可用吞吐，并核对有线/无线接口',
} as const;
export const networkAntennaBuildCategory = {
  id: 'networkAntenna',
  label: 'Wi-Fi 天线',
  hint: '无线卡必须接齐天线；信号质量会影响教学吞吐、延迟与丢包',
} as const;

export { defaultBuildSelection } from './build-default-selection.ts';

export const caseAirflowBuildSelection: BuildSelection = {
  ...defaultBuildSelection,
  operatingSystem: 'os-training-64',
  cpu: 'cpu-r5-7500f',
  motherboard: 'board-b650m-d5',
  memory: 'memory-ddr5-32',
  gpu: 'gpu-rx-7600',
  storage: 'storage-nvme-1tb',
  cooler: 'cooler-tower',
  psu: 'psu-650',
  case: 'case-mid-tower',
  caseCooling: 'case-fans-120-2pack',
};

export const powerCablingBuildSelection: BuildSelection = {
  ...caseAirflowBuildSelection,
  psu: 'psu-650',
  gpu: 'gpu-rtx-4060',
  powerCabling: 'power-cables-650-complete',
};

export const sffBuildSelection: BuildSelection = {
  ...defaultBuildSelection,
  operatingSystem: 'os-training-64',
  cpu: 'cpu-r5-7500f',
  motherboard: 'board-b650i-d5',
  memory: 'memory-ddr5-32',
  gpu: 'gpu-rtx-4060',
  storage: 'storage-nvme-1tb',
  cooler: 'cooler-stock',
  psu: 'psu-sfx-650',
  case: 'case-sff-12l',
};

export const ssdThermalBuildSelection: BuildSelection = {
  ...caseAirflowBuildSelection,
  storage: 'storage-nvme-2tb',
  ssdCooling: 'ssd-cooling-board-heatsink',
};

export const displaySignalBuildSelection: BuildSelection = {
  ...caseAirflowBuildSelection,
  monitor: 'monitor-office-1080p-60',
  videoCable: 'video-cable-hdmi-basic',
};

export const vrmSustainedBuildSelection: BuildSelection = {
  ...caseAirflowBuildSelection,
};

export const pcieExpansionBuildSelection: BuildSelection = {
  ...caseAirflowBuildSelection,
  motherboard: 'board-training-b650m-pcie-shared',
  captureCard: 'capture-card-x4-stream',
};

export const storageTopologyBuildSelection: BuildSelection = {
  ...caseAirflowBuildSelection,
  motherboard: 'board-training-b650m-storage-shared',
  storage: 'storage-sata-1tb',
  secondaryStorage: 'storage-nvme-2tb',
};

export const networkUplinkBuildSelection: BuildSelection = {
  ...caseAirflowBuildSelection,
  networkAdapter: 'network-adapter-wifi6e',
  networkAntenna: 'network-antenna-none',
};

export function getDefaultBuildSelection(challengeId: string): BuildSelection {
  if (challengeId === 'BUILD-STORLINK-001') return {
    ...defaultBuildSelection, cpu: 'cpu-r5-7500f', motherboard: 'board-training-b650-m2-gen4',
    memory: 'memory-ddr5-32', gpu: 'gpu-rtx-4060', storage: 'storage-wd-sn580-1tb',
    cooler: 'cooler-tower', psu: 'psu-650', case: 'case-mid-tower', operatingSystem: 'os-training-64',
  };
  if (challengeId === 'BUILD-BANDWIDTH-001') return {
    ...defaultBuildSelection, cpu: 'cpu-r5-7500f', motherboard: 'board-b650m-d5',
    memory: 'memory-corsair-cmk32gx5m2b6000c36', gpu: 'gpu-rtx-4060',
    storage: 'storage-nvme-1tb', cooler: 'cooler-tower', psu: 'psu-650',
    case: 'case-mid-tower', operatingSystem: 'os-training-64',
  };
  if (challengeId === 'BUILD-IGPU-001') return {
    ...defaultBuildSelection,
    cpu: 'cpu-r5-8600g',
    motherboard: 'board-training-b650-video',
    memory: 'memory-ddr5-32',
    gpu: 'gpu-integrated',
    storage: 'storage-nvme-1tb',
    cooler: 'cooler-tower',
    psu: 'psu-650',
    case: 'case-mid-tower',
    operatingSystem: 'os-training-64',
  };
  const base = challengeId === 'BUILD-AIRFLOW-001'
    ? caseAirflowBuildSelection
    : challengeId === 'BUILD-POWER-001' ? powerCablingBuildSelection
      : challengeId === 'BUILD-SFF-001' ? sffBuildSelection
        : challengeId === 'BUILD-SSD-001' ? ssdThermalBuildSelection
          : challengeId === 'BUILD-DISPLAY-001' ? displaySignalBuildSelection
            : challengeId === 'BUILD-VRM-001' ? vrmSustainedBuildSelection
            : challengeId === 'BUILD-PCIE-001' ? pcieExpansionBuildSelection
              : challengeId === 'BUILD-STORAGE-001' ? storageTopologyBuildSelection
                : challengeId === 'BUILD-NETWORK-001' ? networkUplinkBuildSelection : defaultBuildSelection;
  return { ...base };
}

export function getBuildCategories(challenge: BuildChallenge) {
  if (challenge.deviceFormFactor === 'laptop') return laptopBuildCategories;
  return [
    ...hardwareCategories,
    ...(challenge.requiredComponentCategories?.includes('caseCooling') ? [caseCoolingBuildCategory] : []),
    ...(challenge.requiredComponentCategories?.includes('powerCabling') ? [powerCablingBuildCategory] : []),
    ...(challenge.requiredComponentCategories?.includes('ssdCooling') ? [ssdCoolingBuildCategory] : []),
    ...(challenge.requiredComponentCategories?.includes('monitor') ? [monitorBuildCategory] : []),
    ...(challenge.requiredComponentCategories?.includes('videoCable') ? [videoCableBuildCategory] : []),
    ...(challenge.requiredComponentCategories?.includes('captureCard') ? [captureCardBuildCategory] : []),
    ...(challenge.requiredComponentCategories?.includes('secondaryStorage') ? [secondaryStorageBuildCategory] : []),
    ...(challenge.requiredComponentCategories?.includes('networkAdapter') ? [networkAdapterBuildCategory] : []),
    ...(challenge.requiredComponentCategories?.includes('networkAntenna') ? [networkAntennaBuildCategory] : []),
  ];
}

export function getBuildParts(
  category: BuildComponentCategory,
  challenge?: BuildChallenge,
  catalogVersion: HardwareCatalogVersion = CURRENT_HARDWARE_CATALOG_VERSION,
) {
  if (category === 'caseCooling') return caseCoolingCatalog.filter((part) => getBuildHardwarePart('caseCooling', part.id, catalogVersion) !== undefined);
  if (category === 'powerCabling') return powerCablingCatalog.filter((part) => getBuildHardwarePart('powerCabling', part.id, catalogVersion) !== undefined);
  if (category === 'ssdCooling') return ssdCoolingCatalog;
  if (category === 'monitor') return monitorCatalog.filter((part) => getBuildHardwarePart('monitor', part.id, catalogVersion) !== undefined);
  if (category === 'videoCable') return videoCableCatalog;
  if (category === 'captureCard') return captureCardCatalog;
  if (category === 'secondaryStorage') return secondaryStorageCatalog;
  if (category === 'networkAdapter') return networkAdapterCatalog.filter((part) => getBuildHardwarePart('networkAdapter', part.id, catalogVersion) !== undefined);
  if (category === 'motherboard') return hardwareCatalog.motherboard.filter((part) => getHardwarePart('motherboard', part.id, catalogVersion) !== undefined);
  if (category === 'networkAntenna') return networkAntennaCatalog;
  if (category === 'gpu') return hardwareCatalog.gpu.filter((part) => getHardwarePart('gpu', part.id, catalogVersion) !== undefined && (part.id !== 'gpu-integrated' ||
    (challenge?.deviceFormFactor !== 'laptop' && challenge?.allowIntegratedGraphics === true)));
  if (category === 'storage') return hardwareCatalog.storage.filter((part) => getHardwarePart('storage', part.id, catalogVersion) !== undefined);
  if (category === 'case') return hardwareCatalog.case.filter((part) => getHardwarePart('case', part.id, catalogVersion) !== undefined);
  if (category === 'memory') return hardwareCatalog.memory.filter((part) => getHardwarePart('memory', part.id, catalogVersion) !== undefined);
  if (category === 'psu') return hardwareCatalog.psu.filter((part) => getHardwarePart('psu', part.id, catalogVersion) !== undefined);
  if (category === 'cooler') return hardwareCatalog.cooler.filter((part) => getHardwarePart('cooler', part.id, catalogVersion) !== undefined);
  return category === 'laptopPlatform' || category === 'laptopMemory' || category === 'battery' || category === 'adapter'
    ? laptopHardwareCatalog[category]
    : hardwareCatalog[category];
}

export function selectBuildParts(challenge: BuildChallenge, selection: BuildSelection) {
  const selectedParts = Object.fromEntries(getBuildCategories(challenge).map(({ id }) => [id, selection[id]]));
  return challenge.primarySataPortOptions && selection.primarySataPort !== undefined
    ? { ...selectedParts, primarySataPort: selection.primarySataPort }
    : selectedParts;
}

export function getBuildHardwarePart(category: 'battery', id: string, catalogVersion?: HardwareCatalogVersion): LaptopBatteryPart | undefined;
export function getBuildHardwarePart(category: 'adapter', id: string, catalogVersion?: HardwareCatalogVersion): LaptopAdapterPart | undefined;
export function getBuildHardwarePart(category: 'batteryManagement', id: string, catalogVersion?: HardwareCatalogVersion): BatteryManagementPart | undefined;
export function getBuildHardwarePart(category: 'waterPump', id: string, catalogVersion?: HardwareCatalogVersion): WaterPumpServicePart | undefined;
export function getBuildHardwarePart(category: 'miniPcFan', id: string, catalogVersion?: HardwareCatalogVersion): MiniPcFanServicePart | undefined;
export function getBuildHardwarePart(category: 'monitor', id: string, catalogVersion?: HardwareCatalogVersion): MonitorPart | undefined;
export function getBuildHardwarePart(category: 'videoCable', id: string, catalogVersion?: HardwareCatalogVersion): VideoCablePart | undefined;
export function getBuildHardwarePart(category: 'captureCard', id: string, catalogVersion?: HardwareCatalogVersion): CaptureCardPart | undefined;
export function getBuildHardwarePart(category: 'secondaryStorage', id: string, catalogVersion?: HardwareCatalogVersion): SecondaryStoragePart | undefined;
export function getBuildHardwarePart(category: 'networkAdapter', id: string, catalogVersion?: HardwareCatalogVersion): NetworkAdapterPart | undefined;
export function getBuildHardwarePart(category: 'networkAntenna', id: string, catalogVersion?: HardwareCatalogVersion): NetworkAntennaPart | undefined;
export function getBuildHardwarePart(category: BuildComponentCategory | 'batteryManagement' | 'waterPump' | 'miniPcFan', id: string, catalogVersion?: HardwareCatalogVersion): BuildHardwarePart | undefined;
export function getBuildHardwarePart(
  category: BuildComponentCategory | 'batteryManagement' | 'waterPump' | 'miniPcFan',
  id: string,
  catalogVersion: HardwareCatalogVersion = CURRENT_HARDWARE_CATALOG_VERSION,
): BuildHardwarePart | undefined {
  if (category === 'powerCabling' && catalogVersion < 22 && ['power-cables-corsair-cv650-cp9020236', 'power-cables-corsair-rm750x-2021-cp9020199'].includes(id)) return undefined;
  if (category === 'powerCabling' && catalogVersion < 30 && id === 'power-cables-seasonic-focus-plus-gold-750-ssr750fx') return undefined;
  if (category === 'powerCabling' && catalogVersion < 37 && id === 'power-cables-corsair-rm850x-2021-cp9020200') return undefined;
  if (category === 'caseCooling' && catalogVersion < 31 && ['case-fan-noctua-nf-a12x25-pwm', 'case-fan-arctic-p12-pwm-pst'].includes(id)) return undefined;
  if (category === 'caseCooling') {
    return catalogVersion >= 4 ? caseCoolingCatalog.find((part) => part.id === id) : undefined;
  }
  if (category === 'powerCabling') {
    return catalogVersion >= 5 ? powerCablingCatalog.find((part) => part.id === id) : undefined;
  }
  if (category === 'ssdCooling') {
    return catalogVersion >= 7 ? ssdCoolingCatalog.find((part) => part.id === id) : undefined;
  }
  if (category === 'monitor') {
    if (catalogVersion < 8) return undefined;
    if (catalogVersion < 27 && ['monitor-dell-p2422h', 'monitor-dell-g2724d'].includes(id)) return undefined;
    return monitorCatalog.find((part) => part.id === id);
  }
  if (category === 'videoCable') return catalogVersion >= 8 ? videoCableCatalog.find((part) => part.id === id) : undefined;
  if (category === 'captureCard') return catalogVersion >= 10 ? captureCardCatalog.find((part) => part.id === id) : undefined;
  if (category === 'secondaryStorage') return catalogVersion >= 11 ? secondaryStorageCatalog.find((part) => part.id === id) : undefined;
  if (category === 'networkAdapter') {
    if (catalogVersion < 12) return undefined;
    if (catalogVersion < 28 && ['network-adapter-tp-link-tx201', 'network-adapter-tp-link-archer-txe75e'].includes(id)) return undefined;
    return networkAdapterCatalog.find((part) => part.id === id);
  }
  if (category === 'networkAntenna') return catalogVersion >= 12 ? networkAntennaCatalog.find((part) => part.id === id) : undefined;
  if (category === 'batteryManagement') return batteryManagementRepairCatalog.find((part) => part.id === id);
  if (category === 'waterPump') return waterPumpRepairCatalog.find((part) => part.id === id);
  if (category === 'miniPcFan') return miniPcFanRepairCatalog.find((part) => part.id === id);
  if (category === 'laptopPlatform' || category === 'laptopMemory' || category === 'battery' || category === 'adapter') {
    return catalogVersion < 3 ? undefined : laptopHardwareCatalog[category].find((part) => part.id === id);
  }
  return getHardwarePart(category, id, catalogVersion);
}

export function getHardwarePart<C extends HardwareCategory>(
  category: C,
  id: string,
  catalogVersion: HardwareCatalogVersion = CURRENT_HARDWARE_CATALOG_VERSION,
): PartOf<C> | undefined {
  const part = hardwareCatalog[category].find((item) => item.id === id);
  if (!part) return undefined;
  // V40 introduces the AM4/DDR4 retail pair. Keep both IDs out of all V39-and-earlier reads.
  if (catalogVersion < 40 && category === 'cpu' && id === 'cpu-r5-5600g') return undefined;
  if (catalogVersion < 40 && category === 'motherboard' && id === 'board-asus-rog-strix-b550-f-gaming') return undefined;
  // V40 catalog snapshots did not model the B550-F's SATA6G_5/6 sharing.
  if (category === 'motherboard' && id === 'board-asus-rog-strix-b550-f-gaming' && catalogVersion < 41) {
    const { m2Slot2DisablesSataPorts: _v41Ports, ...v40Board } = part as MotherboardPart;
    return v40Board as PartOf<C>;
  }
  if (category === 'cpu' && catalogVersion < 38 && id === 'cpu-r7-7800x3d') return undefined;
  if (category === 'storage' && catalogVersion < 39 && id === 'storage-samsung-990-pro-1tb') return undefined;
  if (category === 'gpu' && catalogVersion < 36 && id === 'gpu-asus-dual-rx-6600-xt') return undefined;
  if (category === 'gpu' && catalogVersion < 33 && id === 'gpu-rx-6800-xt-reference') return undefined;
  if (category === 'psu' && catalogVersion < 22 && ['psu-corsair-cv650-cp9020236', 'psu-corsair-rm750x-2021-cp9020199'].includes(id)) return undefined;
  if (category === 'psu' && catalogVersion < 30 && id === 'psu-seasonic-focus-plus-gold-750-ssr750fx') return undefined;
  if (category === 'psu' && catalogVersion < 37 && id === 'psu-corsair-rm850x-2021-cp9020200-na') return undefined;
  if (category === 'memory' && catalogVersion < 24 && ['memory-kingston-kf432c16bb1-16', 'memory-kingston-kf556c40bbk2-64'].includes(id)) return undefined;
  if (category === 'storage' && catalogVersion < 25 && id === 'storage-seagate-barracuda-st2000dm008') return undefined;
  if (category === 'motherboard' && catalogVersion < 29 && ['board-asus-tuf-gaming-b650m-plus-wifi', 'board-msi-pro-b650m-a-wifi'].includes(id)) return undefined;
  if (category === 'case' && catalogVersion < 26 && ['case-corsair-4000d-airflow-cc9011200ww', 'case-fractal-north-tg-fd-c-nor1c-01'].includes(id)) return undefined;
  if (category === 'cooler' && catalogVersion < 23 && ['cooler-deepcool-ak400-r-ak400-bknnmn-g-1', 'cooler-deepcool-ak620-r-ak620-bknnmt-g'].includes(id)) return undefined;
  if (category === 'cooler' && catalogVersion < 35 && id === 'cooler-noctua-nh-d14') return undefined;
  // Keep V21 GPU IDs hidden for every historical catalog, including the V1 GPU legacy-rules return below.
  if (category === 'gpu' && catalogVersion < 21 && ['gpu-rtx-4070-super-fe', 'gpu-rx-7800-xt-reference'].includes(id)) return undefined;
  if (category === 'cpu' && catalogVersion < 20 && ['cpu-r7-7700', 'cpu-i7-13700k'].includes(id)) return undefined;
  if (category === 'cpu' && catalogVersion < 32 && ['cpu-r5-9600x', 'cpu-r7-9700x'].includes(id)) return undefined;
  if (catalogVersion < 19 && ['board-training-b650-m2-gen3', 'board-training-b650-m2-gen4'].includes(id)) return undefined;
  if (catalogVersion < 18 && ['storage-samsung-870-evo-1tb', 'storage-wd-sn580-1tb', 'storage-kingston-nv3-1tb'].includes(id)) return undefined;
  if (catalogVersion < 17 && id === 'memory-crucial-ct2k16g48c40u5') return undefined;
  if (catalogVersion < 16 && ['memory-kingston-kf432c16bb1k2-32', 'memory-corsair-cmk32gx5m2b6000c36', 'memory-kingston-kf556c40bb-16', 'memory-crucial-ct16g56c46u5'].includes(id)) return undefined;
  if (catalogVersion < 15 && ['gpu-arc-a380-cli', 'gpu-sapphire-rx-6600-pulse', 'gpu-sapphire-rx-6400-pulse'].includes(id)) return undefined;
  if (catalogVersion < 14 && ['gpu-integrated', 'board-training-b660-video', 'board-training-b650-video', 'board-training-b650-headless'].includes(id)) return undefined;
  if (category === 'cpu' && catalogVersion < 13) {
    if (['cpu-i5-12400', 'cpu-i5-13600k', 'cpu-r5-8600g', 'cpu-r7-8700g'].includes(id)) return undefined;
    // Keep historical catalog objects free of V13-only metadata.
    const { integratedGraphics: _graphics, ...legacyCpu } = part as CpuPart;
    return legacyCpu as PartOf<C>;
  }
  if (catalogVersion < 11 && ['board-training-b650m-storage-shared', 'board-training-b650m-storage-independent', 'board-training-x870-storage-independent'].includes(id)) return undefined;
  if (catalogVersion < 9 && ['board-training-b650m-vrm-heatsink', 'board-training-x870-vrm-atx'].includes(id)) return undefined;
  if (catalogVersion < 10 && ['board-training-b650m-pcie-shared', 'board-training-x870-pcie-independent'].includes(id)) return undefined;
  if (catalogVersion < 6 && ['board-b650i-d5', 'psu-sfx-650', 'case-sff-12l'].includes(id)) return undefined;
  if (catalogVersion === 1 && category === 'gpu') {
    const legacyRules: Record<string, Partial<GpuPart>> = {
      'gpu-rtx-3050': { lengthMm: 242, requiredPsuW: 450 },
      'gpu-rtx-4060': { lengthMm: 242, requiredPsuW: 550 },
      'gpu-rx-7600': { lengthMm: 267, requiredPsuW: 550 },
    };
    return { ...part, ...legacyRules[id] } as PartOf<C>;
  }
  // V38 adds display metadata to the existing 9700X. Historical catalog
  // objects retain their original shape for saved content and replay consumers.
  if (category === 'cpu' && id === 'cpu-r7-9700x' && catalogVersion < 38) {
    const { l3CacheMb: _l3CacheMb, l3CacheDesign: _l3CacheDesign, ...legacyCpu } = part as CpuPart;
    return legacyCpu as PartOf<C>;
  }
  return part as PartOf<C>;
}

export function normalizeBuildSelection(value: unknown): BuildSelection {
  const selection = { ...defaultBuildSelection };
  if (!value || typeof value !== 'object') return selection;

  for (const { id } of hardwareCategories) {
    const candidate = (value as Record<string, unknown>)[id];
    if (typeof candidate === 'string' && getHardwarePart(id, candidate)) {
      selection[id] = candidate;
    }
  }
  for (const { id } of laptopBuildCategories.filter(({ id }) => id === 'laptopPlatform' || id === 'laptopMemory' || id === 'battery' || id === 'adapter')) {
    const candidate = (value as Record<string, unknown>)[id];
    if (typeof candidate === 'string' && getBuildHardwarePart(id, candidate)) selection[id] = candidate;
  }
  const caseCooling = (value as Record<string, unknown>).caseCooling;
  if (typeof caseCooling === 'string' && getBuildHardwarePart('caseCooling', caseCooling)) selection.caseCooling = caseCooling;
  const powerCabling = (value as Record<string, unknown>).powerCabling;
  if (typeof powerCabling === 'string' && getBuildHardwarePart('powerCabling', powerCabling)) selection.powerCabling = powerCabling;
  const ssdCooling = (value as Record<string, unknown>).ssdCooling;
  if (typeof ssdCooling === 'string' && getBuildHardwarePart('ssdCooling', ssdCooling)) selection.ssdCooling = ssdCooling;
  const monitor = (value as Record<string, unknown>).monitor;
  if (typeof monitor === 'string' && getBuildHardwarePart('monitor', monitor)) selection.monitor = monitor;
  const videoCable = (value as Record<string, unknown>).videoCable;
  if (typeof videoCable === 'string' && getBuildHardwarePart('videoCable', videoCable)) selection.videoCable = videoCable;
  const captureCard = (value as Record<string, unknown>).captureCard;
  if (typeof captureCard === 'string' && getBuildHardwarePart('captureCard', captureCard)) selection.captureCard = captureCard;
  const secondaryStorage = (value as Record<string, unknown>).secondaryStorage;
  if (typeof secondaryStorage === 'string' && getBuildHardwarePart('secondaryStorage', secondaryStorage)) selection.secondaryStorage = secondaryStorage;
  const networkAdapter = (value as Record<string, unknown>).networkAdapter;
  if (typeof networkAdapter === 'string' && getBuildHardwarePart('networkAdapter', networkAdapter)) selection.networkAdapter = networkAdapter;
  const networkAntenna = (value as Record<string, unknown>).networkAntenna;
  if (typeof networkAntenna === 'string' && getBuildHardwarePart('networkAntenna', networkAntenna)) selection.networkAntenna = networkAntenna;
  const primarySataPort = (value as Record<string, unknown>).primarySataPort;
  if (primarySataPort === 1 || primarySataPort === 2 || primarySataPort === 3 || primarySataPort === 4 || primarySataPort === 5 || primarySataPort === 6) {
    selection.primarySataPort = primarySataPort;
  }
  return selection;
}

export type BuildChallenge = {
  id: string;
  title: string;
  brief: string;
  scenario: string;
  minCpuTier: number;
  minGpuTier: number;
  minMemoryGb: number;
  minVramGb: number;
  textureWorkingSetGb: number;
  minStorageGb: number;
  minStorageReadMb: number;
  efficiencyReferencePowerW: number;
  minimumPowerHeadroomRatio: number;
  minimumCoolingHeadroomRatio: number;
  workloadWeights: { cpu: number; gpu: number; memory: number; storage: number };
  /** Missing on legacy snapshots; those retain the original threshold-only scoring. */
  scoreModelVersion?: 1 | 2;
  deviceFormFactor?: 'desktop' | 'laptop';
  /** Explicit opt-in for desktop teaching scenarios. Dedicated VRAM targets remain separate. */
  allowIntegratedGraphics?: boolean;
  minimumIntegratedMemoryChannels?: 1 | 2;
  /** V17 teaching bandwidth target, in decimal GB/s. */
  minimumMemoryBandwidthGBs?: number;
  storageLinkModel?: 1;
  targetBatteryRuntimeMinutes?: number;
  requiredComponentCategories?: DesktopOptionalCategory[];
  minimumDisplayWidthPx?: number;
  minimumDisplayHeightPx?: number;
  minimumDisplayRefreshHz?: number;
  maximumCaseVolumeLiters?: number;
  minimumCaseAirflowCfm?: number;
  minimumCaseAirflowHeadroomRatio?: number;
  minimumPowerCableIntegrityPercent?: number;
  minimumDedicatedGpuCables?: number;
  minimumStorageHeatsinkEfficiencyPercent?: number;
  targetCpuLoadPercent?: number;
  minimumVrmCoolingEfficiencyPercent?: number;
  minimumGpuPcieLanesWithCaptureCard?: 8 | 16;
  minimumCaptureCardThroughputMbps?: number;
  minimumSecondaryStorageReadMb?: number;
  primarySataPort?: 1 | 2 | 3 | 4 | 5 | 6;
  /** V41+ lets a player state which physical SATA port holds the existing system drive. */
  primarySataPortOptions?: Array<1 | 2 | 3 | 4 | 5 | 6>;
  minimumNetworkThroughputMbps?: number;
  maximumNetworkLatencyMs?: number;
};

export const starterBuildChallenge: BuildChallenge = {
  id: 'BUILD-1080P-001',
  title: '给高帧率玩家装一台电脑',
  brief: '为一位常玩 1080p 高画质游戏的玩家配置电脑。比较帧率目标、兼容、稳定供电和整机能效。',
  scenario: '1080p 高画质游戏',
  minCpuTier: 2,
  minGpuTier: 3,
  minMemoryGb: 16,
  minVramGb: 8,
  textureWorkingSetGb: 8,
  minStorageGb: 1000,
  minStorageReadMb: 3000,
  efficiencyReferencePowerW: 320,
  minimumPowerHeadroomRatio: 1.25,
  minimumCoolingHeadroomRatio: 1.2,
  workloadWeights: { cpu: 0.2, gpu: 0.5, memory: 0.15, storage: 0.15 },
};

export const vramSurvivalChallenge: BuildChallenge = {
  id: 'BUILD-VRAM-003',
  title: '进阶挑战：顶住高纹理战区',
  brief: '战区纹理工作集需要 12 GB 显存。为高画质战斗配置整机；系统内存再大，也不能直接拼成显卡自己的显存。',
  scenario: '高纹理 4K 战区',
  minCpuTier: 2,
  minGpuTier: 3,
  minMemoryGb: 16,
  minVramGb: 12,
  textureWorkingSetGb: 12,
  minStorageGb: 1000,
  minStorageReadMb: 3000,
  efficiencyReferencePowerW: 420,
  minimumPowerHeadroomRatio: 1.25,
  minimumCoolingHeadroomRatio: 1.2,
  workloadWeights: { cpu: 0.2, gpu: 0.55, memory: 0.15, storage: 0.1 },
};

export const graduationChallenge: BuildChallenge = {
  id: 'BUILD-CREATOR-002',
  title: '毕业挑战：配置视频剪辑工作站',
  brief: '一位创作者要剪辑多轨 4K 视频。先守住 32 GB 内存和 2 TB 素材盘底线，再在处理器余量、显卡性能、稳定储备与整机能效之间做取舍。',
  scenario: '多轨 4K 视频剪辑',
  minCpuTier: 2,
  minGpuTier: 2,
  minMemoryGb: 32,
  minVramGb: 8,
  textureWorkingSetGb: 8,
  minStorageGb: 2000,
  minStorageReadMb: 4000,
  efficiencyReferencePowerW: 270,
  minimumPowerHeadroomRatio: 1.25,
  minimumCoolingHeadroomRatio: 1.2,
  workloadWeights: { cpu: 0.4, gpu: 0.2, memory: 0.2, storage: 0.2 },
  scoreModelVersion: 2,
};

export const laptopFieldOpsChallenge: BuildChallenge = {
  id: 'BUILD-LAPTOP-001',
  title: '移动战区：为外勤队员修复游戏本',
  brief: '外勤队员要带游戏本前往断网战区。修复电池并配齐适配器，在保障续航的同时满足高画质游戏性能。',
  scenario: '外勤高画质移动作战',
  minCpuTier: 3,
  minGpuTier: 3,
  minMemoryGb: 16,
  minVramGb: 8,
  textureWorkingSetGb: 8,
  minStorageGb: 1000,
  minStorageReadMb: 3000,
  efficiencyReferencePowerW: 90,
  minimumPowerHeadroomRatio: 1.1,
  minimumCoolingHeadroomRatio: 1.1,
  workloadWeights: { cpu: 0.2, gpu: 0.35, memory: 0.2, storage: 0.25 },
  scoreModelVersion: 2,
  deviceFormFactor: 'laptop',
  targetBatteryRuntimeMinutes: 60,
};

export const caseAirflowChallenge: BuildChallenge = {
  id: 'BUILD-AIRFLOW-001',
  title: '风道告急：守住持续高负载',
  brief: '高画质任务连续运行后机箱热量积聚。组好整机，并给机箱选择能装得下、风量有余量的风扇套件。',
  scenario: '持续高画质战区',
  minCpuTier: 3,
  minGpuTier: 3,
  minMemoryGb: 16,
  minVramGb: 8,
  textureWorkingSetGb: 8,
  minStorageGb: 1000,
  minStorageReadMb: 3000,
  efficiencyReferencePowerW: 500,
  minimumPowerHeadroomRatio: 1.2,
  minimumCoolingHeadroomRatio: 1.2,
  workloadWeights: { cpu: 0.2, gpu: 0.5, memory: 0.15, storage: 0.15 },
  scoreModelVersion: 2,
  requiredComponentCategories: ['caseCooling'],
  minimumCaseAirflowCfm: 100,
  minimumCaseAirflowHeadroomRatio: 1.15,
};

export const powerCablingChallenge: BuildChallenge = {
  id: 'BUILD-POWER-001',
  title: '断电警报：接好整机供电线束',
  brief: '维修舱上电失败。为游戏电脑接好主板 24-pin、CPU/EPS 和显卡 PCIe 专用线，确认模块化电源线束属于正确型号，并检查接点状态。',
  scenario: '高负载整机供电与线束安全',
  minCpuTier: 3,
  minGpuTier: 3,
  minMemoryGb: 16,
  minVramGb: 8,
  textureWorkingSetGb: 8,
  minStorageGb: 1000,
  minStorageReadMb: 3000,
  efficiencyReferencePowerW: 500,
  minimumPowerHeadroomRatio: 1.2,
  minimumCoolingHeadroomRatio: 1.2,
  workloadWeights: { cpu: 0.2, gpu: 0.5, memory: 0.15, storage: 0.15 },
  scoreModelVersion: 2,
  requiredComponentCategories: ['powerCabling'],
  minimumPowerCableIntegrityPercent: 90,
  minimumDedicatedGpuCables: 1,
};

export const sffBuildChallenge: BuildChallenge = {
  id: 'BUILD-SFF-001',
  title: '极限缩舱：12 L 迷你主机装机',
  brief: '前线通讯站只有 12 L 空间。选对 Mini-ITX 主板与 SFX 电源，再核对显卡长度和散热器限高；体积小不等于兼容自动成立。',
  scenario: '小体积高画质游戏主机',
  minCpuTier: 3,
  minGpuTier: 3,
  minMemoryGb: 16,
  minVramGb: 8,
  textureWorkingSetGb: 8,
  minStorageGb: 1000,
  minStorageReadMb: 3000,
  efficiencyReferencePowerW: 350,
  minimumPowerHeadroomRatio: 1.2,
  minimumCoolingHeadroomRatio: 1.1,
  workloadWeights: { cpu: 0.2, gpu: 0.45, memory: 0.2, storage: 0.15 },
  scoreModelVersion: 2,
  maximumCaseVolumeLiters: 12,
};

export const ssdThermalChallenge: BuildChallenge = {
  id: 'BUILD-SSD-001',
  title: '热战区：压住素材盘温度',
  brief: '长时间读取 4K 游戏素材时，M.2 控制器因导热垫错位而持续降速。组好高负载整机，选对 NVMe 散热片，让同一素材流稳定通过。',
  scenario: '持续 4K 素材读取与场景流送',
  minCpuTier: 3,
  minGpuTier: 3,
  minMemoryGb: 32,
  minVramGb: 8,
  textureWorkingSetGb: 8,
  minStorageGb: 2000,
  minStorageReadMb: 4000,
  efficiencyReferencePowerW: 500,
  minimumPowerHeadroomRatio: 1.2,
  minimumCoolingHeadroomRatio: 1.2,
  workloadWeights: { cpu: 0.2, gpu: 0.2, memory: 0.2, storage: 0.4 },
  scoreModelVersion: 2,
  requiredComponentCategories: ['ssdCooling'],
  minimumStorageHeatsinkEfficiencyPercent: 90,
};

export const displaySignalChallenge: BuildChallenge = {
  id: 'BUILD-DISPLAY-001',
  title: '决胜画面：打通 1440p 高刷信号链',
  brief: '战队显卡已达到任务性能等级，但训练屏只有 60 Hz。更换显示器和视频线，打通从 GPU 到面板的输出链路；渲染帧率、刷新率与分辨率要分别看。',
  scenario: '1440p 高画质竞技 · 高刷新画面输出',
  minCpuTier: 2,
  minGpuTier: 3,
  minMemoryGb: 16,
  minVramGb: 8,
  textureWorkingSetGb: 8,
  minStorageGb: 1000,
  minStorageReadMb: 3000,
  efficiencyReferencePowerW: 360,
  minimumPowerHeadroomRatio: 1.2,
  minimumCoolingHeadroomRatio: 1.1,
  workloadWeights: { cpu: 0.2, gpu: 0.45, memory: 0.2, storage: 0.15 },
  scoreModelVersion: 2,
  requiredComponentCategories: ['monitor', 'videoCable'],
  minimumDisplayWidthPx: 2560,
  minimumDisplayHeightPx: 1440,
  minimumDisplayRefreshHz: 144,
};

export const vrmSustainedChallenge: BuildChallenge = {
  id: 'BUILD-VRM-001',
  title: '稳帧核心：压住主板供电温度',
  brief: '处理器与显卡型号都达标，但连续高负载时 CPU 仍掉速。观察主板 VRM 供电区温度和功率限制，选一块能持续喂饱 CPU 的主板。',
  scenario: '85% CPU 持续负载 · VRM 热管理',
  minCpuTier: 3,
  minGpuTier: 3,
  minMemoryGb: 16,
  minVramGb: 8,
  textureWorkingSetGb: 8,
  minStorageGb: 1000,
  minStorageReadMb: 3000,
  efficiencyReferencePowerW: 360,
  minimumPowerHeadroomRatio: 1.2,
  minimumCoolingHeadroomRatio: 1.1,
  workloadWeights: { cpu: 0.4, gpu: 0.3, memory: 0.15, storage: 0.15 },
  scoreModelVersion: 2,
  targetCpuLoadPercent: 85,
  minimumVrmCoolingEfficiencyPercent: 90,
};

export const pcieExpansionChallenge: BuildChallenge = {
  id: 'BUILD-PCIE-001',
  title: '扩展战区：采集卡别抢 GPU 通道',
  brief: '直播小队要为整机加装 PCIe 采集卡。看清扩展槽的电气通道和主板资源分配：卡能插进去，不代表 GPU 仍有足够通道。',
  scenario: '直播采集 · PCIe 通道拓扑',
  minCpuTier: 3,
  minGpuTier: 3,
  minMemoryGb: 16,
  minVramGb: 8,
  textureWorkingSetGb: 8,
  minStorageGb: 1000,
  minStorageReadMb: 3000,
  efficiencyReferencePowerW: 420,
  minimumPowerHeadroomRatio: 1.2,
  minimumCoolingHeadroomRatio: 1.1,
  workloadWeights: { cpu: 0.25, gpu: 0.4, memory: 0.2, storage: 0.15 },
  scoreModelVersion: 2,
  requiredComponentCategories: ['captureCard'],
  minimumGpuPcieLanesWithCaptureCard: 16,
  minimumCaptureCardThroughputMbps: 900,
};

export const storageTopologyChallenge: BuildChallenge = {
  id: 'BUILD-STORAGE-001',
  title: '双盘补给线：装 NVMe 别断 SATA 系统盘',
  brief: '保留战区系统 SATA 盘的同时，为素材库增加一块高速 NVMe。先明确系统盘接在主板的哪个 SATA 端口，再核对 M.2_2 是否会禁用它；加装能插上，也要确认原盘仍在线。',
  scenario: '双盘扩容 · M.2 与 SATA 资源共享',
  minCpuTier: 3,
  minGpuTier: 3,
  minMemoryGb: 16,
  minVramGb: 8,
  textureWorkingSetGb: 8,
  minStorageGb: 1000,
  minStorageReadMb: 550,
  efficiencyReferencePowerW: 420,
  minimumPowerHeadroomRatio: 1.2,
  minimumCoolingHeadroomRatio: 1.1,
  workloadWeights: { cpu: 0.2, gpu: 0.25, memory: 0.15, storage: 0.4 },
  scoreModelVersion: 2,
  requiredComponentCategories: ['secondaryStorage'],
  minimumSecondaryStorageReadMb: 4000,
  primarySataPort: 2,
  primarySataPortOptions: [1, 2, 3, 4, 5, 6],
};

export const networkUplinkChallenge: BuildChallenge = {
  id: 'BUILD-NETWORK-001',
  title: '战术中继：打通稳定回传链路',
  brief: '战队需要上传 4K 战局并维持低延迟指挥。比较网卡标称速率、实际可用吞吐与无线信号；无线方案别忘了接好两根天线。',
  scenario: '战术数据回传 · 网络吞吐与信号质量',
  minCpuTier: 2,
  minGpuTier: 2,
  minMemoryGb: 16,
  minVramGb: 8,
  textureWorkingSetGb: 8,
  minStorageGb: 1000,
  minStorageReadMb: 3000,
  efficiencyReferencePowerW: 380,
  minimumPowerHeadroomRatio: 1.2,
  minimumCoolingHeadroomRatio: 1.1,
  workloadWeights: { cpu: 0.2, gpu: 0.35, memory: 0.2, storage: 0.25 },
  scoreModelVersion: 2,
  requiredComponentCategories: ['networkAdapter', 'networkAntenna'],
  minimumNetworkThroughputMbps: 1200,
  maximumNetworkLatencyMs: 18,
};

export const integratedGraphicsPracticeChallenge: BuildChallenge = {
  id: 'BUILD-IGPU-001',
  title: '轻量工作站 · 用集显点亮',
  brief: '为轻量办公与影音工作站选择图形路径。尝试集显、独显和单条内存，检查主板视频输出与共享内存带宽，再提交本地练习。',
  scenario: '桌面集显 · 双通道与显示输出',
  deviceFormFactor: 'desktop',
  allowIntegratedGraphics: true,
  minimumIntegratedMemoryChannels: 2,
  minCpuTier: 2,
  minGpuTier: 2,
  minMemoryGb: 16,
  minVramGb: 0,
  textureWorkingSetGb: 0.5,
  minStorageGb: 1000,
  minStorageReadMb: 3000,
  efficiencyReferencePowerW: 200,
  minimumPowerHeadroomRatio: 1.2,
  minimumCoolingHeadroomRatio: 1.1,
  workloadWeights: { cpu: 0.25, gpu: 0.25, memory: 0.35, storage: 0.15 },
  scoreModelVersion: 2,
};

export const memoryBandwidthPracticeChallenge: BuildChallenge = {
  id: 'BUILD-BANDWIDTH-001',
  title: '数据洪流 · 内存带宽挑战',
  brief: '为数据处理工作站配置内存。比较单条、双条与传输速率，达到教学带宽目标后提交练习。容量和带宽分别达标。',
  scenario: '桌面工作站 · 内存带宽至少 70 GB/s',
  deviceFormFactor: 'desktop',
  minimumMemoryBandwidthGBs: 70,
  minCpuTier: 2, minGpuTier: 2, minMemoryGb: 32, minVramGb: 8, textureWorkingSetGb: 8,
  minStorageGb: 1000, minStorageReadMb: 3000, efficiencyReferencePowerW: 360,
  minimumPowerHeadroomRatio: 1.2, minimumCoolingHeadroomRatio: 1.1,
  workloadWeights: { cpu: 0.2, gpu: 0.2, memory: 0.45, storage: 0.15 },
  scoreModelVersion: 2,
};

export const storageLinkPracticeChallenge: BuildChallenge = {
  id: 'BUILD-STORLINK-001',
  title: '素材中转站 · 存储链路挑战',
  brief: '为素材工作站配置主存储。比较 SSD 标称顺序读取与主板链路上限，选择协议匹配且能达到教学吞吐目标的组合。',
  scenario: '桌面素材工作站 · 链路读取至少 4,000 MB/s',
  deviceFormFactor: 'desktop',
  storageLinkModel: 1,
  minCpuTier: 2, minGpuTier: 2, minMemoryGb: 16, minVramGb: 8, textureWorkingSetGb: 8,
  minStorageGb: 1000, minStorageReadMb: 4000, efficiencyReferencePowerW: 360,
  minimumPowerHeadroomRatio: 1.2, minimumCoolingHeadroomRatio: 1.1,
  workloadWeights: { cpu: 0.2, gpu: 0.25, memory: 0.15, storage: 0.4 },
  scoreModelVersion: 2,
};

export const buildChallenges = [starterBuildChallenge, vramSurvivalChallenge, graduationChallenge, laptopFieldOpsChallenge, caseAirflowChallenge, powerCablingChallenge, ssdThermalChallenge, displaySignalChallenge, vrmSustainedChallenge, pcieExpansionChallenge, storageTopologyChallenge, networkUplinkChallenge, integratedGraphicsPracticeChallenge, memoryBandwidthPracticeChallenge, storageLinkPracticeChallenge];
