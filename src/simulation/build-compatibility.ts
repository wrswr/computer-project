import {
  getHardwarePart,
  getBuildHardwarePart,
  getBuildCategories,
  type BuildChallenge,
  type BuildEvaluation,
  type BuildSubmission,
  type BuildSelection,
  type BuildComponentCategory,
  type LaptopPlatformPart,
  type LaptopMemoryPart,
  type LaptopBatteryPart,
  type LaptopAdapterPart,
  type CaseCoolingPart,
  type PowerCablingPart,
  type SsdCoolingPart,
  type MonitorPart,
  type VideoCablePart,
  type CaptureCardPart,
  type SecondaryStoragePart,
  type NetworkAdapterPart,
  type NetworkAntennaPart,
  type HardwareCatalogVersion,
  CURRENT_HARDWARE_CATALOG_VERSION,
} from '../content/hardware.ts';
import { simulateStorageThermals } from './storage-thermal.ts';
import { resolveBuildGraphics } from './build-graphics.ts';
import { resolveBuildMemoryBandwidth } from './build-memory-bandwidth.ts';
import { resolveBuildStorageLink } from './build-storage-link.ts';
import { assessRtx4070SuperFeAdapterPath } from './build-gpu-power.ts';
export { resolveBuildMemoryBandwidth } from './build-memory-bandwidth.ts';
export { resolveBuildGraphics, type BuildGraphicsResolution } from './build-graphics.ts';

export type BuildIssueKind = 'compatibility' | 'requirement';

