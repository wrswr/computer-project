import { lazy, Suspense, useState } from 'react';
import './ClinicPowerConnectorReference.css';

const AtlasModelViewer = lazy(() => import('./AtlasModelViewer').then(module => ({ default: module.AtlasModelViewer })));

/** Optional generic structure reference. It never consumes or changes clinic state. */
export function ClinicPowerConnectorReference({ onOpenChange }: { onOpenChange?: (open: boolean) => void }) {
  const [open, setOpen] = useState(false);
  return <details className="clinic-power-reference" onToggle={event => {
    const next = event.currentTarget.open;
    setOpen(next);
    onOpenChange?.(next);
  }}>
    <summary>可选：查看通用供电接口 3D 对照</summary>
    {open && <>
      <p>对照 ATX 24-pin、CPU/EPS 4+4、PCIe 6+2 和 12V-2×6 的用途与外形。此参考不会判断本案是否故障，也不会更改病例状态。</p>
      <Suspense fallback={<small role="status">正在打开通用接口观察台…</small>}>
        <AtlasModelViewer partId="power" name="供电接口结构参照" initialModelId="reference-power-connector-study" />
      </Suspense>
      <small>这是通用结构样件，不是本案设备实物。PSU 模组线缆不可只凭插头外形互换，应按具体电源型号手册核对。</small>
    </>}
  </details>;
}
