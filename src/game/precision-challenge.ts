import {
  advanceSimulation,
  applySimulationCommand,
  createComputerState,
  fingerprintStringsMatch,
  LEGACY_SIMULATION_RULES_VERSION,
  SIMULATION_RULES_VERSION,
  simulationFingerprint,
  type ComputerState,
  type SimulationCommand,
  type SimulationComponentId,
  type ExperimentVariable,
  type SimulationSetup,
  type WorkloadId,
} from '../simulation/engine.ts';
import { createComputerState as createLegacyComputerState } from '../simulation/engine-v1.ts';
import { precisionScenarioWorldDocumentSchema } from '../../apps/api/arena-content.mjs';

export const PRECISION_RULES_VERSION = 'pc-world-precision-1';
export const BUILTIN_PRECISION_CONTENT_VERSION = 'precision-arena-v1';
export const precisionTargets = [10, 20, 30] as const;
export type PrecisionTarget = (typeof precisionTargets)[number];
export type PrecisionGoal = 'fps' | 'display-refresh' | 'network-latency' | 'boot';
export type PrecisionScenarioId =
  | 'cpu-supply' | 'gpu-render' | 'memory-pressure' | 'storage-queue' | 'cooling-throttle'
  | 'power-limit' | 'motherboard-post' | 'case-airflow' | 'network-latency' | 'firmware-check'
  | 'os-boot' | 'driver-startup' | 'display-refresh' | 'fan-curve-transfer';

export type PrecisionScenario = {
  id: PrecisionScenarioId;
  title: string;
  symptom: string;
  rootComponent: SimulationComponentId;
  rootLabel: string;
  expectedSignals: string[];
  workload: WorkloadId;
  setup: SimulationSetup;
  requiredInspections?: SimulationComponentId[];
  goal: PrecisionGoal;
  debrief: string;
  practiceSeed: number;
};

export type PrecisionRunAction = { atTick: number; command: SimulationCommand };
export type PrecisionChallenge = {
  rulesVersion: typeof PRECISION_RULES_VERSION;
  scenarioId: PrecisionScenarioId;
  targetPercent: PrecisionTarget;
  seed: number;
  maxActions: number;
  initialState: ComputerState;
  scenarioSnapshot?: PrecisionScenario;
};

export type PrecisionArenaCheckpoint = {
  schemaVersion: 1;
  scenarioId: PrecisionScenarioId;
  targetPercent: PrecisionTarget;
  seed: number;
  scenarioSnapshot?: PrecisionScenario;
  contentVersion: string | null;
  actions: PrecisionRunAction[];
  prediction: string;
  predictionLocked: boolean;
  selectedPart: SimulationComponentId;
  variable: { name: ExperimentVariable; value: number };
  computerFingerprint: string;
};

export type RestoredPrecisionArenaCheckpoint = {
  challenge: PrecisionChallenge;
  contentVersion?: string;
  computer: ComputerState;
  actions: PrecisionRunAction[];
  prediction: string;
  predictionLocked: boolean;
  selectedPart: SimulationComponentId;
  variable: { name: ExperimentVariable; value: number };
};

export type PrecisionRunResult = {
  valid: boolean;
  reason?: string;
  passed?: boolean;
  score?: number;
  grade?: 'S' | 'A' | 'B' | 'C';
  finalTick?: number;
  finalFingerprint?: string;
  improvement?: number;
  finalMetric?: number | string;
  clearedSignals?: string[];
  missingEvidence?: SimulationComponentId[];
};

