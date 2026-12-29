import type { Mission } from './bench-models'
import type { RepairBench } from './repair-benches'

export const networkBenches: RepairBench[] = [
  {
    name: '千兆只跑百兆',
    brief: ['千兆宽带只测到 94 Mbps。先恢复本地千兆链路，再用局域网大文件验证至少 100 MB/s。', '换了新网线还是百兆。查清交换机端口和网卡配置，恢复本地千兆，保留自动协商。'],
    controls: [['网卡', '自动协商', '限制百兆'], ['跳线', '原线', '已验证四对线'], ['交换端口', '端口 1', '端口 2']],
    initial: [[0,0,0],[1,1,1]],
    probes: ['读端口与线对', '本地传输 1 GB'],
    run([nic, cable, port], hard) {
      const pairs = hard || cable ? 4 : 2
      const ceiling = port ? 100 : 1000
      const speed = nic || pairs < 4 || port ? 100 : 1000
      return [
        [speed === 1000, '导通 ' + pairs + ' 对 · 对端上限 ' + ceiling + ' Mbps · 链路 ' + speed + ' Mbps'],
        [speed === 1000, speed === 1000 ? '实传约 112 MB/s · 约 9 秒' : '实传约 11.5 MB/s · 约 87 秒，未经过互联网'],
      ]
    },
    lesson: '本题的千兆双绞线链路需要四对线。整条路径受最慢一环限制。除以 8 可把 Mbps 换算为 MB/s，协议开销还会再占一部分。',
  },
  {
    name: '地址租约',
    brief: ['新笔记本连上无线却没有 IPv4 网关。给它拿到办公网租约，访问内网工单。', '老电脑还在线，新设备却拿不到地址。你是模拟管理员，只可启用已预留的空闲地址段，不能踢掉在线用户。'],
    controls: [['接入点', '办公网', '隔离测试网'], ['地址池', '原范围', '加入授权段'], ['客户端', '自动获取', '保留旧网静态地址']],
    initial: [[1,0,0],[0,0,0]],
    probes: ['模拟申请租约', '查网关与内网'],
    run([isolated, expanded, manual], hard) {
      const free = (hard ? 0 : 6) + expanded * 8
      const ok = !isolated && !manual && free > 0
      return [
        [ok, manual ? '静态地址 192.168.9.10，未申请租约' : isolated ? '测试网没有 DHCP 响应，自动配置 169.254.2.8' :
          '申请前可用 ' + free + ' 个地址 · ' + (ok ? '已租用 10.0.0.81' : '地址池已满，自动配置 169.254.2.8')],
        [ok, ok ? '网关 10.0.0.1 可达 · 内网工单正常' : '无可用办公网网关 · 内网不可达'],
      ]
    },
    lesson: '链路接通和获得地址是两步。169.254 开头的本地链路地址是线索，还要查接入网和租约池。此题只模拟 IPv4，真实设备也可能通过 IPv6 联网。',
  },
  {
    name: '证书时间线',
    brief: ['多个网站提示证书日期错误。校准本机时钟并验证两个站点，保留完整证书检查。', '只有客户站报错。对照第二台设备，找出需要站点管理员处理的环节，不能靠改日期绕过。'],
    controls: [['本机时钟', '沿用本机', '同步可信时间'], ['显示时区', '本地', 'UTC'], ['站点管理员', '保留部署', '部署已续期证书']],
    initial: [[0,0,0],[0,0,0]],
    probes: ['对照可信时刻', '双设备访问'],
    run([sync, zone, renewed], hard) {
      const clock = !!sync || hard
      const valid = !hard || !!renewed
      return [
        [clock, '参考 2026-06-10 12:00 UTC · 本机 ' + (clock ? '2026' : '2024') + '-06-10 ' + (zone ? '12:00 UTC' : '20:00 UTC+8')],
        [clock && valid, '对照站 · ' + (clock ? '两机通过' : '仅本机未到生效日') + '。客户站 · ' +
          (!valid ? '证书已于 2026-05-01 到期，两机均失败' : clock ? '两机通过' : '仅本机未到生效日')],
      ]
    },
    lesson: '时区影响显示，证书有效期比较的是实际时刻。多站只在一台机器失败要对照时钟。单站跨设备过期应由网站维护者处理。',
  },
]

