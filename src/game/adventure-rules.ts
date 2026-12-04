import { applySimulationCommand, type ComputerState, type SimulationCommand, type SimulationComponentId } from '../simulation/engine.ts';
import type { AdventureMission } from './adventure-mission';

export type RepairApproach = 'full' | 'field-patch';

export type MissionContract = { title: string; target: string; current: string; passed: boolean };

export const ADVENTURE_RULES_VERSION = 'pc-world-adventure-1';

export function scoreAdventureMission(approach: RepairApproach, wrongPredictions: number, observations: number, extraScans: number): number {
  return Math.max(25, 100 - (approach === 'field-patch' ? 8 : 0) - wrongPredictions * 18 - Math.max(0, observations - 1) * 6 - Math.max(0, extraScans) * 5);
}

export function readMissionScan(component: SimulationComponentId, state: ComputerState): string {
  const { metrics, variables, profile } = state;
  const health = state.components[component].health;
  if (health < 65) return '结构异常 · 虚拟健康度 ' + health + '%';
  switch (component) {
    case 'cpu': return '占用 ' + metrics.cpuUtilization + '% · 核心温度 ' + metrics.cpuTemperature + '°C';
    case 'gpu': return '占用 ' + metrics.gpuUtilization + '% · 显存 ' + metrics.vramUtilization + '%';
    case 'memory': return '内存压力 ' + metrics.memoryUtilization + '% · 工作集 ' + (variables.workingSetGb ?? '自动') + ' GB';
    case 'storage': return '存储活动 ' + metrics.storageActivity + '% · 剩余空间 ' + metrics.storageFreeSpaceGb + ' GB';
    case 'cooling': return '核心温度 ' + metrics.cpuTemperature + '°C · 风扇曲线 ' + variables.fanCurve + '%';
    case 'psu': return '整机功耗 ' + metrics.systemPowerW + ' W · 供电余量 ' + metrics.powerHeadroomW + ' W';
    case 'motherboard': return '平台自检 · ' + metrics.bootStatus;
    case 'case': return '风道温度 ' + metrics.cpuTemperature + '°C · 散热容量 ' + profile.coolingCapacityW + ' W';
    case 'network': return '延迟 ' + metrics.networkLatencyMs + ' ms · 丢包 ' + metrics.packetLossPercent + '%';
    case 'firmware': return '固件握手 · ' + metrics.bootStatus;
    case 'operatingSystem': return '系统载入 · ' + metrics.bootStatus;
    case 'driver': return '设备驱动 · ' + metrics.bootStatus;
    case 'display': return '刷新上限 ' + profile.displayRefreshHz + ' Hz · 输出链路 ' + metrics.bootStatus;
  }
  return '信号读取完成';
}

export function startAdventureMission(source: ComputerState, mission: AdventureMission): ComputerState {
  let next = applySimulationCommand(source, { type: 'switch-world', world: mission.world }).state;
  next = applySimulationCommand(next, { type: 'set-workload', workload: mission.workload }).state;
  if (mission.variable) {
    next = applySimulationCommand(next, { type: 'set-variable', variable: mission.variable.name, value: mission.variable.value }).state;
  }
  if (mission.faultAmount > 0) {
    next = applySimulationCommand(next, { type: 'degrade-component', component: mission.component, amount: mission.faultAmount }).state;
  }
  return next;
}

export function missionApproachCommands(mission: AdventureMission, approach: RepairApproach): SimulationCommand[] {
  const commands: SimulationCommand[] = [];
  if (mission.world === 'gpu') commands.push({ type: 'set-variable', variable: 'resolution-scale', value: approach === 'full' ? 1 : 0.85 });
  else if (mission.world === 'memory') commands.push({ type: 'set-variable', variable: 'working-set-gb', value: approach === 'full' ? 12 : 8 });
  else if (mission.world === 'storage') commands.push({ type: 'set-workload', workload: approach === 'full' ? 'game-1080p' : 'desktop' });
  if (mission.faultAmount > 0) {
    commands.push({ type: 'repair-component', component: mission.component });
    if (approach === 'field-patch') commands.push({ type: 'degrade-component', component: mission.component, amount: mission.patchWear ?? 15 });
  }
  return commands;
}



export function identifyMissionCause(state: ComputerState): string {
  if (state.activeSignals.includes('boot-chain-failure')) {
    const bootStages: Array<[SimulationComponentId, string]> = [
      ['motherboard', '主板'], ['firmware', 'BIOS/UEFI'], ['storage', '存储'],
      ['operatingSystem', '操作系统'], ['driver', '驱动'],
    ];
    const failedStage = bootStages.find(([component]) => !state.components[component].installed || state.components[component].health < 20);
    if (failedStage) return failedStage[1];
  }
  const signals: Array<[string, string]> = [
    ['vram-pressure', 'GPU'], ['memory-pressure', '内存'], ['storage-saturation', '存储'],
    ['cpu-thermal-throttle', '散热'], ['psu-power-limit', '供电'], ['network-congestion', '网络'],
    ['cpu-bound', 'CPU'], ['gpu-bound', 'GPU'], ['display-refresh-limit', '显示器'],
  ];
  return signals.find(([signal]) => state.activeSignals.includes(signal))?.[1] ?? '没有触发异常信号';
}


