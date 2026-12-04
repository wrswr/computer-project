import type { ComponentId, GameCase, PartReading } from '../game/types';
import { getHardwarePart } from '../content/hardware';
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
};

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
    }
  }
  return configureComputerState(initial, repair, gameCase.repair.title);
}

export function readClinicPart(gameCase: GameCase, id: ComponentId, state: ComputerState, replacementPartId?: string): PartReading {
  const source = gameCase.partReadings[id];
  const reading = caseMetricReading(id, state);
  const plan = gameCase.replacementPlan;
  const selectedPart = plan && id === gameCase.rootCause && replacementPartId
    ? getHardwarePart(plan.category, replacementPartId)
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

function caseMetricReading(id: ComponentId, state: ComputerState): string {
  const { metrics, profile, components } = state;
  switch (id) {
    case 'cooling':
      return 'CPU ' + metrics.cpuTemperature + '°C · 降频 ' + metrics.cpuThrottle + '% · 散热健康 ' + components.cooling.health + '%';
    case 'cpu':
      return '占用 ' + metrics.cpuUtilization + '% · ' + metrics.cpuTemperature + '°C · 降频 ' + metrics.cpuThrottle + '%';
    case 'gpu':
      return 'GPU ' + metrics.gpuUtilization + '% · 显存 ' + metrics.vramUtilization + '% · 溢出 ' + metrics.gpuMemoryOverflowGb + ' GB';
    case 'memory':
      return profile.memoryCapacityGb + ' GB · 使用 ' + metrics.memoryUtilization + '% · 存储队列 ' + metrics.storageActivity + '%';
    case 'storage':
      return '活动 ' + metrics.storageActivity + '% · 剩余 ' + metrics.storageFreeSpaceGb + ' GB · ' + (metrics.writeFailure ? '写入失败' : '写入正常');
    case 'psu':
      return '整机 ' + metrics.systemPowerW + ' W / ' + profile.psuCapacityW + ' W · GPU 限制 ' + metrics.gpuPowerLimit + '%';
    case 'motherboard':
      return '虚拟启动自检：' + metrics.bootStatus + ' · 主板健康 ' + components.motherboard.health + '%';
    case 'case':
      return '机箱风道健康 ' + components.case.health + '% · CPU ' + metrics.cpuTemperature + '°C · 降频 ' + metrics.cpuThrottle + '%';
  }
}
