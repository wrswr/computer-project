import { z } from 'zod';

const worldId = z.string().regex(/^[a-z0-9][a-z0-9._-]{1,63}$/);
const componentIds = ['cooling', 'cpu', 'gpu', 'memory', 'storage', 'psu', 'motherboard', 'case', 'network', 'firmware', 'operatingSystem', 'driver', 'display'];
const workloadIds = ['desktop', 'game-1080p', 'creator-4k', 'network-lab', 'boot-check'];
const variableSchema = z.object({
  resolutionScale: z.number().finite().min(0.5).max(2).optional(),
  workingSetGb: z.number().finite().min(1).max(1024).nullable().optional(),
  textureWorkingSetGb: z.number().finite().min(0.5).max(128).nullable().optional(),
  storageFreeSpaceGb: z.number().finite().min(0).max(10000).optional(),
  fanCurve: z.number().finite().min(0).max(100).optional(),
  networkDistanceKm: z.number().finite().min(1).max(5000).optional(),
}).strict();
const profileSchema = z.object({
  cpuCapacity: z.number().finite().min(1).max(1000).optional(),
  gpuCapacity: z.number().finite().min(1).max(1000).optional(),
  vramCapacityGb: z.number().finite().min(1).max(128).optional(),
  memoryCapacityGb: z.number().finite().min(1).max(1024).optional(),
  storageReadMbps: z.number().finite().min(1).max(100000).optional(),
  psuCapacityW: z.number().finite().min(50).max(10000).optional(),
  coolingCapacityW: z.number().finite().min(1).max(10000).optional(),
  networkBandwidthMbps: z.number().finite().min(1).max(1000000).optional(),
  networkBaseLatencyMs: z.number().finite().min(0).max(10000).optional(),
  displayRefreshHz: z.number().finite().min(10).max(1000).optional(),
}).strict();
const setupSchema = z.object({
  profile: profileSchema.optional(),
  variables: variableSchema.optional(),
  componentHealth: z.object(Object.fromEntries(componentIds.map((id) => [id, z.number().int().min(0).max(100).optional()]))).strict().optional(),
  thermalAssembly: z.object({
    fanHealth: z.number().finite().min(0).max(100),
    interfaceEfficiency: z.number().finite().min(0).max(100),
    heatsinkEfficiency: z.number().finite().min(0).max(100),
    pumpHealth: z.number().finite().min(0).max(100).optional(),
    intakeAirflowEfficiency: z.number().finite().min(0).max(100).optional(),
  }).strict().optional(),
}).strict();

export const precisionScenarioSchema = z.object({
  id: z.string().regex(/^[a-z][a-z0-9-]{1,63}$/),
  title: z.string().trim().min(1).max(120),
  symptom: z.string().trim().min(1).max(500),
  rootComponent: z.enum(componentIds),
  rootLabel: z.string().trim().min(1).max(40),
  expectedSignals: z.array(z.string().regex(/^[a-z][a-z0-9-]{1,63}$/)).min(1).max(12),
  requiredInspections: z.array(z.enum(componentIds)).max(componentIds.length).optional(),
  workload: z.enum(workloadIds),
  setup: setupSchema,
  goal: z.enum(['fps', 'display-refresh', 'network-latency', 'boot']),
  debrief: z.string().trim().min(1).max(1000),
  practiceSeed: z.number().int().min(1).max(0xffffffff),
}).strict().superRefine((scenario, context) => {
  if (new Set(scenario.expectedSignals).size !== scenario.expectedSignals.length) {
    context.addIssue({ code: 'custom', path: ['expectedSignals'], message: 'expected signals must be unique' });
  }
  if (scenario.requiredInspections && new Set(scenario.requiredInspections).size !== scenario.requiredInspections.length) {
    context.addIssue({ code: 'custom', path: ['requiredInspections'], message: 'required inspections must be unique' });
  }
});

export const precisionScenarioWorldDocumentSchema = z.object({
  schemaVersion: z.literal(1),
  worldId,
  scenario: precisionScenarioSchema,
}).strict().superRefine((document, context) => {
  if (document.worldId !== 'arena-' + document.scenario.id) {
    context.addIssue({ code: 'custom', path: ['worldId'], message: 'worldId must match arena-<scenario id>' });
  }
});
