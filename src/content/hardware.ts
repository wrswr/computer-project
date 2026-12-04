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

export type HardwarePartBase<C extends HardwareCategory> = {
  id: string;
  category: C;
  name: string;
  summary: string;
  detail: string;
  specSourceUrl?: string;
  specCheckedAt?: string;
};

export type HardwareCatalogVersion = 1 | 2;
export const CURRENT_HARDWARE_CATALOG_VERSION: HardwareCatalogVersion = 2;

export type CpuPart = HardwarePartBase<'cpu'> & {
  socket: string;
  tier: number;
  cores: number;
  tdpW: number;
  memoryGenerations: Array<'DDR4' | 'DDR5'>;
  memoryChannels: number;
  maxMemoryGb: number;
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
};
export type MemoryPart = HardwarePartBase<'memory'> & {
  generation: 'DDR4' | 'DDR5';
  capacityGb: number;
  sticks: number;
};
export type GpuPart = HardwarePartBase<'gpu'> & {
  tier: number;
  vramGb: number;
  lengthMm: number;
  tdpW: number;
  requiredPsuW: number;
  powerConnector: '8-pin' | '12VHPWR';
};
export type StoragePart = HardwarePartBase<'storage'> & {
  interface: 'M.2 NVMe' | 'SATA';
  capacityGb: number;
  readSpeedMb: number;
};
export type CoolerPart = HardwarePartBase<'cooler'> & {
  sockets: string[];
  capacityW: number;
  heightMm: number;
};
export type PsuPart = HardwarePartBase<'psu'> & {
  wattageW: number;
  connectors: string[];
};
export type CasePart = HardwarePartBase<'case'> & {
  formFactors: Array<'Mini-ITX' | 'mATX' | 'ATX'>;
  gpuClearanceMm: number;
  coolerClearanceMm: number;
};

export type OperatingSystemPart = HardwarePartBase<'operatingSystem'> & {
  architecture: '32-bit' | '64-bit';
  maxUsableMemoryGb: number;
};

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

type PartOf<C extends HardwareCategory> = Extract<HardwarePart, { category: C }>;

export type BuildSelection = Record<HardwareCategory, string>;

