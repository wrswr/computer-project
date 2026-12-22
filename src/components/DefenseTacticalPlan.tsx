import { useEffect, useRef } from 'react';
import { defenseLaneLabels, defenseLanes, type DefenseLane, type DefenseNode, type DefenseWave } from '../simulation/tower-defense';
import './DefenseTacticalPlan.css';

export type DefensePlanAction =
  | { type: 'deploy' | 'replace'; lane: DefenseLane }
  | { type: 'upgrade' };

const roles: Record<DefenseLane, string> = {
  memory: '承接工作集，缓解换页压力',
  storage: '处理读写请求，承接存储队列',
  cpu: '处理计算与图形指令提交',
  gpu: '承接图形渲染负载',
  cooling: '缓解持续负载带来的热压力',
  psu: '承接供电需求，减少功率限制',
};

export function DefenseTacticalPlan({ slot, node, nodes, action, wave, onConfirm, onCancel }: {
  slot: number;
  node: DefenseNode | null;
  nodes: Array<DefenseNode | null>;
  action: DefensePlanAction;
  wave: DefenseWave;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  const lane = action.type === 'upgrade' ? node?.lane : action.lane;
  if (!lane) return null;
  const oldCapacity = node ? node.level === 2 ? 5 : 3 : 0;
  const newCapacity = action.type === 'upgrade' ? 5 : 3;
  const load = wave.loads[lane] ?? 0;
  const previousLoad = node ? wave.loads[node.lane] ?? 0 : 0;
  const projectedNodes = nodes.map((current) => current ? { ...current } : null);
  projectedNodes[slot] = action.type === 'upgrade' && node
    ? { ...node, level: 2 }
    : { lane, level: 1 };
  return <section className="defense-tactical-plan" aria-label="提交前战术规划" onKeyDown={event => {
    if (event.key === 'Escape') { event.stopPropagation(); onCancel(); }
  }}>
    <header>
      <small>战术预览 · 机位 0{slot + 1} · {wave.name}</small>
      <h3 tabIndex={-1} ref={heading}>{action.type === 'upgrade' ? '升级' : action.type === 'replace' ? '改装' : '部署'} · {defenseLaneLabels[lane]}</h3>
    </header>
    <div className="defense-plan-comparison">
      <div><span>当前机位</span><strong>{node ? defenseLaneLabels[node.lane] : '空机位'}</strong><small>容量 {oldCapacity}</small></div>
      <div><span>拟议配置</span><strong>{defenseLaneLabels[lane]}</strong><small>容量 {newCapacity}</small></div>
    </div>
    <p><b>防护方向</b> · {roles[lane]}。本波该链路公开基础负载 {load}。</p>
    {action.type !== 'upgrade' && node && node.lane !== lane
      ? <p><b>取舍</b> · 原机位的{defenseLaneLabels[node.lane]}防护将移除，本波该链路基础负载 {previousLoad}。改装后节点从一级开始。</p>
      : <p><b>取舍</b> · {action.type === 'upgrade' ? '升级强化当前链路，消耗本次波间维护机会，其他机位配置保持不变。' : '占用一个机位，其他链路需由剩余机位承担。'}</p>}
    <section className="defense-plan-load-compare" aria-label="公开链路负载与容量对照">
      <strong>公开链路负载 · 当前容量 → 拟议容量</strong>
      <table>
        <thead><tr><th scope="col">链路</th><th scope="col">基础负载</th><th scope="col">容量变化</th></tr></thead>
        <tbody>{defenseLanes.map((item) => {
          const current = nodes.find((candidate) => candidate?.lane === item);
          const projected = projectedNodes.find((candidate) => candidate?.lane === item);
          const currentCapacity = current ? current.level === 2 ? 5 : 3 : 0;
          const projectedCapacity = projected ? projected.level === 2 ? 5 : 3 : 0;
          return <tr key={item} data-proposed-lane={item === lane ? 'true' : undefined}>
            <th scope="row">{defenseLaneLabels[item]}</th>
            <td>{wave.loads[item] ?? 0}</td>
            <td>{currentCapacity} → {projectedCapacity}</td>
          </tr>;
        })}</tbody>
      </table>
    </section>
    <small>预览仅展示公开负载与节点容量。链路传播与实际损伤将在交锋后结算。</small>
    <footer>
      <button type="button" className="secondary-button" onClick={onCancel}>取消预览</button>
      <button type="button" className="primary-button" onClick={onConfirm}>确认{action.type === 'upgrade' ? '升级' : action.type === 'replace' ? '改装' : '部署'}</button>
    </footer>
  </section>;
}
