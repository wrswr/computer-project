import {
  CURRENT_HARDWARE_CATALOG_VERSION,
  getHardwarePart,
  type BuildSelection,
  type HardwareCatalogVersion,
} from '../content/hardware.ts';

export type BuildGraphicsResolution = {
  kind: 'integrated' | 'discrete' | 'unavailable';
  valid: boolean;
  name: string;
  /** Teaching tiers, not measured performance. */
  tier: number;
  effectiveTier: number;
  dedicatedVramGb: number;
  /** System memory pool, not reserved VRAM. */
  sharedSystemMemoryGb: number;
  /** Additional board power beyond the CPU package estimate. */
  additionalPowerW: number;
  activeMemoryChannels: number;
  videoOutputs: Array<'HDMI' | 'DisplayPort'>;
  reason?: string;
};

// Fictional teaching tiers, independent of EU/CU counts or benchmark results.
const integratedTeachingTiers: Record<string, number> = {
  'cpu-i5-12400': 1,
  'cpu-i5-13600k': 2,
  'cpu-r5-8600g': 2,
  'cpu-r7-8700g': 3,
  'cpu-r7-7700': 1,
  'cpu-r5-9600x': 1,
  'cpu-r7-9700x': 1,
  'cpu-i7-13700k': 2,
  'cpu-r5-5600g': 2,
};

export function resolveBuildGraphics(
  selection: BuildSelection,
  catalogVersion: HardwareCatalogVersion = CURRENT_HARDWARE_CATALOG_VERSION,
): BuildGraphicsResolution {
  const empty: BuildGraphicsResolution = {
    kind: 'unavailable', valid: false, name: '图形路径不可用',
    tier: 0, effectiveTier: 0, dedicatedVramGb: 0, sharedSystemMemoryGb: 0,
    additionalPowerW: 0, activeMemoryChannels: 0, videoOutputs: [],
  };
  if (selection.gpu !== 'gpu-integrated') {
    const gpu = getHardwarePart('gpu', selection.gpu, catalogVersion);
    return gpu ? {
      ...empty, kind: 'discrete', valid: true, name: gpu.name,
      tier: gpu.tier, effectiveTier: gpu.tier, dedicatedVramGb: gpu.vramGb,
      additionalPowerW: gpu.tdpW,
    } : { ...empty, reason: '未选择有效显卡。' };
  }
  const result: BuildGraphicsResolution = { ...empty, kind: 'integrated', name: '处理器集显' };
  if (catalogVersion < 14) return { ...result, reason: '当前目录版本不支持集显选择。' };
  const cpu = getHardwarePart('cpu', selection.cpu, catalogVersion);
  const board = getHardwarePart('motherboard', selection.motherboard, catalogVersion);
  const memory = getHardwarePart('memory', selection.memory, catalogVersion);
  const os = getHardwarePart('operatingSystem', selection.operatingSystem, catalogVersion);
  if (!cpu?.integratedGraphics) return { ...result, reason: cpu?.integratedGraphics === null ? '所选处理器没有可用集显。' : '处理器集显规格尚未确认。' };
  result.name = cpu.integratedGraphics.name;
  result.tier = integratedTeachingTiers[cpu.id] ?? 0;
  if (!result.tier) return { ...result, reason: '该集显暂无教学性能档。' };
  if (!board || board.socket !== cpu.socket || !cpu.memoryGenerations.includes(board.memoryGeneration)) {
    return { ...result, reason: '处理器与主板平台不匹配。' };
  }
  result.videoOutputs = board.cpuVideoOutputs ?? [];
  if (!result.videoOutputs.length) return { ...result, reason: board.cpuVideoOutputs ? '主板没有连接到集显的视频输出。' : '主板集显输出规格尚未确认。' };
  if (!memory || memory.generation !== board.memoryGeneration || memory.sticks > board.memorySlots) {
    return { ...result, reason: '需要兼容主板的内存才能使用集显。' };
  }
  result.activeMemoryChannels = Math.min(cpu.memoryChannels, board.memoryChannels, memory.sticks);
  result.sharedSystemMemoryGb = Math.min(memory.capacityGb, cpu.maxMemoryGb ?? Number.POSITIVE_INFINITY, board.maxMemoryGb, os?.maxUsableMemoryGb ?? 0);
  if (!result.activeMemoryChannels || !result.sharedSystemMemoryGb) return { ...result, reason: '没有可用的系统内存。' };
  result.effectiveTier = Math.max(0, result.tier - (result.activeMemoryChannels < 2 ? 1 : 0));
  return { ...result, valid: true };
}