export const precisionScenarios: PrecisionScenario[] = [
  { id: 'cpu-supply', title: 'CPU 供给跟不上', symptom: '帧率掉下去时，处理器负载已经顶满，显卡还有空闲。', rootComponent: 'cpu', rootLabel: 'CPU', expectedSignals: ['cpu-bound'], workload: 'game-1080p', setup: { componentHealth: { cpu: 40 } }, goal: 'fps', debrief: 'CPU 供给不足会让 GPU 等待新帧。修复 CPU 后，显卡利用率和帧率会一起恢复。', practiceSeed: 31014 },
  { id: 'gpu-render', title: '渲染管线过载', symptom: '画质拉高后帧率骤降，图形处理器持续满载。', rootComponent: 'gpu', rootLabel: 'GPU', expectedSignals: ['gpu-bound'], workload: 'game-1080p', setup: { variables: { resolutionScale: 1.8 } }, goal: 'fps', debrief: '分辨率倍率会按平方放大像素工作量。降低渲染倍率或修复 GPU，都能让图形队列回到可承受范围。', practiceSeed: 32021 },
  { id: 'memory-pressure', title: '工作集挤爆内存', symptom: '多任务切换卡顿，磁盘队列也跟着拉长。', rootComponent: 'memory', rootLabel: '内存', expectedSignals: ['memory-pressure'], workload: 'desktop', setup: { variables: { workingSetGb: 28 } }, goal: 'fps', debrief: '工作集超过物理内存后，页面数据被挪到磁盘，卡顿会沿内存和存储队列传播。释放工作集能同时降低两边压力。', practiceSeed: 33044 },
  { id: 'storage-queue', title: '存储队列被写满', symptom: '创作任务频繁等待，系统盘空间告急，缓存写入失败。', rootComponent: 'storage', rootLabel: '存储', expectedSignals: ['storage-full', 'storage-saturation'], workload: 'creator-4k', setup: { profile: { cpuCapacity: 120, gpuCapacity: 140, vramCapacityGb: 12, memoryCapacityGb: 64, storageReadMbps: 800 }, variables: { storageFreeSpaceGb: 2 } }, goal: 'fps', debrief: '磁盘空间不足会让缓存写入失败，还会把额外写入压进存储队列。腾出空间后，队列和帧时间会一起回落。', practiceSeed: 34088 },
  { id: 'cooling-throttle', title: '热保护锁住性能', symptom: '运行一段时间后频率下降，温度和降频信号一起升高。', rootComponent: 'cooling', rootLabel: '散热', expectedSignals: ['cpu-thermal-throttle'], workload: 'game-1080p', setup: { componentHealth: { cooling: 35 } }, goal: 'fps', debrief: 'CPU 达到热保护阈值后会主动降频。修复散热恢复持续性能，单纯换更大电源不会消除热降频。', practiceSeed: 35014 },
  { id: 'power-limit', title: '供电余量被吃光', symptom: '高负载下图形频率上不去，电源限制同时亮起。', rootComponent: 'psu', rootLabel: '供电', expectedSignals: ['psu-power-limit'], workload: 'game-1080p', setup: { componentHealth: { psu: 42 } }, goal: 'fps', debrief: '电源可用容量不足会压低整机功率比例，GPU 即使没有过热也会被限功率。恢复供电余量后性能上限回升。', practiceSeed: 36066 },
  { id: 'motherboard-post', title: '自检卡在主板阶段', symptom: '开机自检无法通过，显示输出还没开始。', rootComponent: 'motherboard', rootLabel: '主板', expectedSignals: ['boot-chain-failure'], workload: 'boot-check', setup: { componentHealth: { motherboard: 10 } }, goal: 'boot', debrief: 'POST 是启动链最前面的硬件自检。主板阶段失败时，继续调整系统或驱动都不会让启动推进。', practiceSeed: 37091 },
  { id: 'case-airflow', title: '机箱风道反向拖累', symptom: '散热器本身工作正常，机箱内部热量却无法排出。', rootComponent: 'case', rootLabel: '机箱', expectedSignals: ['cpu-thermal-throttle'], workload: 'game-1080p', setup: { componentHealth: { case: 25 } }, goal: 'fps', debrief: '散热效率还受机箱进排风影响。只更换 CPU 散热器而不恢复风道，热空气仍会滞留在机箱内。', practiceSeed: 38022 },
  { id: 'network-latency', title: '链路延迟压垮对局', symptom: '虚拟对战持续丢包，链路响应时间远超安全值。', rootComponent: 'network', rootLabel: '网络', expectedSignals: ['network-congestion'], workload: 'network-lab', setup: { componentHealth: { network: 20 } }, goal: 'network-latency', debrief: '网卡健康度会影响有效带宽和丢包。提升本机链路质量能缩短延迟；远端距离则属于另一段网络路径。', practiceSeed: 39057 },
  { id: 'firmware-check', title: '固件检查没有通过', symptom: '主板供电正常，但固件阶段没有交出启动权。', rootComponent: 'firmware', rootLabel: 'BIOS/UEFI', expectedSignals: ['boot-chain-failure'], workload: 'boot-check', setup: { componentHealth: { firmware: 10 } }, goal: 'boot', debrief: '主板完成自检后，UEFI 才会枚举设备并移交启动控制权。固件阶段失败时应先恢复固件检查。', practiceSeed: 40021 },
  { id: 'os-boot', title: '系统引导文件失联', symptom: '固件已完成自检，启动链在载入系统前中断。', rootComponent: 'operatingSystem', rootLabel: '操作系统', expectedSignals: ['boot-chain-failure'], workload: 'boot-check', setup: { componentHealth: { operatingSystem: 10 } }, goal: 'boot', debrief: '固件能通过并不代表系统文件完整。启动设备可见但操作系统引导损坏时，应修复系统启动链而非更换 GPU。', practiceSeed: 41032 },
  { id: 'driver-startup', title: '驱动没能接管设备', symptom: '系统已启动到驱动接管阶段，显示设备仍未就绪。', rootComponent: 'driver', rootLabel: '驱动', expectedSignals: ['boot-chain-failure'], workload: 'boot-check', setup: { componentHealth: { driver: 10 } }, goal: 'boot', debrief: '系统已进入设备初始化阶段，显卡驱动失败会阻止显示设备就绪。前面的 POST 和 UEFI 通过后，再处理驱动层。', practiceSeed: 42089 },
  { id: 'display-refresh', title: '显示输出被刷新率封顶', symptom: 'GPU 还能渲染更多画面，受损面板却只能以较低刷新率输出。', rootComponent: 'display', rootLabel: '显示器', expectedSignals: ['display-refresh-limit'], workload: 'game-1080p', setup: { componentHealth: { display: 40 } }, goal: 'display-refresh', debrief: '屏幕输出刷新率与 GPU 渲染 FPS 是不同指标。修复面板恢复输出 Hz，但它不会凭空增加 GPU 每秒生成的帧数。', practiceSeed: 43013 },
  { id: 'fan-curve-transfer', title: '换了整机，故障又回来了？', symptom: '另一台训练机持续运行游戏后温度冲高、风扇声音仍很安静。锁定判断后扫描散热与固件，再采取修复。', rootComponent: 'firmware', rootLabel: 'BIOS/UEFI', expectedSignals: ['fan-curve-too-conservative'], workload: 'game-1080p', setup: { profile: { cpuCapacity: 80, gpuCapacity: 165, memoryCapacityGb: 32, coolingCapacityW: 100 }, componentHealth: { firmware: 100, cpu: 100, gpu: 100, memory: 100, cooling: 100, case: 100, motherboard: 100 }, thermalAssembly: { fanHealth: 100, interfaceEfficiency: 100, heatsinkEfficiency: 100 }, variables: { fanCurve: 0 } }, requiredInspections: ['cooling', 'firmware'], goal: 'fps', debrief: '这是陌生配置迁移挑战：即使整机档次和负载表现变了，仍应把温度、转速、健康检查与固件曲线放在一起判断。先收集散热与固件证据，再恢复平台支持的平衡响应；不要更换健康风扇，也不要关闭处理器过温保护。数值仅为合成教学规则。', practiceSeed: 50151 },
];

