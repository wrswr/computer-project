import { lazy, Suspense, useState } from 'react';
import { useRenderProfile } from '../scene/render-quality';
import type { ViewCommand } from '../scene/AtlasHardwareViewer';
import type { SimulationComponentId } from '../simulation/engine';
import './AtlasModelViewer.css';

const Viewer = lazy(() => import('../scene/AtlasHardwareViewer'));
const supported = new Set<string>(['cpu', 'gpu', 'memory', 'storage', 'motherboard', 'cooling', 'power', 'case']);

export function AtlasModelViewer({ partId, name }: { partId: string; name: string }) {
  const [open, setOpen] = useState(false);
  const [command, setCommand] = useState<ViewCommand | null>(null);
  const profile = useRenderProfile();
  if (!supported.has(partId)) return null;
  function send(action: ViewCommand['action']) { setCommand(previous => ({ id: (previous?.id ?? 0) + 1, action })); }
  return <section className="atlas-model-viewer">
    <strong>{name} · 3D 近看</strong>
    <p>旋转观察部件外形与接口。模型为结构示意，具体规格请查看图鉴。</p>
    <button type="button" aria-expanded={open} onClick={() => { setOpen(!open); setCommand(null); }}>{open ? '关闭 3D 近看' : '打开 3D 近看'}</button>
    {open && <>
      {profile.resolved === 'performance' ? <p role="status">当前为性能档，请使用写真工作台或文字档案。切换画质后可查看模型。</p> : <>
        <div className="atlas-model-viewer__canvas"><Suspense fallback={<p role="status">正在加载模型…</p>}><Viewer part={(partId === 'power' ? 'psu' : partId) as SimulationComponentId} command={command} /></Suspense></div>
        <div className="atlas-model-viewer__controls" aria-label="模型视角控制">
          <button type="button" onClick={() => send('left')}>向左旋转</button>
          <button type="button" onClick={() => send('right')}>向右旋转</button>
          <button type="button" onClick={() => send('reset')}>复位视角</button>
        </div>
        <small>拖动模型旋转，滚轮缩放。也可用 Tab 聚焦上方视角按钮并按 Enter 操作。模型无法加载时可继续使用写真与文字档案。</small>
      </>}
    </>}
  </section>;
}
