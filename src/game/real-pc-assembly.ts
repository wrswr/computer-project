/**
 * Isolated choreography rules for the optional real-PC assembly workshop.
 * These rules are deliberately separate from build scoring and player progress.
 */

export const REAL_PC_PART_IDS = [
  'sidePanel',
  'backPanel',
  'motherboard',
  'cpu',
  'memory',
  'storage',
  'cooler',
  'psu',
  'gpu',
  'powerCabling',
] as const;

export type RealPcPartId = typeof REAL_PC_PART_IDS[number];
export type RealPcProgress = Record<RealPcPartId, number>;
export type RealPcAssemblyDirection = 'install' | 'remove';

export type RealPcAssemblyAction = {
  partId: RealPcPartId;
  direction: RealPcAssemblyDirection;
  from: number;
  to: number;
};

export type RealPcActiveAction = RealPcAssemblyAction & {
  elapsedMs: number;
  durationMs: number;
  historyEffect: 'push' | 'undo' | 'none';
};

export type RealPcWorkshopState = {
  progress: RealPcProgress;
  externalPowerDisconnected: boolean;
  selected: RealPcPartId | null;
  mode: 'manual' | 'auto';
  playing: boolean;
  direction: RealPcAssemblyDirection | null;
  activeAction: RealPcActiveAction | null;
  stepDurationMs: number;
  queue: RealPcAssemblyAction[];
  history: RealPcAssemblyAction[];
  message: string;
};

export type RealPcActionCheck =
  | { allowed: true }
  | { allowed: false; reason: string; missingParts?: RealPcPartId[] };

/** Deterministic order used by autoplay; manual work can branch when dependencies allow it. */
export const REAL_PC_INSTALL_ORDER: readonly RealPcPartId[] = [
  'psu',
  'motherboard',
  'cpu',
  'memory',
  'storage',
  'cooler',
  'gpu',
  'powerCabling',
  'backPanel',
  'sidePanel',
];

/** A part may only be installed after the interfaces it mounts to are in place. */
export const REAL_PC_INSTALL_PREREQUISITES: Readonly<Record<RealPcPartId, readonly RealPcPartId[]>> = {
  sidePanel: ['psu', 'motherboard', 'cpu', 'memory', 'storage', 'cooler', 'gpu', 'powerCabling'],
  backPanel: ['powerCabling'],
  motherboard: ['psu'],
  cpu: ['motherboard'],
  memory: ['motherboard'],
  storage: ['motherboard'],
  cooler: ['motherboard', 'cpu'],
  psu: [],
  gpu: ['motherboard', 'cooler'],
  powerCabling: ['psu', 'motherboard', 'cpu', 'memory', 'storage', 'cooler', 'gpu'],
};

const PART_LABELS: Record<RealPcPartId, string> = {
  sidePanel: '侧板',
  backPanel: '背线侧板',
  motherboard: '主板',
  cpu: 'CPU',
  memory: '内存',
  storage: 'SSD',
  cooler: '散热器',
  psu: '电源',
  gpu: '显卡',
  powerCabling: '供电线束',
};

export function getRealPcPartLabel(partId: RealPcPartId): string {
  return PART_LABELS[partId];
}

export function createRealPcProgress(installed = true): RealPcProgress {
  return Object.fromEntries(REAL_PC_PART_IDS.map((id) => [id, installed ? 1 : 0])) as RealPcProgress;
}

export function normalizeRealPcProgress(progress: Partial<Record<RealPcPartId, number>>): RealPcProgress {
  return Object.fromEntries(REAL_PC_PART_IDS.map((id) => [
    id,
    Math.max(0, Math.min(1, Number.isFinite(progress[id]) ? progress[id] ?? 1 : 1)),
  ])) as RealPcProgress;
}

function isInstalled(progress: RealPcProgress, partId: RealPcPartId): boolean {
  return progress[partId] >= 0.999;
}

function isRemoved(progress: RealPcProgress, partId: RealPcPartId): boolean {
  return progress[partId] <= 0.001;
}

