import { useState } from 'react'
import { isolation, measure, missions, reproduce, suspects } from '../content/bench-models'
import { performanceBenches } from '../content/performance-benches'
import { repairs } from '../content/repair-benches'
import RepairBench from './RepairBench'
import { desktopBenches, networkBenches, signalBenches } from '../content/field-benches'
import SignalScope from './SignalScope'
import DiskBench from './DiskBench'
import FrameStrip from './FrameStrip'
import { recoveryBenches, backupBenches } from '../content/recovery-benches'
import { osBenches, compatibilityBenches } from '../content/system-benches'
import { routingBenches, wifiBenches } from '../content/connectivity-benches'
import { displayBenches, pagingBenches } from '../content/display-benches'

import './Workshop.css'

const groups = [
  { title: '存储技术', entries: recoveryBenches.map(repair => ({ repair, name: repair.name })) },
  { title: '操作系统', entries: [...osBenches.map(repair => ({ repair, name: repair.name })), ...pagingBenches.map(tuning => ({ tuning, name: tuning.name }))] },
  { title: '显示技术', entries: displayBenches.map(tuning => ({ tuning, name: tuning.name })) },
  { title: '网络技术', entries: [...routingBenches.map(repair => ({ repair, name: repair.name })), ...wifiBenches.map(tuning => ({ tuning, name: tuning.name }))] },
  { title: '软件与音频', entries: compatibilityBenches.map(repair => ({ repair, name: repair.name })) },
  { title: '数据安全', entries: backupBenches.map(repair => ({ repair, name: repair.name })) },
  { title: '网络现场', entries: networkBenches.map(repair => ({ repair, name: repair.name })) },
  { title: '日常检修', entries: desktopBenches.map(repair => ({ repair, name: repair.name })) },
  { title: '信号实验', entries: signalBenches.map(tuning => ({ tuning, name: tuning.name })) },
  { title: '硬件维修', entries: repairs.slice(0, 2).map(repair => ({ repair, name: repair.name })) },
  { title: '功耗与显存', entries: performanceBenches.map(tuning => ({ tuning, name: tuning.name })) },
  { title: '系统与外设', entries: repairs.slice(2).map(repair => ({ repair, name: repair.name })) },
  { title: '性能调校', entries: missions.map(tuning => ({ tuning, name: tuning.name })) },
  { title: '软件隔离', entries: isolation.map(lab => ({ lab, name: lab.name })) },
  { title: '磁盘实验台', entries: [{ disk: true, name: '磁盘实验台' }] },
]
const shelves = [
  { label: '存储与系统', titles: ['存储技术','操作系统','软件与音频','数据安全','磁盘实验台'] },
  { label: '画面与性能', titles: ['显示技术','信号实验','性能调校','功耗与显存'] },
  { label: '网络与维修', titles: ['网络技术','网络现场','日常检修','硬件维修','系统与外设','软件隔离'] },
]
const scored = groups.flatMap(group => group.entries.filter(entry => !('disk' in entry)).map(entry => entry.name))

const winsKey = 'pc-world.workshop.v1'

function readWins(): string[] {
  try {
    const saved = JSON.parse(localStorage.getItem(winsKey) || '[]')
    return scored.flatMap(name => [name + '/0', name + '/1'])
      .filter(id => Array.isArray(saved) && saved.includes(id))
  } catch { return [] }
}

