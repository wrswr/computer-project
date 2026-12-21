import { useState } from 'react';

export type BuildPartTrialResult = {
  score: number;
  delta: number;
  passed: boolean;
  resolved: string[];
  added: string[];
  remaining: number;
};

type BuildPartTrialProps = {
  label: string;
  choices: Array<{ id: string; name: string }>;
  selectedId: string;
  preview: (id: string) => BuildPartTrialResult;
  apply: (id: string) => void;
};

export function BuildPartTrial({ label, choices, selectedId, preview, apply }: BuildPartTrialProps) {
  const [candidateId, setCandidateId] = useState(selectedId);
  const result = candidateId !== selectedId && choices.some((choice) => choice.id === candidateId)
    ? preview(candidateId)
    : null;

  return <details className="build-part-trial">
    <summary>试装比较 · {label}</summary>
    <p>先查看候选件对当前方案的影响，确认后才会换装。</p>
    <label htmlFor="build-part-trial-select">候选件</label>
    <select id="build-part-trial-select" value={candidateId} onChange={(event) => setCandidateId(event.target.value)}>
      {choices.map((choice) => <option key={choice.id} value={choice.id}>{choice.name}{choice.id === selectedId ? ' · 当前' : ''}</option>)}
    </select>
    <div className="build-part-trial-result" role="status" aria-live="polite">
      {result ? <>
        <strong>{result.score} / 100 · {result.delta > 0 ? `+${result.delta}` : result.delta} 分</strong>
        <span>{result.passed ? '换装后满足交付条件' : `换装后仍有 ${result.remaining} 项待处理`}</span>
        {result.resolved.map((title) => <span className="trial-resolved" key={title}>✓ 解决 · {title}</span>)}
        {result.added.map((title) => <span className="trial-added" key={title}>! 新增 · {title}</span>)}
      </> : <span>选择另一件候选件查看变化。</span>}
    </div>
    <button type="button" disabled={!result} onClick={() => { if (result) apply(candidateId); }}>确认换装</button>
  </details>;
}
