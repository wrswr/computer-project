import { z } from 'zod';

export const clinicComponentIdSchema = z.enum([
  'cooling', 'cpu', 'gpu', 'gpuVrm', 'gpuMemory', 'memory', 'storage', 'psu', 'motherboard', 'case', 'network', 'networkCable', 'networkDriver', 'wifiAntenna', 'storageLink', 'storageHeatsink', 'gpuPcieSlot', 'dimmChannel', 'radiatorFins', 'dustFilter', 'heatPipe', 'usbCable', 'usbPdCable', 'usbPdController', 'sataCable', 'gpuPowerCable', 'cpuPowerCable', 'atxPowerCable', 'display', 'displayCable', 'displayPanelCable', 'displayDock', 'battery', 'batteryManagement', 'waterPump', 'cmosBattery', 'adapter', 'dcJack', 'firmware', 'operatingSystem', 'driver', 'fan',
]);

const simulationMetricsSchema = z.object({
  fps: z.number().finite().min(0).max(1000),
  gpuRenderFps: z.number().finite().min(0).max(1000).optional(),
  cpuUtilization: z.number().finite().min(0).max(100),
  cpuTemperature: z.number().finite().min(-30).max(200),
  cpuThrottle: z.number().finite().min(0).max(100),
  gpuUtilization: z.number().finite().min(0).max(100),
  vramUtilization: z.number().finite().min(0).max(100).optional(),
  gpuMemoryOverflowGb: z.number().finite().min(0).max(1000).optional(),
  memoryUtilization: z.number().finite().min(0).max(100).optional(),
  memoryCommitChargeGb: z.number().finite().min(0).max(512).optional(),
  memoryCommitLimitGb: z.number().finite().min(0).max(512).optional(),
  memoryCommitPercent: z.number().finite().min(0).max(100_000).optional(),
  applicationLaunchBlocked: z.boolean().optional(),
  storageActivity: z.number().finite().min(0).max(100).optional(),
  storageFreeSpaceGb: z.number().finite().min(0).max(100_000).optional(),
  stabilityScore: z.number().finite().min(0).max(100).optional(),
  gpuPowerLimit: z.number().finite().min(0).max(100).optional(),
  gpuVrmTemperatureC: z.number().finite().min(0).max(200).optional(),
  gpuVrmPowerLimitPercent: z.number().finite().min(0).max(100).optional(),
  gpuVrmCoolingEfficiencyPercent: z.number().finite().min(0).max(100).optional(),
  gpuMemoryTemperatureC: z.number().finite().min(0).max(200).optional(),
  gpuMemoryRetryPercent: z.number().finite().min(0).max(100).optional(),
  gpuMemoryStallPercent: z.number().finite().min(0).max(100).optional(),
  gpuMemoryCoolingEfficiencyPercent: z.number().finite().min(0).max(100).optional(),
  systemPowerW: z.number().finite().min(0).max(10_000).optional(),
  powerHeadroomW: z.number().finite().min(-10_000).max(10_000).optional(),
  bootStatus: z.string().trim().min(1).max(80).optional(),
  batteryRuntimeMinutes: z.number().finite().min(0).max(100_000).optional(),
  batteryChargePercent: z.number().finite().min(0).max(100).optional(),
  batteryManagementCapacityPercent: z.number().finite().min(0).max(100).optional(),
  waterPumpRpm: z.number().finite().min(0).max(10_000).optional(),
  coolantFlowPercent: z.number().finite().min(0).max(100).optional(),
  adapterAvailablePowerW: z.number().finite().min(0).max(1000).optional(),
  dcInputAvailablePowerW: z.number().finite().min(0).max(1000).optional(),
  dcInputIntegrityPercent: z.number().finite().min(0).max(100).optional(),
  usbPdCableRatedPowerW: z.number().finite().min(0).max(240).optional(),
  usbPdNegotiatedPowerW: z.number().finite().min(0).max(240).optional(),
  portablePowerDemandW: z.number().finite().min(0).max(1000).optional(),
  portablePowerRatio: z.number().finite().min(0).max(1).optional(),
  portablePowerLimited: z.boolean().optional(),
  fanRpm: z.number().finite().min(0).max(10000).optional(),
  vrmTemperatureC: z.number().finite().min(0).max(200).optional(),
  vrmPowerLimitPercent: z.number().finite().min(0).max(100).optional(),
  cmosBatteryVoltageV: z.number().finite().min(0).max(3.5).optional(),
  firmwareSettingsRetained: z.boolean().optional(),
  networkLatencyMs: z.number().finite().min(0).max(100_000).optional(),
  packetLossPercent: z.number().finite().min(0).max(100).optional(),
  networkLinkSpeedMbps: z.number().finite().min(0).max(10_000).optional(),
  networkLinkErrorsPercent: z.number().finite().min(0).max(100).optional(),
  networkDriverCapacityPercent: z.number().finite().min(0).max(100).optional(),
  chipsetDriverCpuLimitPercent: z.number().finite().min(20).max(100).optional(),
  wifiSignalDbm: z.number().finite().min(-120).max(0).optional(),
  wifiNegotiatedSpeedMbps: z.number().finite().min(0).max(5000).optional(),
  storageLinkMaxReadMbps: z.number().finite().min(0).max(100_000).optional(),
  storageControllerTemperatureC: z.number().finite().min(0).max(200).optional(),
  storageThermalThrottlePercent: z.number().finite().min(0).max(100).optional(),
  storageHeatsinkEfficiencyPercent: z.number().finite().min(0).max(100).optional(),
  storageThermallyLimitedReadMbps: z.number().finite().min(0).max(100_000).optional(),
  storageMediaHealthPercent: z.number().finite().min(0).max(100).optional(),
  storageMediaRetryPercent: z.number().finite().min(0).max(75).optional(),
  storageMediaReadCapacityMbps: z.number().finite().min(0).max(100_000).optional(),
  gpuPcieLinkCapacityGbps: z.number().finite().min(0).max(512).optional(),
  gpuPcieTransferDemandGbps: z.number().finite().min(0).max(512).optional(),
  gpuPcieLinkUtilizationPercent: z.number().finite().min(0).max(100_000).optional(),
  gpuPcieGeneration: z.number().int().min(3).max(4).optional(),
  gpuPcieLaneCount: z.number().int().min(1).max(16).optional(),
  heatPipeTransferEfficiencyPercent: z.number().finite().min(0).max(100).optional(),
  memoryChannelCount: z.number().int().min(1).max(2).optional(),
  memoryBandwidthCapacityGbps: z.number().finite().min(0).max(1024).optional(),
  memoryBandwidthDemandGbps: z.number().finite().min(0).max(1024).optional(),
  memoryBandwidthUtilizationPercent: z.number().finite().min(0).max(100_000).optional(),
  heatsinkEfficiencyPercent: z.number().finite().min(0).max(100).optional(),
  intakeAirflowEfficiencyPercent: z.number().finite().min(0).max(100).optional(),
  usbStorageLinkMaxReadMbps: z.number().finite().min(0).max(100_000).optional(),
  sataStorageLinkMaxReadMbps: z.number().finite().min(0).max(100_000).optional(),
  storageDriverReadCapacityMbps: z.number().finite().min(0).max(100_000).optional(),
  storageDriverDmaEnabled: z.boolean().optional(),
  applicationWriteAllowed: z.boolean().optional(),
  gpuPowerConnectorIntegrityPercent: z.number().finite().min(0).max(100).optional(),
  cpuPowerConnectorIntegrityPercent: z.number().finite().min(0).max(100).optional(),
  atxMainPowerIntegrityPercent: z.number().finite().min(0).max(100).optional(),
  dnsResolutionMs: z.number().finite().min(0).max(100_000).optional(),
  networkServerReachable: z.boolean().optional(),
  networkPolicyAllowsGameService: z.boolean().optional(),
  osCpuPerformanceLimitPercent: z.number().finite().min(0).max(100).optional(),
  processAffinityAllowedLogicalProcessors: z.number().int().min(1).max(64).optional(),
  processAffinitySystemLogicalProcessors: z.number().int().min(1).max(64).optional(),
  processDeadlockDetected: z.boolean().optional(),
  blockedProcessCount: z.number().int().min(0).max(64).optional(),
  deadlockCycleLength: z.number().int().min(0).max(64).optional(),
  processStarvationDetected: z.boolean().optional(),
  processForegroundCpuSharePercent: z.number().finite().min(0).max(100).optional(),
  processSchedulerQueueDelayMs: z.number().finite().min(0).max(10_000).optional(),
  displayRefreshHz: z.number().finite().min(0).max(1000).optional(),
  displayCableMaxRefreshHz: z.number().finite().min(0).max(1000).optional(),
  displayDockMaxRefreshHz: z.number().finite().min(0).max(1000).optional(),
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
const replacementPlanSchema = z.object({
  category: z.enum(['cpu', 'memory', 'storage', 'psu', 'battery', 'adapter', 'batteryManagement', 'waterPump', 'miniPcFan']),
  optionPartIds: stablePartIds,
  compatiblePartIds: stablePartIds,
  rejectionReasons: z.record(z.string().regex(/^[a-z0-9][a-z0-9._-]{1,63}$/), z.string().trim().min(1).max(500)),
}).strict().superRefine((plan, context) => {
  const options = new Set(plan.optionPartIds);
  const compatible = new Set(plan.compatiblePartIds);
  if (options.size !== plan.optionPartIds.length) context.addIssue({ code: 'custom', path: ['optionPartIds'], message: 'replacement options must be unique' });
  if (compatible.size !== plan.compatiblePartIds.length) context.addIssue({ code: 'custom', path: ['compatiblePartIds'], message: 'compatible replacements must be unique' });
  for (const id of compatible) {
    if (!options.has(id)) context.addIssue({ code: 'custom', path: ['compatiblePartIds'], message: `compatible part ${id} is not an offered option` });
  }
  for (const id of options) {
    const hasReason = Object.hasOwn(plan.rejectionReasons, id);
    if (!compatible.has(id) && !hasReason) context.addIssue({ code: 'custom', path: ['rejectionReasons', id], message: `rejected part ${id} needs an explanation` });
    if (compatible.has(id) && hasReason) context.addIssue({ code: 'custom', path: ['rejectionReasons', id], message: `compatible part ${id} cannot also be rejected` });
  }
  for (const id of Object.keys(plan.rejectionReasons)) {
    if (!options.has(id)) context.addIssue({ code: 'custom', path: ['rejectionReasons', id], message: `rejection reason ${id} is not an offered option` });
  }
});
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
  replacementPlan: replacementPlanSchema.optional(),
  deviceFormFactor: z.enum(['desktop', 'laptop', 'mini-pc']).optional(),
  targetBatteryRuntimeMinutes: z.number().finite().min(1).max(600).optional(),
  targetNetworkLatencyMs: z.number().finite().min(1).max(10_000).optional(),
  targetPacketLossPercent: z.number().finite().min(0).max(100).optional(),
  maintenanceConsole: z.object({
    station: z.string().trim().min(1).max(120),
    evidence: z.array(z.string().trim().min(1).max(500)).min(1).max(12),
    actions: z.array(z.object({
      id: z.string().regex(/^[a-z0-9][a-z0-9._-]{1,63}$/),
      label: z.string().trim().min(1).max(120),
      detail: z.string().trim().min(1).max(500),
      correct: z.boolean(),
      feedback: z.string().trim().min(1).max(500),
    }).strict()).min(2).max(8),
  }).strict().optional(),
  repair: z.object({
    workflow: z.enum(['hardware-bench', 'system-console', 'in-place-service']).default('hardware-bench'),
    domain: z.enum(['hardware', 'software', 'firmware', 'configuration']).optional(),
    title: z.string().trim().min(1).max(160),
    detail: z.string().trim().min(1).max(500),
    time: z.string().trim().min(1).max(100),
    confirmation: z.string().trim().min(1).max(500),
    pendingStatus: z.string().trim().min(1).max(200),
    repairedStatus: z.string().trim().min(1).max(200),
    preRepairChecks: z.array(z.object({
      id: z.string().regex(/^[a-z0-9-]+$/).max(64),
      label: z.string().trim().min(1).max(240),
    }).strict()).min(1).max(8).optional(),
  }).strict(),
  completionMessage: z.string().trim().min(1).max(1000),
  hint: z.string().trim().min(1).max(1000),
}).strict().superRefine((gameCase, context) => {
  const preRepairChecks = gameCase.repair.preRepairChecks ?? [];
  if (new Set(preRepairChecks.map(({ id }) => id)).size !== preRepairChecks.length) {
    context.addIssue({ code: 'custom', path: ['repair', 'preRepairChecks'], message: 'pre-repair check IDs must be unique' });
  }
  if (gameCase.replacementPlan && gameCase.repair.workflow !== 'hardware-bench') {
    context.addIssue({ code: 'custom', path: ['repair', 'workflow'], message: 'replacement plans must use the hardware bench' });
  }
  if (gameCase.repair.domain === 'hardware' && !['hardware-bench', 'in-place-service'].includes(gameCase.repair.workflow)) {
    context.addIssue({ code: 'custom', path: ['repair', 'domain'], message: 'hardware repairs must use the hardware bench or in-place service' });
  }
  if (gameCase.repair.domain && gameCase.repair.domain !== 'hardware' && gameCase.repair.workflow !== 'system-console') {
    context.addIssue({ code: 'custom', path: ['repair', 'domain'], message: 'software, firmware, and configuration repairs must use the system console' });
  }
  const laptopOnlyChoices = gameCase.choices.some(({ id }) => ['battery', 'batteryManagement', 'adapter'].includes(id));
  if (laptopOnlyChoices && gameCase.deviceFormFactor !== 'laptop') {
    context.addIssue({ code: 'custom', path: ['deviceFormFactor'], message: 'battery and adapter diagnostics require a laptop form factor' });
  }
  if (gameCase.targetBatteryRuntimeMinutes !== undefined && gameCase.deviceFormFactor !== 'laptop') {
    context.addIssue({ code: 'custom', path: ['targetBatteryRuntimeMinutes'], message: 'battery runtime goals require a laptop form factor' });
  }
  if (gameCase.maintenanceConsole) {
    if (gameCase.repair.workflow !== 'system-console') {
      context.addIssue({ code: 'custom', path: ['maintenanceConsole'], message: 'maintenance console procedures require the system-console workflow' });
    }
    const actionIds = new Set();
    let correctActions = 0;
    for (const [index, action] of gameCase.maintenanceConsole.actions.entries()) {
      if (actionIds.has(action.id)) context.addIssue({ code: 'custom', path: ['maintenanceConsole', 'actions', index, 'id'], message: 'maintenance action IDs must be unique' });
      actionIds.add(action.id);
      if (action.correct) correctActions += 1;
    }
    if (correctActions !== 1) context.addIssue({ code: 'custom', path: ['maintenanceConsole', 'actions'], message: 'maintenance procedures must have exactly one correct action' });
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
  cases: z.array(clinicCaseSchema).min(1).max(500),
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
