import { useId, useState } from 'react';
import { getHardwarePart, hardwareCatalog, type BuildChallenge, type BuildSelection } from '../content/hardware';
import { resolveBuildGraphics } from '../simulation/build-compatibility';

type Sample = {
  name: string;
  values: [number | undefined, number | undefined];
  platform?: string;
  graphicsMemory?: 'shared' | 'dedicated';
  memoryGb?: number;
  source?: 'training' | 'selected' | 'catalog';
};

const samples = {
  memory: [
    { name: '澄芯 M4 · DDR4 2×8 GB', values: [16, 2], platform: 'DDR4' },
    { name: '远栈 M4 · DDR4 2×16 GB', values: [32, 2], platform: 'DDR4' },
    { name: '澄芯 M5 · DDR5 2×16 GB', values: [32, 2], platform: 'DDR5' },
    { name: '远栈 M5 · DDR5 2×32 GB', values: [64, 2], platform: 'DDR5' },
  ],
  storage: [
    { name: '远栈 D2 · SATA 机械硬盘', values: [2000, 180] },
    { name: '澄芯 S1 · SATA SSD', values: [1000, 520] },
    { name: '远栈 N3 · PCIe 3.0 NVMe', values: [1000, 3200] },
    { name: '澄芯 N4 · PCIe 4.0 NVMe', values: [2000, 6800] },
  ],
  cpu: [
    { name: '北岸 C4 · LGA1700', values: [1, 4], platform: 'LGA1700' },
    { name: '北岸 C6 · LGA1700', values: [2, 6], platform: 'LGA1700' },
    { name: '岚川 R6 · AM4', values: [2, 6], platform: 'AM4' },
    { name: '岚川 R8 · AM5', values: [3, 8], platform: 'AM5' },
  ],
  gpu: [
    { name: '教学集显 · 共享内存', values: [1, 0], graphicsMemory: 'shared', memoryGb: 16 },
    { name: '北岸 G1 · 入门代', values: [1, 4], graphicsMemory: 'dedicated' },
    { name: '岚川 G2 · 主流代', values: [3, 8], graphicsMemory: 'dedicated' },
    { name: '北岸 G3 · 大显存款', values: [3, 16], graphicsMemory: 'dedicated' },
    { name: '岚川 G4 · 高性能款', values: [4, 12], graphicsMemory: 'dedicated' },
  ],
} satisfies Record<string, Sample[]>;

type Category = keyof typeof samples;
export const graphicsComparisonSamples: readonly Sample[] = samples.gpu;
export const storageComparisonSamples: readonly Sample[] = samples.storage;
const labels: Record<Category, string> = { memory: '内存', storage: '存储', cpu: 'CPU', gpu: '显卡' };

function readCatalogCandidate(category: Category, id: string, selection: BuildSelection): Sample | undefined {
  if (category === 'cpu') {
    const part = getHardwarePart('cpu', id);
    return part ? { name: part.name, values: [part.tier, part.cores], platform: part.socket, source: 'catalog' } : undefined;
  }
  if (category === 'gpu') {
    if (id === 'gpu-integrated') {
      const graphics = resolveBuildGraphics({ ...selection, gpu: id });
      return { name: graphics.name, values: [graphics.valid ? graphics.effectiveTier : undefined, undefined], graphicsMemory: 'shared', memoryGb: graphics.sharedSystemMemoryGb || undefined, source: 'catalog' };
    }
    const part = getHardwarePart('gpu', id);
    return part ? { name: part.name, values: [part.tier, part.vramGb], graphicsMemory: 'dedicated', source: 'catalog' } : undefined;
  }
  if (category === 'memory') {
    const part = getHardwarePart('memory', id);
    return part ? { name: part.name, values: [part.capacityGb, part.sticks], platform: part.generation, source: 'catalog' } : undefined;
  }
  const part = getHardwarePart('storage', id);
  return part ? { name: part.name, values: [part.capacityGb, part.readSpeedMb], platform: part.interface, source: 'catalog' } : undefined;
}

