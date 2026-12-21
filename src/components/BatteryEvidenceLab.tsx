import { useState } from 'react';
import './BatteryEvidenceLab.css';

type Finding = 'sag' | 'policy' | 'review' | 'normal';
type Evidence = 'cells' | 'permission' | 'conditions';
type Sample = {
  id: string;
  health: number;
  idle: number[];
  loaded: number[];
  limitA: number;
  temperature: number;
  event: string;
  finding: Finding;
  evidence: Evidence[];
  explanation: string;
};

const findings: Record<Finding, string> = {
  sag: '电芯压降异常，需进一步确认',
  policy: '有条件依据的保护限流',
  review: '许可偏低，原因仍需复核',
  normal: '本组读数未见异常',
};
const evidenceLabels: Record<Evidence, string> = {
  cells: '容量与电芯压降', permission: 'BMS 放电许可', conditions: '温度与保护事件',
};
const samples: Sample[] = [
  { id: 'A', health: 96, idle: [3.70, 3.70, 3.70, 3.70], loaded: [3.65, 3.65, 3.65, 3.65], limitA: 6, temperature: 25, event: '无活动保护事件', finding: 'normal', evidence: ['cells', 'permission', 'conditions'], explanation: '同一示意负载下四组电芯压降接近，许可也覆盖请求。容量健康度描述储能变化，不能单独证明所有负载都正常。' },
  { id: 'B', health: 68, idle: [3.70, 3.70, 3.70, 3.70], loaded: [3.30, 3.64, 3.65, 3.65], limitA: 2, temperature: 25, event: '记录到一组电芯负载压降偏大', finding: 'sag', evidence: ['cells', 'conditions'], explanation: '同样的 1 A 对照负载下，一组电芯下降更多。许可降低可能是保护响应，需由专业人员结合历史记录确认电芯状态。' },
  { id: 'C', health: 96, idle: [3.70, 3.70, 3.70, 3.70], loaded: [3.65, 3.65, 3.65, 3.65], limitA: 2, temperature: -5, event: '低温保护限流已记录', finding: 'policy', evidence: ['permission', 'conditions'], explanation: '电芯对照读数接近参考组，低温保护事件与许可降低同时出现。保护可能是正常响应，应按厂商条件等待恢复后由专业人员复核。' },
  { id: 'D', health: 96, idle: [3.70, 3.70, 3.70, 3.70], loaded: [3.65, 3.65, 3.65, 3.65], limitA: 2, temperature: 25, event: '当前日志无对应限流原因', finding: 'review', evidence: ['permission', 'conditions'], explanation: '电芯对照与温度未解释低许可，日志也缺少原因。先核对电量、历史事件及厂商策略，不能仅凭低许可断定 BMS 损坏。' },
];
const evidenceKeys = Object.keys(evidenceLabels) as Evidence[];

function Readings({ sample, evidence }: { sample: Sample; evidence: Evidence }) {
  if (evidence === 'cells') {
    const drop = sample.idle.reduce((sum, v) => sum + v, 0) - sample.loaded.reduce((sum, v) => sum + v, 0);
    return <div className="battery-lab-readings">
      <p>容量健康度 {sample.health}% · 四串电芯示意 · 同一 1 A 对照负载</p>
      <div className="battery-lab-cells">{sample.idle.map((v, i) => <div key={i}>
        <strong>电芯组 {i + 1}</strong><span>{v.toFixed(2)} → {sample.loaded[i].toFixed(2)} V</span>
      </div>)}</div>
      <small>整包压降 {drop.toFixed(2)} V · 空载 → 对照负载</small>
    </div>;
  }
  if (evidence === 'permission') return <div className="battery-lab-readings">
    <strong>请求 4 A · 许可上限 {sample.limitA} A</strong>
    <p>许可是管理系统当前允许的上限。请求值不代表实际流过电芯的电流。</p>
  </div>;
  return <div className="battery-lab-readings">
    <strong>温度 {sample.temperature}°C</strong><p>{sample.event}</p>
    <small>各组荷电状态在示意中相同，均为 80%。</small>
  </div>;
}

