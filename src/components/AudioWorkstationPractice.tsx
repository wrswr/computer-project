import { useState } from 'react';
import { graduationChallenge, defaultBuildSelection, getHardwarePart, hardwareCatalog, type BuildSelection } from '../content/hardware';
import { evaluateBuild } from '../simulation/build-compatibility';
import './AudioWorkstationPractice.css';

// Local teaching contract, deliberately excluded from the published challenge catalog.
const practice = {
  ...graduationChallenge,
  id: 'practice-audio-workstation',
  title: '音频制作工作站训练',
  brief: '为多轨录音与插件处理选择兼容的桌面配置。',
  scenario: '多轨录音与混音',
  minCpuTier: 3, minGpuTier: 1, minMemoryGb: 32, minVramGb: 0,
  textureWorkingSetGb: 0, minStorageGb: 2000, minStorageReadMb: 3000,
  workloadWeights: { cpu: 0.55, gpu: 0.05, memory: 0.25, storage: 0.15 },
};
const categories = ['cpu', 'motherboard', 'memory', 'gpu', 'storage', 'cooler', 'psu', 'case'] as const;
const names = { cpu: '处理器', motherboard: '主板', memory: '内存', gpu: '显卡', storage: '素材盘', cooler: '散热器', psu: '电源', case: '机箱' };

export function AudioWorkstationPractice() {
  const [draft, setDraft] = useState<BuildSelection>(() => ({ ...defaultBuildSelection }));
  const [checked, setChecked] = useState(false);
  const report = checked ? evaluateBuild(draft, practice) : null;
  const cpu = getHardwarePart('cpu', draft.cpu);
  const memory = getHardwarePart('memory', draft.memory);
  const storage = getHardwarePart('storage', draft.storage);
  return <details className="audio-workstation-practice">
    <summary>毕业用途训练 · 多轨音频工作站</summary>
    <p>为多轨录音与插件处理选择配置。优先 CPU、内存和素材盘，图形性能要求较低。练习选择仅在当前界面保留。</p>
    <p>教学目标 · CPU 等级 ≥ 3，内存 ≥ 32 GB，素材盘 ≥ 2 TB，读取 ≥ 3000 MB/s。</p>
    <div className="audio-workstation-practice__parts">{categories.map(key => <label key={key}>{names[key]}
      <select value={draft[key]} onChange={event => { setDraft(current => ({ ...current, [key]: event.target.value })); setChecked(false); }}>
        {hardwareCatalog[key].map(part => <option key={part.id} value={part.id}>{part.name}</option>)}
      </select>
    </label>)}</div>
    <button type="button" onClick={() => setChecked(true)}>核对工作站配置</button>
    {report && <div role="status"><strong>{report.passed ? '教学配置达标' : `${report.issues.length} 项需调整`}</strong>
      {report.issues.length > 0 && <ul>{report.issues.map(issue => <li key={issue.id}>{issue.title} · {issue.detail}</li>)}</ul>}
      <ul>
        <li>{cpu ? `${cpu.name} · 教学等级 ${cpu.tier}。插件处理需要计算余量，等级无法直接预测实时延迟。` : '处理器规格未知。'}</li>
        <li>{memory ? `${memory.name} · ${memory.capacityGb} GB / ${memory.sticks} 条 / ${memory.generation}。大型采样库优先关注容量与平台兼容。` : '内存规格未知。'}</li>
        <li>{storage ? `${storage.name} · ${storage.capacityGb} GB / 目录读取 ${storage.readSpeedMb} MB/s。素材容量与读速影响加载，无法据此推算音频延迟。` : '素材盘规格未知。'}</li>
      </ul>
      <p>本练习降低图形性能权重，保留兼容与供电检查。升级显卡通常无法解决音频缓冲或驱动造成的延迟。</p>
      <p>稳定储备 {report.stabilityScore} · 能效 {report.efficiencyScore} · 整机教学估算 {report.estimatedSystemPowerW} W。</p>
    </div>}
    <small>低延迟录音还取决于音频接口、驱动、缓冲区及实时调度。本练习仅核对目录中的硬件条件，不预测实际音频延迟。练习不进入正式榜单或存档。</small>
  </details>;
}
