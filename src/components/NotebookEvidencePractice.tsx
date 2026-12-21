import { useState } from 'react';
import type { DiagnosticCase } from './NotebookDiagnosticCases';

export function NotebookEvidencePractice({ scenario, onNext, onObserve }: {
  scenario: DiagnosticCase; onNext: () => void; onObserve: () => void;
}) {
  const [found, setFound] = useState<string[]>([]);
  const [phase, setPhase] = useState<'evidence' | 'diagnosis' | 'repair' | 'retest' | 'done'>('evidence');
  const [feedback, setFeedback] = useState('');
  const ready = scenario.required.every((id) => found.includes(id));

  function inspect(id: string) {
    const item = scenario.evidence.find((entry) => entry.id === id);
    if (!item) return;
    if (item.after?.some((prior) => !found.includes(prior))) {
      setFeedback('先完成前面的非拆机观察，再按安全流程检查内部。');
      return;
    }
    setFound((previous) => previous.includes(id) ? previous : [...previous, id]);
    setFeedback('');
  }

  function decide(correct: boolean | undefined, message: string) {
    setFeedback(message);
    if (correct) setPhase(phase === 'diagnosis' ? 'repair' : 'done');
  }

  return <div className="notebook-evidence-practice">
    <p>{scenario.symptom}</p>
    <div className="notebook-workshop-tabs"><button type="button" onClick={onObserve}>查看对应装配层</button></div>
    {phase === 'evidence' && <>
      <strong>选择要获取的证据 · {found.length} / {scenario.evidence.length}</strong>
      <div className="notebook-workshop-tabs">{scenario.evidence.map((item) => <button type="button" key={item.id}
        disabled={found.includes(item.id)} onClick={() => inspect(item.id)}>{item.label}</button>)}</div>
      {scenario.evidence.filter((item) => found.includes(item.id)).map((item) => <p className="notebook-fault-evidence" key={item.id}>{item.finding}</p>)}
      <div className="notebook-workshop-tabs"><button type="button" disabled={!ready} onClick={() => { setPhase('diagnosis'); setFeedback(''); }}>根据证据定位</button></div>
    </>}
    {phase === 'diagnosis' && <>
      <strong>哪个原因最符合证据？</strong>
      {scenario.evidence.map((item) => <p className="notebook-fault-evidence" key={item.id}>{item.finding}</p>)}
      <div className="notebook-workshop-tabs">{scenario.diagnoses.map((item) => <button type="button" key={item.label}
        onClick={() => decide(item.correct, item.feedback)}>{item.label}</button>)}</div>
    </>}
    {phase === 'repair' && <>
      <strong>维修步骤</strong><p>{scenario.repair}</p>
      <div className="notebook-workshop-tabs"><button type="button" onClick={() => { setPhase('retest'); setFeedback(''); }}>模拟完成维修，选择复测</button></div>
    </>}
    {phase === 'retest' && <>
      <strong>怎样确认维修有效？</strong>
      <div className="notebook-workshop-tabs">{scenario.retests.map((item) => <button type="button" key={item.label}
        onClick={() => decide(item.correct, item.feedback)}>{item.label}</button>)}</div>
    </>}
    {feedback && <p role="status">{feedback}</p>}
    {phase === 'done' && <>
      <p>观察限制 · {scenario.limitation}</p>
      <div className="notebook-workshop-tabs"><button type="button" onClick={onNext}>继续练习</button></div>
    </>}
    <div className="notebook-workshop-tabs"><button type="button" onClick={() => { setFound([]); setPhase('evidence'); setFeedback(''); }}>重试本题</button></div>
  </div>;
}