export function BatteryEvidenceLab() {
  const [sampleId, setSampleId] = useState('B');
  const [referenceId, setReferenceId] = useState('A');
  const [evidence, setEvidence] = useState<Evidence>('cells');
  const [chosen, setChosen] = useState<Evidence[]>([]);
  const [answer, setAnswer] = useState<Finding | null>(null);
  const sample = samples.find(s => s.id === sampleId)!;
  const reference = samples.find(s => s.id === referenceId)!;
  function changeSample(id: string) {
    setSampleId(id);
    if (id === referenceId) setReferenceId(samples.find(s => s.id !== id)!.id);
    setChosen([]);
    setAnswer(null);
    setEvidence('cells');
  }
  const relevant = sample.evidence.every(id => chosen.includes(id));
  return <details className="battery-lab" id="battery-evidence-lab">
    <summary>电池证据台 · 压降与放电许可</summary>
    <div className="battery-lab-body">
      <p>只读取合成日志。选择记录与对照组，比较同条件读数，再选证据判断。所有数值仅用于教学，无通用故障阈值。</p>
      <div className="battery-lab-selects">
        <label>待判记录<select value={sampleId} onChange={e => changeSample(e.target.value)}>
          {samples.map(s => <option key={s.id} value={s.id}>记录 {s.id}</option>)}
        </select></label>
        <label>对照记录<select value={referenceId} onChange={e => { setReferenceId(e.target.value); setChosen([]); setAnswer(null); }}>
          {samples.filter(s => s.id !== sampleId).map(s => <option key={s.id} value={s.id}>记录 {s.id}</option>)}
        </select></label>
      </div>
      <fieldset><legend>查看证据</legend>
        {evidenceKeys.map(id => <button type="button" key={id} aria-pressed={evidence === id} onClick={() => setEvidence(id)}>{evidenceLabels[id]}</button>)}
      </fieldset>
      <div className="battery-lab-compare">
        {[sample, reference].map((s, i) => <section key={s.id}>
          <h4>{i === 0 ? '待判' : '对照'} · 记录 {s.id}</h4><Readings sample={s} evidence={evidence} />
        </section>)}
      </div>
      <button type="button" aria-pressed={chosen.includes(evidence)} onClick={() => {
        setChosen(current => current.includes(evidence) ? current.filter(id => id !== evidence) : [...current, evidence]);
        setAnswer(null);
      }}>
        {chosen.includes(evidence) ? '已采用 · 再点取消' : '采用此项证据'}
      </button>
      <small>已选依据：{chosen.length ? chosen.map(id => evidenceLabels[id]).join('、') : '尚未选择'}</small>
      <fieldset><legend>根据待判记录作判断</legend>
        {(Object.keys(findings) as Finding[]).map(id => <button type="button" key={id} disabled={!chosen.length}
          aria-pressed={answer === id} onClick={() => setAnswer(id)}>{findings[id]}</button>)}
      </fieldset>
      {answer && <div className="battery-lab-feedback" role="status">
        <strong>{answer === sample.finding ? '判断与记录一致' : '再看一次证据'}</strong>
        <p>{answer !== sample.finding ? '对照压降、许可与保护事件，区分电芯变化和管理限制。' :
          relevant ? sample.explanation : '判断方向正确。所选证据不足以支持这个判断，请再查看其他读数。'}</p>
        {answer === sample.finding && !relevant && <button type="button" onClick={() => setAnswer(null)}>继续补充证据</button>}
        {answer !== sample.finding && <button type="button" onClick={() => setAnswer(null)}>重新判断</button>}
      </div>}
      <p className="battery-lab-boundary">现实电池存在起火与触电风险。仅查看系统或厂商提供的日志，由专业人员处理异常。勿拆包、短接或绕过保护。</p>
    </div>
  </details>;
}
