import { useState } from 'react';
import type { ReactNode } from 'react';
import { AtlasObservationTask, hasAtlasObservationTask } from './AtlasObservationTask';
import { atlasReferenceNote } from './AtlasReferenceSources';

type ReferenceView = { image: string; label: string; clue: string };

const viewsByPart: Record<string, ReferenceView[]> = {
  cpu: [
    { image: 'cpu', label: '处理器结构', clue: '观察金属顶盖、背面触点和定位标记，核对主板平台。' },
    { image: 'Socket', label: '处理器插座', clue: '观察插座的定位结构与接触区域，比较处理器的安装方向。' },
  ],
  gpu: [
    { image: 'gpu', label: '显卡局部', clue: '定位 GPU、独立显存与辅助供电区域。' },
    { image: 'pcie-latch', label: 'PCIe x16 卡扣', clue: '观察插槽末端固定卡扣及接触区域。' },
    { image: 'gpu-bracket', label: '挡板固定', clue: '观察机箱后部固定耳与螺丝。' },
    { image: 'gpu-pcie-6plus2', label: 'PCIe 6+2', clue: '辨认六针主体、两针副头和锁扣。' },
    { image: 'gpu-12v-2x6', label: '12V-2×6', clue: '观察双排电源触点与侧带触点。' },
  ],
  memory: [
    { image: 'memory', label: '内存代际', clue: '比较模块外形、缺口和触点位置。' },
    { image: 'ddr5', label: 'DDR5 裸板', clue: '观察板上的芯片与下缘金手指。' },
    { image: 'dimm-slot', label: '插槽与卡扣', clue: '观察缺口、定位键及安装方向。' },
  ],
  storage: [
    { image: 'storage', label: '磁盘类别', clue: '观察机械盘、SATA SSD 与 M.2 SSD 的结构差异。' },
    { image: 'nvme', label: 'NVMe 整板', clue: '辨认控制器、闪存与接口。' },
    { image: 'nvme-controller', label: '主控近景', clue: '观察控制器与周围器件。' },
    { image: 'm2-heatsink', label: 'M.2 散热片', clue: '观察导热垫、保护膜和固定螺丝。' },
    { image: 'sata-drive-io', label: 'SATA 接头', clue: '辨认七针数据和十五针供电接口。' },
  ],
  motherboard: [
    { image: 'ATX', label: 'ATX 主板', clue: '定位处理器插座、内存槽与扩展槽。' },
    { image: 'dimm-slot', label: 'DIMM 插槽', clue: '观察内存定位键与卡扣。' },
    { image: 'pcie-latch', label: 'PCIe 插槽', clue: '观察固定卡扣及触点区域。' },
    { image: 'usb3-header', label: '前置 USB', clue: '辨认 19 针接头的缺针与导向槽。' },
  ],
  power: [
    { image: 'psu', label: '电源结构', clue: '观察电源外壳、进风和线束区域。' },
    { image: 'atx24', label: 'ATX 24 针', clue: '辨认主板主供电连接器。' },
    { image: 'eps8', label: 'EPS 4+4', clue: '辨认主板 CPU 供电连接器。' },
  ],
  cooling: [
    { image: 'cooler', label: '散热器', clue: '观察底座、热管和鳍片。' },
    { image: 'fan', label: '风扇', clue: '观察扇叶、框架和转轴。' },
    { image: 'pwm4', label: 'PWM 接头', clue: '观察针排和偏置导向结构。' },
  ],
  case: [
    { image: 'front-io', label: '前置面板', clue: '辨认开机键、前置 USB 与耳机接口。' },
    { image: 'cable-clip', label: '理线夹', clue: '观察线束固定位置和夹盖结构。' },
  ],
  peripheral: [
    { image: 'front-io', label: '前置面板', clue: '辨认机箱上的外设接口。' },
    { image: 'usb3-header', label: '19 针主板接口', clue: '观察缺针、封孔与导向槽。' },
    { image: 'type-e', label: '前置 Type-E', clue: '观察非对称定位轮廓和屏蔽壳。' },
  ],
};

export function hasAtlasPhotoBench(partId: string) {
  return Boolean(viewsByPart[partId]?.length);
}

export function AtlasPhotoBench({ partId, name, children }: { partId: string; name: string; children?: ReactNode }) {
  const [index, setIndex] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [failedImages, setFailedImages] = useState<Record<string, true>>({});
  const [observed, setObserved] = useState<string[]>([]);
  const views = viewsByPart[partId];
  if (!views?.length) return null;
  const view = views[index] ?? views[0];
  const referenceNote = atlasReferenceNote(view.image);
  const tasks = views.filter((item) => hasAtlasObservationTask(item.image));
  const completed = tasks.filter((item) => observed.includes(item.image)).length;
  const nextUnobserved = views.findIndex((item) => hasAtlasObservationTask(item.image) && !observed.includes(item.image));

  return <div className="atlas-photo-bench" aria-label={name + '写真工作台'}>
    <div className="atlas-photo-bench-views" role="group" aria-label="切换部件观察角度">
      {views.map(({ image, label }, position) => <button key={image} type="button" aria-pressed={index === position} onClick={() => {
        setIndex(position);
        setExpanded(false);
      }}>{label}</button>)}
    </div>
    <figure className={'atlas-photo-bench-image' + (expanded ? ' atlas-photo-bench-expanded' : '')}>
      {!failedImages[view.image] ? <button type="button" aria-pressed={expanded} aria-label={expanded ? '还原部件近景' : '放大部件近景'} onClick={() => setExpanded(!expanded)}>
        <img key={view.image} src={`${import.meta.env.BASE_URL}hardware-studio/${view.image}.png`} alt={view.label + '教学结构近景'}
          loading="lazy" decoding="async" onError={() => setFailedImages((previous) => ({ ...previous, [view.image]: true }))} />
        <span>{expanded ? '还原' : '放大细节'}</span>
      </button> : <div className="atlas-photo-bench-placeholder" role="status">图片暂不可用，可继续查看观察提示。</div>}
      <figcaption>
        <strong>{view.label}</strong><span>{view.clue}</span><small>通用教学样件 · 场景数值为模拟量</small>
        {referenceNote && <details className="atlas-photo-bench-reference">
          <summary>规格来源与适用范围</summary>
          <p>{referenceNote.scope}</p>
          {referenceNote.sources.length ? <ul>{referenceNote.sources.map(({ label, url }) => <li key={url}><a href={url} target="_blank" rel="noopener noreferrer">{label} ↗</a></li>)}</ul>
            : <p>原创通用模型，当前没有绑定具体产品规格。</p>}
          <small>资料入口沿用项目已有记录。实际硬件操作和型号兼容性以对应设备最新资料为准。</small>
        </details>}
      </figcaption>
    </figure>
    {hasAtlasObservationTask(view.image) && <div className="atlas-photo-bench-exercise">
      <div className="atlas-photo-bench-exercise-header"><strong>部件辨认</strong><span>{completed} / {tasks.length} 项</span></div>
      <AtlasObservationTask key={view.image} image={view.image} alreadySolved={observed.includes(view.image)} onSolved={() => setObserved((previous) => previous.includes(view.image) ? previous : [...previous, view.image])} />
      {observed.includes(view.image) && nextUnobserved >= 0 && <button type="button" className="atlas-observation-next" onClick={() => {
        setIndex(nextUnobserved);
        setExpanded(false);
      }}>观察下一处 →</button>}
      <small>课堂图片为教学样件，型号和兼容性以实际产品说明为准。</small>
    </div>}
    {children && <div className="atlas-photo-bench-inspections">{children}</div>}
  </div>;
}
