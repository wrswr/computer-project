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
const supported = new Set<string>(['cpu', 'gpu', 'memory', 'storage', 'motherboard', 'cooling', 'power', 'case', 'battery', 'rtc', 'network']);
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
const referenceCoinCell: ReferenceModel = {
  id: 'reference-cr2032-rtc-holder',
  name: 'CR2032 RTC 电池座样件',
  summary: '通用教学样件 · 直径 20 mm · 厚度 3.2 mm',
  detail: '独立三点限位电池座样件。正极面朝上，负极底面朝下；弹片侧为取放示意方向。不是 MSI 主板的实物电池座或已验证替换件。',
  specSourceUrl: 'https://energizer.com/wp-content/uploads/2025/01/cr2032.pdf',
  path: referenceAtlasModels['reference-cr2032-rtc-holder'].path,
};
const referenceGpuMemory: ReferenceModel = {
  id: 'reference-gpu-memory-study',
  name: 'GPU 核心与显存剖面样件',
  summary: '通用教学样件 · 非 RTX 4060 PCB 复刻',
  detail: '可选中中央核心或周围的显存封装。4 颗封装和装饰走线仅用于看清相对关系，不能用来推算任何显卡的真实颗粒数量、针脚或电路布局。',
  specSourceUrl: 'https://www.msi.com/Graphics-Card/GeForce-RTX-4060-VENTUS-2X-BLACK-8G-OC/Specification',
  path: referenceAtlasModels['reference-gpu-memory-study'].path,
};
type PowerConnectorSelection = 'atx24' | 'eps8' | 'pcie6plus2' | '12v2x6';
const powerConnectorTitles: Record<PowerConnectorSelection, string> = {
  atx24: '主板 ATX 24-pin',
  eps8: 'CPU/EPS 4+4 / 8-pin',
  pcie6plus2: '显卡 PCIe 6+2-pin',
  '12v2x6': '显卡 12V-2×6',
};
const referencePowerConnectorStudy: ReferenceModel = {
  id: 'reference-power-connector-study',
  name: 'PC 供电接口对照样件',
  summary: '通用教学样件 · 四类端子形状对照',
  detail: '样件展示主板主供电、CPU/EPS 与两种显卡辅助供电端子的外形和卡扣。配对外壳只用于识别方向，不提供针序或电缆兼容判定。',
  specSourceUrl: 'https://cdrdv2-public.intel.com/613768/613768_2.11.pdf',
  path: referenceAtlasModels['reference-power-connector-study'].path,
};

