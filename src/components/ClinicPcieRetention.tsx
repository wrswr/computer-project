import { lazy, Suspense, useState } from 'react';
import type { PcieRetentionPart } from '../scene/PcieRetentionScene';
import './ClinicRepairCloseup.css';

const RetentionScene = lazy(() => import('../scene/PcieRetentionScene').then((module) => ({ default: module.PcieRetentionScene })));
const labels = { 'gpu-bracket': '后部挡板螺丝', 'pcie-latch': 'PCIe x16 插槽卡扣' };
const steps = [
  '确认模拟已断电，辅助供电线已分离，并具备支撑显卡的条件。',
  '先解除机箱后部挡板固定。两颗螺丝在示意中分别脱离固定耳。',
  '支撑显卡，再按对应主板结构解除插槽卡扣。',
  '确认挡板和卡扣都已解除，沿插槽轴线移出显卡。实际维修仍按病例操作完成。',
];

export function ClinicPcieRetention() {
  const [open, setOpen] = useState(false);
  const [part, setPart] = useState<PcieRetentionPart>('gpu-bracket');
  const [showModel, setShowModel] = useState(false);
  const [failedPhotos, setFailedPhotos] = useState<Partial<Record<PcieRetentionPart, true>>>({});
  const [step, setStep] = useState(0);
  const released = part === 'gpu-bracket' ? step >= 2 : step >= 3;
  const nextLabels = ['确认模拟准备', '解除后部螺丝', '松开插槽卡扣', '重置观察'];

  return <details className="clinic-repair-closeup" onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary>维修台近景 · 显卡固定结构</summary>
    {open && <>
      <div className="clinic-repair-closeup-controls" role="group" aria-label="显卡固定结构观察位置">
        {(['gpu-bracket', 'pcie-latch'] as const).map((id) => <button key={id} type="button" aria-pressed={part === id} onClick={() => setPart(id)}>{labels[id]}</button>)}
      </div>
      <div className="clinic-repair-closeup-controls">
        <button type="button" aria-pressed={showModel} onClick={() => setShowModel(!showModel)}>{showModel ? '返回近景图' : '打开 3D 演示'}</button>
      </div>
      {!showModel && !failedPhotos[part] && <img
        key={part}
        src={`${import.meta.env.BASE_URL}hardware-studio/${part}.png`}
        alt={labels[part] + '的结构近景'}
        loading="lazy"
        decoding="async"
        fetchPriority="low"
        onError={() => setFailedPhotos((previous) => ({ ...previous, [part]: true }))}
      />}
      {showModel && <div className="clinic-repair-closeup-scene">
        <Suspense fallback={<p role="status">正在加载显卡固定结构…</p>}>
          <RetentionScene key={part} part={part} released={released} />
        </Suspense>
      </div>}
      <p>{labels[part]} · {released ? '解除固定示意' : '锁定示意'}</p>
      <p role="status">{steps[step]}</p>
      <div className="clinic-repair-closeup-controls">
        <button type="button" onClick={() => {
          const next = (step + 1) % steps.length;
          setStep(next);
          setPart(next >= 3 ? 'pcie-latch' : 'gpu-bracket');
        }}>{nextLabels[step]}</button>
      </div>
      <small>本视图用于学习固定结构和规范顺序。病例的故障修复仍在原维修流程确认。</small>
    </>}
  </details>;
}
