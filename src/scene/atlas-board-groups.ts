import type { Object3D } from 'three';

const notes = {
  socket: '定位处理器并提供电气接触。接触阵列为示意，不能用于判断真实针序。',
  dimm: '缺口用于方向定位，内存通道与优先插槽应查阅主板手册。图中编号用于观察定位。',
  pcie: '物理插槽长度与实际电气通道数可能不同，需核对主板规格及通道共享条件。',
  m2: 'M.2 固定点与插槽限定安装位置。接口协议、速率和共享条件需核对手册。',
  vrm: 'VRM 将供电转换为处理器所需电压，散热块帮助散出热量。',
  power: '供电、风扇与前面板排针用途不同，实际连接须核对主板手册。',
  pcb: '焊接元件仅供观察。走线和焊点为教学示意，不代表真实网表。',
} as const;

// IDs are the suffixes of semantic nodes. Only B650M exports separate DIMM legends.
export const boardGroups = [
  { id: 'cpu-socket-am5', label: 'AM5 CPU 插座', note: notes.socket },
  { id: 'dimm-1', label: 'DDR5 内存插槽 1', note: notes.dimm },
  { id: 'dimm-2', label: 'DDR5 内存插槽 2', note: notes.dimm },
  { id: 'dimm-3', label: 'DDR5 内存插槽 3', note: notes.dimm },
  { id: 'dimm-4', label: 'DDR5 内存插槽 4', note: notes.dimm },
  { id: 'dimm-details', label: '内存槽标记', note: notes.dimm },
  { id: 'pcie-e1', label: 'PCIe 插槽 E1', note: notes.pcie },
  { id: 'pcie-e2', label: 'PCIe 插槽 E2', note: notes.pcie },
  { id: 'pcie-e3', label: 'PCIe 插槽 E3', note: notes.pcie },
  { id: 'm2-1', label: 'M.2 区域 1', note: notes.m2 },
  { id: 'm2-2', label: 'M.2 区域 2', note: notes.m2 },
  { id: 'vrm-left', label: '左侧 VRM 散热块', note: notes.vrm },
  { id: 'vrm-upper', label: '上侧 VRM 散热块', note: notes.vrm },
  { id: 'vrm-components', label: 'VRM 元件', note: notes.vrm },
  { id: 'chipset', label: '芯片组区域', note: '芯片组扩展平台的外设连接能力。具体通道分配由主板设计决定。' },
  { id: 'rear-io', label: '后置接口', note: '观察视频、网络和 USB 接口的位置。视频输出还取决于处理器与平台。' },
  { id: 'power-atx', label: '主板供电', note: notes.power },
  { id: 'power-cpu', label: 'CPU 供电', note: notes.power },
  { id: 'fan-headers', label: '风扇接口', note: notes.power },
  { id: 'sata', label: 'SATA 接口', note: 'SATA 数据接口连接存储设备，供电通常由电源线提供。部分主板存在通道共享。' },
  { id: 'usb-headers', label: 'USB 排针', note: notes.power },
  { id: 'front-headers', label: '前面板与排针', note: notes.power },
  { id: 'rtc-battery', label: 'RTC 电池', note: '电池为实时时钟等电路提供备用电力。主板具体行为以手册为准。' },
  { id: 'pcb', label: 'PCB', note: notes.pcb },
  { id: 'board-details', label: '板载元件', note: notes.pcb },
] as const;

export type BoardGroupId = typeof boardGroups[number]['id'] | 'cpu-socket-lga1700';
export type BoardGroup = { id: BoardGroupId; label: string; note: string };

export const b660Groups: readonly BoardGroup[] = boardGroups
  .filter(group => group.id !== 'dimm-details')
  .map((group): BoardGroup => {
    if (group.id === 'cpu-socket-am5') return {
      id: 'cpu-socket-lga1700', label: 'LGA1700 CPU 插座',
      note: '观察长方形压框与拉杆，再对照 AM5 插座。两者的处理器不能互换。',
    };
    if (group.id.startsWith('dimm-')) return {
      ...group, label: group.label.replace('DDR5', 'DDR4'),
      note: '先找插槽里的防呆凸键，再对照 DDR5 的缺口位置。插槽编号仅表示图中位置，安装顺序请查主板手册。',
    };
    if (group.id === 'm2-2' || group.id === 'sata') return {
      ...group, note: '这块主板的 M2_2 安装 SATA SSD 时会占用 SATA8。若硬盘消失，先核对接口共享条件。',
    };
    return group;
  });

const normalizedGroups = new Map<string, BoardGroupId>();
for (const [prefix, groups] of [['msib650m', boardGroups], ['msib660m', b660Groups]] as const) {
  for (const group of groups) normalizedGroups.set(prefix + group.id.replace(/[^a-z0-9]/g, ''), group.id);
}

export function boardGroupFor(object: Object3D): BoardGroupId | null {
  let current: Object3D | null = object;
  while (current) {
    const id = normalizedGroups.get(current.name.toLowerCase().replace(/[^a-z0-9]/g, ''));
    if (id) return id;
    current = current.parent;
  }
  return null;
}