export function AtlasModelViewer({ partId, name, initialModelId }: { partId: string; name: string; initialModelId?: string }) {
  const [open, setOpen] = useState(false);
  const [command, setCommand] = useState<ViewCommand | null>(null);
  const [modelId, setModelId] = useState(() => initialModelId ?? (partId === 'battery' ? referenceBattery.id : partId === 'rtc' ? referenceCoinCell.id : ''));
  const [status, setStatus] = useState<AtlasModelStatus>('loading');
  const [attempt, setAttempt] = useState(0);
  const [boardDetail, setBoardDetail] = useState(false);
  const [boardSelection, setBoardSelection] = useState<BoardGroupId | null>(null);
  const [detailFailed, setDetailFailed] = useState(false);
  const [fineMaterial, setFineMaterial] = useState(false);
  const [fineFailed, setFineFailed] = useState(false);
  const [cpuStage, setCpuStage] = useState<CpuFitStage | null>(null);
  const [coinCellStage, setCoinCellStage] = useState<'seated' | 'lifted'>('seated');
  const [coinCellPowerOffAcknowledged, setCoinCellPowerOffAcknowledged] = useState(false);
  const [gpuSelection, setGpuSelection] = useState<'core' | 'vram' | null>(null);
  const [powerConnectorSelection, setPowerConnectorSelection] = useState<PowerConnectorSelection | null>(null);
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
    if (next === 'failed') {
      setCoinCellStage('seated');
      setGpuSelection(null);
      setPowerConnectorSelection(null);
    }
  }, [boardDetail, fineMaterial]);
  const handleCpuStatus = useCallback((next: AtlasModelStatus) => {
    setCpuStatus(next);
    if (next === 'failed') setCpuStage(null);
  }, []);
  const profile = useRenderProfile();
  useEffect(() => {
    setCpuStage(null);
    if (profile.resolved === 'performance') {
      setCoinCellStage('seated');
      setCoinCellPowerOffAcknowledged(false);
    }
  }, [profile.resolved]);
  if (!supported.has(partId)) return null;
  const category = isAtlasModelCategory(partId) ? partId : undefined;
  const catalog = category ? atlasCatalogParts(category) : [];
  const selectedReference = partId === 'motherboard' ? referenceBoards.find(board => board.id === modelId)
    : partId === 'battery' && modelId === referenceBattery.id ? referenceBattery
      : partId === 'rtc' && modelId === referenceCoinCell.id ? referenceCoinCell
        : partId === 'gpu' && modelId === referenceGpuMemory.id ? referenceGpuMemory
          : partId === 'power' && modelId === referencePowerConnectorStudy.id ? referencePowerConnectorStudy : undefined;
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
    {partId === 'network' && <div className="atlas-model-viewer__spec">
      <strong>通用 PCIe 网卡 · 结构示意</strong>
      <p>可旋转观察 RJ45 金属屏蔽口、控制器封装和 PCIe 金手指。独立 PCIe 网卡是插入扩展槽的板卡；集成网卡通常位于主板上，通过主板后置 RJ45 口连接，不会有独立 PCIe 金手指。该外观是通用教学样件，不代表具体型号或速率。</p>
    </div>}
    {(catalog.length > 0 || partId === 'motherboard' || partId === 'battery' || partId === 'rtc' || partId === 'power') && <label className="atlas-model-viewer__select">观察型号
      <select value={modelId} onChange={event => {
        setModelId(event.target.value); setStatus('loading'); setCommand(null); setAttempt(0);
        setBoardDetail(false); setBoardSelection(null); setDetailFailed(false);
        setFineMaterial(event.target.value === kingstonMemoryId); setFineFailed(false);
        setCpuStage(null);
        setCoinCellStage('seated'); setCoinCellPowerOffAcknowledged(false);
        setGpuSelection(null);
        setPowerConnectorSelection(null);
      }}>
        <option value="">通用结构示意</option>
        {catalog.map(part => <option key={part.id} value={part.id}>{part.name}{category && namedAtlasPath(category, part.id) ? ' · 专属模型' : ' · 通用示意'}</option>)}
        {partId === 'motherboard' && referenceBoards.map(board => <option key={board.id} value={board.id}>{board.name} · 独立参考</option>)}
        {partId === 'battery' && <option value={referenceBattery.id}>{referenceBattery.name} · 独立参考</option>}
        {partId === 'rtc' && <option value={referenceCoinCell.id}>{referenceCoinCell.name} · 通用样件</option>}
        {partId === 'gpu' && <option value={referenceGpuMemory.id}>{referenceGpuMemory.name} · 通用样件</option>}
        {partId === 'power' && <option value={referencePowerConnectorStudy.id}>{referencePowerConnectorStudy.name} · 通用样件</option>}
      </select>
    </label>}
    {selected && <div className="atlas-model-viewer__spec">
      <strong>{selected.name}</strong><span>{selected.summary}</span><small>{selected.detail}</small>
      {partId === 'motherboard' && selectedReference && <small>从板面观察插槽，旋转查看背面与后置 I/O。模型保留导出的轴向和比例。</small>}
      {selected.specSourceUrl ? <a href={selected.specSourceUrl} target="_blank" rel="noreferrer">规格来源 · {selected.specCheckedAt ?? '日期未记录'} ↗</a>
        : <small>目录未提供厂商规格来源，参数按教学资料理解。</small>}
    </div>}
    {partId === 'rtc' && selectedReference?.id === referenceCoinCell.id && <div className="atlas-model-viewer__spec atlas-rtc-demo">
      <strong>极性与取放 · 通用样件</strong>
      <small>正极「+」面朝上，负极底面朝下。只可按本机手册确认电池型号和方向，不能据此推断 MSI 主板座型。</small>
      <div className="atlas-rtc-demo__labels" aria-label="样件结构标注">
        <span>＋ 正极面 / 朝上</span><span>− 负极面 / 底部</span><span>弹片 / +X 取放侧</span>
      </div>
      <small>更换前先关机并断开本局的虚拟供电。本观察台不会读取或改变游戏电源状态。</small>
      <label className="atlas-rtc-demo__ack"><input type="checkbox" checked={coinCellPowerOffAcknowledged}
        onChange={event => { setCoinCellPowerOffAcknowledged(event.currentTarget.checked); setCoinCellStage('seated'); }} />
        <span>我已确认本局虚拟设备处于断电状态</span></label>
      <button type="button" disabled={!coinCellPowerOffAcknowledged || !open || status !== 'ready' || profile.resolved === 'performance'}
        onClick={() => setCoinCellStage(stage => stage === 'seated' ? 'lifted' : 'seated')}>
        {coinCellStage === 'seated' ? '沿弹片侧抬起电池' : '将电池放回样件座'}
      </button>
      <small role="status">{coinCellStage === 'seated' ? '当前为装入姿态。取放按钮需先打开 3D 近看并等待模型就绪。' : '当前为取出姿态，仅移动样件的电池外壳与极面；不改变玩法、存档或评分。'}</small>
    </div>}
    {partId === 'gpu' && selectedReference?.id === referenceGpuMemory.id && <div className="atlas-model-viewer__spec atlas-gpu-memory-demo">
      <strong>先点选一个区域</strong>
      <div className="atlas-model-viewer__controls" role="group" aria-label="GPU 核心与显存结构选择">
        <button type="button" aria-pressed={gpuSelection === 'core'} disabled={!open || status !== 'ready' || profile.resolved === 'performance'} onClick={() => setGpuSelection('core')}>GPU 核心</button>
        <button type="button" aria-pressed={gpuSelection === 'vram'} disabled={!open || status !== 'ready' || profile.resolved === 'performance'} onClick={() => setGpuSelection('vram')}>板载显存</button>
        <button type="button" aria-pressed={!gpuSelection} onClick={() => setGpuSelection(null)}>清除选中</button>
      </div>
      <small role="status">{gpuSelection === 'core'
        ? '核心负责执行图形计算。核心性能等级与显存容量是不同指标。'
        : gpuSelection === 'vram'
          ? '离散显卡上的 GDDR 显存是独立于系统 DIMM 的板载内存池。样件的 4 个封装为示意，不能按颗粒数量推算容量。'
          : '可在 3D 模型中点核心或任一显存封装，也可使用上方按钮选择。'}</small>
      <small>MSI 列出的 RTX 4060 VENTUS 规格为 8 GB GDDR6。核显通常共享系统内存，系统内存容量不会直接加到独显显存上。</small>
      <a href="https://www.intel.com/content/www/us/en/support/articles/000057824/graphics.html" target="_blank" rel="noreferrer">Intel 对集显共享内存与独显专用显存的说明 ↗</a>
    </div>}
    {partId === 'power' && selectedReference?.id === referencePowerConnectorStudy.id && <div className="atlas-model-viewer__spec atlas-power-connector-demo">
      <strong>点选一种接口，看它服务于哪里</strong>
      <div className="atlas-model-viewer__controls" role="group" aria-label="电脑供电接口选择">
        {(Object.keys(powerConnectorTitles) as PowerConnectorSelection[]).map(id =>
          <button key={id} type="button" aria-pressed={powerConnectorSelection === id}
            disabled={!open || status !== 'ready' || profile.resolved === 'performance'}
            onClick={() => setPowerConnectorSelection(id)}>{powerConnectorTitles[id]}</button>)}
        <button type="button" aria-pressed={!powerConnectorSelection} onClick={() => setPowerConnectorSelection(null)}>清除选中</button>
      </div>
      <small role="status">{powerConnectorSelection
        ? powerConnectorSelection === 'atx24' ? 'ATX 24-pin 为主板主供电接口。注意对齐键位与卡扣，不要强压。'
          : powerConnectorSelection === 'eps8' ? 'CPU/EPS 4+4 或 8-pin 用于 CPU 供电区，接口用途与显卡供电不同。'
            : powerConnectorSelection === 'pcie6plus2' ? 'PCIe 6+2-pin 是显卡辅助供电的一种接口形态，6-pin 主体可与 2-pin 副头组合。'
              : '12V-2×6 是另一种显卡供电接口形态，包含主触点区和侧带触点。请按显卡、PSU 与线缆说明确认。'
        : '也可在模型中直接点选相应接口；框选对象代表一整组观察模型。'}</small>
      <small>PSU 模组线缆不可仅凭插头外观互换。不同 PSU 的电源端接线定义可能不同，必须使用对应型号认可的线束。样件不表示针序、电气连接或兼容关系。</small>
      <a href="https://cdrdv2-public.intel.com/613768/613768_2.11.pdf#page=17" target="_blank" rel="noreferrer">Intel 电源设计指南：CPU 与 PCIe 接头用途及键位差异 ↗</a>
      <a href="https://www.molex.com/en-us/products/series-chart/5557" target="_blank" rel="noreferrer">Molex 5557 双排壳体系列资料 ↗</a>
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
    <button type="button" aria-expanded={open} onClick={() => { setOpen(!open); setCommand(null); setCpuStage(null); if (open) { setCoinCellStage('seated'); setCoinCellPowerOffAcknowledged(false); } }}>{open ? '关闭 3D 近看' : '打开 3D 近看'}</button>
    {open && <>
      {!modelPath && profile.resolved !== 'performance' && <small>使用通用结构示意，外形不对应所选具体型号。存储通用模型以 M.2 为例。</small>}
      {modelPath && profile.resolved !== 'performance' && status === 'loading' && <small role="status">正在加载型号模型…</small>}
      {modelPath && profile.resolved !== 'performance' && status === 'failed' && <div role="status">
        专属模型加载失败，已回退通用示意。 <button type="button" onClick={() => { setStatus('loading'); setAttempt(value => value + 1); }}>重试型号模型</button>
      </div>}
      {profile.resolved === 'performance' ? <p role="status">当前为性能档，请使用写真工作台或文字档案。切换画质后可查看模型。</p> : <>
        <div className="atlas-model-viewer__canvas"><Suspense fallback={<p role="status">正在加载模型…</p>}><Viewer
          part={partId === 'battery' || partId === 'rtc' ? 'battery' : (partId === 'power' ? 'psu' : partId) as SimulationComponentId} command={command}
          modelPath={modelPath} status={status} onStatus={handleStatus} attempt={attempt}
          coinCellStage={partId === 'rtc' && selectedReference?.id === referenceCoinCell.id ? coinCellStage : undefined}
          gpuSelection={partId === 'gpu' && selectedReference?.id === referenceGpuMemory.id ? gpuSelection : null}
          onGpuPartPick={partId === 'gpu' && selectedReference?.id === referenceGpuMemory.id ? setGpuSelection : undefined}
          powerConnectorSelection={partId === 'power' && selectedReference?.id === referencePowerConnectorStudy.id ? powerConnectorSelection : null}
          onPowerConnectorPick={partId === 'power' && selectedReference?.id === referencePowerConnectorStudy.id ? setPowerConnectorSelection : undefined}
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
