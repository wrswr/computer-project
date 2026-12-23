import { Component, useCallback, useEffect, useState, type ReactNode } from 'react';
import { useThree } from '@react-three/fiber';
import { Box3, Group, Quaternion, Vector3 } from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RealPcModelFromAssets as CurrentModel, REAL_PC_MODEL_URL, type RealPcModelProps } from './RealPcModelV42';
import { RealPcModelFromAssets as LegacyModel, REAL_PC_BOARD_URL } from './LegacyRealPcModel';
import { createModelAttempt, type ModelAttempt } from './modelResource';
import { RealPcAssetBoundary, useModelOwner } from './RealPcAssetBoundary';
import { realPcPreviewParts, useOptionalRealPcPreview, type RealPcPreviewDisplay } from '../../components/real-pc-preview-context';

const parts = ['cpu','memory','storage','cooler','gpu','psu','case','sidePanel','backPanel','powerCabling'];
const defaultBase = '/models/real-pc-v42-staging';
const candidateBoard = '/models/real-pc-vrm-candidate/motherboard.glb';
const pbrBoard = '/models/real-pc-pbr-candidate/motherboard.glb';
const candidateGpu = '/models/real-pc-gpu-v2-candidate/gpu.glb';
const arcGpu = '/models/arc-a380-preview/gpu.glb';
const ventusGpu = '/models/msi-rtx4060-ventus-top-edge-v2-preview/gpu.glb';
const ventusGpuId = 'gpu-rtx-4060';
const pulse6600Gpu = '/models/sapphire-rx6600-pulse-preview/gpu.glb';
const pulse6600GpuId = 'gpu-sapphire-rx-6600-pulse';