export const desktopBenches: RepairBench[] = [
  {
    name: '机箱开关',
    brief: ['主板待机灯亮，按开机键没反应。按这块虚拟主板的丝印恢复电源和重启两个按键。', '换线后开机键仍失灵。对照按键通断与接头位置，交付时两个按钮都要各司其职。'],
    controls: [['断电模拟 · 前面板插头', '两组互换', '按丝印对应', '只接电源键'], ['电源键组件', '原件', '已验证备件']],
    initial: [[0,0],[2,0]],
    probes: ['断电核对通断', '模拟开机和复位'],
    run([wiring, spare], hard) {
      const contact = !!spare || !hard
      return [
        [contact && wiring === 1, (contact ? '电源键按下导通' : '按下仍开路') + ' · ' +
          ['PWR SW 接到 RESET，RESET SW 接到 PWR', 'PWR 和 RESET 分别对应', 'RESET SW 未接'][wiring]],
        [contact && wiring === 1, !contact ? '开机键断路' : ['开机键无反应，复位键反而启动', '开机成功，模拟复位通过', '可开机，复位键无反应'][wiring]],
      ]
    },
    lesson: '待机灯只能证明部分供电存在。先区分开关触点与接线问题，再核对具体机型的主板图示。这里没有模拟短接或带电插拔。',
  },
  {
    name: '离线交付',
    brief: ['演示文件明明在目录里，飞机上却打不开。离线前准备好 3 GB 幻灯和 5 GB 关联视频。', '出发前只剩 6 GB 空间。源素材另有完整副本，允许清理 4 GB 可再生成的预览缓存。离线演示不能缺视频。'],
    controls: [['云端文件', '仅占位', '仅下载幻灯', '整包始终保留'], ['同步', '暂停中', '联网同步完成后出发'], ['预览缓存', '保留', '清理可再生缓存']],
    initial: [[0,1,0],[1,0,0]],
    probes: ['核对本地副本', '断网播放到片尾'],
    run([mode, online, clear], hard) {
      const room = (hard ? 6 : 12) + clear * 4
      const local = !online || !mode ? 0 : mode === 2 && room >= 8 ? 8 : 3
      return [
        [local === 8, '同步前可用 ' + room + ' GB · 本地已有 ' + local + '/8 GB · ' +
          (!online ? '同步暂停' : mode === 2 && room < 8 ? '视频空间不足' : '目录可见两项')],
        [local === 8, ['幻灯只有占位符，无法加载', '首页可见，视频缺失', '幻灯和片尾视频离线播放成功'][local === 8 ? 2 : local === 3 ? 1 : 0]],
      ]
    },
    lesson: '目录中的名称可以只是占位符。同步完成与本地空间都要核对，关联素材也要断网实测。本题每轮都从出发前未下载的快照开始。',
  },
  {
    name: '半夜唤醒',
    brief: ['睡眠后刚挪一下桌子，电脑就醒。保留键盘唤醒，排除误触。', '每天凌晨两点自动唤醒。保留键盘唤醒与每日备份，把备份安排在白天。'],
    controls: [['鼠标唤醒', '允许', '禁止'], ['备份计划', '凌晨 2 点', '午间 12 点', '取消'], ['键盘唤醒', '允许', '禁止']],
    initial: [[0,1,0],[1,0,0]],
    probes: ['读取上次唤醒源', '模拟过夜与晨检'],
    run([mouse, backup, keyboard], hard) {
      const woke = hard ? !backup : !mouse || !backup
      return [
        [!woke, (hard ? '历史 · 02:00 备份计时器' : '历史 · 23:12 鼠标移动') +
          '。当前夜间计时器 ' + (backup ? '无' : '1 个') + '，鼠标唤醒' + (mouse ? '关' : '开')],
        [!woke && !keyboard && backup === 1, (woke ? '夜间被唤醒' : '整夜休眠') +
          (keyboard ? ' · 键盘无法唤醒' : ' · 键盘可唤醒') + (backup === 2 ? ' · 备份缺失' : ' · 备份保留')],
      ]
    },
    lesson: '上次唤醒源、允许唤醒的设备和计划计时器是三类信息。历史日志不会因调整而消失，复测还要确保正常唤醒和备份仍然可用。',
  },
]

export const signalBenches: Mission[] = [
  {
    name: '录音爆音', scope: 'audio',
    brief: ['48 kHz 录音偶尔爆音。消除缓冲超时，保持监听往返不超过 12 ms，保留人声效果。', '加入多轨伴奏后负载上升。保持同样的监听和人声要求，允许把伴奏预渲染。'],
    controls: [['每块采样数', '64', '128', '256', '512'], ['伴奏', '实时处理', '预渲染'], ['人声效果', '保留', '旁路']],
    initial: [[0,0,0],[1,0,0]],
    run([block, frozen, bypass], hard) {
      const frames = 64 * 2 ** block
      const budget = frames / 48
      const cost = (frozen ? 0.6 : hard ? 3.3 : 1.1) + (bypass ? 0.4 : 1.3)
      const latency = 2 * budget + 3
      return { meters: [
        ['单块时限', +budget.toFixed(2), 11, 'ms', cost <= budget],
        ['处理耗时', +cost.toFixed(2), 11, 'ms', cost <= budget],
        ['往返延迟', +latency.toFixed(2), 26, 'ms', latency <= 12],
        ['人声效果', bypass ? 0 : 1, 1, '路', !bypass],
      ], reason: '块时限 = 采样数 ÷ 48，每毫秒 48 个采样。往返按两个缓冲块加 3 ms 固定开销估算。' +
        (cost > budget ? '处理超过时限，波形缺口表示掉音。' : latency > 12 ? '不再掉音，但耳返落后。' : '缓冲和延迟都过关，核对人声效果。') }
    },
  },
  {
    name: '无线断点', scope: 'radio',
    brief: ['移动硬盘一拷文件，2.4 GHz 鼠标就断续。保留高速传输，使鼠标不再漏报。', '换到金属机箱背面后，接收器除了受干扰还有遮挡。保留高速传输并消除漏报。'],
    controls: [['接收器位置', '紧挨移动盘', '分离至前置口', '延长线到桌面'], ['移动盘', '高速传输', '暂停复制', '低速模式'], ['机箱位置', '桌下', '无遮挡桌面']],
    initial: [[0,0,0],[1,0,0]],
    run([receiver, drive, desk], hard) {
      const interference = drive === 0 ? [7,2,0][receiver] : 0
      const shield = hard && !desk && receiver !== 2 ? 5 : 0
      const missed = Math.max(0, interference + shield - 3)
      return { meters: [
        ['高速盘干扰', interference, 8, '格', interference <= 3],
        ['遮挡损耗', shield, 8, '格', shield <= 3],
        ['每轮漏报', missed, 10, '次', missed === 0],
        ['复制速度', [360,0,35][drive], 400, 'MB/s', !drive],
      ], reason: '本题只模拟特定摆放下的干扰。部分 USB 3 设备和线缆靠近 2.4 GHz 接收器时可能影响接收。暂停传输可作对照，最终还要边复制边操作。格数仅表示本关相对强度。' }
    },
  },
]
