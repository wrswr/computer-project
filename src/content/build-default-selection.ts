import type { BuildSelection } from './hardware';

export const defaultBuildSelection: BuildSelection = {
  operatingSystem: 'os-training-64',
  cpu: 'cpu-i5-12400f',
  motherboard: 'board-b660m-d4',
  memory: 'memory-ddr5-32',
  gpu: 'gpu-rx-7600',
  storage: 'storage-nvme-512',
  secondaryStorage: 'storage-nvme-2tb',
  cooler: 'cooler-stock',
  psu: 'psu-450',
  case: 'case-compact',
  laptopPlatform: 'laptop-gaming-16',
  laptopMemory: 'laptop-memory-ddr5-16',
  battery: 'battery-gaming-80-new',
  adapter: 'adapter-gaming-180',
  caseCooling: 'case-fans-120-2pack',
  powerCabling: 'power-cables-650-complete',
  ssdCooling: 'ssd-cooling-board-heatsink',
  monitor: 'monitor-office-1080p-60',
  videoCable: 'video-cable-hdmi-basic',
};
