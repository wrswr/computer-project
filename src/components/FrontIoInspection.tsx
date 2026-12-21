import { lazy, Suspense, useState } from 'react';
import { FrontUsbHeaderInspection } from './FrontUsbHeaderInspection';

const FrontIoScene = lazy(() => import('../scene/FrontIoScene').then((module) => ({ default: module.FrontIoScene })));

export function FrontIoInspection() {
  const [open, setOpen] = useState(false);
  const [angle, setAngle] = useState<'photo' | 'front' | 'rear'>('photo');
  const [photoFailed, setPhotoFailed] = useState(false);

  return <details className="atlas-part-inspection" onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary>检查机箱前置接口</summary>
    <div className="atlas-part-inspection-views" role="group" aria-label="前置接口视角">
      <button type="button" aria-pressed={angle === 'photo'} onClick={() => setAngle('photo')}>近景图</button>
      <button type="button" aria-pressed={angle === 'front'} onClick={() => setAngle('front')}>3D 面板</button>
      <button type="button" aria-pressed={angle === 'rear'} onClick={() => setAngle('rear')}>3D 背面</button>
    </div>
    {open && angle === 'photo' && !photoFailed && <img
      src={`${import.meta.env.BASE_URL}hardware-studio/front-io.png`}
      alt="机箱前置模块的开机键、USB-A、USB-C 和耳机接口"
      loading="lazy"
      decoding="async"
      fetchPriority="low"
      onError={() => setPhotoFailed(true)}
    />}
    {open && angle !== 'photo' && <div className="atlas-part-inspection-scene">
      <Suspense fallback={<p role="status">正在加载前置接口模型…</p>}>
        <FrontIoScene rear={angle === 'rear'} />
      </Suspense>
    </div>}
    <p role="status">{angle === 'rear'
      ? '背面线束把机箱面板接到主板。若同一设备在后置口正常、前置口无响应，可以沿前置 USB 线束检查主板端接线。'
      : '从面板侧识别开机键、USB-A、USB-C 和耳机口。排查前置 USB 时，用同一设备分别连接前置口和主板后置口，对照表现。'}</p>
    {open && <FrontUsbHeaderInspection />}
  </details>;
}
