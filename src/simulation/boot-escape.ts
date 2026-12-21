import { applySimulationCommand, configureComputerState, createComputerState, fingerprintStringsMatch, simulationFingerprint, type ComputerProfile, type ComputerState, type SimulationComponentId, type SimulationVariables } from './engine';
import { bootEscapeScenarioWorldDocumentSchema } from '../../apps/api/boot-escape-content.mjs';

export const BOOT_ESCAPE_RULES_VERSION = 'pc-world-boot-2';

export type BootStep = {
  id: string;
  phase: string;
  title: string;
  evidence: string;
  question: string;
  hint: string;
  options: Array<{ id: string; label: string; detail: string }>;
  correctOptionId: string;
  explanation: string;
};

export const bootEscapeSteps: BootStep[] = [
  {
    id: 'post-memory',
    phase: '01 · POST',
    title: '越过主板自检',
    evidence: '按下电源后风扇转动，DRAM 指示灯一直亮，屏幕没有画面。',
    question: '启动流程目前停在哪个环节？先检查什么？',
    hint: 'DRAM 是内存自检状态灯；此时系统还没开始载入操作系统。',
    options: [
      { id: 'reseat-memory', label: '断电后检查内存插槽与卡扣，再重新自检', detail: '先排除 POST 阶段的内存接触与训练问题。' },
      { id: 'change-driver', label: '进入系统后重装显卡驱动', detail: '当前还没有通过自检，系统暂时不可进入。' },
      { id: 'change-display', label: '把显示器刷新率改为 240 Hz', detail: '显示输出设置无法修复主板的 DRAM 自检停滞。' },
    ],
    correctOptionId: 'reseat-memory',
    explanation: '主板 POST 自检发生在操作系统之前。先处理内存识别，才能继续验证固件与启动设备。',
  },
  {
    id: 'firmware-mode',
    phase: '02 · UEFI',
    title: '修复固件启动模式',
    evidence: '固件能识别 NVMe 硬盘，但安装记录标记为 GPT；当前启动模式是 Legacy Only。',
    question: '怎样让固件按该系统的启动方式读取启动项？',
    hint: 'GPT 安装通常通过 UEFI 启动项进入系统；注意匹配磁盘分区与固件模式。',
    options: [
      { id: 'enable-uefi', label: '切换为 UEFI 模式，并关闭仅 Legacy 启动', detail: '让固件查找对应的 UEFI 启动项。' },
      { id: 'disable-nvme', label: '关闭 NVMe 控制器', detail: '这样会让系统盘从启动候选中消失。' },
      { id: 'select-32bit', label: '把系统改为 32 位', detail: '操作系统位数与固件启动模式不是同一项设置。' },
    ],
    correctOptionId: 'enable-uefi',
    explanation: '固件需要按正确模式读取系统盘上的启动程序。只看到磁盘硬件，不代表启动模式已经匹配。',
  },
  {
    id: 'boot-target',
    phase: '03 · BOOT DEVICE',
    title: '选择正确的启动入口',
    evidence: 'UEFI 已识别 NVMe 系统盘；启动顺序中 USB 网络启动排在最前，而且没有可启动 USB。',
    question: '应把哪个项目移到启动顺序首位？',
    hint: '优先选择操作系统安装时创建的启动管理器，而不是只看“哪个设备已连接”。',
    options: [
      { id: 'windows-manager', label: '系统盘上的启动管理器', detail: '它会把控制权交给系统盘中的引导程序。' },
      { id: 'network-boot', label: '网络启动（PXE）', detail: '只有网络部署服务可用时，网络启动才有对应内容。' },
      { id: 'empty-usb', label: '当前没有启动盘的 USB 设备', detail: '空 USB 不能提供系统引导文件。' },
    ],
    correctOptionId: 'windows-manager',
    explanation: '启动顺序需要指向含有引导程序的入口。硬盘被识别与从它启动是两个不同步骤。',
  },
  {
    id: 'os-architecture',
    phase: '04 · OS LOADER',
    title: '确认系统架构',
    evidence: '系统安装介质是 32 位版本，虚拟电脑装有 16 GB 内存；应用提示可用内存不足。',
    question: '为了让系统利用这台虚拟电脑的内存，应选择什么？',
    hint: '32 位桌面系统的可寻址内存空间有限；硬件容量本身不能解除系统架构限制。',
    options: [
      { id: 'install-64bit', label: '使用支持该平台的 64 位操作系统', detail: '架构允许系统管理超过 4 GB 的物理内存。' },
      { id: 'remove-memory', label: '拆掉一半内存，让硬件适配 32 位限制', detail: '这会减少可用内存，不能修复系统架构选择。' },
      { id: 'change-refresh', label: '把屏幕刷新率降到 30 Hz', detail: '显示参数不会改变操作系统可寻址的内存范围。' },
    ],
    correctOptionId: 'install-64bit',
    explanation: '操作系统架构会限制硬件资源的使用方式。要发挥 16 GB 内存，应选择兼容的 64 位系统。',
  },
  {
    id: 'gpu-driver',
    phase: '05 · DEVICE DRIVER',
    title: '让图形设备正确工作',
    evidence: '系统桌面可以显示，但设备管理列表把独立显卡标记为“基础显示适配器”。',
    question: '怎样恢复显卡的完整图形功能？',
    hint: '基础显示适配器意味着系统有通用显示输出，但设备专用功能还未准备好。',
    options: [
      { id: 'install-matching-driver', label: '安装与虚拟显卡型号匹配的驱动并重新检测设备', detail: '让操作系统正确识别设备并启用对应功能。' },
      { id: 'replace-psu', label: '把电源额定功率提高一倍', detail: '当前显卡已经被系统枚举；证据指向驱动状态。' },
      { id: 'switch-legacy', label: '将 UEFI 改回 Legacy Only', detail: '系统已进入桌面，回退启动模式不会修复设备驱动。' },
    ],
    correctOptionId: 'install-matching-driver',
    explanation: '系统能显示桌面不等于显卡驱动完整。设备专用驱动让操作系统按正确方式调用显卡。',
  },
  {
    id: 'display-output',
    phase: '06 · DISPLAY',
    title: '完成显示输出校准',
    evidence: '显示器最高支持 144 Hz，显卡驱动已就绪，当前桌面仍以 60 Hz 输出。',
    question: '哪个设置符合当前设备能力？',
    hint: '选择显示器和接口链路共同支持的刷新率；更大的数字不自动代表可用。',
    options: [
      { id: 'set-144', label: '选择 144 Hz，并确认输出链路支持该模式', detail: '设置与显示器标称上限一致，还需确认线材/接口支持。' },
      { id: 'set-240', label: '强制设为 240 Hz', detail: '超过该显示器能力的模式可能不可用或无信号。' },
      { id: 'disable-driver', label: '卸载显卡驱动以提高刷新率', detail: '卸载驱动会失去设备专用显示模式。' },
    ],
    correctOptionId: 'set-144',
    explanation: '刷新率由显示器、显卡输出和连接链路共同限制。选择设备都能支持的模式才会稳定显示。',
  },
];

