import type { ComputerState } from './engine';
import { simulationFingerprint as simulationFingerprintV1 } from './fingerprint-v1.ts';

function canonicalJson(value: unknown): string {
  const sortObjectKeys = (_key: string, entry: unknown): unknown => {
    if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) return entry;
    const record = entry as Record<string, unknown>;
    return Object.fromEntries(Object.keys(record).sort().map((key) => [key, record[key]]));
  };
  return JSON.stringify(value, sortObjectKeys);
}

/** Compare serialized state fingerprints across JSON stores that reorder object keys. */
export function fingerprintStringsMatch(actual: string, expected: string): boolean {
  if (actual === expected) return true;
  if (actual.length > 200_000 || expected.length > 200_000) return false;
  try {
    return canonicalJson(JSON.parse(actual)) === canonicalJson(JSON.parse(expected));
  } catch {
    return false;
  }
}

export function simulationFingerprint(state: ComputerState): string {
  if (state.rulesVersion === 'pc-world-sim-1') return simulationFingerprintV1(state as Parameters<typeof simulationFingerprintV1>[0]);
  return JSON.stringify({
    rulesVersion: state.rulesVersion,
    seed: state.seed,
    tick: state.tick,
    elapsedMs: state.elapsedMs,
    activeWorld: state.activeWorld,
    workloadId: state.workloadId,
    components: state.components,
    profile: state.profile,
    variables: state.variables,
    metrics: Object.fromEntries(Object.entries(state.metrics).filter(([key]) => key !== 'gpuRenderFps')),
    ...(state.portablePower?.dcInputIntegrityPercent !== undefined || state.portablePower?.batteryMaxDischargeW !== undefined ? { portablePower: state.portablePower } : {}),
    activeSignals: state.activeSignals,
    events: state.events,
    thermalAssembly: state.thermalAssembly,
    heatPipe: state.heatPipe,
    fileSystem: state.fileSystem,
    storageLink: state.storageLink,
    usbStorageLink: state.usbStorageLink,
    sataStorageLink: state.sataStorageLink,
    storageControllerDriver: state.storageControllerDriver,
    ...(state.bootStorageDriver ? { bootStorageDriver: state.bootStorageDriver } : {}),
    storageThermal: state.storageThermal,
    gpuPowerConnector: state.gpuPowerConnector,
    cpuPowerConnector: state.cpuPowerConnector,
    atxMainPowerConnector: state.atxMainPowerConnector,
    memoryTrainingProfile: state.memoryTrainingProfile,
    graphicsRouting: state.graphicsRouting,
    ...(state.gameRuntimeProfile !== undefined ? { gameRuntimeProfile: state.gameRuntimeProfile } : {}),
    gpuPcieLink: state.gpuPcieLink,
    softwareService: state.softwareService,
    pagingFile: state.pagingFile,
    motherboardPower: state.motherboardPower,
    gpuVrmThermal: state.gpuVrmThermal,
    gpuMemoryThermal: state.gpuMemoryThermal,
    cmosBattery: state.cmosBattery,
    networkLink: state.networkLink,
    wifiLink: state.wifiLink,
    networkStack: state.networkStack,
    networkDriver: state.networkDriver,
    operatingSystemUpdate: state.operatingSystemUpdate,
    processAffinity: state.processAffinity,
    chipsetDriver: state.chipsetDriver,
    usbPeripheralDriver: state.usbPeripheralDriver,
    displayLink: state.displayLink,
    usbPdLink: state.usbPdLink,
  });
}
