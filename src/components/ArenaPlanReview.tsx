import type { PrecisionRunAction } from '../game/precision-challenge';

type Plan = {
  prediction: string;
  actions: PrecisionRunAction[];
  result: { score: number; passed: boolean; missingEvidence: string[]; finalSignals: string[] };
};

type Props = {
  previous: Plan;
  current?: Plan;
  rootLabel: string;
  labelAction: (command: PrecisionRunAction['command']) => string;
  labelEvidence: (id: string) => string;
  labelSignal: (id: string) => string;
};

function signed(value: number) {
  return value > 0 ? `+${value}` : String(value);
}

function commandKey(action: PrecisionRunAction) {
  const command = action.command;
  if (command.type === 'inspect' || command.type === 'repair-component') return `${command.type}:${command.component}`;
  if (command.type === 'set-variable') return `${command.type}:${command.variable}:${command.value}`;
  return command.type;
}

export function ArenaPlanReview({ previous, current, rootLabel, labelAction, labelEvidence, labelSignal }: Props) {
  const rows = current ? Array.from({ length: Math.max(previous.actions.length, current.actions.length) }, (_, index) => ({
    index,
    a: previous.actions[index],
    b: current.actions[index],
  })) : [];
  const firstDifference = rows.find((row) => !row.a || !row.b || commandKey(row.a) !== commandKey(row.b));
  const timingDifference = rows.some((row) => row.a && row.b && row.a.atTick !== row.b.atTick);
  const differenceText = firstDifference
    ? `第 ${firstDifference.index + 1} 步开始不同 · A ${firstDifference.a ? labelAction(firstDifference.a.command) : '已结束'} / B ${firstDifference.b ? labelAction(firstDifference.b.command) : '已结束'}`
    : timingDifference ? '行动指令相同，执行时点不同。' : '行动指令与执行时点一致。';
  const advice = current ? [
    ...(current.prediction !== rootLabel ? [`首判与根因不一致。下次先结合现场信号判断 ${rootLabel}。`] : []),
    ...(current.result.missingEvidence.length ? [`首次维修前补齐扫描：${current.result.missingEvidence.map(labelEvidence).join('、')}。`] : []),
    ...(current.result.finalSignals.length ? [`仍有信号：${current.result.finalSignals.map(labelSignal).join('、')}。结合复测判断下一步。`] : []),
    ...(!current.result.passed && current.prediction === rootLabel && !current.result.missingEvidence.length && !current.result.finalSignals.length
      ? ['本局仍未通过。查看通关条件复盘，确认复测目标是否达成。'] : []),
  ] : [];

  return <section className="arena-debrief arena-plan-review" aria-label={current ? '同题方案战术复盘' : '方案 A 记录'}>
    <b>{current ? '同题方案 · 战术复盘' : '同题双方案 · 方案 A 已保留'}</b>
    {!current ? <>
      <span>保持相同战区、目标和种子，尝试改变取证或维修顺序。</span>
      <small>首判 {previous.prediction} · {previous.result.score} 分 · {previous.actions.length} 次行动</small>
      <details><summary>查看方案 A 行动记录</summary>
        <div className="arena-action-list">{previous.actions.length ? previous.actions.map((action, index) =>
          <span key={index}>{String(index + 1).padStart(2, '0')} · {labelAction(action.command)}</span>
        ) : <span>没有行动记录</span>}</div>
      </details>
    </> : <>
      <div className="arena-result-checklist">
        {[previous, current].map((plan, index) => <div key={index} className={`arena-result-check ${plan.result.passed ? 'arena-result-check-pass' : 'arena-result-check-fail'}`}>
          <i aria-hidden="true">{plan.result.passed ? '✓' : '×'}</i>
          <span><strong>方案 {index === 0 ? 'A' : 'B'} · {plan.result.passed ? '通过' : '未通过'}</strong>
            {plan.result.score} 分 · {plan.actions.length} 次行动 · 首判 {plan.prediction}</span>
        </div>)}
      </div>
      <strong>分差 {signed(current.result.score - previous.result.score)} · 行动差 {signed(current.actions.length - previous.actions.length)}（B − A）</strong>
      <span>{differenceText}</span>
      <details><summary>逐步对照行动</summary>
        <div className="arena-result-checklist">{rows.length ? rows.map(({ index, a, b }) =>
          <div className="arena-result-check" key={index}>
            <span><strong>第 {index + 1} 步</strong>A · {a ? labelAction(a.command) : '—'}{a ? ` · 时刻 ${a.atTick}` : ''}</span>
            <span>B · {b ? labelAction(b.command) : '—'}{b ? ` · 时刻 ${b.atTick}` : ''}</span>
          </div>
        ) : <small>两案均无行动记录。</small>}</div>
      </details>
      <b>下一局建议</b>
      {advice.length ? advice.map((item) => <span key={item}>{item}</span>) :
        <span>本局未发现首判、必取证据或残留信号问题。可对照行动次数，尝试精简步骤。</span>}
      <small>差值描述两局结果。单凭分差无法确定某一步对成绩的独立影响。</small>
    </>}
  </section>;
}
