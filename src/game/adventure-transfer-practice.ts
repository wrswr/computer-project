import {
  applySimulationCommand, configureComputerState, createComputerState,
  type ComputerState, type SimulationComponentId, type SimulationSetup, type WorkloadId,
} from '../simulation/engine';
import type { AdventureWorld } from './adventure-story';
import { readMissionScan } from './adventure-rules';

type TransferWorld = AdventureWorld;
type Exercise = {
  seed: number;
  workload: WorkloadId;
  setup: SimulationSetup;
  symptom: string;
  candidates: readonly SimulationComponentId[];
  cause: TransferWorld;
  explanation: string;
  initialize?: (state: ComputerState) => ComputerState;
  recover: (state: ComputerState) => ComputerState;
};

// Separate teaching machines. These never enter campaign checkpoints or replay actions.
const exercises: Record<TransferWorld, Exercise> = {
  cpu: {
    seed: 62011, workload: 'creator-4k',
    setup: { profile: { cpuCapacity: 130, gpuCapacity: 180, memoryCapacityGb: 48 } },
    initialize: state => applySimulationCommand(state, { type: 'set-cpu-cache', rulesVersion: 'cpu-cache-v2', enabled: true, cacheCapacityMb: 8, workingSetMb: 256, accessPattern: 'random' }).state,
    symptom: '新渲染站处理素材时等待很久，显卡也没有满载。检查数据供给与图形端的关系。',
    candidates: ['gpu', 'memory', 'cpu'], cause: 'cpu',
    explanation: '随机访问的大工作集难以留在缓存中，处理器等待数据会拖慢帧供给。教学修复使用较小、重复访问的工作集对照缓存命中变化。',
    recover: state => applySimulationCommand(state, { type: 'set-cpu-cache', rulesVersion: 'cpu-cache-v2', enabled: true, cacheCapacityMb: 8, workingSetMb: 128, accessPattern: 'repeated' }).state,
  },
  storage: {
    seed: 62045, workload: 'creator-4k',
    setup: { profile: { cpuCapacity: 150, gpuCapacity: 160, memoryCapacityGb: 48, storageReadMbps: 900 }, storageControllerDriver: { transferMode: 'pio-fallback' } },
    symptom: '新素材站读取大文件时队列持续繁忙。对照内存和控制器传输路径，找出等待来源。',
    candidates: ['memory', 'storage', 'cpu'], cause: 'storage',
    explanation: '控制器回退到 PIO 路径时，有效读取能力受到限制。恢复匹配的 DMA 传输模式后，再比较同一读取负载。',
    recover: state => configureComputerState(state, { storageControllerDriver: { transferMode: 'dma-enabled' } }),
  },
  motherboard: {
    seed: 62071, workload: 'boot-check',
    setup: { atxMainPowerConnector: { integrityPercent: 35 } },
    symptom: '新装工作站停在上电自检，固件界面尚未出现。对照主板供电与启动链。',
    candidates: ['firmware', 'psu', 'motherboard'], cause: 'motherboard',
    explanation: '主板主供电连接完整度不足会阻止 POST。电源容量和固件状态正常也不能替代主板供电连接；恢复模拟连接后再看启动状态。',
    recover: state => configureComputerState(state, { atxMainPowerConnector: { integrityPercent: 100 } }),
  },
  case: {
    seed: 62072, workload: 'creator-4k',
    setup: { profile: { cpuCapacity: 110, coolingCapacityW: 125 }, thermalAssembly: { fanHealth: 100, interfaceEfficiency: 100, heatsinkEfficiency: 100, intakeAirflowEfficiency: 15 } },
    symptom: '剪辑机风扇转速正常，机箱内热量却难以排出。比较进气与散热接触。',
    candidates: ['cooling', 'psu', 'case'], cause: 'case',
    explanation: '机箱进气受限会降低有效风量，即使散热接触正常也可能升温。恢复教学进气效率后比较温度和降频。',
    recover: state => configureComputerState(state, { thermalAssembly: { fanHealth: 100, interfaceEfficiency: 100, heatsinkEfficiency: 100, intakeAirflowEfficiency: 100 } }),
  },
  network: {
    seed: 62081, workload: 'network-lab',
    setup: { networkLink: { cableIntegrityPercent: 100, negotiatedSpeedMbps: 1000 }, networkStack: { resolverConfigured: false, gameServiceAllowed: true }, networkDriver: { profile: 'native-offload' } },
    symptom: '远征站能建立有线链路，却无法访问游戏服务。区分本地链路、驱动与名称解析。',
    candidates: ['driver', 'network', 'cpu'], cause: 'network',
    explanation: '链路协商成功只说明本地连接可用。恢复虚拟 DNS 解析配置后，同一服务请求才能完成名称解析。',
    recover: state => configureComputerState(state, { networkStack: { resolverConfigured: true, gameServiceAllowed: true } }),
  },
  firmware: {
    seed: 62082, workload: 'boot-check',
    setup: { cmosBattery: { healthPercent: 20, bootOrderConfigured: false } },
    symptom: '主板自检通过，断电后启动顺序却消失。检查固件设置保持与启动设备。',
    candidates: ['storage', 'motherboard', 'firmware'], cause: 'firmware',
    explanation: '本模型中 CMOS 电池健康度与启动顺序设置共同决定配置保持。恢复电池和启动顺序后，固件才能继续交接。',
    recover: state => configureComputerState(state, { cmosBattery: { healthPercent: 100, bootOrderConfigured: true } }),
  },
  operatingSystem: {
    seed: 62083, workload: 'game-1080p',
    setup: { profile: { memoryCapacityGb: 24 }, pagingFile: { mode: 'custom', capacityGb: 4, commitChargeGb: 38 } },
    symptom: '系统能进入桌面，战场应用却无法分配内存。对照物理容量与提交额度。',
    candidates: ['memory', 'storage', 'operatingSystem'], cause: 'operatingSystem',
    explanation: '提交需求超过物理内存与分页文件形成的提交上限时，应用分配会被阻止。恢复系统管理分页文件后比较提交额度。',
    recover: state => applySimulationCommand(state, { type: 'set-paging-file', mode: 'system-managed', capacityGb: 32 }).state,
  },
  driver: {
    seed: 62084, workload: 'boot-check',
    setup: { bootStorageDriver: { binding: 'incompatible' } },
    symptom: '固件识别到系统盘，启动却在驱动接管时中断。比较存储设备与驱动绑定。',
    candidates: ['storage', 'firmware', 'driver'], cause: 'driver',
    explanation: '启动存储驱动与控制器绑定不匹配时，系统无法继续载入。恢复匹配绑定后，保持启动工况复测。',
    recover: state => configureComputerState(state, { bootStorageDriver: { binding: 'matched' } }),
  },
  display: {
    seed: 62085, workload: 'game-1080p',
    setup: { profile: { displayRefreshHz: 165, gpuCapacity: 180 }, displayLink: { cableMaxRefreshHz: 60, dockMaxRefreshHz: 144 } },
    symptom: '渲染预览流畅，屏幕输出却停在较低刷新率。比较 GPU 渲染与显示链路。',
    candidates: ['gpu', 'driver', 'display'], cause: 'display',
    explanation: '显示输出受面板、线材和扩展坞中最低上限约束。恢复匹配的线材链路后，扩展坞仍限制输出，GPU 渲染能力不会因此增加。',
    recover: state => configureComputerState(state, { displayLink: { cableMaxRefreshHz: 144, dockMaxRefreshHz: 144 } }),
  },
  gpu: {
    seed: 62031, workload: 'creator-4k',
    setup: { profile: { cpuCapacity: 150, gpuCapacity: 160, vramCapacityGb: 6, memoryCapacityGb: 48 }, variables: { textureWorkingSetGb: 12 } },
    symptom: '陌生素材站运行高细节预览时画面卡顿。处理器与图形端都在工作，先找出资源在哪一段排队。',
    candidates: ['cpu', 'memory', 'gpu'], cause: 'gpu',
    explanation: '纹理工作集超过独立显存时会产生溢出，数据转移也会增加系统内存压力。缩小纹理工作集可减少这部分等待。',
    recover: state => applySimulationCommand(state, { type: 'set-variable', variable: 'texture-workset-gb', value: 4 }).state,
  },
  memory: {
    seed: 62042, workload: 'creator-4k',
    setup: { profile: { cpuCapacity: 150, gpuCapacity: 160, memoryCapacityGb: 24, storageReadMbps: 900 }, variables: { workingSetGb: 36, textureWorkingSetGb: 3 } },
    symptom: '另一台剪辑站切换项目时频繁停顿，存储队列也变忙。找出首先需要缓解的压力。',
    candidates: ['storage', 'cpu', 'memory'], cause: 'memory',
    explanation: '工作集超过可用物理内存后，分页会增加存储请求。缩小工作集可同时减轻内存压力和存储队列。',
    recover: state => applySimulationCommand(state, { type: 'set-variable', variable: 'working-set-gb', value: 14 }).state,
  },
  cooling: {
    seed: 62053, workload: 'creator-4k',
    setup: { profile: { cpuCapacity: 110, gpuCapacity: 150, coolingCapacityW: 125 }, thermalAssembly: { fanHealth: 100, interfaceEfficiency: 25, heatsinkEfficiency: 100, intakeAirflowEfficiency: 100 } },
    symptom: '新工作站风扇在转，持续负载后核心温度仍然升高。比较散热接触与机箱风道的证据。',
    candidates: ['case', 'cpu', 'cooling'], cause: 'cooling',
    explanation: '风扇与进气正常时，接触传热效率低仍会限制热量传递。恢复教学模型中的接触效率后，比较同负载温度与降频。',
    recover: state => configureComputerState(state, { thermalAssembly: { fanHealth: 100, interfaceEfficiency: 100, heatsinkEfficiency: 100, intakeAirflowEfficiency: 100 } }),
  },
  psu: {
    seed: 62064, workload: 'game-1080p',
    setup: { profile: { cpuCapacity: 120, gpuCapacity: 180, psuCapacityW: 210 } },
    symptom: '远征车载工作站在图形负载下性能下降。检查本机负载与供电链，寻找限制来源。',
    candidates: ['gpu', 'cooling', 'psu'], cause: 'psu',
    explanation: '电源可用容量限制整机负载，GPU 利用率变化可能是供电限制的结果。提高模拟供电容量后比较相同负载的余量。',
    recover: state => configureComputerState(state, { profile: { psuCapacityW: 650 } }),
  },
};

