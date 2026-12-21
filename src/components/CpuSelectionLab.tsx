import { useState } from 'react';
import './CpuSelectionLab.css';

type Memory = 'DDR4' | 'DDR5';
type CpuSpec = {
  id: string; name: string; generation: string; cores: string; threads: number;
  socket: string; memory: Memory[]; memoryRate: string; power: string; source: string;
};
// Manufacturer specifications for desktop reference models. Independent of game rules.
const cpus: CpuSpec[] = [
  { id: '10400', name: 'Intel Core i5-10400', generation: '第 10 代 Core', cores: '6', threads: 12,
    socket: 'LGA1200', memory: ['DDR4'], memoryRate: 'DDR4-2666', power: 'TDP 65 W',
    source: 'https://www.intel.com/content/www/us/en/products/sku/199271/intel-core-i510400-processor-12m-cache-up-to-4-30-ghz/specifications.html' },
  { id: '12400', name: 'Intel Core i5-12400', generation: '第 12 代 Core', cores: '6P', threads: 12,
    socket: 'LGA1700', memory: ['DDR4', 'DDR5'], memoryRate: 'DDR4-3200 / DDR5-4800', power: '基础功耗 65 W · 最大睿频功耗 117 W',
    source: 'https://www.intel.com/content/www/us/en/products/sku/134586/intel-core-i512400-processor-18m-cache-up-to-4-40-ghz/specifications.html' },
  { id: '14400', name: 'Intel Core i5-14400', generation: '第 14 代 Core', cores: '6P + 4E', threads: 16,
    socket: 'LGA1700', memory: ['DDR4', 'DDR5'], memoryRate: 'DDR4-3200 / DDR5-4800', power: '基础功耗 65 W · 最大睿频功耗 148 W',
    source: 'https://www.intel.com/content/www/us/en/products/sku/236788/intel-core-i5-processor-14400-20m-cache-up-to-4-70-ghz/specifications.html' },
  { id: '5600', name: 'AMD Ryzen 5 5600', generation: 'Ryzen 5000 · Zen 3', cores: '6', threads: 12,
    socket: 'AM4', memory: ['DDR4'], memoryRate: '双条配置最高 DDR4-3200', power: '默认 TDP 65 W',
    source: 'https://www.amd.com/en/support/downloads/drivers.html/processors/ryzen/ryzen-5000-series/amd-ryzen-5-5600.html' },
  { id: '5700x', name: 'AMD Ryzen 7 5700X', generation: 'Ryzen 5000 · Zen 3', cores: '8', threads: 16,
    socket: 'AM4', memory: ['DDR4'], memoryRate: '双条配置最高 DDR4-3200', power: '默认 TDP 65 W',
    source: 'https://www.amd.com/en/support/downloads/drivers.html/processors/ryzen/ryzen-5000-series/amd-ryzen-7-5700x.html' },
  { id: '7600', name: 'AMD Ryzen 5 7600', generation: 'Ryzen 7000 · Zen 4', cores: '6', threads: 12,
    socket: 'AM5', memory: ['DDR5'], memoryRate: '双条配置最高 DDR5-5200', power: '默认 TDP 65 W',
    source: 'https://www.amd.com/en/products/processors/desktops/ryzen/7000-series/amd-ryzen-5-7600.html' },
  { id: '7700', name: 'AMD Ryzen 7 7700', generation: 'Ryzen 7000 · Zen 4', cores: '8', threads: 16,
    socket: 'AM5', memory: ['DDR5'], memoryRate: '双条配置最高 DDR5-5200', power: '默认 TDP 65 W',
    source: 'https://www.amd.com/en/products/processors/desktops/ryzen/7000-series/amd-ryzen-7-7700.html' },
];

type Exercise = { board: string; socket: string; memory: Memory; supported: string[]; minThreads: number };
// Fictional boards with explicit CPU support lists and a suitable BIOS revision.
const exercises: Exercise[] = [
  { board: '训练板 A · LGA1700 DDR4', socket: 'LGA1700', memory: 'DDR4', supported: ['12400', '14400'], minThreads: 16 },
  { board: '训练板 B · AM4 DDR4', socket: 'AM4', memory: 'DDR4', supported: ['5600', '5700x'], minThreads: 16 },
  { board: '训练板 C · AM5 DDR5', socket: 'AM5', memory: 'DDR5', supported: ['7600', '7700'], minThreads: 12 },
  { board: '训练板 D · LGA1200 DDR4', socket: 'LGA1200', memory: 'DDR4', supported: ['10400'], minThreads: 12 },
];

