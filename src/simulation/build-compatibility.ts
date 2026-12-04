import {
  getHardwarePart,
  hardwareCategories,
  type BuildChallenge,
  type BuildEvaluation,
  type BuildSubmission,
  type BuildSelection,
  type HardwareCategory,
  type HardwareCatalogVersion,
  CURRENT_HARDWARE_CATALOG_VERSION,
} from '../content/hardware.ts';

export type BuildIssueKind = 'compatibility' | 'requirement';

export type BuildIssue = {
  id: string;
  kind: BuildIssueKind;
  category?: HardwareCategory;
  title: string;
  detail: string;
};

export type BuildInsight = {
  id: string;
  title: string;
  detail: string;
};

export type BuildReport = BuildEvaluation & {
  passed: boolean;
  score: number;
  issues: BuildIssue[];
  insights: BuildInsight[];
  platformMemoryLimitGb: number;
  memoryChannelsSupported: number;
  activeMemoryChannels: number;
  memorySlotsUsed: number;
  memorySlotsTotal: number;
};

export function hasBuildResultForRules(
  result: BuildSubmission | undefined,
  challenge: BuildChallenge,
  contentVersion: string,
  catalogVersion: HardwareCatalogVersion = CURRENT_HARDWARE_CATALOG_VERSION,
): result is BuildSubmission {
  return Boolean(result &&
    result.contentVersion === contentVersion &&
    result.hardwareCatalogVersion === catalogVersion &&
    result.challengeSnapshot?.id === challenge.id &&
    (result.challengeSnapshot?.scoreModelVersion ?? 1) === (challenge.scoreModelVersion ?? 1));
}

export function selectBuildPersonalBest(
  previous: BuildSubmission | undefined,
  candidate: BuildSubmission,
): BuildSubmission {
  const challenge = candidate.challengeSnapshot;
  const contentVersion = candidate.contentVersion;
  const catalogVersion = candidate.hardwareCatalogVersion;
  if (!challenge || !contentVersion || catalogVersion === undefined ||
      !hasBuildResultForRules(previous, challenge, contentVersion, catalogVersion)) return candidate;
  return previous.score >= candidate.score ? previous : candidate;
}

const clamp = (value: number, min = 0, max = 100) => Math.max(min, Math.min(max, value));
const ratioScore = (actual: number, required: number) => clamp(Math.round(actual / Math.max(required, 1) * 100));
const headroomScore = (actual: number, required: number) => clamp(Math.round(70 + (actual / Math.max(required, 1) - 1) * 60));

