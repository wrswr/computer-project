import { useId, useState } from 'react';
import './NotebookDisplayPathLab.css';

type Renderer = 'igpu' | 'dgpu';
type Route = 'hybrid' | 'direct' | 'external-igpu' | 'external-dgpu';
type Platform = 'mux' | 'muxless-port' | 'muxless-shared';

const platforms: Record<Platform, { label: string; routes: Route[]; note: string }> = {
  mux: { label: '带 MUX · 独显外接口', routes: ['hybrid', 'direct', 'external-igpu', 'external-dgpu'], note: '示意机支持内屏切换，也有分别连接两种 GPU 的外接口。切换可能需要重启。' },
  'muxless-port': { label: '无 MUX · 独显外接口', routes: ['hybrid', 'external-dgpu'], note: '示意机内屏固定连接集显，指定外接口连接独显。' },
  'muxless-shared': { label: '无 MUX · 集显外接口', routes: ['hybrid', 'external-igpu'], note: '示意机内屏和外接口都连接集显，无法通过换线获得独显直连。' },
};
const routeLabels: Record<Route, string> = {
  hybrid: '内屏 · 混合', direct: '内屏 · 独显直连',
  'external-igpu': '外接口 → 集显', 'external-dgpu': '外接口 → 独显',
};
const routes = Object.keys(routeLabels) as Route[];