export function calculateBootEscapeScore(wrongAnswers: number, hintsUsed: number): number {
  return Math.max(40, Math.min(100, 100 - wrongAnswers * 7 - hintsUsed * 3));
}

export type BootEscapeScenario = { id: string; title: string; intro: string; steps: BootStep[] };

const alternateSteps: BootStep[] = [
  {
    id: 'post-memory-channel', phase: '01 · POST', title: '从 DRAM 自检中脱困',
    evidence: '维修后第一次启动，主板 DRAM 指示灯常亮；只安装一条内存时可以进入固件。',
    question: '怎样排查第二条内存加入后无法通过 POST？',
    hint: '单条能启动、双条失败，优先核对插槽组合、卡扣和内存训练。',
    options: [
      { id: 'reseat-dual-channel', label: '断电后按主板推荐槽位重装两条内存，再训练', detail: '核对双通道插槽并让固件重新训练内存。' },
      { id: 'force-2400', label: '直接把内存频率拉到最高档', detail: '提高频率会增加训练压力，无法先排除接触问题。' },
      { id: 'replace-gpu', label: '换显卡后继续启动', detail: 'POST 停在 DRAM，自检还没进入显卡初始化。' },
    ], correctOptionId: 'reseat-dual-channel',
    explanation: '双通道要匹配主板推荐槽位；接触和训练稳定后，POST 才会继续。',
  },
  {
    id: 'firmware-mode-mbr', phase: '02 · UEFI', title: '让固件模式匹配系统盘',
    evidence: '旧系统以 MBR/Legacy 模式安装；固件更新后切成 UEFI Only，启动项随之消失。',
    question: '要先恢复已有系统，应怎样处理固件启动模式？',
    hint: '当前目标是启动已有 MBR 系统；不要把 GPT/UEFI 规则套到所有磁盘上。',
    options: [
      { id: 'restore-legacy', label: '启用 Legacy/CSM 并验证原系统启动项', detail: '匹配这套 MBR 安装时使用的启动路径。' },
      { id: 'disable-storage', label: '关闭 SATA/NVMe 控制器', detail: '控制器关闭后系统盘会从固件中消失。' },
      { id: 'change-refresh-mode', label: '把显示器改为 60 Hz', detail: '显示刷新率与固件读取 MBR 启动项无关。' },
    ], correctOptionId: 'restore-legacy',
    explanation: '启动模式要和已有安装路径匹配；迁移需要对应转换，不能只切换一个开关。',
  },
  {
    id: 'boot-target-rescue', phase: '03 · BOOT DEVICE', title: '从救援介质启动',
    evidence: '本次目标是运行已插入的 UEFI 救援盘；系统盘可识别，但 PXE 网络里没有部署服务器。',
    question: '这次行动应优先选择哪个启动入口？',
    hint: '入口要匹配当前任务；这次明确要运行救援环境，不是进入本机桌面。',
    options: [
      { id: 'uefi-rescue-usb', label: 'UEFI: 救援 USB', detail: '介质中有本次需要的维护环境。' },
      { id: 'pxe-without-server', label: 'PXE 网络启动', detail: '现场没有 PXE 服务器，网络入口没有映像可交接。' },
      { id: 'local-manager', label: '本机 Windows Boot Manager', detail: '它会启动本机系统，不会进入救援环境。' },
    ], correctOptionId: 'uefi-rescue-usb',
    explanation: '启动顺序应按当前目标选择含有所需环境的介质。',
  },
];

