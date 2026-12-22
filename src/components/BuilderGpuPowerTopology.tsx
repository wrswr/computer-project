import { getVerifiedPcieHarnessForPowerCabling, type Rtx4070SuperFeAdapterAssessment } from '../simulation/build-gpu-power';

type GpuPowerInput = {
  cardInput: string;
  eightPinEnds: number;
  eightPinLocation: string;
  minimumIndependentPcieCables?: number;
  sourceUrl: string;
};

type CableTopology = {
  independentPcieCables: number;
  eightPinEnds: number | null;
  sourceUrl?: string;
  modeledAbsence?: boolean;
};

const gpuPowerInputs: Record<string, GpuPowerInput> = {
  'gpu-rx-6800-xt-reference': {
    cardInput: '显卡端 2 × 8-pin', eightPinEnds: 2, eightPinLocation: '显卡端的两个 8-pin 插座',
    sourceUrl: 'https://www.amd.com/en/products/graphics/desktops/radeon/6000-series/amd-radeon-rx-6800-xt.html',
  },
  'gpu-rx-7800-xt-reference': {
    cardInput: '显卡端 2 × 8-pin', eightPinEnds: 2, eightPinLocation: '显卡端的两个 8-pin 插座',
    sourceUrl: 'https://www.amd.com/en/products/graphics/desktops/radeon/7000-series/amd-radeon-rx-7800-xt.html',
  },
  'gpu-arc-a380-cli': {
    cardInput: '显卡端 1 × 8-pin', eightPinEnds: 1, eightPinLocation: '显卡端的一个 8-pin 插座',
    sourceUrl: 'https://www.asrock.com/Graphics-Card/Intel/Intel%20Arc%20A380%20Challenger%20ITX%206GB%20OC/',
  },
  'gpu-sapphire-rx-6600-pulse': {
    cardInput: '显卡端 1 × 8-pin', eightPinEnds: 1, eightPinLocation: '显卡端的一个 8-pin 插座',
    sourceUrl: 'https://www.sapphiretech.com/en/consumer/pulse-radeon-rx-6600-8g-gddr6',
  },
  'gpu-rtx-4060': {
    cardInput: '显卡端 1 × 8-pin', eightPinEnds: 1, eightPinLocation: '显卡端的一个 8-pin 插座',
    sourceUrl: 'https://www.msi.com/Graphics-Card/GeForce-RTX-4060-VENTUS-2X-BLACK-8G-OC/Specification',
  },
  'gpu-rtx-4070-super-fe': {
    cardInput: '显卡端 1 × 16-pin PCIe Gen 5', eightPinEnds: 2, eightPinLocation: '随卡转接器的两个 8-pin PSU 输入',
    minimumIndependentPcieCables: 2,
    sourceUrl: 'https://www.nvidia.com/content/geforce-gtx/GEFORCE_RTX_4070_SUPER_User_Guide_Rev1.pdf',
  },
};

