import { useMemo, useState } from 'react';
import { advanceSimulation, type ComputerState, type SimulationCommand } from '../simulation/engine';
import { applyFreeLabExperimentCommands, FREE_LAB_MAX_EXPERIMENT_SECONDS, type FreeLabExperimentComparison } from '../game/free-lab-experiment';
import { comparisonMetricDefinitions } from '../game/free-lab-metrics';
import './FreeLabTimeline.css';

type MetricKey = keyof ComputerState['metrics'];
type TimelinePoint = { second: number; a: number | null; b: number | null };

const MAX_TIMELINE_POINTS = 61;
const STEP_TICKS_PER_SECOND = 10;
function readMetric(state: ComputerState, key: MetricKey): number | null {
  const value = state.metrics[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function formatValue(value: number | null, unit: string) {
  return value === null ? '未知' : `${Math.round(value * 100) / 100}${unit}`;
}

function rangeFor(points: readonly TimelinePoint[]) {
  const values = points.flatMap(point => [point.a, point.b]).filter((value): value is number => value !== null);
  if (!values.length) return null;
  const low = Math.min(...values);
  const high = Math.max(...values);
  const pad = low === high ? Math.max(1, Math.abs(low) * 0.05) : (high - low) * 0.08;
  return { min: low - pad, max: high + pad };
}

function timelinePath(points: readonly TimelinePoint[], field: 'a' | 'b', seconds: number, min: number, max: number) {
  let path = '';
  let drawing = false;
  for (const point of points) {
    const value = point[field];
    if (value === null) { drawing = false; continue; }
    const x = 44 + (point.second / Math.max(1, seconds)) * 452;
    const y = 132 - ((value - min) / (max - min)) * 104;
    path += `${drawing ? ' L' : ' M'}${x.toFixed(1)} ${y.toFixed(1)}`;
    drawing = true;
  }
  return path.trim();
}

export function FreeLabTimeline({ base, commands, comparison }: {
  base: ComputerState | null;
  commands: readonly SimulationCommand[];
  comparison: FreeLabExperimentComparison | null;
}) {
  const [open, setOpen] = useState(false);
  const [metricKey, setMetricKey] = useState<MetricKey>('fps');
  const availableMetrics = comparisonMetricDefinitions.filter(metric => {
    if (metric.group === 'network' && comparison?.control.workloadId !== 'network-lab' && comparison?.candidate.workloadId !== 'network-lab') return false;
    if (metric.group === 'bandwidth' && !comparison?.control.memoryChannelLink && !comparison?.candidate.memoryChannelLink) return false;
    if (metric.group === 'cache' && !comparison?.control.cpuCache && !comparison?.candidate.cpuCache) return false;
    if (metric.group === 'scheduler' && !comparison?.control.processScheduler && !comparison?.candidate.processScheduler) return false;
    return true;
  });
  const activeMetric = availableMetrics.find(metric => metric.key === metricKey) ?? availableMetrics[0] ?? comparisonMetricDefinitions[0];
  const points = useMemo<TimelinePoint[]>(() => {
    if (!open || !base || !comparison || comparison.seconds < 1) return [];
    const seconds = Math.min(comparison.seconds, FREE_LAB_MAX_EXPERIMENT_SECONDS);
    const sampleEvery = Math.max(1, Math.ceil(seconds / (MAX_TIMELINE_POINTS - 1)));
    let control = base;
    let candidate: ComputerState;
    try {
      candidate = applyFreeLabExperimentCommands(base, commands);
    } catch {
      return [];
    }
    const result: TimelinePoint[] = [{ second: 0, a: readMetric(control, activeMetric.key), b: readMetric(candidate, activeMetric.key) }];
    for (let second = 1; second <= seconds; second += 1) {
      control = advanceSimulation(control, STEP_TICKS_PER_SECOND);
      candidate = advanceSimulation(candidate, STEP_TICKS_PER_SECOND);
      if (second % sampleEvery === 0 || second === seconds) {
        result.push({ second, a: readMetric(control, activeMetric.key), b: readMetric(candidate, activeMetric.key) });
      }
    }
    return result;
  }, [activeMetric.key, base, commands, comparison, open]);

  const selectedPoints = points;
  const resolvedMetric = activeMetric;
  const range = rangeFor(selectedPoints);
  const latest = selectedPoints[selectedPoints.length - 1];
  const seconds = comparison ? Math.min(comparison.seconds, FREE_LAB_MAX_EXPERIMENT_SECONDS) : 0;
  const noExperiment = !base || !comparison || comparison.seconds < 1;

  return <details className="lab-ab-timeline" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>展开 A/B 指标时间曲线</summary>
    {open && noExperiment && <p className="lab-ab-timeline-empty" role="status">还没有可绘制的 A/B 实验。先记录 A、执行 B 并运行至少 1 秒对照，曲线才会生成。</p>}
    {open && !noExperiment && <>
      <label htmlFor="lab-ab-timeline-metric">观察指标
        <select id="lab-ab-timeline-metric" value={resolvedMetric.key} onChange={event => setMetricKey(event.target.value as MetricKey)}>
          {availableMetrics.map(metric => <option key={metric.key} value={metric.key}>{metric.label}</option>)}
        </select>
      </label>
      {comparison && comparison.control.workloadId !== comparison.candidate.workloadId && <p className="lab-ab-timeline-warning">A/B 负载不同。曲线展示各自随时间的变化，但差异不能直接归因于单一配置改动。</p>}
      {range && latest ? <>
        <div className="lab-ab-timeline-legend" aria-label="曲线图例">
          <span className="lab-ab-timeline-a">A · 基线</span><span className="lab-ab-timeline-b">B · 实验方案</span>
        </div>
        <svg className="lab-ab-timeline-chart" viewBox="0 0 520 164" role="img"
          aria-label={`${resolvedMetric.label}时间曲线。A 由 ${formatValue(selectedPoints[0]?.a ?? null, resolvedMetric.unit)} 变化到 ${formatValue(latest.a, resolvedMetric.unit)}，B 由 ${formatValue(selectedPoints[0]?.b ?? null, resolvedMetric.unit)} 变化到 ${formatValue(latest.b, resolvedMetric.unit)}，时长 ${seconds} 秒。`}>
          {[28, 80, 132].map(y => <line key={y} x1="44" x2="496" y1={y} y2={y} className="lab-ab-timeline-grid" />)}
          <line x1="44" x2="44" y1="28" y2="132" className="lab-ab-timeline-axis" />
          <line x1="44" x2="496" y1="132" y2="132" className="lab-ab-timeline-axis" />
          {range && <>
            <text x="39" y="32" textAnchor="end" className="lab-ab-timeline-axis-label">{formatValue(range.max, resolvedMetric.unit)}</text>
            <text x="39" y="135" textAnchor="end" className="lab-ab-timeline-axis-label">{formatValue(range.min, resolvedMetric.unit)}</text>
          </>}
          <path d={timelinePath(selectedPoints, 'a', seconds, range.min, range.max)} className="lab-ab-timeline-line-a" />
          <path d={timelinePath(selectedPoints, 'b', seconds, range.min, range.max)} className="lab-ab-timeline-line-b" />
          <text x="44" y="154" className="lab-ab-timeline-axis-label">0 秒</text>
          <text x="496" y="154" textAnchor="end" className="lab-ab-timeline-axis-label">{seconds} 秒</text>
        </svg>
        <p className="lab-ab-timeline-reading" aria-live="polite">
          {resolvedMetric.label} · 0 秒 A {formatValue(selectedPoints[0]?.a ?? null, resolvedMetric.unit)} / B {formatValue(selectedPoints[0]?.b ?? null, resolvedMetric.unit)}
          {' → '}{seconds} 秒 A {formatValue(latest.a, resolvedMetric.unit)} / B {formatValue(latest.b, resolvedMetric.unit)}
        </p>
        <small>曲线按相同规则版本的固定步长从 A 与已记录命令分别复算。最多显示 {MAX_TIMELINE_POINTS} 个采样点，不修改原始回放或评分。</small>
      </> : <p className="lab-ab-timeline-empty" role="status">当前实验没有该指标的有效读数；请选择其他指标。</p>}
    </>}
  </details>;
}
