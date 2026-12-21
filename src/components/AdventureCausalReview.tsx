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
  motherboard: 'POST 尚未通过时，先排查平台硬件自检，不要直接归因于系统文件。',
  network: '往返延迟和丢包是两项指标，延迟低也可能丢包。',
  firmware: 'POST 通过后仍可能无法选中启动设备，需分清固件移交和系统载入。',
  operatingSystem: '物理内存容量不等于系统提交上限，应用可能因提交额度不足而无法启动。',
  driver: '系统已载入不代表设备驱动已初始化，需核对设备状态。',
  display: 'GPU 生成画面的速度与屏幕刷新上限不同，需分别核对。',
  case: '散热异常也可能来自机箱进出风受阻，需结合风道温度和散热容量判断。',
} as const;

type ReviewWorld = keyof typeof topics;
const expectedByWorld: Record<ReviewWorld, string> = {
  cpu: 'CPU', gpu: 'GPU', memory: '内存', storage: '存储', cooling: '散热', psu: '供电',
  motherboard: '主板', network: '网络', firmware: 'BIOS/UEFI', operatingSystem: '操作系统',
  driver: '驱动', display: '显示器', case: '散热',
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
  // The case mission repairs the case, while its diagnosis is cooling.
  if (mission.component !== world || mission.expected !== expectedByWorld[world]) return null;
  // Follow the successful repair backwards to its correct observation and lock.
  let repairIndex = actions.length - 1;
  while (repairIndex >= 0 && actions[repairIndex].kind !== 'repair') repairIndex -= 1;
  if (repairIndex < 0 || !retest.trim()) return null;
  const repair = actions[repairIndex];
  if (repair.kind !== 'repair') return null;
  let observationIndex = -1;
  for (let index = repairIndex - 1; index >= 0; index -= 1) {
    if (actions[index].kind === 'observation') { observationIndex = index; break; }
  }
  if (observationIndex < 1) return null;
  const observation = actions[observationIndex];
  const lock = actions[observationIndex - 1];
  if (observation.kind !== 'observation' || !observation.correct || observation.cause !== mission.expected ||
      lock.kind !== 'lock' || lock.target !== mission.expected) return null;
  const scans = actions.slice(0, observationIndex - 1).filter(
    (action): action is Extract<MissionReplayAction, { kind: 'scan' }> =>
      action.kind === 'scan' && Boolean(action.reading.trim()) && action.reading !== '信号读取完成',
  );
  const uniqueScans = [...new Map(scans.map((scan) => [scan.component, scan])).values()]
    .sort((a, b) => a.component.localeCompare(b.component));
  const keyScan = uniqueScans.find((scan) => scan.component === mission.component);
  if (!keyScan || uniqueScans.length < 2) return null;
  const wrongCount = actions.slice(0, observationIndex).filter((action) => action.kind === 'observation' && !action.correct).length;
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
        <p>关键证据 · {names[keyScan.component]}：{keyScan.reading}</p>
        <p>{world === 'operatingSystem' && mission.virtualMemory
          ? '提交需求超过系统提交上限时，应用可能无法启动。分页文件可以增加提交上限，访问速度仍与物理内存不同。'
          : explanation}</p>
        <p>常见误区 · {topics[world]}</p>
        <p>{wrongCount > 0 ? `此前误判 ${wrongCount} 次，最终` : '本局'}判断 {observation.cause} · {repair.approach === 'full' ? '稳态维修' : '抢时维修'} · 复测 {retest}</p>
        <button type="button" className="secondary-button" onClick={() => { setChoice(null); setRevealed(false); }}>重新辨认</button>
      </div>}
    </div>}
  </details>;
}
