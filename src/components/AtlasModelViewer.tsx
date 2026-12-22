import { lazy, Suspense, useState } from 'react';
import { useRenderProfile } from '../scene/render-quality';
import type { ViewCommand } from '../scene/AtlasHardwareViewer';
import type { SimulationComponentId } from '../simulation/engine';
import type { AtlasModelStatus } from '../scene/AtlasNamedHardwareModel';
import { atlasCatalogParts, isAtlasModelCategory, namedAtlasPath, referenceAtlasModels } from './atlas-model-catalog';
import './AtlasModelViewer.css';

const Viewer = lazy(() => import('../scene/AtlasHardwareViewer'));
const supported = new Set<string>(['cpu', 'gpu', 'memory', 'storage', 'motherboard', 'cooling', 'power', 'case']);
// Reference-only model, intentionally outside the playable hardware catalog.
const referenceBoard = {
  id: 'reference-msi-pro-b650m-a-wifi',
  name: 'MSI PRO B650M-A WIFI',
  summary: '独立参考型号 · micro-ATX · AM5',
  detail: '观察 CPU 插座、DDR5 插槽、PCIe、M.2 和后置接口的相对位置。模型为教学近似，尺寸与接线以厂商资料为准。此型号不参与装机评分。',
  specSourceUrl: 'https://www.msi.com/Motherboard/PRO-B650M-A-WIFI/Specification',
  specCheckedAt: undefined as string | undefined,
  path: referenceAtlasModels['reference-msi-pro-b650m-a-wifi'].path,
};

export function AtlasModelViewer({ partId, name }: { partId: string; name: string }) {
  const [open, setOpen] = useState(false);
  const [command, setCommand] = useState<ViewCommand | null>(null);
  const [modelId, setModelId] = useState('');
  const [status, setStatus] = useState<AtlasModelStatus>('loading');
  const [attempt, setAttempt] = useState(0);
  const profile = useRenderProfile();
  if (!supported.has(partId)) return null;
  const category = isAtlasModelCategory(partId) ? partId : undefined;
  const catalog = category ? atlasCatalogParts(category) : [];
  const selectedReference = partId === 'motherboard' && modelId === referenceBoard.id ? referenceBoard : undefined;
  const selected = selectedReference ?? catalog.find(part => part.id === modelId);
  const modelPath = selectedReference?.path ?? (category ? namedAtlasPath(category, modelId) : undefined);
  function send(action: ViewCommand['action']) { setCommand(previous => ({ id: (previous?.id ?? 0) + 1, action })); }
  return <section className="atlas-model-viewer">
    <strong>{name} · 3D 近看</strong>
    <p>旋转观察部件外形与接口。专属模型依据型号外观制作，内部结构与尺寸细节为教学近似。</p>
    {(catalog.length > 0 || partId === 'motherboard') && <label className="atlas-model-viewer__select">观察型号
      <select value={modelId} onChange={event => {
        setModelId(event.target.value); setStatus('loading'); setCommand(null); setAttempt(0);
      }}>
        <option value="">通用结构示意</option>
        {catalog.map(part => <option key={part.id} value={part.id}>{part.name}{category && namedAtlasPath(category, part.id) ? ' · 专属模型' : ' · 通用示意'}</option>)}
        {partId === 'motherboard' && <option value={referenceBoard.id}>{referenceBoard.name} · 独立参考</option>}
      </select>
    </label>}
    {selected && <div className="atlas-model-viewer__spec">
      <strong>{selected.name}</strong><span>{selected.summary}</span><small>{selected.detail}</small>
      {selectedReference && <small>从板面观察插槽，旋转查看背面与后置 I/O。模型保留导出的轴向和比例。</small>}
      {selected.specSourceUrl ? <a href={selected.specSourceUrl} target="_blank" rel="noreferrer">规格来源 · {selected.specCheckedAt ?? '日期未记录'} ↗</a>
        : <small>目录未提供厂商规格来源，参数按教学资料理解。</small>}
    </div>}
    <button type="button" aria-expanded={open} onClick={() => { setOpen(!open); setCommand(null); }}>{open ? '关闭 3D 近看' : '打开 3D 近看'}</button>
    {open && <>
      {!modelPath && profile.resolved !== 'performance' && <small>使用通用结构示意，外形不对应所选具体型号。存储通用模型以 M.2 为例。</small>}
      {modelPath && profile.resolved !== 'performance' && status === 'loading' && <small role="status">正在加载型号模型…</small>}
      {modelPath && profile.resolved !== 'performance' && status === 'failed' && <div role="status">
        专属模型加载失败，已回退通用示意。 <button type="button" onClick={() => { setStatus('loading'); setAttempt(value => value + 1); }}>重试型号模型</button>
      </div>}
      {profile.resolved === 'performance' ? <p role="status">当前为性能档，请使用写真工作台或文字档案。切换画质后可查看模型。</p> : <>
        <div className="atlas-model-viewer__canvas"><Suspense fallback={<p role="status">正在加载模型…</p>}><Viewer
          part={(partId === 'power' ? 'psu' : partId) as SimulationComponentId} command={command}
          modelPath={modelPath} status={status} onStatus={setStatus} attempt={attempt}
        /></Suspense></div>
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
