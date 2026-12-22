import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { useRenderProfile } from '../scene/render-quality';
import type { ViewCommand } from '../scene/AtlasHardwareViewer';
import type { SimulationComponentId } from '../simulation/engine';
import type { AtlasModelStatus } from '../scene/AtlasNamedHardwareModel';
import { b660Groups, boardGroups, type BoardGroup, type BoardGroupId } from '../scene/atlas-board-groups';
import { atlasCpuFitFor, type CpuFitStage } from '../scene/atlas-cpu-fit';
import { atlasCatalogParts, isAtlasModelCategory, namedAtlasPath, referenceAtlasModels } from './atlas-model-catalog';
import './AtlasModelViewer.css';

const Viewer = lazy(() => import('../scene/AtlasHardwareViewer'));
const supported = new Set<string>(['cpu', 'gpu', 'memory', 'storage', 'motherboard', 'cooling', 'power', 'case', 'battery']);
const kingstonMemoryId = 'memory-kingston-kf432c16bb1k2-32';
const kingstonFinePath = 'models/kingston-kf432c16bb1k2-preview/memory-pbr.glb';
// Reference-only model, intentionally outside the playable hardware catalog.
type ReferenceModel = {
  id: string; name: string; summary: string; detail: string; specSourceUrl: string;
  specCheckedAt?: string; path: string; detailPath?: string; fineDetailPath?: string;
  groups?: readonly BoardGroup[];
};
const referenceBoards: ReferenceModel[] = [{
  id: 'reference-msi-pro-b650m-a-wifi',
  name: 'MSI PRO B650M-A WIFI',
  summary: '独立参考型号 · micro-ATX · AM5',
  detail: '观察 CPU 插座、DDR5 插槽、PCIe、M.2 和后置接口的相对位置。模型为教学近似，尺寸与接线以厂商资料为准。此型号不参与装机评分。',
  specSourceUrl: 'https://www.msi.com/Motherboard/PRO-B650M-A-WIFI/Specification',
  specCheckedAt: undefined as string | undefined,
  path: referenceAtlasModels['reference-msi-pro-b650m-a-wifi'].path,
  detailPath: 'models/msi-pro-b650m-a-wifi-preview/motherboard-semantic.glb',
  fineDetailPath: 'models/msi-pro-b650m-a-wifi-preview/motherboard-semantic-pbr.glb',
  groups: boardGroups,
}, {
  id: 'reference-msi-pro-b660m-a-ddr4',
  name: 'MSI PRO B660M-A DDR4',
  summary: '独立参考型号 · micro-ATX · LGA1700',
  detail: '观察长方形 CPU 压框、DDR4 插槽、PCIe 与 M.2 的位置。M2_2 使用 SATA SSD 时 SATA8 不可用，具体以手册为准。此型号不参与装机评分。',
  specSourceUrl: 'https://www.msi.com/Motherboard/PRO-B660M-A-DDR4/Specification',
  path: referenceAtlasModels['reference-msi-pro-b660m-a-ddr4'].path,
  detailPath: 'models/msi-pro-b660m-a-ddr4-preview/motherboard-semantic.glb',
  groups: b660Groups,
}];
const referenceBattery: ReferenceModel = {
  id: 'reference-dell-7490-battery',
  name: 'Dell Latitude 7490 · KG7VF',
  summary: '独立参考型号 · 60 Wh · 四芯',
  detail: '观察封装、固定耳、线束与保护板。内部电芯及接头为教学示意，针序与尺寸以厂商资料为准。此型号不参与游戏电池兼容与评分。',
  specSourceUrl: 'https://www.dell.com/en-gb/shop/-/apd/-/kg7vf/KG7VF',
  path: referenceAtlasModels['reference-dell-7490-battery'].path,
};

