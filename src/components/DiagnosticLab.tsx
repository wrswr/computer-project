import { useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { incidents, type Incident } from '../content/diagnostic-lab'
import Workshop from './Workshop'
import './DiagnosticLab.css'

const recordKey = 'pc-world.diagnostics.v1'
const total = incidents.reduce((count, item) => count + item.faults.length, 0)

function records(): Record<string, number> {
  try {
    const saved = JSON.parse(localStorage.getItem(recordKey) || '{}')
    return Object.fromEntries(incidents.flatMap(item => item.faults)
      .filter(f => Number.isInteger(saved?.[f.id]) && saved[f.id] > 0 && saved[f.id] <= 100)
      .map(f => [f.id, saved[f.id]]))
  } catch { return {} }
}

function shuffled<T>(input: readonly T[]) {
  const list = [...input]
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[list[i], list[j]] = [list[j], list[i]]
  }
  return list
}

function deal(item: Incident, scores: Record<string, number>, last?: string) {
  const candidates = shuffled(item.faults.filter(f => f.id !== last))
  const fault = candidates.find(f => !scores[f.id]) ?? candidates[0]
  return {
    item, fault, choices: shuffled(item.faults), checks: shuffled([1, 2, 3]),
    followUps: shuffled([item.nextCheck, item.distraction]), tests: shuffled([item.verify, item.decoy]),
  }
}

export default function DiagnosticLab() {
  const [bench, setBench] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const [scores, setScores] = useState(records)
  const [round, setRound] = useState(() => deal(incidents[0], scores))
  const [seen, setSeen] = useState<number[]>([])
  const [pin, setPin] = useState<number>()
  const [errors, setErrors] = useState(0)
  const [phase, setPhase] = useState<'inspect' | 'verify' | 'transfer' | 'done'>('inspect')
  const [notice, setNotice] = useState('')
  const { item, fault } = round
  const count = Object.keys(scores).length
  const score = Math.max(10, 100 - errors * 15)
  const inspect = phase === 'inspect'

  function start(next: Incident) {
    setRound(deal(next, scores, fault.id))
    setSeen([])
    setPin(undefined)
    setPhase('inspect')
    setNotice('')
    setErrors(0)
    dialog.current?.scrollTo(0, 0)
  }

  function mistake(message: string) {
    setNotice(message)
    setErrors(n => n + 1)
  }

  function propose(choice: Incident['faults'][number]) {
    if (pin !== fault.key) {
      mistake('标记的读数没有定位到故障环节。寻找能解释异常的对照结果，再点它标记。')
    } else if (choice.id !== fault.id) {
      mistake('证据找对了，但这个操作没有改变证据指向的环节。请保留原配置，重新判断。')
    } else {
      setPhase('verify')
      setNotice('')
    }
  }

  function verify(test: string) {
    if (test !== item.verify) {
      mistake('这项检查可能在故障发生时也通过。请重现用户原来的任务。')
      return
    }
    setNotice('')
    setPhase('transfer')
  }

  function transfer(check: string) {
    if (check !== item.nextCheck) {
      mistake('新条件改变了故障范围。这项操作能区分剩下的可能性吗？')
      return
    }
    const next = { ...scores, [fault.id]: Math.max(score, scores[fault.id] || 0) }
    setScores(next)
    setNotice('')
    try { localStorage.setItem(recordKey, JSON.stringify(next)) }
    catch { setNotice('当前浏览器无法保存，成绩仅在本次门诊有效。') }
    setPhase('done')
  }

  const nextItem = nextIncident(item, scores)
  return <>
    <button className="dx-open" type="button" onClick={() => dialog.current?.showModal()}>
      盲诊 · 实验台 <span>{count} / {total} ›</span>
    </button>
    {createPortal(<dialog ref={dialog} className="dx-lab" aria-label="电脑门诊盲诊现场">
      <header><strong>PC WORLD　/　{bench ? '实操工坊' : '盲诊现场'}</strong><span>已破案 {count} / {total}</span>
        <button type="button" onClick={() => dialog.current?.close()}>返回门诊 ×</button>
      </header>
      <nav aria-label="切换报障场景">
        <button aria-pressed={bench} onClick={() => setBench(!bench)}>{bench ? '← 返回盲诊' : '进入实验台 →'}</button>
        {!bench && incidents.map(scene => <button key={scene.id} aria-pressed={!bench && scene === item}
          onClick={() => { setBench(false); if (scene !== item) start(scene) }}>
          {scene.title} <small>{scene.faults.filter(f => scores[f.id]).length}/3</small>
        </button>)}
      </nav>
      {bench ? <Workshop /> : <>
      <h2 id="dx-title">{item.call}</h2>
      <div className="dx-grid">
        <section>
          <h3>01　现场取证　/　{seen.length} 项检查</h3>
          <p>先做范围对照，再点选专项检查。标记最能解释故障的一条。</p>
          {[0, ...round.checks].map(i => {
            const read = seen.includes(i)
            return <button className="dx-signal" key={i} disabled={!inspect || (i === 0 && read)}
              aria-pressed={i ? pin === i : undefined}
              onClick={() => {
                if (!read) setSeen([...seen, i])
                if (i) setPin(i)
                setNotice('')
              }}>
              <b>{!i ? '◎ 对照' : pin === i ? '◆ 已标记' : read ? '◇ 标记' : '+ 检查'}</b>
              {item.probes[i]}
              {read && <span>{fault.readings[i]}</span>}
            </button>
          })}
        </section>
        <section aria-live="polite">
          <h3>{inspect ? '02　提交处置' : phase === 'verify' ? '03　复测交付' : phase === 'transfer' ? '04　临场变招' : '结案报告'}　/　{score} 分</h3>
          {inspect ? <>
            <p>{!seen.includes(0) ? '缺少范围对照。' : !pin ? '还需要一条关键读数。' : '依据标记的读数选择最合适的操作。'}</p>
            {round.choices.map(choice => <button key={choice.id} disabled={!pin || !seen.includes(0)}
              onClick={() => propose(choice)}>{choice.fix}</button>)}
          </> : <>
            <strong>{fault.fix}</strong><p>{fault.why}</p>
            {phase === 'verify' ? <>
              <h3>怎样证明用户的问题已经解决？</h3>
              {round.tests.map(test => <button key={test} onClick={() => verify(test)}>{test}</button>)}
            </> : <>
              <p className="dx-result">✓ {fault.result}</p>
              <h3>{item.twist}</h3>
              {phase === 'transfer' ? round.followUps.map(check =>
                <button key={check} onClick={() => transfer(check)}>{check}</button>
              ) : <>
              <p>{item.transfer}</p>
              <button onClick={() => start(item)}>同症换因 ↻</button>
              <button onClick={() => start(nextItem)}>下一现场 · {nextItem.title} →</button>
              </>}
            </>}
          </>}
          {notice && <p className="dx-alert">{notice}</p>}
        </section>
      </div>
      <footer>模拟训练 · 不操作真实设备 · 换场重开本局 · 仅本机记录最佳分 · 检查不扣分，误判 −15，最低 10 分</footer>
      </>}
    </dialog>, document.body)}
  </>
}

function nextIncident(current: Incident, scores: Record<string, number>) {
  const offset = incidents.indexOf(current) + 1
  const others = [...incidents.slice(offset), ...incidents.slice(0, offset - 1)]
  return others.find(scene => scene.faults.some(f => !scores[f.id])) ?? others[0]
}
