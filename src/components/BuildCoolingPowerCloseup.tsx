import { useState } from 'react';

const closeups = {
  cooler: { image: 'cooler', label: 'CPU 散热器', clue: '观察底座、热管和鳍片。选件时核对扣具和机箱限高。' },
  caseCooling: { image: 'fan', label: '机箱风扇', clue: '观察扇叶和框架。选件时核对机位尺寸与进出风方向。' },
  psu: { image: 'psu', label: '电源', clue: '观察外壳、散热孔和接线区域。选件时核对机箱规格、功率余量和供电接口。' },
} as const;

export type CoolingPowerPart = keyof typeof closeups;

export function BuildCoolingPowerCloseup({ part }: { part: CoolingPowerPart }) {
  const [open, setOpen] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);
  const { image, label, clue } = closeups[part];

  return (
    <details className="build-part-trial build-hardware-comparison" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>查看{label}近景</summary>
      <figure className="hardware-comparison-figure">
        {open && !imageFailed && <img
          src={`${import.meta.env.BASE_URL}hardware-studio/${image}.png`}
          alt=""
          loading="lazy"
          decoding="async"
          fetchPriority="low"
          onError={() => setImageFailed(true)}
        />}
        <figcaption>
          {label}结构示意。{clue} 实际选件按装机舱显示的教学参数比较。
        </figcaption>
      </figure>
    </details>
  );
}