const recoverySteps: BootStep[] = [
  {
    id: 'os-update-recovery', phase: '04 · OS RECOVERY', title: '回滚失败的系统更新',
    evidence: '恢复环境可访问个人数据卷；更新日志显示最近的系统更新中断，且保留了安装前恢复点。',
    question: '怎样先恢复启动，同时保留原系统和用户数据？',
    hint: '选择能撤销最近一次变更、又保留数据卷的恢复路径。',
    options: [
      { id: 'rollback-failed-update', label: '从恢复环境撤销最近的失败更新', detail: '使用已验证恢复点回退该更新，再检查启动与数据卷。' },
      { id: 'format-system-volume', label: '格式化系统卷并放弃用户数据', detail: '会扩大损失范围，且没有证据说明文件系统需要格式化。' },
      { id: 'disable-all-updates', label: '永久关闭所有系统更新服务', detail: '不能修复这次中断的启动状态，也会移除后续安全维护。' },
    ],
    correctOptionId: 'rollback-failed-update',
    explanation: '有可验证恢复点时，先撤销最近一次失败变更并确认数据状态；不要先格式化或永久关闭安全更新。',
  },
  {
    id: 'signed-display-driver', phase: '05 · DEVICE DRIVER', title: '恢复签名图形驱动',
    evidence: '系统已进入桌面，显卡设备仍在线；事件日志显示新驱动安装后出现启动错误，上一版签名驱动包保留在恢复点。',
    question: '怎样在保持设备安全的前提下恢复图形功能？',
    hint: '使用匹配设备的已签名回退包，并在重启后检查设备事件。',
    options: [
      { id: 'rollback-signed-gpu-driver', label: '回退到已签名的设备匹配版本并复测', detail: '保留签名检查，撤销有日志关联的驱动变更。' },
      { id: 'disable-driver-signature', label: '关闭驱动签名检查并安装来源不明的包', detail: '会绕开系统保护，且不符合本次有安全回退包的证据。' },
      { id: 'replace-healthy-graphics-card', label: '更换仍被系统正常枚举的显卡', detail: '设备在线并无硬件错误，日志指向最近的驱动变更。' },
    ],
    correctOptionId: 'rollback-signed-gpu-driver',
    explanation: '优先使用设备匹配且带签名的已知良好驱动回退版本；不要为了绕过故障关闭签名保护。',
  },
  {
    id: 'restore-display-mode', phase: '06 · DISPLAY', title: '校准可用的显示模式',
    evidence: '驱动恢复后，笔记本原生面板和连接链路自检通过；系统仍沿用恢复环境的 60 Hz 安全输出模式。',
    question: '应如何恢复日常显示并确认仍在设备能力范围内？',
    hint: '依据面板自检上限选择模式，避免强制使用更高且未验证的刷新率。',
    options: [
      { id: 'restore-supported-panel-rate', label: '恢复到面板支持的 144 Hz 并验证画面稳定', detail: '链路与面板都报告支持该模式，重启后再确认输出状态。' },
      { id: 'force-unsupported-240hz', label: '不查规格，强制选择 240 Hz', detail: '超过已确认的面板能力可能导致黑屏或无信号。' },
      { id: 'uninstall-working-driver', label: '卸载刚恢复的签名驱动', detail: '会破坏已通过检查的图形路径，不能校准显示模式。' },
    ],
    correctOptionId: 'restore-supported-panel-rate',
    explanation: '显示模式要匹配面板与输出链路能力；使用自检确认支持的刷新率，而不是追求更大的数字。',
  },
];

