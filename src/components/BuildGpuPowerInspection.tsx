import { lazy, Suspense, useState } from 'react';
import type { GpuPart } from '../content/hardware';
import type { GpuPowerConnectorExample } from '../scene/BoardPowerScene';

const ConnectorScene = lazy(() => import('../scene/BoardPowerScene').then((module) => ({ default: module.BoardPowerScene })));
const pcie = 'gpu-pcie-6plus2';
const newer = 'gpu-12v-2x6';
const examples = {
  [pcie]: { label: 'PCIe 6+2 针', clue: '六针主体加两针副头，对应显卡 PCIe 8 针教学选件。CPU/EPS 4+4 接主板 CPU 供电，接口用途不同。' },
  [newer]: { label: '12V-2×6', clue: '独立教学样件。观察两排电源触点、上方四个较小的侧带触点及侧边锁扣。' },
};

export function BuildGpuPowerInspection({ current }: { current: GpuPart['powerConnector'] }) {
  const [open, setOpen] = useState(false);
  const [example, setExample] = useState<GpuPowerConnectorExample | null>(current === '8-pin' ? pcie : null);
  const [showModel, setShowModel] = useState(false);
  const [removed, setRemoved] = useState(false);
  const [failedImages, setFailedImages] = useState<Partial<Record<GpuPowerConnectorExample, true>>>({});

  function selectExample(next: GpuPowerConnectorExample | null) {
    if (next === example) return;
    setExample(next);
    setRemoved(false);
    setShowModel(false);
  }

  if (current === 'none') return <p>当前独立显卡由 PCIe 插槽供电，无需辅助供电线。</p>;

  return <details className="build-part-trial build-hardware-comparison" onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary>查看显卡供电接口</summary>
    <p>当前显卡接口 · {current === '8-pin' ? 'PCIe 8 针' : '12VHPWR'}</p>
    <div className="build-power-inspection-controls" role="group" aria-label="显卡供电示意">
      {current === '12VHPWR' && <button type="button" aria-pressed={example === null} onClick={() => selectExample(null)}>当前 12VHPWR</button>}
      <button type="button" aria-pressed={example === pcie} onClick={() => selectExample(pcie)}>
        PCIe 6+2 针 · {current === '8-pin' ? '当前接口示意' : '参考'}
      </button>
      <button type="button" aria-pressed={example === newer} onClick={() => selectExample(newer)}>12V-2×6 · 参考</button>
    </div>
    {example ? <>
      <p>{examples[example].clue}</p>
      <button type="button" aria-pressed={showModel} onClick={() => setShowModel(!showModel)}>
        {showModel ? '返回近景图' : '查看 3D 结构'}
      </button>
      {open && !showModel && !failedImages[example] && <figure className="hardware-comparison-figure">
        <img
          key={example}
          src={`${import.meta.env.BASE_URL}hardware-studio/${example}.png`}
          alt={`${examples[example].label}显卡供电插头和插座近景`}
          loading="lazy"
          decoding="async"
          fetchPriority="low"
          onError={() => setFailedImages((previous) => ({ ...previous, [example]: true }))}
        />
      </figure>}
      {open && showModel && <>
        <div className="build-power-inspection-scene">
          <Suspense fallback={<p role="status">正在加载显卡接口模型…</p>}>
            <ConnectorScene key={example} connector={example} pose={removed ? 'removed' : 'seated'} />
          </Suspense>
        </div>
        <button type="button" aria-pressed={removed} onClick={() => setRemoved(!removed)}>分离插头查看触点</button>
      </>}
    </> : <p>当前 12VHPWR 选件使用装配舱原有线束示意。12V-2×6 可以作为另一种接口结构单独查看，装配仍按当前显卡标记选择线束。</p>}
  </details>;
}
