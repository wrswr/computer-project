import { useState } from 'react'

type Props = { frames: number[], baseline: number[] }

export default function FrameStrip({ frames, baseline }: Props) {
  const [cursor, setCursor] = useState(3)
  const markers = (sequence: number[], label: string) => <div className="rig-film">
    <span>{label}</span>
    {sequence.map((frame, i) =>
      <button key={i} aria-label={label + '第 ' + (i + 1) + ' 格，源帧 ' + frame}
        aria-pressed={cursor === i} onClick={() => setCursor(i)}>
        <i style={{left: 5 + frame / sequence[sequence.length - 1] * 90 + '%'}} />
        {frame}
      </button>)}
  </div>
  return <div className="rig-scope">
    <strong>取帧对照 · 点格查看源帧编号</strong>
    {markers(baseline, '对照')}
    {markers(frames, '当前')}
    <div role="status">{cursor === 0 ? '以第 0 帧为起点' :
      '第 ' + (cursor + 1) + ' 格与上一格相差 ' + (frames[cursor] - frames[cursor - 1]) +
      ' 帧，对照组相差 ' + (baseline[cursor] - baseline[cursor - 1]) + ' 帧'}</div>
  </div>
}
