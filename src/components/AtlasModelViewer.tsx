import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { useRenderProfile } from '../scene/render-quality';
import type { ViewCommand } from '../scene/AtlasHardwareViewer';
import type { SimulationComponentId } from '../simulation/engine';
import type { AtlasModelStatus } from '../scene/AtlasNamedHardwareModel';
import { b660Groups, boardGroups, type BoardGroup, type BoardGroupId } from '../scene/atlas-board-groups';
import { atlasCpuFitFor, type CpuFitStage } from '../scene/atlas-cpu-fit';
import { atlasCatalogParts, isAtlasModelCategory, namedAtlasPath, referenceAtlasModels } from './atlas-model-catalog';
import type { CpuPart, StoragePart } from '../content/hardware';
import './AtlasModelViewer.css';

const Viewer = lazy(() => import('../scene/AtlasHardwareViewer'));
const supported = new Set<string>(['cpu', 'gpu', 'memory', 'storage', 'motherboard', 'cooling', 'power', 'case', 'battery', 'rtc', 'network']);
const kingstonMemoryId = 'memory-kingston-kf432c16bb1k2-32';
const originalStudioBoardId = 'reference-pc-world-am5-studio';
const kingstonFinePath = 'models/kingston-kf432c16bb1k2-preview/memory-pbr.glb';
// Reference-only model, intentionally outside the playable hardware catalog.
type ReferenceModel = {
  id: string; name: string; summary: string; detail: string; specSourceUrl: string;
  specCheckedAt?: string; path: string; detailPath?: string; fineDetailPath?: string;
  initialQuaternion?: [number, number, number, number];
  groups?: readonly BoardGroup[];
};
const referenceHyperxPhoto: ReferenceModel = {
  id: 'reference-hyperx-fury-ddr4-photo',
  name: 'HyperX Fury DDR4 · 实拍纹理样件',
  summary: 'HX432C16FB4AK2/32 实拍单条外观 · 独立观察样件',
  detail: '正反面使用实拍照片纹理，边缘和触点为近似几何。斜视细节与实际散热片厚度仍有差异。此样件不参与装机兼容与评分。',
  specSourceUrl: '',
  path: referenceAtlasModels['reference-hyperx-fury-ddr4-photo'].path,
};
const referenceRyzen9700xStudy: ReferenceModel = {
  id: 'reference-ryzen-7-9700x-photo-study',
  name: 'AMD Ryzen 7 9700X · 原创外观样件',
  summary: 'AM5 · 9700X 型号外观教学近似 · 独立图鉴参考',
  detail: '按 AM5 封装比例制作的原创程序化外壳样件，不是实物扫描或 AMD 官方 CAD。顶盖、边缘凹口、厚度、贴片、焊盘和刻字均为近似；底部焊盘不是针脚定义。样件不参与装机、兼容判定或评分。',
  specSourceUrl: 'https://www.amd.com/en/products/processors/desktops/ryzen/9000-series/amd-ryzen-7-9700x.html',
  path: referenceAtlasModels['reference-ryzen-7-9700x-photo-study'].path,
};
const referenceCorsairPhoto: ReferenceModel = {
  id: 'reference-corsair-mp400-photo',
  name: 'Corsair MP400 · 实拍纹理样件',
  summary: '4 TB · M.2 2280 NVMe 实拍单盘外观 · 独立观察样件',
  detail: '正反面使用实拍照片纹理，板边、缺口和触点为近似几何。斜视与真实元件厚度存在差异。此样件不参与装机兼容与评分。',
  specSourceUrl: '',
  path: referenceAtlasModels['reference-corsair-mp400-photo'].path,
};
const referenceGigabyteRtx3090Photo: ReferenceModel = {
  id: 'reference-gigabyte-rtx3090-eagle-photo',
  name: 'Gigabyte RTX 3090 Eagle OC 24G · 实拍纹理样件',
  summary: '独立观察样件 · 24 GB GDDR6X · 三风扇',
  detail: '正反面照片映射到卡体表面，照片透视无法充当精确 CAD。风扇、卡体厚度、PCIe 边缘、双 8-pin 外壳与挡板为独立近似几何。仅代表此参考样件，不参与其它 GPU 型号的外观、装机兼容或评分。',
  specSourceUrl: 'https://www.gigabyte.com/Graphics-Card/GV-N3090EAGLE-OC-24GD/sp',
  path: referenceAtlasModels['reference-gigabyte-rtx3090-eagle-photo'].path,
};
const referenceRadeonRx6800XtPhoto: ReferenceModel = {
  id: 'reference-radeon-rx6800xt-photo',
  name: 'AMD Radeon RX 6800 XT 公版 · 照片参考样件',
  summary: '独立照片参考 · 正反面照片映射 · 未验收近似几何',
  detail: '仅代表 AMD Radeon RX 6800 XT 公版照片参考，不映射到 RX 6600、RX 6600 XT、其它 RX 6800 XT 品牌卡或装机目录型号。体厚、风扇外缘、PCIe 接触条、挡板凹位与上缘散热鳍片由近似几何构成。',
  specSourceUrl: '',
  path: referenceAtlasModels['reference-radeon-rx6800xt-photo'].path,
};
const referenceAsusDualRx6600XtPhoto: ReferenceModel = {
  id: 'reference-asus-dual-rx6600xt-photo',
  name: 'ASUS Dual Radeon RX 6600 XT OC · 照片参考样件',
  summary: 'Dual-RX6600XT-O8G · 正面照片投影 · 背面近似几何',
  detail: '仅代表 ASUS Dual Radeon RX 6600 XT OC 8GB 参考样件，不映射到其它 RX 6600/6600 XT 或品牌型号。正面使用授权照片投影，背板为几何近似。样件未通过资产 QA，不代表装配净空或兼容性结论，也不参与评分。',
  specSourceUrl: 'https://www.asus.com/motherboards-components/graphics-cards/dual/dual-rx6600xt-o8g/techspec/',
  path: referenceAtlasModels['reference-asus-dual-rx6600xt-photo'].path,
};
const referenceSurovicGeforceRtx3080: ReferenceModel = {
  id: 'reference-surovic-geforce-rtx3080',
  name: 'GeForce RTX 3080 Graphics Card · 独立参考样件',
  summary: '第三方 GLB · 未验收 · 不属于可玩硬件目录',
  detail: '此为独立观察的 GeForce RTX 3080 参考模型，不映射到任何游戏目录选件，不用于主装配、兼容判断或评分。来源 GLB 与 Sketchfab 原作的对应关系仅依据上游仓库的 README 映射，未独立与作者托管的原始二进制比对。',
  specSourceUrl: 'https://sketchfab.com/3d-models/geforce-rtx-3080-graphics-card-8b947ee1bf7a4e3d8ffa1c24893ac160',
  path: referenceAtlasModels['reference-surovic-geforce-rtx3080'].path,
  // qAtlas * inverse(qPreview glTF) transfers the adjusted Blender preview
  // camera pose to the atlas default view, including its local -90° roll.
  // Store a quaternion so Three Euler order cannot change the pose.
  initialQuaternion: [0.5769785694, -0.1847218719, 0.3995197658, 0.6880098235],
};
const referenceNoctuaNhD14Photo: ReferenceModel = {
  id: 'reference-noctua-nh-d14-photo',
  name: 'Noctua NH-D14 · 照片纹理教学样件',
  summary: '双塔风冷 · 120 mm + 140 mm 风扇 · 独立观察样件',
  detail: '对应 Noctua NH-D14 外观参考，不代表当前具体装机散热器或已验证的平台兼容性。鳍片、热管、扣具和尺寸为近似几何，风扇正面局部使用照片投影。样件未通过资产 QA，不参与兼容评分。',
  specSourceUrl: 'https://www.noctua.at/en/products/nh-d14/specifications',
  path: referenceAtlasModels['reference-noctua-nh-d14-photo'].path,
};
const galleryBoardId = 'studio-msi-b650m-front';
const studioBoards: ReferenceModel[] = [{
  id: galleryBoardId, name: 'MSI PRO B650M-A WIFI · 正面', path: 'models/msi-pro-b650m-a-wifi-preview/gallery-front.glb',
  specSourceUrl: 'https://www.msi.com/Motherboard/PRO-B650M-A-WIFI/Gallery',
  initialQuaternion: [Math.SQRT1_2, 0, 0, Math.SQRT1_2],
  summary: '参考微星官方正面与斜视图建模 · AM5 插座保留保护盖。',
  detail: '找出左上角的 8 针与 4 针供电插座、右侧四条内存槽、下缘与侧面的 SATA 接口。'
}, {
  id: 'studio-v3-board', name: '通用示意 · 主板', path: 'models/atx-studio-v3/board.glb', specSourceUrl: '',
  summary: '沿 CPU 左侧找一列 R22 电感和圆柱形电容。电感平滑电流，电容帮助稳定电压。',
  detail: '右侧四条长槽安装内存。CPU 下方横放的是 M.2 固态硬盘。'
}, {
  id: 'studio-v3-wired', name: '通用示意 · 开侧板整机', path: 'models/atx-studio-v3/wired-v5.glb', specSourceUrl: '',
  summary: '从右侧 24 针主供电线开始，沿主板上缘找到 CPU 供电，再看显卡上方的独立供电。',
  detail: 'CPU 和显卡的 8 针插头用途不同，不能混用。这里只展示机箱正面可见的线段。'
}];
const referenceBoards: ReferenceModel[] = [...studioBoards, {
  id: 'reference-msi-pro-b650m-a-wifi',
  name: 'MSI PRO B650M-A WIFI',
  summary: '独立参考型号 · micro-ATX · AM5',
  detail: '观察 CPU 插座、DDR5 插槽、PCIe、M.2 和后置接口的相对位置。模型为教学近似，尺寸与接线以厂商资料为准。此型号不参与装机评分。',
  specSourceUrl: 'https://www.msi.com/Motherboard/PRO-B650M-A-WIFI/Specification',
  specCheckedAt: undefined as string | undefined,
  path: referenceAtlasModels['reference-msi-pro-b650m-a-wifi'].path,
  detailPath: 'models/msi-pro-b650m-a-wifi-preview/motherboard-semantic.glb',
  fineDetailPath: 'models/msi-pro-b650m-a-wifi-preview/motherboard-semantic-pbr.glb',
  groups: boardGroups,
}, {
  id: 'reference-asus-rog-strix-b550f',
  name: 'ASUS ROG Strix B550-F Gaming · MUSHROOM_BUILDS 参考模型',
  summary: 'AMD B550 · AM4 · ATX · CC BY 4.0 独立参考',
  detail: '由 MUSHROOM_BUILDS 发布的 ASUS ROG Strix B550-F Gaming 参考模型。仅供手动独立观察，不映射到游戏装机选件，也不代表 AM5、兼容性或评分。源资产背面纹理存在混淆记录，背面细节需谨慎观察。',
  specSourceUrl: 'https://sketchfab.com/3d-models/asus-strix-b-550-f-gaming-motherboard-realistic-3eba5f45bed74fbeb2647de38047000f',
  path: referenceAtlasModels['reference-asus-rog-strix-b550f'].path,
}, {
  id: 'reference-pc-world-am5-studio',
  name: 'PC WORLD AM5 Studio · 原创概念板',
  summary: '原创概念样件 · ATX 近似布局 · 可旋转观察',
  detail: '原创程序化主板概念渲染模型。走线、接口、元件与 AM5 插槽用于结构视觉演示，不对应真实厂商 SKU 或精确电路图，不用于规格、兼容性、维修判断或评分。可手动切换基础 GLB 与 PBR 候选。PBR 微表面、UV 接缝及实时性能尚未在引擎中验证。',
  specSourceUrl: '',
  path: referenceAtlasModels['reference-pc-world-am5-studio'].path,
  fineDetailPath: referenceAtlasModels['reference-pc-world-am5-studio'].fineDetailPath,
}, {
  id: 'reference-msi-pro-b660m-a-ddr4',
  name: 'MSI PRO B660M-A DDR4',
  summary: '独立参考型号 · micro-ATX · LGA1700',
  detail: '观察长方形 CPU 压框、DDR4 插槽、PCIe 与 M.2 的位置。M2_2 使用 SATA SSD 时 SATA8 不可用，具体以手册为准。此型号不参与装机评分。',
  specSourceUrl: 'https://www.msi.com/Motherboard/PRO-B660M-A-DDR4/Specification',
  path: referenceAtlasModels['reference-msi-pro-b660m-a-ddr4'].path,
  detailPath: 'models/msi-pro-b660m-a-ddr4-preview/motherboard-semantic.glb',
  groups: b660Groups,
}, {
  id: 'reference-asus-rog-z390f-photo',
  name: 'ASUS ROG Strix Z390-F Gaming · 实拍纹理样件',
  summary: 'ATX · Intel Z390 · LGA1151 · DDR4 · 独立参考',
  detail: '板面采用裁切后的实拍照片，插座、DIMM 和部分 PCIe 槽为近似几何。散热片与后置接口主要由照片呈现，背面为示意基板。此样件不参与装机兼容与评分。',
  specSourceUrl: 'https://dlcdnets.asus.com/pub/ASUS/mb/LGA1151/ROG_STRIX_Z390-F_GAMING/E14842_ROG_STRIX_Z390-F_GAMING_UM_V2_WEB.pdf',
  path: referenceAtlasModels['reference-asus-rog-z390f-photo'].path,
}];
const referenceBattery: ReferenceModel = {
  id: 'reference-dell-7490-battery',
  name: 'Dell Latitude 7490 · KG7VF',
  summary: '独立参考型号 · 60 Wh · 四芯',
  detail: '观察封装、固定耳、线束与保护板。内部电芯及接头为教学示意，针序与尺寸以厂商资料为准。此型号不参与游戏电池兼容与评分。',
  specSourceUrl: 'https://www.dell.com/en-gb/shop/-/apd/-/kg7vf/KG7VF',
  path: referenceAtlasModels['reference-dell-7490-battery'].path,
};
const referenceLenovoBattery: ReferenceModel = {
  id: 'reference-thinkpad-t14-gen2-battery',
  name: 'ThinkPad T14 Gen 2 · 内置电池研究样件',
  summary: 'Lenovo 官方规格 50 Wh · 内置锂聚合物电池',
  detail: '观察扁平封装、固定耳与主板线束连接器。外形和尺寸为教学近似，内部电芯仅作分区示意，不代表精确结构或接线。此型号不参与游戏兼容和评分。',
  specSourceUrl: 'https://psref.lenovo.com/syspool/Sys/PDF/ThinkPad/ThinkPad_T14_Gen_2_Intel/ThinkPad_T14_Gen_2_Intel_Spec.pdf',
  path: referenceAtlasModels['reference-thinkpad-t14-gen2-battery'].path,
};
const referenceCoinCell: ReferenceModel = {
  id: 'reference-cr2032-rtc-holder',
  name: 'CR2032 RTC 电池座样件',
  summary: '通用教学样件 · 直径 20 mm · 厚度 3.2 mm',
  detail: '独立三点限位电池座样件。正极面朝上，负极底面朝下；弹片侧为取放示意方向。不是 MSI 主板的实物电池座或已验证替换件。',
  specSourceUrl: 'https://energizer.com/wp-content/uploads/2025/01/cr2032.pdf',
  path: referenceAtlasModels['reference-cr2032-rtc-holder'].path,
};
const referenceGpuMemory: ReferenceModel = {
  id: 'reference-gpu-memory-study',
  name: 'GPU 核心与显存剖面样件',
  summary: '通用教学样件 · 非 RTX 4060 PCB 复刻',
  detail: '可选中中央核心或周围的显存封装。4 颗封装和装饰走线仅用于看清相对关系，不能用来推算任何显卡的真实颗粒数量、针脚或电路布局。',
  specSourceUrl: 'https://www.msi.com/Graphics-Card/GeForce-RTX-4060-VENTUS-2X-BLACK-8G-OC/Specification',
  path: referenceAtlasModels['reference-gpu-memory-study'].path,
};
const referenceIntegratedGraphics: ReferenceModel = {
  id: 'reference-integrated-graphics-path',
  name: '处理器集显路径 · 平台样例',
  summary: 'CPU 图形单元 + 主板视频输出 · 不含独立显卡',
  detail: '以下 CPU 与主板是可切换的具体参考样例，不代表所有集显平台的统一外形、接口或性能。',
  specSourceUrl: '',
  path: namedAtlasPath('cpu', 'cpu-r5-8600g') ?? '',
};
const integratedCpuExampleIds = new Set(['cpu-r5-7500f', 'cpu-r5-8600g', 'cpu-i5-12400']);
const integratedCpuExamples = atlasCatalogParts('cpu').filter((part): part is CpuPart =>
  part.category === 'cpu' && integratedCpuExampleIds.has(part.id) && Boolean(namedAtlasPath('cpu', part.id)));
