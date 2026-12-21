import { simulationVariableBounds, type ComputerState, type ExperimentVariable, type SimulationComponentId } from '../simulation/engine';
import './ArenaTacticalConsole.css';

const controls: Record<ExperimentVariable, {
  label: string; unit: string; target: SimulationComponentId; description: string; presets: readonly number[];
}> = {
  'fan-curve': { label: '风扇曲线', unit: '%', target: 'cooling', description: '调整虚拟风扇控制强度。百分比表示控制设定，实际转速随模型状态变化。', presets: [30, 60, 90] },
  'resolution-scale': { label: '分辨率倍率', unit: '×', target: 'gpu', description: '改变渲染分辨率倍率，影响图形端工作量。', presets: [0.75, 1, 1.5] },
  'working-set-gb': { label: '工作集', unit: 'GB', target: 'memory', description: '改变应用需要驻留的数据量，可能影响内存与分页压力。', presets: [8, 16, 32] },
  'texture-workset-gb': { label: '纹理工作集', unit: 'GB', target: 'gpu', description: '改变请求的纹理数据量，影响显存占用与溢出。', presets: [2, 6, 12] },
  'storage-free-space-gb': { label: '系统盘余量', unit: 'GB', target: 'storage', description: '调整可用存储空间。空间压力与介质读取速度是不同指标。', presets: [10, 100, 1000] },
  'network-distance-km': { label: '链路距离', unit: 'km', target: 'network', description: '调整虚拟传输距离，观察传播距离对网络延迟的影响。', presets: [10, 500, 2500] },
};

function reading(name: ExperimentVariable, computer: ComputerState) {
  const m = computer.metrics;
  switch (name) {
    case 'fan-curve': return `核心 ${m.cpuTemperature}°C · 降频 ${m.cpuThrottle}%${m.fanRpm === undefined ? '' : ' · ' + m.fanRpm + ' RPM'}`;
    case 'resolution-scale': return `GPU 占用 ${m.gpuUtilization}% · 输出 ${m.fps} FPS`;
    case 'working-set-gb': return `内存压力 ${m.memoryUtilization}% · 存储活动 ${m.storageActivity}%`;
    case 'texture-workset-gb': return `显存占用 ${m.vramUtilization}% · 溢出 ${m.gpuMemoryOverflowGb} GB`;
    case 'storage-free-space-gb': return `剩余 ${m.storageFreeSpaceGb} GB · 存储活动 ${m.storageActivity}%`;
    case 'network-distance-km': return `延迟 ${m.networkLatencyMs} ms · 丢包 ${m.packetLossPercent}%`;
  }
}

export function ArenaTacticalConsole({ name, draft, computer, scanned, disabled, onSelect, onDraft, onConfirm }: {
  name: ExperimentVariable;
  draft: string;
  computer: ComputerState;
  scanned: readonly SimulationComponentId[];
  disabled: boolean;
  onSelect: (name: ExperimentVariable) => void;
  onDraft: (draft: string) => void;
  onConfirm: (value: number) => void;
}) {
  const control = controls[name];
  const [min, max] = simulationVariableBounds[name];
  const value = Number(draft);
  const valid = draft.trim() !== '' && Number.isFinite(value) && value >= min && value <= max;
  return <section className="arena-tactical-console" aria-label="战术参数控制台">
    <header><small>TACTICAL CONTROL</small><h3>战术参数控制台</h3></header>
    <div className="arena-tactical-options" role="group" aria-label="选择调节参数">
      {(Object.keys(controls) as ExperimentVariable[]).map(key => <button type="button" key={key}
        disabled={disabled} aria-pressed={key === name} onClick={() => onSelect(key)}>{controls[key].label}</button>)}
    </div>
    <p>{control.description}</p>
    <p className="arena-tactical-reading">{scanned.includes(control.target)
      ? '已扫描链路 · 当前读数 ' + reading(name, computer)
      : '扫描对应链路后可在此查看当前读数。'}</p>
    <label className="arena-tactical-slider">调节范围 · {min}–{max} {control.unit}
      <input type="range" min={min} max={max} step="any" value={valid ? value : min} disabled={disabled}
        aria-label={control.label + '滑杆'} aria-valuetext={valid ? value + ' ' + control.unit : '数值无效'}
        onChange={event => onDraft(event.target.value)} />
    </label>
    <div className="arena-tactical-presets" role="group" aria-label="快捷数值">
      {control.presets.map(preset => <button type="button" key={preset} disabled={disabled}
        aria-pressed={valid && value === preset} onClick={() => onDraft(String(preset))}>{preset} {control.unit}</button>)}
    </div>
    <label className="arena-tactical-exact">精确输入（{control.unit}）
      <input type="number" step="any" min={min} max={max} value={draft} disabled={disabled}
        aria-invalid={!valid} aria-describedby="arena-tactical-validation" onChange={event => onDraft(event.target.value)} />
    </label>
    <small id="arena-tactical-validation">{valid ? '预览数值 ' + value + ' ' + control.unit + ' · 确认后消耗一次行动。' : '请输入范围内的有效数值。'}</small>
    <button type="button" className="secondary-button" disabled={disabled || !valid} onClick={() => onConfirm(value)}>确认应用战术</button>
  </section>;
}