// Photo-reference samples use metres and export with X length, Y height,
// +Z fan face and -Z contact edge in glTF coordinates. Rotate +Z to V4.2
// +Z and fit uniformly to the standard part's X extent, preserving center.
// Bounds alignment is approximate. PCIe contact alignment, bracket clearance,
// cable reach and pointer hit areas still require in-scene verification.
const fittedArc = new WeakMap<Group, WeakMap<Group, Group>>();
function fitArcToStandard(candidate: Group, standard: Group): Group {
  let byStandard = fittedArc.get(candidate);
  if (!byStandard) { byStandard = new WeakMap(); fittedArc.set(candidate, byStandard); }
  const cached = byStandard.get(standard);
  if (cached) return cached;
  const rotated = new Group();
  rotated.rotation.x = Math.PI / 2;
  rotated.add(candidate.clone(true));
  rotated.updateMatrixWorld(true);
  const sourceBounds = new Box3().setFromObject(rotated);
  const targetBounds = new Box3().setFromObject(standard);
  const sourceSize = sourceBounds.getSize(new Vector3());
  const targetSize = targetBounds.getSize(new Vector3());
  const scale = targetSize.x / Math.max(sourceSize.x, 0.000001);
  const sourceCenter = sourceBounds.getCenter(new Vector3());
  const targetCenter = targetBounds.getCenter(new Vector3());
  const fitted = new Group();
  rotated.position.copy(sourceCenter).multiplyScalar(-scale).add(targetCenter);
  rotated.scale.setScalar(scale);
  fitted.add(rotated);
  byStandard.set(standard, fitted);
  return fitted;
}
const candidateCpu = '/models/real-pc-cpu-pbr-candidate/cpu.glb';
const ryzen7500f = '/models/ryzen-7500f-preview/cpu.glb';
const ryzen7500fId = 'cpu-r5-7500f';
const ryzen8600g = '/models/ryzen-8600g-preview/cpu.glb';
const ryzen8600gId = 'cpu-r5-8600g';
// build_scene.py bakes the AM5-local +90° X basis conversion and 6.35 scale
// into this GLB, so it is mounted directly inside the existing CPU part group.
const ryzen9700x = '/models/ryzen-9700x-photo-study/cpu.glb';
const ryzen9700xId = 'cpu-r7-9700x';
const ryzen5600g = '/models/ryzen-5600g-am4-pga-study/cpu.glb';
const ryzen5600gId = 'cpu-r5-5600g';
const intel12400 = '/models/intel-i5-12400-preview/cpu.glb';
const intel12400Id = 'cpu-i5-12400';
const candidateMemory = '/models/real-pc-dimm-pbr-candidate/memory.glb';
const corsairMemory = '/models/corsair-vengeance-ddr5-preview/memory.glb';
const corsairMemoryId = 'memory-corsair-cmk32gx5m2b6000c36';
const kingstonDdr4Memory = '/models/kingston-kf432c16bb1k2-preview/memory.glb';
const kingstonDdr4MemoryId = 'memory-kingston-kf432c16bb1k2-32';
const candidateStorage = '/models/real-pc-nvme-pbr-candidate/storage.glb';
const samsungStorage = '/models/samsung-870-evo-preview/storage.glb';
const samsungStorageId = 'storage-samsung-870-evo-1tb';
const wdSn580Storage = '/models/wd-sn580-preview/storage.glb';
const wdSn580StorageId = 'storage-wd-sn580-1tb';
const kingstonNv3Storage = '/models/kingston-nv3-1tb-preview/storage.glb';
const kingstonNv3StorageId = 'storage-kingston-nv3-1tb';
const samsung990ProStorage = '/models/samsung-990-pro-thickness-candidate/storage.glb';
const samsung990ProStorageId = 'storage-samsung-990-pro-1tb';
const sataScenes = new WeakMap<Group, Group>();
const nv3Scenes = new WeakMap<Group, Group>();
const samsung990ProScenes = new WeakMap<Group, Group>();
function sataInScene(source: Group): Group {
  const cached = sataScenes.get(source);
  if (cached) return cached;
  // glTF +Y is the label face, +X is the connector. Lay the drive flat
  // with the connector towards the rear of the case, in V4.2 scene units.
  const root = new Group();
  root.rotation.order = 'ZYX';
  root.rotation.x = Math.PI / 2;
  root.rotation.z = Math.PI;
  root.scale.setScalar(6.35);
  root.add(source.clone(true));
  sataScenes.set(source, root);
  return root;
}
function nv3InScene(source: Group): Group {
  const cached = nv3Scenes.get(source);
  if (cached) return cached;
  // Blender's +Z component face is exported to glTF +Y. Rotate it into the
  // existing V4.2 M.2 +Z face basis, center the asset and apply the board scale.
  source.updateMatrixWorld(true);
  const center = new Box3().setFromObject(source).getCenter(new Vector3());
  const sceneRotation = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.PI / 2);
  const transformedCenter = center.applyQuaternion(sceneRotation).multiplyScalar(6.35);
  const root = new Group();
  root.rotation.x = Math.PI / 2;
  root.scale.setScalar(6.35);
  root.position.copy(transformedCenter).negate();
  root.add(source.clone(true));
  nv3Scenes.set(source, root);
  return root;
}
function samsung990ProInScene(source: Group): Group {
  const cached = samsung990ProScenes.get(source);
  if (cached) return cached;
  // The thickness-candidate export is centered, 80 x 22 x 2.3 mm in Blender
  // coordinates. glTF +Y is the label face and +X is the connector. Apply the
  // established M.2 pose and 6.35 scene scale, which maps its 80 mm length to
  // the NV3 envelope. The PCB and notch remain explicitly approximate.
  source.updateMatrixWorld(true);
  const center = new Box3().setFromObject(source).getCenter(new Vector3());
  const sceneRotation = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.PI / 2);
  const sceneScale = 6.35;
  const transformedCenter = center.applyQuaternion(sceneRotation).multiplyScalar(sceneScale);
  const root = new Group();
  root.rotation.x = Math.PI / 2;
  root.scale.setScalar(sceneScale);
  root.position.copy(transformedCenter).negate();
  root.add(source.clone(true));
  samsung990ProScenes.set(source, root);
  return root;
}
const candidatePsu = '/models/real-pc-psu-rm850x-rear-v2/psu.glb';
const rm850xPsuId = 'psu-corsair-rm850x-2021-cp9020200-na';
const pbrPsu = '/models/real-pc-psu-pbr-candidate/psu.glb';
const candidateCooler = '/models/real-pc-cooler-nff12-structural-v2/cooler.glb';
const pbrCooler = '/models/real-pc-cooler-pbr-candidate/cooler.glb';
const nhD14Cooler = '/models/noctua-nh-d14-photo-study/cooler.glb';
const candidateCase = '/models/real-pc-case-front-bezel-v4/case.glb';
const pbrCase = '/models/real-pc-case-pbr-candidate/case.glb';
const candidateSide = '/models/real-pc-side-panel-metal-glass-v3/sidePanel.glb';
const pbrSide = '/models/real-pc-side-panel-pbr-candidate/sidePanel.glb';
const candidateBack = '/models/real-pc-back-panel-pbr-candidate/backPanel.glb';
const candidateCabling = '/models/real-pc-cabling-candidate/powerCabling.glb';