export const bootEscapeScenarios: BootEscapeScenario[] = [
  { id: 'blackout-boot', title: '黑潮停电 · 残响机站', intro: '静默调度协议切断主控机站的启动链。技师老算只发来一句：先让自检灯逐段亮起来，别跳过复测。', steps: bootEscapeSteps },
  { id: 'silent-override', title: '静默协议 · 救援航线', intro: '备用机的启动顺序被改写。按现场目标恢复它：不同工况，启动入口也不同。', steps: [...alternateSteps, ...bootEscapeSteps.slice(3)] },
  { id: 'rollback-relay', title: '回滚救援 · 点亮归航', intro: '一台救援终端在更新后失去启动与图形输出。沿恢复点、签名驱动和显示自检的证据链行动，保留用户数据并把设备安全带回战区。', steps: [...alternateSteps.slice(0, 3), ...recoverySteps] },
];

const stageComponents: SimulationComponentId[] = ['memory', 'firmware', 'storage', 'operatingSystem', 'driver', 'display'];
const stageWorlds: ComputerState['activeWorld'][] = ['memory', 'firmware', 'storage', 'operatingSystem', 'driver', 'display'];

export function bootEscapeScenarioForCompletion(completions: number, scenarios = bootEscapeScenarios): BootEscapeScenario {
  const index = Number.isInteger(completions) && completions > 0 ? completions % scenarios.length : 0;
  return scenarios[index];
}

/** The current rules bind each checkpoint to a hardware repair by position. */
export function parsePlayableBootScenario(document: unknown, scenarioId: string): BootEscapeScenario | null {
  const parsed = bootEscapeScenarioWorldDocumentSchema.safeParse(document);
  if (!parsed.success || parsed.data.worldId !== 'boot-' + scenarioId) return null;
  const scenario = parsed.data.scenario as BootEscapeScenario;
  const builtIn = bootEscapeScenarios.find((item) => item.id === scenarioId);
  if (!builtIn || scenario.steps.length !== stageComponents.length ||
      !scenario.steps.every((step, index) => step.id === builtIn.steps[index].id)) return null;
  return scenario;
}

export function createBootEscapeMachine(source: ComputerState, runNumber: number): ComputerState {
  const seed = (source.seed + Math.max(0, runNumber) * 104729) >>> 0;
  const base = createComputerState(seed, 'boot-check', { profile: source.profile, variables: source.variables });
  return configureComputerState(base, {
    componentHealth: { memory: 18, firmware: 18, storage: 18, operatingSystem: 18, driver: 18, display: 58 },
  }, '启动密室：按启动顺序准备虚拟故障链。');
}

export function restoreBootEscapeStage(state: ComputerState, stageIndex: number): ComputerState {
  const component = stageComponents[stageIndex];
  const world = stageWorlds[stageIndex];
  if (!component || !world) return state;
  const switched = applySimulationCommand(state, { type: 'switch-world', world }).state;
  return applySimulationCommand(switched, { type: 'repair-component', component }).state;
}

