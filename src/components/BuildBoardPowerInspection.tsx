import { lazy, Suspense, useState } from 'react';
import type { BoardPowerConnector, BoardPowerPose } from '../scene/BoardPowerScene';

const BoardPowerScene = lazy(() => import('../scene/BoardPowerScene').then((module) => ({ default: module.BoardPowerScene })));
const connectorLabels = { atx24: 'ATX 24 针', eps8: 'CPU/EPS 4+4 针' } as const;

const removal = [
  { button: '确认模拟断电', status: '插头还锁在主板上。先确认工坊模拟已关机并拔掉电源线。' },
  { button: '按住插头锁扣', status: '已确认模拟断电。找到插头侧面锁扣，按住使卡齿脱开。' },
  { button: '沿插拔轴提起插头', status: '锁扣已松开。握住插头外壳，沿插拔轴提起，避免拉拽导线。' },
  { button: '重置演示', status: '插头已脱离主板插座。对照空置插座和插头的防呆键位。' },
] as const;

export function BuildBoardPowerInspection() {
  const [open, setOpen] = useState(false);
  const [connector, setConnector] = useState<BoardPowerConnector>('atx24');
  const [showModel, setShowModel] = useState(false);
  const [photoFailed, setPhotoFailed] = useState<Partial<Record<BoardPowerConnector, true>>>({});
  const [step, setStep] = useState(0);
  const pose: BoardPowerPose = step === 3 ? 'removed' : step === 2 ? 'released' : 'seated';

  return <details className="build-part-trial build-hardware-comparison" onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary>查看主板供电插头与锁扣</summary>
    <div className="build-power-inspection-controls" role="group" aria-label="主板供电插头">
      {(['atx24', 'eps8'] as const).map((id) => <button key={id} type="button" aria-pressed={connector === id} onClick={() => {
        if (id === connector) return;
        setConnector(id);
        setStep(0);
      }}>{connectorLabels[id]}</button>)}
    </div>
    <p>{connector === 'atx24'
      ? 'ATX 24 针接主板主供电。观察长形双排插头侧边的锁扣。'
      : 'EPS 供电接 CPU 供电插座。两块四针拼成八针，拆离后演示会分开展示两半。请按接口用途区分 CPU 与显卡供电。'}</p>
    <button type="button" aria-pressed={showModel} onClick={() => setShowModel(!showModel)}>
      {showModel ? '返回近景图' : '打开 3D 拔线演示'}
    </button>
    {open && !showModel && !photoFailed[connector] && <figure className="hardware-comparison-figure">
      <img
        key={connector}
        src={`${import.meta.env.BASE_URL}hardware-studio/${connector}.png`}
        alt={`${connectorLabels[connector]}插头、插座与锁扣结构`}
        loading="lazy"
        decoding="async"
        fetchPriority="low"
        onError={() => setPhotoFailed((previous) => ({ ...previous, [connector]: true }))}
      />
    </figure>}
    {open && showModel && <div className="build-power-inspection-scene">
      <Suspense fallback={<p role="status">正在加载插头模型…</p>}>
        <BoardPowerScene key={connector} connector={connector} pose={pose} />
      </Suspense>
    </div>}
    <p role="status">{removal[step].status}</p>
    <button type="button" onClick={() => setStep((previous) => (previous + 1) % removal.length)}>{removal[step].button}</button>
  </details>;
}