// Report only from committed model branches. Suspended or abandoned loads never
// publish a display state, and the provider rejects obsolete resource keys.
const noPreviewStandardParts: readonly (typeof realPcPreviewParts[number])[] = [];
const integratedGpuStandardParts: readonly (typeof realPcPreviewParts[number])[] = ['gpu'];
function useReportPreview(mode: 'current' | 'variants' | 'legacy' | 'unavailable', fallbackMask = '', enabled = true, standardParts: readonly (typeof realPcPreviewParts[number])[] = noPreviewStandardParts) {
  const preview = useOptionalRealPcPreview();
  const report = preview?.reportDisplay;
  const key = preview?.resourceKey;
  const selection = preview?.selection;
  useEffect(() => {
    if (!enabled || !report || !key || !selection) return;
    const standard = new Set(standardParts);
    const display = Object.fromEntries(realPcPreviewParts.map(part => [part,
      mode === 'legacy' || mode === 'unavailable' ? mode : standard.has(part) || selection[part] === 'standard' ? 'standard' :
        mode === 'current' || fallbackMask.includes(part) ? 'standard-fallback' : selection[part] === 'pbr' ? 'pbr' : 'candidate',
    ])) as RealPcPreviewDisplay;
    report(key, display);
  }, [enabled, report, key, selection, mode, fallbackMask, standardParts]);
}

class ModelBoundary extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

// The R3F renderer owns the scene. Attach the accessible notice to its canvas host.
function RecoveryNotice({ retry, unavailable = false, message }: { retry: () => void; unavailable?: boolean; message?: string }) {
  const canvas = useThree(state => state.gl.domElement);
  useReportPreview('unavailable', '', unavailable);
  useEffect(() => {
    const host = canvas.parentElement;
    if (!host) return;
    const notice = document.createElement('div');
    notice.dataset.realPcRecovery = '';
    notice.style.cssText = 'position:absolute;left:12px;bottom:12px;z-index:5;max-width:calc(100% - 24px);padding:10px 12px;background:#17212b;color:#fff;border:1px solid #728493;border-radius:8px;font:14px/1.4 system-ui,sans-serif;box-shadow:0 2px 12px #0006';
    const status = document.createElement('div');
    status.setAttribute('role', 'status');
    status.textContent = message ?? (unavailable ? '3D 模型暂不可用，仍可使用操作台。' : '高清模型加载失败或超时，已切换基础模型。');
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.realPcRetry = '';
    button.textContent = message ? '重试候选模型' : '重试高清模型';
    button.style.cssText = 'margin-top:6px;min-height:44px;padding:6px 12px;color:#fff;background:#304454;border:1px solid #8296a6;border-radius:6px;cursor:pointer;font:inherit';
    button.addEventListener('click', retry);
    notice.append(status, button);
    host.appendChild(notice);
    return () => { button.removeEventListener('click', retry); notice.remove(); };
  }, [canvas, retry, unavailable, message]);
  return null;
}

function Current({ resource, retryArc, showStorageFallbackNotice = false, ...props }: RealPcModelProps & { resource: ModelAttempt; retryArc: () => void; showStorageFallbackNotice?: boolean }) {
  const base = props.assetBase ?? defaultBase;
  const storageInterface = props.storageInterface ?? (props.storageModelId === samsungStorageId ? 'SATA' : undefined);
  const urls = props.boardRevision === 'v2' ? [REAL_PC_MODEL_URL]
    : ['motherboard', ...parts].map(id => `${base}/${id}.glb`);
  const loaded = resource.read('current', urls);
  useReportPreview('current');
  useEffect(() => {
    if (props.storageModelId === kingstonNv3StorageId) props.onStorageModelStatus?.(kingstonNv3StorageId, 'fallback');
    if (props.storageModelId === samsung990ProStorageId) props.onStorageModelStatus?.(samsung990ProStorageId, 'fallback');
  }, [props.storageModelId, props.onStorageModelStatus]);
  useEffect(() => {
    if (props.memoryModelId === kingstonDdr4MemoryId) props.onMemoryModelStatus?.(kingstonDdr4MemoryId, 'fallback');
  }, [props.memoryModelId, props.onMemoryModelStatus]);
  useEffect(() => {
    if (props.cpuModelId === intel12400Id) props.onCpuModelStatus?.(intel12400Id, 'fallback');
    if (props.cpuModelId === ryzen5600gId) props.onCpuModelStatus?.(ryzen5600gId, 'fallback');
  }, [props.cpuModelId, props.onCpuModelStatus]);
  return <>{showStorageFallbackNotice && props.cpuModelId === ryzen5600gId && <RecoveryNotice retry={retryArc} message="Ryzen 5 5600G PGA 外观样件加载失败，当前显示标准 CPU 示意。可重试载入。" />}
    {showStorageFallbackNotice && props.storageModelId === kingstonNv3StorageId && <RecoveryNotice retry={retryArc} message="Kingston NV3 型号外观加载失败，当前显示基础 M.2 形态示意。" />}
    {showStorageFallbackNotice && props.storageModelId === samsung990ProStorageId && <RecoveryNotice retry={retryArc} message="Samsung 990 PRO 外观候选加载失败，当前显示基础 M.2 形态示意。" />}
    <CurrentModel {...props} storageInterface={storageInterface} storageModelId={undefined} storageAppearanceFallback={storageInterface === 'SATA'} loaded={loaded} cloneMaterial={resource.cloneMaterial} /></>;
}

