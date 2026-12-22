import { useEffect, useMemo, useState } from 'react';
import {
  replaySimulationFrom,
  type ComputerState,
} from '../simulation/engine';
import type { PrecisionRunAction, PrecisionGoal } from '../game/precision-challenge';
import './ArenaReplayTimeline.css';

type ReplayFrame = {
  key: string;
  label: string;
  detail: string;
  state: ComputerState;
};

type ArenaReplayTimelineProps = {
  initialState: ComputerState;
  actions: PrecisionRunAction[];
  finalTick: number;
  goal: PrecisionGoal;
  labelAction: (command: PrecisionRunAction['command']) => string;
  labelSignal: (signal: string) => string;
};

const MAX_REPLAY_ACTIONS = 5;

function primaryMetric(state: ComputerState, goal: PrecisionGoal) {
  if (goal === 'boot') return { label: '启动链', value: state.metrics.bootStatus };
  if (goal === 'network-latency') return { label: '网络延迟', value: `${state.metrics.networkLatencyMs.toFixed(1)} ms` };
  if (goal === 'display-refresh') return { label: '显示刷新率', value: `${(state.metrics.displayRefreshHz ?? state.profile.displayRefreshHz).toFixed(0)} Hz` };
  return { label: '帧率', value: `${state.metrics.fps.toFixed(1)} FPS` };
}

function metricChange(state: ComputerState, baseline: ComputerState, goal: PrecisionGoal) {
  if (goal === 'boot') return state.metrics.bootStatus === baseline.metrics.bootStatus
    ? '与开局状态相同' : `开局为「${baseline.metrics.bootStatus}」`;
  const value = goal === 'network-latency' ? state.metrics.networkLatencyMs
    : goal === 'display-refresh' ? (state.metrics.displayRefreshHz ?? state.profile.displayRefreshHz)
      : state.metrics.fps;
  const start = goal === 'network-latency' ? baseline.metrics.networkLatencyMs
    : goal === 'display-refresh' ? (baseline.metrics.displayRefreshHz ?? baseline.profile.displayRefreshHz)
      : baseline.metrics.fps;
  const difference = value - start;
  const unit = goal === 'network-latency' ? 'ms' : goal === 'display-refresh' ? 'Hz' : 'FPS';
  return `较开局 ${difference > 0 ? '+' : ''}${difference.toFixed(1)} ${unit}`;
}

