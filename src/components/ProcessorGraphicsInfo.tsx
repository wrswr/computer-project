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
