import type { ClinicComponentId, GameCase, PartReading } from '../game/types';
import { getBuildHardwarePart, getHardwarePart } from '../content/hardware';
import {
  configureComputerState,
  createComputerState,
  type ComputerState,
  type SimulationSetup,
  type WorkloadId,
} from './engine';

type ClinicScenario = {
  workload: WorkloadId;
  initial: SimulationSetup;
  repair: SimulationSetup;
};

const scenarios: Record<string, ClinicScenario> = {
  'PC-014': {
    workload: 'game-1080p',
    initial: { componentHealth: { cooling: 25 } },
    repair: { componentHealth: { cooling: 100 } },
  },
  'PC-021': {
    workload: 'game-1080p',
    initial: { profile: { gpuCapacity: 45 }, variables: { resolutionScale: 1.2 } },
    repair: { variables: { resolutionScale: 0.72 } },
  },
  'PC-032': {
    workload: 'game-1080p',
    initial: { profile: { cpuCapacity: 35 } },
    repair: { profile: { cpuCapacity: 100 } },
  },
  'PC-044': {
    workload: 'game-1080p',
    initial: { profile: { memoryCapacityGb: 8 }, variables: { workingSetGb: 14 } },
    repair: { profile: { memoryCapacityGb: 24 } },
  },
  'PC-057': {
    workload: 'game-1080p',
    initial: { profile: { storageReadMbps: 70 } },
    repair: { profile: { storageReadMbps: 520 } },
  },
  'PC-066': {
    workload: 'game-1080p',
    initial: { profile: { psuCapacityW: 230 } },
    repair: { profile: { psuCapacityW: 650 } },
  },
  'PC-078': {
    workload: 'boot-check',
    initial: { componentHealth: { firmware: 10 } },
    repair: { componentHealth: { firmware: 100 } },
  },
  'PC-083': {
    workload: 'game-1080p',
    initial: { componentHealth: { case: 40 } },
    repair: { componentHealth: { case: 100 } },
  },
  'PC-088': {
    workload: 'game-1080p',
    initial: { variables: { workingSetGb: 18, storageFreeSpaceGb: 1 } },
    repair: { variables: { storageFreeSpaceGb: 24 } },
  },
  'PC-089': {
    workload: 'game-1080p',
    initial: { variables: { textureWorkingSetGb: 14 } },
    repair: { variables: { textureWorkingSetGb: 7.5 } },
  },
  'PC-091': {
    workload: 'game-1080p',
    initial: { profile: { cpuCapacity: 25, gpuCapacity: 120 } },
    repair: { profile: { cpuCapacity: 75 } },
  },
  'PC-101': {
    workload: 'game-1080p',
    initial: { profile: { memoryCapacityGb: 4 }, variables: { workingSetGb: 16, storageFreeSpaceGb: 1 } },
    repair: { profile: { memoryCapacityGb: 24 }, variables: { storageFreeSpaceGb: 160 } },
  },
  'PC-102': {
    workload: 'game-1080p',
    initial: { componentHealth: { cooling: 18 }, profile: { psuCapacityW: 250 } },
    repair: { componentHealth: { cooling: 100 }, profile: { psuCapacityW: 750 } },
  },
  'PC-103': {
    workload: 'game-1080p',
    initial: { profile: { cpuCapacity: 25, gpuCapacity: 120 }, variables: { textureWorkingSetGb: 14 } },
    repair: { profile: { cpuCapacity: 75 }, variables: { textureWorkingSetGb: 7.5 } },
  },
  'PC-104': {
    workload: 'game-1080p',
    initial: {
      componentHealth: { battery: 20 },
      portablePower: { mode: 'battery', batteryCapacityWh: 60, batteryChargePercent: 100, adapterRatedW: 180, batteryMaxDischargeW: 24, platformDemandW: 120, minimumRuntimeMinutes: 25 },
    },
    repair: {
      componentHealth: { battery: 100 },
      portablePower: { mode: 'battery', batteryCapacityWh: 60, batteryChargePercent: 100, adapterRatedW: 180, batteryMaxDischargeW: 120, platformDemandW: 120, minimumRuntimeMinutes: 25 },
    },
  },
  'PC-105': {
    workload: 'game-1080p',
    initial: {
      componentHealth: { battery: 100, adapter: 100 },
      portablePower: { mode: 'adapter', batteryCapacityWh: 60, batteryChargePercent: 0, adapterRatedW: 65, platformDemandW: 160 },
    },
    repair: {
      componentHealth: { battery: 100, adapter: 100 },
      portablePower: { mode: 'adapter', batteryCapacityWh: 60, batteryChargePercent: 0, adapterRatedW: 180, platformDemandW: 160 },
    },
  },
  'PC-106': {
    workload: 'game-1080p',
    initial: { componentHealth: { driver: 45 } },
    repair: { componentHealth: { driver: 100 } },
  },
  'PC-107': {
    workload: 'boot-check',
    initial: { componentHealth: { operatingSystem: 10 } },
    repair: { componentHealth: { operatingSystem: 100 } },
  },
  'PC-108': {
    workload: 'game-1080p',
    initial: { thermalAssembly: { fanHealth: 20, interfaceEfficiency: 100, heatsinkEfficiency: 100 } },
    repair: { thermalAssembly: { fanHealth: 100, interfaceEfficiency: 100, heatsinkEfficiency: 100 } },
  },
  'PC-109': {
    workload: 'game-1080p',
    initial: { variables: { storageFreeSpaceGb: 120 }, fileSystem: { mountMode: 'read-only' } },
    repair: { variables: { storageFreeSpaceGb: 120 }, fileSystem: { mountMode: 'read-write' } },
  },
  'PC-110': {
    workload: 'game-1080p',
    initial: { softwareService: { status: 'running', cpuDemand: 20, memoryFootprintGb: 6 } },
    repair: { softwareService: { status: 'disabled', cpuDemand: 20, memoryFootprintGb: 6 } },
  },
  'PC-111': {
    workload: 'game-1080p',
    initial: { thermalAssembly: { fanHealth: 100, interfaceEfficiency: 22, heatsinkEfficiency: 100 } },
    repair: { thermalAssembly: { fanHealth: 100, interfaceEfficiency: 100, heatsinkEfficiency: 100 } },
  },
  'PC-112': {
    workload: 'game-1080p',
    initial: { motherboardPower: { vrmCoolingEfficiency: 20 } },
    repair: { motherboardPower: { vrmCoolingEfficiency: 100 } },
  },
  'PC-113': {
    workload: 'boot-check',
    initial: { cmosBattery: { healthPercent: 42, bootOrderConfigured: true } },
    repair: { cmosBattery: { healthPercent: 100, bootOrderConfigured: true } },
  },
  'PC-114': {
    workload: 'network-lab',
    initial: { componentHealth: { network: 100 }, networkLink: { cableIntegrityPercent: 35, negotiatedSpeedMbps: 100 } },
    repair: { componentHealth: { network: 100 }, networkLink: { cableIntegrityPercent: 100, negotiatedSpeedMbps: 1000 } },
  },
  'PC-115': {
    workload: 'game-1080p',
    initial: { componentHealth: { display: 100 }, displayLink: { cableMaxRefreshHz: 60 } },
    repair: { componentHealth: { display: 100 }, displayLink: { cableMaxRefreshHz: 144 } },
  },
  'PC-137': {
    workload: 'game-1080p',
    initial: { profile: { displayRefreshHz: 144 }, componentHealth: { display: 100 }, displayLink: { cableMaxRefreshHz: 144, dockMaxRefreshHz: 60 } },
    repair: { profile: { displayRefreshHz: 144 }, componentHealth: { display: 100 }, displayLink: { cableMaxRefreshHz: 144, dockMaxRefreshHz: 144 } },
  },
  'PC-138': {
    workload: 'game-1080p',
    initial: { profile: { displayRefreshHz: 144 }, componentHealth: { display: 100 }, displayLink: { cableMaxRefreshHz: 60 } },
    repair: { profile: { displayRefreshHz: 144 }, componentHealth: { display: 100 }, displayLink: { cableMaxRefreshHz: 144 } },
  },
  'PC-139': {
    workload: 'game-1080p',
    initial: { profile: { displayRefreshHz: 144 }, componentHealth: { display: 40 }, displayLink: { cableMaxRefreshHz: 144 } },
    repair: { profile: { displayRefreshHz: 144 }, componentHealth: { display: 100 }, displayLink: { cableMaxRefreshHz: 144 } },
  },
  'PC-140': {
    workload: 'creator-4k',
    initial: { profile: { cpuCapacity: 110, memoryCapacityGb: 32, storageReadMbps: 900 }, componentHealth: { storage: 100 }, storageLink: { laneCount: 4 }, storageThermal: { heatsinkEfficiencyPercent: 20 } },
    repair: { profile: { cpuCapacity: 110, memoryCapacityGb: 32, storageReadMbps: 900 }, componentHealth: { storage: 100 }, storageLink: { laneCount: 4 }, storageThermal: { heatsinkEfficiencyPercent: 100 } },
  },
  'PC-141': {
    workload: 'game-1080p',
    initial: {
      profile: { cpuCapacity: 145, gpuCapacity: 170, memoryCapacityGb: 32 },
      componentHealth: { cpu: 100, gpu: 100, driver: 100, operatingSystem: 100, cooling: 100, motherboard: 100 },
      processAffinity: { systemLogicalProcessors: 16, allowedLogicalProcessors: 2 },
    },
    repair: {
      profile: { cpuCapacity: 145, gpuCapacity: 170, memoryCapacityGb: 32 },
      componentHealth: { cpu: 100, gpu: 100, driver: 100, operatingSystem: 100, cooling: 100, motherboard: 100 },
      processAffinity: { systemLogicalProcessors: 16, allowedLogicalProcessors: 16 },
    },
  },
  'PC-142': {
    workload: 'game-1080p',
    initial: {
      profile: { cpuCapacity: 118, gpuCapacity: 100, memoryCapacityGb: 32, coolingCapacityW: 210 },
      componentHealth: { cpu: 100, gpu: 100, driver: 100, cooling: 100, motherboard: 100, psu: 100, case: 100 },
      gpuVrmThermal: { coolingEfficiencyPercent: 20 },
    },
    repair: {
      profile: { cpuCapacity: 118, gpuCapacity: 100, memoryCapacityGb: 32, coolingCapacityW: 210 },
      componentHealth: { cpu: 100, gpu: 100, driver: 100, cooling: 100, motherboard: 100, psu: 100, case: 100 },
      gpuVrmThermal: { coolingEfficiencyPercent: 100 },
    },
  },
  'PC-143': {
    workload: 'game-1080p',
    initial: {
      profile: { cpuCapacity: 130, gpuCapacity: 95, vramCapacityGb: 12, memoryCapacityGb: 64, coolingCapacityW: 220 },
      variables: { textureWorkingSetGb: 11.5, workingSetGb: 12 },
      componentHealth: { cpu: 100, gpu: 100, memory: 100, driver: 100, cooling: 100, motherboard: 100, psu: 100, case: 100 },
      gpuMemoryThermal: { coolingEfficiencyPercent: 15 },
    },
    repair: {
      profile: { cpuCapacity: 130, gpuCapacity: 95, vramCapacityGb: 12, memoryCapacityGb: 64, coolingCapacityW: 220 },
      variables: { textureWorkingSetGb: 11.5, workingSetGb: 12 },
      componentHealth: { cpu: 100, gpu: 100, memory: 100, driver: 100, cooling: 100, motherboard: 100, psu: 100, case: 100 },
      gpuMemoryThermal: { coolingEfficiencyPercent: 100 },
    },
  },
  'PC-144': {
    workload: 'game-1080p',
    initial: {
      profile: { cpuCapacity: 100, gpuCapacity: 165, memoryCapacityGb: 32 },
      componentHealth: { cpu: 100, gpu: 100, driver: 100, motherboard: 100, cooling: 100, operatingSystem: 100 },
      chipsetDriver: { profile: 'compatibility-fallback', cpuCapacityLimitPercent: 45 },
    },
    repair: {
      profile: { cpuCapacity: 100, gpuCapacity: 165, memoryCapacityGb: 32 },
      componentHealth: { cpu: 100, gpu: 100, driver: 100, motherboard: 100, cooling: 100, operatingSystem: 100 },
      chipsetDriver: { profile: 'oem-balanced', cpuCapacityLimitPercent: 100 },
    },
  },
  'PC-145': {
    workload: 'game-1080p',
    initial: {
      profile: { cpuCapacity: 130, gpuCapacity: 165, memoryCapacityGb: 32, psuCapacityW: 850 },
      componentHealth: { cpu: 100, gpu: 100, psu: 100, motherboard: 100, cooling: 100 },
      cpuPowerConnector: { integrityPercent: 42 },
    },
    repair: {
      profile: { cpuCapacity: 130, gpuCapacity: 165, memoryCapacityGb: 32, psuCapacityW: 850 },
      componentHealth: { cpu: 100, gpu: 100, psu: 100, motherboard: 100, cooling: 100 },
      cpuPowerConnector: { integrityPercent: 100 },
    },
  },
  'PC-146': {
    workload: 'boot-check',
    initial: {
      componentHealth: { motherboard: 100, psu: 100, cpu: 100, memory: 100, firmware: 100, storage: 100, operatingSystem: 100, driver: 100 },
      atxMainPowerConnector: { integrityPercent: 35 },
    },
    repair: {
      componentHealth: { motherboard: 100, psu: 100, cpu: 100, memory: 100, firmware: 100, storage: 100, operatingSystem: 100, driver: 100 },
      atxMainPowerConnector: { integrityPercent: 100 },
    },
  },
  'PC-147': {
    workload: 'boot-check',
    initial: {
      componentHealth: { motherboard: 100, psu: 100, cpu: 100, memory: 100, firmware: 100, storage: 100, operatingSystem: 100, driver: 100 },
      memoryTrainingProfile: { profile: 'unstable-xmp-expo' },
    },
    repair: {
      componentHealth: { motherboard: 100, psu: 100, cpu: 100, memory: 100, firmware: 100, storage: 100, operatingSystem: 100, driver: 100 },
      memoryTrainingProfile: { profile: 'safe-default' },
    },
  },
  'PC-148': {
    workload: 'game-1080p',
    initial: {
      profile: { cpuCapacity: 145, gpuCapacity: 165, memoryCapacityGb: 32, vramCapacityGb: 12, psuCapacityW: 850 },
      componentHealth: { operatingSystem: 100, driver: 100, cpu: 100, gpu: 100, memory: 100, cooling: 100, motherboard: 100, display: 100 },
      graphicsRouting: { profile: 'power-saving-integrated' },
    },
    repair: {
      profile: { cpuCapacity: 145, gpuCapacity: 165, memoryCapacityGb: 32, vramCapacityGb: 12, psuCapacityW: 850 },
      componentHealth: { operatingSystem: 100, driver: 100, cpu: 100, gpu: 100, memory: 100, cooling: 100, motherboard: 100, display: 100 },
      graphicsRouting: { profile: 'high-performance-discrete' },
    },
  },
  'PC-151': {
    workload: 'game-1080p',
    initial: {
      profile: { cpuCapacity: 100, gpuCapacity: 165, memoryCapacityGb: 32, coolingCapacityW: 100 },
      componentHealth: { firmware: 100, cpu: 100, gpu: 100, memory: 100, cooling: 100, case: 100, motherboard: 100 },
      thermalAssembly: { fanHealth: 100, interfaceEfficiency: 100, heatsinkEfficiency: 100 },
      variables: { fanCurve: 0 },
    },
    repair: {
      profile: { cpuCapacity: 100, gpuCapacity: 165, memoryCapacityGb: 32, coolingCapacityW: 100 },
      componentHealth: { firmware: 100, cpu: 100, gpu: 100, memory: 100, cooling: 100, case: 100, motherboard: 100 },
      thermalAssembly: { fanHealth: 100, interfaceEfficiency: 100, heatsinkEfficiency: 100 },
      variables: { fanCurve: 78 },
    },
  },
  'PC-152': {
    workload: 'game-1080p',
    initial: { componentHealth: { case: 45 } },
    repair: { componentHealth: { case: 100 } },
  },
  'PC-153': {
    workload: 'game-1080p',
    initial: { softwareService: { status: 'running', cpuDemand: 24, memoryFootprintGb: 2 } },
    repair: { softwareService: { status: 'disabled', cpuDemand: 24, memoryFootprintGb: 2 } },
  },
  'PC-154': {
    workload: 'game-1080p',
    initial: {
      profile: { cpuCapacity: 145, gpuCapacity: 165, vramCapacityGb: 12, memoryCapacityGb: 32, psuCapacityW: 850 },
      componentHealth: { operatingSystem: 100, memory: 100, storage: 100, cpu: 100, gpu: 100, driver: 100 },
      pagingFile: { mode: 'custom', capacityGb: 0.5, commitChargeGb: 38 },
    },
    repair: {
      profile: { cpuCapacity: 145, gpuCapacity: 165, vramCapacityGb: 12, memoryCapacityGb: 32, psuCapacityW: 850 },
      componentHealth: { operatingSystem: 100, memory: 100, storage: 100, cpu: 100, gpu: 100, driver: 100 },
      pagingFile: { mode: 'system-managed', capacityGb: 16, commitChargeGb: 38 },
    },
  },
  'PC-155': {
    workload: 'game-1080p',
    initial: {
      profile: { cpuCapacity: 145, gpuCapacity: 170, memoryCapacityGb: 32 },
      componentHealth: { operatingSystem: 100, cpu: 100, gpu: 100, memory: 100, driver: 100 },
      processWaitGraph: { cycleDetected: true, blockedProcessCount: 2, cycleLength: 2 },
    },
    repair: {
      profile: { cpuCapacity: 145, gpuCapacity: 170, memoryCapacityGb: 32 },
      componentHealth: { operatingSystem: 100, cpu: 100, gpu: 100, memory: 100, driver: 100 },
      processWaitGraph: { cycleDetected: false, blockedProcessCount: 0, cycleLength: 0 },
    },
  },
  'PC-156': {
    workload: 'game-1080p',
    initial: {
      profile: { cpuCapacity: 145, gpuCapacity: 170, memoryCapacityGb: 32 },
      componentHealth: { operatingSystem: 100, cpu: 100, gpu: 100, memory: 100, driver: 100 },
      processScheduler: { backgroundPriority: 'high' },
    },
    repair: {
      profile: { cpuCapacity: 145, gpuCapacity: 170, memoryCapacityGb: 32 },
      componentHealth: { operatingSystem: 100, cpu: 100, gpu: 100, memory: 100, driver: 100 },
      processScheduler: { backgroundPriority: 'normal' },
    },
  },
  'PC-116': {
    workload: 'network-lab',
    initial: { componentHealth: { network: 100 }, wifiLink: { antennaIntegrityPercent: 30 } },
    repair: { componentHealth: { network: 100 }, wifiLink: { antennaIntegrityPercent: 100 } },
  },
  'PC-117': {
    workload: 'creator-4k',
    initial: { profile: { cpuCapacity: 110, memoryCapacityGb: 32, storageReadMbps: 1600 }, componentHealth: { storage: 100 }, storageLink: { laneCount: 1 } },
    repair: { profile: { cpuCapacity: 110, memoryCapacityGb: 32, storageReadMbps: 1600 }, componentHealth: { storage: 100 }, storageLink: { laneCount: 4 } },
  },
  'PC-118': {
    workload: 'network-lab',
    initial: { componentHealth: { network: 100, driver: 100, operatingSystem: 100 }, networkLink: { cableIntegrityPercent: 100, negotiatedSpeedMbps: 1000 }, networkStack: { resolverConfigured: false } },
    repair: { componentHealth: { network: 100, driver: 100, operatingSystem: 100 }, networkLink: { cableIntegrityPercent: 100, negotiatedSpeedMbps: 1000 }, networkStack: { resolverConfigured: true } },
  },
  'PC-119': {
    workload: 'game-1080p',
    initial: { componentHealth: { operatingSystem: 100, cpu: 100, cooling: 100, motherboard: 100, driver: 100 }, operatingSystemUpdate: { status: 'regressed', cpuPerformanceLimitPercent: 45 } },
    repair: { componentHealth: { operatingSystem: 100, cpu: 100, cooling: 100, motherboard: 100, driver: 100 }, operatingSystemUpdate: { status: 'rolled-back', cpuPerformanceLimitPercent: 100 } },
  },
  'PC-120': {
    workload: 'game-1080p',
    initial: { profile: { cpuCapacity: 110, memoryCapacityGb: 32, storageReadMbps: 1600 }, componentHealth: { storage: 100 }, usbStorageLink: { negotiatedReadMbps: 35 } },
    repair: { profile: { cpuCapacity: 110, memoryCapacityGb: 32, storageReadMbps: 1600 }, componentHealth: { storage: 100 }, usbStorageLink: { negotiatedReadMbps: 1200 } },
  },
  'PC-121': {
    workload: 'network-lab',
    initial: { componentHealth: { network: 100, driver: 100, operatingSystem: 100 }, networkLink: { cableIntegrityPercent: 100, negotiatedSpeedMbps: 1000 }, networkStack: { resolverConfigured: true, gameServiceAllowed: false } },
    repair: { componentHealth: { network: 100, driver: 100, operatingSystem: 100 }, networkLink: { cableIntegrityPercent: 100, negotiatedSpeedMbps: 1000 }, networkStack: { resolverConfigured: true, gameServiceAllowed: true } },
  },
  'PC-122': {
    workload: 'game-1080p',
    initial: { profile: { cpuCapacity: 145, gpuCapacity: 170, memoryCapacityGb: 32 }, componentHealth: { battery: 100, adapter: 100, cpu: 100, gpu: 100 }, portablePower: { mode: 'adapter', batteryCapacityWh: 70, batteryChargePercent: 100, adapterRatedW: 240, platformDemandW: 250, dcInputIntegrityPercent: 10 } },
    repair: { profile: { cpuCapacity: 145, gpuCapacity: 170, memoryCapacityGb: 32 }, componentHealth: { battery: 100, adapter: 100, cpu: 100, gpu: 100 }, portablePower: { mode: 'adapter', batteryCapacityWh: 70, batteryChargePercent: 100, adapterRatedW: 240, platformDemandW: 250, dcInputIntegrityPercent: 100 } },
  },
  'PC-123': {
    workload: 'game-1080p',
    initial: { profile: { cpuCapacity: 130, gpuCapacity: 165, memoryCapacityGb: 32, storageReadMbps: 550 }, componentHealth: { storage: 100 }, sataStorageLink: { negotiatedReadMbps: 150 } },
    repair: { profile: { cpuCapacity: 130, gpuCapacity: 165, memoryCapacityGb: 32, storageReadMbps: 550 }, componentHealth: { storage: 100 }, sataStorageLink: { negotiatedReadMbps: 550 } },
  },
  'PC-124': {
    workload: 'game-1080p',
    initial: { profile: { cpuCapacity: 130, gpuCapacity: 165, memoryCapacityGb: 32, storageReadMbps: 550 }, componentHealth: { storage: 100, driver: 100, motherboard: 100 }, sataStorageLink: { negotiatedReadMbps: 550 }, storageControllerDriver: { transferMode: 'pio-fallback' } },
    repair: { profile: { cpuCapacity: 130, gpuCapacity: 165, memoryCapacityGb: 32, storageReadMbps: 550 }, componentHealth: { storage: 100, driver: 100, motherboard: 100 }, sataStorageLink: { negotiatedReadMbps: 550 }, storageControllerDriver: { transferMode: 'dma-enabled' } },
  },
  'PC-125': {
    workload: 'game-1080p',
    initial: { profile: { cpuCapacity: 130, gpuCapacity: 165, memoryCapacityGb: 32, psuCapacityW: 850 }, componentHealth: { gpu: 100, psu: 100, driver: 100, motherboard: 100 }, gpuPowerConnector: { integrityPercent: 35 } },
    repair: { profile: { cpuCapacity: 130, gpuCapacity: 165, memoryCapacityGb: 32, psuCapacityW: 850 }, componentHealth: { gpu: 100, psu: 100, driver: 100, motherboard: 100 }, gpuPowerConnector: { integrityPercent: 100 } },
  },
  'PC-126': {
    workload: 'network-lab',
    initial: { componentHealth: { network: 100, driver: 100, operatingSystem: 100 }, networkLink: { cableIntegrityPercent: 100, negotiatedSpeedMbps: 1000 }, networkStack: { resolverConfigured: true, gameServiceAllowed: true }, networkDriver: { profile: 'legacy-polling' } },
    repair: { componentHealth: { network: 100, driver: 100, operatingSystem: 100 }, networkLink: { cableIntegrityPercent: 100, negotiatedSpeedMbps: 1000 }, networkStack: { resolverConfigured: true, gameServiceAllowed: true }, networkDriver: { profile: 'native-offload' } },
  },
  'PC-127': {
    workload: 'network-lab',
    initial: { componentHealth: { network: 35, driver: 100, operatingSystem: 100 }, networkLink: { cableIntegrityPercent: 100, negotiatedSpeedMbps: 1000 }, networkStack: { resolverConfigured: true, gameServiceAllowed: true }, networkDriver: { profile: 'native-offload' } },
    repair: { componentHealth: { network: 100, driver: 100, operatingSystem: 100 }, networkLink: { cableIntegrityPercent: 100, negotiatedSpeedMbps: 1000 }, networkStack: { resolverConfigured: true, gameServiceAllowed: true }, networkDriver: { profile: 'native-offload' } },
  },
  'PC-128': {
    workload: 'game-1080p',
    initial: {
      profile: { cpuCapacity: 145, gpuCapacity: 170, memoryCapacityGb: 32 },
      componentHealth: { battery: 100, adapter: 100, usbPdController: 35, cpu: 100, gpu: 100, driver: 100 },
      portablePower: { mode: 'adapter', batteryCapacityWh: 70, batteryChargePercent: 0, adapterRatedW: 100, platformDemandW: 100, dcInputIntegrityPercent: 100 },
      usbPdLink: { sourcePowerW: 100, cableRatedPowerW: 100, negotiatedPowerW: 15 },
    },
    repair: {
      profile: { cpuCapacity: 145, gpuCapacity: 170, memoryCapacityGb: 32 },
      componentHealth: { battery: 100, adapter: 100, usbPdController: 100, cpu: 100, gpu: 100, driver: 100 },
      portablePower: { mode: 'adapter', batteryCapacityWh: 70, batteryChargePercent: 0, adapterRatedW: 100, platformDemandW: 100, dcInputIntegrityPercent: 100 },
      usbPdLink: { sourcePowerW: 100, cableRatedPowerW: 100, negotiatedPowerW: 100 },
    },
  },
  'PC-129': {
    workload: 'game-1080p',
    initial: { variables: { storageFreeSpaceGb: 120 }, fileSystem: { mountMode: 'read-write', applicationWriteAllowed: false } },
    repair: { variables: { storageFreeSpaceGb: 120 }, fileSystem: { mountMode: 'read-write', applicationWriteAllowed: true } },
  },
  'PC-130': {
    workload: 'game-1080p',
    initial: {
      profile: { cpuCapacity: 145, gpuCapacity: 170, memoryCapacityGb: 32 },
      componentHealth: { battery: 100, batteryManagement: 25, adapter: 100, cpu: 100, gpu: 100, driver: 100 },
      portablePower: { mode: 'battery', batteryCapacityWh: 70, batteryChargePercent: 100, batteryMaxDischargeW: 120, adapterRatedW: 180, platformDemandW: 120, minimumRuntimeMinutes: 25 },
    },
    repair: {
      profile: { cpuCapacity: 145, gpuCapacity: 170, memoryCapacityGb: 32 },
      componentHealth: { battery: 100, batteryManagement: 100, adapter: 100, cpu: 100, gpu: 100, driver: 100 },
      portablePower: { mode: 'battery', batteryCapacityWh: 70, batteryChargePercent: 100, batteryMaxDischargeW: 120, adapterRatedW: 180, platformDemandW: 120, minimumRuntimeMinutes: 25 },
    },
  },
  'PC-131': {
    workload: 'game-1080p',
    initial: {
      profile: { cpuCapacity: 118, gpuCapacity: 132, memoryCapacityGb: 32, coolingCapacityW: 210 },
      componentHealth: { cooling: 100, cpu: 100, gpu: 100, case: 100 },
      thermalAssembly: { fanHealth: 100, interfaceEfficiency: 100, heatsinkEfficiency: 100, pumpHealth: 18 },
    },
    repair: {
      profile: { cpuCapacity: 118, gpuCapacity: 132, memoryCapacityGb: 32, coolingCapacityW: 210 },
      componentHealth: { cooling: 100, cpu: 100, gpu: 100, case: 100 },
      thermalAssembly: { fanHealth: 100, interfaceEfficiency: 100, heatsinkEfficiency: 100, pumpHealth: 100 },
    },
  },
  'PC-132': {
    workload: 'game-1080p',
    initial: {
      profile: { cpuCapacity: 118, gpuCapacity: 132, memoryCapacityGb: 32, coolingCapacityW: 210 },
      componentHealth: { cooling: 100, cpu: 100, gpu: 100, driver: 100, motherboard: 100, case: 100 },
      gpuPcieLink: { generation: 3, laneCount: 4, transferDemandGbps: 12 },
    },
    repair: {
      profile: { cpuCapacity: 118, gpuCapacity: 132, memoryCapacityGb: 32, coolingCapacityW: 210 },
      componentHealth: { cooling: 100, cpu: 100, gpu: 100, driver: 100, motherboard: 100, case: 100 },
      gpuPcieLink: { generation: 4, laneCount: 16, transferDemandGbps: 12 },
    },
  },
  'PC-133': {
    workload: 'game-1080p',
    initial: {
      profile: { cpuCapacity: 118, gpuCapacity: 132, memoryCapacityGb: 32, coolingCapacityW: 210 },
      componentHealth: { cooling: 100, cpu: 100, gpu: 100, driver: 100, case: 100 },
      thermalAssembly: { fanHealth: 100, interfaceEfficiency: 100, heatsinkEfficiency: 100 },
      heatPipe: { efficiencyPercent: 15 },
    },
    repair: {
      profile: { cpuCapacity: 118, gpuCapacity: 132, memoryCapacityGb: 32, coolingCapacityW: 210 },
      componentHealth: { cooling: 100, cpu: 100, gpu: 100, driver: 100, case: 100 },
      thermalAssembly: { fanHealth: 100, interfaceEfficiency: 100, heatsinkEfficiency: 100 },
      heatPipe: { efficiencyPercent: 100 },
    },
  },
  'PC-134': {
    workload: 'game-1080p',
    initial: {
      profile: { cpuCapacity: 118, gpuCapacity: 132, memoryCapacityGb: 32, coolingCapacityW: 210 },
      componentHealth: { cooling: 100, cpu: 100, gpu: 100, driver: 100, memory: 100, motherboard: 100, case: 100 },
      memoryChannelLink: { activeChannels: 1, bandwidthPerChannelGbps: 24, transferDemandGbps: 36 },
    },
    repair: {
      profile: { cpuCapacity: 118, gpuCapacity: 132, memoryCapacityGb: 32, coolingCapacityW: 210 },
      componentHealth: { cooling: 100, cpu: 100, gpu: 100, driver: 100, memory: 100, motherboard: 100, case: 100 },
      memoryChannelLink: { activeChannels: 2, bandwidthPerChannelGbps: 24, transferDemandGbps: 36 },
    },
  },
  'PC-135': {
    workload: 'game-1080p',
    initial: {
      profile: { cpuCapacity: 118, gpuCapacity: 132, memoryCapacityGb: 32, coolingCapacityW: 210 },
      componentHealth: { cooling: 100, cpu: 100, gpu: 100, driver: 100, case: 100 },
      thermalAssembly: { fanHealth: 100, interfaceEfficiency: 100, heatsinkEfficiency: 15 },
    },
    repair: {
      profile: { cpuCapacity: 118, gpuCapacity: 132, memoryCapacityGb: 32, coolingCapacityW: 210 },
      componentHealth: { cooling: 100, cpu: 100, gpu: 100, driver: 100, case: 100 },
      thermalAssembly: { fanHealth: 100, interfaceEfficiency: 100, heatsinkEfficiency: 100 },
    },
  },
  'PC-136': {
    workload: 'game-1080p',
    initial: {
      profile: { cpuCapacity: 118, gpuCapacity: 132, memoryCapacityGb: 32, coolingCapacityW: 210 },
      componentHealth: { cooling: 100, cpu: 100, gpu: 100, driver: 100, case: 100 },
      thermalAssembly: { fanHealth: 100, interfaceEfficiency: 100, heatsinkEfficiency: 100, intakeAirflowEfficiency: 15 },
    },
    repair: {
      profile: { cpuCapacity: 118, gpuCapacity: 132, memoryCapacityGb: 32, coolingCapacityW: 210 },
      componentHealth: { cooling: 100, cpu: 100, gpu: 100, driver: 100, case: 100 },
      thermalAssembly: { fanHealth: 100, interfaceEfficiency: 100, heatsinkEfficiency: 100, intakeAirflowEfficiency: 100 },
    },
  },
  'PC-157': {
    workload: 'creator-4k',
    initial: {
      profile: { cpuCapacity: 118, gpuCapacity: 132, memoryCapacityGb: 32, storageReadMbps: 900, coolingCapacityW: 210 },
      componentHealth: { storage: 22, cpu: 100, gpu: 100, memory: 100, driver: 100, motherboard: 100 },
      storageMedia: {}, storageThermal: { heatsinkEfficiencyPercent: 100 }, storageLink: { laneCount: 4 },
    },
    repair: {
      profile: { cpuCapacity: 118, gpuCapacity: 132, memoryCapacityGb: 32, storageReadMbps: 900, coolingCapacityW: 210 },
      componentHealth: { storage: 100, cpu: 100, gpu: 100, memory: 100, driver: 100, motherboard: 100 },
      storageMedia: {}, storageThermal: { heatsinkEfficiencyPercent: 100 }, storageLink: { laneCount: 4 },
    },
  },
  'PC-158': {
    workload: 'game-1080p',
    initial: {
      profile: { memoryCapacityGb: 32 },
      variables: { workingSetGb: 28 },
      componentHealth: { memory: 35 },
    },
    repair: {
      profile: { memoryCapacityGb: 32 },
      variables: { workingSetGb: 28 },
      componentHealth: { memory: 100 },
    },
  },
  'PC-159': {
    workload: 'game-1080p',
    initial: {
      profile: { cpuCapacity: 118, gpuCapacity: 132, memoryCapacityGb: 32, psuCapacityW: 850, coolingCapacityW: 210 },
      componentHealth: { psu: 30 },
    },
    repair: {
      profile: { cpuCapacity: 118, gpuCapacity: 132, memoryCapacityGb: 32, psuCapacityW: 650, coolingCapacityW: 210 },
      componentHealth: { psu: 100 },
    },
  },
  'PC-160': {
    workload: 'game-1080p',
    initial: { profile: { displayRefreshHz: 144 }, gameRuntimeProfile: { fpsLimitFps: 30 } },
    repair: { profile: { displayRefreshHz: 144 }, gameRuntimeProfile: { fpsLimitFps: null } },
  },
  'PC-161': {
    workload: 'boot-check',
    initial: { componentHealth: { firmware: 10 } },
    repair: { componentHealth: { firmware: 100 } },
  },
  'PC-162': {
    workload: 'game-1080p',
    initial: {
      componentHealth: { driver: 100, cpu: 100 },
      usbPeripheralDriver: { profile: 'long-dpc' },
    },
    repair: {
      componentHealth: { driver: 100, cpu: 100 },
      usbPeripheralDriver: { profile: 'stable-dpc' },
    },
  },
  'PC-163': {
    workload: 'game-1080p',
    initial: { thermalAssembly: { fanHealth: 35, interfaceEfficiency: 100, heatsinkEfficiency: 100 } },
    repair: { thermalAssembly: { fanHealth: 100, interfaceEfficiency: 100, heatsinkEfficiency: 100 } },
  },
  'PC-164': {
    workload: 'boot-check',
    initial: { bootStorageDriver: { binding: 'incompatible' } },
    repair: { bootStorageDriver: { binding: 'matched' } },
  },
};

