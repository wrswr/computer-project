import { useState } from 'react';
import { componentNames } from '../content/component-names';
import { getRootCauses, type ClinicComponentId, type GameCase } from '../game/types';
import './ClinicFirstLookPractice.css';

export function ClinicFirstLookPractice({ gameCase }: { gameCase: GameCase }) {
  const [selectedPart, setSelectedPart] = useState<ClinicComponentId | null>(null);
  const rootCauses = getRootCauses(gameCase);
  const options = (Object.keys(gameCase.partReadings) as ClinicComponentId[])
    .filter((id) => Boolean(gameCase.partReadings[id]?.initial))
    .sort((a, b) => componentNames[a].localeCompare(componentNames[b], 'zh-CN'));
  const reading = selectedPart ? gameCase.partReadings[selectedPart] : undefined;
  const isRootCause = selectedPart ? rootCauses.includes(selectedPart) : false;

  if (options.length < 2) return null;

  return <details className="clinic-first-look-practice">
    <summary>本案复盘 · 先看哪一项？</summary>
    <p>可选练习，不影响本案评级。阅读症状后先选一项最值得检查的部件；选中后查看这项读数和原因。</p>
    <blockquote>{gameCase.symptom}</blockquote>
    <div role="group" aria-label="选择优先检查的部件" className="clinic-first-look-options">
      {options.map((id) => <button key={id} type="button" aria-pressed={selectedPart === id} onClick={() => setSelectedPart(id)}>
        {componentNames[id]}
      </button>)}
    </div>
    {selectedPart && reading && <section className="clinic-first-look-reveal" aria-live="polite">
      <strong>{isRootCause ? '病因证据' : '对照证据'} · {componentNames[selectedPart]}</strong>
      <p>{reading.initial}</p>
      <small>{isRootCause
        ? gameCase.rootCauseExplanations?.[selectedPart] ?? reading.causeExplanation ?? '这项读数属于本案病因链，应与其余证据一起判断。'
        : gameCase.wrongFeedback[selectedPart] ?? reading.causeExplanation ?? '这项读数可作对照，尚不足以解释本案症状。'}</small>
      <button type="button" onClick={() => setSelectedPart(null)}>再判断一次</button>
    </section>}
  </details>;
}
