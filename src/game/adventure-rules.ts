import { applySimulationCommand, configureComputerState, type ComputerState, type SimulationCommand, type SimulationComponentId } from '../simulation/engine.ts';
import type { AdventureMission } from './adventure-mission';
import type { WorldMissionReplay } from './mission-replay';

export type RepairApproach = 'full' | 'field-patch';

export type MissionContract = { title: string; target: string; current: string; passed: boolean };

// Optional control readings help distinguish a root cause from a neighbouring symptom.
const crossChecks: Record<AdventureMission['world'], { component: SimulationComponentId; title: string; detail: string }> = {
  cpu: { component: 'gpu', title: '帧供给对照', detail: '对照 GPU 利用率，判断图形端是否在等待新帧。' },
  gpu: { component: 'memory', title: '渲染与内存对照', detail: '对照系统内存压力，区分渲染负载与换页卡顿。' },
  memory: { component: 'cpu', title: '处理器排除检查', detail: '对照 CPU 温度与占用，排查工作集以外的瓶颈。' },
  storage: { component: 'cpu', title: '队列与计算对照', detail: '对照处理器状态，区分存储等待和计算负载。' },
  cooling: { component: 'gpu', title: '热与渲染对照', detail: '对照 GPU 占用与显存，结合 CPU 温度判断热保护。' },
  psu: { component: 'cooling', title: '供电与温度对照', detail: '对照散热温度，排除热降频造成的性能下降。' },
  motherboard: { component: 'psu', title: '自检与供电对照', detail: '检查供电余量，结合平台自检定位启动链的失败点。' },
  case: { component: 'psu', title: '风道与供电对照', detail: '检查供电余量，区分机箱积热与供电不足。' },
  network: { component: 'cpu', title: '链路与计算对照', detail: '对照 CPU 状态，区分网络延迟和本机计算等待。' },
  firmware: { component: 'psu', title: '固件与供电对照', detail: '对照电源余量，结合固件握手判断启动在哪一步停住。' },
  operatingSystem: { component: 'driver', title: '提交额度与驱动对照', detail: '对照驱动状态，结合系统提交上限区分启动链与内存分配。' },
  driver: { component: 'display', title: '驱动与输出对照', detail: '检查显示输出，区分驱动初始化和显示设备限制。' },
  display: { component: 'driver', title: '输出与驱动对照', detail: '对照驱动状态，区分显示刷新限制与驱动异常。' },
};

export function adventureCrossCheck(mission: AdventureMission) {
  const check = crossChecks[mission.world];
  return check && !(mission.scanRoute ?? [mission.component]).includes(check.component) ? check : null;
}

export function adventureTacticalGoals(run: { wrongPredictions: number; extraScans: number; observations: number; approach: RepairApproach; complete: boolean; mission?: AdventureMission; scannedComponents?: SimulationComponentId[] }) {
  const check = run.mission ? adventureCrossCheck(run.mission) : null;
  return [
    { id: 'precision', title: '首次判对', description: '不提交错误判断', met: run.wrongPredictions === 0 },
    { id: 'scouting', title: '精准侦察', description: '只扫描任务所需线索', met: run.extraScans === 0 },
    { id: 'inference', title: '一次推演', description: '用一次推演确认根因', met: run.observations === 1 },
    { id: 'steady', title: '稳态收复', description: '使用标准维修完成复测', met: run.approach === 'full' },
    { id: 'tempo', title: '抢时突破', description: '使用快速维修完成复测', met: run.approach === 'field-patch' },
    ...(check ? [{ id: 'cross-check', title: check.title, description: `${check.detail} 首次判对并完成复测可获得。`,
      met: run.wrongPredictions === 0 && Boolean(run.scannedComponents?.includes(check.component)) }] : []),
  ].map((goal) => ({ ...goal, achieved: run.complete && goal.met }));
}