export type BuildIssue = {
  id: string;
  kind: BuildIssueKind;
  category?: BuildComponentCategory;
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
  if (challenge.deviceFormFactor === 'laptop') {
    return evaluateLaptopBuild(selection, challenge, catalogVersion);
  }
  const issues: BuildIssue[] = [];
  const insights: BuildInsight[] = [];
  const cpu = getHardwarePart('cpu', selection.cpu, catalogVersion);
  const motherboard = getHardwarePart('motherboard', selection.motherboard, catalogVersion);
  const memory = getHardwarePart('memory', selection.memory, catalogVersion);
  const integratedSelected = selection.gpu === 'gpu-integrated';
  const gpu = integratedSelected ? undefined : getHardwarePart('gpu', selection.gpu, catalogVersion);
  const graphics = resolveBuildGraphics(selection, catalogVersion);
  const integratedAllowed = catalogVersion >= 14 && challenge.allowIntegratedGraphics === true;
  const storage = getHardwarePart('storage', selection.storage, catalogVersion);
  const cooler = getHardwarePart('cooler', selection.cooler, catalogVersion);
  const psu = getHardwarePart('psu', selection.psu, catalogVersion);
  const pcCase = getHardwarePart('case', selection.case, catalogVersion);
  const caseCooling = challenge.requiredComponentCategories?.includes('caseCooling')
    ? getBuildHardwarePart('caseCooling', selection.caseCooling ?? '', catalogVersion) as CaseCoolingPart | undefined
    : undefined;
  const powerCabling = challenge.requiredComponentCategories?.includes('powerCabling')
    ? getBuildHardwarePart('powerCabling', selection.powerCabling ?? '', catalogVersion) as PowerCablingPart | undefined
    : undefined;
  const gpuAdapterPath = assessRtx4070SuperFeAdapterPath({
    gpu,
    psu,
    powerCabling,
    challengeRequiresPowerCabling: challenge.requiredComponentCategories?.includes('powerCabling') === true,
    catalogVersion,
  });
  const verifiedGpuAdapterPath = gpuAdapterPath?.supported === true;
  const ssdCooling = challenge.requiredComponentCategories?.includes('ssdCooling')
    ? getBuildHardwarePart('ssdCooling', selection.ssdCooling ?? '', catalogVersion) as SsdCoolingPart | undefined
    : undefined;
  const monitor = challenge.requiredComponentCategories?.includes('monitor')
    ? getBuildHardwarePart('monitor', selection.monitor ?? '', catalogVersion) as MonitorPart | undefined
    : undefined;
  const videoCable = challenge.requiredComponentCategories?.includes('videoCable')
    ? getBuildHardwarePart('videoCable', selection.videoCable ?? '', catalogVersion) as VideoCablePart | undefined
    : undefined;
  const captureCard = challenge.requiredComponentCategories?.includes('captureCard')
    ? getBuildHardwarePart('captureCard', selection.captureCard ?? '', catalogVersion) as CaptureCardPart | undefined
    : undefined;
  const secondaryStorage = challenge.requiredComponentCategories?.includes('secondaryStorage')
    ? getBuildHardwarePart('secondaryStorage', selection.secondaryStorage ?? '', catalogVersion) as SecondaryStoragePart | undefined
    : undefined;
  const networkAdapter = challenge.requiredComponentCategories?.includes('networkAdapter')
    ? getBuildHardwarePart('networkAdapter', selection.networkAdapter ?? '', catalogVersion) as NetworkAdapterPart | undefined
    : undefined;
  const networkAntenna = challenge.requiredComponentCategories?.includes('networkAntenna')
    ? getBuildHardwarePart('networkAntenna', selection.networkAntenna ?? '', catalogVersion) as NetworkAntennaPart | undefined
    : undefined;
  const wifiNetwork = networkAdapter?.interface === 'Wi-Fi 6E';
  const networkSignalQualityPercent = wifiNetwork ? networkAntenna?.modeledSignalQualityPercent ?? 0 : 100;
  const networkThroughputMbps = networkAdapter
    ? Math.round(networkAdapter.usableThroughputMbps * networkSignalQualityPercent / 100)
    : undefined;
  const networkLatencyMs = networkAdapter
    ? Math.round((networkAdapter.baseLatencyMs + (wifiNetwork ? (100 - networkSignalQualityPercent) * 0.25 : 0)) * 10) / 10
    : undefined;
  const networkPacketLossPercent = networkAdapter
    ? Math.round((wifiNetwork ? (100 - networkSignalQualityPercent) * 0.32 : 0) * 10) / 10
    : undefined;
  const displayLinkConnected = Boolean(monitor && videoCable && monitor.connectors.includes(videoCable.connector));
  const displayWidthPx = displayLinkConnected ? Math.min(monitor!.resolutionWidthPx, videoCable!.maxWidthPx) : 0;
  const displayHeightPx = displayLinkConnected ? Math.min(monitor!.resolutionHeightPx, videoCable!.maxHeightPx) : 0;
  const displayRefreshHz = displayLinkConnected ? Math.min(monitor!.refreshHz, videoCable!.maxRefreshHz) : 0;
  const storageLink = catalogVersion >= 19 && challenge.id === 'BUILD-STORLINK-001' && challenge.storageLinkModel === 1
    ? resolveBuildStorageLink(selection, catalogVersion) : undefined;
  const storageThermals = ssdCooling && storage?.interface === 'M.2 NVMe' && (!storageLink || storageLink.valid)
    ? simulateStorageThermals(storageLink?.valid ? storageLink.effectiveReadMb : storage.readSpeedMb, challenge.minStorageReadMb * (1 + challenge.workloadWeights.storage * 0.25), ssdCooling.heatsinkEfficiencyPercent)
    : undefined;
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
  const vrmThermals = challenge.targetCpuLoadPercent !== undefined && challenge.minimumVrmCoolingEfficiencyPercent !== undefined &&
    cpu && motherboard?.vrmCoolingEfficiencyPercent !== undefined
    ? (() => {
      const temperatureC = clamp(35 + challenge.targetCpuLoadPercent * 0.75 + (1 - motherboard.vrmCoolingEfficiencyPercent / 100) * 85, 25, 180);
      const powerLimitPercent = temperatureC <= 105 ? 0 : clamp((temperatureC - 105) * 1.6, 0, 75);
      return {
        temperatureC: Math.round(temperatureC * 10) / 10,
        powerLimitPercent: Math.round(powerLimitPercent * 10) / 10,
        coolingEfficiencyPercent: motherboard.vrmCoolingEfficiencyPercent,
        effectiveCpuTier: Math.round(cpu.tier * (1 - powerLimitPercent / 100) * 100) / 100,
      };
    })()
    : undefined;

  for (const { id, label } of getBuildCategories(challenge)) {
    if (!getBuildHardwarePart(id, selection[id] ?? '', catalogVersion)) {
      issues.push({
        id: `missing-${id}`,
        kind: 'compatibility',
        category: id,
        title: `尚未选择${label}`,
        detail: `请为${label}选择一项配置后再检查整机。`,
      });
    }
  }

  if (integratedSelected) {
    if (!integratedAllowed) {
      issues.push({ id: 'integrated-graphics-not-allowed', kind: 'requirement', category: 'gpu', title: '本关需要独立显卡', detail: '此任务要求独显与独立显存，请选择独立显卡。' });
    } else if (!graphics.valid) {
      issues.push({ id: 'integrated-graphics-unavailable', kind: 'compatibility', category: 'gpu', title: '集显显示路径不可用', detail: graphics.reason ?? '请核对处理器、主板输出与内存。' });
    } else {
      if (graphics.effectiveTier < challenge.minGpuTier) {
        issues.push({ id: 'gpu-target', kind: 'requirement', category: 'gpu', title: '集显教学性能未达目标', detail: `当前集显有效教学等级为 ${graphics.effectiveTier}，本局至少需要 ${challenge.minGpuTier}。内存通道会影响集显可用带宽。` });
      }
      if (graphics.activeMemoryChannels < (challenge.minimumIntegratedMemoryChannels ?? 1)) {
        issues.push({ id: 'integrated-memory-channels', kind: 'requirement', category: 'memory', title: '集显共享内存通道不足', detail: `当前启用 ${graphics.activeMemoryChannels} 通道，本局至少需要 ${challenge.minimumIntegratedMemoryChannels} 通道。请按主板推荐槽位安装内存。` });
      }
      if (challenge.minVramGb > 0) {
        issues.push({ id: 'vram-target', kind: 'requirement', category: 'gpu', title: '任务要求独立显存', detail: '集显共享系统内存不能计入独立显存，请选择独显。' });
      }
      insights.push({ id: 'integrated-graphics-path', title: '集显输出路径', detail: `${graphics.name} 使用系统内存池，当前为 ${graphics.activeMemoryChannels} 通道，输出接口为 ${graphics.videoOutputs.join(' / ')}。有效等级 ${graphics.effectiveTier} 为教学估算。集显功耗已包含在 CPU 估算内。` });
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
  if (memory && cpu?.maxMemoryGb !== undefined && memory.capacityGb > cpu.maxMemoryGb) {
    issues.push({ id: 'cpu-memory-limit', kind: 'compatibility', category: 'cpu', title: '内存容量超过处理器控制器上限', detail: `${cpu.name} 的官方规格列出最多支持 ${cpu.maxMemoryGb} GB；当前内存套装为 ${memory.capacityGb} GB。` });
  }
  if (memory && motherboard && memory.capacityGb > motherboard.maxMemoryGb) {
    issues.push({ id: 'motherboard-memory-limit', kind: 'compatibility', category: 'motherboard', title: '内存容量超过主板支持上限', detail: `${motherboard.name} 的教学规格上限为 ${motherboard.maxMemoryGb} GB，当前套装为 ${memory.capacityGb} GB。` });
  }

  if (vrmThermals && challenge.minimumVrmCoolingEfficiencyPercent !== undefined && vrmThermals.coolingEfficiencyPercent < challenge.minimumVrmCoolingEfficiencyPercent) {
    issues.push({ id: 'vrm-cooling-target', kind: 'requirement', category: 'motherboard', title: 'VRM 散热能力低于持续负载目标', detail: `本局需要至少 ${challenge.minimumVrmCoolingEfficiencyPercent}% 的 VRM 热管理教学档，当前主板为 ${vrmThermals.coolingEfficiencyPercent}%。持续高负载时供电区更热，保护策略可能压低 CPU 功率。` });
  }

  if (captureCard && motherboard && challenge.minimumGpuPcieLanesWithCaptureCard !== undefined) {
    const slotLanes = motherboard.secondaryPcieSlotLanes ?? 0;
    if (slotLanes < captureCard.requiredPcieLanes) {
      issues.push({ id: 'pcie-slot-conflict', kind: 'compatibility', category: 'motherboard', title: '扩展槽电气通道不足', detail: `${captureCard.name} 至少需要 x${captureCard.requiredPcieLanes} 电气通道，当前主板第二扩展槽提供 x${slotLanes}。插槽外形看起来合适，也要核对实际通道数。` });
    }
    const gpuLanes = motherboard.gpuPcieLanesWithCaptureCard ?? 0;
    if (gpuLanes < challenge.minimumGpuPcieLanesWithCaptureCard) {
      issues.push({ id: 'pcie-gpu-lane-share', kind: 'requirement', category: 'motherboard', title: '采集卡占用共享通道，GPU 链路低于目标', detail: `装入采集卡后，当前主板给 GPU 保留 x${gpuLanes} 教学通道，本局要求至少 x${challenge.minimumGpuPcieLanesWithCaptureCard}。部分主板会在插入扩展卡后重新分配共享通道；请换独立通道布局。此处 x 值是虚构训练拓扑，不代表实际主板。` });
    }
  }
  if (captureCard && challenge.minimumCaptureCardThroughputMbps !== undefined && captureCard.streamThroughputMbps < challenge.minimumCaptureCardThroughputMbps) {
    issues.push({ id: 'capture-throughput-target', kind: 'requirement', category: 'captureCard', title: '采集卡流送能力未达到任务目标', detail: `本局目标为 ${challenge.minimumCaptureCardThroughputMbps} 教学 Mbps，当前采集卡为 ${captureCard.streamThroughputMbps}。该单位仅用于游戏内对比，不对应真实采集卡带宽或视频码率。` });
  }
  if (secondaryStorage && motherboard && secondaryStorage.interface === 'M.2 NVMe' && motherboard.m2Slots < 2) {
    issues.push({ id: 'secondary-storage-m2-slot', kind: 'compatibility', category: 'motherboard', title: '主板没有可用的第二个 M.2 插槽', detail: `本局要把扩展 NVMe 安装在 M.2_2，当前主板只有 ${motherboard.m2Slots} 个 M.2 插槽。` });
  }
  if (secondaryStorage && challenge.minimumSecondaryStorageReadMb !== undefined && secondaryStorage.readSpeedMb < challenge.minimumSecondaryStorageReadMb) {
    issues.push({ id: 'secondary-storage-speed-target', kind: 'requirement', category: 'secondaryStorage', title: '扩展盘无法满足素材流送目标', detail: `第二块盘需要至少 ${challenge.minimumSecondaryStorageReadMb.toLocaleString('zh-CN')} MB/s，当前为 ${secondaryStorage.readSpeedMb.toLocaleString('zh-CN')} MB/s。此速度为固定教学值，不代表实机测试。` });
  }
  const primarySataPortChoices = catalogVersion >= 41 ? challenge.primarySataPortOptions : undefined;
  const submittedPrimarySataPort = selection.primarySataPort;
  const submittedPrimarySataPortIsValid = primarySataPortChoices?.includes(submittedPrimarySataPort as 1 | 2 | 3 | 4 | 5 | 6) === true;
  const primarySataPort = primarySataPortChoices
    ? (submittedPrimarySataPortIsValid ? submittedPrimarySataPort : undefined)
    : challenge.primarySataPort;
  if (primarySataPortChoices && !submittedPrimarySataPortIsValid) {
    issues.push({
      id: 'storage-primary-sata-port-required', kind: 'requirement', category: 'storage',
      title: '请先确认系统盘连接的 SATA 端口',
      detail: '查看当前主板上的 SATA 接口标记或原装机记录，然后选择系统 SATA 盘实际连接的端口。未知时不要假设 M.2_2 不会占用该端口。',
    });
  }
  const sharedSataPortDisabled = Boolean(secondaryStorage?.interface === 'M.2 NVMe' && storage?.interface === 'SATA' &&
    primarySataPort !== undefined && motherboard?.m2Slot2DisablesSataPorts?.includes(primarySataPort));
  if (sharedSataPortDisabled) {
    const legacySharedSataPortDetail = `当前主板安装 M.2_2 NVMe 后会禁用 SATA_${challenge.primarySataPort}；原有 SATA 系统盘接在该端口，因此机器无法从系统盘启动。换用通道独立的主板，保留两块盘同时在线。该拓扑是虚构训练数据，不代表实际板型。`;
    const disabledPortDetail = motherboard?.id === 'board-asus-rog-strix-b550-f-gaming'
      ? 'ASUS 规格注明填入 M.2_2 后 SATA6G_5/6 会禁用。'
      : '当前主板的教学拓扑注明该端口会被禁用。';
    const detail = catalogVersion < 41
      ? legacySharedSataPortDetail
      : `当前主板安装 M.2_2 NVMe 后会禁用 SATA_${primarySataPort}；${disabledPortDetail}原有 SATA 系统盘接在该端口，因此机器可能无法从系统盘启动。将系统盘移到未被禁用的端口或换用不冲突的存储布局。`;
    issues.push({ id: 'storage-shared-sata-port', kind: 'compatibility', category: 'secondaryStorage', title: 'M.2_2 占用了系统盘所在的 SATA 端口', detail });
  }
  if (networkAdapter && networkAntenna && networkAdapter.antennaPorts === 0 && networkAntenna.connectedAntennas > 0) {
    issues.push({ id: 'network-antenna-interface', kind: 'compatibility', category: 'networkAntenna', title: '有线网卡没有无线天线接口', detail: `当前 ${networkAdapter.interface} 网卡没有 Wi-Fi 天线接口；请为有线方案选择“天线未连接”。` });
  }
  if (networkAdapter && networkAntenna && networkAdapter.antennaPorts > networkAntenna.connectedAntennas) {
    issues.push({ id: 'network-antenna-missing', kind: 'requirement', category: 'networkAntenna', title: '无线天线没有接齐', detail: `当前 Wi-Fi 网卡有 ${networkAdapter.antennaPorts} 个天线接口，实际只连接 ${networkAntenna.connectedAntennas} 根。网卡已识别不代表无线信号质量达标。` });
  }
  if (networkThroughputMbps !== undefined && challenge.minimumNetworkThroughputMbps !== undefined && networkThroughputMbps < challenge.minimumNetworkThroughputMbps) {
    issues.push({ id: 'network-throughput-target', kind: 'requirement', category: 'networkAdapter', title: '战术回传吞吐不足', detail: `本局至少需要 ${challenge.minimumNetworkThroughputMbps.toLocaleString('zh-CN')} 教学 Mbps 可用吞吐，当前约 ${networkThroughputMbps.toLocaleString('zh-CN')} Mbps。标称链路速率不等于应用可用吞吐；此处均为游戏固定教学值。` });
  }
  if (networkLatencyMs !== undefined && challenge.maximumNetworkLatencyMs !== undefined && networkLatencyMs > challenge.maximumNetworkLatencyMs) {
    issues.push({ id: 'network-latency-target', kind: 'requirement', category: 'networkAdapter', title: '实时指挥延迟过高', detail: `本局单向链路教学延迟需不高于 ${challenge.maximumNetworkLatencyMs} ms，当前约 ${networkLatencyMs} ms；检查无线信号、天线连接和链路类型。该值不是实际网络测量。` });
  }
  if (vrmThermals && vrmThermals.effectiveCpuTier < challenge.minCpuTier) {
    issues.push({ id: 'vrm-cpu-sustained-target', kind: 'requirement', category: 'motherboard', title: 'CPU 持续性能被 VRM 温度限制', detail: `CPU 原始教学等级为 ${cpu?.tier ?? 0}，但在本局 ${challenge.targetCpuLoadPercent}% 持续负载下，VRM 达到 ${vrmThermals.temperatureC}°C 并限制约 ${vrmThermals.powerLimitPercent}% 功率；当前有效等级约 ${vrmThermals.effectiveCpuTier}，低于任务需要的 ${challenge.minCpuTier}。` });
  }

  if (storage && motherboard && storage.interface === 'M.2 NVMe' && motherboard.m2Slots < 1) {
    issues.push({ id: 'storage-m2', kind: 'compatibility', category: 'storage', title: '主板没有可用的 M.2 插槽', detail: '当前固态硬盘使用 M.2 NVMe 接口，需要主板提供 M.2 插槽。' });
  }
  if (storage && motherboard && storage.interface === 'SATA' && motherboard.sataPorts < 1) {
    issues.push({ id: 'storage-sata', kind: 'compatibility', category: 'storage', title: '主板没有可用的 SATA 接口', detail: '当前硬盘使用 SATA 接口，需要主板提供 SATA 端口。' });
  }
  if (ssdCooling && storage && !ssdCooling.compatibleStorageInterfaces.includes(storage.interface)) {
    issues.push({ id: 'ssd-cooling-interface', kind: 'compatibility', category: 'ssdCooling', title: 'M.2 散热片与存储接口不匹配', detail: ssdCooling.name + ' 只适用于 ' + ssdCooling.compatibleStorageInterfaces.join(' / ') + '，当前所选硬盘为 ' + storage.interface + '。' });
  }
  if (ssdCooling && challenge.minimumStorageHeatsinkEfficiencyPercent !== undefined && ssdCooling.heatsinkEfficiencyPercent < challenge.minimumStorageHeatsinkEfficiencyPercent) {
    issues.push({ id: 'ssd-heatsink-target', kind: 'requirement', category: 'ssdCooling', title: '散热片与控制器接触效率不足', detail: '本局需要至少 ' + challenge.minimumStorageHeatsinkEfficiencyPercent + '% 的教学散热效率，当前为 ' + ssdCooling.heatsinkEfficiencyPercent + '%。重新对齐导热垫并确认覆盖 SSD 控制器。' });
  }
  if (monitor && videoCable && !monitor.connectors.includes(videoCable.connector)) {
    issues.push({ id: 'display-connector', kind: 'compatibility', category: 'videoCable', title: '显示器与视频线接口不匹配', detail: `${monitor.name} 支持 ${monitor.connectors.join(' / ')}，当前线缆是 ${videoCable.connector}。核对两端接口，不能只看线材能否插入显卡端。` });
  }
  if (monitor && challenge.minimumDisplayWidthPx !== undefined && challenge.minimumDisplayHeightPx !== undefined &&
      (monitor.resolutionWidthPx < challenge.minimumDisplayWidthPx || monitor.resolutionHeightPx < challenge.minimumDisplayHeightPx)) {
    issues.push({ id: 'display-resolution-target', kind: 'requirement', category: 'monitor', title: '显示器原生分辨率低于任务目标', detail: `本局要求至少 ${challenge.minimumDisplayWidthPx} × ${challenge.minimumDisplayHeightPx}；当前面板为 ${monitor.resolutionWidthPx} × ${monitor.resolutionHeightPx}。提高分辨率会增加 GPU 渲染负载。` });
  }
  if (monitor && challenge.minimumDisplayRefreshHz !== undefined && monitor.refreshHz < challenge.minimumDisplayRefreshHz) {
    issues.push({ id: 'display-refresh-target', kind: 'requirement', category: 'monitor', title: '面板刷新率低于竞技目标', detail: `本局要求至少 ${challenge.minimumDisplayRefreshHz} Hz，当前面板为 ${monitor.refreshHz} Hz。面板刷新率限制可显示的更新次数，但不会替 GPU 生成更多渲染帧。` });
  }
  if (monitor && videoCable && displayLinkConnected && challenge.minimumDisplayWidthPx !== undefined && challenge.minimumDisplayHeightPx !== undefined && challenge.minimumDisplayRefreshHz !== undefined &&
      (displayWidthPx < challenge.minimumDisplayWidthPx || displayHeightPx < challenge.minimumDisplayHeightPx || displayRefreshHz < challenge.minimumDisplayRefreshHz)) {
    issues.push({ id: 'display-cable-bandwidth', kind: 'requirement', category: 'videoCable', title: '视频链路承载不了目标画面模式', detail: `当前教学链路约为 ${displayWidthPx} × ${displayHeightPx} @ ${displayRefreshHz} Hz，本局需要至少 ${challenge.minimumDisplayWidthPx} × ${challenge.minimumDisplayHeightPx} @ ${challenge.minimumDisplayRefreshHz} Hz。更换线缆后仍要在两端设备支持的范围内设置模式。` });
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
  if (psu && pcCase && !(pcCase.psuFormFactors ?? ['ATX']).includes(psu.formFactor ?? 'ATX')) {
    issues.push({ id: 'case-psu-size', kind: 'compatibility', category: 'psu', title: '电源外形规格无法装入机箱', detail: `${pcCase.name} 支持 ${(pcCase.psuFormFactors ?? ['ATX']).join(' / ')} 电源，当前选择 ${psu.formFactor ?? 'ATX'} 规格。额定瓦数相同也不代表物理尺寸兼容。` });
  }
  if (challenge.maximumCaseVolumeLiters !== undefined && pcCase && (pcCase.volumeLiters === undefined || pcCase.volumeLiters > challenge.maximumCaseVolumeLiters)) {
    issues.push({ id: 'case-volume-target', kind: 'requirement', category: 'case', title: '机箱体积超过任务上限', detail: `本任务要求机箱不超过 ${challenge.maximumCaseVolumeLiters} L，当前选择 ${(pcCase.volumeLiters ?? 0)} L。` });
  }
  if (gpu && pcCase && gpu.lengthMm > pcCase.gpuClearanceMm) {
    issues.push({ id: 'gpu-clearance', kind: 'compatibility', category: 'case', title: '显卡长度超过机箱空间', detail: `显卡长 ${gpu.lengthMm} mm，机箱限长 ${pcCase.gpuClearanceMm} mm。` });
  }
  if (cooler && pcCase && cooler.heightMm > pcCase.coolerClearanceMm) {
    issues.push({ id: 'cooler-clearance', kind: 'compatibility', category: 'case', title: '散热器高度超过机箱限高', detail: `散热器高 ${cooler.heightMm} mm，机箱限高 ${pcCase.coolerClearanceMm} mm。` });
  }
  if (caseCooling && pcCase && !pcCase.supportedFanSizesMm.includes(caseCooling.fanSizeMm)) {
    issues.push({ id: 'case-fan-size', kind: 'compatibility', category: 'caseCooling', title: '风扇尺寸与机箱安装位不匹配', detail: `${pcCase.name} 支持 ${pcCase.supportedFanSizesMm.join(' / ')} mm 风扇位，当前套件为 ${caseCooling.fanSizeMm} mm。` });
  }
  if (caseCooling && pcCase) {
    const availableMounts = caseCooling.fanSizeMm === 120 ? pcCase.fanMounts120mm : pcCase.fanMounts140mm;
    if (caseCooling.fanCount > availableMounts) {
      issues.push({ id: 'case-fan-mounts', kind: 'compatibility', category: 'caseCooling', title: '机箱风扇安装位数量不足', detail: `${pcCase.name} 有 ${availableMounts} 个 ${caseCooling.fanSizeMm} mm 安装位，套件包含 ${caseCooling.fanCount} 把风扇。` });
    }
  }
  if (caseCooling && challenge.minimumCaseAirflowCfm !== undefined && caseCooling.airflowCfm < challenge.minimumCaseAirflowCfm) {
    issues.push({ id: 'case-airflow-target', kind: 'requirement', category: 'caseCooling', title: '机箱额定风量达不到持续负载目标', detail: `本任务的简化风道目标为 ${challenge.minimumCaseAirflowCfm} CFM，当前风扇套件额定合计 ${caseCooling.airflowCfm} CFM。检查机箱风扇数量、尺寸和布局；CFM 仅作教学模型，不代表实际机箱风量。` });
  }
  if (powerCabling && psu && !powerCabling.compatiblePsuCableFamilies.includes(psu.cableFamily)) {
    issues.push({ id: 'power-cable-family', kind: 'compatibility', category: 'powerCabling', title: '模块化电源线束型号不匹配', detail: `当前线束适配 ${powerCabling.compatiblePsuCableFamilies.join(' / ')}，电源属于 ${psu.cableFamily}。模块化电源机身端针脚定义可能不同；不要跨型号混用线材。` });
  }
  if (powerCabling && !powerCabling.atx24PinConnected) {
    issues.push({ id: 'power-atx-24pin', kind: 'compatibility', category: 'powerCabling', title: '主板 ATX 24-pin 主供电未连接', detail: '主板需要 ATX 24-pin 主供电才能正常上电自检。断开交流电后，将对应主线接入主板插座并确认卡扣锁定。' });
  }
  if (powerCabling && powerCabling.cpuEpsConnector !== 'EPS-8-pin') {
    issues.push({ id: 'power-cpu-eps', kind: 'compatibility', category: 'powerCabling', title: 'CPU/EPS 供电线型错误或缺失', detail: `处理器供电位需要 CPU/EPS 8-pin，当前选择 ${powerCabling.cpuEpsConnector}。CPU/EPS 与 GPU PCIe 8-pin 用途不同，不可互换或强行插入。` });
  }
  if (powerCabling && gpu && gpu.powerConnector !== 'none' && !verifiedGpuAdapterPath && !powerCabling.gpuConnectors.includes(gpu.powerConnector)) {
    const adapterEvidence = gpuAdapterPath ? ` ${gpuAdapterPath.message}` : '';
    issues.push({ id: 'power-gpu-cable', kind: 'compatibility', category: 'powerCabling', title: '显卡专用供电线缺失或接口不匹配', detail: `当前显卡需要 ${gpu.powerConnector} 辅助供电；线束未提供对应 GPU PCIe 专用线。插槽供电不能代替显卡要求的辅助供电。${adapterEvidence}` });
  }
  if (powerCabling && challenge.minimumDedicatedGpuCables !== undefined && powerCabling.dedicatedGpuCables < challenge.minimumDedicatedGpuCables) {
    issues.push({ id: 'power-gpu-cable-count', kind: 'requirement', category: 'powerCabling', title: '显卡专用供电线数量不足', detail: `本局显卡至少需要 ${challenge.minimumDedicatedGpuCables} 条专用供电线，当前线束提供 ${powerCabling.dedicatedGpuCables} 条。请按显卡与电源的产品说明连接，不要用 CPU/EPS 线替代。` });
  }
  if (powerCabling && challenge.minimumPowerCableIntegrityPercent !== undefined && powerCabling.contactIntegrityPercent < challenge.minimumPowerCableIntegrityPercent) {
    issues.push({ id: 'power-cable-contact', kind: 'requirement', category: 'powerCabling', title: '供电接点完整度低于稳定运行要求', detail: `线束接点完整度为 ${powerCabling.contactIntegrityPercent}%，本局要求至少 ${challenge.minimumPowerCableIntegrityPercent}%。断电后检查松动、污染或磨损接头并复测。该百分比是游戏状态参数。` });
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
  if (gpu && psu && gpu.powerConnector !== 'none' && !verifiedGpuAdapterPath && !psu.connectors.includes(gpu.powerConnector)) {
    const adapterEvidence = gpuAdapterPath ? ` ${gpuAdapterPath.message}` : '';
    issues.push({ id: 'psu-connector', kind: 'compatibility', category: 'psu', title: '电源缺少显卡供电接口', detail: `显卡需要 ${gpu.powerConnector} 供电接口，当前电源未提供。${adapterEvidence}` });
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
  if (storage && !storageLink && storage.readSpeedMb < challenge.minStorageReadMb) {
    issues.push({ id: 'storage-speed-target', kind: 'requirement', category: 'storage', title: '存储响应能力未达到任务要求', detail: `本任务需要约 ${challenge.minStorageReadMb.toLocaleString('zh-CN')} MB/s 读取能力，当前为 ${storage.readSpeedMb.toLocaleString('zh-CN')} MB/s。` });
  }
  if (storageLink && storageLink.valid === false) {
    issues.push({ id: 'storage-link-invalid', kind: 'compatibility', category: 'storage', title: '存储链路无法确认', detail: storageLink.reason });
  } else if (storageLink?.valid) {
    const readLabel = storageLink.readBasis === 'manufacturer-sequential' ? '厂商标称最高顺序读取' : '硬盘教学顺序读取';
    const detail = `${storageLink.description} 上限约 ${storageLink.linkLimitMb} MB/s，${readLabel} ${storageLink.advertisedReadMb} MB/s，教学有效上限为 ${storageLink.effectiveReadMb} MB/s。取两者较低值，实际加载还受随机访问等因素影响。`;
    insights.push({ id: 'storage-link', title: '存储链路教学估算', detail });
    if (storageLink.effectiveReadMb < challenge.minStorageReadMb) {
      issues.push({ id: 'storage-link-target', kind: 'requirement', category: 'storage', title: '存储链路读取未达标', detail: `${detail} 任务需要 ${challenge.minStorageReadMb} MB/s。` });
    }
  }

  if (ssdCooling && storage && storageThermals && storageThermals.thermallyLimitedReadMbps < challenge.minStorageReadMb) {
    issues.push({
      id: 'ssd-sustained-speed-target',
      kind: 'requirement',
      category: 'storage',
      title: '持续读写后的存储吞吐未达标',
      detail: '任务要求稳态读取至少 ' + challenge.minStorageReadMb.toLocaleString('zh-CN') + ' MB/s，当前教学模型在控制器 ' + Math.round(storageThermals.controllerTemperatureC) + '°C、热降速 ' + Math.round(storageThermals.throttlePercent) + '% 后约为 ' + Math.round(storageThermals.thermallyLimitedReadMbps).toLocaleString('zh-CN') + ' MB/s。',
    });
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
  if (powerCabling && !issues.some((issue) => issue.category === 'powerCabling')) {
    insights.push({
      id: 'power-cabling-roles-verified',
      title: '主板、处理器和显卡已各走专用供电线',
      detail: 'ATX 24-pin 为主板供电，CPU/EPS 线接处理器供电位，GPU PCIe 线补充显卡辅助供电；模块化 PSU 线材还要匹配具体电源家族。接口相似不代表用途或针脚相同。',
    });
  }
  if (monitor && videoCable && displayLinkConnected &&
      displayWidthPx >= (challenge.minimumDisplayWidthPx ?? 0) &&
      displayHeightPx >= (challenge.minimumDisplayHeightPx ?? 0) &&
      displayRefreshHz >= (challenge.minimumDisplayRefreshHz ?? 0)) {
    insights.push({
      id: 'display-render-refresh-distinction',
      title: '渲染、面板与线缆三段已打通',
      detail: `GPU 性能等级代表本局的教学渲染能力；显示器面板上限为 ${monitor.refreshHz} Hz，线缆教学上限为 ${videoCable.maxRefreshHz} Hz，当前输出模式为 ${displayWidthPx} × ${displayHeightPx} @ ${displayRefreshHz} Hz。刷新率和 FPS 不是同一个指标，显示器不会替 GPU 生成帧。`
    });
  }
  if (vrmThermals && vrmThermals.effectiveCpuTier >= challenge.minCpuTier &&
      vrmThermals.coolingEfficiencyPercent >= (challenge.minimumVrmCoolingEfficiencyPercent ?? 0)) {
    insights.push({
      id: 'vrm-sustained-load-managed',
      title: '供电区散热撑住了 CPU 持续负载',
      detail: `本局教学模型中，CPU 维持 ${challenge.targetCpuLoadPercent}% 负载时，主板 VRM 为 ${vrmThermals.temperatureC}°C、功率限制 ${vrmThermals.powerLimitPercent}%，有效 CPU 等级仍有 ${vrmThermals.effectiveCpuTier}。散热设计和气流会影响供电区温度；这些值只用于游戏内因果演示，不代表真实主板温度或跑分。`,
    });
  }
  if (captureCard && motherboard && challenge.minimumGpuPcieLanesWithCaptureCard !== undefined &&
      (motherboard.gpuPcieLanesWithCaptureCard ?? 0) >= challenge.minimumGpuPcieLanesWithCaptureCard &&
      captureCard.streamThroughputMbps >= (challenge.minimumCaptureCardThroughputMbps ?? 0)) {
    insights.push({
      id: 'pcie-lane-topology-verified',
      title: '扩展卡与 GPU 各走足够的通道',
      detail: `本局训练拓扑为扩展卡 x${captureCard.requiredPcieLanes}、GPU x${motherboard.gpuPcieLanesWithCaptureCard}；采集卡流送能力 ${captureCard.streamThroughputMbps} 教学 Mbps。PCIe 插槽长度、设备电气通道和主板通道分配是不同检查项；数值为虚构训练参数。`,
    });
  }
  if (secondaryStorage && storage && motherboard && primarySataPort !== undefined &&
      secondaryStorage.interface === 'M.2 NVMe' && storage.interface === 'SATA' && !sharedSataPortDisabled) {
    const detail = catalogVersion >= 41 && challenge.primarySataPortOptions
      ? `扩展盘装在 M.2_2，系统盘使用 SATA_${primarySataPort}；当前主板数据未标记该端口冲突。不同主板可能关闭不同接口，安装设备后还要复核对应手册的共享端口说明。`
      : `扩展盘装在 M.2_2，系统盘使用 SATA_${challenge.primarySataPort}；当前主板为两者提供独立教学通道。M.2 外形与 SATA 接口不同，安装设备后还要复核主板手册中的共享端口说明。`;
    insights.push({
      id: 'storage-lane-topology-verified',
      title: '两块硬盘同时在线 · SATA 系统盘未掉线',
      detail,
    });
  }
  if (networkAdapter && networkThroughputMbps !== undefined && networkLatencyMs !== undefined &&
      networkThroughputMbps >= (challenge.minimumNetworkThroughputMbps ?? 0) &&
      networkLatencyMs <= (challenge.maximumNetworkLatencyMs ?? Infinity)) {
    insights.push({
      id: 'network-link-ready',
      title: '战术链路达标 · 速度和响应都过线',
      detail: `本局固定教学模型显示 ${networkAdapter.interface} 链路可用吞吐约 ${networkThroughputMbps.toLocaleString('zh-CN')} Mbps、延迟 ${networkLatencyMs} ms、丢包趋势 ${networkPacketLossPercent ?? 0}%。标称速率、可用吞吐和响应延迟是不同指标；无线环境与现实设备会显著改变结果。`,
    });
  }

  const bandwidth = catalogVersion >= 17 && challenge.minimumMemoryBandwidthGBs !== undefined
    ? resolveBuildMemoryBandwidth(selection, catalogVersion) : undefined;
  const bandwidthTarget = catalogVersion >= 17 ? challenge.minimumMemoryBandwidthGBs : undefined;
  if (bandwidthTarget !== undefined) {
    if (!bandwidth || bandwidth.bandwidthGBs < bandwidthTarget) {
      issues.push({ id: 'memory-bandwidth-target', kind: 'requirement', category: 'memory', title: '内存带宽未达标',
        detail: bandwidth
          ? `当前 ${bandwidth.effectiveMtps} MT/s × 8 字节 × ${bandwidth.channels} 通道 = ${bandwidth.bandwidthGBs} GB/s，目标为 ${bandwidthTarget} GB/s。检查速率与通道，容量达标不代表带宽达标。`
          : '无法确认兼容内存或其速率，请核对 CPU、主板和内存。' });
    } else {
      insights.push({ id: 'memory-bandwidth-ready', title: '内存带宽达标',
        detail: `教学有效速率 ${bandwidth.effectiveMtps} MT/s，启用 ${bandwidth.channels} 通道，理论带宽 ${bandwidth.bandwidthGBs} GB/s。实际吞吐受平台与负载影响。` });
    }
  }
  const scoreMetric = challenge.scoreModelVersion === 2 ? headroomScore : ratioScore;
  const cpuScore = cpu ? scoreMetric(vrmThermals?.effectiveCpuTier ?? cpu.tier, challenge.minCpuTier) : 0;
  const gpuScore = integratedSelected
    ? integratedAllowed && graphics.valid ? scoreMetric(graphics.effectiveTier, challenge.minGpuTier) : 0
    : gpu ? scoreMetric(gpu.tier, challenge.minGpuTier) : 0;
  const channelScore = memoryChannelsSupported > 0 ? ratioScore(activeMemoryChannels, memoryChannelsSupported) : 0;
  const memoryScore = bandwidthTarget !== undefined
    ? Math.round(Math.min(scoreMetric(usableMemoryGb, challenge.minMemoryGb), scoreMetric(bandwidth?.bandwidthGBs ?? 0, bandwidthTarget)))
    : Math.round(scoreMetric(usableMemoryGb, challenge.minMemoryGb) * channelScore / 100);
  const storageCapacityScore = storage ? scoreMetric(storage.capacityGb, challenge.minStorageGb) : 0;
  const effectiveStorageReadMbps = storageLink && !storageLink.valid ? 0
    : storageThermals?.thermallyLimitedReadMbps ?? (storageLink?.valid ? storageLink.effectiveReadMb : storage?.readSpeedMb);
  const storageSpeedScore = storage ? scoreMetric(effectiveStorageReadMbps ?? storage.readSpeedMb, challenge.minStorageReadMb) : 0;
  const storageScore = Math.min(storageCapacityScore, storageSpeedScore);
  const performanceScore = Math.round(
    cpuScore * challenge.workloadWeights.cpu +
    gpuScore * challenge.workloadWeights.gpu +
    memoryScore * challenge.workloadWeights.memory +
    storageScore * challenge.workloadWeights.storage,
  );
  const powerStabilityScore = psu ? scoreMetric(psu.wattageW / Math.max(estimatedSystemPowerW, 1), challenge.minimumPowerHeadroomRatio) : 0;
  const coolingStabilityScore = cpu && cooler ? scoreMetric(cooler.capacityW / Math.max(cpu.tdpW, 1), challenge.minimumCoolingHeadroomRatio) : 0;
  const airflowStabilityScore = caseCooling && challenge.minimumCaseAirflowCfm !== undefined
    ? scoreMetric(caseCooling.airflowCfm / Math.max(challenge.minimumCaseAirflowCfm, 1), challenge.minimumCaseAirflowHeadroomRatio ?? 1.1)
    : null;
  const cableStabilityScore = powerCabling && challenge.minimumPowerCableIntegrityPercent !== undefined
    ? ratioScore(powerCabling.contactIntegrityPercent, challenge.minimumPowerCableIntegrityPercent)
    : null;
  const ssdThermalStabilityScore = ssdCooling && challenge.minimumStorageHeatsinkEfficiencyPercent !== undefined
    ? scoreMetric(ssdCooling.heatsinkEfficiencyPercent, challenge.minimumStorageHeatsinkEfficiencyPercent)
    : null;
  const vrmStabilityScore = vrmThermals && challenge.minimumVrmCoolingEfficiencyPercent !== undefined
    ? scoreMetric(vrmThermals.coolingEfficiencyPercent, challenge.minimumVrmCoolingEfficiencyPercent)
    : null;
  const stabilityScores = [powerStabilityScore, coolingStabilityScore, ...(airflowStabilityScore === null ? [] : [airflowStabilityScore]), ...(cableStabilityScore === null ? [] : [cableStabilityScore]), ...(ssdThermalStabilityScore === null ? [] : [ssdThermalStabilityScore]), ...(vrmStabilityScore === null ? [] : [vrmStabilityScore])];
  const stabilityScore = Math.round(stabilityScores.reduce((sum, score) => sum + score, 0) / stabilityScores.length);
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
    ...(bandwidth ? { memoryBandwidthGBs: bandwidth.bandwidthGBs } : {}),
    ...(caseCooling ? { caseAirflowCfm: caseCooling.airflowCfm } : {}),
    ...(powerCabling ? { powerCableIntegrityPercent: powerCabling.contactIntegrityPercent } : {}),
    ...(storageThermals ? {
      storageControllerTemperatureC: Math.round(storageThermals.controllerTemperatureC * 10) / 10,
      storageThermalThrottlePercent: Math.round(storageThermals.throttlePercent * 10) / 10,
      storageHeatsinkEfficiencyPercent: ssdCooling!.heatsinkEfficiencyPercent,
      storageThermallyLimitedReadMbps: Math.round(storageThermals.thermallyLimitedReadMbps),
    } : {}),
    ...(monitor && videoCable ? { displayWidthPx, displayHeightPx, displayRefreshHz } : {}),
    ...(vrmThermals ? {
      motherboardVrmTemperatureC: vrmThermals.temperatureC,
      motherboardVrmPowerLimitPercent: vrmThermals.powerLimitPercent,
      motherboardVrmCoolingEfficiencyPercent: vrmThermals.coolingEfficiencyPercent,
      effectiveCpuTier: vrmThermals.effectiveCpuTier,
    } : {}),
    ...(networkAdapter ? { networkThroughputMbps, networkLatencyMs, networkPacketLossPercent } : {}),
  };
  return { ...evaluation, passed, score, issues, insights, platformMemoryLimitGb, memoryChannelsSupported, activeMemoryChannels, memorySlotsUsed, memorySlotsTotal };
}

function evaluateLaptopBuild(
  selection: BuildSelection,
  challenge: BuildChallenge,
  catalogVersion: HardwareCatalogVersion,
): BuildReport {
  const issues: BuildIssue[] = [];
  const insights: BuildInsight[] = [];
  const platform = getBuildHardwarePart('laptopPlatform', selection.laptopPlatform ?? '', catalogVersion) as LaptopPlatformPart | undefined;
  const laptopMemory = getBuildHardwarePart('laptopMemory', selection.laptopMemory ?? '', catalogVersion) as LaptopMemoryPart | undefined;
  const battery = getBuildHardwarePart('battery', selection.battery ?? '', catalogVersion) as LaptopBatteryPart | undefined;
  const adapter = getBuildHardwarePart('adapter', selection.adapter ?? '', catalogVersion) as LaptopAdapterPart | undefined;
  const storage = getHardwarePart('storage', selection.storage, catalogVersion);
  const operatingSystem = getHardwarePart('operatingSystem', selection.operatingSystem, catalogVersion);
  const categories = getBuildCategories(challenge);
  for (const { id, label } of categories) {
    if (!getBuildHardwarePart(id, selection[id] ?? '', catalogVersion)) {
      issues.push({ id: `missing-${id}`, kind: 'compatibility', category: id, title: `尚未选择${label}`, detail: `请为${label}选择一项配置后再检查整机。` });
    }
  }
  if (platform && battery && platform.batteryFamily !== battery.family) {
    issues.push({ id: 'battery-family', kind: 'compatibility', category: 'battery', title: '电池电压家族不匹配', detail: `${platform.name} 需要 ${platform.batteryFamily} 电池，当前电池属于 ${battery.family}；电压和串数不匹配时不能安全替换。` });
  }
  if (platform && laptopMemory && platform.memoryGeneration !== laptopMemory.generation) {
    issues.push({ id: 'laptop-memory-generation', kind: 'compatibility', category: 'laptopMemory', title: '笔记本内存代际不匹配', detail: `${platform.name} 使用 ${platform.memoryGeneration}，当前选择 ${laptopMemory.generation}。` });
  }
  if (platform && laptopMemory && platform.memoryForm !== laptopMemory.form) {
    issues.push({ id: 'laptop-memory-form', kind: 'compatibility', category: 'laptopMemory', title: '内存形态与机身不匹配', detail: `${platform.name} 使用 ${platform.memoryForm} 布局，当前选择 ${laptopMemory.form}；板载内存不能插入 SO-DIMM 插槽，SO-DIMM 也不能代替焊接内存。` });
  }
  if (platform && laptopMemory && laptopMemory.form === 'SO-DIMM' && laptopMemory.sticks > platform.memorySlots) {
    issues.push({ id: 'laptop-memory-slots', kind: 'compatibility', category: 'laptopMemory', title: '内存条数量超过笔记本插槽数', detail: `机身提供 ${platform.memorySlots} 个 SO-DIMM 插槽，当前套装需要 ${laptopMemory.sticks} 个。` });
  }
  if (platform && laptopMemory && laptopMemory.capacityGb > platform.maxMemoryGb) {
    issues.push({ id: 'laptop-memory-limit', kind: 'compatibility', category: 'laptopPlatform', title: '内存超过平台上限', detail: `${platform.name} 最多支持 ${platform.maxMemoryGb} GB，当前选择 ${laptopMemory.capacityGb} GB。` });
  }
  if (platform && battery && battery.maxDischargeW < platform.mobileWorkloadPowerW) {
    issues.push({ id: 'battery-discharge', kind: 'requirement', category: 'battery', title: '电池放电能力不足', detail: `本局移动游戏负载约 ${platform.mobileWorkloadPowerW} W，当前电池最多输出 ${battery.maxDischargeW} W；高负载可能掉电或降频。` });
  }
  if (platform && adapter && platform.adapterConnector !== adapter.connector) {
    issues.push({ id: 'adapter-connector', kind: 'compatibility', category: 'adapter', title: '适配器接口或供电协议不匹配', detail: `设备需要 ${platform.adapterConnector}，当前适配器为 ${adapter.connector}。仅插头外形相似并不能证明电压和协议兼容。` });
  }
  if (platform && adapter && adapter.wattageW < platform.minimumAdapterW) {
    issues.push({ id: 'adapter-power', kind: 'requirement', category: 'adapter', title: '适配器额定功率不足', detail: `${platform.name} 满载至少需要 ${platform.minimumAdapterW} W，当前适配器为 ${adapter.wattageW} W；持续游戏时可能边充边掉电或被限制性能。` });
  }
  if (platform && platform.cpuTier < challenge.minCpuTier) {
    issues.push({ id: 'cpu-target', kind: 'requirement', category: 'laptopPlatform', title: '笔记本处理器未达到任务性能', detail: `本任务要求 CPU 性能等级至少为 ${challenge.minCpuTier}。` });
  }
  if (platform && platform.gpuTier < challenge.minGpuTier) {
    issues.push({ id: 'gpu-target', kind: 'requirement', category: 'laptopPlatform', title: '笔记本图形性能未达到任务要求', detail: `本任务要求独立/集成 GPU 性能等级至少为 ${challenge.minGpuTier}。` });
  }
  const usableMemoryGb = Math.min(laptopMemory?.capacityGb ?? 0, platform?.maxMemoryGb ?? 0, operatingSystem?.maxUsableMemoryGb ?? 0);
  if (platform && usableMemoryGb < challenge.minMemoryGb) {
    issues.push({ id: 'memory-target', kind: 'requirement', category: 'laptopPlatform', title: '笔记本可用内存不足', detail: `当前内存套装 ${laptopMemory?.capacityGb ?? 0} GB，系统可用上限 ${operatingSystem?.maxUsableMemoryGb ?? 0} GB；本局至少需要 ${challenge.minMemoryGb} GB。` });
  }
  if (platform && platform.vramGb < challenge.minVramGb) {
    issues.push({ id: 'vram-target', kind: 'requirement', category: 'laptopPlatform', title: '笔记本显存/图形内存不足', detail: `本局纹理工作集约 ${challenge.textureWorkingSetGb} GB，当前图形内存为 ${platform.vramGb} GB；系统内存不能直接替代显存。` });
  }
  if (storage && platform && !platform.storageInterfaces.includes(storage.interface)) {
    issues.push({ id: 'storage-interface', kind: 'compatibility', category: 'storage', title: '硬盘接口不适配笔记本插槽', detail: `${platform.name} 支持 ${platform.storageInterfaces.join(' / ')}，当前硬盘使用 ${storage.interface}。` });
  }
  if (storage && storage.capacityGb < challenge.minStorageGb) {
    issues.push({ id: 'storage-target', kind: 'requirement', category: 'storage', title: '存储空间未达到任务要求', detail: `至少需要 ${challenge.minStorageGb} GB，当前为 ${storage.capacityGb} GB。` });
  }
  if (storage && storage.readSpeedMb < challenge.minStorageReadMb) {
    issues.push({ id: 'storage-speed-target', kind: 'requirement', category: 'storage', title: '存储响应能力未达到任务要求', detail: `本任务需要约 ${challenge.minStorageReadMb.toLocaleString('zh-CN')} MB/s，当前为 ${storage.readSpeedMb.toLocaleString('zh-CN')} MB/s。` });
  }
  const batteryRuntimeMinutes = battery && platform
    ? Math.floor(battery.capacityWh * battery.healthPercent / 100 / Math.max(platform.mobileWorkloadPowerW, 1) * 60)
    : 0;
  if (battery && platform && batteryRuntimeMinutes < (challenge.targetBatteryRuntimeMinutes ?? 0)) {
    issues.push({ id: 'battery-runtime', kind: 'requirement', category: 'battery', title: '实战续航达不到任务目标', detail: `按当前健康度与移动游戏负载估算约 ${batteryRuntimeMinutes} 分钟，本任务要求至少 ${challenge.targetBatteryRuntimeMinutes} 分钟。` });
  }
  if (battery && platform) {
    insights.push({ id: 'battery-health-runtime', title: `电池健康度 ${battery.healthPercent}% · 约 ${batteryRuntimeMinutes} 分钟`, detail: `电池已循环 ${battery.cycleCount} 次。续航估算使用标称容量 × 健康度 ÷ 游戏移动负载，实际时长会随亮度、网络、温度和帧率变化。` });
  }
  const memoryChannelsSupported = platform?.memoryChannels ?? 0;
  const activeMemoryChannels = Math.min(memoryChannelsSupported, laptopMemory?.sticks ?? 0);
  if (platform && laptopMemory && activeMemoryChannels < memoryChannelsSupported) {
    insights.push({ id: 'laptop-single-channel-memory', title: '笔记本内存没有跑满双通道', detail: `平台支持 ${memoryChannelsSupported} 通道，当前 ${laptopMemory.sticks} 条内存启用 ${activeMemoryChannels} 通道；匹配容量的双条套装可提升内存带宽。` });
  }
  const adapterHeadroomW = adapter && platform ? adapter.wattageW - platform.systemPowerW : 0;
  if (adapter && platform && adapterHeadroomW >= 0 && adapter.wattageW / Math.max(platform.systemPowerW, 1) < challenge.minimumPowerHeadroomRatio) {
    insights.push({ id: 'adapter-headroom-tight', title: '适配器可供电，但峰值余量偏紧', detail: `当前适配器与教学满载估算约 ${ (adapter.wattageW / Math.max(platform.systemPowerW, 1)).toFixed(2) }×，低于目标 ${challenge.minimumPowerHeadroomRatio.toFixed(2)}×。` });
  }
  if (platform && platform.coolingCapacityW / Math.max(platform.systemPowerW, 1) < challenge.minimumCoolingHeadroomRatio) {
    issues.push({ id: 'laptop-thermal-limit', kind: 'requirement', category: 'laptopPlatform', title: '机身散热余量不足', detail: `机身持续散热能力约 ${platform.coolingCapacityW} W，低于任务对满载散热余量的要求。` });
  }
  const scoreMetric = challenge.scoreModelVersion === 2 ? headroomScore : ratioScore;
  const cpuScore = platform ? scoreMetric(platform.cpuTier, challenge.minCpuTier) : 0;
  const gpuScore = platform ? scoreMetric(platform.gpuTier, challenge.minGpuTier) : 0;
  const channelScore = memoryChannelsSupported > 0 ? ratioScore(activeMemoryChannels, memoryChannelsSupported) : 0;
  const memoryScore = Math.round(scoreMetric(usableMemoryGb, challenge.minMemoryGb) * channelScore / 100);
  const storageScore = storage ? Math.min(scoreMetric(storage.capacityGb, challenge.minStorageGb), scoreMetric(storage.readSpeedMb, challenge.minStorageReadMb)) : 0;
  const performanceScore = Math.round(cpuScore * challenge.workloadWeights.cpu + gpuScore * challenge.workloadWeights.gpu + memoryScore * challenge.workloadWeights.memory + storageScore * challenge.workloadWeights.storage);
  const powerRatio = adapter && platform ? adapter.wattageW / Math.max(platform.systemPowerW, 1) : 0;
  const coolingRatio = platform ? platform.coolingCapacityW / Math.max(platform.systemPowerW, 1) : 0;
  const stabilityScore = Math.round((scoreMetric(powerRatio, challenge.minimumPowerHeadroomRatio) + scoreMetric(coolingRatio, challenge.minimumCoolingHeadroomRatio)) / 2);
  const efficiencyScore = platform ? clamp(Math.round(challenge.efficiencyReferencePowerW / Math.max(platform.mobileWorkloadPowerW, 1) * 100)) : 0;
  const estimatedSystemPowerW = platform?.systemPowerW ?? 0;
  const powerHeadroomW = adapterHeadroomW;
  const passed = issues.length === 0;
  const score = Math.round(performanceScore * 0.5 + stabilityScore * 0.3 + efficiencyScore * 0.2);
  return {
    performanceScore, stabilityScore, efficiencyScore, estimatedSystemPowerW, powerHeadroomW, usableMemoryGb,
    passed, score, issues, insights,
    platformMemoryLimitGb: operatingSystem?.maxUsableMemoryGb ?? 0,
    memoryChannelsSupported,
    activeMemoryChannels,
    memorySlotsUsed: laptopMemory?.sticks ?? 0,
    memorySlotsTotal: platform?.memorySlots ?? 0,
    batteryRuntimeMinutes, adapterHeadroomW,
  };
}
