import { useState } from 'react';
import { hardwareCatalog, type BuildChallenge, type BuildSelection } from '../content/hardware';
import { evaluateBuild } from '../simulation/build-compatibility';
import { storageComparisonSamples } from './BuildHardwareComparison';
import './BuildStoragePrediction.css';

const scenarios = [
  { title: '归档资料', brief: '长期保存大量文件，较少启动大型程序。' },
  { title: '游戏启动', brief: '频繁启动游戏和加载关卡，需要兼顾空间与读取。' },
  { title: '素材工作站', brief: '经常读取大型素材，关注容量和顺序吞吐。' },
];
const hdd = storageComparisonSamples.find(sample => sample.name.includes('机械硬盘'));

export function BuildStoragePrediction({ challenge, selection }: { challenge: BuildChallenge; selection: BuildSelection }) {
  const [scenario, setScenario] = useState<number | null>(null);
  const [choice, setChoice] = useState('');
  const [revealed, setRevealed] = useState(false);
  const selected = hardwareCatalog.storage.find(part => part.id === choice);
  const isHdd = choice === 'teaching-hdd';
  const capacity = selected?.capacityGb ?? (isHdd ? hdd?.values[0] : undefined);
  const speed = selected?.readSpeedMb ?? (isHdd ? hdd?.values[1] : undefined);
  const report = revealed && selected ? evaluateBuild({ ...selection, storage: selected.id }, challenge) : null;
  const issues = report?.issues.filter(issue => ['storage-target', 'storage-speed-target', 'ssd-sustained-speed-target'].includes(issue.id)) ?? [];

  return <details className="build-storage-prediction">
    <summary>存储选型 · 场景预测</summary>
    <p>先选场景，再预测哪种存储更适合。练习不会应用到正式配置。</p>
    <label>使用场景 <select value={scenario ?? ''} onChange={event => { setScenario(event.target.value === '' ? null : Number(event.target.value)); setChoice(''); setRevealed(false); }}>
      <option value="">选择场景</option>
      {scenarios.map((item, index) => <option key={item.title} value={index}>{item.title}</option>)}
    </select></label>
    {scenario !== null && <>
      <p>{scenarios[scenario].brief}</p>
      <label>预测选件 <select value={choice} onChange={event => { setChoice(event.target.value); setRevealed(false); }}>
        <option value="">选择存储</option>
        {hdd && <option value="teaching-hdd">SATA 机械硬盘 · 教学样机</option>}
        {hardwareCatalog.storage.map(part => <option key={part.id} value={part.id}>{part.name}</option>)}
      </select></label>
      {!revealed && <button type="button" disabled={!choice} onClick={() => setRevealed(true)}>查看目录与任务要求</button>}
    </>}
    {revealed && <div className="build-storage-result" role="status">
      <strong>{selected?.name ?? 'SATA 机械硬盘 · 教学样机'}</strong>
      <dl><dt>接口</dt><dd>{selected?.interface ?? 'SATA'}</dd><dt>容量</dt><dd>{capacity} GB</dd><dt>顺序读取</dt><dd>{speed?.toLocaleString('zh-CN')} MB/s</dd></dl>
      <p>本关要求至少 {challenge.minStorageGb} GB、{challenge.minStorageReadMb.toLocaleString('zh-CN')} MB/s。</p>
      <p>容量 {capacity !== undefined && capacity >= challenge.minStorageGb ? '达到' : '低于'}目标 · 顺序读取 {speed !== undefined && speed >= challenge.minStorageReadMb ? '达到' : '低于'}目标</p>
      {issues.map(issue => <p key={issue.id}>{issue.detail}</p>)}
      <p>{scenario === 0 ? '归档还应考虑备份和访问频率。' : scenario === 1 ? '存储影响加载与资源读取，游戏帧率还取决于 CPU、GPU 等负载。' : '素材吞吐还取决于文件大小、持续负载和散热。'}顺序速度不能直接换算为 FPS。</p>
      <small>机械盘为图鉴教学样机，目录选件按本关规则核对。实际接口与性能需按型号确认。</small>
    </div>}
    {revealed && <button type="button" onClick={() => { setChoice(''); setRevealed(false); }}>重新选型</button>}
  </details>;
}