export function ArenaReplayTimeline({ initialState, actions, finalTick, goal, labelAction, labelSignal }: ArenaReplayTimelineProps) {
  const [open, setOpen] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(() => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined;
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReducedMotion(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  const frames = useMemo<ReplayFrame[]>(() => {
    if (!open || actions.length > MAX_REPLAY_ACTIONS || finalTick < initialState.tick || finalTick - initialState.tick > 100 ||
      actions.some((action) => action.atTick < initialState.tick || action.atTick > finalTick)) return [];
    const next: ReplayFrame[] = [{
      key: 'start', label: '开局', detail: `基准状态 · Tick ${initialState.tick}`, state: initialState,
    }];

    for (let index = 0; index < actions.length; index += 1) {
      const action = actions[index];
      const replay = replaySimulationFrom(initialState, actions.slice(0, index + 1), action.atTick);
      if (replay.rejectedCommands > 0) return [];
      next.push({
        key: `action-${index}`,
        label: `动作 ${index + 1}`,
        detail: `Tick ${action.atTick} · ${labelAction(action.command)}`,
        state: replay.state,
      });
    }

    const finalReplay = replaySimulationFrom(initialState, actions, finalTick);
    if (finalReplay.rejectedCommands > 0) return [];
    next.push({
      key: 'settlement',
      label: '终局复测',
      detail: `Tick ${finalTick} · 动作后模拟复测`,
      state: finalReplay.state,
    });
    return next;
  }, [actions, finalTick, initialState, labelAction, open]);

  const safeIndex = Math.min(selectedIndex, Math.max(0, frames.length - 1));
  const frame = frames[safeIndex];

  useEffect(() => {
    if (!open || !playing || frames.length < 2) return undefined;
    const timer = window.setTimeout(() => {
      if (safeIndex >= frames.length - 1) setPlaying(false);
      else {
        setSelectedIndex(safeIndex + 1);
        if (safeIndex + 1 === frames.length - 1) setPlaying(false);
      }
    }, reducedMotion ? 1700 : 1050);
    return () => window.clearTimeout(timer);
  }, [frames.length, open, playing, reducedMotion, safeIndex]);

  return <details className="arena-replay-timeline" onToggle={(event) => {
    const isOpen = event.currentTarget.open;
    setOpen(isOpen);
    if (!isOpen) setPlaying(false);
  }}>
    <summary>逐时点赛后回放 <span>按需复算 · 不影响成绩</span></summary>
    {!open ? <p className="arena-replay-timeline-hint">展开后查看开局、每次操作后的状态和终局复测。</p> : frames.length === 0 ?
      <p className="arena-replay-timeline-empty" role="status">回放时点无法重建。原有整局一致性校验和成绩不受影响。</p> : <div className="arena-replay-timeline-body">
        <div className="arena-replay-controls" role="group" aria-label="逐时点回放控制">
          <button type="button" onClick={() => { setSelectedIndex(0); setPlaying(true); }} disabled={frames.length < 2}>重播</button>
          <button type="button" onClick={() => { if (!playing && safeIndex >= frames.length - 1) setSelectedIndex(0); setPlaying(value => !value); }} disabled={frames.length < 2}>{playing ? '暂停' : '播放'}</button>
          <button type="button" onClick={() => { setPlaying(false); setSelectedIndex(index => Math.max(0, index - 1)); }} disabled={safeIndex === 0}>上一步</button>
          <button type="button" onClick={() => { setPlaying(false); setSelectedIndex(index => Math.min(frames.length - 1, index + 1)); }} disabled={safeIndex >= frames.length - 1}>下一步</button>
          <button type="button" onClick={() => setPlaying(false)} disabled={!playing}>停止</button>
          <span role="status" aria-live="polite">{playing ? '正在播放' : safeIndex >= frames.length - 1 ? '已到终局' : '已暂停'} · {safeIndex + 1}/{frames.length}</span>
        </div>
        <div className="arena-replay-timeline-track" role="group" aria-label="赛后关键时点">
          {frames.map((item, index) => <button
            key={item.key}
            type="button"
            className={index === safeIndex ? 'arena-replay-stop is-current' : 'arena-replay-stop'}
            aria-pressed={index === safeIndex}
            onClick={() => { setPlaying(false); setSelectedIndex(index); }}
          >
            <span>{item.label}</span><small>{item.detail}</small>
          </button>)}
        </div>
        <label className="arena-replay-range-label" htmlFor="arena-replay-range">定位回放时点</label>
        <input
          id="arena-replay-range"
          className="arena-replay-range"
          type="range"
          min={0}
          max={frames.length - 1}
          step={1}
          value={safeIndex}
          aria-valuetext={`${frame.label}，${frame.detail}`}
          onChange={(event) => { setPlaying(false); setSelectedIndex(Number(event.currentTarget.value)); }}
        />
        <section className="arena-replay-frame" aria-live="polite" aria-atomic="true">
          <div className="arena-replay-frame-heading"><strong>{frame.label}</strong><span>{frame.detail}</span></div>
          <div className="arena-replay-frame-metrics">
            <div><span>{primaryMetric(frame.state, goal).label}</span><strong>{primaryMetric(frame.state, goal).value}</strong><small>{metricChange(frame.state, initialState, goal)}</small></div>
            <div><span>CPU / GPU 负载</span><strong>{frame.state.metrics.cpuUtilization.toFixed(0)}% / {frame.state.metrics.gpuUtilization.toFixed(0)}%</strong></div>
            <div><span>CPU 温度 / 稳定性</span><strong>{frame.state.metrics.cpuTemperature.toFixed(0)}°C / {frame.state.metrics.stabilityScore.toFixed(0)}</strong></div>
          </div>
          <p>当前信号：{frame.state.activeSignals.length ? frame.state.activeSignals.map(labelSignal).join('、') : '未检测到活动故障信号'}</p>
        </section>
        <p className="arena-replay-timeline-note">操作可能发生在同一模拟 Tick，动作节点按提交顺序排列。终局复测按本局原动作推进模拟，不代表动作之间经过了额外等待。</p>
      </div>}
  </details>;
}