// Each combined case has independently repairable causes. Keep the final setup
// in the scenario table so the existing fixed-workload retest stays unchanged.
const combinedRootRepairs: Record<string, Partial<Record<ClinicComponentId, SimulationSetup>>> = {
  'PC-101': { memory: { profile: { memoryCapacityGb: 24 } }, storage: { variables: { storageFreeSpaceGb: 160 } } },
  'PC-102': { cooling: { componentHealth: { cooling: 100 } }, psu: { profile: { psuCapacityW: 750 } } },
  'PC-103': { cpu: { profile: { cpuCapacity: 75 } }, gpu: { variables: { textureWorkingSetGb: 7.5 } } },
};

export function supportsIndividualClinicRepair(gameCase: GameCase): boolean {
  const repairs = combinedRootRepairs[gameCase.id];
  const roots = [gameCase.rootCause, ...(gameCase.rootCauses ?? []).filter(id => id !== gameCase.rootCause)];
  return Boolean(repairs && roots.length > 1 && roots.every(id => repairs[id]) && !gameCase.replacementPlan && !gameCase.maintenanceConsole && !(gameCase.repair.preRepairChecks?.length));
}

export function createClinicPartialSimulation(gameCase: GameCase, servicedRoots: ClinicComponentId[]): ComputerState {
  if (!supportsIndividualClinicRepair(gameCase) || servicedRoots.length === 0) return createClinicSimulation(gameCase);
  const roots = [...new Set([gameCase.rootCause, ...(gameCase.rootCauses ?? [])])];
  if (roots.every(id => servicedRoots.includes(id))) return createClinicSimulation(gameCase, true);
  const setup: SimulationSetup = {};
  for (const id of roots) {
    if (!servicedRoots.includes(id)) continue;
    const repair = combinedRootRepairs[gameCase.id][id];
    if (!repair) continue;
    setup.profile = { ...setup.profile, ...repair.profile };
    setup.variables = { ...setup.variables, ...repair.variables };
    setup.componentHealth = { ...setup.componentHealth, ...repair.componentHealth };
  }
  return configureComputerState(createClinicSimulation(gameCase), setup);
}

