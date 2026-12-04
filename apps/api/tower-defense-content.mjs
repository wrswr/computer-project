import { z } from 'zod';

const lanes = ['memory', 'storage', 'cpu', 'gpu', 'cooling', 'psu'];
const loadSchema = z.object(Object.fromEntries(lanes.map((lane) => [lane, z.number().finite().min(0).max(100).optional()]))).strict();

export const towerDefenseChallengeSchema = z.object({
  id: z.literal('hardware-defense'),
  title: z.string().trim().min(1).max(120),
  intro: z.string().trim().min(1).max(500),
  waves: z.array(z.object({
    id: z.string().regex(/^[a-z][a-z0-9-]{1,63}$/),
    name: z.string().trim().min(1).max(100),
    alert: z.string().trim().min(1).max(300),
    loads: loadSchema,
    lesson: z.string().trim().min(1).max(1000),
  }).strict()).min(3).max(12),
}).strict().superRefine((challenge, context) => {
  const ids = challenge.waves.map((wave) => wave.id);
  if (new Set(ids).size !== ids.length) {
    context.addIssue({ code: 'custom', path: ['waves'], message: 'wave IDs must be unique' });
  }
  if (challenge.waves.some((wave) => Object.values(wave.loads).every((load) => load === undefined || load === 0))) {
    context.addIssue({ code: 'custom', path: ['waves'], message: 'each wave must contain a non-zero load' });
  }
});

export const towerDefenseWorldDocumentSchema = z.object({
  schemaVersion: z.literal(1),
  worldId: z.literal('hardware-defense'),
  challenge: towerDefenseChallengeSchema,
}).strict();