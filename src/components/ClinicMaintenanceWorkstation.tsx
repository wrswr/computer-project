import type { GameCase } from '../game/types';
import type { WorkloadId } from '../simulation/engine';
import './ClinicMaintenanceWorkstation.css';

type Procedure = NonNullable<GameCase['maintenanceConsole']>;
type Props = {
  procedure: Procedure;
  selectedId: string;
  scanned: Array<{ id: string; name: string; reading: string }>;
  workload: WorkloadId;
  seed: number;
  target: string;
  disabled: boolean;
  notice: string;
  onSelect: (id: string) => void;
  onExecute: () => void;
};

const workloadLabels: Record<WorkloadId, string> = {
  desktop: '桌面负载', 'game-1080p': '1080p 游戏负载', 'creator-4k': '4K 创作负载',
  'network-lab': '网络服务负载', 'boot-check': '启动检查',
};

export function ClinicMaintenanceWorkstation({ procedure, selectedId, scanned, workload, seed, target, disabled, notice, onSelect, onExecute }: Props) {
  const selected = procedure.actions.find(action => action.id === selectedId);
  return <section className="clinic-maintenance-workstation" aria-label="虚拟维护工作台">
    <header><span>隔离环境 · 虚拟维护</span><strong>{procedure.station}</strong><small>仅作用于游戏内设备</small></header>
    <div className="clinic-maintenance-evidence">
      <details open>
        <summary>维护日志 · {procedure.evidence.length} 条</summary>
        <ul>{procedure.evidence.map((entry, index) => <li key={index}>{entry}</li>)}</ul>
      </details>
      <details>
        <summary>已标记 / 最近扫描读数 · {scanned.length} 项</summary>
        {scanned.length ? <dl>{scanned.map(item => <div key={item.id}><dt>{item.name}</dt><dd>{item.reading}</dd></div>)}</dl>
          : <p>本次界面没有保留扫描标记，可参考维护日志。</p>}
      </details>
    </div>
    <div className="clinic-maintenance-actions" role="group" aria-label="选择维护操作">
      <h3>选择处置</h3>
      {procedure.actions.map((action, index) => <button type="button" key={action.id} disabled={disabled}
        aria-pressed={selectedId === action.id} onClick={() => onSelect(action.id)}>
        <span aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>{action.label}
      </button>)}
    </div>
    <section className="clinic-maintenance-preview" aria-label="变更预览">
      <h3>变更预览</h3>
      {selected ? <><strong>{selected.label}</strong><p>{selected.detail}</p></>
        : <p>选择一项操作，查看将要应用的变更。</p>}
      <p>确认后执行游戏内处置。若操作不符合本案证据，维护台会反馈原因并允许重选。</p>
      <button type="button" className="primary-button" disabled={disabled || !selected} onClick={onExecute}>确认执行所选处置 →</button>
      {notice && <p className="clinic-maintenance-feedback" role="status">{notice}</p>}
    </section>
    <div className="clinic-maintenance-retest"><span>执行后复测</span><strong>{workloadLabels[workload]} · seed {seed}</strong><p>保持原工况，核对 {target}。</p></div>
  </section>;
}
