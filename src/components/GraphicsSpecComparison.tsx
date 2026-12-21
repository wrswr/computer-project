import { useState } from 'react';
import './GraphicsSpecComparison.css';

type GraphicsKind = 'integrated' | 'none' | 'discrete';
type Reference = {
  id: string;
  name: string;
  series: string;
  kind: GraphicsKind;
  graphics: string;
  memory: string;
  output: string;
  source: string;
};

// Desktop reference products. These specifications do not change game hardware.
const references: Reference[] = [
  { id: '12400', name: 'Intel Core i5-12400', series: '第 12 代 Core · LGA1700', kind: 'integrated',
    graphics: 'Intel UHD Graphics 730', memory: '共享系统内存',
    output: '需主板提供并连接相应视频接口。',
    source: 'https://www.intel.com/content/www/us/en/products/sku/134586/intel-core-i512400-processor-18m-cache-up-to-4-40-ghz/specifications.html' },
  { id: '12400f', name: 'Intel Core i5-12400F', series: '第 12 代 Core · LGA1700', kind: 'none',
    graphics: '无处理器图形', memory: '不适用',
    output: '需要独立显卡提供画面，主板视频口不能凭空产生信号。',
    source: 'https://www.intel.com/content/www/us/en/products/sku/134587/intel-core-i512400f-processor-18m-cache-up-to-4-40-ghz/specifications.html' },
  { id: '12500', name: 'Intel Core i5-12500', series: '第 12 代 Core · LGA1700', kind: 'integrated',
    graphics: 'Intel UHD Graphics 770', memory: '共享系统内存',
    output: '需主板提供并连接相应视频接口。',
    source: 'https://www.intel.com/content/www/us/en/products/sku/96144/intel-core-i512500-processor-18m-cache-up-to-4-60-ghz/specifications.html' },
  { id: '7600cpu', name: 'AMD Ryzen 5 7600', series: 'Ryzen 7000 · AM5', kind: 'integrated',
    graphics: 'AMD Radeon Graphics · 2 个图形核心', memory: '共享系统内存',
    output: '需主板提供并连接相应视频接口。',
    source: 'https://www.amd.com/en/products/processors/desktops/ryzen/7000-series/amd-ryzen-5-7600.html' },
  { id: '7500f', name: 'AMD Ryzen 5 7500F', series: 'Ryzen 7000 · AM5', kind: 'none',
    graphics: '需要独立显卡', memory: '不适用',
    output: '通过独立显卡的视频接口连接显示器。',
    source: 'https://www.amd.com/en/products/processors/desktops/ryzen/7000-series/amd-ryzen-5-7500F.html' },
  { id: '8600g', name: 'AMD Ryzen 5 8600G', series: 'Ryzen 8000G · AM5', kind: 'integrated',
    graphics: 'AMD Radeon 760M · 8 个图形核心', memory: '共享系统内存',
    output: '需主板提供并连接相应视频接口。',
    source: 'https://www.amd.com/en/products/processors/desktops/ryzen/8000-series/amd-ryzen-5-8600g.html' },
  { id: 'rtx4060', name: 'NVIDIA GeForce RTX 4060', series: 'GeForce RTX 40 系列 · 桌面独显', kind: 'discrete',
    graphics: 'GeForce RTX 4060', memory: '8 GB GDDR6 独立显存',
    output: '连接显卡视频口，具体接口以板卡厂商规格为准。',
    source: 'https://www.nvidia.com/en-eu/geforce/graphics-cards/40-series/rtx-4060-4060ti/' },
  { id: 'rx7600', name: 'AMD Radeon RX 7600', series: 'Radeon RX 7000 系列 · 桌面独显', kind: 'discrete',
    graphics: 'Radeon RX 7600', memory: '8 GB GDDR6 独立显存',
    output: '参考规格含 DisplayPort 和 HDMI，具体板卡需核对。',
    source: 'https://www.amd.com/en/products/graphics/desktops/radeon/7000-series/amd-radeon-rx-7600.html' },
];

function ReferenceCard({ id, onChange, label }: { id: string; onChange: (id: string) => void; label: string }) {
  const item = references.find(p => p.id === id)!;
  return <section className="graphics-spec-card">
    <label>对照 {label}<select value={id} onChange={e => onChange(e.target.value)}>
      {references.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
    </select></label>
    <strong>{item.name}</strong>
    <small>{item.series}</small>
    <div className="graphics-spec-route" aria-label="图形结构示意">
      <div><small>内存</small><b>{item.memory}</b></div><span aria-hidden="true">→</span>
      <div><small>图形设备</small><b>{item.graphics}</b></div><span aria-hidden="true">→</span>
      <div><small>显示输出</small><b>{item.kind === 'none' ? '需独显' : item.kind === 'discrete' ? '显卡接口' : '主板接口'}</b></div>
    </div>
    <dl><div><dt>输出条件</dt><dd>{item.output}</dd></div></dl>
    <a href={item.source} target="_blank" rel="noreferrer">查看厂商官方规格 ↗</a>
  </section>;
}

export function GraphicsSpecComparison() {
  const [left, setLeft] = useState('12400');
  const [right, setRight] = useState('12400f');
  return <details className="graphics-spec-compare">
    <summary>核显与独显对照 · 查看官方规格</summary>
    <p>选择两个桌面型号，观察图形来源、内存和显示输出。图示用于理解结构，实际接口与可用性取决于整机配置。</p>
    <div className="graphics-spec-pair">
      <ReferenceCard id={left} onChange={setLeft} label="A" />
      <ReferenceCard id={right} onChange={setRight} label="B" />
    </div>
    <div className="graphics-spec-lesson">
      <p>Intel 这些桌面 F 型号需要独显；AMD 7500F 同样需要独显。型号后缀含义应查对应厂商规格。Ryzen 5 7600 即使没有 G 后缀也带图形功能。</p>
      <p>核显通常使用系统内存，系统显示的共享额度不等于显卡板载显存。这里列出的独显带独立显存。显存容量和核心数量无法单独推算游戏帧率。</p>
    </div>
    <a href="https://www.intel.com/content/www/us/en/support/articles/000057824/graphics.html" target="_blank" rel="noreferrer">Intel 核显与独显说明 ↗</a>
    <span aria-hidden="true"> · </span>
    <a href="https://www.amd.com/en/resources/support-articles/faqs/pa-280.html" target="_blank" rel="noreferrer">AMD 共享内存说明 ↗</a>
    <span aria-hidden="true"> · </span>
    <a href="https://www.intel.com/content/www/us/en/support/articles/000006047/processors.html" target="_blank" rel="noreferrer">Intel 无核显型号列表 ↗</a>
  </details>;
}
