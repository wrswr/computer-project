import { hardwareCatalog, type HardwarePart } from '../content/hardware';

export type AtlasModelCategory = 'cpu' | 'gpu' | 'memory' | 'storage';
export const namedAtlasModels: Record<string, { category: AtlasModelCategory; path: string }> = {
  'cpu-r5-7500f': { category: 'cpu', path: 'models/ryzen-7500f-preview/cpu.glb' },
  'cpu-r5-8600g': { category: 'cpu', path: 'models/ryzen-8600g-preview/cpu.glb' },
  'cpu-r5-5600g': { category: 'cpu', path: 'models/ryzen-5600g-am4-pga-study/cpu.glb' },
  'cpu-i5-12400': { category: 'cpu', path: 'models/intel-i5-12400-preview/cpu.glb' },
  'gpu-rtx-4060': { category: 'gpu', path: 'models/msi-rtx4060-ventus-top-edge-v2-preview/gpu.glb' },
  'gpu-sapphire-rx-6600-pulse': { category: 'gpu', path: 'models/sapphire-rx6600-pulse-preview/gpu.glb' },
  'gpu-arc-a380-cli': { category: 'gpu', path: 'models/arc-a380-preview/gpu.glb' },
  'memory-corsair-cmk32gx5m2b6000c36': { category: 'memory', path: 'models/corsair-vengeance-ddr5-preview/memory.glb' },
  'memory-kingston-kf432c16bb1k2-32': { category: 'memory', path: 'models/kingston-kf432c16bb1k2-preview/memory.glb' },
  'storage-wd-sn580-1tb': { category: 'storage', path: 'models/wd-sn580-preview/storage.glb' },
  'storage-samsung-870-evo-1tb': { category: 'storage', path: 'models/samsung-870-evo-preview/storage.glb' },
  'storage-kingston-nv3-1tb': { category: 'storage', path: 'models/kingston-nv3-1tb-preview/storage.glb' },
  'storage-samsung-990-pro-1tb': { category: 'storage', path: 'models/samsung-990-pro-reference/storage.glb' },
};

// These models are for observation only and do not enter build compatibility rules.
export const referenceAtlasModels = {
  'reference-am4-pga-socket-study': { category: 'motherboard', path: 'models/am4-pga-socket-study/socket.glb' },
  'reference-ryzen-7-9700x-photo-study': { category: 'cpu', path: 'models/ryzen-9700x-photo-study/cpu.glb' },
  'reference-noctua-nh-d14-photo': { category: 'cooling', path: 'models/noctua-nh-d14-photo-study/cooler.glb' },
  'reference-hyperx-fury-ddr4-photo': { category: 'memory', path: 'models/hyperx-fury-ddr4-photo-study/memory.glb' },
  'reference-corsair-mp400-photo': { category: 'storage', path: 'models/corsair-mp400-photo-study/storage.glb' },
  'reference-radeon-rx6800xt-photo': { category: 'gpu', path: 'models/radeon-rx6800xt-photo-study/gpu.glb' },
  'reference-asus-dual-rx6600xt-photo': { category: 'gpu', path: 'models/asus-dual-rx6600xt-photo-study/gpu.glb' },
  'reference-surovic-geforce-rtx3080': { category: 'gpu', path: 'models/geforce-rtx3080-photo-study/gpu.glb' },
  'reference-msi-pro-b650m-a-wifi': { category: 'motherboard', path: 'models/msi-pro-b650m-a-wifi-preview/motherboard.glb' },
  'reference-asus-rog-strix-b550f': { category: 'motherboard', path: 'models/asus-rog-strix-b550f-reference/motherboard.glb' },
  'reference-pc-world-am5-studio': {
    category: 'motherboard',
    path: 'models/pc-world-am5-studio/motherboard.glb',
    fineDetailPath: 'models/pc-world-am5-studio/motherboard-pbr.glb',
  },
  'reference-msi-pro-b660m-a-ddr4': { category: 'motherboard', path: 'models/msi-pro-b660m-a-ddr4-preview/motherboard.glb' },
  'reference-asus-rog-z390f-photo': { category: 'motherboard', path: 'models/asus-rog-z390f-photo-study/motherboard.glb' },
  'reference-dell-7490-battery': { category: 'battery', path: 'models/dell-7490-battery-preview/battery.glb' },
  'reference-thinkpad-t14-gen2-battery': { category: 'battery', path: 'models/thinkpad-t14g2-battery-preview/battery.glb' },
  'reference-cr2032-rtc-holder': { category: 'battery', path: 'models/rtc-coin-cell-preview/rtc-holder.glb' },
  'reference-gpu-memory-study': { category: 'gpu', path: 'models/gpu-memory-package-preview/gpu-memory.glb' },
  'reference-gigabyte-rtx3090-eagle-photo': { category: 'gpu', path: 'models/gigabyte-rtx3090-eagle-photo-study/gpu.glb' },
  'reference-power-connector-study': { category: 'power', path: 'models/power-connector-study/power-connectors.glb' },
  'reference-generic-legacy-psu-photo-study': { category: 'power', path: 'models/psu-generic-photo-study/psu.glb' },
} as const;

export function isAtlasModelCategory(id: string): id is AtlasModelCategory {
  return id === 'cpu' || id === 'gpu' || id === 'memory' || id === 'storage';
}

export function atlasCatalogParts(category: AtlasModelCategory): readonly HardwarePart[] {
  return hardwareCatalog[category];
}

export function namedAtlasPath(category: AtlasModelCategory, id: string) {
  const asset = namedAtlasModels[id];
  return asset?.category === category ? asset.path : undefined;
}