const scenarioById = new Map(precisionScenarios.map((scenario) => [scenario.id, scenario]));

export function getPrecisionScenario(scenarioId: string): PrecisionScenario | null {
  return scenarioById.get(scenarioId as PrecisionScenarioId) ?? null;
}

export function parsePrecisionScenarioDocument(
  document: unknown,
  worldId: string,
  simulationRulesVersion: typeof SIMULATION_RULES_VERSION | typeof LEGACY_SIMULATION_RULES_VERSION = SIMULATION_RULES_VERSION,
): PrecisionScenario | null {
  const parsed = precisionScenarioWorldDocumentSchema.safeParse(document);
  if (!parsed.success || parsed.data.worldId !== worldId) return null;
  const scenario = parsed.data.scenario as PrecisionScenario;
  const builtIn = getPrecisionScenario(scenario.id);
  // The existing arena controls and prediction buttons use these stable component identities.
  if (!builtIn || scenario.rootComponent !== builtIn.rootComponent || scenario.rootLabel !== builtIn.rootLabel) return null;
  try {
    createPrecisionChallenge(scenario.id, 30, scenario.practiceSeed, scenario, simulationRulesVersion);
    return scenario;
  } catch {
    return null;
  }
}

export function createPrecisionChallenge(
  scenarioId: string,
  targetPercent: number,
  seed: number,
  scenarioSnapshot?: PrecisionScenario,
  simulationRulesVersion: typeof SIMULATION_RULES_VERSION | typeof LEGACY_SIMULATION_RULES_VERSION = SIMULATION_RULES_VERSION,
): PrecisionChallenge {
  const scenario = scenarioSnapshot ?? getPrecisionScenario(scenarioId);
  if (!scenario || scenario.id !== scenarioId || !precisionTargets.includes(targetPercent as PrecisionTarget) || !Number.isSafeInteger(seed) || seed < 1 || seed > 0xffffffff) {
    throw new Error('invalid_precision_challenge');
  }
  if (simulationRulesVersion !== SIMULATION_RULES_VERSION && simulationRulesVersion !== LEGACY_SIMULATION_RULES_VERSION) {
    throw new Error('unsupported_simulation_rules_version');
  }
  let initialState: ComputerState = simulationRulesVersion === LEGACY_SIMULATION_RULES_VERSION
    ? createLegacyComputerState(seed, scenario.workload, scenario.setup) as unknown as ComputerState
    : createComputerState(seed, scenario.workload, scenario.setup);
  initialState = advanceSimulation(initialState, 10);
  if (!scenario.expectedSignals.every((signal) => initialState.activeSignals.includes(signal))) {
    throw new Error('precision_scenario_signal_missing');
  }
  return {
    rulesVersion: PRECISION_RULES_VERSION,
    scenarioId: scenario.id,
    targetPercent: targetPercent as PrecisionTarget,
    seed,
    maxActions: 6 - targetPercent / 10,
    initialState,
    ...(scenarioSnapshot ? { scenarioSnapshot } : {}),
  };
}

