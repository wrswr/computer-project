import { useState } from 'react';
import './ClinicRetestPractice.css';
import { ClinicSoftwareRecoveryPractice } from './ClinicSoftwareRecoveryPractice';
import type { ClinicCaseRecord, ClinicRecordedPart } from '../game/clinic-record';
import type { SimulationMetrics } from '../simulation/engine';

const componentNames: Record<ClinicRecordedPart['id'], string> = {
  cooling: '散热', cpu: 'CPU', gpu: 'GPU', gpuVrm: 'GPU 板载 VRM', gpuMemory: 'GPU 显存', memory: '内存', storage: '存储', psu: '电源',
  motherboard: '主板', case: '机箱',
  network: '网卡', networkCable: 'RJ45 网线', networkDriver: '网卡驱动与卸载路径', wifiAntenna: 'Wi-Fi 天线', storageLink: 'M.2 PCIe 链路', storageHeatsink: 'M.2 SSD 散热片', gpuPcieSlot: '显卡 PCIe 插槽与链路', dimmChannel: 'DIMM 插槽与内存通道', radiatorFins: '散热鳍片与防尘网', dustFilter: '机箱进风防尘网', heatPipe: 'CPU 散热热管', usbCable: 'USB 数据线', usbPdCable: 'USB-C PD 供电线缆', usbPdController: '笔记本 USB-C PD 控制器', sataCable: 'SATA SSD 数据线', gpuPowerCable: '显卡 PCIe 供电线束', cpuPowerCable: 'CPU EPS 8-pin 供电线束', atxPowerCable: 'ATX 24-pin 主板供电线束', dcJack: '笔记本 DC-in 插孔', display: '显示器', displayCable: 'DP/HDMI 视频线', displayPanelCable: '笔记本 eDP 内屏排线', displayDock: 'USB-C 显示扩展坞',
  battery: '电池', batteryManagement: '电池管理控制器（BMS）', waterPump: '水冷泵', adapter: '适配器',
  cmosBattery: 'CMOS 纽扣电池',
  firmware: 'BIOS/UEFI', operatingSystem: '操作系统', driver: '驱动与平台软件', fan: '机箱/CPU 风扇',
};