export function replayTacticalGoals(replay: WorldMissionReplay) {
  const scans = replay.actions.filter((action) => action.kind === 'scan').length;
  const observations = replay.actions.filter((action) => action.kind === 'observation');
  const required = replay.missionSnapshot?.scanRoute?.length ?? (replay.missionSnapshot ? 1 : null);
  if (required === null || !observations.some((action) => action.correct) || !replay.actions.some((action) => action.kind === 'repair')) return [];
  const firstLock = replay.actions.findIndex((action) => action.kind === 'lock');
  const scannedComponents = replay.actions.slice(0, firstLock < 0 ? 0 : firstLock)
    .flatMap((action) => action.kind === 'scan' ? [action.component] : []);
  return adventureTacticalGoals({ wrongPredictions: observations.filter((action) => !action.correct).length,
    extraScans: Math.max(0, scans - required), observations: observations.length, approach: replay.approach, complete: true,
    mission: replay.missionSnapshot, scannedComponents });
}

export function tacticalGoalRecordKey(world: string, goal: string) {
  return `adventure-tactical:${world}:${goal}`;
}

export const ADVENTURE_RULES_VERSION = 'pc-world-adventure-1';

export function scoreAdventureMission(approach: RepairApproach, wrongPredictions: number, observations: number, extraScans: number): number {
  return Math.max(25, 100 - (approach === 'field-patch' ? 8 : 0) - wrongPredictions * 18 - Math.max(0, observations - 1) * 6 - Math.max(0, extraScans) * 5);
}

/** Estimate the score if one part of a completed run changes, keeping the other choices fixed. */
export function adventureScoreRecovery(run: { approach: RepairApproach; wrongPredictions: number; observations: number; extraScans: number }) {
  const { approach, wrongPredictions, observations, extraScans } = run;
  const score = scoreAdventureMission(approach, wrongPredictions, observations, extraScans);
  const options = [
    ...(wrongPredictions > 0 || observations > 1 ? [{ id: 'inference', title: '先核对证据，一次判对',
      detail: '避免误判和重复推演。', score: scoreAdventureMission(approach, 0, 1, extraScans) }] : []),
    ...(extraScans > 0 ? [{ id: 'scouting', title: '沿必需信标扫描',
      detail: '跳过额外扫描，保留行动预算。', score: scoreAdventureMission(approach, wrongPredictions, observations, 0) }] : []),
    ...(approach === 'field-patch' ? [{ id: 'steady', title: '尝试标准维修',
      detail: '行动时间充足时选择稳态方案。', score: scoreAdventureMission('full', wrongPredictions, observations, extraScans) }] : []),
  ];
  return { score, options: options.map((option) => ({ ...option, gain: option.score - score })).sort((a, b) => b.gain - a.gain) };
}

