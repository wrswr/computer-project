import { z } from 'zod';

const optionSchema = z.object({
  id: z.string().regex(/^[a-z][a-z0-9-]{1,63}$/),
  label: z.string().trim().min(1).max(240),
  detail: z.string().trim().min(1).max(500),
}).strict();
const stepSchema = z.object({
  id: z.string().regex(/^[a-z][a-z0-9-]{1,63}$/),
  phase: z.string().trim().min(1).max(80),
  title: z.string().trim().min(1).max(160),
  evidence: z.string().trim().min(1).max(1000),
  question: z.string().trim().min(1).max(500),
  hint: z.string().trim().min(1).max(500),
  options: z.array(optionSchema).min(2).max(6),
  correctOptionId: z.string().regex(/^[a-z][a-z0-9-]{1,63}$/),
  explanation: z.string().trim().min(1).max(1000),
}).strict().superRefine((step, context) => {
  const ids = step.options.map((option) => option.id);
  if (new Set(ids).size !== ids.length) context.addIssue({ code: 'custom', path: ['options'], message: 'option IDs must be unique' });
  if (!ids.includes(step.correctOptionId)) context.addIssue({ code: 'custom', path: ['correctOptionId'], message: 'correct option must exist' });
});

export const bootEscapeScenarioWorldDocumentSchema = z.object({
  schemaVersion: z.literal(1),
  worldId: z.string().regex(/^boot-[a-z0-9][a-z0-9-]{1,63}$/),
  scenario: z.object({
    id: z.string().regex(/^[a-z][a-z0-9-]{1,63}$/),
    title: z.string().trim().min(1).max(160),
    intro: z.string().trim().min(1).max(1000),
    steps: z.array(stepSchema).min(6).max(12),
  }).strict(),
}).strict().superRefine((document, context) => {
  if (document.worldId !== 'boot-' + document.scenario.id) {
    context.addIssue({ code: 'custom', path: ['worldId'], message: 'worldId must match boot-<scenario id>' });
  }
  const ids = document.scenario.steps.map((step) => step.id);
  if (new Set(ids).size !== ids.length) context.addIssue({ code: 'custom', path: ['scenario', 'steps'], message: 'step IDs must be unique' });
});