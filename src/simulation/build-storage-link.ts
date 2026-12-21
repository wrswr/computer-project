import {
  getHardwarePart,
  CURRENT_HARDWARE_CATALOG_VERSION,
  type BuildSelection,
  type HardwareCatalogVersion,
} from '../content/hardware.ts';

export type BuildStorageLink =
  | { valid: false; reason: string }
  | {
    valid: true;
    protocol: 'SATA' | 'NVMe';
    advertisedReadMb: number;
    readBasis: 'manufacturer-sequential' | 'teaching';
    linkLimitMb: number;
    effectiveReadMb: number;
    description: string;
  };

/** V19 teaching ceilings for a SATA 6 Gb/s link and PCIe x4 links, in decimal MB/s. */
const linkCeilingsMb = { sata: 600, 3: 3900, 4: 7800 } as const;

export function resolveBuildStorageLink(
  selection: BuildSelection,
  catalogVersion: HardwareCatalogVersion = CURRENT_HARDWARE_CATALOG_VERSION,
): BuildStorageLink {
  const drive = getHardwarePart('storage', selection.storage, catalogVersion);
  const board = getHardwarePart('motherboard', selection.motherboard, catalogVersion);
  if (!drive || !board) return { valid: false, reason: '缺少所选硬盘或主板的目录信息。' };
  let linkLimitMb: number;
  let description: string;
  if (drive.interface === 'SATA') {
    if (board.sataPorts < 1) return { valid: false, reason: 'SATA 硬盘需要主板 SATA 数据口和电源供电。' };
    linkLimitMb = linkCeilingsMb.sata;
    description = 'SATA 6 Gb/s 教学链路';
  } else {
    if (board.m2Slots < 1) return { valid: false, reason: '主板没有可用的 M.2 插槽。' };
    if (!drive.pcieGeneration || !board.m2PcieGeneration) {
      return { valid: false, reason: '目录未确认硬盘或主板主 M.2 插槽的 PCIe 代际，请选择标明代际的教学板和硬盘。' };
    }
    const generation = Math.min(drive.pcieGeneration, board.m2PcieGeneration) as 3 | 4;
    linkLimitMb = linkCeilingsMb[generation];
    description = `NVMe · PCIe ${generation}.0 x4，按硬盘与主插槽较低代际协商`;
  }
  return {
    valid: true,
    protocol: drive.interface === 'SATA' ? 'SATA' : 'NVMe',
    advertisedReadMb: drive.readSpeedMb,
    readBasis: drive.readSpeedBasis === 'manufacturer-sequential' ? 'manufacturer-sequential' : 'teaching',
    linkLimitMb,
    effectiveReadMb: Math.min(drive.readSpeedMb, linkLimitMb),
    description,
  };
}
