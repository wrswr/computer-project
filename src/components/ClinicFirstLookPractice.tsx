import { useState } from 'react';
import { componentNames } from '../content/component-names';
import { getRootCauses, type ClinicComponentId, type GameCase } from '../game/types';
import type { LoadedClinicCase } from '../content/clinic-case-catalog';
import './ClinicFirstLookPractice.css';

const EARLY_FRAME_CASES = ['PC-014', 'PC-021', 'PC-032'] as const;

export function ClinicFirstLookPractice({ gameCase, completedCaseIds, loadCase }: {
  gameCase: GameCase;
  completedCaseIds: string[];
  loadCase: (caseId: string) => Promise<LoadedClinicCase>;
}) {
  const [selectedPart, setSelectedPart] = useState<ClinicComponentId | null>(null);
  const [comparisonCase, setComparisonCase] = useState<GameCase | null>(null);
  const [comparisonLoading, setComparisonLoading] = useState(false);
  const [comparisonError, setComparisonError] = useState('');
  const rootCauses = getRootCauses(gameCase);
  const options = (Object.keys(gameCase.partReadings) as ClinicComponentId[])
    .filter((id) => Boolean(gameCase.partReadings[id]?.initial))
    .sort((a, b) => componentNames[a].localeCompare(componentNames[b], 'zh-CN'));
  const reading = selectedPart ? gameCase.partReadings[selectedPart] : undefined;
  const isRootCause = selectedPart ? rootCauses.includes(selectedPart) : false;
  const availableComparisons = EARLY_FRAME_CASES.filter((id) => id !== gameCase.id && completedCaseIds.includes(id));

  const loadComparison = async (caseId: string) => {
    setComparisonLoading(true);
    setComparisonError('');
    setComparisonCase(null);
    try {
      const loaded = await loadCase(caseId);
      setComparisonCase(loaded.gameCase);
    } catch {
      setComparisonError('对照病例暂时无法载入，请稍后重试。');
    } finally {
      setComparisonLoading(false);
    }
  };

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
    {EARLY_FRAME_CASES.some((id) => id === gameCase.id) && completedCaseIds.includes(gameCase.id) && availableComparisons.length > 0 && <section className="clinic-first-look-cross-case">
      <strong>跨病例掉帧对照</strong>
      <p>只读取已通关的 PC-014、PC-021、PC-032。先选要核对的证据类别，再按需载入另一份已通关病例，比较同项读数。</p>
      {selectedPart && <div className="clinic-first-look-options" role="group" aria-label="选择已通关对照病例">
        {availableComparisons.map((id) => <button key={id} type="button" disabled={comparisonLoading} onClick={() => void loadComparison(id)}>{id} 对照</button>)}
      </div>}
      {comparisonLoading && <p role="status">正在载入所选对照病例…</p>}
      {comparisonError && <p role="alert">{comparisonError}</p>}
      {comparisonCase && selectedPart && <div className="clinic-first-look-reveal" aria-live="polite">
        <strong>{componentNames[selectedPart]} · 同项读数对照</strong>
        <p>{gameCase.id}：{gameCase.partReadings[selectedPart]?.initial ?? '该病例未提供此项读数。'}</p>
        <p>{comparisonCase.id}：{comparisonCase.partReadings[selectedPart]?.initial ?? '该病例未提供此项读数。'}</p>
        <small>读数并列后可比较异常与正常参照。两案的病因说明留在各自结案档案中；本练习不改变诊断或评分。</small>
      </div>}
    </section>}
  </details>;
}
