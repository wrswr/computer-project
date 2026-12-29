import { useState } from 'react'
import { inspectRepair, type repairs } from '../content/repair-benches'

type Props = { bench: typeof repairs[number], hard: boolean, complete: () => void }

export default function RepairBench({ bench, hard, complete }: Props) {
  const initial = bench.initial[Number(hard)]
  const [config, setConfig] = useState(initial)
  const [stage, setStage] = useState(0)
  const [history, setHistory] = useState<number[][]>([])
  const [notice, setNotice] = useState('')
  const readings = inspectRepair(bench, config, hard)
  const ready = readings.every(([ok]) => ok)
  const describe = (values: number[]) => values.map((v, i) => bench.controls[i][v + 1]).join(' · ')
  const different = (a: number[], b: number[]) => a.filter((v, i) => v !== b[i]).length
  const control = history.find(record => different(config, record) === 1 &&
    inspectRepair(bench, record, hard).some(([ok]) => !ok))
  function configure(next: number[]) {
    if (!different(config, next)) return
    setConfig(next)
    setStage(0)
    setNotice('')
  }
  function proceed() {
    if (stage === 0) {
      setStage(1)
      return
    }
    if (stage === 1) {
      setHistory([config, ...history.filter(record => different(config, record))])
      setStage(2)
      return
    }
    if (!control) {
      setNotice('还缺一组只差一项的失败记录。还原一项设置并复测，再从历史返回这份配置。')
      return
    }
    if (ready) {
      setStage(3)
      setNotice('')
      complete()
    }
  }
  return <>
    <h2>{bench.brief[Number(hard)]}</h2>
    <ol className="rig-path" aria-label="接机与复测进度">
      {['接机配置', ...bench.probes, '交付'].map((label, i) => {
        const state = i > stage ? 'wait' : i === 0 || i === 3 || readings[i - 1][0] ? 'pass' : 'fail'
        return <li key={label} data-state={state}>
          <b>{state === 'pass' ? '✓' : state === 'fail' ? '△' : '○'}</b>
          {i === 0 && different(config, initial) ? '调整配置' : label}
        </li>
      })}
    </ol>
    <div className="rig-columns">
      <div>
        <h3>维修配置　/　{history.length ? '每次改一项再复测' : '先用原配置取证'}</h3>
        {bench.controls.map(([label, ...choices], i) => <fieldset key={label} disabled={!history.length}>
          <legend>{label}</legend>
          {choices.map((choice, n) => <button key={choice} aria-pressed={config[i] === n}
            onClick={() => configure(config.map((value, k) => k === i ? n : value))}>{choice}</button>)}
        </fieldset>)}
        <button disabled={!history.length} onClick={() => configure(initial)}>还原接机配置</button>
      </div>
      <div>
        <h3>现场记录　/　{bench.name}</h3>
        <div aria-live="polite">
          {readings.map(([ok, text], i) => <div className="rig-probe" key={i} data-state={stage <= i ? 'wait' : ok ? 'pass' : 'fail'}>
            <b>{stage <= i ? '○' : ok ? '✓' : '△'}　{bench.probes[i]}</b>
            <div>{stage > i ? text : '等待读取'}</div>
          </div>)}
        </div>
        {stage < 3 && <button className="rig-run" disabled={stage === 2 && !ready} onClick={proceed}>
          {stage < 2 ? '▶ ' + bench.probes[stage] : ready ? '提交对照并交付 →' : '已保存异常记录 · 请调整配置'}
        </button>}
        <p role="status">{stage === 3 ? '✓ 交付成功。' + bench.lesson : notice ||
          (stage === 2 && control ? '已找到单项对照组。' : '两项检查完成才记录本轮。交付时需要一组仅差一项的异常记录。')}</p>
      </div>
    </div>
    {stage >= 2 && ready && control && <div className="rig-proof">
      {bench.controls.map(([label, ...options], i) => control[i] !== config[i] &&
        <strong key={label}>单项对照 · {label}　{options[control[i]]} → {options[config[i]]}</strong>)}
      {inspectRepair(bench, control, hard).map(([ok, text], i) => !ok &&
        <p key={i}>原记录 · {text}<br />复测 · {readings[i][1]}</p>)}
    </div>}
    {history.length > 0 && <>
      <h3>历史快照　/　点击恢复，再执行两项检查</h3>
      <div className="rig-log">{history.map(record =>
        <button key={record.join('-')} aria-pressed={!different(record, config)} onClick={() => configure(record)}>
          {inspectRepair(bench, record, hard).every(([ok]) => ok) ? '✓ 通过' : '△ 异常'}　{describe(record)}
        </button>)}</div>
    </>}
  </>
}
