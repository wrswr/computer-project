import { towerDefenseChallengeSchema } from '../../apps/api/tower-defense-content.mjs';
import { fingerprintStringsMatch } from './engine.ts';

export const TOWER_DEFENSE_RULES_VERSION = 'pc-world-defense-2';
export const BUILTIN_DEFENSE_CONTENT_VERSION = 'tower-defense-v1';

export type DefenseLane = 'memory' | 'storage' | 'cpu' | 'gpu' | 'cooling' | 'psu';
export type DefenseNode = { lane: DefenseLane; level: 1 | 2 };
export type DefenseWave = {
  id: string;
  name: string;
  alert: string;
  loads: Partial<Record<DefenseLane, number>>;
  lesson: string;
};
export type DefenseChallenge = { id: 'hardware-defense'; title: string; intro: string; waves: DefenseWave[] };
export type DefenseRelease = { contentVersion: string; challenge: DefenseChallenge };
export type DefenseOutcome = {
  waveId: string;
  loads: Record<DefenseLane, number>;
  nodes: Array<DefenseNode | null>;
  damage: number;
  integrity: number;
  residual: Partial<Record<DefenseLane, number>>;
  causes: string[];
  lesson: string;
};
export type TowerDefenseCommand =
  | { type: 'deploy'; slot: number; lane: DefenseLane }
  | { type: 'maintenance'; slot: number; action: { type: 'upgrade' } | { type: 'replace'; lane: DefenseLane } }
  | { type: 'resolve' };

export type TowerDefenseState = {
  release?: DefenseRelease;
  rulesVersion: typeof TOWER_DEFENSE_RULES_VERSION;
  waveIndex: number;
  integrity: number;
  nodes: Array<DefenseNode | null>;
  outcomes: DefenseOutcome[];
  events: string[];
  finished: boolean;
  won: boolean;
  score: number;
  adjustmentUsed: boolean;
  commandLog: TowerDefenseCommand[];
};

export const defenseLanes: DefenseLane[] = ['memory', 'storage', 'cpu', 'gpu', 'cooling', 'psu'];
export const defenseLaneLabels: Record<DefenseLane, string> = {
  memory: '内存缓冲',
  storage: '存储队列',
  cpu: 'CPU 调度',
  gpu: 'GPU 渲染',
  cooling: '散热风道',
  psu: '电源余量',
};

export const defenseWaves: DefenseWave[] = [
  {
    id: 'memory-surge',
    name: '工作集涌入',
    alert: '大量任务同时占用内存',
    loads: { memory: 4 },
    lesson: '内存容量不足会触发换页；数据再流向存储，形成第二段等待。',
  },
  {
    id: 'storage-queue',
    name: '分页与保存队列',
    alert: '换页读写与保存请求重叠',
    loads: { storage: 5 },
    lesson: '内存缓冲只能减少部分换页压力；磁盘本身繁忙时，保存仍会排队。',
  },
  {
    id: 'render-rush',
    name: '高分辨率渲染',
    alert: 'GPU 渲染量上升，CPU 同时提交指令',
    loads: { cpu: 3, gpu: 5 },
    lesson: 'CPU 提交跟不上会让 GPU 等待；只加 GPU 算力不能消除 CPU 瓶颈。',
  },
  {
    id: 'thermal-front',
    name: '热量前线',
    alert: '持续负载使散热余量快速下降',
    loads: { cooling: 5 },
    lesson: '散热能力不足会把热量传导成 CPU 降频，降低整机输出。',
  },
  {
    id: 'power-spike',
    name: '功率尖峰',
    alert: 'CPU 与 GPU 同时提高负载',
    loads: { psu: 5, cpu: 2, gpu: 3 },
    lesson: '电源余量不足会同时限制 CPU 与 GPU；应先处理供电上游原因。',
  },
];

export function normalizeDefenseRelease(value: unknown): DefenseRelease | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const { contentVersion, challenge } = value as Record<string, unknown>;
  if (typeof contentVersion !== 'string' || contentVersion === BUILTIN_DEFENSE_CONTENT_VERSION ||
      !/^[A-Za-z0-9][A-Za-z0-9._-]{2,99}$/.test(contentVersion)) return null;
  const parsed = towerDefenseChallengeSchema.safeParse(challenge);
  return parsed.success ? { contentVersion, challenge: parsed.data as DefenseChallenge } : null;
}

export function defenseWavesFor(state: TowerDefenseState): DefenseWave[] {
  return state.release?.challenge.waves ?? defenseWaves;
}