export function AtlasModelViewer({ partId, name }: { partId: string; name: string }) {
  const [open, setOpen] = useState(false);
  const [command, setCommand] = useState<ViewCommand | null>(null);
  const [modelId, setModelId] = useState(() => partId === 'battery' ? referenceBattery.id : '');
  const [status, setStatus] = useState<AtlasModelStatus>('loading');
  const [attempt, setAttempt] = useState(0);
  const [boardDetail, setBoardDetail] = useState(false);
  const [boardSelection, setBoardSelection] = useState<BoardGroupId | null>(null);
  const [detailFailed, setDetailFailed] = useState(false);
  const [fineMaterial, setFineMaterial] = useState(false);
  const [fineFailed, setFineFailed] = useState(false);
  const [cpuStage, setCpuStage] = useState<CpuFitStage | null>(null);
  const [cpuStatus, setCpuStatus] = useState<AtlasModelStatus>('loading');
  const [cpuAttempt, setCpuAttempt] = useState(0);
  const handleStatus = useCallback((next: AtlasModelStatus) => {
    if (fineMaterial && next === 'failed') {
      setFineMaterial(false);
      setFineFailed(true);
      setStatus('loading');
    } else if (boardDetail && next === 'failed') {
      setBoardDetail(false);
      setBoardSelection(null);
      setCpuStage(null);
      setDetailFailed(true);
      setStatus('loading');
    } else setStatus(next);
  }, [boardDetail, fineMaterial]);
  const handleCpuStatus = useCallback((next: AtlasModelStatus) => {
    setCpuStatus(next);
    if (next === 'failed') setCpuStage(null);
  }, []);
  const profile = useRenderProfile();
  useEffect(() => { setCpuStage(null); }, [profile.resolved]);
  if (!supported.has(partId)) return null;
  const category = isAtlasModelCategory(partId) ? partId : undefined;
  const catalog = category ? atlasCatalogParts(category) : [];
  const selectedReference = partId === 'motherboard' ? referenceBoards.find(board => board.id === modelId)
    : partId === 'battery' && modelId === referenceBattery.id ? referenceBattery : undefined;
  const selected = selectedReference ?? catalog.find(part => part.id === modelId);
  const groups = selectedReference?.groups ?? [];
  const comparison = boardDetail && partId === 'motherboard'
    ? referenceBoards.find(board => board.id !== modelId && board.detailPath) : undefined;
  const finePath = modelId === kingstonMemoryId ? kingstonFinePath : boardDetail ? selectedReference?.fineDetailPath : undefined;
  const standardPath = selectedReference?.detailPath && boardDetail
    ? selectedReference.detailPath
    : selectedReference?.path ?? (category ? namedAtlasPath(category, modelId) : undefined);
  const retentionActive = selectedReference?.id === 'reference-msi-pro-b660m-a-ddr4' &&
    cpuStage !== null && cpuStage !== 'selected';
  const modelPath = retentionActive
    ? 'models/msi-pro-b660m-a-ddr4-preview/motherboard-retention.glb'
    : fineMaterial && finePath ? finePath : standardPath;
  const cpuFit = boardDetail && open && profile.resolved !== 'performance' && selectedReference
    ? atlasCpuFitFor(selectedReference.id, modelPath, boardSelection) : undefined;
  const cpuReady = status === 'ready' && cpuStatus === 'ready';
  function selectBoardGroup(group: BoardGroupId | null) {
    if (group !== boardSelection) setCpuStage(null);
    setBoardSelection(group);
  }
  function send(action: ViewCommand['action']) { setCommand(previous => ({ id: (previous?.id ?? 0) + 1, action })); }
  return <section className="atlas-model-viewer">
    <strong>{name} · 3D 近看</strong>
    <p>旋转观察部件外形与接口。专属模型依据型号外观制作，内部结构与尺寸细节为教学近似。</p>
    {(catalog.length > 0 || partId === 'motherboard' || partId === 'battery') && <label className="atlas-model-viewer__select">观察型号
      <select value={modelId} onChange={event => {
        setModelId(event.target.value); setStatus('loading'); setCommand(null); setAttempt(0);
        setBoardDetail(false); setBoardSelection(null); setDetailFailed(false);
        setFineMaterial(event.target.value === kingstonMemoryId); setFineFailed(false);
        setCpuStage(null);
      }}>
        <option value="">通用结构示意</option>
        {catalog.map(part => <option key={part.id} value={part.id}>{part.name}{category && namedAtlasPath(category, part.id) ? ' · 专属模型' : ' · 通用示意'}</option>)}
        {partId === 'motherboard' && referenceBoards.map(board => <option key={board.id} value={board.id}>{board.name} · 独立参考</option>)}
        {partId === 'battery' && <option value={referenceBattery.id}>{referenceBattery.name} · 独立参考</option>}
      </select>
    </label>}
    {selected && <div className="atlas-model-viewer__spec">
      <strong>{selected.name}</strong><span>{selected.summary}</span><small>{selected.detail}</small>
      {partId === 'motherboard' && selectedReference && <small>从板面观察插槽，旋转查看背面与后置 I/O。模型保留导出的轴向和比例。</small>}
      {selected.specSourceUrl ? <a href={selected.specSourceUrl} target="_blank" rel="noreferrer">规格来源 · {selected.specCheckedAt ?? '日期未记录'} ↗</a>
        : <small>目录未提供厂商规格来源，参数按教学资料理解。</small>}
    </div>}
    {selectedReference?.detailPath && <div className="atlas-model-viewer__spec">
      <div className="atlas-model-viewer__controls">
        <button type="button" aria-pressed={!boardDetail} onClick={() => {
          if (!boardDetail) return;
          setBoardDetail(false); setBoardSelection(null); setStatus('loading'); setDetailFailed(false);
          setFineMaterial(false); setFineFailed(false);
          setCpuStage(null);
        }}>整体观察</button>
        <button type="button" aria-pressed={boardDetail} onClick={() => {
          if (boardDetail) return;
          setBoardDetail(true); setOpen(true); setStatus('loading'); setDetailFailed(false);
          setFineMaterial(Boolean(selectedReference.fineDetailPath) && profile.resolved === 'cinematic');
          setFineFailed(false);
        }}>结构分组</button>
      </div>
      {detailFailed && <small role="status">分组模型不可用，已回退整体模型。</small>}
      {boardDetail && <>
        <label className="atlas-model-viewer__select">观察分组
          <select value={boardSelection ?? ''} onChange={event => selectBoardGroup((event.target.value || null) as BoardGroupId | null)}>
            <option value="">无选中分组</option>
            {groups.map(group => <option key={group.id} value={group.id}>{group.label}</option>)}
          </select>
        </label>
        <small role="status">{groups.find(group => group.id === boardSelection)?.note ?? '打开 3D 近看后点选部件，或使用列表选择。'} 仅观察，不拆卸焊接件。</small>
        {comparison && <button type="button" onClick={() => {
          const target = comparison.groups?.find(group => group.id === boardSelection ||
            (boardSelection?.startsWith('cpu-socket-') && group.id.startsWith('cpu-socket-')));
          setModelId(comparison.id); setBoardSelection(target?.id ?? null);
          setOpen(true); setStatus('loading'); setAttempt(0); setDetailFailed(false);
          setFineMaterial(Boolean(comparison.fineDetailPath) && profile.resolved === 'cinematic');
          setFineFailed(false);
          setCpuStage(null);
        }}>对照 {comparison.name}</button>}
        {cpuFit && <div className="atlas-model-viewer__spec">
          <label className="atlas-model-viewer__select">选择对位处理器
            <select value={cpuStage ? cpuFit.cpuId : ''} disabled={status !== 'ready'} onChange={event => {
              setCpuStatus('loading');
              setCpuStage(event.target.value ? (cpuFit.workflow === 'guided-retention' ? 'parked' : 'selected') : null);
            }}>
              <option value="">仅查看插座</option>
              <option value={cpuFit.cpuId}>{cpuFit.cpuName}</option>
            </select>
          </label>
          <small>AM5 与 LGA1700 的处理器不可互换。真实安装请核对主板与处理器资料。</small>
          <small>{cpuFit.workflow === 'guided-retention'
            ? 'B660M 候选演示拉杆与压框的教学顺序。CPU 只下移至开盖演示终点，不表示真实安装，也不演示闭盖。'
            : cpuFit.mode === 'illustrative-seat' ? 'AM5 提供教学落座演示。' : 'LGA1700 固定压框版仅演示插座上方悬停对位。'}</small>
          {cpuStage && cpuFit.workflow === 'guided-retention' && <>
            <div className="atlas-model-viewer__controls" role="group" aria-label="B660M CPU 对位教学步骤">
              <button type="button" aria-disabled={!cpuReady || cpuStage !== 'parked'} onClick={() => {
                if (cpuReady && cpuStage === 'parked') setCpuStage('lever-open');
              }}>打开释放拉杆</button>
              <button type="button" aria-disabled={!cpuReady || cpuStage !== 'lever-open'} onClick={() => {
                if (cpuReady && cpuStage === 'lever-open') setCpuStage('frame-open');
              }}>打开压框</button>
              <button type="button" aria-disabled={!cpuReady || cpuStage !== 'frame-open'} onClick={() => {
                if (cpuReady && cpuStage === 'frame-open') setCpuStage('aligned');
              }}>对准处理器</button>
              <button type="button" aria-disabled={!cpuReady || cpuStage !== 'aligned'} onClick={() => {
                if (cpuReady && cpuStage === 'aligned') setCpuStage('lowered');
              }}>下移到悬停终点</button>
              <button type="button" aria-disabled={!cpuReady || cpuStage === 'parked' || cpuStage === 'resetting'} onClick={() => {
                if (cpuReady && cpuStage !== 'parked' && cpuStage !== 'resetting') setCpuStage('resetting');
              }}>复位</button>
            </div>
            <small role="status">
              {!cpuReady ? '正在加载 CPU 与开盖压框模型…'
                : cpuStage === 'parked' ? 'CPU 位于压框扫掠范围上方。先抬起释放拉杆。'
                : cpuStage === 'lever-open' ? '释放拉杆已打开。下一步可打开压框。'
                : cpuStage === 'frame-open' ? '压框已打开。现在可对准插座。'
                : cpuStage === 'aligned' ? 'CPU 已移至插座上方安全悬停位。可继续下移。'
                : cpuStage === 'lowered' ? 'CPU 停在开盖对位演示终点。该位置不是安装完成状态。'
                : '复位中：CPU 先返回 Park，随后关闭压框与释放拉杆。'}
            </small>
          </>}
          {cpuStage && cpuFit.workflow !== 'guided-retention' && <>
            <div className="atlas-model-viewer__controls" role="group" aria-label="处理器对位操作">
              <button type="button" aria-disabled={!cpuReady || cpuStage === 'selected'} onClick={() => {
                if (cpuReady && cpuStage === 'selected') setCpuStage('aligned');
              }}>对准插座</button>
              <button type="button" aria-disabled={!cpuReady || cpuStage !== 'aligned'} onClick={() => {
                if (cpuReady && cpuStage === 'aligned') setCpuStage('lowered');
              }}>
                {cpuFit.mode === 'illustrative-seat' ? '下移至教学落座点' : '下移至悬停位'}
              </button>
              <button type="button" aria-disabled={!cpuReady || cpuStage !== 'selected'} onClick={() => {
                if (cpuReady && cpuStage !== 'selected') setCpuStage('selected');
              }}>复位对位</button>
            </div>
            <small role="status">
              {!cpuReady ? '正在加载处理器示意…'
                : cpuStage === 'selected' ? '选择「对准插座」查看处理器定位。'
                : cpuStage === 'aligned' ? '处理器已对准插座上方。'
                : cpuFit.mode === 'illustrative-seat' ? '教学落座演示。'
                : '已对准插座上方，演示终点为悬停位。'}
            </small>
          </>}
          {!cpuStage && cpuStatus === 'failed' && <small role="status">处理器模型不可用，演示已复位；主板仍可浏览。</small>}
          {cpuStatus === 'failed' && <button type="button" onClick={() => {
            setCpuStatus('loading'); setCpuAttempt(attempt => attempt + 1);
            setCpuStage(cpuFit.workflow === 'guided-retention' ? 'parked' : 'selected');
          }}>重试处理器模型</button>}
        </div>}
      </>}
    </div>}
    {finePath && profile.resolved !== 'performance' && <div className="atlas-model-viewer__spec">
      <div className="atlas-model-viewer__controls" role="group" aria-label={name + '表面材质'}>
        <button type="button" aria-pressed={!fineMaterial} onClick={() => {
          if (fineMaterial) { setFineMaterial(false); setStatus('loading'); setCpuStage(null); }
        }}>标准材质</button>
        <button type="button" aria-pressed={fineMaterial} onClick={() => {
          if (!fineMaterial) { setFineMaterial(true); setFineFailed(false); setStatus('loading'); setCpuStage(null); }
        }}>精细材质</button>
      </div>
      {fineFailed && <small role="status">精细材质加载失败，已切换到标准材质。</small>}
    </div>}
    <button type="button" aria-expanded={open} onClick={() => { setOpen(!open); setCommand(null); setCpuStage(null); }}>{open ? '关闭 3D 近看' : '打开 3D 近看'}</button>
    {open && <>
      {!modelPath && profile.resolved !== 'performance' && <small>使用通用结构示意，外形不对应所选具体型号。存储通用模型以 M.2 为例。</small>}
      {modelPath && profile.resolved !== 'performance' && status === 'loading' && <small role="status">正在加载型号模型…</small>}
      {modelPath && profile.resolved !== 'performance' && status === 'failed' && <div role="status">
        专属模型加载失败，已回退通用示意。 <button type="button" onClick={() => { setStatus('loading'); setAttempt(value => value + 1); }}>重试型号模型</button>
      </div>}
      {profile.resolved === 'performance' ? <p role="status">当前为性能档，请使用写真工作台或文字档案。切换画质后可查看模型。</p> : <>
        <div className="atlas-model-viewer__canvas"><Suspense fallback={<p role="status">正在加载模型…</p>}><Viewer
          part={partId === 'battery' ? 'battery' : (partId === 'power' ? 'psu' : partId) as SimulationComponentId} command={command}
          modelPath={modelPath} status={status} onStatus={handleStatus} attempt={attempt}
          boardSelection={boardDetail && selectedReference ? boardSelection : null}
          onBoardPick={boardDetail && selectedReference ? selectBoardGroup : undefined}
          cpuFit={cpuFit && cpuStage && status === 'ready' ? { fit: cpuFit, stage: cpuStage, attempt: cpuAttempt, onStatus: handleCpuStatus, onResetAtPark: () => setCpuStage('parked') } : undefined}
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