export function createClinicSimulation(gameCase: GameCase, repaired = false, replacementPartId?: string): ComputerState {
  const scenario = scenarios[gameCase.id];
  if (!scenario) throw new Error('病例没有模拟配置：' + gameCase.id);

  const initial = createComputerState(gameCase.seed, scenario.workload, scenario.initial);
  if (!repaired) return initial;

  const repair: SimulationSetup = { ...scenario.repair, profile: { ...scenario.repair.profile } };
  const plan = gameCase.replacementPlan;
  if (plan) {
    if (!replacementPartId || !plan.compatiblePartIds.includes(replacementPartId)) return initial;
    switch (plan.category) {
      case 'cpu': {
        const part = getHardwarePart('cpu', replacementPartId);
        if (part) repair.profile = { ...repair.profile, cpuCapacity: Math.min(100, part.tier * 37.5) };
        break;
      }
      case 'memory': {
        const part = getHardwarePart('memory', replacementPartId);
        if (part) repair.profile = { ...repair.profile, memoryCapacityGb: part.capacityGb };
        break;
      }
      case 'storage': {
        const part = getHardwarePart('storage', replacementPartId);
        if (part) repair.profile = { ...repair.profile, storageReadMbps: part.readSpeedMb };
        break;
      }
      case 'psu': {
        const part = getHardwarePart('psu', replacementPartId);
        if (part) repair.profile = { ...repair.profile, psuCapacityW: part.wattageW };
        break;
      }
      case 'battery': {
        const part = getBuildHardwarePart('battery', replacementPartId);
        if (part) {
          repair.componentHealth = { ...repair.componentHealth, battery: part.healthPercent };
          if (repair.portablePower) {
            repair.portablePower = { ...repair.portablePower, batteryCapacityWh: part.capacityWh, batteryMaxDischargeW: part.maxDischargeW };
          }
        }
        break;
      }
      case 'adapter': {
        const part = getBuildHardwarePart('adapter', replacementPartId);
        if (part && repair.portablePower) repair.portablePower = { ...repair.portablePower, adapterRatedW: part.wattageW };
        break;
      }
      case 'batteryManagement': {
        const part = getBuildHardwarePart('batteryManagement', replacementPartId);
        if (part) repair.componentHealth = { ...repair.componentHealth, batteryManagement: part.dischargePermissionPercent };
        break;
      }
      case 'waterPump': {
        const part = getBuildHardwarePart('waterPump', replacementPartId);
        if (part) repair.thermalAssembly = {
          fanHealth: repair.thermalAssembly?.fanHealth ?? 100,
          interfaceEfficiency: repair.thermalAssembly?.interfaceEfficiency ?? 100,
          heatsinkEfficiency: repair.thermalAssembly?.heatsinkEfficiency ?? 100,
          ...(repair.thermalAssembly?.intakeAirflowEfficiency === undefined ? {} : { intakeAirflowEfficiency: repair.thermalAssembly.intakeAirflowEfficiency }),
          pumpHealth: part.coolantFlowPercent,
        };
        break;
      }
      case 'miniPcFan': {
        const part = getBuildHardwarePart('miniPcFan', replacementPartId);
        if (part) repair.thermalAssembly = {
          fanHealth: part.fanHealthPercent,
          interfaceEfficiency: repair.thermalAssembly?.interfaceEfficiency ?? 100,
          heatsinkEfficiency: repair.thermalAssembly?.heatsinkEfficiency ?? 100,
          ...(repair.thermalAssembly?.intakeAirflowEfficiency === undefined ? {} : { intakeAirflowEfficiency: repair.thermalAssembly.intakeAirflowEfficiency }),
        };
        break;
      }
    }
  }
  return configureComputerState(initial, repair, gameCase.repair.title);
}

