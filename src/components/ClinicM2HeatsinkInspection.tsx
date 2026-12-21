import { lazy, Suspense, useState } from 'react';
import type { M2HeatsinkPose } from '../scene/M2HeatsinkScene';
import './ClinicRepairCloseup.css';

const HeatsinkScene = lazy(() => import('../scene/M2HeatsinkScene').then((module) => ({ default: module.M2HeatsinkScene })));
const stages: { pose: M2HeatsinkPose; label: string; instruction: string }[] = [
  { pose: 'installed', label: '确认模拟断电', instruction: '先确认关机、断电及防静电准备，观察合盖的散热片和两端固定螺丝。' },
  { pose: 'installed', label: '解除固定螺丝', instruction: '模拟准备已完成。识别前后固定螺丝及其主板固定柱。' },
  { pose: 'unscrewed', label: '抬起散热片', instruction: '螺丝已松开，按样件结构抬离上盖，观察导热垫接触区域。' },
  { pose: 'lifted', label: '查看新导热垫', instruction: '对照原有接触痕迹和所需厚度。下一步展示带保护膜的教学新垫。' },
  { pose: 'new-pad', label: '移除保护膜', instruction: '蓝色代表新导热垫的保护膜。按产品说明去除待贴合面的膜，再检查与控制器接触范围。' },
  { pose: 'peeled', label: '复装散热片', instruction: '保护膜已从演示样件移除。确认 SSD 已固定、导热垫贴合且厚度匹配，再放回上盖。' },
  { pose: 'seated', label: '恢复固定', instruction: '上盖已就位，按样件结构固定两端螺丝，避免压弯 SSD。' },
  { pose: 'installed', label: '重新演示', instruction: '散热片已固定。使用病例的正式维修和相同负载复测，核对温度与吞吐变化。' },
];

export function ClinicM2HeatsinkInspection() {
  const [open, setOpen] = useState(false);
  const [showModel, setShowModel] = useState(false);
  const [photoFailed, setPhotoFailed] = useState(false);
  const [step, setStep] = useState(0);
  const stage = stages[step];

  return <details className="clinic-repair-closeup" onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary>维修台近景 · M.2 散热片与导热垫</summary>
    {open && <>
      <div className="clinic-repair-closeup-controls">
        <button type="button" aria-pressed={showModel} onClick={() => setShowModel(!showModel)}>{showModel ? '返回近景图' : '打开 3D 安装演示'}</button>
      </div>
      {!showModel && !photoFailed && <img
        src={`${import.meta.env.BASE_URL}hardware-studio/m2-heatsink.png`}
        alt="M.2 散热片、导热垫保护膜以及两端固定螺丝的结构示意"
        loading="lazy"
        decoding="async"
        fetchPriority="low"
        onError={() => setPhotoFailed(true)}
      />}
      {showModel && <div className="clinic-repair-closeup-scene">
        <Suspense fallback={<p role="status">正在加载 M.2 散热片…</p>}>
          <HeatsinkScene pose={stage.pose} />
        </Suspense>
      </div>}
      <p role="status">{step + 1} / {stages.length}　{stage.instruction}</p>
      <div className="clinic-repair-closeup-controls">
        <button type="button" disabled={step === 0} onClick={() => setStep((value) => value - 1)}>上一步</button>
        <button type="button" onClick={() => setStep((value) => (value + 1) % stages.length)}>{stage.label}</button>
      </div>
      <small>近景是双端固定式教学样件。3D 局部模型展示上盖结构，SSD 和完整主板仍以病例现场为准。</small>
    </>}
  </details>;
}
