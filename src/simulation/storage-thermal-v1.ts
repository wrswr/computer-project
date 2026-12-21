export type StorageThermalResult = {
  loadRatio: number;
  controllerTemperatureC: number;
  throttlePercent: number;
  thermallyLimitedReadMbps: number;
};

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

/** Shared deterministic teaching equation used by simulation and build challenges. */
export function simulateStorageThermals(
  storageReadCapacityMbps: number,
  storageDemandMbps: number,
  heatsinkEfficiencyPercent: number,
): StorageThermalResult {
  const loadRatio = clamp(storageDemandMbps / Math.max(storageReadCapacityMbps, 1), 0, 1.5);
  const controllerTemperatureC = clamp(
    34 + loadRatio * 45 + (100 - heatsinkEfficiencyPercent) * 0.48,
    25,
    120,
  );
  const throttlePercent = clamp((controllerTemperatureC - 75) * 2.4, 0, 85);
  return {
    loadRatio,
    controllerTemperatureC,
    throttlePercent,
    thermallyLimitedReadMbps: storageReadCapacityMbps * (1 - throttlePercent / 100),
  };
}
