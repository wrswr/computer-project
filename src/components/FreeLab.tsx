import { useState } from 'react';
import {
  advanceSimulation,
  applySimulationCommand,
  createComputerState,
  type ComputerState,
  type ExperimentVariable,
  type SimulationCommand,
  type SimulationComponentId,
  type SimulationWorld,
  type WorkloadId,
} from '../simulation/engine';
import { applyFreeLabExperimentCommands, replayFreeLabExperiment, type FreeLabExperimentComparison } from '../game/free-lab-experiment';

const seed = 51029;
const workloads: Array<{ id: WorkloadId; label: string }> = [
  { id: 'desktop', label: '桌面多任务' },
  { id: 'game-1080p', label: '1080p 游戏' },
  { id: 'creator-4k', label: '4K 创作' },
  { id: 'network-lab', label: '网络实验' },
  { id: 'boot-check', label: '启动检查' },
];
const componentLabels: Record<SimulationComponentId, string> = {
  cooling: '散热', cpu: 'CPU', gpu: 'GPU', memory: '内存', storage: '存储', psu: '电源',
  motherboard: '主板', case: '机箱', network: '网络', firmware: 'BIOS/UEFI',
  operatingSystem: '操作系统', driver: '驱动', display: '显示器',
};
const worlds: Array<{ id: SimulationWorld; label: string }> = [
  { id: 'overview', label: '整机总览' },
  ...(['cpu', 'gpu', 'memory', 'storage', 'cooling', 'psu', 'motherboard', 'case', 'network', 'firmware', 'operatingSystem', 'driver', 'display'] as SimulationWorld[])
    .map((id) => ({ id, label: componentLabels[id as SimulationComponentId] })),
];
const variableLabels: Record<ExperimentVariable, string> = {
  'resolution-scale': '渲染分辨率倍率',
  'working-set-gb': '工作集大小',
  'texture-workset-gb': '显存纹理工作集',
  'storage-free-space-gb': '系统盘可用空间',
  'fan-curve': '风扇曲线',
  'network-distance-km': '链路距离',
};

function predictBottleneck(state: ComputerState): string {
  const { metrics } = state;
  if (state.activeSignals.includes('boot-chain-failure')) return '启动链';
  if (state.activeSignals.includes('vram-pressure')) return 'GPU 显存';
  if (state.activeSignals.includes('memory-pressure')) return '内存';
  if (state.activeSignals.includes('storage-saturation')) return '存储';
  if (state.activeSignals.includes('cpu-thermal-throttle')) return '散热';
  if (state.activeSignals.includes('cpu-bound')) return 'CPU';
  if (state.activeSignals.includes('display-refresh-limit')) return '显示器';
  if (state.activeSignals.includes('psu-power-limit')) return '供电';
  if (state.activeSignals.includes('network-congestion')) return '网络';
  if (metrics.cpuUtilization >= 95) return 'CPU';
  if (metrics.gpuUtilization >= 95) return 'GPU';
  if (metrics.memoryUtilization >= 90) return '内存';
  if (metrics.storageActivity >= 90) return '存储';
  return '当前负载下没有明显瓶颈';
}

function Metric({ label, value, unit, tone = '' }: { label: string; value: number | string; unit?: string; tone?: string }) {
  return <div className="lab-metric"><span>{label}</span><strong className={tone}>{value}<small>{unit}</small></strong></div>;
}

function describeExperimentCommand(command: SimulationCommand): string {
  switch (command.type) {
    case 'inspect': return `读取${componentLabels[command.component]}状态`;
    case 'switch-world': return `切换观察世界：${componentLabels[command.world as SimulationComponentId] ?? command.world}`;
    case 'set-workload': return `切换负载：${workloads.find((item) => item.id === command.workload)?.label ?? command.workload}`;
    case 'set-variable': return `${variableLabels[command.variable]} → ${command.value}`;
    case 'degrade-component': return `${componentLabels[command.component]}健康度降低 ${command.amount}%`;
    case 'repair-component': return `恢复${componentLabels[command.component]}`;
  }
}

type FreeLabProps = { computer: ComputerState; onComputerChange: (state: ComputerState) => void };