export default function Workshop() {
  const [group, setGroup] = useState(0)
  const [index, setIndex] = useState(0)
  const [hard, setHard] = useState(false)
  const [round, setRound] = useState(0)
  const [wins, setWins] = useState(readWins)
  const [temporary, setTemporary] = useState(false)
  const shelf = shelves.find(section => section.titles.includes(groups[group].title))!
  function switchGroup(next: number) {
    if (next >= 0 && group !== next) { setGroup(next); setIndex(0); setHard(false) }
  }
  const entries = groups[group].entries
  const entry = entries[index]
  const id = entry.name + '/' + Number(hard)
  const props = { hard, complete }
  const session = id + '/' + round
  function complete() {
    const next = [...new Set([...readWins(), ...wins, id])]
    setWins(next)
    try { localStorage.setItem(winsKey, JSON.stringify(next)); setTemporary(false) }
    catch { setTemporary(true) }
  }
  return <div className="rig">
    <nav className="rig-shelves" aria-label="实验目录">{shelves.map(section =>
      <button key={section.label} aria-pressed={section === shelf}
        onClick={() => { if (section !== shelf) switchGroup(groups.findIndex(g => g.title === section.titles[0])) }}>
        {section.label}
      </button>)}</nav>
    <nav className="rig-groups" aria-label="实验分区">{shelf.titles.map(title =>
      <button key={title} aria-pressed={groups[group].title === title}
        onClick={() => switchGroup(groups.findIndex(g => g.title === title))}>{title}</button>)}</nav>
    {'disk' in entry ? <DiskBench /> : <>
      <nav className="rig-benches" aria-label="选择实验台">{entries.map(({ name }, i) =>
        <button key={name} aria-pressed={i === index} onClick={() => {
          if (index !== i) { setIndex(i); setHard(false) }
        }}>{name} <small>{wins.filter(n => n.startsWith(name + '/')).length}/2</small></button>)}</nav>
      <div className="rig-bar">
        <strong>已点亮 {wins.length} / {scored.length * 2}</strong>
        <button aria-pressed={!hard} onClick={() => setHard(false)}>{wins.includes(entry.name + '/0') && '✓ '}基础委托</button>
        <button aria-pressed={hard} onClick={() => setHard(true)}>{wins.includes(entry.name + '/1') && '✓ '}条件突变</button>
        <button onClick={() => setRound(round + 1)}>↻ 重开</button>
      </div>
      {'repair' in entry ? <RepairBench key={session} bench={entry.repair} {...props} />
        : 'tuning' in entry ? <Tuning key={session} mission={entry.tuning} {...props} />
        : <Isolation key={session} lab={entry.lab} {...props} />}
      <footer>虚拟实验 · 教学数值不代表实际跑分 · 切换关卡会重置当前操作 · {temporary ? '本机无法保存，本次记录临时有效' : '点亮记录保存在本机'}</footer>
    </>}
  </div>
}

type Props = { hard: boolean, complete: () => void }

function Tuning({ mission, hard, complete }: Props & { mission: typeof missions[number] }) {
  const initial = mission.initial[Number(hard)]
  const [config, setConfig] = useState(initial)
  const [reference, setReference] = useState(initial)
  const [result, setResult] = useState('')
  const current = measure(mission, config, hard)
  const before = measure(mission, reference, hard)
  const changed = config.filter((n, i) => n !== reference[i]).length
  function submit() {
    if (!current.passed) return setResult('仍有橙色指标超出要求。先检查是哪一项。')
    if (before.passed || changed !== 1) return setResult('已达标。请保留一个未达标的对照，再只改变一项，证明它带来了改善。')
    complete()
    setResult('✓ 交付成功。你用单变量对照证明了这项调整有效。')
  }
  return <>
    <h2>{mission.brief[Number(hard)]}</h2>
    <div className="rig-columns">
      <div>
        {mission.controls.map(([label, ...choices], i) => <fieldset key={label}>
          <legend>{label}</legend>
          {choices.map((choice, n) => <button key={choice} aria-pressed={config[i] === n}
            onClick={() => {setConfig(config.map((value, k) => k === i ? n : value)); setResult('')}}>{choice}</button>)}
        </fieldset>)}
      </div>
      <div>
        {current.frames && before.frames && <FrameStrip frames={current.frames} baseline={before.frames} />}
        {mission.scope && <SignalScope mission={mission} values={current.meters.map(m => m[1])} position={config[0]}
          pick={n => {setConfig([n, ...config.slice(1)]); setResult('')}} />}
        <h3>实时读数　/　白线为对照</h3>
        {current.meters.map(([name, value, scale, unit, ok], i) =>
          <div className="rig-meter" key={name} data-ok={ok}>
            <div>{ok ? '✓' : '△'} {name}<span>{before.meters[i][1]} → <b>{value} {unit}</b></span></div>
            <div className="rig-rail"><i style={{width: Math.min(100, value / scale * 100) + '%'}} />
              <em style={{left: Math.min(99.5, before.meters[i][1] / scale * 100) + '%'}} /></div>
          </div>)}
        <p>{current.reason}</p>
      </div>
    </div>
    <p>对照组　{reference.map((v, i) => mission.controls[i][v + 1]).join(' · ')}　/　已改 {changed} 项</p>
    <div className="rig-bar">
      <button disabled={current.passed} onClick={() => { setReference(config); setResult('已记录。现在只改一项，让所有指标达标。') }}>记录未达标对照</button>
      <button onClick={() => {setConfig(reference); setResult('')}}>还原对照</button>
      <button onClick={submit}>复测交付 →</button>
    </div>
    <p role="status">{result || '先调到接近目标，记录未达标对照，再只改一项使所有指标达标。'}</p>
  </>
}

