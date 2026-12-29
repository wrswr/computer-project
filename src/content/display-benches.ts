import type { Mission } from './bench-models'

export const pagingBenches: Mission[] = [
  {
    name: '虚拟内存',
    brief: ['16 GiB 内存，工程峰值提交 22 GiB。保留至少 2 GiB 提交余量和 8 GiB 磁盘空闲。', '工程峰值提交 28 GiB。保留相同余量，后台工程可以保存后退出，不能增加硬件。'],
    controls: [['模拟分页文件', '4 GiB','8 GiB','12 GiB','16 GiB'], ['后台工程', '保留','保存后退出']],
    initial: [[0,0],[1,0]],
    run([file, close], hard) {
      const page = (file + 1) * 4
      const limit = 16 + page
      const demand = (hard ? 28 : 22) - close * 6
      const free = 20 - page
      return { meters: [['峰值提交',demand,32,'GiB',demand <= limit],['提交上限',limit,32,'GiB',limit - demand >= 2],['磁盘空闲',free,20,'GiB',free >= 8]],
        reason:'本局按物理内存加分页文件估算提交上限，余量 ' + (limit - demand) + ' GiB。提交量和当前驻留内存不同。扩大分页文件不会让磁盘拥有内存的速度，题设数值不用于真实系统配置。' }
    },
  },
]

export const displayBenches: Mission[] = [
  {
    name: 'HDR 链路',
    brief: ['本屏的 HDR 交付要求是 1440p、10 位 RGB、刷新率至少 120 Hz。可用视频预算 16 Gbit/s。', '切换到 4K HDR 制作，保留 10 位和至少 60 Hz。经过旧坞后可用视频预算只有 12 Gbit/s。'],
    controls: [['分辨率', '2560×1440','3840×2160'], ['刷新率','60 Hz','120 Hz','144 Hz'], ['输出配置','8 位 SDR','10 位 HDR'], ['信号路径','经坞','高带宽直连']],
    initial: [[0,2,1,0],[1,0,1,0]],
    run([uhd, speed, hdr, direct], hard) {
      const hz = [60,120,144][speed]
      const bits = hdr ? 10 : 8
      const load = (uhd ? 3840*2160 : 2560*1440) * hz * bits * 3 / 1e9
      const max = direct ? 22 : hard ? 12 : 16
      return { meters: [['有效数据 / ' + max + ' Gbit/s',+load.toFixed(2),38,'Gbit/s',load <= max],
        ['垂直像素',uhd ? 2160 : 1440,2160,'行',!!uhd === hard],['刷新率',hz,144,'Hz',hz >= (hard ? 60 : 120)],['每通道色深',bits,10,'位',!!hdr]],
        reason:'有效数据量按像素数 × 刷新率 × 三通道 × 每通道位数估算。预算已预扣传输开销，不模拟压缩。本题两端支持 HDR，现实中仅有 10 位色深还不够。'}
    },
  },
  {
    name: '画面撕裂',
    brief: ['固定 60 Hz 的屏幕在快速转身时出现横向断层。保持每秒 60 帧完整画面。', '新屏支持 48–120 Hz 可变刷新。保持至少 90 个完整帧，用可变刷新并避免超出同步范围。'],
    controls: [['帧率上限','45','60','100','144'], ['呈现方式','不同步','固定垂直同步','可变刷新']],
    initial: [[3,0],[3,2]],
    run([cap, mode], hard) {
      const fps = [45,60,100,144][cap]
      const max = hard ? 120 : 60
      const active = !!hard && mode === 2 && fps >= 48 && fps <= max
      const sync = mode === 1 || active
      const output = Math.min(fps,max)
      return { meters: [['显示上限',output,144,'帧/秒',output >= (hard ? 90 : 60)],['同步生效',Number(sync),1,'项',sync],
        ['目标模式',Number(hard ? active : mode === 1),1,'项',hard ? active : mode === 1]],
        reason: (sync ? '刷新边界切换帧。' : '本局没有同步保护，扫描途中换帧可能撕裂。') +
          ' 帧率上限限制产出速度，无法单独保证切换时机。这里关闭了超范围补偿和低帧率补偿。'}
    },
  },
  {
    name: '录屏节奏',
    brief: ['交付 60 FPS 视频，游戏至少 90 FPS。等间隔取帧，避免快慢交替。', '交付 30 FPS 教程，游戏至少 60 FPS，源帧率不可超过 100 FPS 的设备预算。'],
    controls: [['稳定源帧率','60','90','120','144'], ['录制输出','30 FPS','60 FPS']],
    initial: [[3,1],[3,0]],
    run([source, target], hard) {
      const fps = [60,90,120,144][source]
      const record = target ? 60 : 30
      const frames = Array.from({length:7},(_, n) => Math.floor(n * fps / record))
      const gaps = frames.slice(1).map((frame, i) => frame - frames[i])
      return {frames, meters: [['来源',fps,144,'FPS',fps >= (hard ? 60 : 90) && (!hard || fps <= 100)],['交付',record,60,'FPS',record === (hard ? 30 : 60)],
        ['相邻步长差',Math.max(...gaps)-Math.min(...gaps),2,'帧',fps % record === 0]],
        reason:'连续取帧间隔为 ' + gaps.join(' · ') + '。本实验固定时钟、无插帧，每次取最近已完成帧。步长交替时，匀速运动也可能不均匀。实际还要检查渲染与编码掉帧。'}
    },
  },
]