function findInstalledDependents(progress: RealPcProgress, partId: RealPcPartId): RealPcPartId[] {
  return REAL_PC_PART_IDS.filter((candidate) =>
    REAL_PC_INSTALL_PREREQUISITES[candidate].includes(partId) && isInstalled(progress, candidate));
}

export function checkRealPcAction(
  progressInput: RealPcProgress,
  partId: RealPcPartId,
  direction: RealPcAssemblyDirection,
): RealPcActionCheck {
  const progress = normalizeRealPcProgress(progressInput);
  const value = progress[partId];
  if (value > 0.001 && value < 0.999) {
    return { allowed: false, reason: `${PART_LABELS[partId]}正在移动；先完成当前动作或反向操作。` };
  }

  if (direction === 'install') {
    if (isInstalled(progress, partId)) return { allowed: false, reason: `${PART_LABELS[partId]}已经就位。` };
    const missingParts = REAL_PC_INSTALL_PREREQUISITES[partId].filter((required) => !isInstalled(progress, required));
    return missingParts.length
      ? { allowed: false, reason: `先安装${missingParts.map((id) => PART_LABELS[id]).join('、')}，再装${PART_LABELS[partId]}。`, missingParts }
      : { allowed: true };
  }

  if (isRemoved(progress, partId)) return { allowed: false, reason: `${PART_LABELS[partId]}已经拆下。` };
  const dependents = findInstalledDependents(progress, partId);
  return dependents.length
    ? { allowed: false, reason: `先拆下${dependents.map((id) => PART_LABELS[id]).join('、')}，再拆${PART_LABELS[partId]}。`, missingParts: dependents }
    : { allowed: true };
}

/**
 * Moving parts can be reversed at any point. Reversal validates the destination
 * as an install/remove action so it cannot strand an installed dependent.
 */
export function reverseRealPcAction(
  progressInput: RealPcProgress,
  activeAction: RealPcAssemblyAction | null,
): { allowed: true; direction: RealPcAssemblyDirection } | { allowed: false; reason: string } {
  if (!activeAction) return { allowed: false, reason: '当前没有正在移动的部件。' };
  const partId = activeAction.partId;
  const progress = normalizeRealPcProgress(progressInput);
  const current = progress[partId];
  if (current <= 0.001 || current >= 0.999 || Math.abs(current - activeAction.from) <= 0.001) {
    return { allowed: false, reason: `${PART_LABELS[partId]}当前没有进行中的拆装动作。` };
  }
  const direction: RealPcAssemblyDirection = activeAction.from > current ? 'install' : 'remove';
  const check = checkRealPcAction({ ...progress, [partId]: direction === 'install' ? 0 : 1 }, partId, direction);
  return check.allowed ? { allowed: true, direction } : { allowed: false, reason: check.reason };
}

export function createRealPcAction(
  progressInput: RealPcProgress,
  partId: RealPcPartId,
  direction: RealPcAssemblyDirection,
): RealPcAssemblyAction | RealPcActionCheck {
  const progress = normalizeRealPcProgress(progressInput);
  const check = checkRealPcAction(progress, partId, direction);
  return check.allowed
    ? { partId, direction, from: progress[partId], to: direction === 'install' ? 1 : 0 }
    : check;
}

/** Generate the legal deterministic autoplay route from any stable partial state. */
export function buildRealPcAutoplayPlan(
  progressInput: RealPcProgress,
  direction: RealPcAssemblyDirection,
): RealPcAssemblyAction[] {
  const progress = normalizeRealPcProgress(progressInput);
  const order = direction === 'install' ? REAL_PC_INSTALL_ORDER : [...REAL_PC_INSTALL_ORDER].reverse();
  const plan: RealPcAssemblyAction[] = [];
  for (const partId of order) {
    if (direction === 'install' ? isInstalled(progress, partId) : isRemoved(progress, partId)) continue;
    const action = createRealPcAction(progress, partId, direction);
    if (!('partId' in action)) continue;
    plan.push(action);
    progress[partId] = action.to;
  }
  return plan;
}