export function readMissionScan(component: SimulationComponentId, state: ComputerState): string {
  const { metrics, variables, profile } = state;
  const health = state.components[component].health;
  if (health < 65) return '结构异常 · 虚拟健康度 ' + health + '%';
  switch (component) {
    case 'cpu': return metrics.cpuCacheHitRatePercent === undefined
      ? '占用 ' + metrics.cpuUtilization + '% · 核心温度 ' + metrics.cpuTemperature + '°C'
      : '占用 ' + metrics.cpuUtilization + '% · 缓存命中 ' + metrics.cpuCacheHitRatePercent + '% · 平均访问 ' + metrics.cpuCacheAverageAccessNs + ' ns';
    case 'gpu': return '占用 ' + metrics.gpuUtilization + '% · 显存 ' + metrics.vramUtilization + '%';
    case 'memory': return '内存压力 ' + metrics.memoryUtilization + '% · 工作集 ' + (variables.workingSetGb ?? '自动') + ' GB';
    case 'storage': return '存储活动 ' + metrics.storageActivity + '% · 剩余空间 ' + metrics.storageFreeSpaceGb + ' GB';
    case 'cooling': return '核心温度 ' + metrics.cpuTemperature + '°C · 风扇曲线 ' + variables.fanCurve + '%';
    case 'psu': return '整机功耗 ' + metrics.systemPowerW + ' W · 供电余量 ' + metrics.powerHeadroomW + ' W';
    case 'motherboard': return '平台自检 · ' + metrics.bootStatus;
    case 'case': return '风道温度 ' + metrics.cpuTemperature + '°C · 散热容量 ' + profile.coolingCapacityW + ' W';
    case 'network': return '延迟 ' + metrics.networkLatencyMs + ' ms · 丢包 ' + metrics.packetLossPercent + '%';
    case 'firmware': return '固件握手 · ' + metrics.bootStatus;
    case 'operatingSystem': return state.pagingFile
      ? `提交需求 ${metrics.memoryCommitChargeGb} GB · 上限 ${metrics.memoryCommitLimitGb} GB · ${metrics.applicationLaunchBlocked ? '应用被阻止启动' : '应用可启动'}`
      : '系统载入 · ' + metrics.bootStatus;
    case 'driver': return '设备驱动 · ' + metrics.bootStatus;
    case 'display': return '刷新上限 ' + profile.displayRefreshHz + ' Hz · 输出链路 ' + metrics.bootStatus;
  }
  return '信号读取完成';
}

export function startAdventureMission(source: ComputerState, mission: AdventureMission): ComputerState {
  let next = applySimulationCommand(source, { type: 'switch-world', world: mission.world }).state;
  if (mission.cpuCache) {
    next = applySimulationCommand(next, {
      type: 'set-cpu-cache', rulesVersion: mission.cpuCache.rulesVersion, enabled: true,
      cacheCapacityMb: mission.cpuCache.cacheCapacityMb,
      workingSetMb: mission.cpuCache.workingSetMb,
      accessPattern: mission.cpuCache.accessPattern,
    }).state;
  }
  if (mission.virtualMemory) {
    next = configureComputerState(next, {
      profile: { memoryCapacityGb: mission.virtualMemory.physicalMemoryGb },
      pagingFile: {
        mode: 'custom',
        capacityGb: mission.virtualMemory.pagingFileCapacityGb,
        commitChargeGb: mission.virtualMemory.commitChargeGb,
      },
    });
  }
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
  if (mission.cpuCache) {
    const strategy = approach === 'full'
      ? { cacheCapacityMb: 16, workingSetMb: 512, accessPattern: 'repeated' as const }
      : { cacheCapacityMb: 8, workingSetMb: 128, accessPattern: 'repeated' as const };
    commands.push({ type: 'set-cpu-cache', rulesVersion: mission.cpuCache.rulesVersion, enabled: true, ...strategy });
  }
  if (mission.virtualMemory) {
    commands.push({
      type: 'set-paging-file',
      mode: 'system-managed',
      capacityGb: approach === 'full' ? mission.virtualMemory.recoveredCapacityGb : mission.virtualMemory.fieldPatchCapacityGb,
    });
  }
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
  if (state.activeSignals.includes('memory-commit-limit-exceeded')) return '操作系统';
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
    case 'operatingSystem': return mission.virtualMemory
      ? { title: '战场应用恢复启动', target: '提交需求低于系统提交上限', current: `${metrics.memoryCommitChargeGb} / ${metrics.memoryCommitLimitGb} GB${metrics.applicationLaunchBlocked ? ' · 被阻止' : ' · 可启动'}`, passed: metrics.applicationLaunchBlocked === false && metrics.memoryCommitChargeGb !== undefined && metrics.memoryCommitLimitGb !== undefined && metrics.memoryCommitChargeGb < metrics.memoryCommitLimitGb }
      : { title: '系统映像成功载入', target: '系统载入完成', current: metrics.bootStatus, passed: metrics.bootStatus === '就绪' };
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