export function readClinicPart(gameCase: GameCase, id: ClinicComponentId, state: ComputerState, replacementPartId?: string): PartReading {
  const source = gameCase.partReadings[id];
  const reading = caseMetricReading(id, state);
  const plan = gameCase.replacementPlan;
  const selectedPart = plan && id === gameCase.rootCause && replacementPartId
    ? getBuildHardwarePart(plan.category, replacementPartId)
    : undefined;
  const currentConfiguration = selectedPart
    ? `${selectedPart.name} · ${selectedPart.summary}`
    : source?.currentConfiguration;
  if (!source) {
    return {
      role: id,
      initial: reading,
      pending: reading + ' · 等待复测',
      repaired: reading,
      status: { initial: '扫描读数', pending: '等待复测', repaired: '复测读数' },
      ...(currentConfiguration ? { currentConfiguration } : {}),
    };
  }
  return {
    ...source,
    initial: reading,
    pending: reading + ' · 等待复测',
    repaired: reading,
    ...(currentConfiguration ? { currentConfiguration } : {}),
  };
}

export function caseCauseEvidence(state: ComputerState): string[] {
  return state.events
    .filter((item) => item.kind === 'cause' || item.kind === 'recovered')
    .map((item) => item.message);
}

function caseMetricReading(id: ClinicComponentId, state: ComputerState): string {
  const { metrics, profile, components } = state;
  const gpuRenderFps = metrics.gpuRenderFps ?? metrics.fps;
  switch (id) {
    case 'cooling':
      return state.thermalAssembly
        ? 'CPU ' + metrics.cpuTemperature + '°C · 降频 ' + metrics.cpuThrottle + '% · 导热界面 ' + state.thermalAssembly.interfaceEfficiency + '% · 散热器 ' + state.thermalAssembly.heatsinkEfficiency + '%'
        : 'CPU ' + metrics.cpuTemperature + '°C · 降频 ' + metrics.cpuThrottle + '% · 散热健康 ' + components.cooling.health + '%';
    case 'waterPump':
      return `水冷泵 ${metrics.waterPumpRpm ?? 0} RPM · 冷却液流量 ${metrics.coolantFlowPercent ?? 0}% · CPU ${metrics.cpuTemperature}°C · 降频 ${metrics.cpuThrottle}%`;
    case 'cpu':
      return '占用 ' + metrics.cpuUtilization + '% · ' + metrics.cpuTemperature + '°C · 降频 ' + metrics.cpuThrottle + '%';
    case 'gpu':
      return 'GPU ' + metrics.gpuUtilization + '% · 显存 ' + metrics.vramUtilization + '% · 溢出 ' + metrics.gpuMemoryOverflowGb + ' GB';
    case 'gpuVrm':
      return `GPU 板载 VRM ${metrics.gpuVrmTemperatureC ?? 0}°C · 供电保护限幅 ${metrics.gpuVrmPowerLimitPercent ?? 0}% · 热传递效率 ${metrics.gpuVrmCoolingEfficiencyPercent ?? 100}% · ${metrics.fps} FPS`;
    case 'gpuMemory':
      return `GPU 显存 ${metrics.gpuMemoryTemperatureC ?? 0}°C · 重试估计 ${metrics.gpuMemoryRetryPercent ?? 0}% · 帧等待 ${metrics.gpuMemoryStallPercent ?? 0}% · 容量占用 ${metrics.vramUtilization}%`;
    case 'memory':
      return profile.memoryCapacityGb + ' GB · 使用 ' + metrics.memoryUtilization + '% · 存储队列 ' + metrics.storageActivity + '%';
    case 'dimmChannel':
      return `内存通道 ${metrics.memoryChannelCount ?? 2} · 带宽 ${metrics.memoryBandwidthCapacityGbps ?? 0}/${metrics.memoryBandwidthDemandGbps ?? 0} GB/s · 利用率 ${metrics.memoryBandwidthUtilizationPercent ?? 0}% · ${metrics.fps} FPS`;
    case 'radiatorFins':
      return `散热鳍片换热效率 ${metrics.heatsinkEfficiencyPercent ?? 100}% · 风扇 ${metrics.fanRpm ?? 0} RPM · CPU ${metrics.cpuTemperature}°C · 降频 ${metrics.cpuThrottle}%`;
    case 'dustFilter':
      return `机箱进风量 ${metrics.intakeAirflowEfficiencyPercent ?? 100}% · 风扇 ${metrics.fanRpm ?? 0} RPM · 鳍片换热 ${metrics.heatsinkEfficiencyPercent ?? 100}% · CPU ${metrics.cpuTemperature}°C`;
    case 'storage':
      if (state.storageMedia) {
        return `介质健康 ${metrics.storageMediaHealthPercent ?? components.storage.health}% · 读取重试 ${metrics.storageMediaRetryPercent ?? 0}% · 有效读取 ${metrics.storageMediaReadCapacityMbps ?? 0} MB/s · 存储队列 ${metrics.storageActivity}%`;
      }
      return '活动 ' + metrics.storageActivity + '% · 剩余 ' + metrics.storageFreeSpaceGb + ' GB · ' + (metrics.writeFailure ? '写入失败' : '写入正常');
    case 'psu':
      return '整机 ' + metrics.systemPowerW + ' W / ' + profile.psuCapacityW + ' W · GPU 限制 ' + metrics.gpuPowerLimit + '%';
    case 'motherboard':
      return state.motherboardPower
        ? `VRM ${metrics.vrmTemperatureC ?? 0}°C · CPU 供电限制 ${metrics.vrmPowerLimitPercent ?? 0}% · 主板自检 ${metrics.bootStatus}`
        : '虚拟启动自检：' + metrics.bootStatus + ' · 主板健康 ' + components.motherboard.health + '%';
    case 'operatingSystem':
      return state.gameRuntimeProfile
        ? `当前游戏帧率上限 ${state.gameRuntimeProfile.fpsLimitFps === null ? '无限制' : state.gameRuntimeProfile.fpsLimitFps + ' FPS'} · 实际 ${metrics.fps} FPS · GPU 渲染 ${gpuRenderFps} FPS`
        : state.processScheduler
        ? `后台任务${state.processScheduler.backgroundPriority === 'high' ? '高' : '普通'}优先级 · 前台 CPU 时间片 ${metrics.processForegroundCpuSharePercent ?? 0}% · 队列等待 ${metrics.processSchedulerQueueDelayMs ?? 0} ms · ${metrics.fps} FPS`
        : state.pagingFile
        ? `提交需求 ${metrics.memoryCommitChargeGb ?? 0}/${metrics.memoryCommitLimitGb ?? 0} GB · 上限占用 ${metrics.memoryCommitPercent ?? 0}% · ${metrics.applicationLaunchBlocked ? '应用启动被阻止' : '应用可启动'} · 分页文件 ${state.pagingFile.mode === 'system-managed' ? '系统管理' : '自定义'}`
        : state.processWaitGraph
          ? `等待图 ${state.processWaitGraph.cycleDetected ? `检测到 ${state.processWaitGraph.cycleLength} 节点闭环` : '无等待环'} · 阻塞线程 ${metrics.blockedProcessCount ?? 0} · ${metrics.fps} FPS`
        : state.processAffinity
        ? `游戏进程亲和性 ${metrics.processAffinityAllowedLogicalProcessors ?? 0}/${metrics.processAffinitySystemLogicalProcessors ?? 0} 个逻辑处理器 · CPU ${metrics.cpuUtilization}% · ${metrics.fps} FPS`
        : state.operatingSystemUpdate
          ? `系统更新 ${state.operatingSystemUpdate.status === 'regressed' ? '存在性能回归' : '已回滚'} · CPU 性能策略上限 ${metrics.osCpuPerformanceLimitPercent ?? 100}% · CPU ${metrics.cpuUtilization}% · 游戏 ${metrics.fps} FPS`
          : state.softwareService
            ? `后台服务 ${state.softwareService.status === 'running' ? '运行中' : '已停用'} · 额外 CPU ${state.softwareService.status === 'running' ? state.softwareService.cpuDemand : 0} · 内存 ${metrics.memoryUtilization}%`
            : state.networkStack
              ? `DNS ${state.networkStack.resolverConfigured ? '正常' : '异常'} ${metrics.dnsResolutionMs ?? 0} ms · 防火墙${state.networkStack.gameServiceAllowed === false ? '拦截游戏服务' : '允许游戏服务'} · 服务器${metrics.networkServerReachable ? '可达' : '不可达'}`
              : state.fileSystem
                ? `文件系统 ${state.fileSystem.mountMode === 'read-only' ? '只读' : '读写'} · 存档目录权限 ${metrics.applicationWriteAllowed === false ? '拒绝' : '允许'} · 可用空间 ${metrics.storageFreeSpaceGb} GB · 写入${metrics.writeFailure ? '失败' : '正常'}`
                : `操作系统 CPU 性能策略 ${metrics.osCpuPerformanceLimitPercent ?? 100}% · 启动 ${metrics.bootStatus} · 健康度 ${components.operatingSystem.health}%`;
    case 'cmosBattery':
      return `RTC/CMOS 备用电池 ${metrics.cmosBatteryVoltageV ?? 0} V · 断电设置 ${metrics.firmwareSettingsRetained ? '可保持' : '已丢失'} · 启动项 ${metrics.bootStatus}`;
    case 'network':
      return `网卡健康 ${components.network.health}% · 延迟 ${metrics.networkLatencyMs} ms · 丢包 ${metrics.packetLossPercent}%`;
    case 'networkCable':
      return `RJ45 链路 ${metrics.networkLinkSpeedMbps ?? 0} Mbps · 误码 ${metrics.networkLinkErrorsPercent ?? 0}% · 延迟 ${metrics.networkLatencyMs} ms`;
    case 'networkDriver':
      return `网卡驱动${state.networkDriver?.profile === 'native-offload' ? '原生卸载' : '传统轮询'} · 有效吞吐 ${metrics.networkDriverCapacityPercent ?? 100}% · 延迟 ${metrics.networkLatencyMs} ms · 丢包 ${metrics.packetLossPercent}%`;
    case 'wifiAntenna':
      return `天线信号 ${metrics.wifiSignalDbm ?? 0} dBm · 协商 ${metrics.wifiNegotiatedSpeedMbps ?? 0} Mbps · 延迟 ${metrics.networkLatencyMs} ms · 丢包 ${metrics.packetLossPercent}%`;
    case 'storageLink':
      return `M.2 PCIe x${state.storageLink?.laneCount ?? 0} · 链路上限 ${metrics.storageLinkMaxReadMbps ?? 0} MB/s · 存储队列 ${metrics.storageActivity}% · SSD 健康 ${components.storage.health}%`;
    case 'storageHeatsink':
      return `SSD 控制器 ${metrics.storageControllerTemperatureC ?? 0}°C · 热降速 ${metrics.storageThermalThrottlePercent ?? 0}% · 散热片效率 ${metrics.storageHeatsinkEfficiencyPercent ?? 0}% · 热限吞吐 ${metrics.storageThermallyLimitedReadMbps ?? 0} MB/s`;
    case 'gpuPcieSlot':
      return `GPU PCIe Gen ${state.gpuPcieLink?.generation ?? 0} ×${state.gpuPcieLink?.laneCount ?? 0} · ${metrics.gpuPcieLinkCapacityGbps ?? 0} GB/s / 需求 ${metrics.gpuPcieTransferDemandGbps ?? 0} GB/s · ${metrics.fps} FPS`;
    case 'heatPipe':
      return `热管传热效率 ${metrics.heatPipeTransferEfficiencyPercent ?? 100}% · CPU ${metrics.cpuTemperature}°C · 降频 ${metrics.cpuThrottle}% · ${metrics.fps} FPS`;
    case 'usbCable':
      return state.usbPeripheralDriver
        ? 'USB 3.2 链路稳定 · 数据重试 0.1%'
        : `USB-C 外置 SSD · 链路 ${metrics.usbStorageLinkMaxReadMbps ?? 0} MB/s · 存储队列 ${metrics.storageActivity}% · SSD 健康 ${components.storage.health}%`;
    case 'sataCable':
      return `SATA SSD · 链路 ${metrics.sataStorageLinkMaxReadMbps ?? 0} MB/s · 存储队列 ${metrics.storageActivity}% · SSD 健康 ${components.storage.health}%`;
    case 'gpuPowerCable':
      return `PCIe 显卡供电插头接触完整度 ${metrics.gpuPowerConnectorIntegrityPercent ?? 100}% · GPU 供电可用约 ${metrics.gpuPowerConnectorIntegrityPercent ?? 100}% · 游戏 ${metrics.fps} FPS`;
    case 'cpuPowerCable':
      return `CPU EPS 插头接触完整度 ${metrics.cpuPowerConnectorIntegrityPercent ?? 100}% · CPU 占用 ${metrics.cpuUtilization}% · 游戏 ${metrics.fps} FPS`;
    case 'atxPowerCable':
      return `ATX 24-pin 主供电完整度 ${metrics.atxMainPowerIntegrityPercent ?? 100}% · POST ${metrics.bootStatus}`;
    case 'display':
      return `显示器健康 ${components.display.health}% · GPU 渲染 ${gpuRenderFps} FPS · 屏幕输出 ${metrics.displayRefreshHz ?? profile.displayRefreshHz} Hz`;
    case 'displayCable':
      return `视频线能力 ${metrics.displayCableMaxRefreshHz ?? 0} Hz · 当前输出 ${metrics.displayRefreshHz ?? 0} Hz · 渲染 ${gpuRenderFps} FPS`;
    case 'displayPanelCable':
      return `内屏 eDP 排线能力 ${metrics.displayCableMaxRefreshHz ?? 0} Hz · 面板收到 ${metrics.displayRefreshHz ?? 0} Hz · GPU ${gpuRenderFps} FPS`;
    case 'displayDock':
      return `扩展坞输出上限 ${metrics.displayDockMaxRefreshHz ?? 0} Hz · 视频线 ${metrics.displayCableMaxRefreshHz ?? 0} Hz · 屏幕 ${metrics.displayRefreshHz ?? 0} Hz · GPU ${gpuRenderFps} FPS`;
    case 'case':
      return '机箱风道健康 ' + components.case.health + '% · CPU ' + metrics.cpuTemperature + '°C · 降频 ' + metrics.cpuThrottle + '%';
    case 'battery':
      if (state.portablePower?.mode === 'adapter') {
        return '健康度 ' + (components.battery?.health ?? 100) + '% · 电量 ' + (metrics.batteryChargePercent ?? 0) + '% · ' +
          (metrics.batteryChargePercent ? '可提供短时功率缓冲' : '本次由适配器承担');
      }
      return '健康度 ' + (components.battery?.health ?? 100) + '% · 估算续航 ' + (metrics.batteryRuntimeMinutes ?? 0) + ' 分钟 · 最大放电 ' + (state.portablePower?.batteryMaxDischargeW ?? 0) + ' W';
    case 'batteryManagement':
      return `BMS 放电许可 ${metrics.batteryManagementCapacityPercent ?? 100}% · 电量 ${metrics.batteryChargePercent ?? 0}% · 电芯健康 ${components.battery?.health ?? 100}% · 续航 ${metrics.batteryRuntimeMinutes ?? 0} 分钟`;
    case 'adapter':
      if (state.portablePower?.mode === 'battery') {
        return `适配器输出 ${metrics.adapterAvailablePowerW ?? 0} W · 当前离电未参与供电 · DC 输入 ${metrics.dcInputAvailablePowerW ?? 0} W`;
      }
      return '适配器输出 ' + (metrics.adapterAvailablePowerW ?? 0) + ' W · DC 插孔后 ' + (metrics.dcInputAvailablePowerW ?? metrics.adapterAvailablePowerW ?? 0) + ' W / 平台需求 ' + (metrics.portablePowerDemandW ?? 0) + ' W · 功率比例 ' + Math.round((metrics.portablePowerRatio ?? 1) * 100) + '%';
    case 'dcJack':
      return `DC-in 插孔接触效率 ${metrics.dcInputIntegrityPercent ?? 100}% · 传入 ${metrics.dcInputAvailablePowerW ?? 0} W / 平台需求 ${metrics.portablePowerDemandW ?? 0} W · 功率限制 ${Math.round((1 - (metrics.portablePowerRatio ?? 1)) * 100)}%`;
    case 'usbPdController':
      return `控制器健康 ${components.usbPdController?.health ?? 100}% · 适配器 ${metrics.adapterAvailablePowerW ?? 0} W · PD 协商 ${metrics.usbPdNegotiatedPowerW ?? 0} W · 主机输入 ${metrics.dcInputAvailablePowerW ?? 0} W · 游戏 ${metrics.fps} FPS`;
    case 'usbPdCable':
      return `USB-C PD 线缆额定 ${metrics.usbPdCableRatedPowerW ?? 0} W · 实际协商 ${metrics.usbPdNegotiatedPowerW ?? 0} W · 主机输入 ${metrics.dcInputAvailablePowerW ?? 0} W`;
    case 'firmware':
      return '固件状态 ' + metrics.bootStatus + ' · 健康度 ' + components.firmware.health + '%';
    case 'driver':
      if (state.bootStorageDriver) {
        return `存储启动驱动 ${state.bootStorageDriver.binding === 'matched' ? '匹配并加载' : '与控制器不匹配'} · 系统盘健康 ${components.storage.health}% · ${metrics.bootStatus}`;
      }
      if (state.workloadId === 'boot-check') {
        return `启动驱动 ${components.driver.health < 20 ? '未就绪' : '已加载'} · 系统盘健康 ${components.storage.health}% · 启动状态 ${metrics.bootStatus}`;
      }
      if (state.usbPeripheralDriver) {
        const version = state.usbPeripheralDriver.profile === 'long-dpc' ? '4.2.0' : '3.8.4';
        return `USB 采集设备驱动 ${version} · DPC 队列 ${metrics.processSchedulerQueueDelayMs ?? 0} ms · ${metrics.fps} FPS`;
      }
      if (state.chipsetDriver) {
        return `芯片组驱动 ${state.chipsetDriver.profile === 'oem-balanced' ? '厂商配置' : '兼容回退'} · CPU 策略上限 ${metrics.chipsetDriverCpuLimitPercent ?? 100}% · CPU 占用 ${metrics.cpuUtilization}% · ${metrics.fps} FPS`;
      }
      if (state.storageControllerDriver) {
        return `SATA 控制器 DMA ${metrics.storageDriverDmaEnabled ? '已启用' : '已关闭 · PIO 回退'} · 驱动吞吐上限 ${metrics.storageDriverReadCapacityMbps ?? 0} MB/s · 实体链路 ${metrics.sataStorageLinkMaxReadMbps ?? 0} MB/s · SSD 健康 ${components.storage.health}%`;
      }
      return '显卡驱动健康度 ' + components.driver.health + '% · GPU 利用率 ' + metrics.gpuUtilization + '% · 帧率 ' + metrics.fps + ' FPS';
    case 'fan':
      return '风扇健康度 ' + (state.thermalAssembly?.fanHealth ?? 100) + '% · 转速 ' + (metrics.fanRpm ?? 0) + ' RPM · CPU ' + metrics.cpuTemperature + '°C';
  }
}