export type BuildEvaluation = {
  performanceScore: number;
  stabilityScore: number;
  efficiencyScore: number;
  estimatedSystemPowerW: number;
  powerHeadroomW: number;
  usableMemoryGb: number;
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

export const hardwareCatalog = {
  cpu: [
    {
      id: 'cpu-i5-12400f', category: 'cpu', name: 'Core i5-12400F',
      summary: 'LGA1700 · 6 核 · 65 W · 性能等级 2',
      detail: '适合主流游戏与日常多任务；内存控制器最多双通道、128 GB，具体 DDR4/DDR5 取决于主板。', socket: 'LGA1700', tier: 2, cores: 6, tdpW: 65,
      memoryGenerations: ['DDR4', 'DDR5'], memoryChannels: 2, maxMemoryGb: 128,
      specSourceUrl: 'https://www.intel.com/content/www/us/en/products/sku/134587/intel-core-i512400f-processor-18m-cache-up-to-4-40-ghz/specifications.html',
      specCheckedAt: '2026-12-04',
    },
    {
      id: 'cpu-r5-7500f', category: 'cpu', name: 'Ryzen 5 7500F',
      summary: 'AM5 · 6 核 · 65 W · 性能等级 3',
      detail: '新平台的主流游戏处理器；内存控制器最多双通道、128 GB，只支持 DDR5。', socket: 'AM5', tier: 3, cores: 6, tdpW: 65,
      memoryGenerations: ['DDR5'], memoryChannels: 2, maxMemoryGb: 128,
      specSourceUrl: 'https://www.amd.com/en/products/processors/desktops/ryzen/7000-series/amd-ryzen-5-7500f.html',
      specCheckedAt: '2026-12-04',
    },
  ] satisfies CpuPart[],
  motherboard: [
    {
      id: 'board-b660m-d4', category: 'motherboard', name: 'B660M DDR4',
      summary: 'LGA1700 · mATX · DDR4 · 双通道 · 4 个插槽',
      detail: '支持第 12 代 LGA1700 处理器与 DDR4 内存。', socket: 'LGA1700', formFactor: 'mATX',
      memoryGeneration: 'DDR4', memoryChannels: 2, memorySlotsPerChannel: 2, memorySlots: 4, maxMemoryGb: 128, m2Slots: 2, sataPorts: 4,
    },
    {
      id: 'board-b650m-d5', category: 'motherboard', name: 'B650M DDR5',
      summary: 'AM5 · mATX · DDR5 · 双通道 · 4 个插槽',
      detail: '支持 AM5 处理器与 DDR5 内存。', socket: 'AM5', formFactor: 'mATX',
      memoryGeneration: 'DDR5', memoryChannels: 2, memorySlotsPerChannel: 2, memorySlots: 4, maxMemoryGb: 128, m2Slots: 2, sataPorts: 4,
    },
  ] satisfies MotherboardPart[],
  memory: [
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
  ] satisfies GpuPart[],
  storage: [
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
  ] satisfies CoolerPart[],
  psu: [
    {
      id: 'psu-450', category: 'psu', name: '450 W 电源',
      summary: '额定 450 W · 8-pin 显卡供电', detail: '适合低功耗入门配置。', wattageW: 450, connectors: ['8-pin'],
    },
    {
      id: 'psu-650', category: 'psu', name: '650 W 电源',
      summary: '额定 650 W · 8-pin / 12VHPWR', detail: '为主流独立显卡留出足够供电余量。', wattageW: 650, connectors: ['8-pin', '12VHPWR'],
    },
  ] satisfies PsuPart[],
  case: [
    {
      id: 'case-compact', category: 'case', name: '紧凑型 mATX 机箱',
      summary: '支持 Mini-ITX / mATX · 显卡限长 255 mm · 散热器限高 155 mm',
      detail: '占地较小，长显卡可能无法安装。', formFactors: ['Mini-ITX', 'mATX'], gpuClearanceMm: 255, coolerClearanceMm: 155,
    },
    {
      id: 'case-mid-tower', category: 'case', name: '中塔机箱',
      summary: '支持 Mini-ITX / mATX / ATX · 显卡限长 330 mm · 散热器限高 170 mm',
      detail: '为扩展卡和塔式散热器留出更大安装空间。', formFactors: ['Mini-ITX', 'mATX', 'ATX'], gpuClearanceMm: 330, coolerClearanceMm: 170,
    },
  ] satisfies CasePart[],
  operatingSystem: [
    { id: 'os-training-64', category: 'operatingSystem', name: 'PC WORLD 64 位训练系统', summary: '64 位 · 教学可用内存上限 128 GB', detail: '可使用本挑战要求的内存空间；此处上限是简化的教学模型。', architecture: '64-bit', maxUsableMemoryGb: 128 },
    { id: 'os-training-32', category: 'operatingSystem', name: 'PC WORLD 32 位旧系统', summary: '32 位 · 教学可用内存上限约 4 GB', detail: '旧式 32 位客户端可受地址空间限制；内存条仍已安装，但超出部分不能直接供系统使用。此处为简化教学模型。', architecture: '32-bit', maxUsableMemoryGb: 4 },
  ] satisfies OperatingSystemPart[],
} satisfies Record<HardwareCategory, HardwarePart[]>;

export const defaultBuildSelection: BuildSelection = {
  operatingSystem: 'os-training-64',
  cpu: 'cpu-i5-12400f',
  motherboard: 'board-b660m-d4',
  memory: 'memory-ddr5-32',
  gpu: 'gpu-rx-7600',
  storage: 'storage-nvme-512',
  cooler: 'cooler-stock',
  psu: 'psu-450',
  case: 'case-compact',
};

export function getHardwarePart<C extends HardwareCategory>(
  category: C,
  id: string,
  catalogVersion: HardwareCatalogVersion = CURRENT_HARDWARE_CATALOG_VERSION,
): PartOf<C> | undefined {
  const part = hardwareCatalog[category].find((item) => item.id === id);
  if (!part) return undefined;
  if (catalogVersion === 1 && category === 'gpu') {
    const legacyRules: Record<string, Partial<GpuPart>> = {
      'gpu-rtx-3050': { lengthMm: 242, requiredPsuW: 450 },
      'gpu-rtx-4060': { lengthMm: 242, requiredPsuW: 550 },
      'gpu-rx-7600': { lengthMm: 267, requiredPsuW: 550 },
    };
    return { ...part, ...legacyRules[id] } as PartOf<C>;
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

export const buildChallenges = [starterBuildChallenge, vramSurvivalChallenge, graduationChallenge];
