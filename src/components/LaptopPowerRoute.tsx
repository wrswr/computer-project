import type { ComputerState } from '../simulation/engine';

function watts(value: number) {
  return `${new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 1 }).format(value)} W`;
}

export function LaptopPowerRoute({ state }: { state: ComputerState }) {
  const power = state.portablePower;
  if (power?.rulesVersion !== 'laptop-power-v2') return null;

  const demandW = state.metrics.portablePowerDemandW ?? power.platformDemandW;
  const availableW = Math.max(0, demandW + (state.metrics.powerHeadroomW ?? 0));
  const ratio = Math.max(0, Math.min(1, state.metrics.portablePowerRatio ?? availableW / Math.max(demandW, 1)));
  const limited = ratio < 0.98;
  const sourceName = power.mode === 'battery' ? '电池放电' : '适配器输入';
  const sourceSymbol = power.mode === 'battery' ? '▤' : 'ϟ';
  const batteryCellLimitW = Math.min(demandW, power.batteryMaxDischargeW ?? demandW);
  const bmsPermissionPercent = state.metrics.batteryManagementCapacityPercent ?? 100;
  const permittedBatteryPowerW = batteryCellLimitW * bmsPermissionPercent / 100;
  const runtimeMinutes = state.metrics.batteryRuntimeMinutes;
  const sourcePower = power.mode === 'battery'
    ? bmsPermissionPercent < 100
      ? `${watts(permittedBatteryPowerW)} 可用 · BMS ${bmsPermissionPercent}%`
      : `${watts(batteryCellLimitW)} 最大放电`
    : `${state.metrics.adapterAvailablePowerW ?? power.adapterRatedW} W 适配器输出`;

  return (
    <section
      className={`laptop-power-route${limited ? ' laptop-power-route-limited' : ''}`}
      aria-label="笔记本供电链路"
      data-power-mode={power.mode}
      data-power-ratio={ratio}
    >
      <header className="laptop-power-route-heading">
        <span><i /> POWER ROUTE · 供电链路</span>
        <strong>{limited ? '供电不足 · 平台限功耗' : '供电充足 · 负载稳定'}</strong>
      </header>
      <div className="laptop-power-route-flow">
        <div className="laptop-power-route-source">
          <span className="laptop-power-route-icon" aria-hidden="true">{sourceSymbol}</span>
          <span className="laptop-power-route-label">
            {sourceName}
            <small>{sourcePower}</small>
            {power.mode === 'battery' && <small className="laptop-power-route-runtime" title="按当前电池容量、健康度与本局固定游戏负载估算；真实使用会随亮度、温度和后台任务变化。">固定负载续航约 {runtimeMinutes ?? 0} 分钟</small>}
          </span>
        </div>
        <div className="laptop-power-route-meter" aria-label={`${sourceName}可用 ${watts(availableW)}，负载需求 ${watts(demandW)}`}>
          <div className="laptop-power-route-meter-copy"><span>可用 {watts(availableW)}</span><span>负载 {watts(demandW)}</span></div>
          <div className="laptop-power-route-track"><i style={{ width: `${ratio * 100}%` }} /></div>
          <small>{limited ? `功率缺口 ${watts(Math.max(0, demandW - availableW))}` : `余量 ${watts(Math.max(0, availableW - demandW))}`}</small>
        </div>
        <div className="laptop-power-route-load">
          <span className="laptop-power-route-icon" aria-hidden="true">▰</span>
          <span className="laptop-power-route-label">游戏负载<small>整机实际 {watts(state.metrics.systemPowerW ?? 0)}</small></span>
        </div>
      </div>
    </section>
  );
}
