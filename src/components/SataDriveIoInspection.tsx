import { lazy, Suspense, useState } from 'react';
import './ClinicRepairCloseup.css';

const DriveScene = lazy(() => import('../scene/SataDriveIoScene').then((module) => ({ default: module.SataDriveIoScene })));

export function SataDriveIoInspection({ repair = false }: { repair?: boolean }) {
  const [open, setOpen] = useState(false);
  const [showModel, setShowModel] = useState(false);
  const [photoFailed, setPhotoFailed] = useState(false);
  const [dataSeparated, setDataSeparated] = useState(true);
  const [powerSeparated, setPowerSeparated] = useState(true);

  return <details className="clinic-repair-closeup" onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary>{repair ? '维修台近景' : '结构观察'} · SATA 数据与供电接口</summary>
    {open && <>
      <div className="clinic-repair-closeup-controls">
        <button type="button" aria-pressed={showModel} onClick={() => setShowModel(!showModel)}>{showModel ? '返回近景' : '查看 3D 接合'}</button>
      </div>
      {!showModel && !photoFailed && <img
        src={`${import.meta.env.BASE_URL}hardware-studio/sata-drive-io.png`}
        alt="2.5 英寸 SSD 的 SATA 七针数据接口、十五针供电接口及 L 形防呆结构"
        loading="lazy"
        decoding="async"
        fetchPriority="low"
        onError={() => setPhotoFailed(true)}
      />}
      {showModel && <>
        <div className="clinic-repair-closeup-scene">
          <Suspense fallback={<p role="status">正在加载 SATA 接口模型…</p>}>
            <DriveScene dataSeparated={dataSeparated} powerSeparated={powerSeparated} />
          </Suspense>
        </div>
        <div className="clinic-repair-closeup-controls" role="group" aria-label="SATA 接头观察姿态">
          <button type="button" aria-pressed={!dataSeparated} onClick={() => setDataSeparated(!dataSeparated)}>{dataSeparated ? '数据线就位' : '移开数据线'}</button>
          <button type="button" aria-pressed={!powerSeparated} onClick={() => setPowerSeparated(!powerSeparated)}>{powerSeparated ? '供电线就位' : '移开供电线'}</button>
        </div>
        <p role="status">数据线 {dataSeparated ? '分离示意' : '就位示意'} · 供电线 {powerSeparated ? '分离示意' : '就位示意'}</p>
      </>}
      <ol>
        <li>较窄的七针数据接口通往主板 SATA 端口，较宽的十五针接口连接电源线束。</li>
        <li>观察各自 L 形防呆舌及对应插头。部分数据线带固定锁片，样板展示其中一种结构。</li>
        <li>{repair ? '按病例流程完成模拟断电与数据线检查，保留 SSD 和主板端口，再进行相同工况复测。' : '对照 SSD 健康、物理链路协商及系统传输读数，逐项判断数据链路与供电路径。'}</li>
      </ol>
      <small>通用教学样件，模型姿态用于辨认接口方向。病例内的读数和处置状态仍在正式诊断面板确认。</small>
    </>}
  </details>;
}
