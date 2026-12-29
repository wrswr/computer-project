// Dimensionless budgets and illustrative readings. No device access or wall-clock input.
type Control = [label: string, ...choices: string[]]
type Gauge = [label: string, value: number, scale: number, unit: string, ok: boolean]
type Reading = { frames?: number[], meters: Gauge[], reason: string }
export type Mission = {
  scope?: 'audio' | 'radio'
  name: string
  brief: [string, string]
  controls: Control[]
  initial: [number[], number[]]
  run: (config: number[], hard: boolean) => Reading
}

export const missions: Mission[] = [
  {
    name: '内存配平',
    brief: ['核显跑图时画面卡顿。预算 4 点，至少 60 帧，保留 14 GB 工作集。', '剪辑工程增至 26 GB。预算 7 点，同时守住容量和 60 帧。'],
    controls: [['内存套装', '1×16 GB', '2×8 GB', '2×16 GB'], ['插槽分布', '同一通道', '跨 A / B 通道'], ['内存速率', '2400 MT/s', '3200 MT/s']],
    initial: [[0,0,1], [1,1,0]],
    run([kit, cross, speed], hard) {
      const channels = kit && cross ? 2 : 1
      const capacity = kit === 2 ? 32 : 16
      const work = hard ? 26 : 14
      const cost = [3,4,7][kit]
      const bandwidth = (speed ? 25.6 : 19.2) * channels
      const fps = Math.round(Math.min(72, bandwidth * 1.35) * (work > capacity ? 0.55 : 1))
      return {
        meters: [['容量', capacity, 32, 'GB', capacity >= work], ['理论带宽', bandwidth, 51.2, 'GB/s', bandwidth >= 45],
          ['场景帧率', fps, 80, 'FPS', fps >= 60], ['成本', cost, 7, '点', cost <= (hard ? 7 : 4)]],
        reason: (channels === 1 ? '只有一个通道工作。单条内存无法同时占用这台机器的两个通道。' : '两条分别接入 A、B 通道，核显和 CPU 共享的理论带宽增加。') +
          (capacity < work ? ' 工作集超过物理容量，换页造成额外等待。' : ' 容量已足够。比较同容量下的通道与速率。') +
          ' 本机模拟 DDR4，每通道 64 位，理论带宽按速率乘 8 字节再乘通道数计算。帧率还受计算能力限制。',
      }
    },
  },
  {
    name: '散热救援',
    brief: ['渲染十分钟就掉速。保住 90% 吞吐，噪声不超过 45 dB，避开热限制。', '夏天室温升至 35°C。至少保住 80% 吞吐，噪声仍不超过 45 dB。'],
    controls: [['进风', '软垫遮挡', '硬桌通风'], ['散热鳍片', '积灰', '已维护'], ['风扇', '安静', '均衡', '全速'], ['负载功耗', '65 W', '85 W', '100 W']],
    initial: [[0,0,0,2], [1,0,1,2]],
    run([air, clean, fan, mode], hard) {
      const watts = [65,85,100][mode]
      const ambient = hard ? 35 : 25
      const resistance = (82 - fan * 14 + (air ? 0 : 32) + (clean ? 0 : 24)) / 100
      const demand = Math.round(ambient + resistance * watts)
      const limit = demand >= 95
      const throughput = Math.floor(Math.min(watts, (95 - ambient) / resistance))
      const noise = [31,41,52][fan]
      return {
        meters: [['稳态温度', Math.min(95, demand), 100, '°C', !limit], ['吞吐', throughput, 100, '%', throughput >= (hard ? 80 : 90)],
          ['风噪', noise, 60, 'dB', noise <= 45]],
        reason: (limit ? '触发模拟热限制，处理器降低功耗来控制温度。' : '尚未触发热限制。') +
          ' 稳态温升约等于发热功率乘热阻。堵住风道或积灰会增加热阻。试试固定功耗只改善通风，再观察风噪。95°C 仅是这台虚拟机的控制点。',
      }
    },
  },
  {
    name: '直播保帧',
    brief: ['观众说卡，主播却很流畅。保留 1080p 直播和至少 90 FPS 游戏，合成与编码均不得超载。', '加入动态叠层后，两条流水线都吃紧。保持 1080p 和至少 90 FPS，不能关闭叠层。'],
    controls: [['游戏限帧', '60', '90', '120', '144'], ['游戏画质', '标准', '高'], ['直播输出', '720p', '1080p'], ['编码路径', 'CPU 软件', '专用硬编']],
    initial: [[3,1,1,1], [2,1,1,0]],
    run([cap, high, hd, hardware], hard) {
      const fps = [60,90,120,144][cap]
      const gpu = Math.round(fps * (high ? 0.68 : 0.52)) + (hd ? 22 : 12) + (hard ? 22 : 0)
      const encoder = (hardware ? 44 : 86) + (hard ? 24 : 0) - (hd ? 0 : 25)
      return {
        meters: [['游戏目标', fps, 144, 'FPS', fps >= 90], ['输出', hd ? 1080 : 720, 1080, 'p', !!hd],
          ['渲染需求', gpu, 150, '%', gpu <= 100], ['编码需求', encoder, 150, '%', encoder <= 100]],
        reason: (gpu > 100 ? '合成画面前 GPU 预算已不足，先限制游戏帧率或减轻画质。' : '渲染有余量。') +
          (encoder > 100 ? ' 编码也落后了。试试本机支持的专用编码单元。' : ' 编码可以跟上。') +
          ' 两个百分比表示各自需求与可用预算之比。硬编不能代替场景合成，网络丢帧还要另查。',
      }
    },
  },
  {
    name: '上行排队',
    brief: ['队友在瞬移。上行 20 Mbps，保持备份至少 14 Mbps，往返延迟不超过 65 ms。', '另一位家人开始视频会议。上行仍为 20 Mbps，备份至少 10 Mbps，往返延迟不超过 65 ms。'],
    controls: [['备份限速', '暂停', '10 Mbps', '14 Mbps', '18 Mbps', '20 Mbps'], ['接入方式', '拥挤 Wi-Fi', '稳定有线'], ['下载套餐', '100 Mbps', '500 Mbps']],
    initial: [[4,0,0], [3,1,0]],
    run([rate, wifi], hard) {
      const backup = [0,10,14,18,20][rate]
      const requested = backup + (hard ? 7 : 3)
      const queue = Math.min(5, Math.max(0, requested - 20))
      const delay = 30 + (wifi ? 0 : 55) + queue * 50
      return {
        meters: [['上行需求', requested, 30, 'Mbps', requested <= 20], ['备份限额', backup, 20, 'Mbps', backup >= (hard ? 10 : 14)],
          ['排队数据', queue, 5, 'Mbit', queue === 0], ['往返延迟', delay, 360, 'ms', delay <= 65]],
        reason: '从空队列开始模拟 1 秒，超出上行容量的数据积压，每 1 Mbit 需要 50 ms 排空。' +
          (wifi ? ' 本机接入稳定。' : ' 无线竞争额外增加 55 ms。') +
          ' 下载套餐不改变本题的上行容量。暂停备份虽然省流量，也会耽误交付。',
      }
    },
  },
]

