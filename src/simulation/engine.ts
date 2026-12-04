import type { ComponentId } from '../game/types';

export const SIMULATION_RULES_VERSION = 'pc-world-sim-1';
export const SIMULATION_STEP_MS = 100;
const MAX_EVENT_HISTORY = 500;

export type SimulationComponentId = ComponentId | 'network' | 'firmware' | 'operatingSystem' | 'driver' | 'display';
export type SimulationWorld =
  | 'overview' | 'cpu' | 'gpu' | 'memory' | 'storage' | 'cooling' | 'psu' | 'motherboard' | 'case'
  | 'network' | 'firmware' | 'operatingSystem' | 'driver' | 'display';
export type WorkloadId = 'desktop' | 'game-1080p' | 'creator-4k' | 'network-lab' | 'boot-check';
export type ExperimentVariable = 'resolution-scale' | 'working-set-gb' | 'texture-workset-gb' | 'storage-free-space-gb' | 'fan-curve' | 'network-distance-km';

export type SimulationMetrics = {
  fps: number;
  cpuUtilization: number;
  cpuTemperature: number;
  cpuThrottle: number;
  gpuUtilization: number;
  memoryUtilization: number;
  vramUtilization: number;
  gpuMemoryOverflowGb: number;
  storageActivity: number;
  storageFreeSpaceGb: number;
  writeFailure: boolean;
  gpuPowerLimit: number;
  networkLatencyMs: number;
  packetLossPercent: number;
  systemPowerW: number;
  powerHeadroomW: number;
  stabilityScore: number;
  bootStatus: '就绪' | '主板自检失败' | '固件检查失败' | '未找到启动设备' | '驱动未就绪';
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
export type SimulationComponents = Record<SimulationComponentId, SimulationComponent>;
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
  rulesVersion: typeof SIMULATION_RULES_VERSION;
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
};

export type SimulationCommand =
  | { type: 'inspect'; component: SimulationComponentId }
  | { type: 'switch-world'; world: SimulationWorld }
  | { type: 'set-workload'; workload: WorkloadId }
  | { type: 'set-variable'; variable: ExperimentVariable; value: number }
  | { type: 'degrade-component'; component: SimulationComponentId; amount: number }
  | { type: 'repair-component'; component: SimulationComponentId };