const precisionComponents = new Set<SimulationComponentId>([
  'cpu', 'gpu', 'memory', 'storage', 'cooling', 'psu', 'motherboard', 'case',
  'network', 'firmware', 'operatingSystem', 'driver', 'display',
]);
const precisionVariables = new Set<ExperimentVariable>([
  'resolution-scale', 'working-set-gb', 'texture-workset-gb', 'storage-free-space-gb', 'fan-curve', 'network-distance-km',
]);

function normalizePrecisionAction(value: unknown, expectedTick: number): PrecisionRunAction | null {
  const action = parseChallengeAction(value, expectedTick);
  if (!action) return null;
  const command = action.command as unknown as Record<string, unknown>;
  if (command.type === 'inspect' || command.type === 'repair-component') {
    if (Object.keys(command).length !== 2 || !precisionComponents.has(command.component as SimulationComponentId)) return null;
  } else if (command.type === 'set-variable') {
    if (Object.keys(command).length !== 3 || !precisionVariables.has(command.variable as ExperimentVariable) ||
        typeof command.value !== 'number' || !Number.isFinite(command.value) || Math.abs(command.value) > 10_000) return null;
  } else return null;
  return action;
}

function validatePrecisionArenaCheckpoint(value: unknown): { checkpoint: PrecisionArenaCheckpoint; restored: RestoredPrecisionArenaCheckpoint } | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const entry = value as Record<string, unknown>;
  const allowedKeys = new Set(['schemaVersion', 'scenarioId', 'targetPercent', 'seed', 'scenarioSnapshot', 'contentVersion', 'actions', 'prediction', 'predictionLocked', 'selectedPart', 'variable', 'computerFingerprint']);
  if (Object.keys(entry).some((key) => !allowedKeys.has(key)) || entry.schemaVersion !== 1 ||
      typeof entry.scenarioId !== 'string' || !precisionScenarios.some(({ id }) => id === entry.scenarioId) ||
      typeof entry.targetPercent !== 'number' || !precisionTargets.includes(entry.targetPercent as PrecisionTarget) ||
      typeof entry.seed !== 'number' || !Number.isSafeInteger(entry.seed) || entry.seed < 1 || entry.seed > 0xffffffff ||
      (entry.contentVersion !== null && (typeof entry.contentVersion !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]{2,99}$/.test(entry.contentVersion))) ||
      !Array.isArray(entry.actions) || typeof entry.prediction !== 'string' || typeof entry.predictionLocked !== 'boolean' ||
      !precisionComponents.has(entry.selectedPart as SimulationComponentId) || typeof entry.computerFingerprint !== 'string' ||
      entry.computerFingerprint.length < 16 || entry.computerFingerprint.length > 100_000 || !entry.variable || typeof entry.variable !== 'object' || Array.isArray(entry.variable)) return null;

  const usesBuiltinContent = (entry.contentVersion ?? BUILTIN_PRECISION_CONTENT_VERSION) === BUILTIN_PRECISION_CONTENT_VERSION;
  if (usesBuiltinContent === Boolean(entry.scenarioSnapshot) ||
      (entry.contentVersion === null && Boolean(entry.scenarioSnapshot))) return null;
  if ((entry.prediction && !precisionScenarios.some(({ rootLabel }) => rootLabel === entry.prediction)) ||
      (entry.predictionLocked && !entry.prediction) || (!entry.predictionLocked && entry.actions.length > 0)) return null;

  // Older checkpoints did not record a simulation version. Rebuild with each
  // supported engine and accept only an exact fingerprint match after replay.
  let restoredRun: { challenge: PrecisionChallenge; computer: ComputerState; actions: PrecisionRunAction[]; scenario: PrecisionScenario } | null = null;
  for (const rulesVersion of [SIMULATION_RULES_VERSION, LEGACY_SIMULATION_RULES_VERSION] as const) {
    const scenario: PrecisionScenario | null | undefined = entry.scenarioSnapshot === undefined
      ? getPrecisionScenario(entry.scenarioId)
      : parsePrecisionScenarioDocument({ schemaVersion: 1, worldId: 'arena-' + entry.scenarioId, scenario: entry.scenarioSnapshot }, 'arena-' + entry.scenarioId, rulesVersion);
    if (!scenario || scenario.id !== entry.scenarioId) continue;
    let challenge: PrecisionChallenge;
    try {
      challenge = createPrecisionChallenge(entry.scenarioId, entry.targetPercent, entry.seed, entry.scenarioSnapshot ? scenario : undefined, rulesVersion);
    } catch {
      continue;
    }
    if (entry.actions.length > challenge.maxActions) continue;
    let computer = challenge.initialState;
    const actions: PrecisionRunAction[] = [];
    let valid = true;
    for (const raw of entry.actions) {
      const action = normalizePrecisionAction(raw, challenge.initialState.tick);
      if (!action) { valid = false; break; }
      const applied = applySimulationCommand(computer, action.command);
      if (!applied.accepted) { valid = false; break; }
      computer = applied.state;
      actions.push(action);
    }
    if (valid && fingerprintStringsMatch(simulationFingerprint(computer), entry.computerFingerprint)) {
      restoredRun = { challenge, computer, actions, scenario };
      break;
    }
  }
  if (!restoredRun) return null;
  const { challenge, computer, actions, scenario } = restoredRun;

  const variable = entry.variable as Record<string, unknown>;
  if (Object.keys(variable).length !== 2 || !precisionVariables.has(variable.name as ExperimentVariable) ||
      typeof variable.value !== 'number' || !Number.isFinite(variable.value) || Math.abs(variable.value) > 10_000) return null;
  const normalizedVariable = { name: variable.name as ExperimentVariable, value: variable.value };
  return {
    checkpoint: {
      schemaVersion: 1,
      scenarioId: challenge.scenarioId,
      targetPercent: challenge.targetPercent,
      seed: challenge.seed,
      ...(scenario !== getPrecisionScenario(challenge.scenarioId) ? { scenarioSnapshot: scenario } : {}),
      contentVersion: typeof entry.contentVersion === 'string' ? entry.contentVersion : null,
      actions,
      prediction: entry.prediction,
      predictionLocked: entry.predictionLocked,
      selectedPart: entry.selectedPart as SimulationComponentId,
      variable: normalizedVariable,
      computerFingerprint: entry.computerFingerprint,
    },
    restored: {
      challenge,
      ...(typeof entry.contentVersion === 'string' ? { contentVersion: entry.contentVersion } : {}),
      computer,
      actions,
      prediction: entry.prediction,
      predictionLocked: entry.predictionLocked,
      selectedPart: entry.selectedPart as SimulationComponentId,
      variable: normalizedVariable,
    },
  };
}