function Isolation({ lab, hard, complete }: Props & { lab: typeof isolation[number] }) {
  const [targets] = useState(() => suspects(Math.floor(Math.random() * 24), hard))
  const [enabled, setEnabled] = useState(255)
  const [history, setHistory] = useState<number[]>([255])
  const [message, setMessage] = useState('')
  const [done, setDone] = useState(false)
  const [marked, setMarked] = useState<number[]>([])
  const describe = (mask: number) => lab.items.filter((_, i) => !(mask & (1 << i))).join('、') || '无'
  function deliver() {
    if (marked.length !== targets.length || !targets.every(t => marked.includes(t))) {
      setMessage('定位还不准确。对比正常和异常的记录，找出触发故障的组合。')
      return
    }
    if (!targets.every(t => history.includes(255 ^ (1 << t)))) {
      setMessage('缺少证据。对每个嫌疑项分别只停它一个，保持其余全部启用，再执行复测。')
      return
    }
    if (enabled !== history[0] || !targets.some(t => enabled === (255 ^ (1 << t)))) {
      setMessage('交付前只停用一个冲突项，恢复其他功能并再次复测。')
      return
    }
    setDone(true)
    complete()
  }
  function toggle(mask: number) { setEnabled(mask); setDone(false); setMessage('') }
  return <>
    <h2>{lab.task}　/　{hard ? '两项同时启用才会故障' : '找出一个异常项'}</h2>
    <p>先分组排查，再分别只停用一个嫌疑项复测。最后只保留一个停用项。点历史记录可还原配置。</p>
    <div className="rig-columns">
      <div>
        <div className="rig-bar"><button onClick={() => toggle(255)}>全部恢复</button>
          <button onClick={() => toggle(240)}>停前四项</button><button onClick={() => toggle(15)}>停后四项</button></div>
        <div className="rig-apps">{lab.items.map((name, i) => {
          const active = !!(enabled & (1 << i))
          return <div key={name}><button aria-pressed={active} onClick={() => toggle(enabled ^ (1 << i))}>{active ? '● 开' : '○ 关'}　{name}</button>
            <label><input type="checkbox" checked={marked.includes(i)}
              onChange={() => {setDone(false);setMarked(marked.includes(i) ? marked.filter(n => n !== i) : [...marked,i]);setMessage('')}}/>嫌疑</label></div>
        })}</div>
      </div>
      <div>
        <div className="rig-bar"><button onClick={() => {setHistory([enabled, ...history.filter(mask => mask !== enabled)]);setMessage('')}}>{lab.action} →</button>
          <button onClick={deliver}>提交定位</button></div>
        <p role="status">{done ? '✓ 已破案 · ' + targets.map(t => lab.items[t]).join(' + ') + '。' + lab.why :
          message || (enabled !== history[0] ? '设置已变更，请复测。' : reproduce(enabled, targets) ? lab.bad : lab.good)}</p>
        <h3>已记录 {history.length} 种配置</h3>
        <div className="rig-log">{history.map(mask =>
          <button key={mask} onClick={() => toggle(mask)}>
            {reproduce(mask, targets) ? '△ 异常' : '✓ 正常'}　停用项 · {describe(mask)}
          </button>)}</div>
      </div>
    </div>
  </>
}