const metricDefinitions: Array<{
  label: string;
  read: (metrics: SimulationMetrics) => string;
}> = [
  { label: '有效显示帧率', read: (m) => `${formatNumber(m.fps)} FPS` },
  { label: 'GPU 渲染帧率', read: (m) => m.gpuRenderFps === undefined ? '—' : `${formatNumber(m.gpuRenderFps)} FPS` },
  { label: 'CPU 占用', read: (m) => `${formatNumber(m.cpuUtilization)}%` },
  { label: 'CPU 温度', read: (m) => `${formatNumber(m.cpuTemperature)}°C` },
  { label: 'CPU 降频', read: (m) => `${formatNumber(m.cpuThrottle)}%` },
  { label: '风扇转速', read: (m) => m.fanRpm === undefined ? '—' : `${formatNumber(m.fanRpm)} RPM` },
  { label: '水冷泵转速', read: (m) => m.waterPumpRpm === undefined ? '—' : `${formatNumber(m.waterPumpRpm)} RPM` },
  { label: '冷却液流量', read: (m) => m.coolantFlowPercent === undefined ? '—' : `${formatNumber(m.coolantFlowPercent)}%` },
  { label: '系统 CPU 性能上限', read: (m) => m.osCpuPerformanceLimitPercent === undefined ? '—' : `${formatNumber(m.osCpuPerformanceLimitPercent)}%` },
  { label: '平台驱动 CPU 策略上限（教学模型）', read: (m) => m.chipsetDriverCpuLimitPercent === undefined ? '—' : `${formatNumber(m.chipsetDriverCpuLimitPercent)}%` },
  { label: 'GPU 占用', read: (m) => `${formatNumber(m.gpuUtilization)}%` },
  { label: 'GPU VRM 温度', read: (m) => m.gpuVrmTemperatureC === undefined ? '—' : `${formatNumber(m.gpuVrmTemperatureC)}°C` },
  { label: 'GPU VRM 供电保护限幅', read: (m) => m.gpuVrmPowerLimitPercent === undefined ? '—' : `${formatNumber(m.gpuVrmPowerLimitPercent)}%` },
  { label: 'GPU 显存温度（教学模型）', read: (m) => m.gpuMemoryTemperatureC === undefined ? '—' : `${formatNumber(m.gpuMemoryTemperatureC)}°C` },
  { label: 'GPU 显存重试估计（教学模型）', read: (m) => m.gpuMemoryRetryPercent === undefined ? '—' : `${formatNumber(m.gpuMemoryRetryPercent)}%` },
  { label: '内存占用', read: (m) => `${formatNumber(m.memoryUtilization)}%` },
  { label: '系统提交需求', read: (m) => m.memoryCommitChargeGb === undefined ? '—' : `${formatNumber(m.memoryCommitChargeGb)} GB` },
  { label: '物理内存 + 分页文件提交上限（教学模型）', read: (m) => m.memoryCommitLimitGb === undefined ? '—' : `${formatNumber(m.memoryCommitLimitGb)} GB` },
  { label: '提交上限占用（教学模型）', read: (m) => m.memoryCommitPercent === undefined ? '—' : `${formatNumber(m.memoryCommitPercent)}%` },
  { label: '应用加载状态', read: (m) => m.applicationLaunchBlocked === undefined ? '—' : m.applicationLaunchBlocked ? '额度不足 · 启动阻止' : '提交额度足够' },
  { label: '显存占用', read: (m) => `${formatNumber(m.vramUtilization)}%` },
  { label: '显存溢出', read: (m) => `${formatNumber(m.gpuMemoryOverflowGb)} GB` },
  { label: '存储活动', read: (m) => `${formatNumber(m.storageActivity)}%` },
  { label: '系统盘剩余', read: (m) => `${formatNumber(m.storageFreeSpaceGb)} GB` },
  { label: 'GPU 供电限制', read: (m) => `${formatNumber(m.gpuPowerLimit)}%` },
  { label: 'GPU 供电插头接触完整度', read: (m) => m.gpuPowerConnectorIntegrityPercent === undefined ? '—' : `${formatNumber(m.gpuPowerConnectorIntegrityPercent)}%` },
  { label: 'CPU EPS 插头接触完整度（教学模型）', read: (m) => m.cpuPowerConnectorIntegrityPercent === undefined ? '—' : `${formatNumber(m.cpuPowerConnectorIntegrityPercent)}%` },
  { label: 'ATX 24-pin 主供电连接状态（教学模型）', read: (m) => m.atxMainPowerIntegrityPercent === undefined ? '—' : `${formatNumber(m.atxMainPowerIntegrityPercent)}%` },
  { label: 'VRM 温度', read: (m) => m.vrmTemperatureC === undefined ? '—' : `${formatNumber(m.vrmTemperatureC)}°C` },
  { label: 'CPU 供电限制', read: (m) => m.vrmPowerLimitPercent === undefined ? '—' : `${formatNumber(m.vrmPowerLimitPercent)}%` },
  { label: 'CMOS 备用电池', read: (m) => m.cmosBatteryVoltageV === undefined ? '—' : `${formatNumber(m.cmosBatteryVoltageV)} V` },
  { label: '断电设置保持', read: (m) => m.firmwareSettingsRetained === undefined ? '—' : m.firmwareSettingsRetained ? '正常' : '已重置' },
  { label: '网络延迟', read: (m) => `${formatNumber(m.networkLatencyMs)} ms` },
  { label: 'DNS 解析耗时', read: (m) => m.dnsResolutionMs === undefined ? '—' : `${formatNumber(m.dnsResolutionMs)} ms` },
  { label: '游戏服务器域名可达', read: (m) => m.networkServerReachable === undefined ? '—' : m.networkServerReachable ? '可达' : '不可达' },
  { label: '防火墙允许游戏服务', read: (m) => m.networkPolicyAllowsGameService === undefined ? '—' : m.networkPolicyAllowsGameService ? '允许' : '被拦截' },
  { label: '网络丢包', read: (m) => `${formatNumber(m.packetLossPercent)}%` },
  { label: '网线协商速率', read: (m) => m.networkLinkSpeedMbps === undefined ? '—' : `${formatNumber(m.networkLinkSpeedMbps)} Mbps` },
  { label: '网线误码估计', read: (m) => m.networkLinkErrorsPercent === undefined ? '—' : `${formatNumber(m.networkLinkErrorsPercent)}%` },
  { label: '网卡驱动有效吞吐', read: (m) => m.networkDriverCapacityPercent === undefined ? '—' : `${formatNumber(m.networkDriverCapacityPercent)}%` },
  { label: 'Wi-Fi 信号强度', read: (m) => m.wifiSignalDbm === undefined ? '—' : `${formatNumber(m.wifiSignalDbm)} dBm` },
  { label: 'Wi-Fi 协商速率', read: (m) => m.wifiNegotiatedSpeedMbps === undefined ? '—' : `${formatNumber(m.wifiNegotiatedSpeedMbps)} Mbps` },
  { label: 'M.2 链路带宽上限', read: (m) => m.storageLinkMaxReadMbps === undefined ? '—' : `${formatNumber(m.storageLinkMaxReadMbps)} MB/s` },
  { label: 'SSD 控制器温度', read: (m) => m.storageControllerTemperatureC === undefined ? '—' : `${formatNumber(m.storageControllerTemperatureC)}°C` },
  { label: '存储介质健康度', read: (m) => m.storageMediaHealthPercent === undefined ? '—' : `${formatNumber(m.storageMediaHealthPercent)}%` },
  { label: '存储介质重试估计', read: (m) => m.storageMediaRetryPercent === undefined ? '—' : `${formatNumber(m.storageMediaRetryPercent)}%` },
  { label: 'SSD 热降速幅度', read: (m) => m.storageThermalThrottlePercent === undefined ? '—' : `${formatNumber(m.storageThermalThrottlePercent)}%` },
  { label: 'M.2 散热片效率', read: (m) => m.storageHeatsinkEfficiencyPercent === undefined ? '—' : `${formatNumber(m.storageHeatsinkEfficiencyPercent)}%` },
  { label: '热限制吞吐上限', read: (m) => m.storageThermallyLimitedReadMbps === undefined ? '—' : `${formatNumber(m.storageThermallyLimitedReadMbps)} MB/s` },
  { label: 'GPU PCIe 链路带宽', read: (m) => m.gpuPcieLinkCapacityGbps === undefined ? '—' : `${formatNumber(m.gpuPcieLinkCapacityGbps)} GB/s` },
  { label: 'GPU PCIe 传输需求', read: (m) => m.gpuPcieTransferDemandGbps === undefined ? '—' : `${formatNumber(m.gpuPcieTransferDemandGbps)} GB/s` },
  { label: 'GPU PCIe 链路占用', read: (m) => m.gpuPcieLinkUtilizationPercent === undefined ? '—' : `${formatNumber(m.gpuPcieLinkUtilizationPercent)}%` },
  { label: '热管传热效率', read: (m) => m.heatPipeTransferEfficiencyPercent === undefined ? '—' : `${formatNumber(m.heatPipeTransferEfficiencyPercent)}%` },
  { label: '散热鳍片换热效率', read: (m) => m.heatsinkEfficiencyPercent === undefined ? '—' : `${formatNumber(m.heatsinkEfficiencyPercent)}%` },
  { label: '机箱进风量', read: (m) => m.intakeAirflowEfficiencyPercent === undefined ? '—' : `${formatNumber(m.intakeAirflowEfficiencyPercent)}%` },
  { label: '内存通道数', read: (m) => m.memoryChannelCount === undefined ? '—' : String(m.memoryChannelCount) },
  { label: '内存带宽容量 / 需求', read: (m) => m.memoryBandwidthCapacityGbps === undefined ? '—' : `${formatNumber(m.memoryBandwidthCapacityGbps)} / ${formatNumber(m.memoryBandwidthDemandGbps ?? 0)} GB/s` },
  { label: '内存带宽利用率', read: (m) => m.memoryBandwidthUtilizationPercent === undefined ? '—' : `${formatNumber(m.memoryBandwidthUtilizationPercent)}%` },
  { label: 'GPU PCIe 训练模式', read: (m) => m.gpuPcieGeneration === undefined || m.gpuPcieLaneCount === undefined ? '—' : `Gen ${formatNumber(m.gpuPcieGeneration)} ×${formatNumber(m.gpuPcieLaneCount)}` },
  { label: 'USB 外置存储链路上限', read: (m) => m.usbStorageLinkMaxReadMbps === undefined ? '—' : `${formatNumber(m.usbStorageLinkMaxReadMbps)} MB/s` },
  { label: 'SATA 数据链路上限', read: (m) => m.sataStorageLinkMaxReadMbps === undefined ? '—' : `${formatNumber(m.sataStorageLinkMaxReadMbps)} MB/s` },
  { label: '存储驱动吞吐上限', read: (m) => m.storageDriverReadCapacityMbps === undefined ? '—' : `${formatNumber(m.storageDriverReadCapacityMbps)} MB/s` },
  { label: 'SATA DMA 传输', read: (m) => m.storageDriverDmaEnabled === undefined ? '—' : m.storageDriverDmaEnabled ? '已启用' : '已关闭（PIO）' },
  { label: '游戏存档目录写入权限', read: (m) => m.applicationWriteAllowed === undefined ? '—' : m.applicationWriteAllowed ? '允许' : '被拒绝' },
  { label: '屏幕输出刷新率', read: (m) => m.displayRefreshHz === undefined ? '—' : `${formatNumber(m.displayRefreshHz)} Hz` },
  { label: '视频线刷新率上限', read: (m) => m.displayCableMaxRefreshHz === undefined ? '—' : `${formatNumber(m.displayCableMaxRefreshHz)} Hz` },
  { label: '扩展坞刷新率上限', read: (m) => m.displayDockMaxRefreshHz === undefined ? '—' : `${formatNumber(m.displayDockMaxRefreshHz)} Hz` },
  { label: '整机功耗', read: (m) => `${formatNumber(m.systemPowerW)} W` },
  { label: '电源余量', read: (m) => `${formatNumber(m.powerHeadroomW)} W` },
  { label: '游戏负载估算续航', read: (m) => m.batteryRuntimeMinutes === undefined ? '—' : `${formatNumber(m.batteryRuntimeMinutes)} 分钟` },
  { label: 'BMS 放电许可能力', read: (m) => m.batteryManagementCapacityPercent === undefined ? '—' : `${formatNumber(m.batteryManagementCapacityPercent)}%` },
  { label: '适配器可用功率', read: (m) => m.adapterAvailablePowerW === undefined ? '—' : `${formatNumber(m.adapterAvailablePowerW)} W` },
  { label: 'DC 插孔输入功率', read: (m) => m.dcInputAvailablePowerW === undefined ? '—' : `${formatNumber(m.dcInputAvailablePowerW)} W` },
  { label: 'DC 插孔接触效率', read: (m) => m.dcInputIntegrityPercent === undefined ? '—' : `${formatNumber(m.dcInputIntegrityPercent)}%` },
  { label: 'USB-C PD 线缆额定功率', read: (m) => m.usbPdCableRatedPowerW === undefined ? '—' : `${formatNumber(m.usbPdCableRatedPowerW)} W` },
  { label: 'USB-C PD 协商功率', read: (m) => m.usbPdNegotiatedPowerW === undefined ? '—' : `${formatNumber(m.usbPdNegotiatedPowerW)} W` },
  { label: '笔记本供电比例', read: (m) => m.portablePowerRatio === undefined ? '—' : `${formatNumber(m.portablePowerRatio * 100)}%` },
  { label: '稳定度', read: (m) => `${formatNumber(m.stabilityScore)} / 100` },
  { label: '启动状态', read: (m) => m.bootStatus },
  { label: '写入状态', read: (m) => m.writeFailure ? '写入失败' : '写入正常' },
];