export function normalizePrecisionArenaCheckpoint(value: unknown): PrecisionArenaCheckpoint | null {
  return validatePrecisionArenaCheckpoint(value)?.checkpoint ?? null;
}

export function restorePrecisionArenaCheckpoint(value: unknown): RestoredPrecisionArenaCheckpoint | null {
  return validatePrecisionArenaCheckpoint(value)?.restored ?? null;
}

export function createPrecisionArenaCheckpoint(input: {
  challenge: PrecisionChallenge;
  contentVersion?: string;
  actions: PrecisionRunAction[];
  prediction: string;
  predictionLocked: boolean;
  selectedPart: SimulationComponentId;
  variable: { name: ExperimentVariable; value: number };
  computer: ComputerState;
}): PrecisionArenaCheckpoint | null {
  if (!input.prediction && input.actions.length === 0) return null;
  const checkpoint: PrecisionArenaCheckpoint = {
    schemaVersion: 1,
    scenarioId: input.challenge.scenarioId,
    targetPercent: input.challenge.targetPercent,
    seed: input.challenge.seed,
    ...(input.challenge.scenarioSnapshot ? { scenarioSnapshot: input.challenge.scenarioSnapshot } : {}),
    contentVersion: input.contentVersion ?? null,
    actions: input.actions,
    prediction: input.prediction,
    predictionLocked: input.predictionLocked,
    selectedPart: input.selectedPart,
    variable: input.variable,
    computerFingerprint: simulationFingerprint(input.computer),
  };
  return normalizePrecisionArenaCheckpoint(checkpoint) ? checkpoint : null;
}

