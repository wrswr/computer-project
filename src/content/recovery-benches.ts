import type { RepairBench } from './repair-benches'

export const recoveryBenches: RepairBench[] = [
  {
    name: '阵列容错',
    brief: ['两块 2 TB 工作盘，至少要存 1.5 TB。模拟任意一盘离线后仍能读到整个项目。', '一盘离线后操作员又误删工程。要求业务仍在线，还能找回误删前版本。'],
    controls: [['事前布局', 'RAID 0 条带', 'RAID 1 镜像'], ['事前保护', '只保留当前内容', '独立版本备份'], ['演练故障', 'A 盘离线', 'B 盘离线']],
    initial: [[0,0,0],[1,0,1]],
    probes: ['模拟一盘离线', '打开工程'],
    run([mirror, history, disk], hard) {
      return [
        [!!mirror, (disk ? 'B' : 'A') + ' 离线 · ' + (mirror ? '镜像降级运行，原可用容量 2 TB' : '4 TB 条带卷缺少部分数据，业务中断')],
        [!!mirror && (!hard || !!history), !mirror ? '即便有备份，工作卷也已停机' : !hard ? '剩余盘可完整读取' :
          history ? '工作卷中的删除已生效，独立备份可恢复' : '幸存盘也只保留当前状态，找不到历史文件'],
      ]
    },
    lesson: '镜像保护单盘失效时的可用性。误删与逻辑损坏需要独立历史版本。此处从事前快照模拟，没有在故障盘上重建阵列。',
  },
  {
    name: '坏盘分诊',
    brief: ['SMART 待定扇区增加且读文件报错。保留原盘，找回可读部分并标记缺口。', '盘体反复异响并掉线，且只有一份重要数据。停止通电，保留线索交专业机构。'],
    controls: [['模拟接机', '继续常规使用', '只读保全', '停机封存'], ['处置', '只查看健康分', '分析既有镜像副本', '附日志转专业恢复']],
    initial: [[0,0],[1,1]],
    probes: ['读取已有日志', '核对交付物'],
    run([state, action], hard) {
      const protectedSource = state === (hard ? 2 : 1)
      const correct = action === (hard ? 2 : 1)
      return [
        [protectedSource, (hard ? '历史记录 · 机械异响，反复掉线，无镜像' : '历史记录 · 待定扇区 2 → 18，已有只读镜像') + ' · ' + ['原盘在用','原盘只读','原盘断电'][state]],
        [protectedSource && correct, !protectedSource ? '先按风险保护原件' : !correct ? '单凭健康分或不匹配的处置无法交付' :
          hard ? '封存原件与故障时间线，未再尝试读取' : '副本 98/100 文件完整，2 个缺块文件单独列出'],
      ]
    },
    lesson: '待定扇区是风险信号，不能推导出丢失多少文件。区分已有副本上的逻辑恢复和有机械异常的原件处置。不能承诺全部找回。',
  },
  {
    name: '分区对齐',
    brief: ['在空白模拟盘上布局。物理扇区 4 KiB，保证每个连续的 4 KiB 逻辑块只跨一个物理扇区。', '增加每条带单元 64 KiB 的阵列层。分区起点要同时对齐 4 KiB 和条带单元。'],
    controls: [['模拟起点', '63 扇区', '72 扇区', '2048 扇区'], ['逻辑扇区规格', '本盘 512 B', '误用 4096 B']],
    initial: [[0,0],[1,0]],
    probes: ['查设备几何', '映射第一个块'],
    run([offset, unit], hard) {
      const start = [63,72,2048][offset] * (unit ? 4096 : 512)
      const rest = start % 4096
      return [
        [!unit, '设备报告 512 B 逻辑 / 4096 B 物理 · 按当前选项推算起点 ' + start + ' B'],
        [!unit && !rest && (!hard || !(start % 65536)), '4 KiB 对齐余数 ' + rest + ' B · 涉及 ' + (rest ? 2 : 1) + ' 个物理扇区' + (hard ? ' · 条带偏移 ' + start % 65536 + ' B' : '')],
      ]
    },
    lesson: '起始字节偏移等于逻辑扇区号乘逻辑扇区大小。对齐可以避免本例的额外跨界，实际性能还取决于设备。仅演示空盘，不移动现有分区。',
  },
]

export const backupBenches: RepairBench[] = [
  {
    name: '误删回溯',
    brief: ['下午两点误删。恢复最后一次完整保存的版本到独立盘，保留原位置。', '删除前文件已经损坏。根据最后一次正常保存记录恢复，不能把损坏内容带回去。'],
    controls: [['备份时间线', '09:00', '13:00', '15:00'], ['恢复目标', '独立恢复盘', '原位置'], ['验收', '只查文件名', '校验清单并试开']],
    initial: [[2,0,1],[1,1,0]],
    probes: ['比对版本清单', '隔离区试开'],
    run([version, dest, check], hard) {
      const wanted = hard ? 0 : 1
      const sound = version === 0 || (version === 1 && !hard)
      return [
        [version === wanted, ['早间草稿完整',hard ? '午间副本校验不符' : '午间定稿完整','删除已同步，文件不存在'][version] +
          (hard ? ' · 12:50 首次报告损坏' : ' · 13:00 最后正常保存')],
        [!dest && !!check && sound, dest ? '拦截覆盖原位置' : !check ? '目录存在不能证明文件完整' : sound ? '独立副本可打开，清单一致' : '缺失或损坏，不能交付'],
      ]
    },
    lesson: '版本历史能回到误操作之前。最新一份也可能已经损坏，用事件时间线和可信清单共同决定恢复点。',
  },
  {
    name: '灾备演练',
    brief: ['办公室整机丢失。保留本机工作副本，要求有可用于异地恢复的副本，最多丢 4 小时的编辑。', '同步目录中的坏文件已扩散了 18 小时。异地必须有损坏前 4 小时内的历史版本。'],
    controls: [['额外副本', '同机另一分区', '异地独立存储'], ['快照间隔', '24 小时', '4 小时', '1 小时'], ['历史保留', '只留最新', '12 小时', '48 小时']],
    initial: [[0,1,0],[1,0,1]],
    probes: ['模拟失去主机', '枚举可恢复点'],
    run([remote, interval, retain], hard) {
      const gap = [24,4,1][interval]
      const limit = [0,12,48][retain]
      const age = hard ? (Math.floor(18 / gap) + 1) * gap : 0
      const available = !!remote && age <= limit
      return [
        [!!remote, remote ? '异地仓库可访问，按固定间隔成功生成快照' : '同一台主机的两个分区一起丢失'],
        [available && gap <= 4, !available ? '没有可访问的正常版本' : (hard ? '最近正常副本距今 ' + age + ' 小时 · ' : '') + '最坏编辑损失上界 ' + gap + ' 小时'],
      ]
    },
    lesson: '备份位置决定同一事故能否同时毁掉副本。间隔决定可能丢掉多少新工作，保留期决定多久以后还可回退。本题假定丢机前刚完成快照，按最坏间隔验收。',
  },
]
