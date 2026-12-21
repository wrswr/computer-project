import { useState } from 'react';
import type { AdventureMission } from '../game/adventure-mission';
import type { MissionReplayAction } from '../game/mission-replay';
import type { SimulationComponentId } from '../simulation/engine';
import './AdventureCausalReview.css';

const topics = {
  cpu: '只看 GPU 占用无法判断 CPU 等待时间。',
  gpu: 'CPU 占用不能单独说明像素渲染负担。',
  memory: '磁盘忙可能是换页结果，需先核对内存压力。',
  storage: '剩余容量和队列活动是不同指标。',
  cooling: '温度升高时还需核对是否触发降频。',
  psu: '功耗高本身不代表供电不足，还要看余量。',
} as const;

type ReviewWorld = keyof typeof topics;
const expectedByWorld: Record<ReviewWorld, string> = {
  cpu: 'CPU', gpu: 'GPU', memory: '内存', storage: '存储', cooling: '散热', psu: '供电',
};
type Props = {
  mission: AdventureMission;
  actions: readonly MissionReplayAction[];
  names: Record<SimulationComponentId, string>;
  explanation: string;
  retest: string;
};

export function AdventureCausalReview({ mission, actions, names, explanation, retest }: Props) {
  const [choice, setChoice] = useState<SimulationComponentId | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [open, setOpen] = useState(false);
  if (!(mission.world in topics)) return null;
  const world = mission.world as ReviewWorld;
  // Published missions can change their target. Only use this exercise for matching targets.
  if (mission.component !== world || mission.expected !== expectedByWorld[world]) return null;
  const scans = actions.filter((action): action is Extract<MissionReplayAction, { kind: 'scan' }> => action.kind === 'scan');
  const observation = actions.find((action) => action.kind === 'observation' && action.correct);
  const repair = actions.find((action) => action.kind === 'repair');
  if (!observation || observation.kind !== 'observation' || observation.cause !== mission.expected || !repair || repair.kind !== 'repair' ||
      !scans.some((scan) => scan.component === mission.component) || scans.length < 2) return null;
  const uniqueScans = [...new Map(scans.map((scan) => [scan.component, scan])).values()]
    .sort((a, b) => a.component.localeCompare(b.component));
  return <details className="adventure-causal-review" onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary>选做 · 本局证据辨因</summary>
    {open && <div className="adventure-causal-review-body">
      <p>哪条已采集的证据最能定位本次根因？先比较读数，再查看复盘。</p>
      <div className="adventure-causal-review-options" role="group" aria-label="选择关键证据">
        {uniqueScans.map((scan) => <button key={scan.component} type="button" aria-pressed={choice === scan.component}
          onClick={() => { setChoice(scan.component); setRevealed(false); }}>
          <strong>{names[scan.component]}</strong><span>{scan.reading}</span>
        </button>)}
      </div>
      <button type="button" className="secondary-button" disabled={!choice} onClick={() => setRevealed(true)}>揭示因果复盘</button>
      {revealed && choice && <div className="adventure-causal-review-feedback" role="status">
        <strong>{choice === mission.component ? '关键证据选对了' : '这条读数可作对照，再看根因所在信标'}</strong>
        <p>关键证据 · {names[mission.component]}：{scans.find((scan) => scan.component === mission.component)?.reading}</p>
        <p>{explanation}</p>
        <p>常见误区 · {topics[world]}</p>
        <p>本局判断 {observation.cause} · {repair.approach === 'full' ? '稳态维修' : '抢时维修'} · 复测 {retest}</p>
        <button type="button" className="secondary-button" onClick={() => { setChoice(null); setRevealed(false); }}>重新辨认</button>
      </div>}
    </div>}
  </details>;
}
