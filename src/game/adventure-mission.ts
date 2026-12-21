import type { CpuCacheAccessPattern, ExperimentVariable, SimulationComponentId, SimulationWorld, WorkloadId } from '../simulation/engine';

export type AdventureMissionData = {
  name: string;
  focus: string;
  workload: WorkloadId;
  component: SimulationComponentId;
  faultAmount: number;
  patchWear?: number;
  expected: string;
  variable?: { name: ExperimentVariable; value: number };
  scanRoute?: SimulationComponentId[];
  /** Optional CPU locality encounter; absent on historical missions and replays. */
  cpuCache?: {
    rulesVersion: 'cpu-cache-v2';
    cacheCapacityMb: number;
    workingSetMb: number;
    accessPattern: CpuCacheAccessPattern;
  };
  /** Optional virtual-memory encounter; absent on historical missions and replays. */
  virtualMemory?: {
    physicalMemoryGb: number;
    pagingFileCapacityGb: number;
    commitChargeGb: number;
    fieldPatchCapacityGb: number;
    recoveredCapacityGb: number;
  };
};

export type AdventureMission = AdventureMissionData & { world: Exclude<SimulationWorld, 'overview'> };
export type AdventureMissionCopies = Partial<Record<string, AdventureMissionData>>;
export type AdventureFollowUp = {
  relation: 'practice' | 'diagnosis' | 'assembly' | 'defense' | 'boot-recovery';
  worldId: string;
  title: string;
  mode: 'arena' | 'clinic' | 'builder' | 'tower-defense' | 'boot-escape';
};
export type AdventureFollowUpCopies = Partial<Record<string, AdventureFollowUp[]>>;

export const adventureMissions: AdventureMission[] = [
  { world: 'cpu', name: '截断缓存数据风暴', focus: '战区数据不断从主存远道而来。扫描 CPU 与内存两端，调整访问局部性，把帧率航线从等待中夺回来。', workload: 'game-1080p', component: 'cpu', faultAmount: 0, expected: 'CPU', scanRoute: ['cpu', 'memory'], cpuCache: { rulesVersion: 'cpu-cache-v2', cacheCapacityMb: 8, workingSetMb: 512, accessPattern: 'random' } },
  { world: 'gpu', name: '追踪图形渲染上限', focus: '渲染风暴压向显卡阵地，在画面崩溃前稳住图形输出。', workload: 'game-1080p', component: 'gpu', faultAmount: 0, expected: 'GPU', variable: { name: 'resolution-scale', value: 1.8 }, scanRoute: ['gpu', 'cpu'] },
  { world: 'memory', name: '工作集挤出内存', focus: '战场数据暴涨，清出被占满的内存通道，避免整机陷入换页泥沼。', workload: 'desktop', component: 'memory', faultAmount: 0, expected: '内存', variable: { name: 'working-set-gb', value: 28 }, scanRoute: ['memory', 'storage'] },
  { world: 'storage', name: '追踪存储队列', focus: '打通堵塞的存储队列，让补给数据重新抵达前线。', workload: 'creator-4k', component: 'storage', faultAmount: 45, expected: '存储', variable: { name: 'working-set-gb', value: 8 }, scanRoute: ['storage', 'memory'] },
  { world: 'cooling', name: '热量堆积与保护降频', focus: '热浪席卷核心区，重启冷却塔，在保护停机前压住温度。', workload: 'game-1080p', component: 'cooling', faultAmount: 60, expected: '散热', scanRoute: ['cooling', 'cpu'] },
  { world: 'psu', name: '供电余量不足', focus: '电力中继站濒临过载，恢复供能余量，避免整条战线断电。', workload: 'game-1080p', component: 'psu', faultAmount: 55, expected: '供电', scanRoute: ['psu', 'gpu'] },
  { world: 'motherboard', name: '平台自检失败', focus: '启动中枢无法通过自检，沿平台信号链找到失联节点。', workload: 'boot-check', component: 'motherboard', faultAmount: 85, expected: '主板', scanRoute: ['motherboard', 'firmware', 'storage'] },
  { world: 'case', name: '机箱风道受阻', focus: '打开被堵塞的风道，为过热的整机恢复散热通路。', workload: 'game-1080p', component: 'case', faultAmount: 65, patchWear: 5, expected: '散热', scanRoute: ['case', 'cooling'] },
  { world: 'network', name: '延迟与丢包', focus: '清除链路上的干扰信标，让远端队友的指令准时抵达。', workload: 'network-lab', component: 'network', faultAmount: 45, patchWear: 5, expected: '网络', scanRoute: ['network', 'driver'] },
  { world: 'firmware', name: '固件阶段无法继续', focus: '固件守门节点拒绝放行，找回启动序列并打开下一道闸门。', workload: 'boot-check', component: 'firmware', faultAmount: 85, expected: 'BIOS/UEFI', scanRoute: ['motherboard', 'firmware', 'storage'] },
  { world: 'operatingSystem', name: '提交额度危机', focus: '启动链仍然完好，但战场应用无法分配运行内存。沿着固件、存储和系统遥测找到真正卡住出击的环节。', workload: 'game-1080p', component: 'operatingSystem', faultAmount: 0, expected: '操作系统', scanRoute: ['firmware', 'storage', 'operatingSystem'], virtualMemory: { physicalMemoryGb: 32, pagingFileCapacityGb: 0.5, commitChargeGb: 38, fieldPatchCapacityGb: 8, recoveredCapacityGb: 32 } },
  { world: 'driver', name: '设备驱动未就绪', focus: '唤醒沉睡的设备节点，打通系统与硬件之间的最后一段链路。', workload: 'boot-check', component: 'driver', faultAmount: 85, expected: '驱动', scanRoute: ['operatingSystem', 'driver'] },
  { world: 'display', name: '输出设备限制刷新率', focus: '解除显示前哨的刷新封锁，让战场画面重新跟上节奏。', workload: 'game-1080p', component: 'display', faultAmount: 55, expected: '显示器', scanRoute: ['gpu', 'display'] },
];
