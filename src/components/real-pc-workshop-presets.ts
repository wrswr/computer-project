export const workshopPresets = {
  standard: { label: '标准 ATX 练习架', description: '通用部件，保留原工坊路径。' },
  am5Performance: {
    label: 'AM5 · 7500F / RTX 4060',
    description: 'Ryzen 5 7500F、MSI VENTUS RTX 4060、Corsair DDR5、WD SN580。7500F 需要独显输出。',
    cpuModelId: 'cpu-r5-7500f', gpuModelId: 'gpu-rtx-4060',
    memoryModelId: 'memory-corsair-cmk32gx5m2b6000c36', storageModelId: 'storage-wd-sn580-1tb',
  },
  am5Balanced: {
    label: 'AM5 · 8600G / RX 6600',
    description: 'Ryzen 5 8600G、Sapphire PULSE RX 6600、Corsair DDR5、WD SN580。练习仍安装独显。',
    cpuModelId: 'cpu-r5-8600g', gpuModelId: 'gpu-sapphire-rx-6600-pulse',
    memoryModelId: 'memory-corsair-cmk32gx5m2b6000c36', storageModelId: 'storage-wd-sn580-1tb',
  },
} as const;
export type WorkshopPresetId = keyof typeof workshopPresets;