/** Returns the inverse of the most recently completed action for one-step undo. */
export function createRealPcUndoAction(
  progressInput: RealPcProgress,
  lastAction: RealPcAssemblyAction | null,
): RealPcAssemblyAction | RealPcActionCheck {
  if (!lastAction) return { allowed: false, reason: '还没有可撤销的拆装步骤。' };
  const progress = normalizeRealPcProgress(progressInput);
  if (Math.abs(progress[lastAction.partId] - lastAction.to) > 0.001) {
    return { allowed: false, reason: `${PART_LABELS[lastAction.partId]}状态已变化，无法撤销这一步。` };
  }
  const direction: RealPcAssemblyDirection = lastAction.from > lastAction.to ? 'install' : 'remove';
  const check = checkRealPcAction({ ...progress, [lastAction.partId]: direction === 'install' ? 0 : 1 }, lastAction.partId, direction);
  return check.allowed
    ? { partId: lastAction.partId, direction, from: progress[lastAction.partId], to: lastAction.from }
    : check;
}

export function applyRealPcAction(progressInput: RealPcProgress, action: RealPcAssemblyAction, value = action.to): RealPcProgress {
  const progress = normalizeRealPcProgress(progressInput);
  return { ...progress, [action.partId]: Math.max(0, Math.min(1, value)) };
}

export function createRealPcWorkshopState(installed = true): RealPcWorkshopState {
  return {
    progress: createRealPcProgress(installed),
    externalPowerDisconnected: !installed,
    selected: null,
    mode: 'manual',
    playing: false,
    direction: null,
    activeAction: null,
    stepDurationMs: 780,
    queue: [],
    history: [],
    message: '选择一个部件，查看安装位置与前置步骤。',
  };
}

function makeActiveAction(
  action: RealPcAssemblyAction,
  progress: RealPcProgress,
  durationMs: number,
  historyEffect: RealPcActiveAction['historyEffect'] = 'push',
): RealPcActiveAction {
  return { ...action, from: progress[action.partId], to: action.to, elapsedMs: 0, durationMs: Math.max(1, durationMs), historyEffect };
}

export function startRealPcAutoplay(
  state: RealPcWorkshopState,
  direction: RealPcAssemblyDirection,
  durationMs = 780,
): RealPcWorkshopState {
  if (state.activeAction) return { ...state, message: '先完成、暂停接管或反向当前零件，再启动自动流程。' };
  if (direction === 'install' && !state.externalPowerDisconnected) {
    return { ...state, message: '装配前先关闭电源并拔掉外接电源线。' };
  }
  if (REAL_PC_PART_IDS.some((id) => state.progress[id] > 0.001 && state.progress[id] < 0.999)) {
    return { ...state, message: '有零件停在中间位置；请继续、接管或反向当前动作，再启动自动流程。' };
  }
  const safeState = direction === 'remove' ? { ...state, externalPowerDisconnected: true } : state;
  const plan = buildRealPcAutoplayPlan(safeState.progress, direction);
  if (plan.length === 0) {
    return { ...safeState, mode: 'manual', playing: false, direction: null, queue: [], message: direction === 'install' ? '整机已装好。' : '整机已拆完。' };
  }
  const first = makeActiveAction(plan[0], safeState.progress, durationMs);
  return {
    ...safeState,
    mode: 'auto',
    playing: true,
    direction,
    activeAction: first,
    stepDurationMs: Math.max(1, durationMs),
    queue: plan.slice(1),
    selected: first.partId,
    message: direction === 'remove'
      ? `已断电并拔下外接电源线 · 自动拆机：${PART_LABELS[first.partId]}`
      : `自动装配：${PART_LABELS[first.partId]}`,
  };
}

export function pauseRealPcWorkshop(state: RealPcWorkshopState): RealPcWorkshopState {
  return state.activeAction && state.playing
    ? { ...state, playing: false, message: `已暂停：${PART_LABELS[state.activeAction.partId]}停在当前进度，可继续、接管或反向。` }
    : state;
}

