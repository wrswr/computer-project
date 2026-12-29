import type { Mission } from '../content/bench-models'

type Props = {
  mission: Mission
  values: number[]
  position: number
  pick: (n: number) => void
}

export default function SignalScope({ mission, values, position, pick }: Props) {
  const audio = mission.scope === 'audio'
  const missing = audio ? (values[1] > values[0] ? 4 : 0) : values[2]
  const label = audio ? '监听输出' : '鼠标输入'
  const options = mission.controls[0].slice(1)
  const lost = new Set(Array.from({length: missing}, (_, i) => Math.floor((i + 0.5) * 24 / missing)))
  return <div className="rig-scope">
    <div>{label}　·　{missing ? '出现断点' : '连续'} <small>示意波形</small></div>
    <svg viewBox="0 0 480 96" aria-hidden="true">
      {[12,32,48,64,84].map(y => <path key={y} d={'M0 ' + y + 'h480'} stroke="#244450" />)}
      {Array.from({length:24}, (_, i) => {
        const x = i * 20
        const y = audio ? 0 : 74 - i * 2 + 10 * Math.sin(i * 0.6)
        const amp = 20 + 16 * Math.cos(i / 2)
        return lost.has(i) ? <g key={i}>
          <rect x={x} width="19" height="96" fill="#ff855524" />
          <path d={'M' + (x+6) + ' 44l8 8m0 -8l-8 8'} stroke="#ffad84" strokeWidth="2" />
        </g> : audio ? <path key={i} fill="none" stroke="#70ebdb" strokeWidth="2"
          d={'M' + x + ' 48q5 ' + (-2*amp) + ' 10 0t10 0'} /> :
          <circle key={i} cx={x+10} cy={y} r="4" fill="#70ebdb" />
      })}
    </svg>
    <label>{audio ? '调整缓冲块' : '移动接收器'}
      <input type="range" min={0} max={options.length - 1} step={1} value={position}
        aria-valuetext={options[position]} onChange={e => pick(Number(e.target.value))} />
      <output>{options[position]}</output>
    </label>
  </div>
}
