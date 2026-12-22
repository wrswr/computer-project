import { useEffect, useState } from 'react';
import './CpuCacheStructureStudy.css';

type CacheCpuId = 'cpu-r7-7800x3d' | 'cpu-r7-9700x';
type CacheView = 'ccd' | 'standard' | 'stacked';

const views: Record<CacheView, { title: string; capacity: string; explanation: string }> = {
  ccd: {
    title: 'CCD · 计算晶粒',
    capacity: '概念层',
    explanation: 'CCD 包含计算核心与本地缓存。图中用一块区域概括计算晶粒，便于观察核心与 L3 的关系；实际晶粒和缓存的物理布局更复杂。',
  },
  standard: {
    title: '常规 L3 · Ryzen 7 9700X',
    capacity: '32 MB L3',
    explanation: '9700X 的官方规格列出 32 MB L3。示意把计算晶粒与 L3 画在同一概念平面，帮助理解它们属于处理器内部缓存结构，不代表真实芯片布局。',
  },
  stacked: {
    title: '3D V-Cache · Ryzen 7 7800X3D',
    capacity: '96 MB L3',
    explanation: '7800X3D 的官方规格列出 96 MB L3，并标注 AMD 3D V-Cache。示意额外缓存以堆叠层表达概念，不展示真实晶粒尺寸、互连或封装截面。',
  },
};

export function CpuCacheStructureStudy({ cpuId }: { cpuId: CacheCpuId }) {
  const [view, setView] = useState<CacheView>(cpuId === 'cpu-r7-7800x3d' ? 'stacked' : 'standard');
  useEffect(() => setView(cpuId === 'cpu-r7-7800x3d' ? 'stacked' : 'standard'), [cpuId]);
  const selected = views[view];

  return <section className="cpu-cache-study" aria-labelledby="cpu-cache-study-title">
    <div className="cpu-cache-study__heading">
      <h3 id="cpu-cache-study-title">L3 结构对照</h3>
      <span>当前选件：{cpuId === 'cpu-r7-7800x3d' ? '7800X3D' : '9700X'}</span>
    </div>
    <p>点选结构块查看概念。对照选择只切换示意，不会更换装机选件。</p>
    <div className={`cpu-cache-study__diagram${view === 'stacked' ? ' cpu-cache-study__diagram--stacked' : ''}`} role="group" aria-label="CPU 缓存结构概念示意">
      <button
        className="cpu-cache-study__block cpu-cache-study__ccd"
        type="button"
        aria-pressed={view === 'ccd'}
        onClick={() => setView('ccd')}
      >
        <strong>CCD / 计算核心</strong>
        <span>概念晶粒</span>
      </button>
      <button
        className="cpu-cache-study__block cpu-cache-study__l3"
        type="button"
        aria-pressed={view === 'standard'}
        onClick={() => setView('standard')}
      >
        <strong>常规 L3</strong>
        <span>9700X · 32 MB</span>
      </button>
      <button
        className="cpu-cache-study__block cpu-cache-study__vcache"
        type="button"
        aria-pressed={view === 'stacked'}
        onClick={() => setView('stacked')}
      >
        <strong>3D V-Cache 层</strong>
        <span>7800X3D · 总 L3 96 MB</span>
      </button>
    </div>
    <p className="cpu-cache-study__explanation" role="status" aria-live="polite">
      <strong>{selected.title} · {selected.capacity}</strong>
      <span>{selected.explanation}</span>
    </p>
    <small className="cpu-cache-study__caveat">非比例概念图，未按真实内部布局绘制。缓存容量不等于帧率，实际收益随游戏/应用和数据访问模式变化。该示意不参与模拟、兼容判定或评分。</small>
  </section>;
}
