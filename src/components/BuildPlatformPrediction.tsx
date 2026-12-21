import { useState } from 'react';
import { hardwareCatalog, getHardwarePart, type BuildChallenge, type BuildSelection } from '../content/hardware';
import { evaluateBuild } from '../simulation/build-compatibility';
import './BuildPlatformPrediction.css';

export function BuildPlatformPrediction({ challenge, selection }: { challenge: BuildChallenge; selection: BuildSelection }) {
  const [draft, setDraft] = useState(() => ({ cpu: selection.cpu, motherboard: selection.motherboard, memory: selection.memory }));
  const [prediction, setPrediction] = useState<'yes' | 'no' | null>(null);
  const [revealed, setRevealed] = useState(false);
  const cpu = getHardwarePart('cpu', draft.cpu);
  const board = getHardwarePart('motherboard', draft.motherboard);
  const memory = getHardwarePart('memory', draft.memory);
  const report = revealed ? evaluateBuild({ ...selection, ...draft }, challenge) : null;
  const relevant = report?.issues.filter(issue => ['cpu-socket', 'cpu-memory-generation', 'memory-generation'].includes(issue.id)) ?? [];
  function change(key: keyof typeof draft, value: string) {
    setDraft(previous => ({ ...previous, [key]: value }));
    setPrediction(null);
    setRevealed(false);
  }
  return <details className="build-platform-prediction">
    <summary>平台兼容 · 先预测再核对</summary>
    <p>选择一组 CPU、主板和内存，预测这三件是否匹配。选择仅用于练习。</p>
    {(['cpu', 'motherboard', 'memory'] as const).map(key => <label key={key}>
      {{ cpu: '处理器', motherboard: '主板', memory: '运行内存' }[key]}
      <select value={draft[key]} onChange={event => change(key, event.target.value)}>
        {hardwareCatalog[key].map(part => <option key={part.id} value={part.id}>{part.name}</option>)}
      </select>
    </label>)}
    <fieldset><legend>这组平台是否匹配？</legend>
      {(['yes', 'no'] as const).map(answer => <label key={answer}>
        <input type="radio" name="platform-prediction" checked={prediction === answer} disabled={revealed} onChange={() => setPrediction(answer)} /> {answer === 'yes' ? '匹配' : '不匹配'}
      </label>)}
      {!revealed && <button type="button" disabled={!prediction} onClick={() => setRevealed(true)}>揭示兼容说明</button>}
    </fieldset>
    {revealed && cpu && board && memory && <div role="status">
      <strong>{(prediction === 'yes') === (relevant.length === 0) ? '预测正确' : '预测与目录规则不同'}</strong>
      <p>处理器插槽 {cpu.socket} · 主板插槽 {board.socket} · {cpu.socket === board.socket ? '匹配' : '不匹配'}</p>
      <p>处理器支持 {cpu.memoryGenerations.join(' / ')} · 主板使用 {board.memoryGeneration} · 内存为 {memory.generation}</p>
      {relevant.length ? <ul>{relevant.map(issue => <li key={issue.id}>{issue.detail}</li>)}</ul> : <p>插槽与内存代际符合本游戏的这三项规则。</p>}
      <button type="button" onClick={() => { setPrediction(null); setRevealed(false); }}>重新预测</button>
    </div>}
    <small>仅比较目录中的插槽和内存代际。实际设备还需核对主板支持列表、固件版本、内存规格与容量。</small>
  </details>;
}