export type BootEscapeAction = { stepId: string; kind: 'answer' | 'hint'; optionId: string | null; correct: boolean };
export type BootEscapeRun = {
  id: string; rulesVersion: typeof BOOT_ESCAPE_RULES_VERSION; scenarioId: string; score: number;
  wrongAnswers: number; hintsUsed: number; actions: BootEscapeAction[]; createdAt: number;
  contentVersion?: string;
  scenarioSnapshot?: BootEscapeScenario;
};

export const MAX_BOOT_ESCAPE_RUNS = 15;

export function summarizeBootEscapeRoute(scenarioId: string, runs: readonly BootEscapeRun[]) {
  const routeRuns = runs.filter((run) => run.scenarioId === scenarioId);
  return {
    recordCount: routeRuns.length,
    bestScore: routeRuns.reduce((best, run) => Math.max(best, run.score), 0),
  };
}

export type BootEscapeCheckpointAction = BootEscapeAction | {
  stepId: string;
  kind: 'advance' | 'retry';
  optionId: null;
  correct: true;
};

export type BootEscapeCheckpoint = {
  rulesVersion: typeof BOOT_ESCAPE_RULES_VERSION;
  scenarioId: string;
  contentVersion?: string;
  scenarioSnapshot?: BootEscapeScenario;
  sourceSeed: number;
  sourceProfile: ComputerProfile;
  sourceVariables: SimulationVariables;
  runNumber: number;
  actions: BootEscapeCheckpointAction[];
  stateFingerprint: string;
};

export type BootEscapeCheckpointState = {
  scenario: BootEscapeScenario;
  contentVersion?: string;
  sourceSeed: number;
  sourceProfile: ComputerProfile;
  sourceVariables: SimulationVariables;
  runNumber: number;
  actions: BootEscapeCheckpointAction[];
  machine: ComputerState;
  stepIndex: number;
  wrongAnswers: number;
  checkpointMistakes: number;
  hintedStepIds: string[];
  passedStepIds: string[];
  selectedOptionId: string;
  feedback: { correct: boolean; kind: 'answer' | 'hint'; phase: string; text: string } | null;
  checkpointFailed: boolean;
};

const MAX_CHECKPOINT_INTEGRITY = 3;

function normalizeCheckpointProfile(value: unknown): ComputerProfile | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const keys: (keyof ComputerProfile)[] = [
    'cpuCapacity', 'gpuCapacity', 'vramCapacityGb', 'memoryCapacityGb', 'storageReadMbps',
    'psuCapacityW', 'coolingCapacityW', 'networkBandwidthMbps', 'networkBaseLatencyMs', 'displayRefreshHz',
  ];
  if (Object.keys(raw).length !== keys.length || keys.some((key) => typeof raw[key] !== 'number' || !Number.isFinite(raw[key]) || (raw[key] as number) < 0 || (raw[key] as number) > 100_000)) return null;
  return Object.fromEntries(keys.map((key) => [key, raw[key]])) as unknown as ComputerProfile;
}

function normalizeCheckpointVariables(value: unknown): SimulationVariables | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const keys: (keyof SimulationVariables)[] = [
    'resolutionScale', 'workingSetGb', 'textureWorkingSetGb', 'storageFreeSpaceGb', 'fanCurve', 'networkDistanceKm',
  ];
  if (Object.keys(raw).length !== keys.length) return null;
  for (const key of keys) {
    const item = raw[key];
    if ((key === 'workingSetGb' || key === 'textureWorkingSetGb') && item === null) continue;
    if (typeof item !== 'number' || !Number.isFinite(item) || item < 0 || item > 100_000) return null;
  }
  return Object.fromEntries(keys.map((key) => [key, raw[key]])) as unknown as SimulationVariables;
}

function createBootEscapeMachineFromCheckpoint(sourceSeed: number, sourceProfile: ComputerProfile, sourceVariables: SimulationVariables, runNumber: number): ComputerState {
  return createBootEscapeMachine(
    createComputerState(sourceSeed, 'game-1080p', { profile: sourceProfile, variables: sourceVariables }),
    runNumber,
  );
}