export type TimedSimulationCommand = { atTick: number; command: unknown };
export type CommandResult = { accepted: boolean; state: ComputerState; reason?: string };
export type ReplayResult = { state: ComputerState; acceptedCommands: number; rejectedCommands: number };
export type SimulationSetup = {
  profile?: Partial<ComputerProfile>;
  variables?: Partial<SimulationVariables>;
  componentHealth?: Partial<Record<SimulationComponentId, number>>;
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

function healthFactor(components: SimulationComponents, id: SimulationComponentId): number {
  const component = components[id];
  return component.installed ? clamp(component.health, 0, 100) / 100 : 0;
}

function calculateMetrics(state: ComputerState, tick: number): SimulationMetrics {
  const workload = workloads[state.workloadId];
  const profile = state.profile;
  const components = state.components;
  const cpuCapacity = profile.cpuCapacity * healthFactor(components, 'cpu');
  const gpuCapacity = profile.gpuCapacity * healthFactor(components, 'gpu');
  const vramCapacityGb = profile.vramCapacityGb * healthFactor(components, 'gpu');
  const memoryCapacity = profile.memoryCapacityGb * healthFactor(components, 'memory');
  const storageCapacity = profile.storageReadMbps * healthFactor(components, 'storage');
  const requestedTextureGb = state.variables.textureWorkingSetGb ?? 6;
  const gpuMemoryOverflowGb = Math.max(0, requestedTextureGb - vramCapacityGb);
  const requestedMemoryGb = (state.variables.workingSetGb ?? workload.workingSetGb) + gpuMemoryOverflowGb * 1.5;
  const requestedGpuDemand = workload.gpuDemand * state.variables.resolutionScale ** 2;
  const cpuDemand = workload.cpuDemand;
  const cpuUtilization = cpuCapacity > 0 ? clamp((cpuDemand / cpuCapacity) * 100, 0, 100) : 100;
  const cpuSupplyRatio = cpuDemand > 0 ? clamp(cpuCapacity / cpuDemand, 0, 1) : 1;
  const gpuSupplyRatio = requestedGpuDemand > 0 ? clamp(gpuCapacity / requestedGpuDemand, 0, 1) : 1;
  const memoryUtilization = memoryCapacity > 0 ? clamp((requestedMemoryGb / memoryCapacity) * 100, 0, 100) : 100;
  const vramUtilization = vramCapacityGb > 0 ? (requestedTextureGb / vramCapacityGb) * 100 : 100;
  const writeFailure = state.variables.storageFreeSpaceGb < 5;
  const pagingMbps = Math.max(0, requestedMemoryGb - memoryCapacity) * 95;
  const storageDemand = workload.storageReadMbps + pagingMbps + (writeFailure ? 520 : 0);
  const storageRatio = storageDemand > 0 ? clamp(storageCapacity / storageDemand, 0, 1) : 1;
  const memoryRatio = requestedMemoryGb > 0 ? clamp(memoryCapacity / requestedMemoryGb, 0, 1) : 1;
  const vramRatio = requestedTextureGb > 0 ? clamp(vramCapacityGb / requestedTextureGb, 0, 1) : 1;
  const fanEfficiency = healthFactor(components, 'cooling') * healthFactor(components, 'case') * (0.45 + state.variables.fanCurve / 180);
  const estimatedCpuPowerW = 38 + cpuUtilization * 1.12;
  const coolingRatio = estimatedCpuPowerW / Math.max(profile.coolingCapacityW * fanEfficiency, 1);
  const coolingFaultPenalty = (1 - healthFactor(components, 'cooling')) * 38;
  const caseFaultPenalty = (1 - healthFactor(components, 'case')) * 24;
  const cpuTemperature = clamp(36 + cpuUtilization * 0.34 + Math.max(0, coolingRatio - 0.65) * 20 + coolingFaultPenalty + caseFaultPenalty - state.variables.fanCurve * 0.04, 25, 125);
  const cpuThrottle = cpuTemperature <= 86 ? 0 : clamp((cpuTemperature - 86) * 2.5, 0, 80);
  const thermalRatio = 1 - cpuThrottle / 100;
  const gpuUtilization = clamp((requestedGpuDemand / Math.max(gpuCapacity, 1)) * 100 * cpuSupplyRatio * thermalRatio, 0, 100);
  const estimatedGpuPowerW = 42 + gpuUtilization * 2.05;
  const systemPowerW = estimatedCpuPowerW + estimatedGpuPowerW + 78;
  const psuCapacityW = profile.psuCapacityW * healthFactor(components, 'psu');
  const psuRatio = systemPowerW > 0 ? clamp(psuCapacityW / systemPowerW, 0, 1) : 1;
  const gpuPowerLimit = (1 - psuRatio) * 100;
  const networkHealth = healthFactor(components, 'network');
  const networkDistanceLatency = state.variables.networkDistanceKm * 0.012;
  const networkCapacity = profile.networkBandwidthMbps * networkHealth;
  const networkLoad = workload.networkMbps / Math.max(networkCapacity, 1);
  const networkLatencyMs = profile.networkBaseLatencyMs + networkDistanceLatency + Math.max(0, networkLoad - 0.7) * 95;
  const packetLossPercent = clamp((networkLoad - 1) * 22 + (1 - networkHealth) * 15, 0, 60);
  const bootStatus = !components.motherboard.installed || healthFactor(components, 'motherboard') < 0.2 ||
      (state.workloadId === 'boot-check' && healthFactor(components, 'memory') < 0.2)
    ? '主板自检失败'
    : !components.firmware.installed || healthFactor(components, 'firmware') < 0.25
      ? '固件检查失败'
      : !components.storage.installed || healthFactor(components, 'storage') < 0.2
        ? '未找到启动设备'
        : !components.operatingSystem.installed || healthFactor(components, 'operatingSystem') < 0.2
          ? '未找到启动设备'
          : !components.driver.installed || healthFactor(components, 'driver') < 0.2
            ? '驱动未就绪'
            : '就绪';
  const displayCap = profile.displayRefreshHz * healthFactor(components, 'display');
  const effectiveRatio = Math.min(cpuSupplyRatio, gpuSupplyRatio, memoryRatio, vramRatio, storageRatio, psuRatio, thermalRatio, displayCap / Math.max(workload.targetFps, 1));
  const jitter = 0.985 + seededUnit(state.seed, tick) * 0.03;
  const bootPenalty = state.workloadId === 'boot-check' && bootStatus !== '就绪' ? 0 : 1;
  const fps = workload.targetFps * effectiveRatio * jitter * bootPenalty;
  const stabilityScore = clamp(100 - Math.max(0, systemPowerW - psuCapacityW) / Math.max(systemPowerW, 1) * 100 - cpuThrottle * 0.45 - packetLossPercent * 0.35, 0, 100);

  return {
    fps: rounded(fps),
    cpuUtilization: rounded(cpuUtilization),
    cpuTemperature: rounded(cpuTemperature),
    cpuThrottle: rounded(cpuThrottle),
    gpuUtilization: rounded(gpuUtilization),
    memoryUtilization: rounded(memoryUtilization),
    vramUtilization: rounded(vramUtilization),
    gpuMemoryOverflowGb: rounded(gpuMemoryOverflowGb),
    storageActivity: rounded(storageCapacity > 0 ? clamp((storageDemand / storageCapacity) * 100, 0, 100) : 100),
    storageFreeSpaceGb: rounded(state.variables.storageFreeSpaceGb),
    writeFailure,
    gpuPowerLimit: rounded(gpuPowerLimit),
    networkLatencyMs: rounded(networkLatencyMs),
    packetLossPercent: rounded(packetLossPercent),
    systemPowerW: rounded(systemPowerW),
    powerHeadroomW: rounded(psuCapacityW - systemPowerW),
    stabilityScore: rounded(stabilityScore),
    bootStatus,
  };
}

function currentSignals(state: ComputerState, metrics: SimulationMetrics): string[] {
  const signals: string[] = [];
  const targetFps = workloads[state.workloadId].targetFps;
  if (metrics.cpuThrottle >= 5) signals.push('cpu-thermal-throttle');
  if (metrics.cpuUtilization >= 95 && metrics.fps < targetFps * 0.9) signals.push('cpu-bound');
  if (metrics.memoryUtilization >= 95 && (metrics.storageActivity >= 95 || metrics.writeFailure)) signals.push('memory-pressure');
  if (metrics.storageActivity >= 95) signals.push('storage-saturation');
  if (metrics.writeFailure) signals.push('storage-full');
  if (metrics.vramUtilization >= 100) signals.push('vram-pressure');
  if (metrics.gpuPowerLimit >= 5) signals.push('psu-power-limit');
  if (metrics.gpuUtilization >= 95 && metrics.fps < targetFps * 0.9) signals.push('gpu-bound');
  if (state.profile.displayRefreshHz * healthFactor(state.components, 'display') < targetFps && metrics.fps < targetFps * 0.9) signals.push('display-refresh-limit');
  if (metrics.packetLossPercent >= 2 || metrics.networkLatencyMs >= 120) signals.push('network-congestion');
  if (metrics.bootStatus !== '就绪') signals.push('boot-chain-failure');
  return signals;
}

const signalMessages: Record<string, { cause: string; recovered: string }> = {
  'cpu-thermal-throttle': { cause: '散热余量不足，CPU 温度升高并触发保护性降频。', recovered: 'CPU 温度回到安全区间，热降频已解除。' },
  'memory-pressure': { cause: '当前工作集超过可用内存，系统开始压缩或换页。', recovered: '工作集回到可用内存范围，内存压力已解除。' },
  'storage-saturation': { cause: '存储请求超过可持续读取能力，队列与等待时间上升。', recovered: '存储负载回到设备可持续范围。' },
  'storage-full': { cause: '系统盘可用空间低于安全余量，应用缓存与页面文件写入失败。', recovered: '系统盘恢复可用空间，缓存和页面文件可以继续写入。' },
  'vram-pressure': { cause: '图形纹理工作集超过独立显存容量，溢出数据需要通过共享路径访问。', recovered: '纹理工作集回到显存容量内，显存溢出已解除。' },
  'psu-power-limit': { cause: '整机瞬时功耗超过供电余量，部件受到功率限制。', recovered: '供电恢复余量，功率限制已解除。' },
  'gpu-bound': { cause: '图形工作量已占满 GPU，帧率受图形处理能力限制。', recovered: 'GPU 工作量已有余量，图形瓶颈已解除。' },
  'network-congestion': { cause: '网络负载、链路距离或网卡状态正在增加延迟与丢包。', recovered: '网络延迟和丢包回到当前链路的正常范围。' },
  'boot-chain-failure': { cause: '虚拟启动链检查失败，需沿固件、启动设备、系统和驱动逐项排查。', recovered: '虚拟启动链各阶段均已通过检查。' },
};

export function createComputerState(seed: number, workloadId: WorkloadId = 'desktop', setup: SimulationSetup = {}): ComputerState {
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
  return configureComputerState(base, setup);
}

/**
 * Applies trusted scenario content to the virtual machine and recalculates its
 * observable state. Player submitted changes must continue to use validated
 * SimulationCommand values instead.
 */
export function configureComputerState(state: ComputerState, setup: SimulationSetup, actionMessage?: string): ComputerState {
  if (!setup || typeof setup !== 'object') throw new TypeError('Simulation setup must be an object');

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

  const components = { ...state.components };
  for (const [componentId, health] of Object.entries(setup.componentHealth ?? {}) as [SimulationComponentId, number][]) {
    if (!componentIds.includes(componentId) || !Number.isFinite(health) || health < 0 || health > 100) {
      throw new RangeError('Invalid component health: ' + componentId);
    }
    components[componentId] = { ...components[componentId], health };
  }

  const configured = { ...state, profile, variables, components };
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
    const bounds: Record<ExperimentVariable, [number, number]> = {
      'resolution-scale': [0.5, 2],
      'working-set-gb': [1, 64],
      'texture-workset-gb': [0.5, 64],
      'storage-free-space-gb': [0, 10_000],
      'fan-curve': [0, 100],
      'network-distance-km': [1, 5000],
    };
    const [min, max] = bounds[value.variable as ExperimentVariable];
    if (value.value < min || value.value > max) return null;
    return { type: 'set-variable', variable: value.variable as ExperimentVariable, value: value.value };
  }
  if (value.type === 'degrade-component' && hasExactKeys(value, ['type', 'component', 'amount']) && componentIds.includes(value.component as SimulationComponentId) && typeof value.amount === 'number' && Number.isFinite(value.amount) && value.amount > 0 && value.amount <= 100) {
    return { type: 'degrade-component', component: value.component as SimulationComponentId, amount: value.amount };
  }
  if (value.type === 'repair-component' && hasExactKeys(value, ['type', 'component']) && componentIds.includes(value.component as SimulationComponentId)) {
    return { type: 'repair-component', component: value.component as SimulationComponentId };
  }
  return null;
}

export function applySimulationCommand(state: ComputerState, input: unknown): CommandResult {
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
  }
  return { accepted: true, state: next };
}

export function stepSimulation(state: ComputerState): ComputerState {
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
  if (!Number.isSafeInteger(steps) || steps < 0 || steps > 100_000) throw new RangeError('steps 必须是 0 到 100000 之间的整数');
  let current = state;
  for (let index = 0; index < steps; index += 1) current = stepSimulation(current);
  return current;
}

export function replaySimulationFrom(initialState: ComputerState, commands: TimedSimulationCommand[], finalTick: number): ReplayResult {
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

export function simulationFingerprint(state: ComputerState): string {
  return JSON.stringify({
    rulesVersion: state.rulesVersion,
    seed: state.seed,
    tick: state.tick,
    elapsedMs: state.elapsedMs,
    activeWorld: state.activeWorld,
    workloadId: state.workloadId,
    components: state.components,
    profile: state.profile,
    variables: state.variables,
    metrics: state.metrics,
    activeSignals: state.activeSignals,
    events: state.events,
  });
}
