type Reading = [pass: boolean, log: string]
export type RepairBench = {
  name: string
  brief: [string, string]
  controls: [string, ...string[]][]
  initial: [number[], number[]]
  probes: [string, string]
  run: (config: number[], hard: boolean) => [Reading, Reading]
  lesson: string
}

export const repairs: RepairBench[] = [
  {
    name: '主板走线',
    brief: ['加装 M.2 后素材盘消失。保留两块盘，找到能同时工作的接口。', '换成 SATA 协议的 M.2。客户还要保留原 SATA 素材盘，两个插槽外形一致。'],
    controls: [['系统 SSD · 模拟断电换槽', 'M.2_1', 'M.2_2', '暂时移除'], ['素材盘数据线', 'SATA_1', 'SATA_5', 'SATA_6']],
    initial: [[1,2], [0,1]],
    probes: ['查本板通道表', '冷启动枚举'],
    run([slot, sata], hard) {
      const supported = slot === 1 || (slot === 0 && !hard)
      const disk = slot !== 1 || sata === 0
      return [
        [supported, '本板 M.2_1 仅 NVMe，M.2_2 兼容两种协议，占用时禁用 SATA_5 和 6。当前 SSD 为 ' + (hard ? 'SATA' : 'NVMe') + '。'],
        [supported && disk, '系统盘' + (supported ? '在线' : '未检出') + ' · 素材盘' + (disk ? '在线' : '未检出') + ' · 保留原数据。'],
      ]
    },
    lesson: '先区别协议不匹配和通道互斥。这里的编号只属于这块虚拟板，真实板型要核对各自手册，盘消失时不要先格式化。',
  },
  {
    name: 'BIOS 引导',
    brief: ['装了双系统后总进旧桌面。目标是连续两次启动都进入工作盘 A。', '工作盘移到了 B。维修员临时选过 B，看似修好，断电后又回到 A。'],
    controls: [['一次性启动菜单', '跟随保存项', '仅本次 A', '仅本次 B'], ['UEFI 保存的第一启动项', '旧工具 U 盘', '引导管理器 A', '引导管理器 B']],
    initial: [[0,2], [2,1]],
    probes: ['模拟首次开机', '再断电冷启'],
    run([override, saved], hard) {
      const target = hard ? 2 : 1
      function boot(entry: number): Reading {
        return [entry === target, ['进入维护工具', '引导 A', '引导 B'][entry] + ' · ' + (entry === target ? '工作桌面已加载' : '未到工作桌面')]
      }
      return [boot(override || saved), boot(saved)]
    },
    lesson: '临时选择只影响一次启动。固件识别硬盘与存在可启动的引导项也是两件事。此处两盘各自具有有效的 UEFI 引导项。',
  },
  {
    name: '驱动回退',
    brief: ['升级显示驱动后外屏不亮。保持扩展桌面，验证开机和唤醒两个场景。', '换了新扩展坞。旧版能亮却无法从睡眠恢复，新版仍有直连显示回归问题并影响此坞。'],
    controls: [['虚拟签名驱动包', '当前版 3.0', '回退版 2.8', '机型适配版 3.1'], ['显示模式', '仅内屏', '扩展'], ['交付链路', '直连', '经扩展坞']],
    initial: [[0,1,0], [1,1,1]],
    probes: ['开机检测', '合盖再唤醒'],
    run([driver, extend, dock], hard) {
      const route = !!dock === hard
      const visible = driver !== 0 && !!extend
      const wake = visible && !(dock && driver === 1)
      return [
        [visible && route, (!extend ? '输出被关闭' : visible ? '两屏均亮' : '更新后外屏未被枚举') + (route ? ' · 原链路' : ' · 请恢复客户原链路')],
        [wake && route, !visible ? '没有外屏信号' : wake ? '扩展窗口正常恢复' : '唤醒事件后扩展坞显示链路丢失'],
      ]
    },
    lesson: '回退有助于隔离版本变化。直连成功只能缩小故障范围，客户使用扩展坞时还要在原连接方式下验证睡眠恢复。版本号均为虚构。',
  },
  {
    name: '蓝屏取证',
    brief: ['剪辑时蓝屏。取回模拟转储，分别验证内存和显卡路径，保留硬件加速。', '同样是剪辑蓝屏，最近同时换了内存配置和驱动。用证据定位，保留硬件加速。'],
    controls: [['内存配置', '标准参数', '超频配置'], ['显示驱动', '刚更新', '已知稳定版'], ['渲染路径', '硬件加速', '软件渲染']],
    initial: [[1,0,0], [1,0,0]],
    probes: ['读转储＋模拟内存检查', '重放原工程'],
    run([profile, driver, cpu], hard) {
      const memoryError = !hard && profile === 1
      const gpuError = hard && driver === 0 && !cpu
      return [
        [!memoryError, (hard ? '历史 0x116 · 显示超时恢复失败' : '历史 0x1A · 内存管理异常') +
          (memoryError ? '。当前检查出现数据不一致。' : '。本轮内存检查未报错。')],
        [!memoryError && !gpuError && !cpu, memoryError ? '渲染中断 · 数据错误复现' : gpuError ? '显卡路径再次超时' :
          cpu ? '软件渲染完成，但绕过了客户要用的加速路径' : '加速导出完成 · 原触发段通过'],
      ]
    },
    lesson: '停止代码只提示调查方向。历史转储会保留，需对照新结果。本次复测支持这项调整，不能证明某块硬件一定损坏，也不能保证永不复发。',
  },
  {
    name: '蓝牙通话',
    brief: ['开语音后音乐变闷。保留蓝牙耳机立体声，并让队友听到你。', '合盖办公，内置麦克风不可用。保持蓝牙立体声并完成双向通话。'],
    controls: [['语音输入', '耳机麦克风', '内置麦克风', 'USB 麦克风', '静音'], ['播放设备', '蓝牙耳机', '机身扬声器'], ['USB 麦克风', '未连接', '已连接']],
    initial: [[0,0,0], [1,0,0]],
    probes: ['播放左右声道', '加入测试通话'],
    run([mic, speaker, usb], hard) {
      const input = mic === 0 || (mic === 1 && !hard) || (mic === 2 && !!usb)
      return [
        [!speaker, speaker ? '声音来自机身' : '通话前 · 耳机左右声道正常'],
        [!speaker && !!mic && input, (input ? '队友收到语音' : '没有有效输入') +
          (speaker ? ' · 外放' : mic === 0 ? ' · 切入免提模式，音质下降' : ' · 耳机保持立体声')],
      ]
    },
    lesson: '这套经典蓝牙设备使用耳机麦克风时会切到双向通话模式。独立麦克风可以让耳机保留高质量播放。不同协议和硬件表现可能不同。',
  },
  {
    name: '打印队列',
    brief: ['打印机自检正常，电脑发出的单据却不动。只交付一份到前台。', '前台打印机更换了网络地址，队列中还有一份旧任务。禁止重复出单。'],
    controls: [['目标队列', '前台 · 原地址', '前台 · 新地址', '仓库'], ['队列状态', '暂停', '恢复'], ['任务处理', '保留原任务', '再发一份', '取消全部']],
    initial: [[0,0,0], [0,0,0]],
    probes: ['核对设备与队列', '模拟放行作业'],
    run([queue, active, jobs], hard) {
      const right = queue === Number(hard)
      const online = right || queue === 2
      const copies = online && active ? [1,2,0][jobs] : 0
      return [
        [right, (right ? '序列号匹配前台' : online ? '在线但序列号属于仓库' : '地址无响应') + (active ? ' · 就绪模式' : ' · 暂停中')],
        [right && copies === 1, (queue === 2 ? '仓库' : '前台') + '预计出纸 ' + copies + ' 份 · 每轮从任务快照重新推演'],
      ]
    },
    lesson: '设备可用、队列选对、任务能流动是三个检查点。重复点击打印会留下多份任务，恢复连接前先核对队列。',
  },
]

export function inspectRepair(bench: RepairBench, config: number[], hard: boolean) {
  if (config.length !== bench.controls.length || bench.controls.some((choices, i) =>
    !Number.isInteger(config[i]) || config[i] < 0 || config[i] >= choices.length - 1)) throw new Error('无效维修配置')
  return bench.run(config, hard)
}