export function getAdventureTransfer(world: AdventureWorld): Exercise | undefined {
  return world in exercises ? exercises[world as TransferWorld] : undefined;
}

export function createTransferMachine(exercise: Exercise) {
  const state = createComputerState(exercise.seed, exercise.workload, exercise.setup);
  return exercise.initialize?.(state) ?? state;
}

export function readTransferEvidence(component: SimulationComponentId, state: ComputerState) {
  const base = readMissionScan(component, state);
  const { metrics, profile, thermalAssembly } = state;
  if (component === 'gpu') return `${base} · 显存溢出 ${metrics.gpuMemoryOverflowGb} GB · 显存容量 ${profile.vramCapacityGb} GB${metrics.gpuRenderFps === undefined ? '' : ' · 渲染 ' + metrics.gpuRenderFps + ' FPS'}`;
  if (component === 'memory') return `${base} · 物理容量 ${profile.memoryCapacityGb} GB`;
  if (component === 'cooling' && thermalAssembly) return `${base} · 接触传热 ${thermalAssembly.interfaceEfficiency}% · 降频 ${metrics.cpuThrottle}%`;
  if (component === 'case' && thermalAssembly) return `${base} · 进气效率 ${thermalAssembly.intakeAirflowEfficiency ?? '未知'}%`;
  if (component === 'psu') return `${base} · 额定教学容量 ${profile.psuCapacityW} W`;
  if (component === 'storage' && metrics.storageDriverReadCapacityMbps !== undefined) return `${base} · 驱动读取上限 ${metrics.storageDriverReadCapacityMbps} MB/s · ${metrics.storageDriverDmaEnabled ? 'DMA' : 'PIO'}`;
  if (component === 'motherboard' && state.atxMainPowerConnector) return `${base} · 主供电连接 ${state.atxMainPowerConnector.integrityPercent}% · ${metrics.bootStatus}`;
  if (component === 'network' && metrics.dnsResolutionMs !== undefined) return `${base} · 协商链路 ${metrics.networkLinkSpeedMbps ?? '未知'} Mbps · DNS ${metrics.dnsResolutionMs} ms · ${metrics.networkServerReachable ? '服务可达' : '服务不可达'}`;
  if (component === 'firmware' && metrics.cmosBatteryVoltageV !== undefined) return `${base} · CMOS ${metrics.cmosBatteryVoltageV} V · ${metrics.firmwareSettingsRetained ? '设置保留' : '设置未保留'}`;
  if (component === 'operatingSystem' && metrics.memoryCommitLimitGb !== undefined) return `${base} · 提交 ${metrics.memoryCommitChargeGb} / ${metrics.memoryCommitLimitGb} GB`;
  if (component === 'driver' && state.bootStorageDriver) return `${base} · 启动存储驱动绑定 ${state.bootStorageDriver.binding === 'matched' ? '匹配' : '不匹配'}`;
  if (component === 'driver' && state.networkDriver) return `${base} · 网卡驱动 ${state.networkDriver.profile === 'native-offload' ? '原生模式' : '兼容轮询'}`;
  if (component === 'display' && state.displayLink) return `面板 ${profile.displayRefreshHz} Hz · 线材上限 ${state.displayLink.cableMaxRefreshHz} Hz · 扩展坞 ${state.displayLink.dockMaxRefreshHz ?? '无'} · 输出 ${metrics.displayRefreshHz ?? '未知'} Hz`;
  return base;
}
