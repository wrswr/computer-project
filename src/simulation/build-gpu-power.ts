import type { GpuPart, PowerCablingPart, PsuPart } from '../content/hardware.ts';
import type { HardwareCatalogVersion } from '../content/hardware.ts';

type VerifiedPcieHarness = {
  family: string;
  independentCables: number;
  eightPinEnds: number | null;
  sourceUrl: string;
};

export type VerifiedPcieHarnessDisplay = Pick<VerifiedPcieHarness, 'independentCables' | 'eightPinEnds' | 'sourceUrl'>;

const selectedHarnesses: Record<string, VerifiedPcieHarness> = {
  'power-cables-corsair-cv650-cp9020236': {
    family: 'corsair-cv650-cp9020236-na', independentCables: 1, eightPinEnds: 2,
    sourceUrl: 'https://www.corsair.com/us/en/p/psu/cp-9020236-na/cv-series-cv650-650-watt-80-plus-bronze-certified-psu-cp-9020236-na',
  },
  'power-cables-corsair-rm750x-2021-cp9020199': {
    family: 'corsair-rm750x-2021-cp9020199-na', independentCables: 2, eightPinEnds: null,
    sourceUrl: 'https://assets.corsair.com/image/upload/corsairmedia/sys_master/productcontent/WW_RMx_Series_2021_QSG_Web_AD.pdf',
  },
  'power-cables-seasonic-focus-plus-gold-750-ssr750fx': {
    family: 'seasonic-focus-plus-gold-750-ssr750fx', independentCables: 2, eightPinEnds: 4,
    sourceUrl: 'https://seasonic.com/wp-content/uploads/2024/04/FOCUS-GX-FX.pdf',
  },
};

const bundledPsuHarnesses: Record<string, VerifiedPcieHarness> = {
  'psu-corsair-cv650-cp9020236': selectedHarnesses['power-cables-corsair-cv650-cp9020236'],
  'psu-corsair-rm750x-2021-cp9020199': selectedHarnesses['power-cables-corsair-rm750x-2021-cp9020199'],
  'psu-seasonic-focus-plus-gold-750-ssr750fx': selectedHarnesses['power-cables-seasonic-focus-plus-gold-750-ssr750fx'],
};

export function getVerifiedPcieHarnessForPowerCabling(id: string): VerifiedPcieHarnessDisplay | undefined {
  const harness = selectedHarnesses[id];
  return harness ? { independentCables: harness.independentCables, eightPinEnds: harness.eightPinEnds, sourceUrl: harness.sourceUrl } : undefined;
}

export type Rtx4070SuperFeAdapterAssessment = {
  applicable: true;
  supported: boolean;
  status: 'supported' | 'native-interface' | 'missing-psu' | 'family-mismatch' | 'unknown-harness' | 'insufficient-cables' | 'unknown-ends' | 'insufficient-ends' | 'no-pcie-8-pin';
  independentCables?: number;
  eightPinEnds?: number | null;
  evidenceSource: 'selected-power-cabling' | 'psu-bundled-harness' | 'none';
  evidenceLabel: string;
  sourceUrl?: string;
  message: string;
};

function result(
  status: Rtx4070SuperFeAdapterAssessment['status'],
  evidenceSource: Rtx4070SuperFeAdapterAssessment['evidenceSource'],
  evidenceLabel: string,
  message: string,
  harness?: VerifiedPcieHarness,
): Rtx4070SuperFeAdapterAssessment {
  return {
    applicable: true,
    supported: status === 'supported',
    status,
    ...(harness ? { independentCables: harness.independentCables, eightPinEnds: harness.eightPinEnds, sourceUrl: harness.sourceUrl } : {}),
    evidenceSource,
    evidenceLabel,
    message,
  };
}

