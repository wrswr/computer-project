import { useState } from 'react';
import { advanceSimulation, applySimulationCommand, type SimulationComponentId } from '../simulation/engine';
import { createTransferMachine, getAdventureTransfer, readTransferEvidence } from '../game/adventure-transfer-practice';
import type { AdventureWorld } from '../game/adventure-story';
import './AdventureTransferPractice.css';

type Props = { world: AdventureWorld; names: Record<SimulationComponentId, string> };

export function AdventureTransferPractice({ world, names }: Props) {
  const exercise = getAdventureTransfer(world);
  if (!exercise) return null;
  return <TransferStation key={world} exercise={exercise} names={names} />;
}

function TransferStation({ exercise, names }: {
  exercise: NonNullable<ReturnType<typeof getAdventureTransfer>>;
  names: Record<SimulationComponentId, string>;
}) {
  const [machine, setMachine] = useState(() => createTransferMachine(exercise));
  const [scanned, setScanned] = useState<SimulationComponentId[]>([]);
  const [choice, setChoice] = useState<SimulationComponentId | null>(null);
  const [stage, setStage] = useState<'scout' | 'diagnosed' | 'retested'>('scout');
  const [feedback, setFeedback] = useState('');
  const [showObservedComparison, setShowObservedComparison] = useState(false);
  const [comparison, setComparison] = useState<Array<{ component: SimulationComponentId; before: string; after: string }>>([]);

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

  return <details className="adventure-transfer-practice">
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
      {stage === 'scout' && showObservedComparison && <section className="adventure-transfer-misdirection" aria-label="已扫描证据对照">
        <h3>本轮已扫描 · 对照后重试</h3>
        <ul>{scanned.map(component => <li key={component}><strong>{names[component]}</strong><span>{readTransferEvidence(component, machine)}</span></li>)}</ul>
      </section>}
      {feedback && <p className="adventure-transfer-feedback" role="status">{feedback}</p>}
    </div>
  </details>;
}
