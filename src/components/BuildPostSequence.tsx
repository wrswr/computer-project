import { useEffect, useState } from 'react';
import { getHardwarePart, type BuildSelection } from '../content/hardware';
import { resolveBuildGraphics, type BuildReport } from '../simulation/build-compatibility';
import './BuildPostSequence.css';

function reducedMotionPreferred() {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function BuildPostSequence({ selection, report }: { selection: BuildSelection; report: BuildReport }) {
  const [reducedMotion, setReducedMotion] = useState(reducedMotionPreferred);
  const [step, setStep] = useState(0);
  const [run, setRun] = useState(0);
  const cpu = getHardwarePart('cpu', selection.cpu);
  const memory = getHardwarePart('memory', selection.memory);
  const gpu = resolveBuildGraphics(selection);
  const discreteGpu = selection.gpu === 'gpu-integrated' ? undefined : getHardwarePart('gpu', selection.gpu);
  const storage = getHardwarePart('storage', selection.storage);
  const psu = getHardwarePart('psu', selection.psu);

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReducedMotion(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    if (reducedMotion || step >= 4) return;
    const timer = window.setTimeout(() => setStep(current => Math.min(current + 1, 4)), 750);
    return () => window.clearTimeout(timer);
  }, [step, reducedMotion, run]);

  if (!report.passed || !cpu || !memory || !gpu || !storage || !psu) return null;
  const stages = [
    { title: '供电', detail: `电源额定 ${psu.wattageW} W，整机教学估算 ${report.estimatedSystemPowerW} W，余量 ${report.powerHeadroomW} W。` },
    { title: 'CPU / 内存', detail: `${cpu.name} · ${cpu.socket}；${memory.generation} ${memory.capacityGb} GB，模型启用 ${report.activeMemoryChannels} 个内存通道。` },
    { title: '图形 / 存储', detail: `${gpu.name} · ${gpu.kind === 'integrated' ? 'CPU 集显共享系统内存' : discreteGpu?.powerConnector === 'none' ? '独显由 PCIe 插槽供电' : discreteGpu ? `${discreteGpu.powerConnector} 辅助供电需求` : '图形路径待确认'}；${storage.name} · ${storage.interface}。存储识别属于后续设备枚举。` },
    { title: '交付', detail: '当前配置已通过游戏内任务检查。真实机器仍需上电测试与系统启动验证。' },
  ];
  return <section className="build-post-sequence" aria-label="虚拟 POST 自检演出">
    <header><div><small>DELIVERY SEQUENCE</small><h3>虚拟 POST · 交付演出</h3></div><span>{step} / 4</span></header>
    <p>按已通过配置演示自检与交付顺序，使用游戏目录和教学估算。</p>
    <ol>
      {stages.map((stage, index) => {
        const state = index < step ? 'done' : index === step ? 'active' : 'pending';
        return <li key={stage.title} data-state={state}>
          <span className="build-post-sequence__light" aria-hidden="true" />
          <div><strong>{stage.title}</strong><small>{state === 'done' ? '已演示' : state === 'active' ? '当前阶段' : '等待'}</small>
            {state !== 'pending' && <p>{stage.detail}</p>}
          </div>
        </li>;
      })}
    </ol>
    <div className="build-post-sequence__actions">
      {reducedMotion && step < 4 && <button type="button" onClick={() => setStep(current => Math.min(current + 1, 4))}>下一阶段</button>}
      {!reducedMotion && step < 4 && <button type="button" onClick={() => setStep(4)}>直接查看全部</button>}
      <button type="button" onClick={() => { setStep(0); setRun(current => current + 1); }}>重播自检</button>
    </div>
    {step === 4 && <p role="status">虚拟自检演示完成，配置可交付。</p>}
    <small>教学演出不会执行真实硬件检测，也不会影响交付记录。</small>
  </section>;
}
