import { useState } from 'react';
import { atlasReferenceNote } from './AtlasReferenceSources';
import './ClinicAtxPhotoCompare.css';

const photos: Record<string, { image: string; label: string; clue: string }> = {
  motherboard: { image: 'ATX', label: 'ATX 主板', clue: '观察处理器插座、并排内存槽与较长的 PCIe 插槽。' },
  memory: { image: 'memory', label: '运行内存', clue: '观察长条电路板下缘的金手指和定位缺口。' },
  gpu: { image: 'gpu', label: '独立显卡', clue: '观察显卡板上的 GPU 与周围显存芯片。' },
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
