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
  minVramGb: z.number().int().min(0).max(128),
  textureWorkingSetGb: z.number().finite().min(0.5).max(128),
  minStorageGb: z.number().int().min(1).max(100_000),
  minStorageReadMb: z.number().int().min(1).max(100_000),
  efficiencyReferencePowerW: z.number().int().min(50).max(3000),
  minimumPowerHeadroomRatio: z.number().finite().min(1).max(5),
  minimumCoolingHeadroomRatio: z.number().finite().min(1).max(5),
  scoreModelVersion: z.union([z.literal(1), z.literal(2)]).optional(),
  deviceFormFactor: z.enum(['desktop', 'laptop']).optional(),
  allowIntegratedGraphics: z.boolean().optional(),
  minimumIntegratedMemoryChannels: z.union([z.literal(1), z.literal(2)]).optional(),
  minimumMemoryBandwidthGBs: z.number().finite().min(1).max(1000).optional(),
  storageLinkModel: z.literal(1).optional(),
  targetBatteryRuntimeMinutes: z.number().int().min(1).max(1440).optional(),
  requiredComponentCategories: z.array(z.enum(['caseCooling', 'powerCabling', 'ssdCooling', 'monitor', 'videoCable', 'captureCard', 'secondaryStorage', 'networkAdapter', 'networkAntenna'])).max(9).optional(),
  minimumDisplayWidthPx: z.number().int().min(320).max(16_384).optional(),
  minimumDisplayHeightPx: z.number().int().min(240).max(16_384).optional(),
  minimumDisplayRefreshHz: z.number().int().min(24).max(1000).optional(),
  maximumCaseVolumeLiters: z.number().finite().min(1).max(200).optional(),
  minimumCaseAirflowCfm: z.number().finite().min(10).max(1000).optional(),
  minimumCaseAirflowHeadroomRatio: z.number().finite().min(1).max(5).optional(),
  minimumPowerCableIntegrityPercent: z.number().int().min(1).max(100).optional(),
  minimumDedicatedGpuCables: z.number().int().min(1).max(4).optional(),
  minimumStorageHeatsinkEfficiencyPercent: z.number().int().min(1).max(100).optional(),
  targetCpuLoadPercent: z.number().int().min(1).max(100).optional(),
  minimumVrmCoolingEfficiencyPercent: z.number().int().min(1).max(100).optional(),
  minimumGpuPcieLanesWithCaptureCard: z.union([z.literal(8), z.literal(16)]).optional(),
  minimumCaptureCardThroughputMbps: z.number().int().min(1).max(100_000).optional(),
  minimumSecondaryStorageReadMb: z.number().int().min(1).max(100_000).optional(),
  primarySataPort: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5), z.literal(6)]).optional(),
  primarySataPortOptions: z.array(z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5), z.literal(6)])).min(2).max(6).optional(),
  minimumNetworkThroughputMbps: z.number().int().min(1).max(100_000).optional(),
  maximumNetworkLatencyMs: z.number().int().min(1).max(100_000).optional(),
  workloadWeights: z.object({
    cpu: z.number().finite().min(0).max(1),
    gpu: z.number().finite().min(0).max(1),
    memory: z.number().finite().min(0).max(1),
    storage: z.number().finite().min(0).max(1),
  }).strict(),
}).strict().superRefine((challenge, context) => {
  if (challenge.storageLinkModel !== undefined && challenge.deviceFormFactor !== 'desktop') {
    context.addIssue({ code: 'custom', path: ['storageLinkModel'], message: 'storage link practice requires a desktop challenge' });
  }
  if (challenge.minimumMemoryBandwidthGBs !== undefined && challenge.deviceFormFactor !== 'desktop') {
    context.addIssue({ code: 'custom', path: ['minimumMemoryBandwidthGBs'], message: 'memory bandwidth targets require a desktop challenge' });
  }
  if (challenge.allowIntegratedGraphics) {
    if (challenge.deviceFormFactor !== 'desktop' || challenge.minVramGb !== 0 ||
        (challenge.requiredComponentCategories?.length ?? 0) > 0) {
      context.addIssue({ code: 'custom', path: ['allowIntegratedGraphics'], message: 'integrated graphics practice requires a desktop without optional components or dedicated VRAM targets' });
    }
  } else if (challenge.minVramGb < 1 || challenge.minimumIntegratedMemoryChannels !== undefined) {
    context.addIssue({ code: 'custom', path: ['minVramGb'], message: 'dedicated graphics requires a positive VRAM target; integrated channel targets require opt-in' });
  }
  const total = Object.values(challenge.workloadWeights).reduce((sum, weight) => sum + weight, 0);
  if (Math.abs(total - 1) > 0.001) {
    context.addIssue({ code: 'custom', path: ['workloadWeights'], message: 'workload weights must sum to 1' });
  }
  if (challenge.deviceFormFactor === 'laptop' && challenge.targetBatteryRuntimeMinutes === undefined) {
    context.addIssue({ code: 'custom', path: ['targetBatteryRuntimeMinutes'], message: 'laptop challenges require a target battery runtime' });
  }
  if (challenge.deviceFormFactor !== 'laptop' && challenge.targetBatteryRuntimeMinutes !== undefined) {
    context.addIssue({ code: 'custom', path: ['targetBatteryRuntimeMinutes'], message: 'battery runtime targets are only valid for laptop challenges' });
  }
  if (challenge.deviceFormFactor === 'laptop' && challenge.maximumCaseVolumeLiters !== undefined) {
    context.addIssue({ code: 'custom', path: ['maximumCaseVolumeLiters'], message: 'case volume targets are only valid for desktop challenges' });
  }
  const caseCoolingRequired = challenge.requiredComponentCategories?.includes('caseCooling') === true;
  const powerCablingRequired = challenge.requiredComponentCategories?.includes('powerCabling') === true;
  const ssdCoolingRequired = challenge.requiredComponentCategories?.includes('ssdCooling') === true;
  const monitorRequired = challenge.requiredComponentCategories?.includes('monitor') === true;
  const videoCableRequired = challenge.requiredComponentCategories?.includes('videoCable') === true;
  const captureCardRequired = challenge.requiredComponentCategories?.includes('captureCard') === true;
  const secondaryStorageRequired = challenge.requiredComponentCategories?.includes('secondaryStorage') === true;
  const networkAdapterRequired = challenge.requiredComponentCategories?.includes('networkAdapter') === true;
  const networkAntennaRequired = challenge.requiredComponentCategories?.includes('networkAntenna') === true;
  if ((caseCoolingRequired || powerCablingRequired || ssdCoolingRequired || monitorRequired || videoCableRequired || captureCardRequired || secondaryStorageRequired || networkAdapterRequired || networkAntennaRequired) && challenge.deviceFormFactor === 'laptop') {
    context.addIssue({ code: 'custom', path: ['requiredComponentCategories'], message: 'desktop cooling, power, display and video-cable selections are only valid for desktop challenges' });
  }
  if (caseCoolingRequired && (challenge.minimumCaseAirflowCfm === undefined || challenge.minimumCaseAirflowHeadroomRatio === undefined)) {
    context.addIssue({ code: 'custom', path: ['minimumCaseAirflowCfm'], message: 'case cooling challenges require airflow and headroom targets' });
  }
  if (!caseCoolingRequired && (challenge.minimumCaseAirflowCfm !== undefined || challenge.minimumCaseAirflowHeadroomRatio !== undefined)) {
    context.addIssue({ code: 'custom', path: ['requiredComponentCategories'], message: 'case airflow targets require the caseCooling selection' });
  }
  if (powerCablingRequired && (challenge.minimumPowerCableIntegrityPercent === undefined || challenge.minimumDedicatedGpuCables === undefined)) {
    context.addIssue({ code: 'custom', path: ['minimumPowerCableIntegrityPercent'], message: 'power-cabling challenges require contact-integrity and dedicated GPU cable targets' });
  }
  if (!powerCablingRequired && (challenge.minimumPowerCableIntegrityPercent !== undefined || challenge.minimumDedicatedGpuCables !== undefined)) {
    context.addIssue({ code: 'custom', path: ['requiredComponentCategories'], message: 'power-cable targets require the powerCabling selection' });
  }
  if (ssdCoolingRequired && challenge.minimumStorageHeatsinkEfficiencyPercent === undefined) {
    context.addIssue({ code: 'custom', path: ['minimumStorageHeatsinkEfficiencyPercent'], message: 'SSD-cooling challenges require a heatsink-efficiency target' });
  }
  if (!ssdCoolingRequired && challenge.minimumStorageHeatsinkEfficiencyPercent !== undefined) {
    context.addIssue({ code: 'custom', path: ['requiredComponentCategories'], message: 'SSD heatsink targets require the ssdCooling selection' });
  }
  if (captureCardRequired && (challenge.minimumGpuPcieLanesWithCaptureCard === undefined || challenge.minimumCaptureCardThroughputMbps === undefined)) {
    context.addIssue({ code: 'custom', path: ['minimumGpuPcieLanesWithCaptureCard'], message: 'capture-card challenges require GPU-lane and capture-throughput targets' });
  }
  if (!captureCardRequired && (challenge.minimumGpuPcieLanesWithCaptureCard !== undefined || challenge.minimumCaptureCardThroughputMbps !== undefined)) {
    context.addIssue({ code: 'custom', path: ['requiredComponentCategories'], message: 'PCIe topology targets require the captureCard selection' });
  }
  if (secondaryStorageRequired && (challenge.minimumSecondaryStorageReadMb === undefined || challenge.primarySataPort === undefined)) {
    context.addIssue({ code: 'custom', path: ['minimumSecondaryStorageReadMb'], message: 'secondary-storage topology challenges require a read target and primary SATA port' });
  }
  if (challenge.primarySataPortOptions !== undefined && (!secondaryStorageRequired || !challenge.primarySataPortOptions.includes(challenge.primarySataPort))) {
    context.addIssue({ code: 'custom', path: ['primarySataPortOptions'], message: 'SATA port choices require the secondary-storage challenge and must include its default port' });
  }
  if (challenge.primarySataPortOptions !== undefined && new Set(challenge.primarySataPortOptions).size !== challenge.primarySataPortOptions.length) {
    context.addIssue({ code: 'custom', path: ['primarySataPortOptions'], message: 'SATA port choices must be unique' });
  }
  if (!secondaryStorageRequired && (challenge.minimumSecondaryStorageReadMb !== undefined || challenge.primarySataPort !== undefined || challenge.primarySataPortOptions !== undefined)) {
    context.addIssue({ code: 'custom', path: ['requiredComponentCategories'], message: 'secondary-storage targets require the secondaryStorage selection' });
  }
  const hasNetworkTargets = challenge.minimumNetworkThroughputMbps !== undefined || challenge.maximumNetworkLatencyMs !== undefined;
  if (networkAdapterRequired !== networkAntennaRequired || (hasNetworkTargets && (!networkAdapterRequired || !networkAntennaRequired))) {
    context.addIssue({ code: 'custom', path: ['requiredComponentCategories'], message: 'network challenges require both networkAdapter and networkAntenna selections' });
  }
  if ((networkAdapterRequired || networkAntennaRequired) && (challenge.minimumNetworkThroughputMbps === undefined || challenge.maximumNetworkLatencyMs === undefined)) {
    context.addIssue({ code: 'custom', path: ['minimumNetworkThroughputMbps'], message: 'network challenges require throughput and latency targets' });
  }
  const hasVrmLoadTarget = challenge.targetCpuLoadPercent !== undefined || challenge.minimumVrmCoolingEfficiencyPercent !== undefined;
  if (hasVrmLoadTarget && (challenge.targetCpuLoadPercent === undefined || challenge.minimumVrmCoolingEfficiencyPercent === undefined || challenge.deviceFormFactor === 'laptop')) {
    context.addIssue({ code: 'custom', path: ['targetCpuLoadPercent'], message: 'VRM sustained-load challenges require both desktop CPU-load and VRM cooling targets' });
  }
  const hasDisplayTarget = challenge.minimumDisplayWidthPx !== undefined || challenge.minimumDisplayHeightPx !== undefined || challenge.minimumDisplayRefreshHz !== undefined;
  if (monitorRequired !== videoCableRequired || (hasDisplayTarget && (!monitorRequired || !videoCableRequired))) {
    context.addIssue({ code: 'custom', path: ['requiredComponentCategories'], message: 'display challenges require both monitor and videoCable selections' });
  }
  if ((monitorRequired || videoCableRequired) &&
      (challenge.minimumDisplayWidthPx === undefined || challenge.minimumDisplayHeightPx === undefined || challenge.minimumDisplayRefreshHz === undefined)) {
    context.addIssue({ code: 'custom', path: ['minimumDisplayRefreshHz'], message: 'display challenges require resolution and refresh-rate targets' });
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
