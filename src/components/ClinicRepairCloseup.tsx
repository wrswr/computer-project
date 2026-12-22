import { lazy, Suspense, useState } from 'react';
import { ClinicPowerConnectorLabels } from './ClinicPowerConnectorLabels';
import { ClinicPowerConnectorReference } from './ClinicPowerConnectorReference';
import { ClinicPcieRetention } from './ClinicPcieRetention';
import { ClinicM2HeatsinkInspection } from './ClinicM2HeatsinkInspection';
import { SataDriveIoInspection } from './SataDriveIoInspection';
import type { DimmStep } from '../scene/DimmSlotScene';
import './ClinicRepairCloseup.css';

const ConnectorScene = lazy(() => import('../scene/BoardPowerScene').then((module) => ({ default: module.BoardPowerScene })));
const DimmScene = lazy(() => import('../scene/DimmSlotScene').then((module) => ({ default: module.DimmSlotScene })));
const dimmSteps: { id: DimmStep; label: string }[] = [
  { id: 'open', label: '打开卡扣' },
  { id: 'align', label: '对准缺口' },
  { id: 'seat', label: '插入就位' },
  { id: 'lock', label: '闭合卡扣' },
];

const referenceParts = {
  'PC-102': {
    cooling: { image: 'cooler', label: 'CPU 散热器', clue: '检查鳍片气流、底座接触和固定状态。散热恢复后还需处理本案的供电余量。' },
    psu: { image: 'psu', label: '电源', clue: '对照电源额定能力与整机负载需求。依据本案备件规格选择，不需要打开电源外壳。' },
  },
  'PC-108': {
    fan: { image: 'fan', label: '120 mm PWM 风扇类别', clue: '观察扇叶、转轴和连接区域。更换件需匹配尺寸和接头，保留原本正常的散热器。' },
  },
  'PC-125': {
    gpuPowerCable: { image: 'gpu-pcie-6plus2', label: 'PCIe 6+2 针显卡辅助供电', clue: '本案使用 PCIe 8 针供电。观察六针主体、两针副头、锁扣与配对插座，断电后检查是否完全锁止。' },
  },
  'PC-134': {
    dimmChannel: { image: 'dimm-slot', label: 'DDR5 DIMM 插槽', clue: '本案保留两条匹配的内存，按训练主板推荐的 A2/B2 槽位重新安装。对照偏心缺口与卡扣，复测通道训练和带宽。实机槽位依主板手册确认。' },
  },
  'PC-135': {
    radiatorFins: { image: 'cooler', label: '散热鳍片与风道', clue: '观察鳍片之间的通风间隙。按病例流程清洁积尘，保留健康的风扇、热管和接触面，再复测温升与降频。' },
  },
  'PC-145': {
    cpuPowerCable: { image: 'eps8', label: 'CPU/EPS 4+4 针供电', clue: '本案为 CPU/EPS 8 针供电接点。对照两块四针的防呆位置与锁扣，维修后在相同负载下复测 CPU 表现。' },
  },
  'PC-146': {
    atxPowerCable: { image: 'atx24', label: 'ATX 24 针主板供电', clue: '辨认插头锁扣和空置主板插座，沿本案指定的主供电路径维修，完成后重新观察 POST。' },
  },
} satisfies Record<string, Record<string, { image: string; label: string; clue: string }>>;

type PartReference = { image: string; label: string; clue: string };
const references: Record<string, Record<string, PartReference>> = referenceParts;

export function ClinicRepairCloseup({ caseId, partId }: { caseId: string; partId: string }) {
  if (caseId === 'PC-123' && partId === 'sataCable') return <SataDriveIoInspection repair />;
  if (caseId === 'PC-132' && partId === 'gpuPcieSlot') return <ClinicPcieRetention />;
  if (caseId === 'PC-140' && partId === 'storageHeatsink') return <ClinicM2HeatsinkInspection />;
  const reference = references[caseId]?.[partId];
  if (!reference) return null;
  return <RepairReference key={caseId + ':' + partId} reference={reference} />;
}

function RepairReference({ reference }: { reference: PartReference }) {
  const [open, setOpen] = useState(false);
  const [photoFailed, setPhotoFailed] = useState(false);
  const [view, setView] = useState<'photo' | 'seated' | 'removed'>('photo');
  const [showDimm, setShowDimm] = useState(false);
  const [dimmStep, setDimmStep] = useState<DimmStep>('align');
  const [powerReferenceOpen, setPowerReferenceOpen] = useState(false);
  const dimmReference = reference.image === 'dimm-slot';
  const visualConnector = reference.image === 'gpu-pcie-6plus2' || reference.image === 'eps8' || reference.image === 'atx24'
    ? reference.image : null;

  return <details className="clinic-repair-closeup" onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary>维修台近景 · {reference.label}</summary>
    {open && <>
      {visualConnector && <div className="clinic-repair-closeup-controls" role="group" aria-label="供电接口检查视图">
        <button type="button" aria-pressed={view === 'photo'} onClick={() => setView('photo')}>近景</button>
        <button type="button" aria-pressed={view === 'seated'} disabled={powerReferenceOpen} onClick={() => setView('seated')}>锁止示意</button>
        <button type="button" aria-pressed={view === 'removed'} disabled={powerReferenceOpen} onClick={() => setView('removed')}>分离观察</button>
      </div>}
      {powerReferenceOpen && <small>收起通用接口对照后，可恢复本案近景视图。</small>}
      {dimmReference && <div className="clinic-repair-closeup-controls">
        <button type="button" aria-pressed={showDimm} onClick={() => setShowDimm(!showDimm)}>{showDimm ? '返回近景图' : '查看 3D 插槽安装'}</button>
      </div>}
      {view === 'photo' && !showDimm && !photoFailed && <img
        src={`${import.meta.env.BASE_URL}hardware-studio/${reference.image}.png`}
        alt={`${reference.label}的教学结构近景`}
        loading="lazy"
        decoding="async"
        fetchPriority="low"
        onError={() => setPhotoFailed(true)}
      />}
      {visualConnector && view !== 'photo' && !powerReferenceOpen && <div className="clinic-repair-closeup-scene">
        <Suspense fallback={<p role="status">正在加载供电接口…</p>}>
          <ConnectorScene connector={visualConnector} pose={view} />
        </Suspense>
      </div>}
      {dimmReference && showDimm && <>
        <div className="clinic-repair-closeup-scene">
          <Suspense fallback={<p role="status">正在加载 DDR5 插槽…</p>}>
            <DimmScene step={dimmStep} />
          </Suspense>
        </div>
        <div className="clinic-repair-closeup-controls" role="group" aria-label="DDR5 插槽安装观察">
          {dimmSteps.map(({ id, label }) => <button key={id} type="button" aria-pressed={dimmStep === id} onClick={() => setDimmStep(id)}>{label}</button>)}
        </div>
        <small>单槽示意用于辨认插入方向和卡扣，双通道仍由病例原有的槽位与复测规则判定。</small>
      </>}
      <ClinicPowerConnectorLabels current={reference.image} />
      {visualConnector && <ClinicPowerConnectorReference onOpenChange={isOpen => {
        setPowerReferenceOpen(isOpen);
        if (isOpen) setView('photo');
      }} />}
      <p>{reference.clue}</p>
      {visualConnector && view === 'removed' && <p>分离姿态用于辨认触点。病例内仍需完成原有断电检查与维修操作。</p>}
      <small>通用教学结构示意，故障状态和数值以本案检测读数为准。</small>
    </>}
  </details>;
}
