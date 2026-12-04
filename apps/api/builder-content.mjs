import { z } from 'zod';

const stableWorldId = z.string().regex(/^[a-z0-9][a-z0-9._-]{1,63}$/);

export const buildChallengeSchema = z.object({
  id: z.string().regex(/^BUILD-[A-Z0-9]+-[0-9]{3}$/),
  title: z.string().trim().min(1).max(120),
  brief: z.string().trim().min(1).max(1000),
  scenario: z.string().trim().min(1).max(160),
  minCpuTier: z.number().int().min(1).max(10),
  minGpuTier: z.number().int().min(1).max(10),
  minMemoryGb: z.number().int().min(1).max(1024),
  minVramGb: z.number().int().min(1).max(128),
  textureWorkingSetGb: z.number().finite().min(0.5).max(128),
  minStorageGb: z.number().int().min(1).max(100_000),
  minStorageReadMb: z.number().int().min(1).max(100_000),
  efficiencyReferencePowerW: z.number().int().min(50).max(3000),
  minimumPowerHeadroomRatio: z.number().finite().min(1).max(5),
  minimumCoolingHeadroomRatio: z.number().finite().min(1).max(5),
  scoreModelVersion: z.union([z.literal(1), z.literal(2)]).optional(),
  workloadWeights: z.object({
    cpu: z.number().finite().min(0).max(1),
    gpu: z.number().finite().min(0).max(1),
    memory: z.number().finite().min(0).max(1),
    storage: z.number().finite().min(0).max(1),
  }).strict(),
}).strict().superRefine((challenge, context) => {
  const total = Object.values(challenge.workloadWeights).reduce((sum, weight) => sum + weight, 0);
  if (Math.abs(total - 1) > 0.001) {
    context.addIssue({ code: 'custom', path: ['workloadWeights'], message: 'workload weights must sum to 1' });
  }
});

export const buildChallengeWorldDocumentSchema = z.object({
  schemaVersion: z.literal(1),
  worldId: stableWorldId,
  challenge: buildChallengeSchema,
}).strict().superRefine((document, context) => {
  if (document.worldId !== document.challenge.id.toLowerCase()) {
    context.addIssue({ code: 'custom', path: ['worldId'], message: 'worldId must match the lower-case challenge ID' });
  }
});
