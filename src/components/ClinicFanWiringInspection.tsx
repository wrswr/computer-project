import { lazy, Suspense, useState } from 'react';
import type { FanWiringPart, FanWiringPose } from '../scene/FanWiringScene';

const WiringScene = lazy(() => import('../scene/FanWiringScene').then((module) => ({ default: module.FanWiringScene })));

export function ClinicFanWiringInspection() {
  const [open, setOpen] = useState(false);
  const [part, setPart] = useState<FanWiringPart>('pwm4');
  const [showModel, setShowModel] = useState(false);
  const [pose, setPose] = useState<FanWiringPose>('closed');
  const [photoFailed, setPhotoFailed] = useState<Partial<Record<FanWiringPart, true>>>({});
  const isPlug = part === 'pwm4';
  const label = isPlug ? 'PWM 四针接头' : '理线固定夹';

  return <details className="clinic-repair-closeup" onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary>接线观察 · PWM 与理线</summary>
    {open && <>
      <div className="clinic-repair-closeup-controls" role="group" aria-label="风扇接线结构">
        {(['pwm4', 'cable-clip'] as const).map((id) => <button key={id} type="button" aria-pressed={part === id} onClick={() => {
          setPart(id);
          setPose('closed');
        }}>{id === 'pwm4' ? 'PWM 四针接头' : '理线夹'}</button>)}
      </div>
      <div className="clinic-repair-closeup-controls">
        <button type="button" aria-pressed={showModel} onClick={() => setShowModel(!showModel)}>{showModel ? '返回近景' : '观察 3D 结构'}</button>
      </div>
      {!showModel && !photoFailed[part] && <img
        key={part}
        src={`${import.meta.env.BASE_URL}hardware-studio/${part}.png`}
        alt={label + '教学近景'}
        loading="lazy"
        decoding="async"
        fetchPriority="low"
        onError={() => setPhotoFailed((previous) => ({ ...previous, [part]: true }))}
      />}
      {showModel && <>
        <div className="clinic-repair-closeup-scene">
          <Suspense fallback={<p role="status">正在加载接线结构…</p>}>
            <WiringScene key={part} part={part} pose={pose} />
          </Suspense>
        </div>
        <div className="clinic-repair-closeup-controls" role="group" aria-label={label + '观察姿态'}>
          <button type="button" aria-pressed={pose === 'closed'} onClick={() => setPose('closed')}>{isPlug ? '接头就位' : '合上夹盖'}</button>
          <button type="button" aria-pressed={pose === 'open'} onClick={() => setPose('open')}>{isPlug ? '观察针排' : '打开夹盖'}</button>
          {!isPlug && <button type="button" aria-pressed={pose === 'route'} onClick={() => setPose('route')}>线束入槽</button>}
        </div>
      </>}
      {isPlug ? <p>辨认四根针脚和偏置导向片。CPU 风扇接口常见 CPU_FAN 标识，机箱风扇常见 SYS_FAN 或 CHA_FAN 标识，具体接线按设备手册核对。对照转速、温度和风扇控制读数。</p>
        : <p>观察夹盖和线束通道。演示可打开夹盖、放入线束及闭合固定。检查线束经过的位置与侧板空间，以及是否靠近扇叶。</p>}
      <small>通用结构观察，模型姿态供辨认。本案是否存在接线问题由扫描证据判断。</small>
    </>}
  </details>;
}
