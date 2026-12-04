import type { ClinicCaseRecord, ClinicRecordedPart } from '../game/clinic-record';
import type { SimulationMetrics } from '../simulation/engine';

const componentNames: Record<ClinicRecordedPart['id'], string> = {
  cooling: '散热', cpu: 'CPU', gpu: 'GPU', memory: '内存', storage: '存储', psu: '电源',
  motherboard: '主板', case: '机箱',
};

const metricDefinitions: Array<{
  label: string;
  read: (metrics: SimulationMetrics) => string;
}> = [
  { label: '帧率', read: (m) => `${formatNumber(m.fps)} FPS` },
  { label: 'CPU 占用', read: (m) => `${formatNumber(m.cpuUtilization)}%` },
  { label: 'CPU 温度', read: (m) => `${formatNumber(m.cpuTemperature)}°C` },
  { label: 'CPU 降频', read: (m) => `${formatNumber(m.cpuThrottle)}%` },
  { label: 'GPU 占用', read: (m) => `${formatNumber(m.gpuUtilization)}%` },
  { label: '内存占用', read: (m) => `${formatNumber(m.memoryUtilization)}%` },
  { label: '显存占用', read: (m) => `${formatNumber(m.vramUtilization)}%` },
  { label: '显存溢出', read: (m) => `${formatNumber(m.gpuMemoryOverflowGb)} GB` },
  { label: '存储活动', read: (m) => `${formatNumber(m.storageActivity)}%` },
  { label: '系统盘剩余', read: (m) => `${formatNumber(m.storageFreeSpaceGb)} GB` },
  { label: 'GPU 供电限制', read: (m) => `${formatNumber(m.gpuPowerLimit)}%` },
  { label: '网络延迟', read: (m) => `${formatNumber(m.networkLatencyMs)} ms` },
  { label: '网络丢包', read: (m) => `${formatNumber(m.packetLossPercent)}%` },
  { label: '整机功耗', read: (m) => `${formatNumber(m.systemPowerW)} W` },
  { label: '电源余量', read: (m) => `${formatNumber(m.powerHeadroomW)} W` },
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

export function ClinicCaseRecordView({ record, compact = false }: { record: ClinicCaseRecord; compact?: boolean }) {
  const roots = partsFor(record, 'root');
  const complications = partsFor(record, 'complication');
  const normalParts = partsFor(record, 'normal');
  const changedMetrics = metricDefinitions.filter(({ read }) => read(record.metrics.before) !== read(record.metrics.after));

  return (
    <article className={'clinic-case-record' + (compact ? ' clinic-case-record-compact' : '')}>
      <header className="clinic-record-topline">
        <div><strong>{record.caseId} · {formatCompletedAt(record.completedAt)}</strong><small>固定工况 seed {record.seed}</small></div>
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