function formatNumber(value: number) {
  return new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 1 }).format(value);
}

function gradeForScore(score: number) {
  return score >= 95 ? 'S' : score >= 85 ? 'A' : score >= 70 ? 'B' : 'C';
}

function partsFor(record: ClinicCaseRecord, condition: ClinicRecordedPart['condition']) {
  return record.parts.filter((part) => part.condition === condition);
}

function partSummary(parts: ClinicRecordedPart[]) {
  return parts.length ? parts.map((part) => componentNames[part.id]).join('、') : '无';
}

function formatCompletedAt(timestamp: number) {
  return new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).format(timestamp);
}

// Only direct observations of the named subsystem qualify. An empty list means
// the current report has no sufficiently specific metric for that component.
const retestMetricPrefixes: Record<ClinicRecordedPart['id'], string[]> = {
  cpu: ['CPU 占用', 'CPU 降频'], cooling: ['CPU 温度', 'CPU 降频'], fan: ['风扇转速'],
  waterPump: ['水冷泵转速', '冷却液流量'], heatPipe: ['热管传热效率'],
  radiatorFins: ['散热鳍片换热效率'], dustFilter: ['机箱进风量'], case: ['机箱进风量'],
  memory: ['内存占用', '系统提交需求', '提交上限占用'], dimmChannel: ['内存通道数', '内存带宽'],
  storage: ['存储介质健康度', '存储介质重试估计', '存储活动', '系统盘剩余'], storageLink: ['M.2 链路带宽上限'],
  storageHeatsink: ['M.2 散热片效率', 'SSD 控制器温度', 'SSD 热降速幅度'], sataCable: ['SATA 数据链路上限', 'SATA DMA 传输'],
  gpu: ['GPU 渲染帧率', 'GPU 占用'], gpuVrm: ['GPU VRM 温度', 'GPU VRM 供电保护限幅'],
  gpuMemory: ['GPU 显存温度', 'GPU 显存重试', '显存溢出'], gpuPcieSlot: ['GPU PCIe 训练模式', 'GPU PCIe 链路带宽'],
  gpuPowerCable: ['GPU 供电插头接触完整度'], cpuPowerCable: ['CPU EPS 插头接触完整度'],
  atxPowerCable: ['ATX 24-pin 主供电连接状态'],
  network: ['网络延迟', '网络丢包'], networkCable: ['网线协商速率', '网线误码估计'],
  networkDriver: ['网卡驱动有效吞吐'], wifiAntenna: ['Wi-Fi 信号强度', 'Wi-Fi 协商速率'],
  usbCable: ['USB 外置存储链路上限'], usbPdCable: ['USB-C PD 线缆额定功率', 'USB-C PD 协商功率'],
  usbPdController: ['USB-C PD 协商功率'], dcJack: ['DC 插孔接触效率', 'DC 插孔输入功率'],
  operatingSystem: ['系统 CPU 性能上限', '提交上限占用', '游戏存档目录写入权限'],
  driver: ['平台驱动 CPU 策略上限', '存储驱动吞吐上限', 'SATA DMA 传输'],
  firmware: ['启动状态', '断电设置保持'], motherboard: ['启动状态', 'VRM 温度', 'CPU 供电限制'],
  cmosBattery: ['CMOS 备用电池', '断电设置保持'], psu: ['电源余量'],
  battery: ['游戏负载估算续航'], batteryManagement: ['BMS 放电许可能力'], adapter: ['适配器可用功率'],
  display: ['屏幕输出刷新率'], displayCable: ['视频线刷新率上限'],
  displayPanelCable: [], displayDock: ['扩展坞刷新率上限'],
};