export function dailyPrecisionParameters(seasonSlug: string, date: string) {
  let hash = 2166136261;
  const input = `${seasonSlug}|${date}|pc-world-daily-precision-1`;
  for (let index = 0; index < input.length; index += 1) hash = Math.imul(hash ^ input.charCodeAt(index), 16777619) >>> 0;
  const scenarioId = precisionScenarios[hash % precisionScenarios.length].id;
  const targetPercent = precisionTargets[(hash >>> 8) % precisionTargets.length];
  const seed = (Math.imul(hash ^ 0x9e3779b9, 0x85ebca6b) >>> 0) || 1;
  return { scenarioId, targetPercent, seed };
}

export function createDailyPrecisionChallenge(
  seasonSlug: string,
  date = new Date().toISOString().slice(0, 10),
  scenarios?: PrecisionScenario[],
  simulationRulesVersion: typeof SIMULATION_RULES_VERSION | typeof LEGACY_SIMULATION_RULES_VERSION = SIMULATION_RULES_VERSION,
) {
  const daily = dailyPrecisionParameters(seasonSlug, date);
  return createPrecisionChallenge(
    daily.scenarioId,
    daily.targetPercent,
    daily.seed,
    scenarios?.find(({ id }) => id === daily.scenarioId),
    simulationRulesVersion,
  );
}

function parseChallengeAction(value: unknown, expectedTick: number): PrecisionRunAction | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const entry = value as Record<string, unknown>;
  if (Object.keys(entry).length !== 2 || !Object.hasOwn(entry, 'atTick') || !Object.hasOwn(entry, 'command') ||
      !Number.isSafeInteger(entry.atTick) || entry.atTick !== expectedTick) return null;
  if (!entry.command || typeof entry.command !== 'object' || Array.isArray(entry.command)) return null;
  const command = entry.command as Record<string, unknown>;
  if (!['inspect', 'repair-component', 'set-variable'].includes(String(command.type))) return null;
  return { atTick: expectedTick, command: entry.command as SimulationCommand };
}

function improvementFor(scenario: PrecisionScenario, before: ComputerState, after: ComputerState): number {
  if (scenario.goal === 'display-refresh') {
    const beforeHz = before.metrics.displayRefreshHz ?? before.profile.displayRefreshHz;
    const afterHz = after.metrics.displayRefreshHz ?? after.profile.displayRefreshHz;
    return beforeHz > 0
      ? ((afterHz - beforeHz) / beforeHz) * 100
      : 0;
  }
  if (scenario.goal === 'network-latency') {
    return before.metrics.networkLatencyMs > 0
      ? ((before.metrics.networkLatencyMs - after.metrics.networkLatencyMs) / before.metrics.networkLatencyMs) * 100
      : 0;
  }
  if (scenario.goal === 'boot') return after.metrics.bootStatus === '就绪' ? 100 : 0;
  return before.metrics.fps > 0 ? ((after.metrics.fps - before.metrics.fps) / before.metrics.fps) * 100 : 0;
}

