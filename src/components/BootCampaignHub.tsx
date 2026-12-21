
import { useState, type ReactNode } from 'react';
import { applySimulationCommand, type ComputerState, type SimulationComponentId } from '../simulation/engine';
import { bootEscapeSteps } from '../simulation/boot-escape';
import { BootEscapeScene } from './BootEscapeScene';
import './BootCampaignHub.css';

const nodes: { component: SimulationComponentId; label: string }[] = [
  { component: 'memory', label: '内存自检' },
  { component: 'firmware', label: '固件' },
  { component: 'storage', label: '启动存储' },
  { component: 'operatingSystem', label: '操作系统' },
  { component: 'driver', label: '设备驱动' },
  { component: 'display', label: '显示输出' },
  { component: 'motherboard', label: '主板平台' },
  { component: 'psu', label: '电源' },
  { component: 'cpu', label: '处理器' },
];

export function BootCampaignHub({ computer, onComputerChange, fixedTask }: {
  computer: ComputerState;
  onComputerChange: (computer: ComputerState) => void;
  fixedTask: (navigation: ReactNode) => ReactNode;
}) {
  const [view, setView] = useState<'mission' | 'campaign'>('mission');
  const [selected, setSelected] = useState(0);
  const [inspected, setInspected] = useState<SimulationComponentId | null>(null);
  const [feedback, setFeedback] = useState('');
  const node = nodes[selected];
  const component = computer.components[node.component];
  const passedIds = nodes.slice(0, bootEscapeSteps.length).flatMap(({ component: id }, index) =>
    computer.components[id]?.installed && computer.components[id]?.health >= 100 ? [bootEscapeSteps[index].id] : []);
  const allReady = passedIds.length === bootEscapeSteps.length && computer.metrics.bootStatus === '就绪';
  const sceneNode = selected < bootEscapeSteps.length;

  function inspect() {
    const result = applySimulationCommand(computer, { type: 'inspect', component: node.component });
    if (!result.accepted) { setFeedback('检查指令未被接受，请重新读取状态。'); return; }
    onComputerChange(result.state);
    setInspected(node.component);
    setFeedback(node.label + (component?.installed ? ' · 健康度 ' + component.health + '%' : ' · 未安装'));
  }

  function repair() {
    const result = applySimulationCommand(computer, { type: 'repair-component', component: node.component });
    if (!result.accepted) { setFeedback('维修指令未被接受。'); return; }
    onComputerChange(result.state);
    setFeedback(node.label + '已恢复，请检查下一段启动链。');
    setInspected(node.component);
  }

  function selectNode(index: number) {
    setSelected(index);
    setInspected(null);
    setFeedback('');
  }

  const navigation = <nav className="boot-hub-nav" aria-label="启动密室模式">
      <button type="button" aria-pressed={view === 'mission'} onClick={() => setView('mission')}>救援航线 <small>独立任务</small></button>
      <button type="button" aria-pressed={view === 'campaign'} onClick={() => setView('campaign')}>战役启动检查 <small>共享电脑</small></button>
    </nav>;
  return <>
    {view === 'mission' ? fixedTask(navigation) : <>{navigation}<section className="boot-campaign-hub" aria-labelledby="boot-campaign-title">
      <header><span className="card-kicker">CAMPAIGN BOOT LINK</span><h1 id="boot-campaign-title">战役启动检查</h1>
        <p>检查当前战役电脑的启动链。检查和维修会写入共享电脑，救援航线使用独立的任务快照。</p>
        <div className="boot-campaign-readout"><strong>{computer.metrics.bootStatus}</strong><span>负载 {computer.workloadId}</span><span>步骤 {computer.tick}</span></div>
      </header>
      <BootEscapeScene steps={bootEscapeSteps} activeStepIndex={sceneNode ? selected : 0} selectedStepIndex={sceneNode ? selected : -1}
        passedStepIds={passedIds} stalledStepIndex={sceneNode && (component?.health < 100 || !component?.installed) ? selected : null}
        finished={allReady} onSelectStep={selectNode} />
      <div className="boot-campaign-panel">
      <nav className="boot-platform-nav" aria-label="平台硬件检查">
        {nodes.slice(bootEscapeSteps.length).map((item, index) => <button key={item.component} type="button"
          aria-pressed={selected === index + bootEscapeSteps.length} onClick={() => selectNode(index + bootEscapeSteps.length)}>{item.label}</button>)}
      </nav>
      <section className="boot-campaign-controls" aria-label="当前启动节点">
        <span className="card-kicker">{sceneNode ? 'NODE ' + String(selected + 1).padStart(2, '0') + ' / 06' : 'PLATFORM CHECK'}</span>
        <h2>{node.label}</h2>
        <p>{inspected === node.component ? (component?.installed ? '当前健康度 ' + component.health + '%' : '当前部件未安装') : '读取当前节点状态，再决定是否维修。'}</p>
        <div className="boot-campaign-actions">
          <button type="button" className="secondary-button" onClick={inspect}>检查节点</button>
          <button type="button" className="primary-button" onClick={repair}
            disabled={inspected !== node.component || Boolean(component?.installed && component.health >= 100)}>维修节点</button>
          <button type="button" className="secondary-button" onClick={() => selectNode((selected + 1) % nodes.length)}>下一节点</button>
        </div>
        <p role="status">{feedback}</p>
      </section>
      </div>
    </section></>}
  </>;
}
