import { useEffect, useRef, useState } from 'react';
import { advanceSimulation, applySimulationCommand, type SimulationComponentId } from '../simulation/engine';
import { createTransferMachine, getAdventureTransfer, readTransferEvidence } from '../game/adventure-transfer-practice';
import { cancelTransferPracticeReminder, readTransferPracticeReminder, scheduleTransferPracticeReminder, type TransferPracticeReminder } from '../game/adventure-transfer-reminders';
import type { AdventureWorld } from '../game/adventure-story';
import './AdventureTransferPractice.css';

type Props = { world: AdventureWorld; names: Record<SimulationComponentId, string>; openOnArrival?: boolean; focusOnArrival?: boolean };

export function AdventureTransferPractice({ world, names, openOnArrival = false, focusOnArrival = false }: Props) {
  const exercise = getAdventureTransfer(world);
  if (!exercise) return null;
  return <TransferStation key={world} exercise={exercise} names={names} openOnArrival={openOnArrival} focusOnArrival={focusOnArrival} />;
}

function TransferStation({ exercise, names, openOnArrival = false, focusOnArrival = false }: {
  exercise: NonNullable<ReturnType<typeof getAdventureTransfer>>;
  names: Record<SimulationComponentId, string>;
  openOnArrival?: boolean;
  focusOnArrival?: boolean;
}) {
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const [machine, setMachine] = useState(() => createTransferMachine(exercise));
  const [reminder, setReminder] = useState<TransferPracticeReminder | null>(() => readTransferPracticeReminder(exercise.cause).reminder);
  const [reminderStorageAvailable, setReminderStorageAvailable] = useState(() => readTransferPracticeReminder(exercise.cause).available);
  const [clock, setClock] = useState(() => Date.now());
  const [reminderMessage, setReminderMessage] = useState('');
  const [scanned, setScanned] = useState<SimulationComponentId[]>([]);
  const [choice, setChoice] = useState<SimulationComponentId | null>(null);
  const [stage, setStage] = useState<'scout' | 'diagnosed' | 'retested'>('scout');
  const [feedback, setFeedback] = useState('');
  const [showObservedComparison, setShowObservedComparison] = useState(false);
  const [comparison, setComparison] = useState<Array<{ component: SimulationComponentId; before: string; after: string }>>([]);

  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (focusOnArrival) detailsRef.current?.querySelector('summary')?.focus();
  }, [focusOnArrival]);

  function scan(component: SimulationComponentId) {
    if (stage !== 'scout' || scanned.includes(component)) return;
    const result = applySimulationCommand(advanceSimulation(machine, 1), { type: 'inspect', component });
    if (!result.accepted) { setFeedback(result.reason ?? '扫描未完成，请重试。'); return; }
    setMachine(result.state);
    setScanned(current => [...current, component]);
    setShowObservedComparison(false);
    setFeedback('读数已回传。继续对照另一条链路。');
  }
  function diagnose() {
    if (!choice || scanned.length < 2 || !scanned.includes(choice)) return;
    if (choice !== exercise.cause) {
      const otherObserved = scanned.filter(component => component !== choice);
      const comparisonPrompt = otherObserved.length
        ? `再把「${names[choice]}」和「${names[otherObserved[0]]}」的已扫描读数放在一起，判断哪个信号能解释另一个的变化。`
        : '再扫描一条相关链路，比较它与当前读数的先后和依赖关系。';
      setFeedback(`当前证据还不足以支持「${names[choice]}」作为起因。${comparisonPrompt}只引用本轮已扫描结果，尚未扫描的项目不会提前揭示。`);
      setComparison([]);
      setShowObservedComparison(true);
      return;
    }
    setComparison([]);
    setShowObservedComparison(false);
    setStage('diagnosed');
    setFeedback('判断获得证据支持。执行教学修复并保持原工况复测。');
  }
  function retest() {
    const before = advanceSimulation(machine, 10);
    const after = advanceSimulation(exercise.recover(machine), 10);
    setComparison(scanned.map(component => ({
      component, before: readTransferEvidence(component, before), after: readTransferEvidence(component, after),
    })));
    setStage('retested');
    setFeedback('同工况复测完成，查看各条证据的变化。');
  }
  function reset() {
    setMachine(createTransferMachine(exercise));
    setScanned([]); setChoice(null); setStage('scout'); setComparison([]); setFeedback(''); setShowObservedComparison(false);
  }

  function scheduleReview() {
    const result = scheduleTransferPracticeReminder(exercise.cause);
    setReminder(result.reminder);
    setReminderStorageAvailable(result.available);
    setReminderMessage(result.available ? '已安排本机复习提醒。它只会在本游戏中显示，不会发送系统通知。' : '本机存储不可用，提醒仅保留在当前页面；离开或刷新后可能丢失。');
  }

  function cancelReview() {
    const removed = cancelTransferPracticeReminder(exercise.cause);
    setReminder(null);
    setReminderStorageAvailable(removed);
    setReminderMessage(removed ? '本机复习提醒已取消。' : '当前页面已取消提醒，但本机存储不可用，刷新后旧记录可能再次出现。');
  }

  function practiceNow() {
    const reminderCleared = reminder ? cancelTransferPracticeReminder(exercise.cause) : true;
    setReminder(null);
    setReminderStorageAvailable(reminderCleared);
    setMachine(createTransferMachine(exercise));
    setScanned([]); setChoice(null); setStage('scout'); setComparison([]); setFeedback('已开始立即复练。'); setShowObservedComparison(false);
    setReminderMessage(reminderCleared ? '已开始立即复练。' : '已开始立即复练；本机存储不可用，旧提醒记录可能在刷新后再次出现。');
  }

  const reminderIsDue = reminder !== null && reminder.dueAt <= clock;
  const reminderDate = reminder ? new Date(reminder.dueAt).toLocaleString('zh-CN', { dateStyle: 'medium', timeStyle: 'short' }) : '';

  return <details ref={detailsRef} className="adventure-transfer-practice" open={openOnArrival}>
    <summary>选做 · 陌生配置出击演练</summary>
    <p>独立教学机使用固定配置与负载。演练不影响战役进度、评级或排行榜。</p>
    <div className="adventure-transfer-station">
      <header><span>远征训练频道</span><strong>{exercise.symptom}</strong></header>
      <div className="adventure-transfer-scans" role="group" aria-label="选择扫描链路">
        {exercise.candidates.map(component => <div key={component}>
          <button type="button" disabled={stage !== 'scout' || scanned.includes(component)}
            onClick={() => scan(component)}>{scanned.includes(component) ? '✓ 已扫描' : '扫描'} · {names[component]}</button>
          {scanned.includes(component) && <p>{readTransferEvidence(component, machine)}</p>}
        </div>)}
      </div>
      {stage === 'scout' && <div className="adventure-transfer-judgment">
        <h3>锁定原因</h3>
        <p>至少扫描两条链路，再从已扫描项目中选择判断。</p>
        <div role="group" aria-label="选择判断">
          {scanned.map(component => <button type="button" key={component} aria-pressed={choice === component}
            onClick={() => { setChoice(component); setFeedback(''); setShowObservedComparison(false); }}>{names[component]}</button>)}
        </div>
        <button type="button" className="secondary-button" disabled={scanned.length < 2 || !choice} onClick={diagnose}>提交判断 →</button>
      </div>}
      {stage === 'diagnosed' && <button type="button" className="secondary-button" onClick={retest}>执行教学修复并复测 →</button>}
      {stage === 'retested' && <section className="adventure-transfer-comparison" aria-label="因果对照">
        <h3>因果对照 · 同负载</h3>
        <p>{exercise.explanation}</p>
        <dl>{comparison.map(item => <div key={item.component}>
          <dt>{names[item.component]}</dt><dd>修复前 · {item.before}</dd><dd>复测后 · {item.after}</dd>
        </div>)}</dl>
        <button type="button" onClick={reset}>重新演练</button>
      </section>}
      {(stage === 'retested' || reminder !== null) && <section className="adventure-transfer-reminder" aria-label="本机复习提醒">
        <h3>延迟复练 · 本机提醒</h3>
        {reminder ? <p role="status">{reminderIsDue ? '复练已到期' : `计划复练时间 ${reminderDate}`} · {reminderStorageAvailable ? '仅本机保存' : '当前页面临时保留'}</p>
          : <p>可安排 7 天后回来复练，也可以现在再做一遍。</p>}
        <div className="adventure-transfer-reminder-actions">
          {stage === 'retested' && !reminder && <button type="button" onClick={scheduleReview}>安排 7 天后复练</button>}
          <button type="button" className={reminderIsDue ? 'secondary-button' : ''} onClick={practiceNow}>立即复练</button>
          {reminder && <button type="button" className="adventure-transfer-reminder-cancel" onClick={cancelReview}>取消提醒</button>}
        </div>
        <small>提醒只在打开本游戏时显示，不会发送系统通知，也不代表已测得学习效果。到期后本练习可从对应战区重新打开。</small>
        {reminderMessage && <p className="adventure-transfer-reminder-message" role="status">{reminderMessage}</p>}
      </section>}
      {stage === 'scout' && showObservedComparison && <section className="adventure-transfer-misdirection" aria-label="已扫描证据对照">
        <h3>本轮已扫描 · 对照后重试</h3>
        <ul>{scanned.map(component => <li key={component}><strong>{names[component]}</strong><span>{readTransferEvidence(component, machine)}</span></li>)}</ul>
      </section>}
      {feedback && <p className="adventure-transfer-feedback" role="status">{feedback}</p>}
    </div>
  </details>;
}