export function takeOverRealPcWorkshop(state: RealPcWorkshopState): RealPcWorkshopState {
  if (!state.activeAction) return { ...state, mode: 'manual', playing: false, direction: null, queue: [], message: '已切换手动模式。选择部件逐件操作。' };
  return {
    ...state,
    mode: 'manual',
    playing: false,
    direction: null,
    queue: [],
    selected: state.activeAction.partId,
    message: `已接管${PART_LABELS[state.activeAction.partId]}；可以继续移动或反向操作。`,
  };
}

export function resumeRealPcWorkshop(state: RealPcWorkshopState): RealPcWorkshopState {
  return state.activeAction
    ? { ...state, playing: true, message: `${state.mode === 'auto' ? '自动流程' : '手动操作'}继续：${PART_LABELS[state.activeAction.partId]}` }
    : state;
}

export function selectRealPcPart(state: RealPcWorkshopState, partId: RealPcPartId): RealPcWorkshopState {
  if (state.activeAction && partId !== state.activeAction.partId) {
    const activeLabel = PART_LABELS[state.activeAction.partId];
    return {
      ...state,
      selected: state.activeAction.partId,
      message: `${activeLabel}动作尚未结束；可暂停接管当前动作，完成或反向归位后再选择其他部件。`,
    };
  }
  const next = state.mode === 'auto' ? takeOverRealPcWorkshop(state) : state;
  return {
    ...next,
    selected: next.activeAction?.partId ?? partId,
    message: next.activeAction ? next.message : `已选${PART_LABELS[partId]}。检查当前步骤后再操作。`,
  };
}

export function startRealPcManualAction(
  state: RealPcWorkshopState,
  direction: RealPcAssemblyDirection,
  durationMs = 780,
): RealPcWorkshopState {
  if (state.mode === 'auto') return { ...state, message: '自动流程正在运行；先暂停并接管，再进行手动操作。' };
  if (state.activeAction) return { ...state, message: `先完成或反向${PART_LABELS[state.activeAction.partId]}的当前动作。` };
  if (!state.externalPowerDisconnected) return { ...state, message: '先关机并拔下外接电源线，再拆装内部部件。' };
  if (!state.selected) return { ...state, message: '先从零件托盘或机箱中选择一个部件。' };
  const action = createRealPcAction(state.progress, state.selected, direction);
  if ('allowed' in action) return { ...state, message: action.allowed ? '当前部件无法开始该动作。' : action.reason };
  return {
    ...state,
    mode: 'manual',
    playing: true,
    direction: null,
    activeAction: makeActiveAction(action, state.progress, durationMs),
    stepDurationMs: Math.max(1, durationMs),
    message: `${direction === 'install' ? '安装' : '拆下'}${PART_LABELS[state.selected]}`,
  };
}

export function reverseActiveRealPcAction(state: RealPcWorkshopState, durationMs = 620): RealPcWorkshopState {
  const reverse = reverseRealPcAction(state.progress, state.activeAction);
  if (!reverse.allowed) return { ...state, message: reverse.reason };
  if (!state.activeAction) return { ...state, message: '当前没有正在移动的部件。' };
  const partId = state.activeAction.partId;
  const action: RealPcAssemblyAction = {
    partId,
    direction: reverse.direction,
    from: state.progress[partId],
    to: state.activeAction.from,
  };
  return {
    ...state,
    mode: 'manual',
    playing: true,
    direction: null,
    queue: [],
    activeAction: makeActiveAction({ ...action, to: state.activeAction.from }, state.progress, durationMs, 'none'),
    stepDurationMs: Math.max(1, durationMs),
    selected: partId,
    message: `反向${PART_LABELS[partId]}，回到上一步位置。`,
  };
}