export function measure(mission: Mission, config: number[], hard: boolean) {
  if (config.length !== mission.controls.length || config.some((n, i) =>
    !Number.isInteger(n) || n < 0 || n >= mission.controls[i].length - 1)) throw new Error('无效实验设置')
  const result = mission.run(config, hard)
  return { ...result, passed: result.meters.every(metric => metric[4]) }
}

export const isolation = [
  {
    name: '开机排障', task: '登录后桌面长时间无响应', action: '模拟重登',
    items: ['相册索引', '桌面日历', '壁纸轮播', '云盘助手', '录屏浮窗', '游戏助手', '笔记同步', '素材预载'],
    bad: '桌面就绪 96 秒 · 资源争用', good: '桌面就绪 14 秒 · 响应正常',
    why: '登录时多个程序同时启动，会争用磁盘和处理器。分组隔离能缩小范围，保留其余功能再重登才能验证。这里只模拟非必要启动项。',
  },
  {
    name: '网页抢修', task: '结账页面的按钮消失了', action: '重载原页面',
    items: ['深色阅读', '翻译助手', '网页标注', '字体替换', '标签整理', '图片预览', '页面缩放', '主题换肤'],
    bad: '按钮不可见 · 页面布局异常', good: '按钮可见 · 模拟下单成功',
    why: '扩展可能改写同一段页面结构或样式。排障模式通常同时改变多个条件，仍要恢复原环境逐项验证。',
  },
]

export function suspects(seed: number, pair: boolean) {
  const first = seed % 8
  return pair ? [first, (first + 3 + Math.floor(seed / 8) % 3) % 8] : [first]
}

export function reproduce(enabled: number, targets: number[]) {
  return targets.every(index => (enabled & (1 << index)) !== 0)
}
