import {
  droneMoveTicks, droneMovesAlongRoute, estimateMissionActionTicks, fieldPatchTicks,
  fullRepairTicks, missionWindowTicksForRoute, simulationStepTicks,
} from '../game/adventure-rules';
import type { SimulationComponentId } from '../simulation/engine';
import './AdventureRouteBudget.css';

const seconds = (ticks: number) => (ticks / simulationStepTicks).toFixed(1);

export function AdventureRouteBudget({ route }: { route: SimulationComponentId[] }) {
  const windowTicks = missionWindowTicksForRoute(route);
  const moves = droneMovesAlongRoute([0, 0], route);
  const flightTicks = moves * droneMoveTicks;
  const scanTicks = route.length * simulationStepTicks;
  const plans = [
    { id: 'full' as const, name: '稳态维修', ticks: fullRepairTicks },
    { id: 'field-patch' as const, name: '抢时维修', ticks: fieldPatchTicks },
  ];
  return <details className="adventure-route-budget">
    <summary>预览航线预算 <small>可选</small></summary>
    <div className="adventure-route-budget-body">
      <p>按必需航线、一次正确判断估算。总预算 <strong>{seconds(windowTicks)} 秒</strong>。</p>
      <dl className="adventure-route-budget-costs">
        <div><dt>飞行 · {moves} 步</dt><dd>{seconds(flightTicks)} 秒</dd></div>
        <div><dt>扫描 · {route.length} 次</dt><dd>{seconds(scanTicks)} 秒</dd></div>
        <div><dt>判断 · 1 次</dt><dd>{seconds(simulationStepTicks)} 秒</dd></div>
      </dl>
      <div className="adventure-route-budget-plans">
        {plans.map((plan) => {
          const total = estimateMissionActionTicks(route, plan.id);
          const remaining = windowTicks - total;
          return <div key={plan.id}>
            <strong>{plan.name}</strong>
            <span>维修 {seconds(plan.ticks)} 秒 · 合计 {seconds(total)} 秒</span>
            <b className={remaining < 0 ? 'is-over-budget' : undefined}>
              {remaining >= 0 ? `余量 ${seconds(remaining)} 秒` : `超出 ${seconds(-remaining)} 秒`}
            </b>
          </div>;
        })}
      </div>
      <p className="adventure-route-budget-note">手动绕行、额外扫描和误判会消耗更多工时。阅读与预览不计时。维修方案可在判断后选择。</p>
    </div>
  </details>;
}
