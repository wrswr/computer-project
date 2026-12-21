import type { ClinicComponentId } from '../game/types';
import './ClinicEvidenceComparison.css';

export type ClinicComparisonRow = {
  id: ClinicComponentId; label: string; before: string; after?: string; explanation?: string;
};

export function ClinicEvidenceComparison({ rows, pinned, complete, onToggle }: {
  rows: ClinicComparisonRow[]; pinned: ClinicComponentId[]; complete: boolean;
  onToggle: (id: ClinicComponentId) => void;
}) {
  return <section className="clinic-evidence-comparison" aria-label="复测证据对照">
    <strong>{complete ? '维修前后 · 证据对照' : '选择复测对照读数'}</strong>
    <p>{complete ? '查看同一部件在固定工况下的前后读数，区分故障恢复与正常对照。' : '选择要在结案后对照的部件。选择仅用于学习。'}</p>
    <div className="clinic-evidence-options" role="group" aria-label="选择对照部件">
      {rows.map((row) => <button key={row.id} type="button" aria-pressed={pinned.includes(row.id)}
        onClick={() => onToggle(row.id)}>{pinned.includes(row.id) ? '✓ ' : ''}{row.label}</button>)}
    </div>
    {rows.filter((row) => pinned.includes(row.id)).map((row) => <div className="clinic-evidence-pair" key={row.id}>
      <strong>{row.label}</strong><span>维修前 · {row.before}</span>
      {complete && <><span>复测后 · {row.after}</span>{row.explanation && <small>{row.explanation}</small>}</>}
    </div>)}
    {!pinned.length && <small>尚未选择对照读数。</small>}
  </section>;
}
