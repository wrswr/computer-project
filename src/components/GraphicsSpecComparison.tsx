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
export const graphicsReferences: Reference[] = [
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
const references = graphicsReferences;

type Cause = 'no-igpu' | 'wrong-port' | 'no-board-output' | 'input';
const causes: Record<Cause, string> = {
  'no-igpu': '处理器没有核显',
  'wrong-port': '线缆接到了未启用的输出路径',
  'no-board-output': '主板没有可用的视频输出口',
  input: '显示器选择了其他输入源',
};
const causeChecks: Record<Cause, string> = {
  'no-igpu': '这个判断需要处理器规格显示无图形功能。',
  'wrong-port': '这个判断需要确认线缆接在当前未启用的输出路径。',
  'no-board-output': '这个判断需要主板规格确认没有可用的视频输出。',
  input: '这个判断需要显示器选中的输入源与线缆连接不一致。',
};
const noPictureCases: Array<{
  cpu: string; clues: string[]; cause: Cause; explanation: string; hint: string;
}> = [
  {
    cpu: '12400f',
    clues: ['没有安装独立显卡，显示器接在主板 HDMI。', '显示器与线缆已用其他设备确认正常，输入源也已选 HDMI。'],
    cause: 'no-igpu',
    explanation: 'i5-12400F 没有可用的处理器图形。主板 HDMI 无法自行生成画面，需要安装独显并连接显卡输出。',
    hint: '先查看处理器的图形规格，再确认主板接口是否有信号来源。',
  },
  {
    cpu: '12400',
    clues: ['独显已安装，固件中核显输出已关闭。', '显示器接主板 HDMI，独显的视频口尚未连接；显示器输入源正确。'],
    cause: 'wrong-port',
    explanation: '处理器有核显，当前配置却关闭了这条输出路径。将显示器接到独显的对应视频口，或按设备说明启用核显输出。',
    hint: '核对核显启用状态和线缆实际连接位置。',
  },
  {
    cpu: '7600cpu',
    clues: ['处理器带 Radeon Graphics，系统未安装独显。', '主板规格明确没有 HDMI、DP 或其他可用视频输出，显示器尚无信号连接。'],
    cause: 'no-board-output',
    explanation: 'Ryzen 5 7600 带图形功能，但这块示意主板没有引出可用视频口。需核对主板输出能力，选用支持视频输出的兼容主板或独显。',
    hint: '有核显之后，还要检查主板是否实际提供视频接口。',
  },
  {
    cpu: '12500',
    clues: ['核显已启用，主板 HDMI 与线缆连接正常。', '显示器接 HDMI 1，屏幕菜单却选在 DP；该设备无独显。'],
    cause: 'input',
    explanation: '显示器正在等待 DP 信号。将输入源切到 HDMI 1 后再观察画面，核显和主板 HDMI 已有对应路径。',
    hint: '沿视频线检查到显示器，核对当前选中的输入源。',
  },
];

function NoPicturePractice() {
  const [index, setIndex] = useState(0);
  const [answer, setAnswer] = useState<Cause | null>(null);
  const current = noPictureCases[index];
  const cpu = references.find(p => p.id === current.cpu)!;
  const correct = answer === current.cause;
  function next() {
    setIndex(i => (i + 1) % noPictureCases.length);
    setAnswer(null);
  }
  return <section className="graphics-no-picture" aria-label="桌面无画面诊断练习">
    <header><strong>无画面诊断</strong><small>情境 {index + 1} / {noPictureCases.length}</small></header>
    <p>训练情境 · 处理器 {cpu.name}。根据已确认的线索，选择下一步应核对的原因。</p>
    <ul>{current.clues.map(clue => <li key={clue}>{clue}</li>)}</ul>
    <a href={cpu.source} target="_blank" rel="noreferrer">查看处理器官方规格 ↗</a>
    <fieldset><legend>最符合线索的原因</legend>
      {(Object.keys(causes) as Cause[]).map(id => <button type="button" key={id} aria-pressed={answer === id}
        onClick={() => setAnswer(id)}>{causes[id]}</button>)}
    </fieldset>
    {answer && <div className="graphics-no-picture-feedback" role="status">
      <strong>{correct ? '与线索一致' : '继续核对线索'}</strong>
      <p>{correct ? current.explanation : causeChecks[answer] + ' ' + current.hint}</p>
    </div>}
    <div className="graphics-no-picture-actions">
      <button type="button" onClick={() => setAnswer(null)} disabled={!answer}>重试本题</button>
      <button type="button" onClick={next} disabled={!correct}>{index === noPictureCases.length - 1 ? '重新开始' : '下一题'}</button>
    </div>
    <small>仅模拟桌面显示链路。接线前先按设备说明关机断电，实际接口和固件选项以整机手册为准。</small>
  </section>;
}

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
    <NoPicturePractice />
    <a href="https://www.intel.com/content/www/us/en/support/articles/000057824/graphics.html" target="_blank" rel="noreferrer">Intel 核显与独显说明 ↗</a>
    <span aria-hidden="true"> · </span>
    <a href="https://www.amd.com/en/resources/support-articles/faqs/pa-280.html" target="_blank" rel="noreferrer">AMD 共享内存说明 ↗</a>
    <span aria-hidden="true"> · </span>
    <a href="https://www.intel.com/content/www/us/en/support/articles/000006047/processors.html" target="_blank" rel="noreferrer">Intel 无核显型号列表 ↗</a>
  </details>;
}
