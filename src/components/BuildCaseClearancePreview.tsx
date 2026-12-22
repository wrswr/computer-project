import { useState } from 'react';
import { getHardwarePart } from '../content/hardware';
import './BuildCaseClearancePreview.css';

const NORTH_CASE_ID = 'case-fractal-north-tg-fd-c-nor1c-01';
const gpuLimits = {
  frontFan: { label: '前置风扇条件', mm: 355, detail: '厂商标注此前置风扇配置下显卡最长 355 mm。' },
  frontRadiator360: { label: '360 mm 前置冷排条件', mm: 300, detail: '厂商标注安装 360 mm 前置冷排时显卡最长 300 mm。' },
} as const;
const psuLimits = {
  oneTray: { label: '保留一个硬盘托架', mm: 255, detail: '厂商标注使用一个硬盘托架时 ATX 电源最长 255 mm。' },
  twoTrays: { label: '保留两个硬盘托架', mm: 155, detail: '厂商标注使用两个硬盘托架时 ATX 电源最长 155 mm。' },
} as const;

// These dimensions already appear in the matching manufacturer-SKU details in hardware.ts.
// Keep unknown and training PSUs out until their physical length is documented there.
const auditedPsuLengthMm: Readonly<Record<string, number>> = {
  'psu-corsair-cv650-cp9020236': 125,
  'psu-corsair-rm750x-2021-cp9020199': 160,
};

type Props = { caseId: string; gpuId: string; psuId: string };
type GpuCondition = keyof typeof gpuLimits;
type PsuCondition = keyof typeof psuLimits;

function Headroom({ label, actual, limit }: { label: string; actual: number; limit: number }) {
  const delta = limit - actual;
  return <div className={`build-clearance-reading${delta < 0 ? ' is-over' : ''}`}>
    <span>{label}</span>
    <strong>{delta < 0 ? `超出 ${Math.abs(delta)} mm` : delta === 0 ? '正好到限值 · 0 mm 余量' : `余量 ${delta} mm`}</strong>
    <small>部件 {actual} mm · 条件限值 {limit} mm</small>
  </div>;
}

export function BuildCaseClearancePreview({ caseId, gpuId, psuId }: Props) {
  const [gpuCondition, setGpuCondition] = useState<GpuCondition>('frontFan');
  const [psuCondition, setPsuCondition] = useState<PsuCondition>('oneTray');

  if (caseId !== NORTH_CASE_ID) return <section className="build-case-clearance" aria-label="机箱条件净空规划预览">
    <div className="build-case-clearance-heading"><span>CASE FIT / PLANNING</span><strong>条件净空规划预览</strong></div>
    <p>当前目录没有为所选机箱录入可核对的前置冷排/硬盘托架组合限值。本预览暂只覆盖 Fractal Design North TG，不用通用机箱基线推算条件净空。</p>
  </section>;

  const gpu = getHardwarePart('gpu', gpuId);
  const psu = getHardwarePart('psu', psuId);
  const gpuLimit = gpuLimits[gpuCondition];
  const psuLimit = psuLimits[psuCondition];
  const gpuLength = gpu && gpu.lengthMm > 0 && gpu.specSourceUrl && gpu.specCheckedAt ? gpu.lengthMm : undefined;
  const psuLength = psu ? auditedPsuLengthMm[psu.id] : undefined;

  return <section className="build-case-clearance" aria-label="Fractal North 条件净空规划预览">
    <div className="build-case-clearance-heading"><span>CASE FIT / PLANNING</span><strong>Fractal North 条件净空</strong></div>
    <p className="build-case-clearance-disclaimer">规划假设预览，只计算尺寸余量。切换条件不会安装前置冷排、增减硬盘托架或更改当前配置、评分与存档。</p>

    <div className="build-clearance-group">
      <fieldset>
        <legend>显卡前方条件</legend>
        {(Object.keys(gpuLimits) as GpuCondition[]).map((key) => <label className={gpuCondition === key ? 'is-selected' : ''} key={key}>
          <input type="radio" name="north-gpu-clearance-condition" checked={gpuCondition === key} onChange={() => setGpuCondition(key)} />
          <span>{gpuLimits[key].label}</span>
        </label>)}
      </fieldset>
      <p>{gpuLimit.detail}</p>
      {gpuLength !== undefined
        ? <Headroom label={gpu?.name ?? '显卡'} actual={gpuLength} limit={gpuLimit.mm} />
        : <div className="build-clearance-unknown"><strong>显卡净空余量未知</strong><small>{gpu ? `${gpu.name} 没有可核对的产品卡长记录。` : '未找到当前显卡目录记录。'} 不用教学估值代替实物尺寸。</small></div>}
      {gpu?.specSourceUrl && gpuLength !== undefined && <a href={gpu.specSourceUrl} target="_blank" rel="noreferrer">显卡厂商规格 ↗</a>}
    </div>

    <div className="build-clearance-group">
      <fieldset>
        <legend>硬盘托架条件</legend>
        {(Object.keys(psuLimits) as PsuCondition[]).map((key) => <label className={psuCondition === key ? 'is-selected' : ''} key={key}>
          <input type="radio" name="north-psu-clearance-condition" checked={psuCondition === key} onChange={() => setPsuCondition(key)} />
          <span>{psuLimits[key].label}</span>
        </label>)}
      </fieldset>
      <p>{psuLimit.detail}</p>
      {psuLength !== undefined
        ? <Headroom label={psu?.name ?? '电源'} actual={psuLength} limit={psuLimit.mm} />
        : <div className="build-clearance-unknown"><strong>电源净空余量未知</strong><small>{psu ? `${psu.name} 没有已记录的机身长度。` : '未找到当前电源目录记录。'} 仅两款已记录厂商尺寸的 Corsair 型号参与计算。</small></div>}
      {psu?.specSourceUrl && psuLength !== undefined && <a href={psu.specSourceUrl} target="_blank" rel="noreferrer">电源厂商规格 ↗</a>}
    </div>
    <small className="build-clearance-footnote">来源机箱规格：<a href="https://www.fractal-design.com/products/cases/north-series/north/north-charcoal-black/" target="_blank" rel="noreferrer">Fractal Design North TG · FD-C-NOR1C-01 ↗</a>。实际安装还要核对部件公差、线缆弯折、风扇/冷排厚度及具体安装方式；规划余量不代表实际装配验证。</small>
  </section>;
}