export function BuildHardwareComparison({ challenge, selection }: { challenge: BuildChallenge; selection: BuildSelection }) {
  const [isOpen, setIsOpen] = useState(false);
  const [category, setCategory] = useState<Category>('storage');
  const [failedImages, setFailedImages] = useState<Partial<Record<Category, true>>>({});
  const [beforeIndex, setBeforeIndex] = useState(0);
  const [afterChoice, setAfterChoice] = useState('sample:1');
  const [useSelectedBaseline, setUseSelectedBaseline] = useState(true);
  const id = useId();
  const choices: Sample[] = samples[category];
  const installed = readCatalogCandidate(category, selection[category], selection);
  const selectedBaseline: Sample = installed
    ? { ...installed, source: 'selected' }
    : { name: `当前未选配${labels[category]}`, values: [undefined, undefined], source: 'selected' };
  const before = useSelectedBaseline ? selectedBaseline : choices[beforeIndex];
  const catalogParts = hardwareCatalog[category];
  const after = afterChoice.startsWith('catalog:')
    ? readCatalogCandidate(category, afterChoice.slice('catalog:'.length), selection)
    : { ...choices[Number(afterChoice.slice('sample:'.length))], source: 'training' as const };
  const board = getHardwarePart('motherboard', selection.motherboard);
  const metrics: Record<Category, [{ label: string; unit: string; target?: number }, { label: string; unit: string; target?: number }]> = {
    memory: [{ label: '容量', unit: 'GB', target: challenge.minMemoryGb }, { label: '内存条数', unit: '条' }],
    storage: [{ label: '容量', unit: 'GB', target: challenge.minStorageGb }, { label: '顺序读取', unit: 'MB/s', target: challenge.minStorageReadMb }],
    cpu: [{ label: '教学性能等级', unit: '级', target: challenge.minCpuTier }, { label: '核心数', unit: '核' }],
    gpu: [{ label: '教学性能等级', unit: '级', target: challenge.minGpuTier }, { label: '独显显存容量', unit: 'GB', target: challenge.minVramGb }],
  };
  const requiredPlatform = category === 'cpu' ? board?.socket : category === 'memory' ? board?.memoryGeneration : undefined;

  return <details className="build-part-trial build-hardware-comparison" onToggle={(event) => setIsOpen(event.currentTarget.open)}>
    <summary>换件对照台 · 对比当前选件</summary>
    <p>对照当前选件与教学样机或本局硬件目录候选。此处只预览字段差异，不应用候选件，也不修改配置。</p>
    <label htmlFor={id + '-category'}>部件</label>
    <select id={id + '-category'} value={category} onChange={(event) => {
      setCategory(event.target.value as Category);
      setBeforeIndex(0);
      setAfterChoice('sample:1');
      setUseSelectedBaseline(true);
    }}>
      {(Object.keys(labels) as Category[]).map((key) => <option key={key} value={key}>{labels[key]}</option>)}
    </select>
    {isOpen && <figure className="hardware-comparison-figure">
      {!failedImages[category] && <img
        key={category}
        src={`${import.meta.env.BASE_URL}hardware-studio/${category}.png`}
        alt=""
        loading="lazy"
        decoding="async"
        fetchPriority="low"
        onError={() => setFailedImages((previous) => ({ ...previous, [category]: true }))}
      />}
      <figcaption>{labels[category]}结构示意 · 图片适用于部件类别，型号差异见下方对照</figcaption>
    </figure>}
    <label htmlFor={id + '-before'}>基准型号</label>
    <select id={id + '-before'} value={useSelectedBaseline ? 'selected' : beforeIndex} onChange={(event) => {
      if (event.target.value === 'selected') setUseSelectedBaseline(true);
      else {
        setUseSelectedBaseline(false);
        setBeforeIndex(Number(event.target.value));
      }
    }}>
      <option value="selected">当前配置基准：{selectedBaseline?.name}</option>
      {choices.map((sample, index) => <option key={sample.name} value={index}>{sample.name}</option>)}
    </select>
    <p className="hardware-comparison-source-note">
      {useSelectedBaseline
        ? '基准读取本局当前选配目录；候选来源由下方选择，所有候选都只用于预览。'
        : '基准是虚构教学样机；下方可选虚构样机或本局硬件目录候选。'}
      {category === 'memory' && ' 内存条数不等于内存通道数。'}
      {category === 'storage' && ' 顺序读取数据不等于游戏帧率或实际游戏加载时间。'}
    </p>
    <label htmlFor={id + '-after'}>候选型号</label>
    <select id={id + '-after'} value={afterChoice} onChange={(event) => setAfterChoice(event.target.value)}>
      <optgroup label="虚构教学样机">
        {choices.map((sample, index) => <option key={sample.name} value={`sample:${index}`}>{sample.name}</option>)}
      </optgroup>
      <optgroup label="本局硬件目录 · 仅预览">
        {catalogParts.map((part) => <option key={part.id} value={`catalog:${part.id}`}>{part.name}</option>)}
      </optgroup>
    </select>
    <div className="build-part-trial-result" role="status">
      <span className="hardware-comparison-source-note">
        基准：{before.source === 'selected' ? `当前游戏配置 · ${selectedBaseline?.name ?? '未知部件'}` : `虚构教学样机 · ${before.name}`} ·
        候选：{after?.source === 'catalog' ? `本局硬件目录（仅预览） · ${after.name}` : `虚构教学样机 · ${after?.name ?? '未知部件'}`}
      </span>
      {metrics[category].map(({ label, unit, target }, index) => {
        const vram = category === 'gpu' && index === 1;
        const baseValue = before.values[index];
        const base = vram && before.graphicsMemory === 'shared' ? '共享内存' : baseValue;
        if (vram && after?.graphicsMemory === 'shared') {
          return <span key={label}>{label} {typeof base === 'number' ? base + ' GB' : base ?? '未知'} → 共享内存 · 不适用独显容量对照</span>;
        }
        const value = after?.values[index];
        const gap = target === undefined || value === undefined ? undefined : Math.max(target - value, 0);
        return <span key={label} className={gap ? 'trial-added' : undefined}>
          {label} {base === undefined ? '未知' : base} → {value === undefined ? '未知' : `${value} ${unit}`}
          {target === undefined ? '' : value === undefined ? ' · 当前候选缺少该字段，无法判断门槛' : gap ? ` · 距任务门槛差 ${gap} ${unit}` : ` · 达到任务门槛 ${target} ${unit}`}
        </span>;
      })}
      {category === 'cpu' && (before.source === 'selected' || after?.source === 'catalog') && <span>基准 CPU 插槽 {before.platform ?? '未知'} · 候选插槽 {after?.platform ?? '未知'}</span>}
      {category === 'memory' && (before.source === 'selected' || after?.source === 'catalog') && <span>基准代际 {before.platform ?? '未知'} · 基准内存条数 {before.values[1] ?? '未知'} 条（不是通道数）；候选代际 {after?.platform ?? '未知'}，条数 {after?.values[1] ?? '未知'}。</span>}
      {category === 'storage' && (before.source === 'selected' || after?.source === 'catalog') && <span>基准接口类型 {before.platform ?? '未知'} · 候选接口类型 {after?.platform ?? '未知'}；顺序读取不直接代表游戏帧率或加载时间。</span>}
      {requiredPlatform && after?.platform && <span className={requiredPlatform !== after.platform ? 'trial-added' : undefined}>
        当前主板要求 {requiredPlatform}，候选件为 {after.platform}。{requiredPlatform === after.platform ? '此项匹配。' : '此项不匹配，需要更换平台。'}
      </span>}
      {category === 'memory' && <span>装机后的可用容量还取决于 CPU、主板和操作系统的上限。</span>}
      {category === 'storage' && <span>还需核对可用接口、通道和硬盘散热。</span>}
      {category === 'gpu' && <span>独显需核对电源接线和机箱净空。集显使用 CPU 图形与系统内存，需核对主板输出。显存容量与渲染性能分别比较。</span>}
      {category === 'gpu' && before.graphicsMemory && after?.graphicsMemory && <div className="build-gpu-memory-map" aria-label="图形内存路径对照">
        <small className="build-gpu-memory-map-title">图形内存路径 · {before.source === 'selected' ? '当前选配基准' : '教学样机基准'} → {after.source === 'catalog' ? '目录候选' : '教学样机候选'}</small>
        <div className={before.graphicsMemory === 'shared' ? 'build-gpu-memory-node is-shared' : 'build-gpu-memory-node'}>
          <strong>{before.name}</strong><span>{before.graphicsMemory === 'shared' ? '系统内存' : '显卡独立显存'}</span>
          <b>{before.graphicsMemory === 'shared' ? `系统内存池 ${before.memoryGb ?? '未知'} GB · 图形可用量未提供` : `${before.values[1] ?? '未知'} GB 独立显存`}</b>
        </div>
        <span className="build-gpu-memory-arrow" aria-hidden="true">→</span>
        <div className={after.graphicsMemory === 'shared' ? 'build-gpu-memory-node is-shared' : 'build-gpu-memory-node'}>
          <strong>{after.name}</strong><span>{after.graphicsMemory === 'shared' ? '系统内存' : '显卡独立显存'}</span>
          <b>{after.graphicsMemory === 'shared' ? `系统内存池 ${after.memoryGb ?? '未知'} GB · 图形可用量未提供` : `${after.values[1] ?? '未知'} GB 独立显存`}</b>
        </div>
        <p>{after.graphicsMemory === 'shared'
          ? '集成图形处理器从系统内存池取用图形数据。该教学样机未给出可用图形内存额度，不能按整池容量当作显存。'
          : '独立显卡使用自身显存。系统内存容量不会直接加到独立显存上。'}</p>
      </div>}
    </div>
  </details>;
}