function replayBootEscapeCheckpoint(value: unknown): BootEscapeCheckpointState | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const hasSnapshot = raw.contentVersion !== undefined || raw.scenarioSnapshot !== undefined;
  let scenario = bootEscapeScenarios.find((item) => item.id === raw.scenarioId);
  if (hasSnapshot) {
    if (typeof raw.scenarioId !== 'string' || typeof raw.contentVersion !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]{2,99}$/.test(raw.contentVersion)) return null;
    scenario = parsePlayableBootScenario({ schemaVersion: 1, worldId: 'boot-' + raw.scenarioId, scenario: raw.scenarioSnapshot }, raw.scenarioId) ?? undefined;
  }
  const sourceProfile = normalizeCheckpointProfile(raw.sourceProfile);
  const sourceVariables = normalizeCheckpointVariables(raw.sourceVariables);
  if (raw.rulesVersion !== BOOT_ESCAPE_RULES_VERSION || !scenario || !sourceProfile || !sourceVariables ||
      typeof raw.sourceSeed !== 'number' || !Number.isInteger(raw.sourceSeed) || raw.sourceSeed < 0 || raw.sourceSeed > 0xffff_ffff ||
      typeof raw.runNumber !== 'number' || !Number.isInteger(raw.runNumber) || raw.runNumber < 1 || raw.runNumber > 1_000_000 ||
      !Array.isArray(raw.actions) || raw.actions.length < 1 || raw.actions.length > 240 ||
      typeof raw.stateFingerprint !== 'string' || raw.stateFingerprint.length < 2 || raw.stateFingerprint.length > 100_000) return null;

  let stepIndex = 0;
  let machine = createBootEscapeMachineFromCheckpoint(raw.sourceSeed, sourceProfile, sourceVariables, raw.runNumber);
  let wrongAnswers = 0;
  let checkpointMistakes = 0;
  let checkpointFailed = false;
  let selectedOptionId = '';
  let feedback: BootEscapeCheckpointState['feedback'] = null;
  const hintedStepIds: string[] = [];
  const passedStepIds: string[] = [];
  const actions: BootEscapeCheckpointAction[] = [];

  for (const entry of raw.actions) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return null;
    const action = entry as Record<string, unknown>;
    const step = scenario.steps[stepIndex];
    if (!step || action.stepId !== step.id || (feedback?.kind === 'answer' && feedback.correct && action.kind !== 'advance') || checkpointFailed && action.kind !== 'retry') return null;
    if (action.kind === 'advance') {
      if (action.optionId !== null || action.correct !== true || feedback?.kind !== 'answer' || !feedback.correct || stepIndex + 1 >= scenario.steps.length) return null;
      actions.push({ stepId: step.id, kind: 'advance', optionId: null, correct: true });
      stepIndex += 1;
      checkpointMistakes = 0;
      selectedOptionId = '';
      feedback = null;
      continue;
    }
    if (action.kind === 'retry') {
      if (action.optionId !== null || action.correct !== true || !checkpointFailed) return null;
      actions.push({ stepId: step.id, kind: 'retry', optionId: null, correct: true });
      checkpointMistakes = 0;
      checkpointFailed = false;
      selectedOptionId = '';
      feedback = null;
      continue;
    }
    if (checkpointFailed || feedback?.kind === 'answer' && feedback.correct) return null;
    if (action.kind === 'hint') {
      if (action.optionId !== null || action.correct !== true || hintedStepIds.includes(step.id)) return null;
      hintedStepIds.push(step.id);
      selectedOptionId = '';
      feedback = { correct: true, kind: 'hint', phase: step.phase, text: step.hint };
      actions.push({ stepId: step.id, kind: 'hint', optionId: null, correct: true });
      continue;
    }
    if (action.kind !== 'answer' || typeof action.optionId !== 'string' || !step.options.some((option) => option.id === action.optionId)) return null;
    const correct = action.optionId === step.correctOptionId;
    if (action.correct !== correct) return null;
    selectedOptionId = action.optionId;
    actions.push({ stepId: step.id, kind: 'answer', optionId: action.optionId, correct });
    if (correct) {
      machine = restoreBootEscapeStage(machine, stepIndex);
      if (!passedStepIds.includes(step.id)) passedStepIds.push(step.id);
      feedback = { correct: true, kind: 'answer', phase: step.phase, text: step.explanation };
    } else {
      wrongAnswers += 1;
      checkpointMistakes += 1;
      checkpointFailed = checkpointMistakes >= MAX_CHECKPOINT_INTEGRITY;
      feedback = {
        correct: false,
        kind: 'answer',
        phase: step.phase,
        text: checkpointFailed
          ? '检查点失守！这条路径没有修复当前故障，启动链的保护余量已经耗尽。'
          : step.options.find((option) => option.id === action.optionId)?.detail + ' 再检查一次现场证据。当前检查点还剩 ' + (MAX_CHECKPOINT_INTEGRITY - checkpointMistakes) + ' 格稳定度。',
      };
    }
  }

  if (!fingerprintStringsMatch(simulationFingerprint(machine), raw.stateFingerprint)) return null;
  return {
    scenario,
    ...(hasSnapshot && typeof raw.contentVersion === 'string' ? { contentVersion: raw.contentVersion } : {}),
    sourceSeed: raw.sourceSeed,
    sourceProfile,
    sourceVariables,
    runNumber: raw.runNumber,
    actions,
    machine,
    stepIndex,
    wrongAnswers,
    checkpointMistakes,
    hintedStepIds,
    passedStepIds,
    selectedOptionId,
    feedback,
    checkpointFailed,
  };
}