function RetestEvidencePractice({ record }: { record: ClinicCaseRecord }) {
  const [choice, setChoice] = useState<string | null>(null);
  const readings = metricDefinitions.map(({ label, read }) => ({ label, before: read(record.metrics.before), after: read(record.metrics.after) }))
    .filter(row => row.before !== '—' && row.after !== '—');
  const prefixes = record.parts.filter(part => part.condition === 'root').flatMap(part => retestMetricPrefixes[part.id] ?? []);
  const changed = prefixes.flatMap(prefix => readings.filter(row => row.label.startsWith(prefix)))
    .find(row => row.before !== row.after);
  const stable = readings.find(row => row.before === row.after);
  if (!changed || !stable) return null;
  const relatedPart = record.parts.find(part => part.condition === 'root' && retestMetricPrefixes[part.id].some(prefix => changed.label.startsWith(prefix)));
  const options = record.seed % 2 === 0 ? [changed, stable] : [stable, changed];
  const correct = choice === changed.label;
  return <details className="clinic-retest-practice">
    <summary>复测挑战 · 找出发生变化的读数</summary>
    <p>同一工况下，哪项读数发生了变化？箭头左侧是修复前，右侧是复测后。稳定读数用于对照，是否正常仍需结合病例解释。</p>
    <div role="group" aria-label="选择变化的复测指标">{options.map(row => <button type="button" key={row.label} aria-pressed={choice === row.label} onClick={() => setChoice(row.label)}>
      <strong>{row.label}</strong><span>{row.before} → {row.after}</span>
    </button>)}</div>
    {choice && <p role="status">{correct ? `✓ ${changed.label}由 ${changed.before} 变为 ${changed.after}。${stable.label}保持 ${stable.after}，可作稳定读数对照。${relatedPart ? `${componentNames[relatedPart.id]}的病例解释：${relatedPart.explanation}。` : ''}读数变化需结合处置记录判断。` : `${stable.label}前后均为 ${stable.after}。再比较另一项的修复前后读数。`}</p>}
    {correct && <button type="button" onClick={() => setChoice(null)}>重新观察</button>}
  </details>;
}