export function createTowerDefenseState(release?: DefenseRelease): TowerDefenseState {
  return {
    ...(release ? { release } : {}),
    rulesVersion: TOWER_DEFENSE_RULES_VERSION,
    waveIndex: 0,
    integrity: 100,
    nodes: [null, null, null],
    outcomes: [],
    events: ['防线尚未启动。先为三个机位分配不同的硬件防御节点。'],
    finished: false,
    won: false,
    score: 0,
    adjustmentUsed: false,
    commandLog: [],
  };
}

function validSlot(slot: number): boolean {
  return Number.isInteger(slot) && slot >= 0 && slot < 3;
}

function nodeIsUnique(nodes: Array<DefenseNode | null>, slot: number, lane: DefenseLane): boolean {
  return nodes.every((node, index) => index === slot || node?.lane !== lane);
}

export function setInitialDefenseNode(
  state: TowerDefenseState,
  slot: number,
  lane: DefenseLane,
): { state: TowerDefenseState; accepted: boolean; reason?: string } {
  if (state.finished || state.waveIndex !== 0 || !validSlot(slot)) return { state, accepted: false, reason: '初始部署阶段已结束或机位无效。' };
  if (!defenseLanes.includes(lane)) return { state, accepted: false, reason: '未知的防御节点。' };
  if (!nodeIsUnique(state.nodes, slot, lane)) return { state, accepted: false, reason: '每个防线只能部署一种节点；重复配置无法覆盖新的故障链。' };
  const nodes = [...state.nodes];
  nodes[slot] = { lane, level: 1 };
  return {
    state: { ...state, nodes, commandLog: [...state.commandLog, { type: 'deploy', slot, lane }], events: ['机位 ' + (slot + 1) + ' 已部署「' + defenseLaneLabels[lane] + '」。', ...state.events].slice(0, 12) },
    accepted: true,
  };
}

export function reconfigureDefenseNode(
  state: TowerDefenseState,
  slot: number,
  action: { type: 'upgrade' } | { type: 'replace'; lane: DefenseLane },
): { state: TowerDefenseState; accepted: boolean; reason?: string } {
  if (state.finished || state.waveIndex === 0 || state.waveIndex >= defenseWavesFor(state).length || !validSlot(slot)) {
    return { state, accepted: false, reason: '当前没有可用的波间维护窗口。' };
  }
  if (state.adjustmentUsed) return { state, accepted: false, reason: '本波前的维护窗口已使用；一次窗口只允许一次调整。' };
  const current = state.nodes[slot];
  if (!current) return { state, accepted: false, reason: '请先选择已部署节点所在的机位。' };
  const nodes = [...state.nodes];
  let message: string;
  if (action.type === 'upgrade') {
    if (current.level === 2) return { state, accepted: false, reason: '该节点已达到本模式的最高等级。' };
    nodes[slot] = { ...current, level: 2 };
    message = '机位 ' + (slot + 1) + ' 的「' + defenseLaneLabels[current.lane] + '」升级到等级 2。';
  } else {
    if (action.lane === current.lane) return { state, accepted: false, reason: '请选择不同的防御节点。' };
    if (!defenseLanes.includes(action.lane)) return { state, accepted: false, reason: '未知的防御节点。' };
    if (!nodeIsUnique(nodes, slot, action.lane)) return { state, accepted: false, reason: '防线不能重复部署同一种节点。' };
    nodes[slot] = { lane: action.lane, level: 1 };
    message = '机位 ' + (slot + 1) + ' 改装为「' + defenseLaneLabels[action.lane] + '」。';
  }
  return {
    state: { ...state, nodes, adjustmentUsed: true, commandLog: [...state.commandLog, { type: 'maintenance', slot, action }], events: [message, ...state.events].slice(0, 12) },
    accepted: true,
  };
}

