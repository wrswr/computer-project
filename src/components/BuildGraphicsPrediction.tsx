import { useState } from 'react';
import { hardwareCatalog, type BuildSelection } from '../content/hardware';
import { resolveBuildGraphics } from '../simulation/build-compatibility';
import { graphicsComparisonSamples } from './BuildHardwareComparison';
import './BuildGraphicsPrediction.css';

const questions = [
  { prompt: '集显通常从哪里获取图形数据所需的内存？', options: ['系统运行内存', '独显板载显存', 'SSD 存储空间'], answer: 0, explanation: '集显通常共享系统内存。可用量受平台和系统策略影响。' },
  { prompt: '独显的 8 GB 显存与系统的 16 GB 内存如何理解？', options: ['合计为 24 GB 独立显存', '分别属于显卡和系统内存', '显存决定 CPU 核心数'], answer: 1, explanation: '独显通常使用板载显存。系统内存容量不能直接加到独立显存容量上。' },
  { prompt: '选择图形设备时，哪种判断更合理？', options: ['显存越大一定越快', '只看型号数字', '结合用途、性能和显存需求'], answer: 2, explanation: '办公、渲染和高分辨率游戏的需求不同。显存容量与计算性能需要分别考虑。' },
];

export function BuildGraphicsPrediction({ selection }: { selection: BuildSelection }) {
  const [step, setStep] = useState<number | null>(null);
  const [choice, setChoice] = useState<number | null>(null);
  const [revealed, setRevealed] = useState(false);
  const discreteGpus = hardwareCatalog.gpu.filter(part => part.id !== 'gpu-integrated');
  const [gpuId, setGpuId] = useState(discreteGpus[0]?.id ?? '');
  const integrated = resolveBuildGraphics({ ...selection, gpu: 'gpu-integrated' });
  const shared = graphicsComparisonSamples.find(sample => sample.graphicsMemory === 'shared');
  const gpu = hardwareCatalog.gpu.find(part => part.id === gpuId);
  const question = step === null ? undefined : questions[step];
  function start() { setStep(0); setChoice(null); setRevealed(false); }

  return <details className="build-graphics-prediction">
    <summary>集显与独显 · 先预测再对照</summary>
    <p>通过三个问题观察图形内存和用途差异。练习不会应用候选配置。</p>
    {step === null ? <button type="button" onClick={start}>开始预测</button> : <>
      {question ? <fieldset>
        <legend>第 {(step ?? 0) + 1} 题 · {question.prompt}</legend>
        {question.options.map((option, index) => <label key={option}>
          <input type="radio" name="build-graphics-prediction" checked={choice === index} disabled={revealed} onChange={() => setChoice(index)} /> {option}
        </label>)}
        {!revealed && <button type="button" disabled={choice === null} onClick={() => setRevealed(true)}>揭示解释</button>}
        {revealed && <><p role="status">{choice === question.answer ? '预测正确。' : '再看一下区别。'}{question.explanation}</p>
          <button type="button" onClick={() => { setStep(step! + 1); setChoice(null); setRevealed(false); }}>继续</button></>}
      </fieldset> : <>
        <p role="status">预测练习已完成。选择目录型号查看各项信息。</p>
        <label>独显目录型号 <select value={gpuId} onChange={event => setGpuId(event.target.value)}>
          {discreteGpus.map(part => <option key={part.id} value={part.id}>{part.name}</option>)}
        </select></label>
        {shared && <p>{integrated.name} · 使用系统内存，当前 {integrated.activeMemoryChannels} 通道。{integrated.valid ? `系统内存池上限 ${integrated.sharedSystemMemoryGb} GB，不等于独立显存。` : integrated.reason}</p>}
        {gpu && <dl><dt>型号</dt><dd>{gpu.name}</dd><dt>教学性能等级</dt><dd>{gpu.tier} 级</dd><dt>独立显存</dt><dd>{gpu.vramGb} GB</dd><dt>用途</dt><dd>图形渲染及支持的并行计算，表现取决于具体负载。</dd></dl>}
        <button type="button" onClick={start}>重新练习</button>
      </>}
      <button type="button" onClick={() => { setStep(null); setChoice(null); setRevealed(false); }}>退出练习</button>
    </>}
  </details>;
}
