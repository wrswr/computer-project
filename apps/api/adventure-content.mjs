import { z } from 'zod';
import { clinicCaseWorldDocumentSchema } from './clinic-content.mjs';
import { buildChallengeWorldDocumentSchema } from './builder-content.mjs';
import { precisionScenarioWorldDocumentSchema } from './arena-content.mjs';
import { towerDefenseWorldDocumentSchema } from './tower-defense-content.mjs';
import { bootEscapeScenarioWorldDocumentSchema } from './boot-escape-content.mjs';

const stableWorldId = z.string().regex(/^[a-z0-9][a-z0-9._-]{1,63}$/);
const componentId = z.enum([
  'cooling', 'cpu', 'gpu', 'memory', 'storage', 'psu', 'motherboard', 'case',
  'network', 'firmware', 'operatingSystem', 'driver', 'display',
]);
const workloadId = z.enum(['desktop', 'game-1080p', 'creator-4k', 'network-lab', 'boot-check']);
const predictionTarget = z.enum([
  'CPU', 'GPU', '内存', '存储', '散热', '供电', '网络', '显示器',
  '主板', 'BIOS/UEFI', '操作系统', '驱动', '没有明显瓶颈',
]);
const variableSchema = z.object({
  name: z.enum([
    'resolution-scale', 'working-set-gb', 'texture-workset-gb',
    'storage-free-space-gb', 'fan-curve', 'network-distance-km',
  ]),
  value: z.number().finite(),
}).strict().superRefine((variable, context) => {
  const bounds = {
    'resolution-scale': [0.5, 2],
    'working-set-gb': [1, 64],
    'texture-workset-gb': [0.5, 64],
    'storage-free-space-gb': [0, 10_000],
    'fan-curve': [0, 100],
    'network-distance-km': [1, 5_000],
  }[variable.name];
  if (variable.value < bounds[0] || variable.value > bounds[1]) {
    context.addIssue({ code: 'custom', path: ['value'], message: 'variable value is outside simulation bounds' });
  }
});

export const adventureWorldDocumentSchema = z.object({
  schemaVersion: z.literal(1),
  worldId: stableWorldId,
  workload: workloadId,
  component: componentId,
  faultAmount: z.number().int().min(0).max(100),
  patchWear: z.number().int().min(1).max(100).optional(),
  expected: predictionTarget,
  variable: variableSchema.optional(),
  scanRoute: z.array(componentId).min(1).max(13).optional(),
  cpuCache: z.object({
    rulesVersion: z.literal('cpu-cache-v2'),
    cacheCapacityMb: z.number().int().min(1).max(64),
    workingSetMb: z.number().int().min(16).max(4096),
    accessPattern: z.enum(['repeated', 'sequential', 'random']),
  }).strict().optional(),
  virtualMemory: z.object({
    physicalMemoryGb: z.number().finite().min(4).max(128),
    pagingFileCapacityGb: z.number().finite().min(0).max(256),
    commitChargeGb: z.number().finite().min(1).max(512),
    fieldPatchCapacityGb: z.number().finite().min(0).max(256),
    recoveredCapacityGb: z.number().finite().min(0).max(256),
  }).strict().optional(),
}).strict().superRefine((mission, context) => {
  if (mission.cpuCache && (mission.worldId !== 'cpu' || mission.component !== 'cpu' ||
      mission.expected !== 'CPU' || mission.faultAmount !== 0 || mission.workload !== 'game-1080p' ||
      !mission.scanRoute?.includes('cpu') || !mission.scanRoute?.includes('memory'))) {
    context.addIssue({ code: 'custom', path: ['cpuCache'], message: 'cpuCache is only supported by the CPU campaign with a CPU/memory scan route.' });
  }
  if (!mission.virtualMemory) return;
  if (mission.worldId !== 'operating-system' || mission.component !== 'operatingSystem' ||
      mission.expected !== '操作系统' || mission.faultAmount !== 0 || mission.workload !== 'game-1080p') {
    context.addIssue({ code: 'custom', path: ['virtualMemory'], message: 'virtualMemory is only supported by the operating-system mission with a running game workload.' });
  }
  const vm = mission.virtualMemory;
  if (vm.commitChargeGb <= vm.physicalMemoryGb + vm.pagingFileCapacityGb) {
    context.addIssue({ code: 'custom', path: ['virtualMemory', 'commitChargeGb'], message: 'the initial commit charge must exceed physical memory plus paging-file capacity.' });
  }
  if (vm.commitChargeGb >= vm.physicalMemoryGb + vm.fieldPatchCapacityGb) {
    context.addIssue({ code: 'custom', path: ['virtualMemory', 'fieldPatchCapacityGb'], message: 'the field patch must allow the application to launch.' });
  }
  if (vm.recoveredCapacityGb < vm.fieldPatchCapacityGb) {
    context.addIssue({ code: 'custom', path: ['virtualMemory', 'recoveredCapacityGb'], message: 'full recovery capacity must not be below the field patch.' });
  }
});

const genericWorldDocumentSchema = z.object({
  schemaVersion: z.literal(1),
  worldId: stableWorldId,
}).strict();

export function parseWorldDocument(type, expectedWorldId, value) {
  const documentSchema = type === 'adventure'
    ? adventureWorldDocumentSchema
    : type === 'clinic'
      ? clinicCaseWorldDocumentSchema
      : type === 'builder'
        ? buildChallengeWorldDocumentSchema
        : type === 'arena'
          ? precisionScenarioWorldDocumentSchema
          : type === 'tower-defense'
            ? towerDefenseWorldDocumentSchema
            : type === 'boot-escape'
              ? bootEscapeScenarioWorldDocumentSchema
              : genericWorldDocumentSchema;
  const result = documentSchema.safeParse(value);
  if (!result.success) return result;
  if (result.data.worldId !== expectedWorldId) {
    return {
      success: false,
      error: {
        issues: [{ path: ['worldId'], message: 'worldId must match its manifest entry' }],
      },
    };
  }
  return result;
}