/** V34 evidence gate for the RTX 4070 SUPER Founders Edition's included 2×8-pin adapter. */
export function assessRtx4070SuperFeAdapterPath(input: {
  gpu?: GpuPart;
  psu?: PsuPart;
  powerCabling?: PowerCablingPart;
  challengeRequiresPowerCabling: boolean;
  catalogVersion: HardwareCatalogVersion;
}): Rtx4070SuperFeAdapterAssessment | undefined {
  const { gpu, psu, powerCabling, challengeRequiresPowerCabling, catalogVersion } = input;
  if (catalogVersion < 34 || gpu?.id !== 'gpu-rtx-4070-super-fe') return undefined;
  if (!psu) return result('missing-psu', 'none', '未选择可核实的 PSU', '未选择电源，无法核对随卡双 8-pin 转接器的供电来源。');

  if (psu.connectors.includes('12VHPWR')) {
    return result('native-interface', 'none', `${psu.name} 已列原生 12VHPWR 接口`, '该 PSU 目录列有显卡所需的原生 12VHPWR 类别；原生接口继续按既有规则核对，双 8-pin 转接路径不是本组合的必要条件。');
  }

  if (!psu.connectors.includes('8-pin')) {
    return result('no-pcie-8-pin', 'none', `${psu.name} 的目录未列 PCIe 8-pin`, '该适配路径需要电源提供 PCIe 8-pin 输出；目录没有此接口证据。');
  }

  let harness: VerifiedPcieHarness | undefined;
  let evidenceSource: Rtx4070SuperFeAdapterAssessment['evidenceSource'] = 'none';
  let evidenceLabel = '没有已核实的线束来源';

  if (challengeRequiresPowerCabling) {
    if (!powerCabling) {
      return result('unknown-harness', 'none', evidenceLabel, '本挑战要求选择线束，但当前没有线束选择；不能用 PSU 插座类别代替两根独立线缆与两个适配器输入的证据。');
    }
    harness = selectedHarnesses[powerCabling.id];
    evidenceSource = 'selected-power-cabling';
    evidenceLabel = `所选线束 · ${powerCabling.name}`;
    if (!harness) return result('unknown-harness', evidenceSource, evidenceLabel, '该线束型号没有可核实的独立 PCIe 线缆与端头组合，V34 不开放转接路径。');
    if (harness.family !== psu.cableFamily || !powerCabling.compatiblePsuCableFamilies.includes(psu.cableFamily)) {
      return result('family-mismatch', evidenceSource, evidenceLabel, '线束资料与 PSU 线材家族不一致；模块化线材不能因插头外观相同而跨型号使用。', harness);
    }
    if (powerCabling.gpuConnectors.includes('8-pin') === false || powerCabling.dedicatedGpuCables !== harness.independentCables) {
      return result('unknown-harness', evidenceSource, evidenceLabel, '目录线束字段与该 SKU 的已核实资料不一致，V34 不开放转接路径。', harness);
    }
  } else {
    harness = bundledPsuHarnesses[psu.id];
    evidenceSource = 'psu-bundled-harness';
    evidenceLabel = `PSU 原配线束资料 · ${psu.name}`;
    if (!harness) return result('unknown-harness', 'none', '未选择线束，且 PSU SKU 无已核实原配线束记录', '本挑战没有线束选择；只会读取精确 PSU SKU 的厂商原配线材资料。当前 PSU 无此证据，V34 不开放转接路径。');
    if (harness.family !== psu.cableFamily) {
      return result('family-mismatch', evidenceSource, evidenceLabel, 'PSU SKU 与记录的原配线材家族不一致，V34 不开放转接路径。', harness);
    }
  }

  if (harness.independentCables < 2) {
    return result('insufficient-cables', evidenceSource, evidenceLabel, `资料只确认 ${harness.independentCables} 根独立 PCIe 线缆；NVIDIA 要求至少 2 根。`, harness);
  }
  if (harness.eightPinEnds === null) {
    return result('unknown-ends', evidenceSource, evidenceLabel, `资料确认 ${harness.independentCables} 根独立线缆，但没有确认 8-pin 端头总数，不能证明两个转接器输入都可供电。`, harness);
  }
  if (harness.eightPinEnds < 2) {
    return result('insufficient-ends', evidenceSource, evidenceLabel, `资料只确认 ${harness.eightPinEnds} 个 8-pin 端头，少于适配器的 2 个输入。`, harness);
  }

  return result('supported', evidenceSource, evidenceLabel, `已核实 ${harness.independentCables} 根独立 PCIe 线缆和 ${harness.eightPinEnds} 个 8-pin 端头，满足此适配器的数量要求。`, harness);
}
