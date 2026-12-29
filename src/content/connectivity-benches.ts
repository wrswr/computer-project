import type { RepairBench } from './repair-benches'
import type { Mission } from './bench-models'

export const routingBenches: RepairBench[] = [
  {
    name: '地址冲突',
    brief: ['两台设备都占用尾号 20。保留打印机的固定地址，让笔记本取得唯一租约。', '新设备入网后打印机又掉线。除了解除冲突，还要避免地址池下次再分配 20。'],
    controls: [['笔记本', '静态 .20', '自动租约 .35'], ['管理端地址池', '沿用现场', '排除 .20']],
    initial: [[0,0],[0,0]],
    probes: ['核对地址表', '模拟新设备加入'],
    run([lease, exclude], hard) {
      const safe = !hard || !!exclude
      return [
        [!!lease, lease ? '打印机 .20 · 笔记本 .35' : '同网段两个硬件地址争用 .20'],
        [!!lease && safe, !safe ? '地址池仍含 .20，模拟再次分配冲突' : !lease ? '排除项无法修改手工设置的静态地址' : '新设备获 .36，三台均可用'],
      ]
    },
    lesson: '地址池排除项只约束动态分配，不能改变已经手填的地址。应核对静态地址清单和租约池。',
  },
  {
    name: '路由选路',
    brief: ['办公网和无线都能联网。让 10.8.0.9 走办公网，普通网页走无线。', '无线中残留一条更具体的错误路由。调整授权的模拟路由表，保留两条连接。'],
    controls: [['两条默认路由的总代价', '有线 5 · 无线 20', '有线 20 · 无线 5'], ['办公网路由', '无', '有线 10.8.0.0/16'], ['错误的无线 /24', '沿用现场', '移除旧条目']],
    initial: [[1,0,0],[0,1,0]],
    probes: ['追踪工单地址', '追踪公网地址'],
    run([wifi, office, remove], hard) {
      const stale = hard && !remove
      const wired = !stale && (!!office || !wifi)
      return [
        [wired, stale ? '命中无线 10.8.0.0/24，比 /16 更具体' : office ? '命中办公网 /16' : '命中默认路由 · ' + (wifi ? '无线' : '有线')],
        [!!wifi, '公网只匹配两条默认路由，优先选择' + (wifi ? '无线' : '有线')],
      ]
    },
    lesson: '先看目标地址匹配的最长前缀。在这里前缀长度相同时才比较总代价，调整默认路由不能盖过更具体的匹配。',
  },
  {
    name: '代理分流',
    brief: ['公司规定外站经代理，内部门户直连。恢复二者，保留单位策略。', '浏览器能用，报表应用却读不到内网。它有独立代理配置，也要遵循同样的分流策略。'],
    controls: [['系统代理', '全部经代理', '按批准规则分流', '全部直连'], ['报表程序', '沿用系统', '固定旧代理']],
    initial: [[0,0],[1,1]],
    probes: ['对照两条请求', '生成在线报表'],
    run([system, old]) {
      return [
        [system === 1, ['内站被送往外部代理，失败','内站直连，外站经单位代理','外站缺少指定出口，失败'][system]],
        [!old && system === 1, old ? '应用仍在连接旧代理' : system === 1 ? '两份数据均已取回' : '继承了不完整的系统配置'],
      ]
    },
    lesson: '不同应用可能读取不同代理配置。检查实际生效路径，只有管理员批准的内网目标才使用直连。',
  },
  {
    name: '隧道 MTU',
    brief: ['小请求正常，大文件停住。外层上限 1500 B，封装占 60 B。选不分片的最大内层包。', '线路切换后外层上限变为 1492 B，封装仍占 60 B。保留隧道并重新找出有效上限。'],
    controls: [['内层 IP 包上限', '1400 B', '1432 B', '1440 B', '1500 B'], ['应用重试', '1 次', '3 次']],
    initial: [[3,0],[2,1]],
    probes: ['计算封装长度', '传输满尺寸包'],
    run([size, retry], hard) {
      const outer = [1400,1432,1440,1500][size] + 60
      const max = hard ? 1492 : 1500
      return [
        [outer <= max, '封装后 ' + outer + ' B · 线路允许 ' + max + ' B'],
        [outer === max, outer > max ? '禁止分片，尝试 ' + (retry ? 3 : 1) + ' 次均超限' : '成功 · 仍可增加 ' + (max - outer) + ' B'],
      ]
    },
    lesson: '这里固定封装开销并假设路径反馈失效。重复发送不能缩小数据包。真实隧道的开销和路径上限会变化，不能套用本关数值。',
  },
]

export const wifiBenches: Mission[] = [
  {
    name: '无线信道',
    brief: ['在本地允许的三个 2.4 GHz 信道中找空位。邻居占用 1 和 6，保留至少 40 Mbps。', '邻居转移到 6 和 11，卧室多了一面承重墙。调整接入点位置并保持 40 Mbps。'],
    controls: [['主信道', '1','6','11'], ['占用带宽', '20 MHz','40 MHz'], ['摆放', '角落','开阔处']],
    initial: [[0,0,0],[2,1,0]],
    run([channel, wide, moved], hard) {
      const busy = channel !== (hard ? 0 : 2)
      const noise = (busy ? 6 : 0) + (wide ? 4 : 0)
      const wall = hard && !moved ? 4 : 0
      const rate = Math.max(5, 55 + 10 * wide - 7 * noise - 6 * wall)
      return {meters: [['竞争强度',noise,10,'格',noise < 4],['遮挡',wall,5,'格',!wall],['传输',rate,70,'Mbps',rate >= 40]],
        reason:'同信道设备争用发送时间。本场景加宽会碰到更多邻居，标称带宽增加仍可能更慢。干扰与遮挡格数仅用于本局对照。'}
    },
  },
]
