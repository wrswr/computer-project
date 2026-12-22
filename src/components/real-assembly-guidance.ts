import type { RealPcPartId } from '../game/real-pc-assembly';

type PartGuidance = {
  interfaceLabel: string;
  install: string;
  remove: string;
  reason: string;
  pathHint?: string;
};

export const REAL_PC_PART_GUIDANCE: Record<RealPcPartId, PartGuidance> = {
  sidePanel: {
    interfaceLabel: '机箱侧板',
    install: '对齐侧板导轨或卡位，再锁紧固定件。',
    remove: '先松开固定件，再托住侧板取下。',
    reason: '侧板隔开机箱内部。工坊在内部部件和线束就位后才允许合上侧板。',
  },
  backPanel: {
    interfaceLabel: '背线仓盖板',
    install: '先把线束收进背线仓，再合上盖板。',
    remove: '托住盖板打开背线仓，露出供电线束。',
    reason: '背板盖住走线仓。先开盖才能取出线束，装回时要避免夹线。',
  },
  motherboard: {
    interfaceLabel: '机箱铜柱与主板安装孔',
    install: '对齐后置接口和铜柱，再固定主板。',
    remove: '松开主板螺丝后，托住边缘抬离铜柱。',
    reason: '主板连接处理器、内存和扩展卡。铜柱支撑电路板，避免板背贴上金属机箱。',
  },
  cpu: {
    interfaceLabel: 'CPU 插座',
    install: '对齐角标和缺口，垂直轻放，再扣好压框。',
    remove: '移开散热器后打开压框，握住 CPU 边缘垂直提起。',
    reason: 'CPU 负责执行指令。斜放或拖动可能损伤触点，先固定 CPU 才能压上散热器。',
  },
  memory: {
    interfaceLabel: 'DIMM 内存槽',
    install: '打开槽扣，对齐缺口并垂直压入，检查卡扣。',
    remove: '拨开可动卡扣，握住内存边缘，平稳拔出。',
    reason: '内存保存运行中的数据。缺口限定方向，半插容易造成接触不稳或无法启动。',
    pathHint: '场景路线先在槽位上方对正，再沿主板法向接近。路径为教学近似，卡扣未单独活动。',
  },
  storage: {
    interfaceLabel: 'M.2 SSD 插槽',
    install: '对齐键位后斜向入槽，放平并用对应固定点锁住。',
    remove: '解除螺丝或卡扣，沿模块抬起的方向退出。',
    reason: 'SSD 保存系统和文件。先让金手指充分入槽，再固定尾端，避免模块翘起。',
  },
  cooler: {
    interfaceLabel: 'CPU 散热器扣具',
    install: '在已固定的 CPU 上对齐扣具，均匀锁紧。',
    remove: '先断开风扇线，松开扣具，再小心分离散热器。',
    reason: '散热器把热量从 CPU 带走。均匀固定有助于底座接触，拆 CPU 前须先移开散热器。',
  },
  psu: {
    interfaceLabel: '机箱电源仓',
    install: '对齐进风口与机箱通风位，再固定电源。',
    remove: '关机并拔外接电源线，解除线束后托住电源取出。',
    reason: '电源为整机供电。工坊先固定电源再装主板，线束在内部部件就位后接入。',
  },
  gpu: {
    interfaceLabel: 'PCIe x16 插槽与机箱挡板',
    install: '对齐插槽和挡板，均匀压入，再固定挡板。',
    remove: '拔下辅助供电、松开挡板并解锁槽扣，再托起显卡。',
    reason: '显卡负责渲染。槽扣和挡板固定卡身，显卡要求的辅助供电也需接好。',
    pathHint: '场景路线先抬离安装区域，再高位对正并靠近插槽；未模拟真实卡扣、螺丝或碰撞。',
  },
  powerCabling: {
    interfaceLabel: 'ATX 24-pin · CPU/EPS · 显卡辅助供电',
    install: '先核对线束与插座，再对齐键位和卡扣接入。',
    remove: '按住接头卡扣，捏住插头拔出，避免拉扯线材。',
    reason: '24-pin 给主板供电，CPU/EPS 给处理器供电回路供电。显卡辅助供电按显卡型号选线，EPS 与 PCIe 8-pin 不可互换。模组电源须用该型号明确兼容的线束。',
  },
};
