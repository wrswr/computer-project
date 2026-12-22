import type { ComputerState } from '../simulation/engine';

export type MetricDirection = 'higher' | 'lower' | 'observe';
export type ComparisonMetric = {
  key: keyof ComputerState['metrics'];
  label: string;
  unit: string;
  direction: MetricDirection;
  group?: 'network' | 'bandwidth' | 'cache' | 'scheduler';
};

// Direction describes the metric under a comparable workload. Utilization
// and demand depend on the workload and are deliberately observational.
export const comparisonMetricDefinitions: readonly ComparisonMetric[] = [
  { key: 'fps', label: '帧率', unit: ' FPS', direction: 'higher' },
  { key: 'stabilityScore', label: '稳定性', unit: '', direction: 'higher' },
  { key: 'cpuTemperature', label: 'CPU 温度', unit: '°C', direction: 'lower' },
  { key: 'memoryUtilization', label: '内存占用', unit: '%', direction: 'observe' },
  { key: 'memoryBandwidthCapacityGbps', label: '通道带宽上限', unit: ' GB/s', direction: 'higher', group: 'bandwidth' },
  { key: 'memoryBandwidthDemandGbps', label: '带宽需求', unit: ' GB/s', direction: 'observe', group: 'bandwidth' },
  { key: 'networkLatencyMs', label: '网络时延', unit: ' ms', direction: 'lower', group: 'network' },
  { key: 'packetLossPercent', label: '丢包率', unit: '%', direction: 'lower', group: 'network' },
  { key: 'cpuCacheHitRatePercent', label: '缓存命中率', unit: '%', direction: 'higher', group: 'cache' },
  { key: 'cpuCacheAverageAccessNs', label: '平均访存延迟', unit: ' ns', direction: 'lower', group: 'cache' },
  { key: 'cpuCacheEffectiveCapacityPercent', label: 'CPU 有效供给', unit: '%', direction: 'higher', group: 'cache' },
  { key: 'processForegroundCpuSharePercent', label: '前台 CPU 时间片', unit: '%', direction: 'observe', group: 'scheduler' },
  { key: 'processSchedulerQueueDelayMs', label: '队列等待', unit: ' ms', direction: 'lower', group: 'scheduler' },
];