export function ClinicCaseRecordView({
  record,
  compact = false,
  onReplay,
  replayDisabled = false,
  replaying = false,
  replayError = '',
}: {
  record: ClinicCaseRecord;
  compact?: boolean;
  onReplay?: (record: ClinicCaseRecord) => void;
  replayDisabled?: boolean;
  replaying?: boolean;
  replayError?: string;
}) {
  const roots = partsFor(record, 'root');
  const complications = partsFor(record, 'complication');
  const normalParts = partsFor(record, 'normal');
  const changedMetrics = metricDefinitions.filter(({ read }) => read(record.metrics.before) !== read(record.metrics.after));

  return (
    <article className={'clinic-case-record' + (compact ? ' clinic-case-record-compact' : '')}>
      <header className="clinic-record-topline">
        <div>
          <strong>{record.caseId} · {formatCompletedAt(record.completedAt)}</strong>
          <small>固定工况 seed {record.seed}</small>
          <small>内容版本 · {record.contentVersion ?? '旧档案未记录'}</small>
        </div>
        <span className="clinic-record-grade">{gradeForScore(record.score)} · {record.score} 分</span>
      </header>
      <div className="clinic-record-findings">
        <div className="clinic-record-finding clinic-finding-root"><strong>病根 · {partSummary(roots)}</strong>{roots.map((part) => <small key={part.id}>{componentNames[part.id]}：{part.explanation}</small>)}</div>
        <div className="clinic-record-finding clinic-finding-complication"><strong>并发症 · {partSummary(complications)}</strong>{complications.map((part) => <small key={part.id}>{componentNames[part.id]}：{part.explanation}</small>)}</div>
        <div className="clinic-record-finding clinic-finding-normal"><strong>正常对照 · {partSummary(normalParts)}</strong>{normalParts.map((part) => <small key={part.id}>{componentNames[part.id]}：{part.beforeReading} → {part.afterReading}</small>)}</div>
      </div>
      <div className="clinic-record-treatment">
        <span>处置 · {record.repair.title}</span>
        <p>{record.repair.detail}。{record.repair.confirmation}</p>
        {record.repair.installedPart && <small>已更换：{record.repair.installedPart.name} · {record.repair.installedPart.summary}</small>}
      </div>
      <p className="clinic-record-outcome">{record.completionMessage}</p>
      {!compact && <RetestEvidencePractice key={record.id} record={record} />}
      {!compact && <ClinicSoftwareRecoveryPractice key={`software-${record.id}`} record={record} />}
      {onReplay && record.contentVersion && (
        <div className="clinic-record-replay-action">
          <button type="button" className="secondary-button" disabled={replayDisabled || replaying} onClick={() => onReplay(record)}>
            {replaying ? '正在恢复当时版本…' : '按此版本重开病例'} <span>↻</span>
          </button>
          {replayError && <small role="status">{replayError}</small>}
        </div>
      )}
      <details className="clinic-record-replay">
        <summary>打开因果链与复测数据 · 误判 {record.wrongGuesses} 次</summary>
        <div className="clinic-record-chains">
          <section><h4>修复前 · 故障链</h4><ol>{record.causeChain.initial.map((line, index) => <li key={`${index}-${line}`}>{line}</li>)}</ol></section>
          <section><h4>修复后 · 恢复链</h4><ol>{record.causeChain.repaired.map((line, index) => <li key={`${index}-${line}`}>{line}</li>)}</ol></section>
        </div>
        {changedMetrics.length > 0 && (
          <div className="clinic-record-metrics-wrap">
            <table className="clinic-record-metrics">
              <thead><tr><th scope="col">模拟指标</th><th scope="col">修复前</th><th scope="col">复测后</th></tr></thead>
              <tbody>{changedMetrics.map(({ label, read }) => (
                <tr key={label}><th scope="row">{label}</th><td>{read(record.metrics.before)}</td><td>{read(record.metrics.after)}</td></tr>
              ))}</tbody>
            </table>
          </div>
        )}
        <small className="clinic-record-model-note">固定 seed 的教学模拟结果，用于比较因果变化；不代表真实硬件跑分。</small>
      </details>
    </article>
  );
}