function gradeFor(score: number): 'S' | 'A' | 'B' | 'C' {
  if (score >= 95) return 'S';
  if (score >= 85) return 'A';
  if (score >= 75) return 'B';
  return 'C';
}

export function verifyPrecisionRun(input: {
  challenge: PrecisionChallenge;
  actions: unknown;
  prediction: string;
  finalTick: number;
}): PrecisionRunResult {
  const { challenge } = input;
  const scenario = challenge.scenarioSnapshot ?? getPrecisionScenario(challenge.scenarioId);
  if (!scenario || scenario.id !== challenge.scenarioId || challenge.rulesVersion !== PRECISION_RULES_VERSION ||
      challenge.maxActions !== 6 - challenge.targetPercent / 10 ||
      !precisionTargets.includes(challenge.targetPercent)) return { valid: false, reason: 'challenge_rules_mismatch' };
  if (!Array.isArray(input.actions) || input.actions.length < 1 || input.actions.length > challenge.maxActions) {
    return { valid: false, reason: 'action_limit_exceeded' };
  }
  if (!scenario.expectedSignals.every((signal) => challenge.initialState.activeSignals.includes(signal))) {
    return { valid: false, reason: 'challenge_signal_missing' };
  }
  if (!Number.isSafeInteger(input.finalTick) || input.finalTick !== challenge.initialState.tick + 10) {
    return { valid: false, reason: 'final_tick_mismatch' };
  }
  if (!precisionScenarios.some((entry) => entry.rootLabel === input.prediction)) {
    return { valid: false, reason: 'invalid_prediction' };
  }

  let state = challenge.initialState;
  const actions: PrecisionRunAction[] = [];
  for (const rawAction of input.actions) {
    const action = parseChallengeAction(rawAction, state.tick);
    if (!action) return { valid: false, reason: 'invalid_action' };
    const result = applySimulationCommand(state, action.command);
    if (!result.accepted) return { valid: false, reason: 'command_rejected' };
    state = result.state;
    actions.push(action);
  }
  state = advanceSimulation(state, 10);

  const improvement = improvementFor(scenario, challenge.initialState, state);
  const signalsCleared = scenario.expectedSignals.every((signal) => !state.activeSignals.includes(signal));
  const firstIntervention = actions.findIndex(({ command }) => command.type === 'repair-component' || command.type === 'set-variable');
  const evidenceActions = firstIntervention < 0 ? actions : actions.slice(0, firstIntervention);
  const inspectedComponents = new Set(evidenceActions.flatMap(({ command }) => command.type === 'inspect' ? [command.component] : []));
  const missingEvidence = (scenario.requiredInspections ?? []).filter((component) => !inspectedComponents.has(component));
  const goalPassed = scenario.goal === 'boot'
    ? state.metrics.bootStatus === '就绪'
    : improvement >= challenge.targetPercent;
  const passed = input.prediction === scenario.rootLabel && signalsCleared && goalPassed && missingEvidence.length === 0;
  const efficiency = Math.round(((challenge.maxActions - actions.length) / challenge.maxActions) * 20);
  const margin = scenario.goal === 'boot' ? 10 : Math.min(10, Math.max(0, Math.floor((improvement - challenge.targetPercent) / 10) * 2));
  const score = passed ? Math.max(0, Math.min(100, 45 + challenge.targetPercent + efficiency + margin)) : 0;
  const finalMetric = scenario.goal === 'fps'
    ? state.metrics.fps
    : scenario.goal === 'display-refresh'
      ? state.metrics.displayRefreshHz ?? state.profile.displayRefreshHz
      : scenario.goal === 'network-latency'
        ? state.metrics.networkLatencyMs
        : state.metrics.bootStatus;
  return {
    valid: true,
    passed,
    score,
    grade: gradeFor(score),
    finalTick: state.tick,
    finalFingerprint: simulationFingerprint(state),
    improvement,
    finalMetric,
    clearedSignals: scenario.expectedSignals.filter((signal) => !state.activeSignals.includes(signal)),
    missingEvidence,
  };
}