export function normalizeBootEscapeCheckpoint(value: unknown): BootEscapeCheckpoint | null {
  const state = replayBootEscapeCheckpoint(value);
  if (!state) return null;
  const raw = value as Record<string, unknown>;
  return {
    rulesVersion: BOOT_ESCAPE_RULES_VERSION,
    scenarioId: state.scenario.id,
    ...(state.contentVersion ? { contentVersion: state.contentVersion, scenarioSnapshot: state.scenario } : {}),
    sourceSeed: state.sourceSeed,
    sourceProfile: state.sourceProfile,
    sourceVariables: state.sourceVariables,
    runNumber: state.runNumber,
    actions: state.actions,
    stateFingerprint: raw.stateFingerprint as string,
  };
}

export function restoreBootEscapeCheckpoint(value: unknown): BootEscapeCheckpointState | null {
  const normalized = normalizeBootEscapeCheckpoint(value);
  return normalized ? replayBootEscapeCheckpoint(normalized) : null;
}

export function createBootEscapeCheckpoint(input: {
  scenario: BootEscapeScenario;
  contentVersion?: string;
  sourceSeed: number;
  sourceProfile: ComputerProfile;
  sourceVariables: SimulationVariables;
  runNumber: number;
  actions: BootEscapeCheckpointAction[];
}): BootEscapeCheckpoint | null {
  const source = createBootEscapeMachineFromCheckpoint(input.sourceSeed, input.sourceProfile, input.sourceVariables, input.runNumber);
  let machine = source;
  let stepIndex = 0;
  for (const action of input.actions) {
    if (action.kind === 'answer' && action.correct) machine = restoreBootEscapeStage(machine, stepIndex);
    if (action.kind === 'advance') stepIndex += 1;
  }
  const checkpoint = normalizeBootEscapeCheckpoint({
    rulesVersion: BOOT_ESCAPE_RULES_VERSION,
    scenarioId: input.scenario.id,
    ...(input.contentVersion ? { contentVersion: input.contentVersion, scenarioSnapshot: input.scenario } : {}),
    sourceSeed: input.sourceSeed,
    sourceProfile: input.sourceProfile,
    sourceVariables: input.sourceVariables,
    runNumber: input.runNumber,
    actions: input.actions,
    stateFingerprint: simulationFingerprint(machine),
  });
  return checkpoint;
}

