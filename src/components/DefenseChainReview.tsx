import { defenseLaneLabels, defenseLanes, type DefenseLane, type DefenseOutcome, type DefenseWave } from '../simulation/tower-defense';
import './DefenseChainReview.css';

type Transfer = { from: DefenseLane; to: DefenseLane; direction: 'increase' | 'decrease' };

const transfers: Record<string, Transfer[]> = {
  'memory-surge': [{ from: 'memory', to: 'storage', direction: 'increase' }],
  'storage-queue': [{ from: 'memory', to: 'storage', direction: 'decrease' }],
  'render-rush': [{ from: 'cpu', to: 'gpu', direction: 'increase' }],
  'thermal-front': [{ from: 'cooling', to: 'cpu', direction: 'increase' }],
  'power-spike': [{ from: 'psu', to: 'cpu', direction: 'increase' }, { from: 'psu', to: 'gpu', direction: 'increase' }],
};

export function defaultDefenseReviewLane(outcome: DefenseOutcome): DefenseLane {
  return defenseLanes.find(lane => (outcome.residual[lane] ?? 0) > 0) ?? defenseLanes.find(lane => outcome.loads[lane] > 0) ?? 'memory';
}

export function DefenseChainReview({ outcome, wave, waveNumber, selected, onSelect }: { outcome: DefenseOutcome; wave: DefenseWave; waveNumber: number; selected: DefenseLane; onSelect: (lane: DefenseLane) => void }) {
  const lanes = defenseLanes.map(lane => {
    const slot = outcome.nodes.findIndex(node => node?.lane === lane);
    const node = slot < 0 ? null : outcome.nodes[slot];
    // Presentation of the fixed level capacities used by resolveTowerDefenseWave.
    const capacity = node ? (node.level === 2 ? 5 : 3) : 0;
    return { lane, slot, node, capacity, load: outcome.loads[lane], residual: outcome.residual[lane] ?? 0, base: wave.loads[lane] ?? 0 };
  });
  const current = lanes.find(item => item.lane === selected)!;
  const observedTransfers = (transfers[outcome.waveId] ?? []).filter(edge => {
    const target = lanes.find(item => item.lane === edge.to)!;
    return edge.direction === 'increase' ? target.load > target.base : target.load < target.base;
  });
  const related = observedTransfers.filter(edge => edge.from === selected || edge.to === selected);

  return <section className="defense-chain-review" aria-label={`第 ${waveNumber} 波六链路复盘`}>
    <header><strong>六链路交锋图</strong><span>第 {waveNumber} 波 · 损伤 {outcome.damage}</span></header>
    <p>点选链路，查看本波负载经过机位防护后留下的压力与损伤。</p>
    <div className="defense-chain-review__lanes" role="group" aria-label="选择复盘链路">
      {lanes.map(item => <button type="button" key={item.lane} aria-pressed={selected === item.lane} data-leak={item.residual > 0} onClick={() => onSelect(item.lane)}>
        <strong>{defenseLaneLabels[item.lane]}</strong>
        <span>负载 {item.load} → 防护 {item.capacity} → 残余 {item.residual}</span>
      </button>)}
    </div>
    <div className="defense-chain-review__detail" aria-live="polite">
      <strong>{defenseLaneLabels[selected]} · 链路分析</strong>
      <p>基础负载 {current.base}，结算负载 {current.load}。{current.node ? `机位 ${current.slot + 1} · 等级 ${current.node.level}，防护容量 ${current.capacity}。` : '未部署对应节点，防护容量为 0。'}</p>
      <p>{current.residual > 0 ? `残余 ${current.residual} 点，按每点 7 损伤计入本波核心损伤。` : '本链路无残余，不产生漏防损伤。'}</p>
      {related.map(edge => <p key={`${edge.from}-${edge.to}`}>{defenseLaneLabels[edge.from]} → {defenseLaneLabels[edge.to]} · {edge.direction === 'increase' ? '传导增加' : '缓冲减少'} {Math.abs((lanes.find(item => item.lane === edge.to)?.load ?? 0) - (lanes.find(item => item.lane === edge.to)?.base ?? 0))} 点负载。</p>)}
    </div>
    {observedTransfers.length > 0 && <div className="defense-chain-review__links" aria-label="本波实际传导">
      {observedTransfers.map(edge => <span key={`${edge.from}-${edge.to}`}>{defenseLaneLabels[edge.from]} → {defenseLaneLabels[edge.to]} · {edge.direction === 'increase' ? '增压' : '缓冲'}</span>)}
    </div>}
  </section>;
}