export function evaluateBuild(
  selection: BuildSelection,
  challenge: BuildChallenge,
  catalogVersion: HardwareCatalogVersion = CURRENT_HARDWARE_CATALOG_VERSION,
): BuildReport {
  const issues: BuildIssue[] = [];
  const insights: BuildInsight[] = [];
  const cpu = getHardwarePart('cpu', selection.cpu, catalogVersion);
  const motherboard = getHardwarePart('motherboard', selection.motherboard, catalogVersion);
  const memory = getHardwarePart('memory', selection.memory, catalogVersion);
  const gpu = getHardwarePart('gpu', selection.gpu, catalogVersion);
  const storage = getHardwarePart('storage', selection.storage, catalogVersion);
  const cooler = getHardwarePart('cooler', selection.cooler, catalogVersion);
  const psu = getHardwarePart('psu', selection.psu, catalogVersion);
  const pcCase = getHardwarePart('case', selection.case, catalogVersion);
  const operatingSystem = getHardwarePart('operatingSystem', selection.operatingSystem, catalogVersion);
  const platformMemoryLimits = [
    cpu?.maxMemoryGb,
    motherboard?.maxMemoryGb,
    operatingSystem?.maxUsableMemoryGb,
  ].filter((limit): limit is number => typeof limit === 'number' && Number.isFinite(limit) && limit > 0);
  const platformMemoryLimitGb = platformMemoryLimits.length > 0
    ? Math.min(...platformMemoryLimits)
    : 0;
  const usableMemoryGb = Math.min(memory?.capacityGb ?? 0, platformMemoryLimitGb);
  const memoryChannelsSupported = Math.min(cpu?.memoryChannels ?? 0, motherboard?.memoryChannels ?? 0);
  const activeMemoryChannels = Math.min(memoryChannelsSupported, memory?.sticks ?? 0);
  const memorySlotsUsed = memory?.sticks ?? 0;
  const memorySlotsTotal = motherboard?.memorySlots ?? 0;
  const estimatedSystemPowerW = (cpu?.tdpW ?? 0) + (gpu?.tdpW ?? 0) + 100;
  const powerHeadroomW = (psu?.wattageW ?? 0) - estimatedSystemPowerW;

  for (const { id, label } of hardwareCategories) {
    if (!getHardwarePart(id, selection[id])) {
      issues.push({
        id: `missing-${id}`,
        kind: 'compatibility',
        category: id,
        title: `尚未选择${label}`,
        detail: `请为${label}选择一项配置后再检查整机。`,
      });
    }
  }

  if (cpu && motherboard && cpu.socket !== motherboard.socket) {
    issues.push({ id: 'cpu-socket', kind: 'compatibility', category: 'motherboard', title: '处理器与主板插槽不匹配', detail: `${cpu.name} 使用 ${cpu.socket}，而 ${motherboard.name} 提供 ${motherboard.socket} 插槽。` });
  }
  if (cpu && motherboard && !cpu.memoryGenerations.includes(motherboard.memoryGeneration)) {
    issues.push({ id: 'cpu-memory-generation', kind: 'compatibility', category: 'cpu', title: '处理器内存控制器不支持这代内存', detail: `${cpu.name} 的内存控制器支持 ${cpu.memoryGenerations.join(' / ')}，当前主板提供 ${motherboard.memoryGeneration}。` });
  }
  if (memory && motherboard && memory.generation !== motherboard.memoryGeneration) {
    issues.push({ id: 'memory-generation', kind: 'compatibility', category: 'memory', title: '内存代际与主板不兼容', detail: `${motherboard.name} 只支持 ${motherboard.memoryGeneration}，当前选择的是 ${memory.generation}。` });
  }
  if (memory && motherboard && memory.sticks > motherboard.memorySlots) {
    issues.push({ id: 'memory-slots', kind: 'compatibility', category: 'memory', title: '内存条数量超过主板插槽数', detail: `主板有 ${motherboard.memorySlots} 个内存插槽，当前套装需要 ${memory.sticks} 个。` });
  }
  if (memory && cpu && memory.capacityGb > cpu.maxMemoryGb) {
    issues.push({ id: 'cpu-memory-limit', kind: 'compatibility', category: 'cpu', title: '内存容量超过处理器控制器上限', detail: `${cpu.name} 的官方规格列出最多支持 ${cpu.maxMemoryGb} GB；当前内存套装为 ${memory.capacityGb} GB。` });
  }
  if (memory && motherboard && memory.capacityGb > motherboard.maxMemoryGb) {
    issues.push({ id: 'motherboard-memory-limit', kind: 'compatibility', category: 'motherboard', title: '内存容量超过主板支持上限', detail: `${motherboard.name} 的教学规格上限为 ${motherboard.maxMemoryGb} GB，当前套装为 ${memory.capacityGb} GB。` });
  }

  if (storage && motherboard && storage.interface === 'M.2 NVMe' && motherboard.m2Slots < 1) {
    issues.push({ id: 'storage-m2', kind: 'compatibility', category: 'storage', title: '主板没有可用的 M.2 插槽', detail: '当前固态硬盘使用 M.2 NVMe 接口，需要主板提供 M.2 插槽。' });
  }
  if (storage && motherboard && storage.interface === 'SATA' && motherboard.sataPorts < 1) {
    issues.push({ id: 'storage-sata', kind: 'compatibility', category: 'storage', title: '主板没有可用的 SATA 接口', detail: '当前硬盘使用 SATA 接口，需要主板提供 SATA 端口。' });
  }
  if (cpu && cooler && !cooler.sockets.includes(cpu.socket)) {
    issues.push({ id: 'cooler-socket', kind: 'compatibility', category: 'cooler', title: '散热器扣具与处理器插槽不匹配', detail: `${cooler.name} 不支持 ${cpu.socket} 插槽。` });
  }
  if (cpu && cooler && cooler.capacityW < cpu.tdpW) {
    issues.push({ id: 'cooler-capacity', kind: 'compatibility', category: 'cooler', title: '散热器能力不足', detail: `处理器热设计功耗为 ${cpu.tdpW} W，散热器额定能力为 ${cooler.capacityW} W。` });
  }
  if (motherboard && pcCase && !pcCase.formFactors.includes(motherboard.formFactor)) {
    issues.push({ id: 'case-board-size', kind: 'compatibility', category: 'case', title: '主板尺寸无法装入机箱', detail: `${pcCase.name} 不支持 ${motherboard.formFactor} 主板。` });
  }
  if (gpu && pcCase && gpu.lengthMm > pcCase.gpuClearanceMm) {
    issues.push({ id: 'gpu-clearance', kind: 'compatibility', category: 'case', title: '显卡长度超过机箱空间', detail: `显卡长 ${gpu.lengthMm} mm，机箱限长 ${pcCase.gpuClearanceMm} mm。` });
  }
  if (cooler && pcCase && cooler.heightMm > pcCase.coolerClearanceMm) {
    issues.push({ id: 'cooler-clearance', kind: 'compatibility', category: 'case', title: '散热器高度超过机箱限高', detail: `散热器高 ${cooler.heightMm} mm，机箱限高 ${pcCase.coolerClearanceMm} mm。` });
  }
  if (gpu && psu && psu.wattageW < gpu.requiredPsuW) {
    issues.push({ id: 'psu-wattage', kind: 'requirement', category: 'psu', title: '低于显卡厂商的整机电源建议', detail: `这款显卡的厂商系统电源建议为 ${gpu.requiredPsuW} W，当前选择 ${psu.wattageW} W。此数值按参考整机给出，不是显卡自身耗电量，也不能单独证明低于建议值就无法运行；请结合整机功耗、峰值和电源品质核对。教学挑战要求达到该建议线。` });
  }
  if (psu && powerHeadroomW >= 0 && psu.wattageW / Math.max(estimatedSystemPowerW, 1) < challenge.minimumPowerHeadroomRatio) {
    const ratio = psu.wattageW / Math.max(estimatedSystemPowerW, 1);
    insights.push({
      id: 'psu-headroom-tight',
      title: '电源能带动整机，但余量偏紧',
      detail: `额定功率与教学负载估算的比例约 ${ratio.toFixed(2)}×，低于本任务稳定性目标 ${challenge.minimumPowerHeadroomRatio.toFixed(2)}×。当前没有超载，但留给负载波动的缓冲较少；更高额定功率会提升稳定性评分。`,
    });
  }
  if (psu && powerHeadroomW < 0) {
    issues.push({ id: 'psu-system-overload', kind: 'compatibility', category: 'psu', title: '整机估算负载超过电源额定功率', detail: `教学模型估算 CPU、GPU 与其他部件约需 ${estimatedSystemPowerW} W，当前电源额定 ${psu.wattageW} W，余量 ${powerHeadroomW} W。` });
  }
  if (gpu && psu && !psu.connectors.includes(gpu.powerConnector)) {
    issues.push({ id: 'psu-connector', kind: 'compatibility', category: 'psu', title: '电源缺少显卡供电接口', detail: `显卡需要 ${gpu.powerConnector} 供电接口，当前电源未提供。` });
  }
  if (cpu && cpu.tier < challenge.minCpuTier) {
    issues.push({ id: 'cpu-target', kind: 'requirement', category: 'cpu', title: '处理器未达到目标性能', detail: `本任务要求处理器性能等级至少为 ${challenge.minCpuTier}。` });
  }
  if (gpu && gpu.tier < challenge.minGpuTier) {
    issues.push({ id: 'gpu-target', kind: 'requirement', category: 'gpu', title: '显卡未达到目标性能', detail: `本任务要求显卡性能等级至少为 ${challenge.minGpuTier}。` });
  }
  if (memory && memory.capacityGb < challenge.minMemoryGb) {
    issues.push({ id: 'memory-target', kind: 'requirement', category: 'memory', title: '内存容量未达到任务要求', detail: `至少需要 ${challenge.minMemoryGb} GB 内存，当前为 ${memory.capacityGb} GB。` });
  }
  if (memory && operatingSystem && usableMemoryGb < challenge.minMemoryGb) {
    issues.push({
      id: 'operating-system-memory-limit',
      kind: 'requirement',
      category: 'operatingSystem',
      title: '系统可用内存达不到本局要求',
      detail: `已安装 ${memory.capacityGb} GB 内存，但当前 ${operatingSystem.architecture} 系统在教学模型中最多可用 ${usableMemoryGb} GB；本任务至少需要 ${challenge.minMemoryGb} GB 可用内存。更换为可寻址容量足够的系统后再复测。`,
    });
  }
  if (memory && cpu && motherboard && memoryChannelsSupported > activeMemoryChannels) {
    insights.push({
      id: 'single-channel-memory',
      title: '容量够用，但内存只启用单通道',
      detail: `${memory.name} 使用 ${memory.sticks} 条内存；${cpu.name} 与主板支持 ${memoryChannelsSupported} 通道，${motherboard.memorySlots} 个插槽按每通道 ${motherboard.memorySlotsPerChannel} 个插槽布局。当前只启用 ${activeMemoryChannels} 个通道，内存带宽低于对称双通道；换成两条容量相同的套装，并按主板推荐槽位安装后可启用双通道。`,
    });
  }
  if (gpu && gpu.vramGb < challenge.minVramGb) {
    issues.push({
      id: 'vram-target',
      kind: 'requirement',
      category: 'gpu',
      title: '显卡自己的显存装不下本局纹理',
      detail: `本局纹理工作集约 ${challenge.textureWorkingSetGb} GB，当前显卡只有 ${gpu.vramGb} GB 显存。即使系统内存有 ${memory?.capacityGb ?? 0} GB，也不能直接合并成显存；溢出会让纹理等待数据回传。`,
    });
  }
  if (storage && storage.capacityGb < challenge.minStorageGb) {
    issues.push({ id: 'storage-target', kind: 'requirement', category: 'storage', title: '存储空间未达到任务要求', detail: `至少需要 ${challenge.minStorageGb} GB，当前为 ${storage.capacityGb} GB。` });
  }
  if (storage && storage.readSpeedMb < challenge.minStorageReadMb) {
    issues.push({ id: 'storage-speed-target', kind: 'requirement', category: 'storage', title: '存储响应能力未达到任务要求', detail: `本任务需要约 ${challenge.minStorageReadMb.toLocaleString('zh-CN')} MB/s 读取能力，当前为 ${storage.readSpeedMb.toLocaleString('zh-CN')} MB/s。` });
  }

  if (cpu && gpu && gpu.tier > cpu.tier && challenge.workloadWeights.gpu >= challenge.workloadWeights.cpu * 1.5) {
    insights.push({
      id: 'gpu-heavy-cpu-gap',
      title: 'CPU 可能先限制显卡发挥',
      detail: `本任务的图形工作权重为 ${Math.round(challenge.workloadWeights.gpu * 100)}%，明显高于 CPU 的 ${Math.round(challenge.workloadWeights.cpu * 100)}%；当前 CPU 等级 ${cpu.tier} 低于 GPU 等级 ${gpu.tier}。在高帧率场景里，CPU 供给可能先到上限，让部分显卡能力闲置。可比较更高一级处理器的整机得分；这条情报不阻止当前配置交付。`,
    });
  } else if (cpu && gpu && cpu.tier > gpu.tier && challenge.workloadWeights.cpu >= challenge.workloadWeights.gpu * 1.5) {
    insights.push({
      id: 'cpu-heavy-gpu-gap',
      title: 'GPU 可能限制本任务的处理速度',
      detail: `本任务更偏处理器工作，CPU 等级 ${cpu.tier} 高于 GPU 等级 ${gpu.tier}；若素材预览或特效渲染增加，图形处理可能成为下一处瓶颈。可比较更高一级显卡的整机得分；这条情报不阻止当前配置交付。`,
    });
  }

  const scoreMetric = challenge.scoreModelVersion === 2 ? headroomScore : ratioScore;
  const cpuScore = cpu ? scoreMetric(cpu.tier, challenge.minCpuTier) : 0;
  const gpuScore = gpu ? scoreMetric(gpu.tier, challenge.minGpuTier) : 0;
  const channelScore = memoryChannelsSupported > 0 ? ratioScore(activeMemoryChannels, memoryChannelsSupported) : 0;
  const memoryScore = Math.round(scoreMetric(usableMemoryGb, challenge.minMemoryGb) * channelScore / 100);
  const storageCapacityScore = storage ? scoreMetric(storage.capacityGb, challenge.minStorageGb) : 0;
  const storageSpeedScore = storage ? scoreMetric(storage.readSpeedMb, challenge.minStorageReadMb) : 0;
  const storageScore = Math.min(storageCapacityScore, storageSpeedScore);
  const performanceScore = Math.round(
    cpuScore * challenge.workloadWeights.cpu +
    gpuScore * challenge.workloadWeights.gpu +
    memoryScore * challenge.workloadWeights.memory +
    storageScore * challenge.workloadWeights.storage,
  );
  const powerStabilityScore = psu ? scoreMetric(psu.wattageW / Math.max(estimatedSystemPowerW, 1), challenge.minimumPowerHeadroomRatio) : 0;
  const coolingStabilityScore = cpu && cooler ? scoreMetric(cooler.capacityW / Math.max(cpu.tdpW, 1), challenge.minimumCoolingHeadroomRatio) : 0;
  const stabilityScore = Math.round((powerStabilityScore + coolingStabilityScore) / 2);
  const efficiencyScore = estimatedSystemPowerW > 0
    ? clamp(Math.round(challenge.efficiencyReferencePowerW / estimatedSystemPowerW * 100))
    : 0;
  const passed = issues.length === 0;
  const score = Math.round(performanceScore * 0.5 + stabilityScore * 0.3 + efficiencyScore * 0.2);
  const evaluation: BuildEvaluation = {
    performanceScore,
    stabilityScore,
    efficiencyScore,
    estimatedSystemPowerW,
    powerHeadroomW,
    usableMemoryGb,
  };
  return { ...evaluation, passed, score, issues, insights, platformMemoryLimitGb, memoryChannelsSupported, activeMemoryChannels, memorySlotsUsed, memorySlotsTotal };
}
