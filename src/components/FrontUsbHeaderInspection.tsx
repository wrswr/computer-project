import { lazy, Suspense, useState } from 'react';
import type { FrontUsbHeaderKind } from '../scene/FrontUsbHeaderScene';
import './ClinicRepairCloseup.css';

const HeaderScene = lazy(() => import('../scene/FrontUsbHeaderScene').then((module) => ({ default: module.FrontUsbHeaderScene })));

const connectorInfo = {
  'usb3-header': {
    label: 'USB 3.2 Gen 1 · 19 针',
    alt: '前置 USB 19 针接口的缺针、插头封孔和导向槽结构近景',
    checks: [
      '两排共 20 个位置，其中第 20 位缺针，对应插头的封孔。',
      '对照外壳导向槽、插头凸键及缺针方向，观察正确插合姿势。',
      '按主板标识和手册确认机箱前置线束。',
    ],
  },
  'type-e': {
    label: '前置 USB-C · Type-E / Key-A',
    alt: 'Type-E 前置 USB-C 连接器的非对称定位轮廓、金属屏蔽与双排触点',
    checks: [
      '观察金属外壳和非对称定位倒角，对照插头及插座的轮廓方向。',
      '辨认两排密集触点、屏蔽壳及弹性保持片，观察沿插拔轴对齐的姿势。',
      '前置 USB-C 的传输和充电能力取决于主板、线材与接口的规格。',
    ],
  },
} as const;

export function FrontUsbHeaderInspection({ clinic = false, initialKind = 'usb3-header' }: { clinic?: boolean; initialKind?: FrontUsbHeaderKind }) {
  const [kind, setKind] = useState<FrontUsbHeaderKind>(initialKind);
  const [open, setOpen] = useState(false);
  const [showModel, setShowModel] = useState(false);
  const [separated, setSeparated] = useState(true);
  const [photoFailed, setPhotoFailed] = useState<Partial<Record<FrontUsbHeaderKind, true>>>({});
  const info = connectorInfo[kind];

  return <details className="clinic-repair-closeup" onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary>前置 USB 主板接口 · 19 针与 Type-E</summary>
    {open && <>
      {clinic && <p>通用桌面主机接线参照。本案的外接设备不一定使用机箱前置接口。</p>}
      <div className="clinic-repair-closeup-controls" role="group" aria-label="主板前置 USB 接口类型">
        {(['usb3-header', 'type-e'] as const).map((id) => <button key={id} type="button" aria-pressed={kind === id} onClick={() => {
          setKind(id);
          setSeparated(true);
        }}>{connectorInfo[id].label}</button>)}
      </div>
      <div className="clinic-repair-closeup-controls">
        <button type="button" aria-pressed={showModel} onClick={() => setShowModel(!showModel)}>{showModel ? '返回近景' : '查看 3D 接合'}</button>
      </div>
      {!showModel && !photoFailed[kind] && <img
        key={kind}
        src={`${import.meta.env.BASE_URL}hardware-studio/${kind}.png`}
        alt={info.alt}
        loading="lazy"
        decoding="async"
        fetchPriority="low"
        onError={() => setPhotoFailed((previous) => ({ ...previous, [kind]: true }))}
      />}
      {showModel && <>
        <div className="clinic-repair-closeup-scene">
          <Suspense fallback={<p role="status">正在加载前置 USB 接口…</p>}>
            <HeaderScene key={kind} kind={kind} separated={separated} />
          </Suspense>
        </div>
        <div className="clinic-repair-closeup-controls" role="group" aria-label="前置 USB 接头姿态">
          <button type="button" aria-pressed={separated} onClick={() => setSeparated(true)}>分离观察</button>
          <button type="button" aria-pressed={!separated} onClick={() => setSeparated(false)}>对齐就位</button>
        </div>
      </>}
      <ol>
        {info.checks.map((check) => <li key={check}>{check}</li>)}
      </ol>
      <small>教学样件用于辨认结构，未提供电气针脚接线定义。</small>
    </>}
  </details>;
}