export function BuilderGpuPowerTopology({ gpuId, powerCableId, cableCount, psuCableFamily, compatiblePsuCableFamilies, adapterAssessment }: {
  gpuId: string;
  powerCableId?: string;
  cableCount?: number;
  psuCableFamily?: string;
  compatiblePsuCableFamilies?: string[];
  adapterAssessment?: Rtx4070SuperFeAdapterAssessment;
}) {
  const requirement = gpuPowerInputs[gpuId];
  const verifiedHarness = powerCableId ? getVerifiedPcieHarnessForPowerCabling(powerCableId) : undefined;
  const topology: CableTopology | undefined = verifiedHarness
    ? { independentPcieCables: verifiedHarness.independentCables, eightPinEnds: verifiedHarness.eightPinEnds, sourceUrl: verifiedHarness.sourceUrl }
    : powerCableId === 'power-cables-missing-gpu' ? { independentPcieCables: 0, eightPinEnds: 0, modeledAbsence: true } : undefined;
  if (!requirement && !topology) return null;

  const familyMismatch = Boolean(psuCableFamily && compatiblePsuCableFamilies && !compatiblePsuCableFamilies.includes(psuCableFamily));
  const knownCableCount = topology?.independentPcieCables;
  const availableEnds = topology?.eightPinEnds;
  const insufficientEnds = requirement && availableEnds !== null && availableEnds !== undefined && availableEnds < requirement.eightPinEnds;
  const insufficientIndependentCables = requirement?.minimumIndependentPcieCables !== undefined && knownCableCount !== undefined && knownCableCount < requirement.minimumIndependentPcieCables;

  return <div className="builder-gpu-power-topology" role="note" aria-label="已核实的显卡插头与线缆拓扑说明">
    <strong>插头数量与独立线缆 · 资料对照</strong>
    {requirement && <p>
      {requirement.cardInput}；资料对应 {requirement.eightPinEnds} 个 8-pin 端头位置（{requirement.eightPinLocation}）
      {requirement.minimumIndependentPcieCables ? `，并明确要求至少 ${requirement.minimumIndependentPcieCables} 根独立 PCIe 线缆接入随卡适配器。` : '。该资料只用于核对插座数量，不据此推断独立线缆数量。'}
      {' '}<a href={requirement.sourceUrl} target="_blank" rel="noreferrer">型号来源 ↗</a>
    </p>}
    {powerCableId && !topology && <p>此线束条目没有可核实的实体 8-pin 端头数；目录中的线缆数不能替代端头数量，暂不判定够不够。</p>}
    {topology && <p>
      {topology.modeledAbsence
        ? '当前教学线束状态明确表示没有 GPU 辅助供电线或端头。'
        : <>该 PSU 型号资料记录 {cableCount ?? knownCableCount} 根独立 PCIe 线缆，{availableEnds === null ? '总端头数未由当前资料确认' : `${availableEnds} 个 6+2-pin（8-pin）端头`}。
          {topology.sourceUrl && <> <a href={topology.sourceUrl} target="_blank" rel="noreferrer">线束来源 ↗</a></>}</>}
    </p>}
    {familyMismatch && <p className="bad-text">当前线束家族与所选 PSU 不匹配。端头数量不能使不匹配的模块化线材变得可用。</p>}
    {!familyMismatch && insufficientIndependentCables && <p className="bad-text">已知线缆数不足。NVIDIA 指南要求该 FE 适配器由至少两根独立 PCIe 线缆供电；一根线上的两个分支端头不能算两根独立线。</p>}
    {!familyMismatch && !insufficientIndependentCables && insufficientEnds && <p className="bad-text">已知端头数少于显卡输入数，当前线束不能提供足够的 8-pin 端头。</p>}
    {!familyMismatch && requirement && topology && !insufficientIndependentCables && !insufficientEnds && availableEnds !== null && availableEnds !== undefined && <p>只比较已知端头总数，不代表逐头接好，也不代表供电负载、线材拓扑或厂商使用要求已通过核验。</p>}
    {requirement?.minimumIndependentPcieCables !== undefined && topology && availableEnds === null && !insufficientIndependentCables && <p>线缆根数达到所列下限，但端头数未核实，不能据此确认适配器接线完整。</p>}
    {adapterAssessment && <div className={`builder-gpu-adapter-assessment ${adapterAssessment.supported ? 'is-supported' : adapterAssessment.status === 'native-interface' ? 'is-native' : 'is-unverified'}`} aria-label="V34 双 8-pin 转接路径判定">
      <strong>V34 双 8-pin 转接路径</strong>
      <span>{adapterAssessment.evidenceLabel}</span>
      <p>{adapterAssessment.message}</p>
      {adapterAssessment.sourceUrl && <a href={adapterAssessment.sourceUrl} target="_blank" rel="noreferrer">线束证据来源 ↗</a>}
      <small>这里只核对目录中可追溯的数量与 PSU 家族；不表示实际插头已经连接，也不替代线材/负载安全检查。</small>
    </div>}
    <small>此处展示资料与判定依据。V34 的 4070 SUPER FE 转接兼容使用已核实的线材数量和家族；其它资料不参与评分。实体安装须遵循显卡和电源厂商手册。</small>
  </div>;
}
