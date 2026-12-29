import type { Mission } from './bench-models'

// These operating envelopes belong to the fictional lab equipment only.
export const performanceBenches: Mission[] = [
  {
    name: '电源余量',
    brief: ['显卡满载时整机重启。保留全速，预算 5 点，让持续与短时需求都通过。', '换上高功耗处理器，预算仍为 5 点。允许显卡降至 85%，保住峰值余量。'],
    controls: [['模拟替换整套电源和配套线材', '450 W · A', '650 W · B', '750 W · C'], ['显卡功率目标', '70%', '85%', '100%'], ['外设供电', '主机供电', '独立供电']],
    initial: [[0,2,0], [1,2,0]],
    run([supply, gpu, peripherals], hard) {
      const watts = [450,650,750][supply]
      const burst = [500,745,920][supply]
      const level = [70,85,100][gpu]
      const base = (hard ? 270 : 150) + (peripherals ? 0 : 45)
      const steady = base + Math.round(3.6 * level)
      const peak = base + Math.round(5.4 * level)
      const price = [2,4,7][supply] + peripherals
      return { meters: [
        ['持续需求 / ' + watts + ' W', steady, 800, 'W', steady <= watts],
        ['短时需求 / ' + burst + ' W', peak, 950, 'W', peak <= burst],
        ['功率目标', level, 100, '%', level >= (hard ? 85 : 100)],
        ['预算', price, 8, '点', price <= 5],
      ], reason: (steady > watts ? '持续负载已超额。' : peak > burst ? '平均功耗能过关，瞬时尖峰仍超出这台电源的模拟能力。' : '本轮两档供电均有余量。') +
        ' 短时上限来自题设，无法只凭额定瓦数推断。重启还可能由温度或驱动引起。仅模拟整套更换，不拆电源、不混用模组线。' }
    },
  },
  {
    name: '电池续航',
    brief: ['出差要做 3 小时演示。保持至少中等亮度，不换电池。', '旧电池满充只剩 30 Wh。要求 4 小时演示和中等以上亮度，可申请更换。'],
    controls: [['电池报告 · 设计 60 Wh', '现用电池', '换新 60 Wh'], ['亮度', '低', '中', '高'], ['后台导出', '继续', '延后'], ['图形模式', '独显常驻', '集显演示']],
    initial: [[0,2,0,0], [0,1,1,1]],
    run([fresh, light, defer, integrated], hard) {
      const full = fresh ? 60 : hard ? 30 : 54
      const draw = 8 + [1,4,8][light] + (defer ? 0 : 12) + (integrated ? 0 : 9)
      const hours = Math.floor(full / draw * 10) / 10
      return { meters: [
        ['满充容量', full, 60, 'Wh', !!hard || !fresh],
        ['平均功耗', draw, 40, 'W', draw * (hard ? 4 : 3) <= full],
        ['亮度档位', light + 1, 3, '档', light >= 1],
        ['预计续航', hours, 7, '小时', hours >= (hard ? 4 : 3)],
      ], reason: '满充容量是设计值的 ' + Math.round(full / 60 * 100) + '%。电量显示 100% 只表示当前可用容量已充满。用 Wh 除以平均 W 估算小时数，真实负载会波动。' +
        (fresh && !hard ? ' 本单不允许更换电池。' : ' 比较延后导出与切换显卡能节省多少瓦。') }
    },
  },
  {
    name: '显存调度',
    brief: ['穿过新城区就卡一下。8 GB 显卡留给游戏 7 GB，保持至少 85% 渲染比例和中等纹理，长帧不超过 20 ms。', '录制回放后游戏预算降到 6 GB。保留中等纹理和至少 85% 比例，长帧仍须控制在 20 ms 内。'],
    controls: [['纹理池', '低', '中', '超高'], ['渲染比例', '70%', '85%', '100%'], ['额外反射', '关闭', '开启']],
    initial: [[2,2,0], [1,2,1]],
    run([texture, size, reflections], hard) {
      const budget = hard ? 6 : 7
      const ratio = [70,85,100][size]
      const used = 1 + [1,3,5][texture] + [1,1.5,2.5][size] + reflections
      const waiting = Math.max(0, used - budget) * 22
      const time = [10,14,18][size] + reflections * 6 + waiting
      return { meters: [
        ['驻留需求 / ' + budget + ' GB', used, 10, 'GB', used <= budget],
        ['纹理档位', texture + 1, 3, '档', texture >= 1],
        ['渲染比例', ratio, 100, '%', ratio >= 85],
        ['长帧耗时', time, 110, 'ms', time <= 20],
      ], reason: '场景绘制 ' + (time - waiting) + ' ms，资源迁移等待 ' + waiting + ' ms。纹理池影响驻留需求，渲染比例也改变像素计算量。超过预算时本模型加入迁移等待，真实设备仅凭分配量不能判定卡顿原因。' }
    },
  },
]
