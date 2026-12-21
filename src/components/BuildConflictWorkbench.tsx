import { useMemo, useState } from 'react';
import {
  getBuildCategories, getBuildHardwarePart, getBuildParts,
  type BuildChallenge, type BuildComponentCategory, type BuildHardwarePart, type BuildSelection,
} from '../content/hardware';
import { evaluateBuild } from '../simulation/build-compatibility';
import './BuildConflictWorkbench.css';

const related: Record<string, BuildComponentCategory[]> = {
  'cpu-socket': ['cpu', 'motherboard'],
  'cpu-memory-generation': ['cpu', 'motherboard', 'memory'],
  'memory-generation': ['memory', 'motherboard', 'cpu'],
  'memory-slots': ['memory', 'motherboard'],
  'cpu-memory-limit': ['cpu', 'memory'],
  'motherboard-memory-limit': ['motherboard', 'memory'],
  'integrated-graphics-unavailable': ['gpu', 'cpu', 'motherboard', 'memory'],
  'integrated-graphics-not-allowed': ['gpu'],
  'integrated-memory-channels': ['memory', 'gpu'],
  'gpu-target': ['gpu', 'cpu', 'memory'],
  'psu-connector': ['psu', 'gpu', 'powerCabling'],
  'psu-wattage': ['psu', 'gpu'],
  'psu-headroom-tight': ['psu', 'cpu', 'gpu'],
  'psu-system-overload': ['psu', 'cpu', 'gpu'],
  'power-gpu-connector': ['powerCabling', 'gpu', 'psu'],
  'vram-target': ['gpu'],
};

export function BuildConflictWorkbench({ selection, challenge, report, linkedParts, onApply }: {
  selection: BuildSelection;
  challenge: BuildChallenge;
  report: ReturnType<typeof evaluateBuild>;
  linkedParts: Record<string, BuildComponentCategory[]>;
  onApply: (category: BuildComponentCategory, id: string) => void;
}) {
  const [issueId, setIssueId] = useState('');
  const [candidateKey, setCandidateKey] = useState('');
  const [notice, setNotice] = useState('');
  const issue = report.issues.find(item => item.id === issueId) ?? report.issues[0];
  const categories = useMemo(() => getBuildCategories(challenge), [challenge]);
  const candidates = useMemo(() => {
    if (!issue) return [];
    const allowed = new Set<BuildComponentCategory>([
      ...(issue.category ? [issue.category] : []), ...(linkedParts[issue.id] ?? []), ...(related[issue.id] ?? []),
    ]);
    const before = new Set(report.issues.map(item => item.id));
    return categories.filter(category => allowed.has(category.id)).flatMap(category => {
      const parts: BuildHardwarePart[] = getBuildParts(category.id, challenge);
      return parts.filter(part => part.id !== selection[category.id]).flatMap(part => {
        const trial = evaluateBuild({ ...selection, [category.id]: part.id }, challenge);
        const after = new Set(trial.issues.map(item => item.id));
        if (after.has(issue.id)) return [];
        return [{
          key: category.id + ':' + part.id, category: category.id, label: category.label, part, trial,
          resolved: report.issues.filter(item => !after.has(item.id)),
          added: trial.issues.filter(item => !before.has(item.id)),
        }];
      });
    });
  }, [issue, categories, challenge, selection, report, linkedParts]);
  const candidate = candidates.find(item => item.key === candidateKey) ?? candidates[0];
  const currentPart = candidate ? getBuildHardwarePart(candidate.category, selection[candidate.category] ?? '') : undefined;
  return <section className="build-conflict-workbench" aria-label="冲突修复工作台">
    <header><small>交付前检查</small><h3>冲突修复工作台</h3></header>
    {notice && <p role="status">{notice}</p>}
    {!issue ? <p>当前配置已通过检查，可以继续原提交流程。</p> : <>
      <div className="build-conflict-issues" role="group" aria-label="选择待处理问题">
        {report.issues.map(item => <button type="button" key={item.id} aria-pressed={issue.id === item.id}
          onClick={() => { setIssueId(item.id); setCandidateKey(''); setNotice(''); }}>{item.title}</button>)}
      </div>
      <p>{issue.detail}</p>
      {candidates.length ? <>
        <label>单件修复候选
          <select value={candidate?.key ?? ''} onChange={event => setCandidateKey(event.target.value)}>
            {candidates.map(item => <option key={item.key} value={item.key}>
              {item.label} · {item.part.name}{item.added.length ? ' · 有新问题' : ''}
            </option>)}
          </select>
        </label>
        {candidate && <>
          <div className="build-conflict-compare">
            <div><small>当前 · {candidate.label}</small><strong>{currentPart?.name ?? '未选'}</strong></div>
            <div><small>候选 · {candidate.label}</small><strong>{candidate.part.name}</strong></div>
          </div>
          <p>{candidate.part.summary} · {candidate.part.detail}</p>
          <p>可解决 · {candidate.resolved.map(item => item.title).join('、')}</p>
          <p className={candidate.added.length ? 'build-conflict-warning' : ''}>
            {candidate.added.length ? '取舍 · 新增问题：' + candidate.added.map(item => item.title).join('、') : '取舍 · 此次换件未引入新的检查问题。'}
            {' '}换件后剩余 {candidate.trial.issues.length} 项问题。
          </p>
          {candidate.added.length > 0 && <details>
            <summary>查看新增问题原因</summary>
            <ul>{candidate.added.map(item => <li key={item.id}><b>{item.title}</b> · {item.detail}</li>)}</ul>
          </details>}
          <p>教学估算 · 整机功耗 {report.estimatedSystemPowerW} → {candidate.trial.estimatedSystemPowerW} W，供电余量 {report.powerHeadroomW} → {candidate.trial.powerHeadroomW} W</p>
          <button type="button" className="secondary-button" onClick={() => {
            onApply(candidate.category, candidate.part.id);
            setNotice('候选已采用，整机检查已更新。继续处理剩余问题或提交。');
            setCandidateKey(''); setIssueId('');
          }}>采用此候选并重新检查 →</button>
        </>}
      </> : <p>当前目录中没有能单独消除此问题的相关部件。请在部件面板检查关联配置，可能需要同时更换多件。</p>}
      <small>候选由当前任务的原兼容性检查计算。采用只更新当前选件，正式交付仍需原提交按钮。</small>
    </>}
  </section>;
}