export function resolveTowerDefenseWave(state: TowerDefenseState): { state: TowerDefenseState; accepted: boolean; reason?: string } {
  const waves = defenseWavesFor(state);
  if (state.finished || state.waveIndex >= waves.length) return { state, accepted: false, reason: '防线已结束。' };
  if (state.nodes.some((node) => node === null)) return { state, accepted: false, reason: '三个机位都需要部署节点后才能开始。' };

  const wave = waves[state.waveIndex];
  const loads: Record<DefenseLane, number> = {
    memory: wave.loads.memory ?? 0,
    storage: wave.loads.storage ?? 0,
    cpu: wave.loads.cpu ?? 0,
    gpu: wave.loads.gpu ?? 0,
    cooling: wave.loads.cooling ?? 0,
    psu: wave.loads.psu ?? 0,
  };
  const causes: string[] = [];
  const findNode = (lane: DefenseLane) => state.nodes.find((node) => node?.lane === lane) ?? null;
  const memoryNode = findNode('memory');
  const cpuNode = findNode('cpu');
  const coolingNode = findNode('cooling');
  const psuNode = findNode('psu');

  if (wave.id === 'memory-surge' && loads.memory > (memoryNode?.level === 2 ? 5 : memoryNode ? 3 : 0)) {
    loads.storage += 2;
    causes.push('内存余量不够，新增分页读写进入存储队列。');
  }
  if (wave.id === 'storage-queue' && memoryNode?.level === 2) {
    loads.storage = Math.max(0, loads.storage - 1);
    causes.push('二级内存缓冲减少了一部分重复换页，但不能替代存储吞吐能力。');
  }
  if (wave.id === 'render-rush' && loads.cpu > (cpuNode?.level === 2 ? 5 : cpuNode ? 3 : 0)) {
    loads.gpu += 2;
    causes.push('CPU 提交队列拥塞，GPU 等待时间随之增加。');
  }
  if (wave.id === 'thermal-front' && loads.cooling > (coolingNode?.level === 2 ? 5 : coolingNode ? 3 : 0)) {
    loads.cpu += 2;
    causes.push('散热余量不足，CPU 触发降频，计算吞吐进一步下降。');
  }
  if (wave.id === 'power-spike' && loads.psu > (psuNode?.level === 2 ? 5 : psuNode ? 3 : 0)) {
    loads.cpu += 1;
    loads.gpu += 1;
    causes.push('供电余量不足，CPU 与 GPU 都受到功率限制。');
  }

  const residual: Partial<Record<DefenseLane, number>> = {};
  let damage = 0;
  for (const lane of defenseLanes) {
    const node = findNode(lane);
    const capacity = node ? (node.level === 2 ? 5 : 3) : 0;
    const remaining = Math.max(0, loads[lane] - capacity);
    if (remaining > 0) {
      residual[lane] = remaining;
      damage += remaining * 7;
      causes.push(defenseLaneLabels[lane] + '的防护容量不足 ' + remaining + ' 点。');
    }
  }

  const integrity = Math.max(0, state.integrity - damage);
  const outcome: DefenseOutcome = { waveId: wave.id, loads, nodes: [...state.nodes], damage, integrity, residual, causes, lesson: wave.lesson };
  const waveIndex = state.waveIndex + 1;
  const finished = integrity <= 0 || waveIndex >= waves.length;
  const won = integrity > 0 && waveIndex >= waves.length;
  const cleanWaves = [...state.outcomes, outcome].filter((item) => item.damage === 0).length;
  const defensePerformance = integrity * 0.8 + cleanWaves * 4;
  // The strongest legal clear in the current five-wave scenario is about 45 raw points.
  const clearTarget = 45;
  const score = won
    ? 60 + Math.min(40, Math.round(40 * defensePerformance / clearTarget))
    : finished ? cleanWaves * 4 : 0;
  const summary = damage === 0
    ? '第 ' + waveIndex + ' 波被完全拦截，防线完整度保持 ' + integrity + '%。'
    : '第 ' + waveIndex + ' 波造成 ' + damage + ' 点压力损伤，防线完整度降至 ' + integrity + '%。';
  const nextState: TowerDefenseState = {
    ...state,
    waveIndex,
    integrity,
    outcomes: [...state.outcomes, outcome],
    events: [summary, ...causes, ...state.events].slice(0, 18),
    finished,
    won,
    score,
    adjustmentUsed: false,
    commandLog: [...state.commandLog, { type: 'resolve' }],
  };
  return { state: nextState, accepted: true };
}


export type TowerDefenseReplay = {
  release?: DefenseRelease;
  rulesVersion: typeof TOWER_DEFENSE_RULES_VERSION;
  commands: TowerDefenseCommand[];
  finalFingerprint: string;
};

export type TowerDefenseReplayResult = {
  accepted: boolean;
  matchesFinalState: boolean;
  state: TowerDefenseState;
  reason?: string;
};

export function towerDefenseStateFingerprint(state: TowerDefenseState): string {
  return JSON.stringify({
    rulesVersion: state.rulesVersion,
    ...(state.release ? { contentVersion: state.release.contentVersion } : {}),
    waveIndex: state.waveIndex,
    integrity: state.integrity,
    nodes: state.nodes,
    outcomes: state.outcomes,
    finished: state.finished,
    won: state.won,
    score: state.score,
    adjustmentUsed: state.adjustmentUsed,
    commandLog: state.commandLog,
  });
}

export function createTowerDefenseReplay(state: TowerDefenseState): TowerDefenseReplay {
  const commands = state.commandLog.map((command): TowerDefenseCommand => {
    if (command.type === 'maintenance') {
      return { ...command, action: { ...command.action } };
    }
    return { ...command };
  });
  return {
    rulesVersion: state.rulesVersion,
    ...(state.release ? { release: state.release } : {}),
    commands,
    finalFingerprint: towerDefenseStateFingerprint(state),
  };
}