function CandidateCurrent({ resource, retryArc, vrmCandidate, pbrCandidate, gpuCandidate, cpuCandidate, memoryCandidate, storageCandidate, psuCandidate, psuPbr, coolerCandidate, coolerPbr, caseCandidate, casePbr, sideCandidate, sidePbr, backCandidate, cablingCandidate, ...props }: RealPcModelProps & {
  resource: ModelAttempt; retryArc: () => void; vrmCandidate: boolean; pbrCandidate: boolean; gpuCandidate: boolean; cpuCandidate: boolean; memoryCandidate: boolean; storageCandidate: boolean; psuCandidate: boolean; psuPbr: boolean; coolerCandidate: boolean; coolerPbr: boolean; caseCandidate: boolean; casePbr: boolean; sideCandidate: boolean; sidePbr: boolean; backCandidate: boolean; cablingCandidate: boolean;
}) {
  const base = props.assetBase ?? defaultBase;
  const storageInterface = props.storageInterface ?? (props.storageModelId === samsungStorageId ? 'SATA' : undefined);
  const [board, gpu, cpu, memory, storage, psu, cooler, chassis, side, back, cabling] = resource.readVariants({
    board: `${base}/motherboard.glb`, gpu: `${base}/gpu.glb`, cpu: `${base}/cpu.glb`, memory: `${base}/memory.glb`,
    storage: `${base}/storage.glb`,
    psu: `${base}/psu.glb`,
    cooler: `${base}/cooler.glb`,
    case: `${base}/case.glb`,
    sidePanel: `${base}/sidePanel.glb`, backPanel: `${base}/backPanel.glb`,
    powerCabling: `${base}/powerCabling.glb`,
    boardCandidate: pbrCandidate ? pbrBoard : vrmCandidate ? candidateBoard : undefined,
    gpuCandidate: gpuCandidate ? (props.gpuModelId === 'gpu-arc-a380-cli' ? arcGpu : props.gpuModelId === ventusGpuId ? ventusGpu : props.gpuModelId === pulse6600GpuId ? pulse6600Gpu : candidateGpu) : undefined,
    cpuCandidate: cpuCandidate ? (props.cpuModelId === ryzen7500fId ? ryzen7500f : props.cpuModelId === ryzen8600gId ? ryzen8600g : props.cpuModelId === ryzen9700xId ? ryzen9700x : props.cpuModelId === ryzen5600gId ? ryzen5600g : props.cpuModelId === intel12400Id ? intel12400 : candidateCpu) : undefined,
    memoryCandidate: memoryCandidate ? (props.memoryModelId === corsairMemoryId ? corsairMemory : props.memoryModelId === kingstonDdr4MemoryId ? kingstonDdr4Memory : candidateMemory) : undefined,
    storageCandidate: storageCandidate ? (storageInterface === 'SATA' ? samsungStorage : props.storageModelId === samsung990ProStorageId ? samsung990ProStorage : props.storageModelId === kingstonNv3StorageId ? kingstonNv3Storage : props.storageModelId === wdSn580StorageId ? wdSn580Storage : candidateStorage) : undefined,
    psuCandidate: psuCandidate ? (psuPbr ? pbrPsu : candidatePsu) : undefined,
    coolerCandidate: coolerCandidate ? (props.coolerModelId === 'cooler-noctua-nh-d14' ? nhD14Cooler : coolerPbr ? pbrCooler : candidateCooler) : undefined,
    caseCandidate: caseCandidate ? (casePbr ? pbrCase : candidateCase) : undefined,
    sidePanelCandidate: sideCandidate ? (sidePbr ? pbrSide : candidateSide) : undefined,
    backPanelCandidate: backCandidate ? candidateBack : undefined,
    powerCablingCandidate: cablingCandidate ? candidateCabling : undefined,
  });
  let displayGpu = gpu;
  if (props.gpuModelId === 'gpu-arc-a380-cli' && gpuCandidate && !resource.variantFallbacks().gpu) {
    const standard = resource.read('gpu', [`${base}/gpu.glb`])[0];
    displayGpu = { ...gpu, scene: fitArcToStandard(gpu.scene, standard.scene) } as GLTF;
  }
  const fallbacks = resource.variantFallbacks();
  const useSata = storageCandidate && storageInterface === 'SATA' && !fallbacks.storage;
  const useKingstonNv3 = storageCandidate && props.storageModelId === kingstonNv3StorageId && !fallbacks.storage;
  const useSamsung990Pro = storageCandidate && props.storageModelId === samsung990ProStorageId && !fallbacks.storage;
  const displayStorage = useSata ? { ...storage, scene: sataInScene(storage.scene) } as GLTF
    : useKingstonNv3 ? { ...storage, scene: nv3InScene(storage.scene) } as GLTF
    : useSamsung990Pro ? { ...storage, scene: samsung990ProInScene(storage.scene) } as GLTF : storage;
  const loaded = [board, ...parts.map(id => id === 'gpu' ? displayGpu : id === 'cpu' ? cpu : id === 'memory' ? memory : id === 'storage' ? displayStorage : id === 'psu' ? psu : id === 'cooler' ? cooler : id === 'case' ? chassis : id === 'sidePanel' ? side : id === 'backPanel' ? back : cabling)];
  useReportPreview('variants', realPcPreviewParts.filter(part => fallbacks[part]).join('|'), true, props.gpuModelId === 'gpu-integrated' ? integratedGpuStandardParts : noPreviewStandardParts);
  useEffect(() => {
    if (props.storageModelId === kingstonNv3StorageId) props.onStorageModelStatus?.(kingstonNv3StorageId, useKingstonNv3 ? 'model' : 'fallback');
  }, [props.storageModelId, props.onStorageModelStatus, useKingstonNv3]);
  useEffect(() => {
    if (props.storageModelId === samsung990ProStorageId) props.onStorageModelStatus?.(samsung990ProStorageId, useSamsung990Pro ? 'model' : 'fallback');
  }, [props.storageModelId, props.onStorageModelStatus, useSamsung990Pro]);
  const useKingstonDdr4 = memoryCandidate && props.memoryModelId === kingstonDdr4MemoryId && !fallbacks.memory;
  useEffect(() => {
    if (props.memoryModelId === kingstonDdr4MemoryId) props.onMemoryModelStatus?.(kingstonDdr4MemoryId, useKingstonDdr4 ? 'model' : 'fallback');
  }, [props.memoryModelId, props.onMemoryModelStatus, useKingstonDdr4]);
  const useIntel12400 = cpuCandidate && props.cpuModelId === intel12400Id && !fallbacks.cpu;
  const useRyzen5600g = cpuCandidate && props.cpuModelId === ryzen5600gId && !fallbacks.cpu;
  useEffect(() => {
    if (props.cpuModelId === intel12400Id) props.onCpuModelStatus?.(intel12400Id, useIntel12400 ? 'model' : 'fallback');
  }, [props.cpuModelId, props.onCpuModelStatus, useIntel12400]);
  useEffect(() => {
    if (props.cpuModelId === ryzen5600gId) props.onCpuModelStatus?.(ryzen5600gId, useRyzen5600g ? 'model' : 'fallback');
  }, [props.cpuModelId, props.onCpuModelStatus, useRyzen5600g]);
  return <>{fallbacks.motherboard && <RecoveryNotice retry={retryArc} message={pbrCandidate ? '主板 PBR 候选加载失败，已使用标准主板。' : '主板 VRM 候选加载失败，已使用标准主板。'} />}
    {fallbacks.gpu && props.gpuModelId === 'gpu-arc-a380-cli' && <RecoveryNotice retry={retryArc} message="A380 候选加载失败，已使用标准显卡。" />}
    {fallbacks.gpu && props.gpuModelId === ventusGpuId && <RecoveryNotice retry={retryArc} message="VENTUS 4060 候选加载失败，已使用标准显卡。" />}
    {fallbacks.gpu && props.gpuModelId === pulse6600GpuId && <RecoveryNotice retry={retryArc} message="PULSE RX 6600 候选加载失败，已使用标准显卡。" />}
    {fallbacks.cpu && props.cpuModelId === ryzen7500fId && <RecoveryNotice retry={retryArc} message="7500F 候选加载失败，已使用标准处理器。" />}
    {fallbacks.cpu && props.cpuModelId === ryzen8600gId && <RecoveryNotice retry={retryArc} message="8600G 候选加载失败，已使用标准处理器。" />}
    {fallbacks.cpu && props.cpuModelId === ryzen9700xId && <RecoveryNotice retry={retryArc} message="Ryzen 7 9700X 外观参考加载失败，已回退标准 CPU 示意。" />}
    {fallbacks.cpu && props.cpuModelId === ryzen5600gId && <RecoveryNotice retry={retryArc} message="Ryzen 5 5600G PGA 外观样件加载失败，已回退标准 CPU 示意。" />}
    {fallbacks.cpu && props.cpuModelId === intel12400Id && <RecoveryNotice retry={retryArc} message="i5-12400 参考外观加载失败，已使用标准处理器模型。" />}
    {fallbacks.memory && props.memoryModelId === corsairMemoryId && <RecoveryNotice retry={retryArc} message="VENGEANCE 候选加载失败，已使用标准内存。" />}
    {fallbacks.memory && props.memoryModelId === kingstonDdr4MemoryId && <RecoveryNotice retry={retryArc} message="Kingston FURY Beast 单条模型加载失败，已使用标准内存示意。" />}
    {fallbacks.storage && storageInterface === 'SATA' && <RecoveryNotice retry={retryArc} message="SATA 外形参考加载失败，已切回基础模型并在机箱内显示 SATA 2.5 英寸形态示意。" />}
    {fallbacks.storage && props.storageModelId === kingstonNv3StorageId && <RecoveryNotice retry={retryArc} message="Kingston NV3 型号外观加载失败，已回退到基础 M.2 形态示意。" />}
    {fallbacks.storage && props.storageModelId === samsung990ProStorageId && <RecoveryNotice retry={retryArc} message="Samsung 990 PRO 型号外观候选加载失败，已回退到基础 M.2 形态示意。" />}
    {fallbacks.storage && storageInterface === 'M.2 NVMe' && props.storageModelId !== kingstonNv3StorageId && props.storageModelId !== samsung990ProStorageId && <RecoveryNotice retry={retryArc} message="M.2 NVMe 型号参考加载失败，已使用基础 M.2 形态示意。" />}
    {fallbacks.psu && <RecoveryNotice retry={retryArc} message={props.psuModelId === rm850xPsuId ? 'RM850x 2021 后板结构参考加载失败，已回退标准电源示意。' : 'PSU 候选加载失败，已使用标准电源模型。'} />}
    {fallbacks.cooler && <RecoveryNotice retry={retryArc} message={props.coolerModelId === 'cooler-noctua-nh-d14' ? 'NH-D14 教学近似模型加载失败，已回退标准散热器示意。' : 'CPU 散热器细节候选加载失败，已使用标准散热器。'} />}
    {fallbacks.case && <RecoveryNotice retry={retryArc} message="机箱风扇细节候选加载失败，已使用标准机箱。" />}
    {fallbacks.sidePanel && <RecoveryNotice retry={retryArc} message="玻璃侧板固定件候选加载失败，已使用标准侧板。" />}
    <CurrentModel {...props} coolerModelId={fallbacks.cooler ? undefined : props.coolerModelId} cpuAppearance={useIntel12400 ? 'intel-lga1700-reference' : useRyzen5600g ? 'ryzen-5600g-pga' : undefined} memoryAppearance={useKingstonDdr4 ? 'kingston-ddr4-pair' : undefined} storageInterface={storageInterface} storageModelId={useSata ? samsungStorageId : undefined} storageAppearanceFallback={storageInterface === 'SATA' && !useSata} loaded={loaded} cloneMaterial={resource.cloneMaterial} /></>;
}

