import { defenseLaneLabels, defenseLanes, type DefenseOutcome, type DefenseWave } from '../simulation/tower-defense';
import './DefenseRematchComparison.css';

function maximumLeak(outcomes: readonly DefenseOutcome[]) {
  if (outcomes.length === 0) return undefined;
  return outcomes.reduce((worst, outcome) => outcome.damage > worst.damage ? outcome : worst, outcomes[0]);
}

export function DefenseRematchComparison({ previous, current, rulesComparable, defenseWaves, previousWaves }: {
  previous: readonly DefenseOutcome[];
  current: readonly DefenseOutcome[];
  rulesComparable: boolean;
  defenseWaves: readonly DefenseWave[];
  previousWaves: readonly DefenseWave[];
}) {
  const oldWorst = maximumLeak(previous);
  const newWorst = maximumLeak(current);
  if (!oldWorst || !newWorst) return <p className="defense-rematch-review-note">上一局或本局缺少波次结算数据，无法比较漏防。</p>;
  const sameWave = rulesComparable && oldWorst.waveId === newWorst.waveId;
  const oldWave = previousWaves.find(wave => wave.id === oldWorst.waveId);
  const newWave = defenseWaves.find(wave => wave.id === newWorst.waveId);
  const laneAdvice = sameWave
    ? defenseLanes
      .map(lane => ({ lane, slot: newWorst.nodes.findIndex(node => node?.lane === lane), oldResidual: oldWorst.residual[lane] ?? 0, newResidual: newWorst.residual[lane] ?? 0 }))
      .filter(item => item.newResidual > 0)
      .sort((a, b) => (b.newResidual - b.oldResidual) - (a.newResidual - a.oldResidual) || b.newResidual - a.newResidual)[0]
    : undefined;

  return <section className="defense-rematch-review" aria-label="复仇最大漏防对照">
    <h3>最大漏防 · 上一局与本局</h3>
    {!rulesComparable ? <p className="defense-rematch-review-note">规则版本或内容版本不同，两局不作数值对照。上一局最大漏防为第 {oldWave?.name ?? oldWorst.waveId} 波，损伤 {oldWorst.damage}；本局最大漏防为第 {newWave?.name ?? newWorst.waveId} 波，损伤 {newWorst.damage}。</p>
      : !sameWave ? <p className="defense-rematch-review-note">两局最大漏防发生在不同波次，不能把机位和残余当作同波差值。上一局第 {oldWave?.name ?? oldWorst.waveId} 波损伤 {oldWorst.damage}；本局第 {newWave?.name ?? newWorst.waveId} 波损伤 {newWorst.damage}。</p>
        : <>
          <p>同规则、同战区、同一最大漏防波次 · 第 {newWave ? defenseWaves.indexOf(newWave) + 1 : '?'} 波「{newWave?.name ?? newWorst.waveId}」 · 损伤 {oldWorst.damage} → {newWorst.damage}（{newWorst.damage - oldWorst.damage > 0 ? '+' : ''}{newWorst.damage - oldWorst.damage}）</p>
          <div className="defense-rematch-review-table" role="table" aria-label="同波机位链路残余比较">
            <div role="row" className="defense-rematch-review-row defense-rematch-review-head"><span role="columnheader">链路</span><span role="columnheader">上一局机位 / 残余</span><span role="columnheader">本局机位 / 残余</span><span role="columnheader">残余变化</span></div>
            {defenseLanes.map(lane => {
              const oldSlot = oldWorst.nodes.findIndex(node => node?.lane === lane);
              const newSlot = newWorst.nodes.findIndex(node => node?.lane === lane);
              const oldResidual = oldWorst.residual[lane] ?? 0;
              const newResidual = newWorst.residual[lane] ?? 0;
              return <div role="row" className="defense-rematch-review-row" key={lane}>
                <span role="cell">{defenseLaneLabels[lane]}</span>
                <span role="cell">{oldSlot < 0 ? '未部署' : `机位 ${oldSlot + 1}`} · {oldResidual}</span>
                <span role="cell">{newSlot < 0 ? '未部署' : `机位 ${newSlot + 1}`} · {newResidual}</span>
                <span role="cell">{newResidual - oldResidual > 0 ? '+' : ''}{newResidual - oldResidual}</span>
              </div>;
            })}
          </div>
          <p className="defense-rematch-review-advice">{laneAdvice
            ? `下一局可先复查${defenseLaneLabels[laneAdvice.lane]}链路${laneAdvice.slot < 0 ? '的机位覆盖' : `（当前机位 ${laneAdvice.slot + 1}）`}：本波残余 ${laneAdvice.oldResidual} → ${laneAdvice.newResidual}。这是依据两局结算数据的检查方向，不是自动给出的最优改装。`
            : '该波各链路本局均无残余。下一局可优先检查上局残余较高的链路和部署位置。'}</p>
        </>}
  </section>;
}
