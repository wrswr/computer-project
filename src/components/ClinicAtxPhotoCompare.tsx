import { useState } from 'react';
import { atlasReferenceNote } from './AtlasReferenceSources';
import './ClinicAtxPhotoCompare.css';

const photos: Record<string, { image: string; label: string; clue: string }> = {
  motherboard: { image: 'ATX', label: 'ATX 主板', clue: '观察处理器插座、并排内存槽与较长的 PCIe 插槽。' },
  memory: { image: 'memory', label: '运行内存', clue: '观察长条电路板下缘的金手指和定位缺口。' },
  gpu: { image: 'gpu', label: '独立显卡', clue: '观察显卡板上的 GPU 与周围显存芯片。' },
  cpu: { image: 'cpu', label: '处理器结构', clue: '观察金属顶盖、背面触点和定位标记，核对主板平台。' },
  storage: { image: 'nvme', label: 'NVMe 整板', clue: '辨认控制器、闪存与边缘连接触点。' },
  cooler: { image: 'cooler', label: '散热器', clue: '观察底座、热管和鳍片，理解热量传递路径。' },
  psu: { image: 'psu', label: '电源结构', clue: '观察电源外壳、进风口和线束区域。' },
  powerCabling: { image: 'atx24', label: '主板 ATX 供电接头', clue: '观察主板 24 针连接器的锁扣和键位。不同供电接口需分别核对。' },
};

export function ClinicAtxPhotoCompare({ partId }: { partId: string | null }) {
  const [expanded, setExpanded] = useState(false);
  const [failed, setFailed] = useState<string[]>([]);
  const photo = partId ? photos[partId] : undefined;
  if (!photo) return null;
  const note = atlasReferenceNote(photo.image);
  return <section className="clinic-atx-photo" aria-label="通用部件图片对照">
    <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? '收起图片对照' : '展开部件图片对照'} · {photo.label}</button>
    {expanded && <figure>
      {failed.includes(photo.image) ? <p role="status">图片暂不可用，仍可查看辨认要点。</p> : <img src={`${import.meta.env.BASE_URL}hardware-studio/${photo.image}.png`} alt={`${photo.label}教学结构图片`} decoding="async" onError={() => setFailed(previous => [...previous, photo.image])} />}
      <figcaption><p>{photo.clue}</p><small>通用教学样件，不能代表当前病例实机。</small>
        {note && <details><summary>规格来源与适用范围</summary><p>{note.scope}</p>{note.sources.map(source => <p key={source.url}>{source.label}</p>)}</details>}
      </figcaption>
    </figure>}
  </section>;
}