const defaultIntegratedCpuId = 'cpu-r5-8600g';
const storageAppearanceModels: Record<StoragePart['interface'], { name: string; path?: string }> = {
  SATA: { name: 'Samsung 870 EVO · 2.5 英寸 SATA 外形参考', path: namedAtlasPath('storage', 'storage-samsung-870-evo-1tb') },
  'M.2 NVMe': { name: 'WD Blue SN580 · M.2 NVMe 外形参考', path: namedAtlasPath('storage', 'storage-wd-sn580-1tb') },
};
type PowerConnectorSelection = 'atx24' | 'eps8' | 'pcie6plus2' | '12v2x6';
const powerConnectorTitles: Record<PowerConnectorSelection, string> = {
  atx24: '主板 ATX 24-pin',
  eps8: 'CPU/EPS 4+4 / 8-pin',
  pcie6plus2: '显卡 PCIe 6+2-pin',
  '12v2x6': '显卡 12V-2×6',
};
const referencePowerConnectorStudy: ReferenceModel = {
  id: 'reference-power-connector-study',
  name: 'PC 供电接口对照样件',
  summary: '通用教学样件 · 四类端子形状对照',
  detail: '样件展示主板主供电、CPU/EPS 与两种显卡辅助供电端子的外形和卡扣。配对外壳只用于识别方向，不提供针序或电缆兼容判定。',
  specSourceUrl: 'https://cdrdv2-public.intel.com/613768/613768_2.11.pdf',
  path: referenceAtlasModels['reference-power-connector-study'].path,
};
const referenceGenericLegacyPsu: ReferenceModel = {
  id: 'reference-generic-legacy-psu-photo-study',
  name: '通用旧式 ATX 电源教学插画',
  summary: '独立观察 · 外壳、风扇、交流输入与固定线束',
  detail: '几何示意，不对应可确认的具体型号；不参与装机、兼容判定或评分。仅呈现外观，不含 PSU 内部或维修步骤。',
  specSourceUrl: '',
  path: referenceAtlasModels['reference-generic-legacy-psu-photo-study'].path,
};