export function FreeLab({ computer, onComputerChange }: FreeLabProps) {
  const [prediction, setPrediction] = useState('GPU');
  const [lockedPrediction, setLockedPrediction] = useState<string | null>(null);
  const [predictionResult, setPredictionResult] = useState<string | null>(null);
  const [baseline, setBaseline] = useState<ComputerState | null>(null);
  const [experimentBase, setExperimentBase] = useState<ComputerState | null>(null);
  const [experimentCommands, setExperimentCommands] = useState<SimulationCommand[]>([]);
  const [experimentSeconds, setExperimentSeconds] = useState(0);
  const [comparison, setComparison] = useState<FreeLabExperimentComparison | null>(null);
  const [faultComponent, setFaultComponent] = useState<SimulationComponentId>('cooling');


  function dispatch(command: SimulationCommand) {
    const source = experimentBase
      ? applyFreeLabExperimentCommands(experimentBase, experimentCommands)
      : computer;
    const result = applySimulationCommand(source, command);
    onComputerChange(result.state);
    setPredictionResult(null);
    setBaseline(null);
    if (experimentBase) {
      setExperimentCommands((commands) => [...commands, command]);
      setExperimentSeconds(0);
      setComparison(null);
    }
  }

  function changeVariable(variable: ExperimentVariable, value: number) {
    dispatch({ type: 'set-variable', variable, value });
  }

  function lockPrediction() {
    if (lockedPrediction !== null) return;
    setLockedPrediction(prediction);
    setPredictionResult(null);
    setBaseline(computer);
  }

  function runOneSecond() {
    const next = advanceSimulation(computer, 10);
    if (experimentBase) {
      const seconds = experimentSeconds + 1;
      const replay = replayFreeLabExperiment(experimentBase, experimentCommands, seconds);
      onComputerChange(replay.candidate);
      setExperimentSeconds(seconds);
      setComparison(replay);
    } else {
      onComputerChange(next);
    }
    if (lockedPrediction !== null) setPredictionResult(predictBottleneck(next));
  }

  function recordExperimentBase() {
    setExperimentBase(computer);
    setExperimentCommands([]);
    setExperimentSeconds(0);
    setComparison(null);
    setLockedPrediction(null);
    setPredictionResult(null);
    setBaseline(null);
  }

  function clearExperimentBase() {
    setExperimentBase(null);
    setExperimentCommands([]);
    setExperimentSeconds(0);
    setComparison(null);
  }

  function replayCandidate() {
    if (!experimentBase || !comparison) return;
    const replay = replayFreeLabExperiment(experimentBase, experimentCommands, comparison.seconds);
    onComputerChange(replay.candidate);
    setComparison(replay);
  }

  function restart() {
    onComputerChange(createComputerState(seed, 'game-1080p'));
    setPrediction('GPU');
    setLockedPrediction(null);
    setPredictionResult(null);
    setBaseline(null);
    clearExperimentBase();
  }

  function clearPrediction() {
    setLockedPrediction(null);
    setPredictionResult(null);
    setBaseline(null);
  }

  const predictionCorrect = predictionResult !== null && predictionResult === lockedPrediction;
  const telemetryBottleneck = predictBottleneck(computer);
  const currentEvents = computer.events.slice(-5).reverse();

  return (
    <section className="free-lab-page" aria-labelledby="free-lab-title">
      <section className="free-lab-heading">
        <div>
          <div className="eyebrow"><span className="eyebrow-line" /> VIRTUAL HARDWARE LAB</div>
          <h1 id="free-lab-title">自由实验室</h1>
          <p>先预测瓶颈，再改变一个变量，推进固定模拟步长，观察整机状态如何联动。</p>
        </div>
        <div className="lab-safety-note"><span>SIMULATION ONLY</span>所有读数只属于虚拟电脑，不会检测或修改你的设备。</div>
      </section>

      <section className="lab-workspace">
        <div className="lab-main-column">
          <div className="lab-card lab-state-card">
            <div className="lab-card-heading"><div><span className="card-kicker">CURRENT LOAD</span><h2>选择工作负载</h2></div><span className="lab-chip">规则 {computer.rulesVersion}</span></div>
            <div className="lab-workload-list">
              {workloads.map((workload) => (
                <button key={workload.id} className={computer.workloadId === workload.id ? 'lab-choice lab-choice-active' : 'lab-choice'} onClick={() => dispatch({ type: 'set-workload', workload: workload.id })} disabled={lockedPrediction !== null}>
                  {workload.label}
                </button>
              ))}
            </div>
            <div className="lab-world-row">
              <label htmlFor="lab-world">观察世界</label>
              <select id="lab-world" value={computer.activeWorld} onChange={(event) => dispatch({ type: 'switch-world', world: event.target.value as SimulationWorld })} disabled={lockedPrediction !== null}>
                {worlds.map((world) => <option key={world.id} value={world.id}>{world.label}</option>)}
              </select>
              <span>切换视角不会重置状态 · 第 {computer.tick} 步</span>
            </div>
          </div>

          <div className="lab-card">
            <div className="lab-card-heading"><div><span className="card-kicker">LIVE TELEMETRY</span><h2>整机观测</h2></div><span className="lab-chip">固定步长 100 ms</span></div>
            <div className="lab-metric-grid">
              <Metric label="帧率" value={computer.metrics.fps} unit=" FPS" />
              <Metric label="CPU 占用" value={computer.metrics.cpuUtilization} unit="%" />
              <Metric label="CPU 温度" value={computer.metrics.cpuTemperature} unit="°C" tone={computer.metrics.cpuTemperature >= 86 ? 'lab-metric-hot' : ''} />
              <Metric label="GPU 占用" value={computer.metrics.gpuUtilization} unit="%" />
              <Metric label="显存占用" value={computer.metrics.vramUtilization} unit="%" tone={computer.metrics.vramUtilization >= 100 ? 'lab-metric-hot' : ''} />
              <Metric label="内存占用" value={computer.metrics.memoryUtilization} unit="%" />
              <Metric label="存储活动" value={computer.metrics.storageActivity} unit="%" />
              <Metric label="系统盘剩余" value={computer.metrics.storageFreeSpaceGb} unit=" GB" tone={computer.metrics.writeFailure ? 'lab-metric-hot' : ''} />
              <Metric label="网络时延" value={computer.metrics.networkLatencyMs} unit=" ms" />
              <Metric label="稳定性" value={computer.metrics.stabilityScore} unit=" / 100" />
            </div>
            <div className="lab-runtime-row"><span>虚拟启动状态</span><strong>{computer.metrics.bootStatus}</strong><span>功耗余量 {computer.metrics.powerHeadroomW} W</span></div>
            {computer.activeSignals.length > 0 ? (
              <div className="lab-signal-list">{computer.activeSignals.map((signal) => <span key={signal}>{computer.events.find((item) => item.code === signal)?.message ?? signal}</span>)}</div>
            ) : telemetryBottleneck !== '当前负载下没有明显瓶颈' ? (
              <div className="lab-clear-state">未检测到部件故障；但当前{telemetryBottleneck}已接近满载，这是性能瓶颈，不代表硬件损坏。锁定预测并运行实验，观察它如何影响帧率。</div>
            ) : <div className="lab-clear-state">当前负载下尚未检测到故障或明显瓶颈。可以提高工作负载，或注入虚拟故障来开始实验。</div>}
          </div>

          <div className="lab-card lab-controls-card">
            <div className="lab-card-heading"><div><span className="card-kicker">CHANGE ONE VARIABLE</span><h2>实验变量</h2></div><button className="text-button" onClick={restart}>恢复初始状态</button></div>
            <div className="lab-fault-controls">
              <label htmlFor="lab-fault-component">虚拟故障注入</label>
              <div>
                <select id="lab-fault-component" value={faultComponent} onChange={(event) => setFaultComponent(event.target.value as SimulationComponentId)} disabled={lockedPrediction !== null}>
                  {Object.entries(componentLabels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                </select>
                <button className="lab-fault-button" onClick={() => dispatch({ type: 'degrade-component', component: faultComponent, amount: 45 })} disabled={lockedPrediction !== null}>降低健康度 45%</button>
                <button className="lab-repair-button" onClick={() => dispatch({ type: 'repair-component', component: faultComponent })} disabled={lockedPrediction !== null}>恢复正常</button>
              </div>
            </div>            <div className="lab-slider-row">
              <label htmlFor="lab-resolution">{variableLabels['resolution-scale']} <strong>{computer.variables.resolutionScale.toFixed(1)}×</strong></label>
              <input id="lab-resolution" type="range" min="0.5" max="2" step="0.1" value={computer.variables.resolutionScale} onChange={(event) => changeVariable('resolution-scale', Number(event.target.value))} disabled={lockedPrediction !== null} />
            </div>
            <div className="lab-slider-row">
              <label htmlFor="lab-memory">{variableLabels['working-set-gb']} <strong>{computer.variables.workingSetGb ?? '自动'}{computer.variables.workingSetGb ? ' GB' : ''}</strong></label>
              <input id="lab-memory" type="range" min="1" max="64" step="1" value={computer.variables.workingSetGb ?? (computer.workloadId === 'creator-4k' ? 28 : 12)} onChange={(event) => changeVariable('working-set-gb', Number(event.target.value))} disabled={lockedPrediction !== null} />
            </div>
            <div className="lab-slider-row">
              <label htmlFor="lab-vram">{variableLabels['texture-workset-gb']} <strong>{computer.variables.textureWorkingSetGb ?? 6} GB</strong></label>
              <input id="lab-vram" type="range" min="0.5" max="32" step="0.5" value={computer.variables.textureWorkingSetGb ?? 6} onChange={(event) => changeVariable('texture-workset-gb', Number(event.target.value))} disabled={lockedPrediction !== null} />
            </div>
            <div className="lab-slider-row">
              <label htmlFor="lab-storage-free">{variableLabels['storage-free-space-gb']} <strong>{computer.variables.storageFreeSpaceGb} GB</strong></label>
              <input id="lab-storage-free" type="range" min="0" max="100" step="1" value={Math.min(computer.variables.storageFreeSpaceGb, 100)} onChange={(event) => changeVariable('storage-free-space-gb', Number(event.target.value))} disabled={lockedPrediction !== null} />
            </div>
            <div className="lab-slider-row">
              <label htmlFor="lab-fan">{variableLabels['fan-curve']} <strong>{computer.variables.fanCurve}%</strong></label>
              <input id="lab-fan" type="range" min="0" max="100" step="1" value={computer.variables.fanCurve} onChange={(event) => changeVariable('fan-curve', Number(event.target.value))} disabled={lockedPrediction !== null} />
            </div>
            <div className="lab-slider-row">
              <label htmlFor="lab-distance">{variableLabels['network-distance-km']} <strong>{computer.variables.networkDistanceKm} km</strong></label>
              <input id="lab-distance" type="range" min="1" max="5000" step="10" value={computer.variables.networkDistanceKm} onChange={(event) => changeVariable('network-distance-km', Number(event.target.value))} disabled={lockedPrediction !== null} />
            </div>
          </div>
        </div>

        <aside className="lab-side-column">
          <section className="lab-card lab-prediction-card">
            <div className="card-kicker">PREDICT BEFORE RUN</div>
            <h2>你认为当前瓶颈在哪里？</h2>
            <p>先锁定判断，再运行一秒模拟。判断结果会与同一时刻的整机信号对照。</p>
            <div className="lab-prediction-options">
              {['CPU', 'GPU', '内存', '存储', '散热', '供电', '网络', '显示器', '启动链', '当前负载下没有明显瓶颈'].map((item) => (
                <button key={item} className={prediction === item ? 'lab-prediction-option lab-prediction-active' : 'lab-prediction-option'} onClick={() => setPrediction(item)} disabled={lockedPrediction !== null}>
                  <span>{item}</span>{prediction === item && <b>✓</b>}
                </button>
              ))}
            </div>
            {lockedPrediction === null ? (
              <button className="primary-button lab-lock-button" onClick={lockPrediction}>锁定预测</button>
            ) : predictionResult === null ? (
              <div className="lab-locked-feedback"><strong>已锁定：{lockedPrediction}</strong><span>现在推进十个固定步长，观察模拟器反馈。</span></div>
            ) : (
              <div className={predictionCorrect ? 'lab-locked-feedback lab-result-good' : 'lab-locked-feedback lab-result-bad'}>
                <strong>{predictionCorrect ? '预测正确' : '预测与模拟结果不同'}</strong>
                <span>模拟器识别到：{predictionResult}</span>
                {baseline && <small>实验前 {baseline.metrics.fps} FPS → 实验后 {computer.metrics.fps} FPS</small>}
              </div>
            )}
            <div className="lab-run-actions">
              <button className="primary-button" onClick={runOneSecond}>运行 1 秒模拟 <span>→</span></button>
              {lockedPrediction !== null && <button className="secondary-button" onClick={clearPrediction}>再次预测</button>}
            </div>
          </section>

          <section className="lab-card lab-events-card">
            <div className="lab-card-heading"><div><span className="card-kicker">CAUSE & EFFECT</span><h2>模拟事件</h2></div><span className="lab-chip">{computer.events.length}</span></div>
            {currentEvents.length ? <ol>{currentEvents.map((item) => <li key={item.id}><span>STEP {item.tick}</span><p>{item.message}</p></li>)}</ol> : <p className="lab-empty-events">推进模拟后，状态变化会在这里按因果顺序显示。</p>}
          </section>

          <section className="lab-card lab-ab-card" aria-label="可重复的 A/B 对照实验">
            <div className="lab-card-heading"><div><span className="card-kicker">SAME SEED · SAME TIME</span><h2>A/B 对照实验</h2></div><span className="lab-chip">{experimentBase ? `基线 #${experimentBase.tick}` : '尚未记录 A'}</span></div>
            <p className="lab-ab-instruction">记录方案 A 后，从同一状态改动并运行 B。建议每轮只改一项，比较才更容易看出真正原因；B 的操作可重放。</p>
            <div className="lab-ab-actions">
              <button className="secondary-button" onClick={recordExperimentBase}>记录当前状态为 A</button>
              {experimentBase && <button className="text-button" onClick={clearExperimentBase}>清除对照</button>}
            </div>
            {experimentBase && <div className="lab-ab-plan" aria-live="polite">
              <span>A · 基线 <strong>{experimentBase.workloadId} / seed {experimentBase.seed}</strong></span>
              <span>B · 改动 <strong>{experimentCommands.length ? `${experimentCommands.length} 条虚拟操作` : '等待改动实验变量'}</strong></span>
            </div>}
            {comparison && <>
              <div className="lab-ab-result-heading"><strong>同负载运行 {comparison.seconds} 秒</strong><span>规则 {comparison.control.rulesVersion}</span></div>
              <div className="lab-ab-replay-proof">B 方案复算指纹 <code>{comparison.candidateFingerprint.slice(0, 24)}…</code> · A/B 各运行 {comparison.seconds * 10} 个固定步长</div>
              <div className="lab-ab-table" role="table" aria-label="A/B 模拟结果">
                <div className="lab-ab-row lab-ab-row-head" role="row"><span>观测指标</span><span>A 基线</span><span>B 方案</span><span>变化</span></div>
                {([
                  ['帧率', comparison.control.metrics.fps, comparison.candidate.metrics.fps, ' FPS'],
                  ['稳定性', comparison.control.metrics.stabilityScore, comparison.candidate.metrics.stabilityScore, ''],
                  ['CPU 温度', comparison.control.metrics.cpuTemperature, comparison.candidate.metrics.cpuTemperature, '°C'],
                  ['内存占用', comparison.control.metrics.memoryUtilization, comparison.candidate.metrics.memoryUtilization, '%'],
                ] as const).map(([label, a, b, unit]) => {
                  const delta = Math.round((b - a) * 10) / 10;
                  return <div className="lab-ab-row" role="row" key={label}><span>{label}</span><strong>{a}{unit}</strong><strong>{b}{unit}</strong><b className={delta > 0 ? 'lab-delta-good' : delta < 0 ? 'lab-delta-bad' : ''}>{delta > 0 ? '+' : ''}{delta}{unit}</b></div>;
                })}
              </div>
              <div className="lab-ab-signals">
                <span>A 信号：{comparison.control.activeSignals.length ? comparison.control.activeSignals.join(' · ') : '无异常'}</span>
                <span>B 信号：{comparison.candidate.activeSignals.length ? comparison.candidate.activeSignals.join(' · ') : '无异常'}</span>
              </div>
              <details className="lab-ab-replay-log">
                <summary>查看 B 方案操作记录（{experimentCommands.length}）</summary>
                {experimentCommands.length ? <ol>{experimentCommands.map((command, index) => <li key={`${command.type}-${index}`}>{index + 1}. {describeExperimentCommand(command)}</li>)}</ol> : <span>还没有 B 方案改动。</span>}
              </details>
              <button className="secondary-button lab-ab-replay" onClick={replayCandidate}>从 A 重放 B 方案 <span>↻</span></button>
            </>}
          </section>
        </aside>
      </section>
    </section>
  );
}
