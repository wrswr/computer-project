import { useState } from 'react';
import { graphicsReferences } from './GraphicsSpecComparison';
import './GraphicsMemoryLab.css';

export function GraphicsMemoryLab() {
  const [id, setId] = useState('rtx4060');
  const [workset, setWorkset] = useState(6);
  const [ram, setRam] = useState(16);
  const [bandwidth, setBandwidth] = useState('standard');
  const [prediction, setPrediction] = useState<'local' | 'pressure' | null>(null);
  const [revealed, setRevealed] = useState(false);
  const reference = graphicsReferences.find(item => item.id === id)!;
  const discrete = reference.kind === 'discrete';
  const available = discrete ? 8 : Math.max(0, ram - 8);
  const pressure = workset > available;
  function clear() { setPrediction(null); setRevealed(false); }
  return <section className="graphics-memory-lab" aria-label="显存与系统内存练习">
    <h3>显存与系统内存 · 工作集实验</h3>
    <p>选择参考型号和教学负载，先预测图形工作集是否超过可用空间。</p>
    <label>图形来源<select value={id} onChange={e => { setId(e.target.value); clear(); }}>
      {graphicsReferences.filter(item => item.kind !== 'none').map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
    </select></label>
    <label>系统内存<select value={ram} onChange={e => { setRam(Number(e.target.value)); clear(); }}>{[8, 16, 32, 64].map(n => <option key={n} value={n}>{n} GB</option>)}</select></label>
    <label>教学纹理工作集<select value={workset} onChange={e => { setWorkset(Number(e.target.value)); clear(); }}>{[2, 4, 6, 8, 10, 12, 16].map(n => <option key={n} value={n}>{n} GB</option>)}</select></label>
    <label>教学带宽条件<select value={bandwidth} onChange={e => { setBandwidth(e.target.value); clear(); }}><option value="standard">基准带宽</option><option value="limited">受限带宽</option></select></label>
    <a href={reference.source} target="_blank" rel="noreferrer">查看型号官方规格 ↗</a>
    <fieldset><legend>工作集能否放入可用图形内存？</legend>
      {(['local', 'pressure'] as const).map(value => <button key={value} type="button" aria-pressed={prediction === value} disabled={revealed} onClick={() => setPrediction(value)}>{value === 'local' ? '可以' : '超限'}</button>)}
      {!revealed && <button type="button" disabled={!prediction} onClick={() => setRevealed(true)}>核对预测</button>}
    </fieldset>
    {revealed && <div className="graphics-memory-lab__result" role="status">
      <strong>{(prediction === 'pressure') === pressure ? '预测正确' : '预测有误'}</strong>
      <p>{discrete ? '独立显存' : '共享系统内存教学可用量'} {available} GB · 工作集 {workset} GB · {pressure ? `超出 ${workset - available} GB` : '容量可容纳'}。</p>
      <div className="graphics-memory-lab__chart" aria-hidden="true">
        {[['可用容量', available], ['纹理工作集', workset]].map(([label, value]) => <div key={label}>
          <span>{label}</span><div className="graphics-memory-lab__bar"><i style={{ width: `${Number(value) / Math.max(available, workset, 1) * 100}%` }} /></div>
        </div>)}
      </div>
      <p>{discrete ? '独显使用板载显存；增加系统内存不会直接增加显卡显存。' : '核显与 CPU 共享系统内存及其带宽。这里假设系统占用 8 GB，实际可用量由平台与负载决定。'}</p>
      <p>{bandwidth === 'limited' ? '带宽受限时，即使容量足够，传输也可能成为瓶颈。' : '基准带宽下仍需区分容量与传输速率。'}{pressure && ' 超限可能导致数据迁移或降低纹理设置。'}</p>
      <button type="button" onClick={clear}>重新预测</button>
    </div>}
    <small>独显参考型号采用目录所列 8 GB 显存。工作集、系统占用及带宽档位均为教学假设，不代表实测 FPS 或实际性能。</small>
  </section>;
}
