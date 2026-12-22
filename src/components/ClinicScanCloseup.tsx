import { useState } from 'react';
import { ClinicPowerConnectorLabels } from './ClinicPowerConnectorLabels';
import { ClinicPowerConnectorReference } from './ClinicPowerConnectorReference';
import { ClinicFanWiringInspection } from './ClinicFanWiringInspection';
import { FrontUsbHeaderInspection } from './FrontUsbHeaderInspection';
import { SataDriveIoInspection } from './SataDriveIoInspection';
import './ClinicRepairCloseup.css';

const references: Record<string, { image: string; label: string; checks: string[] }> = {
  cooling: { image: 'cooler', label: '散热器', checks: ['对照底座、热管与鳍片的位置。', '比较当前散热读数、温度及风扇反馈，确认需要进一步查哪一环。'] },
  fan: { image: 'fan', label: '风扇', checks: ['辨认扇叶、框架与导线。', '比较转速反馈与当前负载，再检查散热器及风道读数。'] },
  psu: { image: 'psu', label: '电源', checks: ['辨认电源外壳、进风口和线束出线区域。', '对照额定供电能力、负载与其他供电路径的扫描结果。'] },
  gpuPowerCable: { image: 'gpu-pcie-6plus2', label: 'PCIe 显卡供电', checks: ['辨认插头外壳、侧边锁扣与插座。', '同时查看显卡、电源和当前供电连接的读数。'] },
  cpuPowerCable: { image: 'eps8', label: 'CPU/EPS 供电', checks: ['辨认主板 CPU 供电插头及 4+4 分体结构。', '比较 CPU、散热、主板供电及 EPS 接点读数。'] },
  atxPowerCable: { image: 'atx24', label: 'ATX 主板供电', checks: ['辨认长形双排插头、锁扣与主板插座。', '对照开机日志、主板与整机电源的扫描结果。'] },
  dimmChannel: { image: 'dimm-slot', label: 'DDR5 DIMM 插槽', checks: ['辨认偏心定位键与两侧卡扣。', '核对主板插槽编号与实际使用的通道，再比较容量与带宽读数。'] },
  memory: { image: 'memory', label: '内存条', checks: ['辨认模块下缘触点与缺口。', '观察系统识别的容量，再独立核对主板通道与带宽状态。'] },
  gpuPcieSlot: { image: 'pcie-latch', label: 'PCIe x16 插槽', checks: ['观察插槽缺口、接触区域和末端固定卡扣。', '比较插槽协商代际、通道数与当前传输需求。'] },
  gpu: { image: 'gpu-bracket', label: '显卡挡板固定结构', checks: ['辨认机箱后部固定耳与螺丝。', '比较显卡本体、供电和数据链路的扫描结果。'] },
  storageHeatsink: { image: 'm2-heatsink', label: 'M.2 散热片与导热垫', checks: ['观察两端固定位置、散热片底面与导热垫。', '比较控制器温度、存储链路和持续吞吐的读数。'] },
  storage: { image: 'nvme', label: 'NVMe SSD', checks: ['辨认接口、控制器区域与闪存器件。', '对照健康状态、链路与持续负载吞吐。'] },
  radiatorFins: { image: 'cooler', label: '散热鳍片', checks: ['观察鳍片之间的气流通道。', '将鳍片换热读数与风扇转速、热管读数及温升对照。'] },
  heatPipe: { image: 'cooler', label: '散热器热管', checks: ['观察连接底座与鳍片的热管路径。', '比较热管传热、鳍片换热及风扇反馈。'] },
};

export function ClinicScanCloseup({ caseId, partId }: { caseId: string; partId: string }) {
  if ((caseId === 'PC-123' || caseId === 'PC-124') && (partId === 'sataCable' || partId === 'storage')) return <SataDriveIoInspection />;
  if (caseId === 'PC-124' && partId === 'driver') return <details className="clinic-repair-closeup">
    <summary>观察 SATA 控制器传输路径</summary>
    <ol>
      <li>并列观察物理链路协商速率和软件传输模式。</li>
      <li>查看设备事件、存储读吞吐与队列占用，结合既有线缆和设备扫描读数判断。</li>
    </ol>
    <small>两组读数描述不同层次的连接路径，需分别判断。</small>
  </details>;
  if (caseId === 'PC-162' && partId === 'usbCable') return <FrontUsbHeaderInspection clinic />;
  if (caseId === 'PC-120' && partId === 'usbCable') return <><details className="clinic-repair-closeup">
    <summary>观察 USB-C 数据链路</summary>
    <ol>
      <li>对照外置盘、数据线及主机端口三处的连接规格。</li>
      <li>区分接头外形和实际协商速率，结合持续读取、存储队列及设备健康读数。</li>
      <li>比较同一文件与同一负载的测试结果，避免同时改变多项配置。</li>
    </ol>
    <small>接口外观只是结构线索，实际链路能力由病例读数体现。</small>
  </details><FrontUsbHeaderInspection clinic initialKind="type-e" /></>;
  if (caseId === 'PC-151' && partId === 'firmware') return <details className="clinic-repair-closeup">
    <summary>观察风扇控制信号</summary>
    <ol>
      <li>辨认温度输入、风扇目标响应和实际转速三个不同的读数。</li>
      <li>在相同负载下对照温升与转速变化，判断目标响应是否与实际反馈吻合。</li>
      <li>结合散热器、风扇和机箱读数再选择原因。</li>
    </ol>
    <small>这些是控制链的观察方式，线束与设置均需根据本案证据判断。</small>
  </details>;
  const reference = references[partId];
  if (!reference) return null;
  return <>
    <ScanReference key={partId} reference={reference} />
    {partId === 'fan' && <ClinicFanWiringInspection />}
  </>;
}

function ScanReference({ reference }: { reference: (typeof references)[string] }) {
  const [open, setOpen] = useState(false);
  const [photoFailed, setPhotoFailed] = useState(false);

  return <details className="clinic-repair-closeup" onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary>结构观察 · {reference.label}</summary>
    {open && <>
      {!photoFailed && <img
        src={`${import.meta.env.BASE_URL}hardware-studio/${reference.image}.png`}
        alt={reference.label + '的通用结构示意'}
        loading="lazy"
        decoding="async"
        fetchPriority="low"
        onError={() => setPhotoFailed(true)}
      />}
      <ClinicPowerConnectorLabels current={reference.image} />
      {(reference.image === 'atx24' || reference.image === 'eps8' || reference.image === 'gpu-pcie-6plus2') && <ClinicPowerConnectorReference />}
      <ol>{reference.checks.map((check) => <li key={check}>{check}</li>)}</ol>
      <small>结构参照适用于正常与异常部件。请根据本案扫描读数自行判断。</small>
    </>}
  </details>;
}