function Legacy({ resource, ...props }: RealPcModelProps & { resource: ModelAttempt }) {
  const urls = props.boardRevision === 'v2' ? [REAL_PC_MODEL_URL]
    : [REAL_PC_BOARD_URL, ...parts.map(id => `/models/real-pc/blender-parts/v4.1/${id}.glb`)];
  const loaded = resource.read('legacy', urls);
  useReportPreview('legacy');
  useEffect(() => {
    if (props.storageModelId === kingstonNv3StorageId) props.onStorageModelStatus?.(kingstonNv3StorageId, 'fallback');
    if (props.storageModelId === samsung990ProStorageId) props.onStorageModelStatus?.(samsung990ProStorageId, 'fallback');
  }, [props.storageModelId, props.onStorageModelStatus]);
  useEffect(() => {
    if (props.cpuModelId === intel12400Id) props.onCpuModelStatus?.(intel12400Id, 'fallback');
    if (props.cpuModelId === ryzen5600gId) props.onCpuModelStatus?.(ryzen5600gId, 'fallback');
  }, [props.cpuModelId, props.onCpuModelStatus]);
  return <LegacyModel {...props} loaded={loaded} cloneMaterial={resource.cloneMaterial} />;
}

function OwnedModel(props: RealPcModelProps) {
  const owner = useModelOwner()!;
  const preview = useOptionalRealPcPreview();
  const clearDisplay = preview?.clearDisplay;
  const previewKey = preview?.resourceKey;
  const [attempt, setAttempt] = useState(0);
  const key = JSON.stringify([props.assetBase ?? defaultBase, props.boardRevision ?? 'blender', props.gpuModelId === 'gpu-arc-a380-cli' ? 'arc' : props.gpuModelId === ventusGpuId ? 'ventus' : props.gpuModelId === pulse6600GpuId ? 'pulse6600' : '', props.cpuModelId === ryzen7500fId ? '7500f' : props.cpuModelId === ryzen8600gId ? '8600g' : props.cpuModelId === ryzen9700xId ? '9700x' : props.cpuModelId === ryzen5600gId ? '5600g' : props.cpuModelId === intel12400Id ? 'i5-12400' : '', props.memoryModelId === corsairMemoryId ? 'vengeance' : props.memoryModelId === kingstonDdr4MemoryId ? 'kingston-ddr4' : '', props.storageModelId ?? props.storageInterface ?? '', props.coolerModelId === 'cooler-noctua-nh-d14' ? 'nh-d14' : '', props.psuModelId === rm850xPsuId ? 'rm850x-2021' : '', preview?.resourceKey ?? 'environment', attempt]);
  const retry = useCallback(() => {
    if (previewKey) clearDisplay?.(previewKey);
    if (props.cpuModelId === intel12400Id) props.onCpuModelStatus?.(intel12400Id, 'loading');
    if (props.cpuModelId === ryzen5600gId) props.onCpuModelStatus?.(ryzen5600gId, 'loading');
    if (props.storageModelId === kingstonNv3StorageId) props.onStorageModelStatus?.(kingstonNv3StorageId, 'loading');
    if (props.storageModelId === samsung990ProStorageId) props.onStorageModelStatus?.(samsung990ProStorageId, 'loading');
    if (props.memoryModelId === kingstonDdr4MemoryId) props.onMemoryModelStatus?.(kingstonDdr4MemoryId, 'loading');
    setAttempt(value => value + 1);
  }, [clearDisplay, previewKey, props.cpuModelId, props.onCpuModelStatus, props.storageModelId, props.onStorageModelStatus, props.memoryModelId, props.onMemoryModelStatus]);
  const resource = owner.attempt(key, () => createModelAttempt(key));
  const standardSet = (props.boardRevision ?? 'blender') === 'blender' && (props.assetBase ?? defaultBase) === defaultBase;
  const useVrmCandidate = standardSet && (preview ? preview.selection.motherboard === 'candidate' : import.meta.env.VITE_REAL_PC_VRM_CANDIDATE === 'true');
  const usePbrCandidate = standardSet && (preview
    ? preview.selection.motherboard === 'pbr'
    : import.meta.env.VITE_REAL_PC_PBR_CANDIDATE === 'true');
  const useGpuCandidate = standardSet && props.gpuModelId !== 'gpu-integrated' && props.gpuModelId !== 'gpu-asus-dual-rx-6600-xt' && props.gpuModelId !== 'gpu-rx-6800-xt-reference' && (props.gpuModelId === 'gpu-arc-a380-cli' || props.gpuModelId === ventusGpuId || props.gpuModelId === pulse6600GpuId || (preview ? preview.selection.gpu === 'candidate' : import.meta.env.VITE_REAL_PC_GPU_CANDIDATE === 'true'));
  const useCpuCandidate = standardSet && (props.cpuModelId === ryzen7500fId || props.cpuModelId === ryzen8600gId || props.cpuModelId === ryzen9700xId || props.cpuModelId === ryzen5600gId || props.cpuModelId === intel12400Id || (preview ? preview.selection.cpu === 'candidate' : import.meta.env.VITE_REAL_PC_CPU_CANDIDATE === 'true'));
  const useMemoryCandidate = standardSet && (props.memoryModelId === corsairMemoryId || props.memoryModelId === kingstonDdr4MemoryId || (preview ? preview.selection.memory === 'candidate' : import.meta.env.VITE_REAL_PC_DIMM_CANDIDATE === 'true'));
  const storageInterface = props.storageInterface ?? (props.storageModelId === samsungStorageId ? 'SATA' : undefined);
  const useStorageCandidate = standardSet && (storageInterface === 'SATA' || props.storageModelId === wdSn580StorageId || props.storageModelId === kingstonNv3StorageId || (preview ? preview.selection.storage === 'candidate' : import.meta.env.VITE_REAL_PC_NVME_CANDIDATE === 'true'));
  useEffect(() => {
    if (props.storageModelId === samsung990ProStorageId && useStorageCandidate) props.onStorageModelStatus?.(samsung990ProStorageId, 'loading');
  }, [props.storageModelId, props.onStorageModelStatus, useStorageCandidate]);
  const namedRm850x = props.psuModelId === rm850xPsuId;
  const usePsuCandidate = standardSet && (namedRm850x || (preview
    ? preview.selection.psu === 'candidate' || preview.selection.psu === 'pbr'
    : import.meta.env.VITE_REAL_PC_PSU_CANDIDATE === 'true'));
  const useCoolerCandidate = standardSet && (props.coolerModelId === 'cooler-noctua-nh-d14' || (preview
    ? preview.selection.cooler === 'candidate' || preview.selection.cooler === 'pbr'
    : import.meta.env.VITE_REAL_PC_COOLER_CANDIDATE === 'true'));
  const useCaseCandidate = standardSet && (preview
    ? preview.selection.case === 'candidate' || preview.selection.case === 'pbr'
    : import.meta.env.VITE_REAL_PC_CASE_CANDIDATE === 'true');
  const useSideCandidate = standardSet && (preview
    ? preview.selection.sidePanel === 'candidate' || preview.selection.sidePanel === 'pbr'
    : import.meta.env.VITE_REAL_PC_SIDE_PANEL_CANDIDATE === 'true');
  const useBackCandidate = standardSet && (preview
    ? 'backPanel' in preview.selection && preview.selection.backPanel === 'candidate'
    : import.meta.env.VITE_REAL_PC_BACK_PANEL_CANDIDATE === 'true');
  const useCablingCandidate = standardSet && (preview
    ? preview.selection.powerCabling === 'candidate'
    : import.meta.env.VITE_REAL_PC_CABLING_CANDIDATE === 'true');
  useEffect(owner.occupy, [owner]);
  useEffect(() => owner.commit(resource));
  return (
    <ModelBoundary key={key} fallback={
      <ModelBoundary fallback={<RecoveryNotice retry={retry} unavailable />}>
        <RecoveryNotice retry={retry} />
        <Legacy {...props} resource={resource} />
      </ModelBoundary>
    }>
      {useVrmCandidate || usePbrCandidate || useGpuCandidate || useCpuCandidate || useMemoryCandidate || useStorageCandidate || usePsuCandidate || useCoolerCandidate || useCaseCandidate || useSideCandidate || useBackCandidate || useCablingCandidate
        ? <ModelBoundary fallback={<Current {...props} retryArc={retry} showStorageFallbackNotice resource={resource} />}>
            <CandidateCurrent {...props} retryArc={retry} resource={resource} vrmCandidate={useVrmCandidate} pbrCandidate={usePbrCandidate} gpuCandidate={useGpuCandidate} cpuCandidate={useCpuCandidate} memoryCandidate={useMemoryCandidate} storageCandidate={useStorageCandidate} psuCandidate={usePsuCandidate} psuPbr={!namedRm850x && preview?.selection.psu === 'pbr'} coolerCandidate={useCoolerCandidate} coolerPbr={preview?.selection.cooler === 'pbr'} caseCandidate={useCaseCandidate} casePbr={preview?.selection.case === 'pbr'} sideCandidate={useSideCandidate} sidePbr={preview?.selection.sidePanel === 'pbr'} backCandidate={useBackCandidate} cablingCandidate={useCablingCandidate} />
          </ModelBoundary>
        : <Current {...props} retryArc={retry} resource={resource} />}
    </ModelBoundary>
  );
}

export function RealPcModel(props: RealPcModelProps) {
  const owner = useModelOwner();
  const model = <OwnedModel {...props} />;
  return owner ? model : <RealPcAssetBoundary fallback={null}>{model}</RealPcAssetBoundary>;
}