export function replayTowerDefense(replay: TowerDefenseReplay): TowerDefenseReplayResult {
  const release = replay?.release === undefined ? undefined : normalizeDefenseRelease(replay.release);
  let state = createTowerDefenseState(release ?? undefined);
  if (!replay || release === null || replay.rulesVersion !== TOWER_DEFENSE_RULES_VERSION || !Array.isArray(replay.commands)) {
    return { accepted: false, matchesFinalState: false, state, reason: '回放规则版本或数据结构无效。' };
  }

  for (let index = 0; index < replay.commands.length; index += 1) {
    const command = replay.commands[index];
    if (!command || typeof command !== 'object') {
      return { accepted: false, matchesFinalState: false, state, reason: `第 ${index + 1} 条回放指令格式无效。` };
    }
    let result: { state: TowerDefenseState; accepted: boolean; reason?: string };
    if (command.type === 'deploy') result = setInitialDefenseNode(state, command.slot, command.lane);
    else if (command.type === 'maintenance') result = reconfigureDefenseNode(state, command.slot, command.action);
    else if (command.type === 'resolve') result = resolveTowerDefenseWave(state);
    else return { accepted: false, matchesFinalState: false, state, reason: `第 ${index + 1} 条回放指令类型未知。` };
    if (!result.accepted) {
      return {
        accepted: false,
        matchesFinalState: false,
        state,
        reason: `第 ${index + 1} 条回放指令无效：${result.reason ?? '规则拒绝'}`,
      };
    }
    state = result.state;
  }

  return {
    accepted: true,
    matchesFinalState: fingerprintStringsMatch(towerDefenseStateFingerprint(state), replay.finalFingerprint),
    state,
  };
}

function normalizeTowerDefenseReplayValue(value: unknown, requireFinished: boolean): TowerDefenseReplay | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const candidate = value as { rulesVersion?: unknown; commands?: unknown; finalFingerprint?: unknown; release?: unknown };
  if (candidate.rulesVersion !== TOWER_DEFENSE_RULES_VERSION || !Array.isArray(candidate.commands) || candidate.commands.length > 64 ||
    typeof candidate.finalFingerprint !== 'string' || candidate.finalFingerprint.length > 48_000) return null;

  const release = candidate.release === undefined ? undefined : normalizeDefenseRelease(candidate.release);
  if (release === null) return null;
  const commands: TowerDefenseCommand[] = [];
  for (const rawCommand of candidate.commands) {
    if (!rawCommand || typeof rawCommand !== 'object' || Array.isArray(rawCommand)) return null;
    const command = rawCommand as Record<string, unknown>;
    if (command.type === 'resolve') {
      commands.push({ type: 'resolve' });
      continue;
    }
    if (!Number.isInteger(command.slot) || (command.slot as number) < 0 || (command.slot as number) > 2) return null;
    if (command.type === 'deploy' && typeof command.lane === 'string' && defenseLanes.includes(command.lane as DefenseLane)) {
      commands.push({ type: 'deploy', slot: command.slot as number, lane: command.lane as DefenseLane });
      continue;
    }
    if (command.type === 'maintenance' && command.action && typeof command.action === 'object' && !Array.isArray(command.action)) {
      const action = command.action as Record<string, unknown>;
      if (action.type === 'upgrade') {
        commands.push({ type: 'maintenance', slot: command.slot as number, action: { type: 'upgrade' } });
        continue;
      }
      if (action.type === 'replace' && typeof action.lane === 'string' && defenseLanes.includes(action.lane as DefenseLane)) {
        commands.push({ type: 'maintenance', slot: command.slot as number, action: { type: 'replace', lane: action.lane as DefenseLane } });
        continue;
      }
    }
    return null;
  }

  const replay: TowerDefenseReplay = {
    rulesVersion: TOWER_DEFENSE_RULES_VERSION,
    ...(release ? { release } : {}),
    commands,
    finalFingerprint: candidate.finalFingerprint,
  };
  const result = replayTowerDefense(replay);
  return result.accepted && result.matchesFinalState && (!requireFinished || result.state.finished) ? replay : null;
}

export function normalizeTowerDefenseReplay(value: unknown): TowerDefenseReplay | null {
  return normalizeTowerDefenseReplayValue(value, true);
}

export function normalizeTowerDefenseCheckpoint(value: unknown): TowerDefenseReplay | null {
  return normalizeTowerDefenseReplayValue(value, false);
}

export function restoreTowerDefenseCheckpoint(value: unknown): TowerDefenseState | null {
  const checkpoint = normalizeTowerDefenseCheckpoint(value);
  if (!checkpoint) return null;
  const restored = replayTowerDefense(checkpoint);
  return restored.accepted && restored.matchesFinalState && !restored.state.finished ? restored.state : null;
}
