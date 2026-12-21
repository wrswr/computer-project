import { useState } from 'react';
import type { DiagnosticCase } from './NotebookDiagnosticCases';

const repairPhases = [
  { id: 'evidence', label: '采集证据' },
  { id: 'diagnosis', label: '锁定原因' },
  { id: 'repair', label: '执行维修' },
  { id: 'retest', label: '验证复测' },
] as const;

type RepairPhase = typeof repairPhases[number]['id'] | 'done';

export function NotebookEvidencePractice({ scenario, onNext, onObserve }: {
  scenario: DiagnosticCase; onNext: () => void; onObserve: () => void;
}) {
  const [found, setFound] = useState<string[]>([]);
  const [phase, setPhase] = useState<RepairPhase>('evidence');
  const [feedback, setFeedback] = useState('');
  const ready = scenario.required.every((id) => found.includes(id));
  const phaseIndex = phase === 'done' ? repairPhases.length : repairPhases.findIndex((item) => item.id === phase);
  const evidencePercent = Math.round(found.length / scenario.evidence.length * 100);

  function inspect(id: string) {
    const item = scenario.evidence.find((entry) => entry.id === id);
    if (!item) return;
    if (item.after?.some((prior) => !found.includes(prior))) {
      setFeedback('先完成前面的非拆机观察，再按安全流程检查内部。');
      return;
    }
    if (found.includes(id)) return;
    const remaining = scenario.required.filter((requiredId) => requiredId !== id && !found.includes(requiredId)).length;
    setFound((previous) => [...previous, id]);
    setFeedback(remaining === 0 ? '关键证据已齐备，可以进入根因判断。' : `证据已记录 · 还需完成 ${remaining} 项关键检查。`);
  }

  function decide(correct: boolean | undefined, message: string) {
    setFeedback(message);
    if (correct) setPhase(phase === 'diagnosis' ? 'repair' : 'done');
  }

  return <div className="notebook-evidence-practice" data-phase={phase}>
    <header className="notebook-evidence-header">
      <div><span className="notebook-evidence-kicker">FIELD CASE · SIMULATION</span><h5>故障诊断环</h5></div>
      <span className="notebook-evidence-indicator"><i aria-hidden="true" />离线训练</span>
    </header>

    <ol className="notebook-evidence-phase-track" aria-label="维修流程进度">
      {repairPhases.map((item, index) => {
        const complete = index < phaseIndex;
        const current = phase !== 'done' && index === phaseIndex;
        return <li key={item.id} data-state={complete ? 'complete' : current ? 'current' : 'pending'} aria-current={current ? 'step' : undefined}>
          <span className="notebook-evidence-phase-mark" aria-hidden="true">{complete ? '✓' : index + 1}</span>
          <span>{item.label}</span>
        </li>;
      })}
    </ol>

    <div className="notebook-evidence-symptom"><span>异常信号</span><p>{scenario.symptom}</p></div>
    <button type="button" className="notebook-evidence-observe" onClick={onObserve}><span aria-hidden="true">◉</span> 查看对应装配层 <i aria-hidden="true">↗</i></button>

    {phase === 'evidence' && <>
      <div className="notebook-evidence-meter">
        <div><strong>采集证据</strong><span>{found.length} / {scenario.evidence.length}</span></div>
        <div className="notebook-evidence-meter-track" role="progressbar" aria-label="证据采集进度" aria-valuemin={0} aria-valuemax={scenario.evidence.length} aria-valuenow={found.length}>
          <i style={{ width: `${evidencePercent}%` }} />
        </div>
      </div>
      <div className="notebook-evidence-actions">
        {scenario.evidence.map((item, index) => {
          const collected = found.includes(item.id);
          const locked = !collected && !!item.after?.some((prior) => !found.includes(prior));
          return <button type="button" key={item.id} className="notebook-evidence-choice"
            aria-pressed={collected} aria-disabled={locked || undefined} disabled={collected} onClick={() => inspect(item.id)}>
            <span className="notebook-evidence-choice-mark" aria-hidden="true">{collected ? '✓' : locked ? '↗' : String(index + 1).padStart(2, '0')}</span>
            <span><strong>{item.label}</strong><small>{collected ? '证据已采集' : locked ? '需先完成前序观察' : '选择检查'}</small></span>
          </button>;
        })}
      </div>
      {scenario.evidence.filter((item) => found.includes(item.id)).map((item, index) =>
        <article className="notebook-evidence-result" key={item.id}>
          <span>已确认 · {String(index + 1).padStart(2, '0')}</span><p>{item.finding}</p>
        </article>)}
      <div className="notebook-evidence-footer">
        <span>{ready ? '关键检查完成，可以锁定原因' : '按顺序排查，关键证据齐备后开放诊断'}</span>
        <button type="button" className="notebook-evidence-primary" disabled={!ready} onClick={() => {
          setPhase('diagnosis');
          setFeedback('关键证据完整 · 比较线索并选择最符合的原因。');
        }}>锁定故障原因 <span aria-hidden="true">→</span></button>
      </div>
    </>}

    {phase === 'diagnosis' && <>
      <strong className="notebook-evidence-prompt">哪个原因最符合已采集的证据？</strong>
      <div className="notebook-evidence-results">
        {scenario.evidence.filter((item) => found.includes(item.id)).map((item, index) =>
          <article className="notebook-evidence-result" key={item.id}><span>证据 {String(index + 1).padStart(2, '0')}</span><p>{item.finding}</p></article>)}
      </div>
      <div className="notebook-evidence-actions">
        {scenario.diagnoses.map((item) => <button type="button" className="notebook-evidence-answer" key={item.label}
          onClick={() => decide(item.correct, item.feedback)}>{item.label}<span aria-hidden="true">→</span></button>)}
      </div>
    </>}

    {phase === 'repair' && <>
      <strong className="notebook-evidence-prompt">维修步骤</strong>
      <p className="notebook-evidence-repair">{scenario.repair}</p>
      <div className="notebook-evidence-footer"><span>按对应机型说明处理，维修只在模拟场景中进行</span>
        <button type="button" className="notebook-evidence-primary" onClick={() => {
          setPhase('retest');
          setFeedback('维修步骤已完成 · 选择同工况复测方式。');
        }}>开始复测 <span aria-hidden="true">→</span></button></div>
    </>}

    {phase === 'retest' && <>
      <strong className="notebook-evidence-prompt">选择怎样确认维修有效</strong>
      <div className="notebook-evidence-actions">
        {scenario.retests.map((item) => <button type="button" className="notebook-evidence-answer" key={item.label}
          onClick={() => decide(item.correct, item.feedback)}>{item.label}<span aria-hidden="true">→</span></button>)}
      </div>
    </>}

    {feedback && <p className="notebook-evidence-feedback" role="status" aria-live="polite">{feedback}</p>}
    {phase === 'done' && <div className="notebook-evidence-complete">
      <span className="notebook-evidence-seal" aria-hidden="true">✓</span>
      <div><strong>模拟复测完成</strong><p>观察限制 · {scenario.limitation}</p></div>
      <button type="button" className="notebook-evidence-primary" onClick={onNext}>继续任务 <span aria-hidden="true">→</span></button>
    </div>}
    {phase !== 'done' && <button type="button" className="notebook-evidence-restart" onClick={() => {
      setFound([]);
      setPhase('evidence');
      setFeedback('检查记录已清空 · 从现象和安全流程重新开始。');
    }}>重置本次检查</button>}
  </div>;
}
