import { z } from 'zod';

export const clinicComponentIdSchema = z.enum([
  'cooling', 'cpu', 'gpu', 'memory', 'storage', 'psu', 'motherboard', 'case',
]);

const simulationMetricsSchema = z.object({
  fps: z.number().finite().min(0).max(1000),
  cpuUtilization: z.number().finite().min(0).max(100),
  cpuTemperature: z.number().finite().min(-30).max(200),
  cpuThrottle: z.number().finite().min(0).max(100),
  gpuUtilization: z.number().finite().min(0).max(100),
  memoryUtilization: z.number().finite().min(0).max(100).optional(),
  storageActivity: z.number().finite().min(0).max(100).optional(),
  gpuPowerLimit: z.number().finite().min(0).max(100).optional(),
  bootStatus: z.string().trim().min(1).max(80).optional(),
}).strict();

const componentConditionSchema = z.enum(['root', 'complication', 'normal']);
const partReadingSchema = z.object({
  role: z.string().trim().min(1).max(300),
  initial: z.string().trim().min(1).max(500),
  pending: z.string().trim().min(1).max(500),
  repaired: z.string().trim().min(1).max(500),
  currentConfiguration: z.string().trim().min(1).max(500).optional(),
  normalReference: z.string().trim().min(1).max(500).optional(),
  causeExplanation: z.string().trim().min(1).max(1000).optional(),
  treatmentAdvice: z.string().trim().min(1).max(1000).optional(),
  status: z.object({
    initial: z.string().trim().min(1).max(120),
    pending: z.string().trim().min(1).max(120),
    repaired: z.string().trim().min(1).max(120),
  }).strict(),
}).strict();

const stablePartIds = z.array(z.string().regex(/^[a-z0-9][a-z0-9._-]{1,63}$/)).min(1).max(32);
export const clinicCaseSchema = z.object({
  id: z.string().regex(/^PC-[0-9]{3}$/),
  name: z.string().trim().min(1).max(120),
  headline: z.tuple([z.string().trim().min(1).max(80), z.string().trim().min(1).max(80)]),
  description: z.string().trim().min(1).max(1000),
  symptom: z.string().trim().min(1).max(500),
  targetFps: z.number().int().min(1).max(500),
  seed: z.number().int().min(1).max(0xffff_ffff),
  rootCause: clinicComponentIdSchema,
  rootCauses: z.array(clinicComponentIdSchema).max(8).optional(),
  rootCauseExplanations: z.partialRecord(clinicComponentIdSchema, z.string().trim().min(1).max(1000)).optional(),
  componentConditions: z.partialRecord(clinicComponentIdSchema, componentConditionSchema),
  initialMetrics: simulationMetricsSchema,
  repairedMetrics: simulationMetricsSchema,
  partReadings: z.partialRecord(clinicComponentIdSchema, partReadingSchema),
  choices: z.array(z.object({
    id: clinicComponentIdSchema,
    label: z.string().trim().min(1).max(120),
    clue: z.string().trim().min(1).max(500),
  }).strict()).min(2).max(13),
  wrongFeedback: z.partialRecord(clinicComponentIdSchema, z.string().trim().min(1).max(1000)),
  causeChain: z.object({
    initial: z.array(z.string().trim().min(1).max(500)).min(1).max(16),
    repaired: z.array(z.string().trim().min(1).max(500)).min(1).max(16),
  }).strict(),
  replacementPlan: z.object({
    category: z.enum(['cpu', 'memory', 'storage', 'psu']),
    optionPartIds: stablePartIds,
    compatiblePartIds: stablePartIds,
    rejectionReasons: z.record(z.string().regex(/^[a-z0-9][a-z0-9._-]{1,63}$/), z.string().trim().min(1).max(500)),
  }).strict().optional(),
  repair: z.object({
    workflow: z.enum(['hardware-bench', 'system-console', 'in-place-service']).default('hardware-bench'),
    title: z.string().trim().min(1).max(160),
    detail: z.string().trim().min(1).max(500),
    time: z.string().trim().min(1).max(100),
    confirmation: z.string().trim().min(1).max(500),
    pendingStatus: z.string().trim().min(1).max(200),
    repairedStatus: z.string().trim().min(1).max(200),
  }).strict(),
  completionMessage: z.string().trim().min(1).max(1000),
  hint: z.string().trim().min(1).max(1000),
}).strict().superRefine((gameCase, context) => {
  if (gameCase.replacementPlan && gameCase.repair.workflow !== 'hardware-bench') {
    context.addIssue({ code: 'custom', path: ['repair', 'workflow'], message: 'replacement plans must use the hardware bench' });
  }
  const choiceIds = new Set();
  for (const [index, choice] of gameCase.choices.entries()) {
    if (choiceIds.has(choice.id)) context.addIssue({ code: 'custom', path: ['choices', index, 'id'], message: 'diagnosis choices must be unique' });
    choiceIds.add(choice.id);
  }
  const rootIds = new Set([gameCase.rootCause, ...(gameCase.rootCauses ?? [])]);
  for (const rootId of rootIds) {
    if (!choiceIds.has(rootId)) context.addIssue({ code: 'custom', path: ['choices'], message: `every root cause must be diagnosable: ${rootId}` });
    if (gameCase.componentConditions[rootId] !== 'root') context.addIssue({ code: 'custom', path: ['componentConditions', rootId], message: `root cause must be marked as root: ${rootId}` });
  }
});

export const clinicCaseCatalogSchema = z.object({
  schemaVersion: z.literal(1),
  cases: z.array(clinicCaseSchema).min(1).max(80),
}).strict().superRefine((catalog, context) => {
  const ids = new Set();
  for (const [index, gameCase] of catalog.cases.entries()) {
    if (ids.has(gameCase.id)) context.addIssue({ code: 'custom', path: ['cases', index, 'id'], message: 'case IDs must be unique' });
    ids.add(gameCase.id);
  }
});

export const clinicCaseWorldDocumentSchema = z.object({
  schemaVersion: z.literal(1),
  worldId: z.string().regex(/^[a-z0-9][a-z0-9._-]{1,63}$/),
  gameCase: clinicCaseSchema,
}).strict().superRefine((document, context) => {
  if (document.worldId !== document.gameCase.id.toLowerCase()) {
    context.addIssue({ code: 'custom', path: ['worldId'], message: 'worldId must match the lower-case case ID' });
  }
});