function requirements(cpu: CpuSpec, board: Exercise) {
  return [
    { label: '插槽', pass: cpu.socket === board.socket },
    { label: '内存代际', pass: cpu.memory.includes(board.memory) },
    { label: '主板支持清单', pass: board.supported.includes(cpu.id) },
    { label: '任务线程需求', pass: cpu.threads >= board.minThreads },
  ];
}

function CpuCard({ id, label, onChange }: { id: string; label: string; onChange: (id: string) => void }) {
  const cpu = cpus.find(p => p.id === id)!;
  return <section className="cpu-lab-card">
    <label>对照 {label}<select value={id} onChange={e => onChange(e.target.value)}>
      {cpus.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
    </select></label>
    <strong>{cpu.name}</strong>
    <dl>
      {([['系列', cpu.generation], ['核心 / 线程', `${cpu.cores} / ${cpu.threads}`],
        ['插槽', cpu.socket], ['内存类型', cpu.memory.join(' / ')], ['官方内存速率', cpu.memoryRate], ['功耗字段', cpu.power]] as const)
        .map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}
    </dl>
    <a href={cpu.source} target="_blank" rel="noreferrer">查看厂商规格 ↗</a>
  </section>;
}

function CpuFitPractice() {
  const [index, setIndex] = useState(0);
  const [chosen, setChosen] = useState('');
  const board = exercises[index];
  const cpu = cpus.find(p => p.id === chosen);
  const checks = cpu ? requirements(cpu, board) : [];
  const fits = Boolean(cpu && checks.every(check => check.pass));
  return <section className="cpu-lab-practice" aria-label="CPU 兼容选型练习">
    <header><strong>主板选型练习</strong><small>任务 {index + 1} / {exercises.length}</small></header>
    <p>{board.board} · 至少 {board.minThreads} 线程。教学主板已更新至支持清单所需的 BIOS。</p>
    <p>支持清单 {board.supported.map(id => cpus.find(p => p.id === id)!.name).join('、')}</p>
    <label>选择处理器<select value={chosen} onChange={e => setChosen(e.target.value)}>
      <option value="">请选择型号</option>
      {cpus.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
    </select></label>
    {cpu && <div className="cpu-lab-feedback" role="status">
      <strong>{fits ? '满足本题条件' : '尚有条件不匹配'}</strong>
      <ul>{checks.map(check => <li key={check.label} data-pass={check.pass}>{check.pass ? '✓' : '×'} {check.label}</li>)}</ul>
    </div>}
    <div className="cpu-lab-actions">
      <button type="button" disabled={!chosen} onClick={() => setChosen('')}>重选</button>
      <button type="button" disabled={!fits} onClick={() => { setIndex(i => (i + 1) % exercises.length); setChosen(''); }}>
        {index === exercises.length - 1 ? '重新开始' : '下一题'}
      </button>
    </div>
    <small>支持清单为虚构教学主板数据。真实装机需核对主板具体型号、版本和 BIOS；同插槽也不保证兼容。</small>
  </section>;
}

export function CpuSelectionLab() {
  const [left, setLeft] = useState('12400');
  const [right, setRight] = useState('14400');
  return <details className="cpu-selection-lab">
    <summary>CPU 型号对照与选型练习</summary>
    <p>选择两个桌面处理器，核对平台、核心与线程及功耗字段。P / E 分别表示性能核与能效核。内存速率还受插条配置和主板限制，DDR4 与 DDR5 需匹配主板插槽。</p>
    <div className="cpu-lab-pair">
      <CpuCard id={left} label="A" onChange={setLeft} />
      <CpuCard id={right} label="B" onChange={setRight} />
    </div>
    <p>Intel 旧型号使用 TDP 字段，较新型号列出基础功耗与最大睿频功耗。AMD 此处列默认 TDP。它们各有定义，不能直接当作实测功耗或性能排名。</p>
    <a href="https://www.intel.com/content/www/us/en/support/articles/000055611/processors.html" target="_blank" rel="noreferrer">Intel 功耗字段说明 ↗</a>
    <CpuFitPractice />
  </details>;
}
