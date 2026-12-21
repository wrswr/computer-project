const screwOrder = [1, 3, 2, 4] as const;

export const cpuMountStages = [
  { label: '观察绝缘背托', note: '黄色点标出四个贯通孔。固定耳与螺丝在旁边分层展示，便于观察孔轴。' },
  { label: '回到固定耳并确认模拟断电', note: '从主板背面观察绝缘背托和四个螺套。准备操作前，按样件流程确认外部电源和内置电池均已断开。' },
  ...screwOrder.map((id) => ({
    label: '松开样件螺丝 ' + id,
    note: '黄色点标出下一颗要松开的螺丝。防脱螺丝松开后仍留在固定耳上。',
  })),
  { label: '移开固定耳', note: '四颗螺丝已松开。固定耳和螺丝随冷板侧移开，绝缘背托留在主板背面。' },
  { label: '对齐四处孔轴', note: '观察固定耳、贯通孔与背托螺套的对应关系，再放回固定耳。' },
  ...screwOrder.map((id) => ({
    label: '逐步收紧样件螺丝 ' + id,
    note: '沿本样件的对角顺序收紧。黄色点标出下一处；实机扭矩和顺序以对应维修手册为准。',
  })),
  { label: '复位演示', note: '四处固定已复位。此姿态用于观察位置关系，冷板压力与配合净空仍待核对。' },
];

export function getCpuMountPose(step: number) {
  const opened = step < 2 || step === 7;
  const looseCount = step <= 7 ? Math.max(0, step - 2) : 4;
  const tightenedCount = Math.max(0, step - 8);
  const looseScrews = screwOrder.slice(tightenedCount, looseCount);
  const nextScrew = step >= 2 && step <= 5 ? screwOrder[step - 2]
    : step >= 8 && step <= 11 ? screwOrder[step - 8] : undefined;
  return { opened, looseScrews, nextScrew, showAxes: opened };
}