export function normalizeBootEscapeRun(value: unknown): BootEscapeRun | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const hasSnapshot = raw.contentVersion !== undefined || raw.scenarioSnapshot !== undefined;
  let scenario = bootEscapeScenarios.find((item) => item.id === raw.scenarioId);
  if (hasSnapshot) {
    if (typeof raw.scenarioId !== 'string' || typeof raw.contentVersion !== 'string' ||
        !/^[A-Za-z0-9][A-Za-z0-9._-]{2,99}$/.test(raw.contentVersion)) return null;
    scenario = parsePlayableBootScenario({
      schemaVersion: 1, worldId: 'boot-' + raw.scenarioId, scenario: raw.scenarioSnapshot,
    }, raw.scenarioId) ?? undefined;
  }
  if (raw.rulesVersion !== BOOT_ESCAPE_RULES_VERSION || !scenario || typeof raw.id !== 'string' || raw.id.length < 8 || raw.id.length > 100 ||
      typeof raw.score !== 'number' || !Number.isInteger(raw.score) || raw.score < 40 || raw.score > 100 ||
      typeof raw.wrongAnswers !== 'number' || !Number.isInteger(raw.wrongAnswers) || raw.wrongAnswers < 0 ||
      typeof raw.hintsUsed !== 'number' || !Number.isInteger(raw.hintsUsed) || raw.hintsUsed < 0 || raw.hintsUsed > scenario.steps.length ||
      typeof raw.createdAt !== 'number' || !Number.isFinite(raw.createdAt) || !Array.isArray(raw.actions) || raw.actions.length < scenario.steps.length || raw.actions.length > 240) return null;
  const actions: BootEscapeAction[] = [];
  const correctSteps = new Set<string>();
  const hintedSteps = new Set<string>();
  let wrongCount = 0;
  let expectedStepIndex = 0;
  for (const entry of raw.actions) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return null;
    const action = entry as Record<string, unknown>;
    const step = scenario.steps.find((item) => item.id === action.stepId);
    if (!step || step.id !== scenario.steps[expectedStepIndex]?.id || (action.kind !== 'answer' && action.kind !== 'hint')) return null;
    if (action.kind === 'hint') {
      if (action.optionId !== null || action.correct !== true || hintedSteps.has(step.id)) return null;
      hintedSteps.add(step.id);
      actions.push({ stepId: step.id, kind: 'hint', optionId: null, correct: true });
      continue;
    }
    if (typeof action.optionId !== 'string' || !step.options.some((option) => option.id === action.optionId)) return null;
    const correct = action.optionId === step.correctOptionId;
    if (action.correct !== correct) return null;
    if (correct) {
      correctSteps.add(step.id);
      expectedStepIndex += 1;
    } else {
      wrongCount += 1;
    }
    actions.push({ stepId: step.id, kind: 'answer', optionId: action.optionId, correct });
  }
  if (expectedStepIndex !== scenario.steps.length || correctSteps.size !== scenario.steps.length ||
      wrongCount !== raw.wrongAnswers || hintedSteps.size !== raw.hintsUsed ||
      calculateBootEscapeScore(wrongCount, hintedSteps.size) !== raw.score) return null;
  return {
    id: raw.id, rulesVersion: BOOT_ESCAPE_RULES_VERSION, scenarioId: scenario.id, score: raw.score,
    wrongAnswers: wrongCount, hintsUsed: hintedSteps.size, actions, createdAt: Math.round(raw.createdAt),
    ...(hasSnapshot && typeof raw.contentVersion === 'string' ? { contentVersion: raw.contentVersion, scenarioSnapshot: scenario } : {}),
  };
}

export function normalizeBootEscapeRuns(value: unknown): BootEscapeRun[] {
  return retainBootEscapeRuns(value);
}

export function retainBootEscapeRuns(value: unknown): BootEscapeRun[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const validRuns: BootEscapeRun[] = [];
  for (const entry of value.slice(0, 150)) {
    const run = normalizeBootEscapeRun(entry);
    if (!run || seen.has(run.id)) continue;
    seen.add(run.id);
    validRuns.push(run);
  }
  const newestFirst = validRuns.sort((a, b) => b.createdAt - a.createdAt);
  const bestByScenario = new Map<string, BootEscapeRun>();
  for (const run of newestFirst) {
    const current = bestByScenario.get(run.scenarioId);
    if (!current || run.score > current.score) bestByScenario.set(run.scenarioId, run);
  }
  const protectedIds = new Set([...bestByScenario.values()].map((run) => run.id));
  return [
    ...[...bestByScenario.values()],
    ...newestFirst.filter((run) => !protectedIds.has(run.id)),
  ].slice(0, MAX_BOOT_ESCAPE_RUNS).sort((a, b) => b.createdAt - a.createdAt);
}
