import { getHardwarePart, type BuildSelection, type HardwareCatalogVersion } from '../content/hardware.ts';

// Legacy training modules have fixed teaching rates, not verified product profiles.
const teachingRates: Record<string, number> = {
  'memory-ddr5-16-single': 5600,
  'memory-ddr5-16': 5600,
  'memory-ddr5-32': 6000,
  'memory-ddr4-32': 3200,
};

// Official two-DIMM controller limits. Four-DIMM configurations are outside this
// two-channel teaching catalog. XMP profiles are assumed enabled when listed.
const cpuMemoryLimits: Record<string, Partial<Record<'DDR4' | 'DDR5', number>>> = {
  'cpu-i5-12400f': { DDR4: 3200, DDR5: 4800 },
  'cpu-i5-12400': { DDR4: 3200, DDR5: 4800 },
  'cpu-i5-13600k': { DDR4: 3200, DDR5: 5600 },
  'cpu-r5-7500f': { DDR5: 5200 },
  'cpu-r5-8600g': { DDR5: 5200 },
  'cpu-r7-8700g': { DDR5: 5200 },
  'cpu-r7-7700': { DDR5: 5200 },
  'cpu-r5-9600x': { DDR5: 5600 },
  'cpu-r7-9700x': { DDR5: 5600 },
  'cpu-i7-13700k': { DDR4: 3200, DDR5: 5600 },
};

/** Simplified V17 decimal bandwidth model. A channel is 64 bits wide. */
export function resolveBuildMemoryBandwidth(selection: BuildSelection, catalogVersion: HardwareCatalogVersion) {
  const memory = getHardwarePart('memory', selection.memory, catalogVersion);
  const cpu = getHardwarePart('cpu', selection.cpu, catalogVersion);
  const board = getHardwarePart('motherboard', selection.motherboard, catalogVersion);
  if (!memory || !cpu || !board || cpu.socket !== board.socket ||
      memory.generation !== board.memoryGeneration || !cpu.memoryGenerations.includes(memory.generation) ||
      memory.sticks > board.memorySlots) return undefined;
  const ratedMtps = memory.ratedMtps ?? teachingRates[memory.id];
  if (!ratedMtps) return undefined;
  const platformCapMtps = cpuMemoryLimits[cpu.id]?.[board.memoryGeneration];
  if (!platformCapMtps) return undefined;
  const effectiveMtps = Math.min(ratedMtps, platformCapMtps);
  const channels = Math.min(cpu.memoryChannels, board.memoryChannels, memory.sticks);
  return {
    ratedProfile: memory.ratedProfile ?? '教学档',
    ratedMtps, platformCapMtps, effectiveMtps, channels,
    bandwidthGBs: Math.round(effectiveMtps * 8 * channels / 1000 * 10) / 10,
  };
}
