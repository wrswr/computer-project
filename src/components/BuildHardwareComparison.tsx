import { useId, useState } from 'react';
import { getHardwarePart, type BuildChallenge, type BuildSelection } from '../content/hardware';

type Sample = {
  name: string;
  values: [number, number];
  platform?: string;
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
    { name: '北岸 G1 · 入门代', values: [1, 4] },
    { name: '岚川 G2 · 主流代', values: [3, 8] },
    { name: '北岸 G3 · 大显存款', values: [3, 16] },
    { name: '岚川 G4 · 高性能款', values: [4, 12] },
  ],
} satisfies Record<string, Sample[]>;

type Category = keyof typeof samples;
const labels: Record<Category, string> = { memory: '内存', storage: '存储', cpu: 'CPU', gpu: '显卡' };

export function BuildHardwareComparison({ challenge, selection }: { challenge: BuildChallenge; selection: BuildSelection }) {
  const [isOpen, setIsOpen] = useState(false);
  const [category, setCategory] = useState<Category>('storage');
  const [failedImages, setFailedImages] = useState<Partial<Record<Category, true>>>({});
  const [beforeIndex, setBeforeIndex] = useState(0);
  const [afterIndex, setAfterIndex] = useState(1);
  const id = useId();
  const choices: Sample[] = samples[category];
  const before = choices[beforeIndex];
  const after = choices[afterIndex];
  const board = getHardwarePart('motherboard', selection.motherboard);
  const metrics: Record<Category, [{ label: string; unit: string; target?: number }, { label: string; unit: string; target?: number }]> = {
    memory: [{ label: '套装容量', unit: 'GB', target: challenge.minMemoryGb }, { label: '内存条数', unit: '条' }],
    storage: [{ label: '容量', unit: 'GB', target: challenge.minStorageGb }, { label: '顺序读取', unit: 'MB/s', target: challenge.minStorageReadMb }],
    cpu: [{ label: '教学性能等级', unit: '级', target: challenge.minCpuTier }, { label: '核心数', unit: '核' }],
    gpu: [{ label: '教学性能等级', unit: '级', target: challenge.minGpuTier }, { label: '显存', unit: 'GB', target: challenge.minVramGb }],
  };
  const requiredPlatform = category === 'cpu' ? board?.socket : category === 'memory' ? board?.memoryGeneration : undefined;

  return <details className="build-part-trial build-hardware-comparison" onToggle={(event) => setIsOpen(event.currentTarget.open)}>
    <summary>换件对照台 · 比较教学样机</summary>
    <p>任选两件，对照当前任务门槛。厂牌、型号和性能数值均为虚构教学设定。对照结果供练习使用。</p>
    <label htmlFor={id + '-category'}>部件</label>
    <select id={id + '-category'} value={category} onChange={(event) => {
      setCategory(event.target.value as Category);
      setBeforeIndex(0);
      setAfterIndex(1);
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
    <select id={id + '-before'} value={beforeIndex} onChange={(event) => setBeforeIndex(Number(event.target.value))}>
      {choices.map((sample, index) => <option key={sample.name} value={index}>{sample.name}</option>)}
    </select>
    <label htmlFor={id + '-after'}>候选型号</label>
    <select id={id + '-after'} value={afterIndex} onChange={(event) => setAfterIndex(Number(event.target.value))}>
      {choices.map((sample, index) => <option key={sample.name} value={index}>{sample.name}</option>)}
    </select>
    <div className="build-part-trial-result" role="status">
      {metrics[category].map(({ label, unit, target }, index) => {
        const value = after.values[index];
        const gap = target === undefined ? 0 : Math.max(target - value, 0);
        return <span key={label} className={gap ? 'trial-added' : undefined}>
          {label} {before.values[index]} → {value} {unit}
          {target === undefined ? '' : gap ? ` · 距任务门槛差 ${gap} ${unit}` : ` · 达到任务门槛 ${target} ${unit}`}
        </span>;
      })}
      {requiredPlatform && after.platform && <span className={requiredPlatform !== after.platform ? 'trial-added' : undefined}>
        当前主板要求 {requiredPlatform}，候选件为 {after.platform}。{requiredPlatform === after.platform ? '此项匹配。' : '此项不匹配，需要更换平台。'}
      </span>}
      {category === 'memory' && <span>装机后的可用容量还取决于 CPU、主板和操作系统的上限。</span>}
      {category === 'storage' && <span>还需核对可用接口、通道和硬盘散热。</span>}
      {category === 'gpu' && <span>还需核对电源接线和机箱净空。显存容量与渲染性能分别比较。</span>}
    </div>
  </details>;
}
