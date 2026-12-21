import { useState } from 'react';
import { hardwareCatalog } from '../content/hardware';
import './AtlasModelComparison.css';

type Category = 'cpu' | 'gpu' | 'memory' | 'storage';
const labels: Record<Category, string> = { cpu: '处理器', gpu: '显卡', memory: '内存', storage: '存储' };
const categories: Category[] = ['cpu', 'gpu', 'memory', 'storage'];

function describe(id: string, category: Category) {
  if (category === 'cpu') {
    const p = hardwareCatalog.cpu.find(p => p.id === id);
    return p && { part: p, rows: [['平台插槽', p.socket], ['内存支持', p.memoryGenerations.join(' / ')], ['核心数', String(p.cores)], ['标称功耗字段', `${p.tdpW} W`], ['性能等级', `${p.tier} · 游戏相对等级`]] };
  }
  if (category === 'gpu') {
    const p = hardwareCatalog.gpu.find(p => p.id === id);
    return p && { part: p, rows: [['显存', `${p.vramGb} GB`], ['性能等级', `${p.tier} · 游戏相对等级`], ['长度', `${p.lengthMm} mm`], ['功耗字段', `${p.tdpW} W`], ['供电接口', p.powerConnector]] };
  }
  if (category === 'memory') {
    const p = hardwareCatalog.memory.find(p => p.id === id);
    return p && { part: p, rows: [['代际', p.generation], ['容量', `${p.capacityGb} GB`], ['条数', String(p.sticks)]] };
  }
  const p = hardwareCatalog.storage.find(p => p.id === id);
  return p && { part: p, rows: [['接口', p.interface], ['容量', `${p.capacityGb} GB`], ['顺序读取字段', `${p.readSpeedMb} MB/s`]] };
}

const lessons: Record<Category, string> = {
  cpu: '插槽和内存代际决定平台适配。核心数与游戏等级不能直接换算成帧率。',
  gpu: '显存容量影响高纹理工作集，渲染能力还取决于负载。接口和长度需要同时核对。',
  memory: '容量影响多任务空间，代际决定插槽适配。条数不能单独证明已启用双通道。',
  storage: '接口与容量影响安装和空间。顺序读取不能直接换算为游戏帧率或随机访问速度。',
};

export function AtlasModelComparison() {
  const [category, setCategory] = useState<Category>('cpu');
  const [left, setLeft] = useState(hardwareCatalog.cpu[0]?.id ?? '');
  const [right, setRight] = useState(hardwareCatalog.cpu[1]?.id ?? '');
  function changeCategory(next: Category) {
    setCategory(next);
    setLeft(hardwareCatalog[next][0]?.id ?? '');
    setRight(hardwareCatalog[next][1]?.id ?? '');
  }
  return <details className="atlas-model-compare">
    <summary>型号对照台 · 自选两个目录部件</summary>
    <p>目录规格与教学参数分开阅读。此处仅供观察，不会改变装机配置或战局。</p>
    <div className="atlas-model-categories" role="group" aria-label="对照类别">
      {categories.map(c => <button type="button" key={c} aria-pressed={category === c} onClick={() => changeCategory(c)}>{labels[c]}</button>)}
    </div>
    <div className="atlas-model-pair">
      {([['A', left, setLeft], ['B', right, setRight]] as const).map(([label, id, setId]) => {
        const detail = describe(id, category);
        return <section key={label}>
          <label>型号 {label}<select value={id} onChange={e => setId(e.target.value)}>
            <option value="">选择型号</option>
            {hardwareCatalog[category].map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select></label>
          {detail && <><strong>{detail.part.name}</strong><small>{detail.part.specSourceUrl ? '含规格来源 · 游戏参数仍为教学模型' : '目录教学参数 · 未附厂商规格来源'}</small>
            <dl>{detail.rows.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
            {detail.part.specSourceUrl && <a href={detail.part.specSourceUrl} target="_blank" rel="noreferrer">查看目录所附规格来源 ↗</a>}
          </>}
        </section>;
      })}
    </div>
    <p className="atlas-model-lesson">{lessons[category]}</p>
  </details>;
}