export function NotebookDisplayPathLab() {
  const diagramId = useId();
  const [platform, setPlatform] = useState<Platform>('mux');
  const [renderer, setRenderer] = useState<Renderer>('dgpu');
  const [route, setRoute] = useState<Route>('hybrid');
  const [sampleRate, setSampleRate] = useState(60);
  const [step, setStep] = useState(0);
  const output = route === 'direct' || route === 'external-dgpu' ? 'dgpu' : 'igpu';
  const transfer = renderer === 'dgpu' && output === 'igpu';
  const destination = route === 'hybrid' || route === 'direct' ? '笔记本内屏' : '外接显示器';
  const stages = [
    { title: renderer === 'dgpu' ? '独显渲染' : '集显渲染', detail: renderer === 'dgpu' ? '独显在其显存中处理本示意帧。' : '集显使用系统内存中的图形资源。' },
    { title: transfer ? '跨 GPU 传递' : '本地显示路径', detail: transfer ? '成帧经平台支持的传递路径交给集显显示引擎。' : '渲染与输出由同一 GPU 承担，本示意无需跨 GPU 传帧。' },
    { title: destination, detail: (output === 'igpu' ? '集显' : '独显') + '的显示引擎经已连接的线路输出画面。' },
  ];
  function supported(next: Route, gpu: Renderer, machine: Platform) {
    return platforms[machine].routes.includes(next) && (gpu === 'dgpu' || (next !== 'direct' && next !== 'external-dgpu'));
  }
  function changePlatform(next: Platform) {
    setPlatform(next);
    if (!supported(route, renderer, next)) setRoute('hybrid');
    setStep(0);
  }
  function changeRenderer(next: Renderer) {
    setRenderer(next);
    if (!supported(route, next, platform)) setRoute('hybrid');
    setStep(0);
  }
  return <details className="notebook-display-lab">
    <summary><span>笔记本显示路径实验</span><small>切换渲染与输出线路</small></summary>
    <div className="notebook-display-lab-body">
      <p>选择一台示意机，再观察同一帧从哪里渲染、由谁输出。各平台实际接线和切换能力须查具体型号。</p>
      <label>平台接线示意
        <select value={platform} onChange={e => changePlatform(e.target.value as Platform)}>
          {(Object.keys(platforms) as Platform[]).map(id => <option key={id} value={id}>{platforms[id].label}</option>)}
        </select>
      </label>
      <p className="display-lab-note">{platforms[platform].note}</p>
      <fieldset><legend>渲染设备</legend>
        {(['igpu', 'dgpu'] as Renderer[]).map(id => <button type="button" key={id} aria-pressed={renderer === id} onClick={() => changeRenderer(id)}>{id === 'igpu' ? '集显' : '独显'}</button>)}
      </fieldset>
      <fieldset><legend>输出线路</legend>
        {routes.map(id => <button type="button" key={id} aria-pressed={route === id} disabled={!supported(id, renderer, platform)}
          onClick={() => { setRoute(id); setStep(0); }}>{routeLabels[id]}</button>)}
        <small>灰色线路在当前示意平台或渲染设备下不可用。切换平台或渲染设备使线路失效时，自动回到内屏混合路径。</small>
      </fieldset>
      <div className="display-lab-diagram">
        <svg viewBox="0 0 640 224" role="img" aria-labelledby={diagramId + '-title ' + diagramId + '-desc'}>
          <title id={diagramId + '-title'}>当前帧显示线路</title>
          <desc id={diagramId + '-desc'}>{renderer === 'dgpu' ? '独显使用独立显存' : '集显使用共享系统内存'}，{transfer ? '帧从独显传递到集显' : '渲染与输出使用同一 GPU'}，经{output === 'igpu' ? '集显' : '独显'}输出至{destination}。</desc>
          <g className="display-diagram-memory">
            <rect x="16" y="12" width="150" height="58" rx="8" />
            <text x="91" y="35">{renderer === 'igpu' ? '系统内存' : '独立显存'}</text>
            <text className="display-diagram-sub" x="91" y="55">{renderer === 'igpu' ? 'CPU / 集显共享' : '独显本地资源'}</text>
            <path d="M91 70 V112" />
            <polygon points="86,105 96,105 91,113" />
          </g>
          <g className="display-diagram-link" data-transfer={transfer} data-reached={step >= 1}>
            <path d="M166 153 H247" />
            <polygon points="239,147 239,159 248,153" />
            <text x="207" y="139">{transfer ? '跨 GPU' : '本地'}</text>
          </g>
          <g className="display-diagram-link" data-reached={step >= 2}>
            <path d="M397 153 H480" />
            <polygon points="472,147 472,159 481,153" />
            <text x="438" y="139">输出</text>
          </g>
          <g className="display-diagram-node" data-active={step === 0}>
            <rect x="16" y="113" width="150" height="80" rx="10" />
            <text x="91" y="145">{renderer === 'igpu' ? '集显' : '独显'}</text>
            <text className="display-diagram-sub" x="91" y="170">渲染帧</text>
          </g>
          <g className="display-diagram-node" data-active={step === 1}>
            <rect x="247" y="113" width="150" height="80" rx="10" />
            <text x="322" y="145">{output === 'igpu' ? '集显' : '独显'}</text>
            <text className="display-diagram-sub" x="322" y="170">显示引擎</text>
          </g>
          <g className="display-diagram-node" data-active={step === 2}>
            <rect x="480" y="113" width="144" height="80" rx="10" />
            <text x="552" y="145">{destination}</text>
            <text className="display-diagram-sub" x="552" y="170">屏幕显示</text>
          </g>
          <text className="display-diagram-caption" x="320" y="216">结构示意 · 高亮表示当前追踪步骤</text>
        </svg>
      </div>
      <ol className="display-lab-path" aria-label="帧传递步骤">
        {stages.map((stage, i) => <li key={stage.title} aria-current={step === i ? 'step' : undefined}>
          <span>0{i + 1}</span><strong>{stage.title}</strong><small>{step >= i ? stage.detail : '等待帧到达'}</small>
        </li>)}
      </ol>
      <div className="display-lab-controls">
        <button type="button" onClick={() => setStep(0)}>重新追踪</button>
        <button type="button" disabled={step === 2} onClick={() => setStep(n => Math.min(2, n + 1))}>传递下一步</button>
      </div>
      <p aria-live="polite">{stages[step].detail}</p>
      <label>示意帧数 / 秒
        <select value={sampleRate} onChange={e => setSampleRate(Number(e.target.value))}>
          <option value={60}>60</option><option value={120}>120</option>
        </select>
      </label>
      <p className="display-lab-note">按每帧传递一次的教学假设，跨 GPU 传递为 <strong>{transfer ? sampleRate : 0} 次/秒</strong>。这里没有测量 FPS、延迟或总线带宽，实际实现可能不同。</p>
      <p>集显通常共享系统内存，独显通常有独立显存。共享内存容量不能当作独立显存。谁渲染和谁驱动屏幕是两个问题，刷新率也限制屏幕能显示的更新次数。</p>
    </div>
  </details>;
}