export function evaluateMissionContract(mission: AdventureMission, state: ComputerState): MissionContract {
  const { metrics } = state;
  switch (mission.world) {
    case 'cpu': return { title: '帧率回到稳定区间', target: '≥ 100 FPS', current: `${metrics.fps} FPS`, passed: metrics.fps >= 100 };
    case 'gpu': return { title: '渲染负载留出余量', target: 'GPU ≤ 90%', current: `${metrics.gpuUtilization}%`, passed: metrics.gpuUtilization <= 90 && metrics.fps >= 100 };
    case 'memory': return { title: '工作集退出换页区', target: '内存 ≤ 85%', current: `${metrics.memoryUtilization}%`, passed: metrics.memoryUtilization <= 85 };
    case 'storage': return { title: '存储队列恢复畅通', target: '活动度 ≤ 80%', current: `${metrics.storageActivity}%`, passed: metrics.storageActivity <= 80 };
    case 'cooling': return { title: '解除热保护降频', target: '温度 < 86°C', current: `${metrics.cpuTemperature}°C · 降频 ${metrics.cpuThrottle}%`, passed: metrics.cpuTemperature < 86 && metrics.cpuThrottle < 5 };
    case 'psu': return { title: '为整机负载留出供电余量', target: '余量 ≥ 50 W', current: `${metrics.powerHeadroomW} W`, passed: metrics.powerHeadroomW >= 50 };
    case 'motherboard': return { title: '通过主板 POST 自检', target: '主板自检通过', current: metrics.bootStatus, passed: metrics.bootStatus === '就绪' };
    case 'case': return { title: '恢复机箱风道与散热余量', target: '温度 < 86°C', current: `${metrics.cpuTemperature}°C`, passed: metrics.cpuTemperature < 86 && metrics.cpuThrottle < 5 };
    case 'network': return { title: '稳定远程链路', target: '丢包 < 2% · 延迟 < 120 ms', current: `${metrics.packetLossPercent}% · ${metrics.networkLatencyMs} ms`, passed: metrics.packetLossPercent < 2 && metrics.networkLatencyMs < 120 };
    case 'firmware': return { title: '固件完成设备移交', target: '固件检查通过', current: metrics.bootStatus, passed: metrics.bootStatus === '就绪' };
    case 'operatingSystem': return { title: '系统映像成功载入', target: '系统载入完成', current: metrics.bootStatus, passed: metrics.bootStatus === '就绪' };
    case 'driver': return { title: '设备驱动完成初始化', target: '设备就绪', current: metrics.bootStatus, passed: metrics.bootStatus === '就绪' };
    case 'display': return { title: '恢复目标刷新体验', target: '≥ 100 FPS', current: `${metrics.fps} FPS`, passed: metrics.fps >= 100 };
  }
}


export function missionSignalsCleared(state: ComputerState): boolean {
  return state.activeSignals.length === 0;
}

export const simulationStepTicks = 10;
export const droneMoveTicks = 2;
export const droneStepSize = 0.13;
export const scanInteractionRadius = 0.19;
export const fullRepairTicks = simulationStepTicks * 2;
export const fieldPatchTicks = simulationStepTicks;
export const scanCandidates: SimulationComponentId[] = [
  'cpu', 'gpu', 'memory', 'storage', 'cooling', 'psu', 'motherboard', 'case',
  'network', 'firmware', 'operatingSystem', 'driver', 'display',
];
export function scanBeaconPosition(component: SimulationComponentId): [number, number] {
  const index = scanCandidates.indexOf(component);
  const angle = (index / scanCandidates.length) * Math.PI * 2 - Math.PI / 2;
  return [Math.cos(angle) * 0.5, Math.sin(angle) * 0.5];
}
function droneMovesToBeacon(position: readonly [number, number], beacon: readonly [number, number]): number {
  if (Math.hypot(position[0] - beacon[0], position[1] - beacon[1]) <= scanInteractionRadius) return 0;
  return Math.ceil(Math.max(0, Math.abs(beacon[0] - position[0]) - scanInteractionRadius) / droneStepSize) + Math.ceil(Math.max(0, Math.abs(beacon[1] - position[1]) - scanInteractionRadius) / droneStepSize);
}
export function droneMovesAlongRoute(position: readonly [number, number], route: SimulationComponentId[]): number {
  let current = position;
  let steps = 0;
  for (const target of route) {
    const beacon = scanBeaconPosition(target);
    steps += droneMovesToBeacon(current, beacon);
    current = beacon;
  }
  return steps;
}

export function missionWindowTicksForRoute(route: SimulationComponentId[]): number {
  return 60 + Math.max(0, route.length - 1) * 24;
}

export function estimateMissionActionTicks(route: SimulationComponentId[], approach: RepairApproach): number {
  const moveTicks = droneMovesAlongRoute([0, 0], route) * droneMoveTicks;
  const scanTicks = route.length * simulationStepTicks;
  const observationTicks = simulationStepTicks;
  const repairTicks = approach === 'full' ? fullRepairTicks : fieldPatchTicks;
  return moveTicks + scanTicks + observationTicks + repairTicks;
}