export function AtlasModelViewer({ partId, name, initialModelId, initiallyOpen = false, onExit }: { partId: string; name: string; initialModelId?: string; initiallyOpen?: boolean; onExit?: () => void }) {
  const [open, setOpen] = useState(initiallyOpen);
  const [command, setCommand] = useState<ViewCommand | null>(null);
  const [modelId, setModelId] = useState(() => initialModelId ?? (partId === 'battery' ? referenceBattery.id : partId === 'rtc' ? referenceCoinCell.id : ''));
  const [status, setStatus] = useState<AtlasModelStatus>('loading');
  const [attempt, setAttempt] = useState(0);
  const [boardDetail, setBoardDetail] = useState(false);
  const [boardSelection, setBoardSelection] = useState<BoardGroupId | null>(null);
  const [detailFailed, setDetailFailed] = useState(false);
  const [fineMaterial, setFineMaterial] = useState(false);
  const [fineFailed, setFineFailed] = useState(false);
  const [cpuStage, setCpuStage] = useState<CpuFitStage | null>(null);
  const [coinCellStage, setCoinCellStage] = useState<'seated' | 'lifted'>('seated');
  const [coinCellPowerOffAcknowledged, setCoinCellPowerOffAcknowledged] = useState(false);
  const [gpuSelection, setGpuSelection] = useState<'core' | 'vram' | null>(null);
  const [integratedCpuId, setIntegratedCpuId] = useState(defaultIntegratedCpuId);
  const [integratedFocus, setIntegratedFocus] = useState<'cpu' | 'board'>('cpu');
  const [powerConnectorSelection, setPowerConnectorSelection] = useState<PowerConnectorSelection | null>(null);
  const [originalPhotoOpen, setOriginalPhotoOpen] = useState(false);
  const [originalPhotoView, setOriginalPhotoView] = useState<'overview' | 'socket'>('overview');
  const [originalPhotoZoom, setOriginalPhotoZoom] = useState(1);
  const [originalPhotoFailed, setOriginalPhotoFailed] = useState(false);
  const [cpuStatus, setCpuStatus] = useState<AtlasModelStatus>('loading');
  const [cpuAttempt, setCpuAttempt] = useState(0);
  const [am4SocketView, setAm4SocketView] = useState(false);
  const [am4SocketFailed, setAm4SocketFailed] = useState(false);
  const handleStatus = useCallback((next: AtlasModelStatus) => {
    if (fineMaterial && next === 'failed') {
      setFineMaterial(false);
      setFineFailed(true);
      setStatus('loading');
    } else if (boardDetail && next === 'failed') {
      setBoardDetail(false);
      setBoardSelection(null);
      setCpuStage(null);
      setDetailFailed(true);
      setStatus('loading');
    } else setStatus(next);
    if (next === 'failed') {
      setCoinCellStage('seated');
      setGpuSelection(null);
      setPowerConnectorSelection(null);
    }
  }, [boardDetail, fineMaterial]);
  const handleCpuStatus = useCallback((next: AtlasModelStatus) => {
    setCpuStatus(next);
    if (next === 'failed') setCpuStage(null);
  }, []);
  const profile = useRenderProfile();
  useEffect(() => {
    if (am4SocketView && status === 'failed') {
      setAm4SocketView(false);
      setAm4SocketFailed(true);
      setStatus('loading');
      setAttempt(value => value + 1);
      setCommand(null);
    }
  }, [am4SocketView, status]);
  useEffect(() => {
    setCpuStage(null);
    if (profile.resolved === 'performance') {
      setCoinCellStage('seated');
      setCoinCellPowerOffAcknowledged(false);
    }
  }, [profile.resolved]);
  if (!supported.has(partId)) return null;
  const category = isAtlasModelCategory(partId) ? partId : undefined;
  const catalog = category ? atlasCatalogParts(category) : [];
  const selectedStorage = category === 'storage'
    ? catalog.find(part => part.id === modelId) as StoragePart | undefined
    : undefined;
  const selectedStorageModelPath = category ? namedAtlasPath(category, modelId) : undefined;
  const storageAppearanceReference = selectedStorage && !selectedStorageModelPath
    ? storageAppearanceModels[selectedStorage.interface]
    : undefined;
  const selectedReference = partId === 'memory' && modelId === referenceHyperxPhoto.id ? referenceHyperxPhoto
    : partId === 'cpu' && modelId === referenceRyzen9700xStudy.id ? referenceRyzen9700xStudy
    : partId === 'storage' && modelId === referenceCorsairPhoto.id ? referenceCorsairPhoto
    : partId === 'gpu' && modelId === referenceGigabyteRtx3090Photo.id ? referenceGigabyteRtx3090Photo
    : partId === 'gpu' && modelId === referenceRadeonRx6800XtPhoto.id ? referenceRadeonRx6800XtPhoto
    : partId === 'gpu' && modelId === referenceAsusDualRx6600XtPhoto.id ? referenceAsusDualRx6600XtPhoto
    : partId === 'gpu' && modelId === referenceSurovicGeforceRtx3080.id ? referenceSurovicGeforceRtx3080
    : partId === 'cooling' && modelId === referenceNoctuaNhD14Photo.id ? referenceNoctuaNhD14Photo
    : partId === 'motherboard' ? referenceBoards.find(board => board.id === modelId)
    : partId === 'battery' && modelId === referenceBattery.id ? referenceBattery
      : partId === 'battery' && modelId === referenceLenovoBattery.id ? referenceLenovoBattery
      : partId === 'rtc' && modelId === referenceCoinCell.id ? referenceCoinCell
        : partId === 'gpu' && modelId === referenceGpuMemory.id ? referenceGpuMemory
          : partId === 'gpu' && modelId === 'gpu-integrated' ? referenceIntegratedGraphics
          : partId === 'power' && modelId === referencePowerConnectorStudy.id ? referencePowerConnectorStudy
            : partId === 'power' && modelId === referenceGenericLegacyPsu.id ? referenceGenericLegacyPsu : undefined;
  const selected = selectedReference ?? catalog.find(part => part.id === modelId);
  const studio = studioBoards.find(board => board === selectedReference);
  const groups = selectedReference?.groups ?? [];
  const comparison = boardDetail && partId === 'motherboard'
    ? referenceBoards.find(board => board.id !== modelId && board.detailPath) : undefined;
  const fanStudy = selectedReference?.id === referenceRadeonRx6800XtPhoto.id;
  const finePath = fanStudy ? 'models/radeon-rx6800xt-photo-study/fans.glb' : modelId === kingstonMemoryId ? kingstonFinePath
    : selectedReference?.id === originalStudioBoardId ? selectedReference.fineDetailPath
    : boardDetail ? selectedReference?.fineDetailPath : undefined;
  const integratedCpu = integratedCpuExamples.find(cpu => cpu.id === integratedCpuId) ?? integratedCpuExamples[0];
  const integratedBoard = integratedCpu?.socket === 'LGA1700'
    ? referenceBoards.find(board => board.id === 'reference-msi-pro-b660m-a-ddr4')
    : referenceBoards.find(board => board.id === 'reference-msi-pro-b650m-a-wifi');
  const integratedPath = integratedFocus === 'cpu'
    ? (integratedCpu && namedAtlasPath('cpu', integratedCpu.id))
    : integratedBoard?.path;
  const isIntegratedGraphicsReference = partId === 'gpu' && modelId === 'gpu-integrated';
  const standardPath = modelId === 'cpu-r5-5600g' && am4SocketView ? referenceAtlasModels['reference-am4-pga-socket-study'].path
    : isIntegratedGraphicsReference ? integratedPath
    : selectedReference?.detailPath && boardDetail
    ? selectedReference.detailPath
    : selectedReference?.path ?? selectedStorageModelPath ?? storageAppearanceReference?.path;
  const retentionActive = selectedReference?.id === 'reference-msi-pro-b660m-a-ddr4' &&
    cpuStage !== null && cpuStage !== 'selected';
  const modelPath = retentionActive
    ? 'models/msi-pro-b660m-a-ddr4-preview/motherboard-retention.glb'
    : fineMaterial && finePath ? finePath : standardPath;
  const cpuFit = boardDetail && open && profile.resolved !== 'performance' && selectedReference
    ? atlasCpuFitFor(selectedReference.id, modelPath, boardSelection) : undefined;
  const cpuReady = status === 'ready' && cpuStatus === 'ready';
  function selectBoardGroup(group: BoardGroupId | null) {
    if (group !== boardSelection) setCpuStage(null);
    setBoardSelection(group);
  }
  function send(action: ViewCommand['action']) { setCommand(previous => ({ id: (previous?.id ?? 0) + 1, action })); }
  return <section className="atlas-model-viewer" data-studio-v3={studio ? "true" : undefined}>
    <strong>{name} · 3D 近看</strong>
    <p>旋转观察部件外形与接口。专属模型依据型号外观制作，内部结构与尺寸细节为教学近似。</p>
    {partId === 'network' && <div className="atlas-model-viewer__spec">
      <strong>通用 PCIe 网卡 · 结构示意</strong>
      <p>可旋转观察 RJ45 金属屏蔽口、控制器封装和 PCIe 金手指。独立 PCIe 网卡是插入扩展槽的板卡；集成网卡通常位于主板上，通过主板后置 RJ45 口连接，不会有独立 PCIe 金手指。该外观是通用教学样件，不代表具体型号或速率。</p>
    </div>}
    {(catalog.length > 0 || partId === 'motherboard' || partId === 'battery' || partId === 'rtc' || partId === 'power') && <label className="atlas-model-viewer__select">观察型号
      <select value={modelId} onChange={event => {
        setOriginalPhotoOpen(false); setModelId(event.target.value); setStatus('loading'); setCommand(null); setAttempt(0);
        setBoardDetail(false); setBoardSelection(null); setDetailFailed(false);
        setFineMaterial(event.target.value === kingstonMemoryId); setFineFailed(false);
        setCpuStage(null);
        setAm4SocketView(false); setAm4SocketFailed(false);
        setCoinCellStage('seated'); setCoinCellPowerOffAcknowledged(false);
        setGpuSelection(null);
        setIntegratedFocus('cpu');
        setPowerConnectorSelection(null);
      }}>
        <option value="">通用结构示意</option>
        {catalog.map(part => <option key={part.id} value={part.id}>{part.name}{category && namedAtlasPath(category, part.id) ? ' · 专属模型' : part.category === 'storage' ? ` · ${part.interface} 外形参考` : ' · 通用示意'}</option>)}
        {partId === 'cpu' && <option value={referenceRyzen9700xStudy.id}>{referenceRyzen9700xStudy.name} · 独立参考</option>}
        {partId === 'motherboard' && referenceBoards.map(board => <option key={board.id} value={board.id}>{board.name} · 独立参考</option>)}
        {partId === 'memory' && <option value={referenceHyperxPhoto.id}>{referenceHyperxPhoto.name} · 独立参考</option>}
        {partId === 'storage' && <option value={referenceCorsairPhoto.id}>{referenceCorsairPhoto.name} · 独立参考</option>}
        {partId === 'cooling' && <option value={referenceNoctuaNhD14Photo.id}>{referenceNoctuaNhD14Photo.name} · 独立参考</option>}
        {partId === 'battery' && <>
          <option value={referenceBattery.id}>{referenceBattery.name} · 独立参考</option>
          <option value={referenceLenovoBattery.id}>{referenceLenovoBattery.name} · 独立参考</option>
        </>}
        {partId === 'rtc' && <option value={referenceCoinCell.id}>{referenceCoinCell.name} · 通用样件</option>}
        {partId === 'gpu' && <option value={referenceGpuMemory.id}>{referenceGpuMemory.name} · 通用样件</option>}
        {partId === 'gpu' && <option value={referenceGigabyteRtx3090Photo.id}>{referenceGigabyteRtx3090Photo.name} · 独立参考</option>}
        {partId === 'gpu' && <option value={referenceRadeonRx6800XtPhoto.id}>{referenceRadeonRx6800XtPhoto.name} · 独立参考</option>}
        {partId === 'gpu' && <option value={referenceAsusDualRx6600XtPhoto.id}>{referenceAsusDualRx6600XtPhoto.name} · 独立参考</option>}
        {partId === 'gpu' && <option value={referenceSurovicGeforceRtx3080.id}>{referenceSurovicGeforceRtx3080.name} · 独立参考</option>}
        {partId === 'power' && <option value={referencePowerConnectorStudy.id}>{referencePowerConnectorStudy.name} · 通用样件</option>}
        {partId === 'power' && <option value={referenceGenericLegacyPsu.id}>{referenceGenericLegacyPsu.name} · 独立参考</option>}
      </select>
    </label>}
    {studio && <div className="atlas-model-viewer__controls" role="group" aria-label="观察主板与接线">
      {studioBoards.map(board => <button key={board.id} type="button" aria-pressed={studio === board} onClick={() => {
        setOpen(true);
        if (studio === board) return;
        setModelId(board.id); setStatus('loading'); setAttempt(0); setCommand(null);
      }}>{board.name}</button>)}
    </div>}
    {selected && <div className="atlas-model-viewer__spec">
      <strong>{selected.name}</strong><span>{selected.summary}</span><small>{selected.detail}</small>
      {partId === 'motherboard' && selectedReference && !studio && <small>从板面观察插槽，旋转查看背面与后置 I/O。模型保留导出的轴向和比例。</small>}
      {studio?.id === galleryBoardId ? <small>
        独立参考板，不代表本局选件。背面与遮挡处未复原。高度、细小元件和针脚为近似，接线请查手册。{' '}
        <a href={studio.specSourceUrl} target="_blank" rel="noreferrer">对照微星官方图集 ↗</a>
      </small> : studio ? <small>独立教学样机，保留本局选件和装配进度。丝印、走线与接口为示意。</small> : selected.id === 'cpu-r5-5600g' ? <div>
        <small>AMD Ryzen 5 5600G 型号专属原创教学外观样件。上盖、基板尺寸和厚度为规格参照下的近似。底部为规则 PGA 针阵示意，不对应真实 AM4 针位图、数量或防呆位置；不要据此进行真实安装或针脚维修。模型不参与兼容判定或评分。</small>
        <a href="https://www.amd.com/en/products/apu/amd-ryzen-5-5600g" target="_blank" rel="noreferrer">AMD Ryzen 5 5600G 官方产品资料 ↗</a>{' · '}
        <a href="https://www.amd.com/en/products/processors/chipsets/am4.html" target="_blank" rel="noreferrer">AMD AM4 平台资料 ↗</a>{' · '}
        <a href={`${import.meta.env.BASE_URL}models/ryzen-5600g-am4-pga-study/ATTRIBUTION.md`} target="_blank" rel="noreferrer">模型来源与限制 ↗</a>
        <div className="atlas-model-viewer__controls" role="group" aria-label="AM4 插座观察步骤">
          <button type="button" aria-pressed={am4SocketView} onClick={() => {
            if (!am4SocketView) {
              setAm4SocketView(true); setAm4SocketFailed(false); setOpen(true);
              setStatus('loading'); setAttempt(value => value + 1); setCommand(null);
            }
          }}>1 · 查看 AM4 插座</button>
          <button type="button" aria-pressed={!am4SocketView} onClick={() => {
            if (am4SocketView) {
              setAm4SocketView(false); setOpen(true);
              setStatus('loading'); setAttempt(value => value + 1); setCommand(null);
            }
          }}>2 · 对照处理器封装</button>
        </div>
        <small>{am4SocketView ? '观察已开启的锁杆与插座孔示意。随后切换处理器，比较针脚位于哪一侧。' : '观察处理器底部针脚示意，再查看插座对照。真实装配须先确认定位标记，避免施力。'}</small>
        {am4SocketFailed && <small role="status">插座样件加载失败，已返回处理器视图。可重新选择查看插座。</small>}
        <a href={`${import.meta.env.BASE_URL}models/am4-pga-socket-study/ATTRIBUTION.md`} target="_blank" rel="noreferrer">插座样件来源与限制 ↗</a>
      </div> : selected.id === referenceRyzen9700xStudy.id ? <div>
        <small>模型由项目内 Blender 脚本原创程序生成，沿用 AM5 CPU 样件建模方式；顶盖粗糙度图也是原创生成。AMD 官方资料确认型号与 AM5 平台，但未公开封装外廓尺寸。模型以约 40 × 40 mm 的 AM5 二手规格参考定比例，并非官方尺寸认证。</small>
        <a href={referenceRyzen9700xStudy.specSourceUrl} target="_blank" rel="noreferrer">AMD 9700X 官方规格 ↗</a>{' · '}
        <a href="https://www.amd.com/content/dam/amd/en/documents/partner-hub/ryzen/amd-socket-am5-quick-reference-guide.pdf" target="_blank" rel="noreferrer">AMD Socket AM5 快速指南 ↗</a>{' · '}
        <a href="https://commons.wikimedia.org/wiki/Category:AMD_Ryzen_7_9700X" target="_blank" rel="noreferrer">准确型号公开影像线索（未用于模型纹理） ↗</a>
        <small>Commons 中的相关视频截帧页面标注 CC BY 3.0，但带有许可复核提示，因此没有下载或嵌入。模型为原创几何示意，不是照片级实物扫描。整机挑战可将其用于外观展示，兼容判定与评分由原规则处理。</small>
      </div> : selected.id === referenceNoctuaNhD14Photo.id ? <div>
        <small>风扇面照片作者 Trisha（tc_manasan），Wikimedia Commons，CC BY 2.0。照片裁切、缩放并做圆形遮罩后投影在前风扇面，斜视可见平面纹理；其它结构为教学近似，尚未通过资产 QA。</small>
        <a href="https://commons.wikimedia.org/wiki/File:NoctuaNH-D14_02_(5974681839).jpg" target="_blank" rel="noreferrer">风扇面照片来源 ↗</a>{' · '}
        <a href="https://creativecommons.org/licenses/by/2.0/" target="_blank" rel="noreferrer">CC BY 2.0 ↗</a>{' · '}
        <a href="https://www.noctua.at/en/products/nh-d14/specifications" target="_blank" rel="noreferrer">Noctua 规格 ↗</a>
      </div> : selected.id === 'reference-asus-rog-z390f-photo' ? <div>
        <small>照片作者 PantheraLeo1359531，Wikimedia Commons，CC BY 4.0。照片经裁切、遮罩与缩放后映射至板面。</small>
        <a href="https://commons.wikimedia.org/wiki/File:Asus-ROG-Strix-Z390-F-Gaming-Motherboard_20201120_DSC6025.jpg" target="_blank" rel="noreferrer">板面照片 ↗</a>{' · '}
        <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0 ↗</a>{' · '}
        <a href="https://dlcdnets.asus.com/pub/ASUS/mb/LGA1151/ROG_STRIX_Z390-F_GAMING/E14842_ROG_STRIX_Z390-F_GAMING_UM_V2_WEB.pdf" target="_blank" rel="noreferrer">ASUS 主板手册 ↗</a>
      </div> : selected.id === 'reference-asus-rog-strix-b550f' ? <div>
        <small>模型作者 MUSHROOM_BUILDS，采用 CC BY 4.0。依据上游仓库映射提供此参考模型，仓库二进制与作者原始下载的同一性未独立验证。它表现 ASUS ROG Strix B550-F Gaming（AM4），不是 AM5 板卡或游戏装机选件。资产记录提示背面纹理可能混淆，故背面细节不作准确依据。模型方向与正面轴向未独立核实，当前沿用通用图鉴默认机位。</small>
        <a href={selected.specSourceUrl} target="_blank" rel="noreferrer">Sketchfab 原作与作者页面 ↗</a>{' · '}
        <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0 ↗</a>{' · '}
        <a href={`${import.meta.env.BASE_URL}models/asus-rog-strix-b550f-reference/ATTRIBUTION.md`} target="_blank" rel="noreferrer">完整归属与来源映射 ↗</a>
        <small>此项只用于观察，不用于装机、兼容判断或评分。</small>
      </div> : selected.id === referenceHyperxPhoto.id ? <div>
        <small>照片作者 PantheraLeo1359531，Wikimedia Commons，CC BY 4.0。已裁切、去除背景并缩放，映射至模型正反面。</small>
        <a href="https://commons.wikimedia.org/wiki/File:HyperX_Fury_DDR4-RAM_20210611_Vorderseite.png" target="_blank" rel="noreferrer">正面照片 ↗</a>{' · '}
        <a href="https://commons.wikimedia.org/wiki/File:HyperX_Fury_DDR4-RAM_20210611_R%C3%BCckseite.png" target="_blank" rel="noreferrer">背面照片 ↗</a>{' · '}
        <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0 ↗</a>
      </div> : selected.id === referenceCorsairPhoto.id ? <div>
        <small>照片作者 PantheraLeo1359531，Wikimedia Commons，CC BY 4.0。已缩放并将卡边区域设为透明，映射至模型正反面。</small>
        <a href="https://commons.wikimedia.org/wiki/File:Corsair_MP400_20211221_01.png" target="_blank" rel="noreferrer">正面照片 ↗</a>{' · '}
        <a href="https://commons.wikimedia.org/wiki/File:Corsair_MP400_20211221_02.png" target="_blank" rel="noreferrer">背面照片 ↗</a>{' · '}
        <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0 ↗</a>
      </div> : selected.id === 'storage-samsung-990-pro-1tb' ? <div>
        <small>该目录 SKU 选择会加载对应的独立外观参考模型。上游仓库将此 GLB 映射至 Samsung 990 PRO 1TB 模型；作者 lime.ball.animations.official，CC BY 4.0。仓库副本与作者原始下载的二进制同一性未独立核验。它不是 Samsung 官方 CAD 或实物扫描，元件布局、尺寸和表面细节不能作为机械装配证据。目录中的 SKU 为无散热片版，图鉴模型仅用于外观观察，不参与装机兼容或评分。</small>
        <a href="https://sketchfab.com/3d-models/m2-nvme-ssd-samsung-990-pro-1tb-3d-model-41b7bfda7eab40f8b13330913fd66fc2" target="_blank" rel="noreferrer">Sketchfab 原作与作者页面 ↗</a>{' · '}
        <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0 ↗</a>{' · '}
        <a href={`${import.meta.env.BASE_URL}models/samsung-990-pro-reference/ATTRIBUTION.md`} target="_blank" rel="noreferrer">完整署名与上游映射 ↗</a>{' · '}
        <a href="https://www.samsung.com/us/business/memory-storage/nvme-ssd/990-pro-pcie-4-0-nvme-ssd-1tb-sku-mz-v9p1t0b-am/" target="_blank" rel="noreferrer">Samsung SKU 规格 ↗</a>
      </div> : selected.id === referenceGenericLegacyPsu.id ? <div>
        <small>参考照片作者 mboverload，Wikimedia Commons，公有领域。照片仅作结构参考，未映射到模型表面；模型为原创几何示意，不是照片级扫描，也不代表可确认型号。</small>
        <a href="https://commons.wikimedia.org/wiki/File:PSU-gold-front.jpg" target="_blank" rel="noreferrer">交流输入/开关面照片 ↗</a>{' · '}
        <a href="https://commons.wikimedia.org/wiki/File:PSU-gold-rear.jpg" target="_blank" rel="noreferrer">风扇与固定线束面照片 ↗</a>
      </div> : selected.id === referenceRadeonRx6800XtPhoto.id ? <div>
        <small>照片作者 Vitaly Zdanevich，Wikimedia Commons，CC BY-SA 4.0。正反照片已裁切并映射到样件两面；近似几何、照片透视和裁切接缝均未经资产 QA，约 267 × 120 × 50 mm 是建模比例假设，不是经官方机械图确认的尺寸。</small>
        <a href="https://commons.wikimedia.org/wiki/File:Amd-radeon-rx6800xt-from2020year-front.jpg" target="_blank" rel="noreferrer">正面照片来源 ↗</a>{' · '}
        <a href="https://commons.wikimedia.org/wiki/File:Amd-radeon-rx6800xt-from2020year-back.jpg" target="_blank" rel="noreferrer">背面照片来源 ↗</a>{' · '}
        <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">CC BY-SA 4.0 ↗</a>{' · '}
        <a href={`${import.meta.env.BASE_URL}models/radeon-rx6800xt-photo-study/ATTRIBUTION.md`} target="_blank" rel="noreferrer">完整归属与修改说明 ↗</a>
        <small>照片映射样件不用于尺寸兼容、维修诊断、性能判断或评分，不代表任何其它型号。模型、纹理和改动说明按 CC BY-SA 4.0 提供。</small>
      </div> : selected.id === referenceAsusDualRx6600XtPhoto.id ? <div>
        <small>照片作者 Chi Ho Chan（Eric Chan），Wikimedia Commons，CC BY 2.0。正面照片已裁切/缩放后投影至卡体；背面没有确认到同型号授权照片，因此使用近似几何，不伪称背照。模型未通过资产 QA。</small>
        <a href="https://commons.wikimedia.org/wiki/File:ASUS_AMD_RX_6600_XT_-_Dual_fan_(52000061780).jpg" target="_blank" rel="noreferrer">正面照片来源 ↗</a>{' · '}
        <a href="https://creativecommons.org/licenses/by/2.0/" target="_blank" rel="noreferrer">CC BY 2.0 ↗</a>{' · '}
        <a href="https://www.asus.com/motherboards-components/graphics-cards/dual/dual-rx6600xt-o8g/techspec/" target="_blank" rel="noreferrer">ASUS 官方规格 ↗</a>{' · '}
        <a href={`${import.meta.env.BASE_URL}models/asus-dual-rx6600xt-photo-study/ATTRIBUTION.md`} target="_blank" rel="noreferrer">完整署名与修改说明 ↗</a>
      </div> : selected.id === referenceGigabyteRtx3090Photo.id ? <div>
        <small>正反面照片作者 PantheraLeo1359531，Wikimedia Commons，CC BY 4.0。正面照片缩放后遮罩三个风扇圆区并映射至风罩表面，背面照片经多边形裁切、旋转和亮度调整后映射至背板。卡体厚度、三个风扇及叶片、PCIe 金手指、双 8-pin 外壳与挡板为单独近似几何。</small>
        <small>离线几何 QA 记录 8 条非流形边和 302 个小于面积阈值的面，开放照片平面与微小接口细节参与该统计。它不是无缺陷 CAD 模型，也不用于制造。</small>
        <a href="https://commons.wikimedia.org/wiki/File:Gigabyte_GeForce_RTX_3090_Eagle_OC_24G,_24576_MiB_GDDR6X_liegend_Front_20201114_TRANSPARENT.png" target="_blank" rel="noreferrer">RTX 3090 Eagle 正面照片 ↗</a>{' · '}
        <a href="https://commons.wikimedia.org/wiki/File:Gigabyte_GeForce_RTX_3090_Eagle_OC_24G,_24576_MiB_GDDR6X_Backplate_20201114_HDR.jpg" target="_blank" rel="noreferrer">背板照片 ↗</a>{' · '}
        <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0 ↗</a>{' · '}
        <a href={referenceGigabyteRtx3090Photo.specSourceUrl} target="_blank" rel="noreferrer">技嘉规格与尺寸 ↗</a>
      </div> : selected.id === referenceSurovicGeforceRtx3080.id ? <div>
        <small>模型作者 _surovic_，作品名 GeForce RTX 3080 Graphics Card，采用 CC BY 4.0。上游 CustomPc 仓库将其 public/models/gpu.glb 标记为该作品并提供署名；本项目文件是该仓库二进制的原样副本。与 Sketchfab 作者托管文件的逐字节同一性未独立验证。现有离线预览显示模型方向、光照和构图需要进一步整理，因此此项仅为未验收的独立参考样件。</small>
        <a href={referenceSurovicGeforceRtx3080.specSourceUrl} target="_blank" rel="noreferrer">Sketchfab 原作页面 ↗</a>{' · '}
        <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0 ↗</a>{' · '}
        <a href="https://github.com/Jacob-Baker-Git/CustomPc/blob/main/public/models/README.md" target="_blank" rel="noreferrer">上游仓库署名映射 ↗</a>{' · '}
        <a href={`${import.meta.env.BASE_URL}models/geforce-rtx3080-photo-study/ATTRIBUTION.md`} target="_blank" rel="noreferrer">完整归属与改动说明 ↗</a>
      </div> : selected.specSourceUrl ? <a href={selected.specSourceUrl} target="_blank" rel="noreferrer">规格来源 · {selected.specCheckedAt ?? '日期未记录'} ↗</a>
        : <small>目录未提供厂商规格来源，参数按教学资料理解。</small>}
    </div>}
    {storageAppearanceReference && selectedStorage && <div className="atlas-model-viewer__spec atlas-storage-appearance-reference">
      <strong>外形参考 · {storageAppearanceReference.name}</strong>
      <small>当前目录部件「{selectedStorage.name}」没有独立 3D 型号。此模型只帮助辨认 {selectedStorage.interface} 的安装形态，不代表所选部件的品牌、具体外观、尺寸或规格；装机规则仍读取所选目录部件的数据。</small>
    </div>}
    {isIntegratedGraphicsReference && integratedCpu && <div className="atlas-model-viewer__spec atlas-integrated-graphics-demo">
      <strong>集显平台观察 · 选择一个具体样例</strong>
      <label className="atlas-model-viewer__select">参考处理器
        <select value={integratedCpu.id} onChange={event => {
          setIntegratedCpuId(event.target.value);
          setIntegratedFocus('cpu');
          setStatus('loading'); setAttempt(0); setCommand(null);
        }}>
          {integratedCpuExamples.map(cpu => <option key={cpu.id} value={cpu.id}>
            {cpu.name} · {cpu.integratedGraphics ? cpu.integratedGraphics.name : cpu.integratedGraphics === null ? '无集显' : '集显规格未知'}
          </option>)}
        </select>
      </label>
      <div className="atlas-model-viewer__controls" role="group" aria-label="集显平台观察对象">
        <button type="button" aria-pressed={integratedFocus === 'cpu'} onClick={() => {
          if (integratedFocus !== 'cpu') { setIntegratedFocus('cpu'); setStatus('loading'); setAttempt(0); setCommand(null); }
        }}>处理器封装</button>
        <button type="button" aria-pressed={integratedFocus === 'board'} onClick={() => {
          if (integratedFocus !== 'board') { setIntegratedFocus('board'); setStatus('loading'); setAttempt(0); setCommand(null); }
        }}>主板与后置视频口</button>
      </div>
      <small role="status">{integratedFocus === 'cpu'
        ? `当前是 ${integratedCpu.name} 的处理器外观样例。${integratedCpu.integratedGraphics
          ? `目录记录的集显为 ${integratedCpu.integratedGraphics.name}。`
          : integratedCpu.integratedGraphics === null ? '该型号目录明确标记为无集显。' : '该型号集显规格未确认。'}这不是所有处理器集显的通用外观。`
        : `${integratedBoard?.name ?? '参考主板'} 仅作为该插槽平台的一个板型样例。主板视频接口的存在不等于一定能输出画面，所选 CPU 还需具备可用集显。不同主板的接口与走线可能不同。`}</small>
      <div className={`atlas-integrated-route${integratedCpu.integratedGraphics === null ? ' is-unavailable' : ''}`} role="img" aria-label={integratedCpu.integratedGraphics
        ? `图形处理：${integratedCpu.integratedGraphics.name}；集显与系统内存交换数据，显示引擎经主板视频接口连接显示器。`
        : integratedCpu.integratedGraphics === null ? '该处理器无集成显卡，主板视频口不会由该处理器提供画面。' : '该处理器的集显信息未知，不能据此确认图形输出路径。'}>
        {integratedCpu.integratedGraphics
          ? <><span>共享系统内存</span><i aria-hidden="true">↔</i><span>CPU 集显 / 显示引擎</span><i aria-hidden="true">→</i><span>主板视频口</span><i aria-hidden="true">→</i><span>显示器</span></>
          : <><span>{integratedCpu.integratedGraphics === null ? 'CPU 无集显' : '集显规格未知'}</span><i aria-hidden="true">→</i><span>{integratedCpu.integratedGraphics === null ? '该路径无图形输出' : '需核对处理器规格'}</span></>}
      </div>
      <small>集显没有独立显卡板卡，也没有独立 GDDR 显存。它使用系统内存作为图形内存资源，实际可用量受系统与平台配置影响。主板后置视频接口是否能输出，取决于处理器集显与主板设计。此视图只作结构教学，不表示兼容性结论或实测性能。</small>
      {integratedCpu.integratedGraphics?.sourceUrl && <a href={integratedCpu.integratedGraphics.sourceUrl} target="_blank" rel="noreferrer">处理器集显规格来源 · {integratedCpu.name} ↗</a>}
      {integratedFocus === 'board' && integratedBoard?.specSourceUrl && <a href={integratedBoard.specSourceUrl} target="_blank" rel="noreferrer">主板规格来源 · {integratedBoard.name} ↗</a>}
    </div>}
    {partId === 'rtc' && selectedReference?.id === referenceCoinCell.id && <div className="atlas-model-viewer__spec atlas-rtc-demo">
      <strong>极性与取放 · 通用样件</strong>
      <small>正极「+」面朝上，负极底面朝下。只可按本机手册确认电池型号和方向，不能据此推断 MSI 主板座型。</small>
      <div className="atlas-rtc-demo__labels" aria-label="样件结构标注">
        <span>＋ 正极面 / 朝上</span><span>− 负极面 / 底部</span><span>弹片 / +X 取放侧</span>
      </div>
      <small>更换前先关机并断开本局的虚拟供电。本观察台不会读取或改变游戏电源状态。</small>
      <label className="atlas-rtc-demo__ack"><input type="checkbox" checked={coinCellPowerOffAcknowledged}
        onChange={event => { setCoinCellPowerOffAcknowledged(event.currentTarget.checked); setCoinCellStage('seated'); }} />
        <span>我已确认本局虚拟设备处于断电状态</span></label>
      <button type="button" disabled={!coinCellPowerOffAcknowledged || !open || status !== 'ready' || profile.resolved === 'performance'}
        onClick={() => setCoinCellStage(stage => stage === 'seated' ? 'lifted' : 'seated')}>
        {coinCellStage === 'seated' ? '沿弹片侧抬起电池' : '将电池放回样件座'}
      </button>
      <small role="status">{coinCellStage === 'seated' ? '当前为装入姿态。取放按钮需先打开 3D 近看并等待模型就绪。' : '当前为取出姿态，仅移动样件的电池外壳与极面；不改变玩法、存档或评分。'}</small>
    </div>}
    {partId === 'gpu' && selectedReference?.id === referenceGpuMemory.id && <div className="atlas-model-viewer__spec atlas-gpu-memory-demo">
      <strong>先点选一个区域</strong>
      <div className="atlas-model-viewer__controls" role="group" aria-label="GPU 核心与显存结构选择">
        <button type="button" aria-pressed={gpuSelection === 'core'} disabled={!open || status !== 'ready' || profile.resolved === 'performance'} onClick={() => setGpuSelection('core')}>GPU 核心</button>
        <button type="button" aria-pressed={gpuSelection === 'vram'} disabled={!open || status !== 'ready' || profile.resolved === 'performance'} onClick={() => setGpuSelection('vram')}>板载显存</button>
        <button type="button" aria-pressed={!gpuSelection} onClick={() => setGpuSelection(null)}>清除选中</button>
      </div>
      <small role="status">{gpuSelection === 'core'
        ? '核心负责执行图形计算。核心性能等级与显存容量是不同指标。'
        : gpuSelection === 'vram'
          ? '离散显卡上的 GDDR 显存是独立于系统 DIMM 的板载内存池。样件的 4 个封装为示意，不能按颗粒数量推算容量。'
          : '可在 3D 模型中点核心或任一显存封装，也可使用上方按钮选择。'}</small>
      <small>MSI 列出的 RTX 4060 VENTUS 规格为 8 GB GDDR6。核显通常共享系统内存，系统内存容量不会直接加到独显显存上。</small>
      <a href="https://www.intel.com/content/www/us/en/support/articles/000057824/graphics.html" target="_blank" rel="noreferrer">Intel 对集显共享内存与独显专用显存的说明 ↗</a>
    </div>}
    {partId === 'power' && selectedReference?.id === referencePowerConnectorStudy.id && <div className="atlas-model-viewer__spec atlas-power-connector-demo">
      <strong>点选一种接口，看它服务于哪里</strong>
      <div className="atlas-model-viewer__controls" role="group" aria-label="电脑供电接口选择">
        {(Object.keys(powerConnectorTitles) as PowerConnectorSelection[]).map(id =>
          <button key={id} type="button" aria-pressed={powerConnectorSelection === id}
            disabled={!open || status !== 'ready' || profile.resolved === 'performance'}
            onClick={() => setPowerConnectorSelection(id)}>{powerConnectorTitles[id]}</button>)}
        <button type="button" aria-pressed={!powerConnectorSelection} onClick={() => setPowerConnectorSelection(null)}>清除选中</button>
      </div>
      <small role="status">{powerConnectorSelection
        ? powerConnectorSelection === 'atx24' ? 'ATX 24-pin 为主板主供电接口。注意对齐键位与卡扣，不要强压。'
          : powerConnectorSelection === 'eps8' ? 'CPU/EPS 4+4 或 8-pin 用于 CPU 供电区，接口用途与显卡供电不同。'
            : powerConnectorSelection === 'pcie6plus2' ? 'PCIe 6+2-pin 是显卡辅助供电的一种接口形态，6-pin 主体可与 2-pin 副头组合。'
              : '12V-2×6 是另一种显卡供电接口形态，包含主触点区和侧带触点。请按显卡、PSU 与线缆说明确认。'
        : '也可在模型中直接点选相应接口；框选对象代表一整组观察模型。'}</small>
      <small>PSU 模组线缆不可仅凭插头外观互换。不同 PSU 的电源端接线定义可能不同，必须使用对应型号认可的线束。样件不表示针序、电气连接或兼容关系。</small>
      <a href="https://cdrdv2-public.intel.com/613768/613768_2.11.pdf#page=17" target="_blank" rel="noreferrer">Intel 电源设计指南：CPU 与 PCIe 接头用途及键位差异 ↗</a>
      <a href="https://www.molex.com/en-us/products/series-chart/5557" target="_blank" rel="noreferrer">Molex 5557 双排壳体系列资料 ↗</a>
    </div>}
    {selectedReference?.detailPath && <div className="atlas-model-viewer__spec">
      <div className="atlas-model-viewer__controls">
        <button type="button" aria-pressed={!boardDetail} onClick={() => {
          if (!boardDetail) return;
          setBoardDetail(false); setBoardSelection(null); setStatus('loading'); setDetailFailed(false);
          setFineMaterial(false); setFineFailed(false);
          setCpuStage(null);
        }}>整体观察</button>
        <button type="button" aria-pressed={boardDetail} onClick={() => {
          if (boardDetail) return;
          setBoardDetail(true); setOpen(true); setStatus('loading'); setDetailFailed(false);
          setFineMaterial(Boolean(selectedReference.fineDetailPath) && profile.resolved === 'cinematic');
          setFineFailed(false);
        }}>结构分组</button>
      </div>
      {detailFailed && <small role="status">分组模型不可用，已回退整体模型。</small>}
      {boardDetail && <>
        <label className="atlas-model-viewer__select">观察分组
          <select value={boardSelection ?? ''} onChange={event => selectBoardGroup((event.target.value || null) as BoardGroupId | null)}>
            <option value="">无选中分组</option>
            {groups.map(group => <option key={group.id} value={group.id}>{group.label}</option>)}
          </select>
        </label>
        <small role="status">{groups.find(group => group.id === boardSelection)?.note ?? '打开 3D 近看后点选部件，或使用列表选择。'} 仅观察，不拆卸焊接件。</small>
        {comparison && <button type="button" onClick={() => {
          const target = comparison.groups?.find(group => group.id === boardSelection ||
            (boardSelection?.startsWith('cpu-socket-') && group.id.startsWith('cpu-socket-')));
          setModelId(comparison.id); setBoardSelection(target?.id ?? null);
          setOpen(true); setStatus('loading'); setAttempt(0); setDetailFailed(false);
          setFineMaterial(Boolean(comparison.fineDetailPath) && profile.resolved === 'cinematic');
          setFineFailed(false);
          setCpuStage(null);
        }}>对照 {comparison.name}</button>}
        {cpuFit && <div className="atlas-model-viewer__spec">
          <label className="atlas-model-viewer__select">选择对位处理器
            <select value={cpuStage ? cpuFit.cpuId : ''} disabled={status !== 'ready'} onChange={event => {
              setCpuStatus('loading');
              setCpuStage(event.target.value ? (cpuFit.workflow === 'guided-retention' ? 'parked' : 'selected') : null);
            }}>
              <option value="">仅查看插座</option>
              <option value={cpuFit.cpuId}>{cpuFit.cpuName}</option>
            </select>
          </label>
          <small>AM5 与 LGA1700 的处理器不可互换。真实安装请核对主板与处理器资料。</small>
          <small>{cpuFit.workflow === 'guided-retention'
            ? 'B660M 候选演示拉杆与压框的教学顺序。CPU 只下移至开盖演示终点，不表示真实安装，也不演示闭盖。'
            : cpuFit.mode === 'illustrative-seat' ? 'AM5 提供教学落座演示。' : 'LGA1700 固定压框版仅演示插座上方悬停对位。'}</small>
          {cpuStage && cpuFit.workflow === 'guided-retention' && <>
            <div className="atlas-model-viewer__controls" role="group" aria-label="B660M CPU 对位教学步骤">
              <button type="button" aria-disabled={!cpuReady || cpuStage !== 'parked'} onClick={() => {
                if (cpuReady && cpuStage === 'parked') setCpuStage('lever-open');
              }}>打开释放拉杆</button>
              <button type="button" aria-disabled={!cpuReady || cpuStage !== 'lever-open'} onClick={() => {
                if (cpuReady && cpuStage === 'lever-open') setCpuStage('frame-open');
              }}>打开压框</button>
              <button type="button" aria-disabled={!cpuReady || cpuStage !== 'frame-open'} onClick={() => {
                if (cpuReady && cpuStage === 'frame-open') setCpuStage('aligned');
              }}>对准处理器</button>
              <button type="button" aria-disabled={!cpuReady || cpuStage !== 'aligned'} onClick={() => {
                if (cpuReady && cpuStage === 'aligned') setCpuStage('lowered');
              }}>下移到悬停终点</button>
              <button type="button" aria-disabled={!cpuReady || cpuStage === 'parked' || cpuStage === 'resetting'} onClick={() => {
                if (cpuReady && cpuStage !== 'parked' && cpuStage !== 'resetting') setCpuStage('resetting');
              }}>复位</button>
            </div>
            <small role="status">
              {!cpuReady ? '正在加载 CPU 与开盖压框模型…'
                : cpuStage === 'parked' ? 'CPU 位于压框扫掠范围上方。先抬起释放拉杆。'
                : cpuStage === 'lever-open' ? '释放拉杆已打开。下一步可打开压框。'
                : cpuStage === 'frame-open' ? '压框已打开。现在可对准插座。'
                : cpuStage === 'aligned' ? 'CPU 已移至插座上方安全悬停位。可继续下移。'
                : cpuStage === 'lowered' ? 'CPU 停在开盖对位演示终点。该位置不是安装完成状态。'
                : '复位中：CPU 先返回 Park，随后关闭压框与释放拉杆。'}
            </small>
          </>}
          {cpuStage && cpuFit.workflow !== 'guided-retention' && <>
            <div className="atlas-model-viewer__controls" role="group" aria-label="处理器对位操作">
              <button type="button" aria-disabled={!cpuReady || cpuStage === 'selected'} onClick={() => {
                if (cpuReady && cpuStage === 'selected') setCpuStage('aligned');
              }}>对准插座</button>
              <button type="button" aria-disabled={!cpuReady || cpuStage !== 'aligned'} onClick={() => {
                if (cpuReady && cpuStage === 'aligned') setCpuStage('lowered');
              }}>
                {cpuFit.mode === 'illustrative-seat' ? '下移至教学落座点' : '下移至悬停位'}
              </button>
              <button type="button" aria-disabled={!cpuReady || cpuStage !== 'selected'} onClick={() => {
                if (cpuReady && cpuStage !== 'selected') setCpuStage('selected');
              }}>复位对位</button>
            </div>
            <small role="status">
              {!cpuReady ? '正在加载处理器示意…'
                : cpuStage === 'selected' ? '选择「对准插座」查看处理器定位。'
                : cpuStage === 'aligned' ? '处理器已对准插座上方。'
                : cpuFit.mode === 'illustrative-seat' ? '教学落座演示。'
                : '已对准插座上方，演示终点为悬停位。'}
            </small>
          </>}
          {!cpuStage && cpuStatus === 'failed' && <small role="status">处理器模型不可用，演示已复位；主板仍可浏览。</small>}
          {cpuStatus === 'failed' && <button type="button" onClick={() => {
            setCpuStatus('loading'); setCpuAttempt(attempt => attempt + 1);
            setCpuStage(cpuFit.workflow === 'guided-retention' ? 'parked' : 'selected');
          }}>重试处理器模型</button>}
        </div>}
      </>}
    </div>}
    {finePath && profile.resolved !== 'performance' && <div className="atlas-model-viewer__spec">
      <div className="atlas-model-viewer__controls" role="group" aria-label={name + '表面材质'}>
        <button type="button" aria-pressed={!fineMaterial} onClick={() => {
          if (fineMaterial) { setFineMaterial(false); setStatus('loading'); setCpuStage(null); }
        }}>{selectedReference?.id === originalStudioBoardId ? '基础 GLB' : fanStudy ? '原版照片' : '标准材质'}</button>
        <button type="button" aria-pressed={fineMaterial} onClick={() => {
          if (!fineMaterial) { setFineMaterial(true); setFineFailed(false); setStatus('loading'); setCpuStage(null); }
        }}>{selectedReference?.id === originalStudioBoardId ? 'PBR 候选' : fanStudy ? '立体三风扇' : '精细材质'}</button>
      </div>
      {selectedReference?.id === originalStudioBoardId && <small>PBR 候选增加程序化微表面贴图；UV 接缝、材质观感与实时性能尚未在游戏引擎中验证。默认显示基础 GLB，PBR 仅在手动选择后加载。</small>}
      {fanStudy && <small>切到立体三风扇，转到斜侧面观察叶片后方的散热鳍片。风扇推动空气穿过鳍片，带走热量。叶片和间隙为结构示意。</small>}
      {fineFailed && <small role="status">{fanStudy ? '立体风扇加载失败，已返回原版照片模型。' : selectedReference?.id === originalStudioBoardId ? 'PBR 候选加载失败，已回退基础 GLB。' : '精细材质加载失败，已切换到标准材质。'}</small>}
    </div>}
    <button type="button" aria-expanded={open} onClick={() => { const closing = open; setOpen(!open); setCommand(null); setCpuStage(null); if (closing) { setCoinCellStage('seated'); setCoinCellPowerOffAcknowledged(false); onExit?.(); } }}>{open ? onExit ? '返回装机舞台' : '关闭 3D 近看' : '打开 3D 近看'}</button>
    {open && <>
      {partId === 'motherboard' && !studio && <div className="atlas-model-viewer__spec atlas-original-board-photo">
        <strong>PC WORLD 原创主板概念渲染</strong>
        <small>静态产品摄影画面，不是可旋转模型；不对应真实厂商 SKU，不代表规格、兼容性或评分结果。</small>
        <div className="atlas-model-viewer__controls" role="group" aria-label="主板原创摄影视图">
          <button type="button" aria-pressed={originalPhotoOpen} onClick={() => { setOriginalPhotoOpen(value => !value); setOriginalPhotoFailed(false); setOriginalPhotoZoom(1); }}>{originalPhotoOpen ? '返回 3D 模型观察' : '打开原创摄影视图'}</button>
        </div>
        {originalPhotoOpen && <>
          <div className="atlas-model-viewer__controls" role="group" aria-label="原创主板图片选择">
            <button type="button" aria-pressed={originalPhotoView === 'overview'} onClick={() => { setOriginalPhotoView('overview'); setOriginalPhotoFailed(false); }}>整板总览</button>
            <button type="button" aria-pressed={originalPhotoView === 'socket'} onClick={() => { setOriginalPhotoView('socket'); setOriginalPhotoFailed(false); }}>AM5 插槽近景</button>
            <button type="button" onClick={() => setOriginalPhotoZoom(value => Math.min(2.5, Number((value + 0.25).toFixed(2))))} disabled={originalPhotoZoom >= 2.5}>放大</button>
            <button type="button" onClick={() => setOriginalPhotoZoom(value => Math.max(1, Number((value - 0.25).toFixed(2))))} disabled={originalPhotoZoom <= 1}>缩小</button>
            <button type="button" onClick={() => setOriginalPhotoZoom(1)} disabled={originalPhotoZoom === 1}>重置缩放</button>
          </div>
          {originalPhotoFailed
            ? <div className="atlas-original-board-photo__fallback" role="status">原创渲染图片暂不可用。可继续使用上方“返回 3D 模型观察”查看原有交互模型。</div>
            : <figure className="atlas-original-board-photo__frame">
              <img
                key={originalPhotoView}
                src={`${import.meta.env.BASE_URL}hardware-studio/${originalPhotoView === 'overview' ? 'ATX.png' : 'Socket.png'}`}
                alt={originalPhotoView === 'overview' ? 'PC WORLD 原创 AM5 主板整板概念渲染' : 'PC WORLD 原创 AM5 CPU 插槽与周边供电区域概念渲染'}
                loading="lazy"
                decoding="async"
                style={{ transform: `scale(${originalPhotoZoom})` }}
                onError={() => setOriginalPhotoFailed(true)}
              />
              <figcaption>{originalPhotoView === 'overview' ? '原创整板总览 · AM5 教学概念' : '原创插槽近景 · CPU 插座与周边结构'}</figcaption>
            </figure>}
        </>}
      </div>}
      {!modelPath && profile.resolved !== 'performance' && <small>使用通用结构示意，外形不对应所选具体型号。存储通用模型以 M.2 为例。</small>}
      {modelPath && profile.resolved !== 'performance' && status === 'loading' && <small role="status">正在加载型号模型…</small>}
      {modelPath && profile.resolved !== 'performance' && status === 'failed' && <div role="status">
        {studio ? '3D 模型加载失败，已切换静态预览。' : isIntegratedGraphicsReference ? '参考部件模型加载失败，已回退集显路径结构示意。' : selectedStorage ? `存储模型加载失败，已回退 ${selectedStorage.interface} 接口形态示意。` : '专属模型加载失败，已回退通用示意。'} <button type="button" onClick={() => { setStatus('loading'); setAttempt(value => value + 1); }}>重试型号模型</button>
      </div>}
      {studio && (profile.resolved === 'performance' || status === 'failed') ? <figure className="studio-v3-fallback">
        <img src={import.meta.env.BASE_URL + studio.path.replace('.glb', '.png')} alt={studio.name} />
        <figcaption>Blender 静态预览 · {profile.resolved === 'performance' ? '切换至均衡或精细画质可旋转观察。' : '模型暂不可用，可重试加载。'}</figcaption>
      </figure> : originalPhotoOpen ? null : profile.resolved === 'performance' ? <p role="status">当前为性能档，请使用写真工作台或文字档案。切换画质后可查看模型。</p> : <>
        <div className="atlas-model-viewer__canvas"><Suspense fallback={<p role="status">正在加载模型…</p>}><Viewer
          key={studio?.id ?? 'standard'} part={partId === 'battery' || partId === 'rtc' ? 'battery' : (partId === 'power' ? 'psu' : partId) as SimulationComponentId} command={command}
          modelPath={modelPath} initialQuaternion={selectedReference?.initialQuaternion} status={status} onStatus={handleStatus} attempt={attempt}
          integratedGraphicsReference={isIntegratedGraphicsReference}
          storageFallbackInterface={selectedStorage?.interface}
          coinCellStage={partId === 'rtc' && selectedReference?.id === referenceCoinCell.id ? coinCellStage : undefined}
          gpuSelection={partId === 'gpu' && selectedReference?.id === referenceGpuMemory.id ? gpuSelection : null}
          onGpuPartPick={partId === 'gpu' && selectedReference?.id === referenceGpuMemory.id ? setGpuSelection : undefined}
          powerConnectorSelection={partId === 'power' && selectedReference?.id === referencePowerConnectorStudy.id ? powerConnectorSelection : null}
          onPowerConnectorPick={partId === 'power' && selectedReference?.id === referencePowerConnectorStudy.id ? setPowerConnectorSelection : undefined}
          boardSelection={boardDetail && selectedReference ? boardSelection : null}
          onBoardPick={boardDetail && selectedReference ? selectBoardGroup : undefined}
          cpuFit={cpuFit && cpuStage && status === 'ready' ? { fit: cpuFit, stage: cpuStage, attempt: cpuAttempt, onStatus: handleCpuStatus, onResetAtPark: () => setCpuStage('parked') } : undefined}
        /></Suspense></div>
        <div className="atlas-model-viewer__controls" aria-label="模型视角控制">
          {studio?.id === galleryBoardId && status === 'ready' && <>
            <button type="button" onClick={() => send('boardFront')}>正面全貌</button>
            <button type="button" onClick={() => send('boardPower')}>CPU 供电与电容</button>
            <button type="button" onClick={() => send('boardStorage')}>芯片组与 SATA</button>
          </>}
          {studio && studio.id !== galleryBoardId && status === 'ready' && <button type="button" onClick={() => send(studio.id === 'studio-v3-board' ? 'vrm' : 'wires')}>{studio.id === 'studio-v3-board' ? '放大 CPU 供电区' : '主板 24 针'}</button>}
          {studio?.id === 'studio-v3-wired' && status === 'ready' && <>
            <button type="button" onClick={() => send('epsPlug')}>CPU 供电</button>
            <button type="button" onClick={() => send('gpuPlug')}>显卡供电</button>
            <button type="button" onClick={() => send('rotor')}>CPU 风扇</button>
            <button type="button" onClick={() => send('radiator')}>显卡散热</button>
          </>}
          <button type="button" onClick={() => send('left')}>向左旋转</button>
          <button type="button" onClick={() => send('right')}>向右旋转</button>
          <button type="button" onClick={() => send('reset')}>复位视角</button>
        </div>
        {studio?.id === 'studio-v3-wired' && status === 'ready' && <small role="status">
          {command?.action === 'wires' ? '主板主供电 · 沿右侧两排线束找 24 针插头。内存旁边的长插座为主板提供多路电源。'
            : command?.action === 'epsPlug' ? 'CPU 供电 · 看主板左上角的 EPS 插头，旁边是处理器供电电路。注意它与显卡电源插头的区别。'
            : command?.action === 'gpuPlug' ? '显卡辅助供电 · 沿显卡上缘找到卡扣。此样机展示 8 针接口，其他型号可能采用不同接口。'
            : command?.action === 'rotor' ? 'CPU 塔式散热器 · 风扇推动空气穿过金属鳍片。试着旋转到侧面，看看风要经过多少层间隙。'
            : command?.action === 'radiator' ? '显卡散热 · 铜管把热量传到成排的鳍片。积灰堵住缝隙时，即使风扇在转，散热效果也会下降。'
            : '选一个特写，沿着线束找供电接口，或观察风扇和鳍片。'}
        </small>}
        <small>拖动模型旋转，滚轮缩放。{studio && '按住右键拖动可平移。'}也可用 Tab 聚焦上方视角按钮并按 Enter 操作。模型无法加载时可继续使用写真与文字档案。</small>
      </>}
    </>}
  </section>;
}
