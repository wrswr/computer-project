import type { BuildGraphicsResolution } from '../simulation/build-compatibility';

export type IntegratedGraphicsInfo = {
  name: string;
  unitCount?: number;
  unitType?: 'EU' | 'CU';
  sourceUrl?: string;
};

type ProcessorGraphicsInfoProps = {
  processor: { name: string; integratedGraphics?: IntegratedGraphicsInfo | null };
  requiresDiscreteGpu: boolean;
};

export function ProcessorGraphicsInfo({ processor, requiresDiscreteGpu }: ProcessorGraphicsInfoProps) {
  const graphics = processor.integratedGraphics;

  return <section aria-label="处理器集成显卡信息" className="processor-graphics-info">
    <strong>集成显卡</strong>
    {graphics === undefined ? <p>目录暂未提供集显规格。</p> : graphics === null ? <p>此处理器无可用集显。</p> : <>
      <p>{graphics.name}{graphics.unitCount !== undefined && graphics.unitType ? ` · ${graphics.unitCount} ${graphics.unitType}` : ''}</p>
      <p>集显通常使用系统内存，实际可用量取决于平台设置。主板也需提供对应的视频输出。</p>
      {graphics.sourceUrl && <a href={graphics.sourceUrl} target="_blank" rel="noreferrer">厂商集显规格 ↗</a>}
    </>}
    {requiresDiscreteGpu && <p>本任务仍要求在显卡位选择满足性能和显存要求的独显，集显不能替代该项。</p>}
  </section>;
}

type BuildGraphicsSelectionInfoProps = {
  processor: { name: string; integratedGraphics?: IntegratedGraphicsInfo | null } | undefined;
  motherboard: { name: string; cpuVideoOutputs?: Array<'HDMI' | 'DisplayPort'> } | undefined;
  resolution: BuildGraphicsResolution;
  integratedSelected: boolean;
  activeMemoryChannels: number;
  memoryChannelsSupported: number;
  requiresDiscreteGpu: boolean;
  graphicsIssues: string[];
};

export function BuildGraphicsSelectionInfo({
  processor, motherboard, resolution, integratedSelected, activeMemoryChannels, memoryChannelsSupported, requiresDiscreteGpu, graphicsIssues,
}: BuildGraphicsSelectionInfoProps) {
  const graphics = processor?.integratedGraphics;
  const outputs = motherboard?.cpuVideoOutputs;
  return <section aria-label="图形输出说明" className="processor-graphics-info">
    <strong>{integratedSelected ? '当前图形来源 · CPU 集显' : '当前图形来源 · 独立显卡位'}</strong>
    {integratedSelected ? <>
      <p>{graphics ? `${processor?.name} 内置 ${graphics.name}。` : graphics === null ? '所选 CPU 没有可用集显，请更换 CPU 或选择独显。' : '所选 CPU 的集显规格尚未确认。'}</p>
      <p>集显共享系统内存带宽和容量。当前启用 {activeMemoryChannels}/{memoryChannelsSupported} 通道。匹配的双条内存按主板推荐槽位安装，可提高带宽。</p>
      <p>{outputs === undefined ? '主板集显视频输出规格尚未确认。' : outputs.length ? `主板集显输出 · ${outputs.join(' / ')}。显示器需连接对应接口。` : '此主板没有连接到集显的视频输出，请更换主板或选择独显。'}</p>
      {resolution.valid && <p>共享系统内存池上限 {resolution.sharedSystemMemoryGb} GB · 教学图形等级 {resolution.effectiveTier}（非实测性能）。</p>}
      {!resolution.valid && resolution.reason && <p role="status">{resolution.reason}</p>}
      {graphics?.sourceUrl && <a href={graphics.sourceUrl} target="_blank" rel="noreferrer">查看 CPU 集显规格 ↗</a>}
    </> : <p>独显通常使用板载显存。系统内存容量不能直接加到独立显存中。</p>}
    {requiresDiscreteGpu && <p>本任务要求独显达到性能和显存目标。</p>}
    {graphicsIssues.map((issue) => <p key={issue} role="status">{issue}</p>)}
  </section>;
}
