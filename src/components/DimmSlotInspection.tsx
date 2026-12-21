import { lazy, Suspense, useState } from 'react';
import type { DimmStep } from '../scene/DimmSlotScene';

const DimmSlotScene = lazy(() => import('../scene/DimmSlotScene').then((module) => ({ default: module.DimmSlotScene })));

const steps: { id: DimmStep; label: string; instruction: string }[] = [
  { id: 'open', label: '打开卡扣', instruction: '本样板两侧卡扣都能打开。实机可能只有一侧可动，先核对主板手册。' },
  { id: 'align', label: '对准缺口', instruction: '下缘缺口偏离正中。把缺口对准插槽凸键，让内存条垂直悬在插槽上方。方向不合时先翻转核对，切勿硬压。' },
  { id: 'seat', label: '垂直就位', instruction: '方向吻合后，两端均匀下压。本视图用打开的卡扣展示内存条就位深度。' },
  { id: 'lock', label: '确认锁定', instruction: '确认内存两端高度一致，卡扣已咬合侧边卡槽。安装前应断电。' },
];

export function DimmSlotInspection() {
  const [open, setOpen] = useState(false);
  const [showModel, setShowModel] = useState(false);
  const [photoFailed, setPhotoFailed] = useState(false);
  const [step, setStep] = useState<DimmStep>('align');
  const currentStep = steps.find((item) => item.id === step);

  return <details className="atlas-part-inspection" onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary>检查 DDR5 插槽与卡扣</summary>
    <div className="atlas-part-inspection-views" role="group" aria-label="DDR5 插槽查看方式">
      <button type="button" aria-pressed={!showModel} onClick={() => setShowModel(false)}>近景与步骤</button>
      <button type="button" aria-pressed={showModel} onClick={() => setShowModel(true)}>3D 安装演示</button>
    </div>
    {open && !showModel && !photoFailed && <img
      src={`${import.meta.env.BASE_URL}hardware-studio/dimm-slot.png`}
      alt="DDR5 内存条下缘的偏心缺口与双卡扣插槽"
      loading="lazy"
      decoding="async"
      fetchPriority="low"
      onError={() => setPhotoFailed(true)}
    />}
    {open && showModel ? <>
      <div className="atlas-part-inspection-scene">
        <Suspense fallback={<p role="status">正在加载 DDR5 插槽模型…</p>}>
          <DimmSlotScene step={step} />
        </Suspense>
      </div>
      <div className="atlas-part-inspection-views" role="group" aria-label="内存安装步骤">
        {steps.map(({ id, label }) => <button key={id} type="button" aria-pressed={step === id} onClick={() => setStep(id)}>{label}</button>)}
      </div>
      <p role="status">{currentStep?.instruction}</p>
    </> : <ol>
      {steps.map(({ id, label, instruction }) => <li key={id}><strong>{label}</strong>　{instruction}</li>)}
    </ol>}
  </details>;
}