export function undoRealPcWorkshop(state: RealPcWorkshopState, durationMs = 620): RealPcWorkshopState {
  if (state.activeAction) return { ...state, message: '先完成或反向当前零件，再撤销已完成步骤。' };
  const lastAction = state.history.at(-1) ?? null;
  const action = createRealPcUndoAction(state.progress, lastAction);
  if ('allowed' in action) return { ...state, message: action.allowed ? '当前步骤暂时不能撤销。' : action.reason };
  return {
    ...state,
    mode: 'manual',
    playing: true,
    direction: null,
    queue: [],
    activeAction: makeActiveAction(action, state.progress, durationMs, 'undo'),
    stepDurationMs: Math.max(1, durationMs),
    selected: action.partId,
    message: `撤销上一步：${PART_LABELS[action.partId]}`,
  };
}

/** Advance model interpolation with smoothstep easing and carry excess time into the next auto step. */
export function advanceRealPcWorkshop(stateInput: RealPcWorkshopState, deltaMs: number): RealPcWorkshopState {
  if (!stateInput.playing || !stateInput.activeAction) return stateInput;
  let state = stateInput;
  let remainingMs = Math.max(0, deltaMs);
  let safety = 0;
  while (state.activeAction && state.playing && safety++ < REAL_PC_PART_IDS.length + 1) {
    const action = state.activeAction;
    const durationMs = Math.max(1, action.durationMs);
    const consumedMs = Math.min(remainingMs, durationMs - action.elapsedMs);
    const elapsedMs = Math.min(durationMs, action.elapsedMs + consumedMs);
    const linear = elapsedMs / durationMs;
    const eased = linear * linear * (3 - 2 * linear);
    const nextProgress = { ...state.progress, [action.partId]: action.from + (action.to - action.from) * eased };
    remainingMs -= consumedMs;
    if (elapsedMs < durationMs) {
      return { ...state, progress: nextProgress, activeAction: { ...action, elapsedMs } };
    }

    nextProgress[action.partId] = action.to;
    const { elapsedMs: _elapsedMs, durationMs: _durationMs, historyEffect, ...completed } = action;
    const history = historyEffect === 'undo'
      ? state.history.slice(0, -1)
      : historyEffect === 'none'
        ? state.history
        : [...state.history, completed];
    const nextQueued = state.mode === 'auto' ? state.queue[0] : undefined;
    if (nextQueued) {
      const activeAction = makeActiveAction(nextQueued, nextProgress, state.stepDurationMs);
      state = {
        ...state,
        progress: nextProgress,
        history,
        activeAction,
        queue: state.queue.slice(1),
        selected: activeAction.partId,
        message: `自动${state.direction === 'install' ? '装配' : '拆机'}：${PART_LABELS[activeAction.partId]}`,
      };
      if (remainingMs <= 0) return state;
      continue;
    }
    return {
      ...state,
      progress: nextProgress,
      history,
      activeAction: null,
      queue: [],
      mode: 'manual',
      playing: false,
      direction: null,
      message: `${PART_LABELS[action.partId]}${action.to >= 0.999 ? '已安装' : '已拆下'}。`,
    };
  }
  return state;
}

export function resetRealPcWorkshop(): RealPcWorkshopState {
  return createRealPcWorkshopState(true);
}

export function disconnectRealPcExternalPower(state: RealPcWorkshopState): RealPcWorkshopState {
  if (state.activeAction) return { ...state, message: '先暂停、接管或完成当前部件移动，再操作外接电源。' };
  return { ...state, externalPowerDisconnected: true, message: '已关机并拔下外接电源线，可以安全开始拆装。' };
}

export function reconnectRealPcExternalPower(state: RealPcWorkshopState): RealPcWorkshopState {
  if (state.activeAction || state.mode === 'auto' && state.playing) {
    return { ...state, message: '拆装动作尚未结束，不能接通外接电源。' };
  }
  const incomplete = REAL_PC_PART_IDS.filter((id) => !isInstalled(state.progress, id));
  if (incomplete.length > 0) {
    return { ...state, message: `先安装${incomplete.map((id) => PART_LABELS[id]).join('、')}并关闭侧板，再接通电源。` };
  }
  return { ...state, externalPowerDisconnected: false, message: '外接电源已接通；装配练习仍不会启动或评分。' };
}
