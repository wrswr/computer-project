import { Component, useCallback, useEffect, useState, type ReactNode } from 'react';
import { useThree } from '@react-three/fiber';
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
const candidateCpu = '/models/real-pc-cpu-pbr-candidate/cpu.glb';
const candidateMemory = '/models/real-pc-dimm-pbr-candidate/memory.glb';
const candidateStorage = '/models/real-pc-nvme-pbr-candidate/storage.glb';
const candidatePsu = '/models/real-pc-psu-pbr-candidate/psu.glb';
const candidateCooler = '/models/real-pc-cooler-pbr-candidate/cooler.glb';
const candidateCase = '/models/real-pc-case-pbr-candidate/case.glb';
const candidateSide = '/models/real-pc-side-panel-pbr-candidate/sidePanel.glb';
const candidateBack = '/models/real-pc-back-panel-pbr-candidate/backPanel.glb';
const candidateCabling = '/models/real-pc-cabling-candidate/powerCabling.glb';

// Report only from committed model branches. Suspended or abandoned loads never
// publish a display state, and the provider rejects obsolete resource keys.
function useReportPreview(mode: 'current' | 'variants' | 'legacy' | 'unavailable', fallbackMask = '', enabled = true) {
  const preview = useOptionalRealPcPreview();
  const report = preview?.reportDisplay;
  const key = preview?.resourceKey;
  const selection = preview?.selection;
  useEffect(() => {
    if (!enabled || !report || !key || !selection) return;
    const display = Object.fromEntries(realPcPreviewParts.map(part => [part,
      mode === 'legacy' || mode === 'unavailable' ? mode : selection[part] === 'standard' ? 'standard' :
        mode === 'current' || fallbackMask.includes(part) ? 'standard-fallback' : selection[part] === 'pbr' ? 'pbr' : 'candidate',
    ])) as RealPcPreviewDisplay;
    report(key, display);
  }, [enabled, report, key, selection, mode, fallbackMask]);
}

class ModelBoundary extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

// The R3F renderer owns the scene. Attach the accessible notice to its canvas host.
function RecoveryNotice({ retry, unavailable = false }: { retry: () => void; unavailable?: boolean }) {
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
    status.textContent = unavailable ? '3D 模型暂不可用，仍可使用操作台。' : '高清模型加载失败或超时，已切换基础模型。';
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.realPcRetry = '';
    button.textContent = '重试高清模型';
    button.style.cssText = 'margin-top:6px;min-height:44px;padding:6px 12px;color:#fff;background:#304454;border:1px solid #8296a6;border-radius:6px;cursor:pointer;font:inherit';
    button.addEventListener('click', retry);
    notice.append(status, button);
    host.appendChild(notice);
    return () => { button.removeEventListener('click', retry); notice.remove(); };
  }, [canvas, retry, unavailable]);
  return null;
}

function Current({ resource, ...props }: RealPcModelProps & { resource: ModelAttempt }) {
  const base = props.assetBase ?? defaultBase;
  const urls = props.boardRevision === 'v2' ? [REAL_PC_MODEL_URL]
    : ['motherboard', ...parts].map(id => `${base}/${id}.glb`);
  const loaded = resource.read('current', urls);
  useReportPreview('current');
  return <CurrentModel {...props} loaded={loaded} cloneMaterial={resource.cloneMaterial} />;
}

function CandidateCurrent({ resource, vrmCandidate, pbrCandidate, gpuCandidate, cpuCandidate, memoryCandidate, storageCandidate, psuCandidate, coolerCandidate, caseCandidate, sideCandidate, backCandidate, cablingCandidate, ...props }: RealPcModelProps & {
  resource: ModelAttempt; vrmCandidate: boolean; pbrCandidate: boolean; gpuCandidate: boolean; cpuCandidate: boolean; memoryCandidate: boolean; storageCandidate: boolean; psuCandidate: boolean; coolerCandidate: boolean; caseCandidate: boolean; sideCandidate: boolean; backCandidate: boolean; cablingCandidate: boolean;
}) {
  const base = props.assetBase ?? defaultBase;
  const [board, gpu, cpu, memory, storage, psu, cooler, chassis, side, back, cabling] = resource.readVariants({
    board: `${base}/motherboard.glb`, gpu: `${base}/gpu.glb`, cpu: `${base}/cpu.glb`, memory: `${base}/memory.glb`,
    storage: `${base}/storage.glb`,
    psu: `${base}/psu.glb`,
    cooler: `${base}/cooler.glb`,
    case: `${base}/case.glb`,
    sidePanel: `${base}/sidePanel.glb`, backPanel: `${base}/backPanel.glb`,
    powerCabling: `${base}/powerCabling.glb`,
    boardCandidate: pbrCandidate ? pbrBoard : vrmCandidate ? candidateBoard : undefined,
    gpuCandidate: gpuCandidate ? candidateGpu : undefined,
    cpuCandidate: cpuCandidate ? candidateCpu : undefined,
    memoryCandidate: memoryCandidate ? candidateMemory : undefined,
    storageCandidate: storageCandidate ? candidateStorage : undefined,
    psuCandidate: psuCandidate ? candidatePsu : undefined,
    coolerCandidate: coolerCandidate ? candidateCooler : undefined,
    caseCandidate: caseCandidate ? candidateCase : undefined,
    sidePanelCandidate: sideCandidate ? candidateSide : undefined,
    backPanelCandidate: backCandidate ? candidateBack : undefined,
    powerCablingCandidate: cablingCandidate ? candidateCabling : undefined,
  });
  const loaded = [board, ...parts.map(id => id === 'gpu' ? gpu : id === 'cpu' ? cpu : id === 'memory' ? memory : id === 'storage' ? storage : id === 'psu' ? psu : id === 'cooler' ? cooler : id === 'case' ? chassis : id === 'sidePanel' ? side : id === 'backPanel' ? back : cabling)];
  const fallbacks = resource.variantFallbacks();
  useReportPreview('variants', realPcPreviewParts.filter(part => fallbacks[part]).join('|'));
  return <CurrentModel {...props} loaded={loaded} cloneMaterial={resource.cloneMaterial} />;
}

function Legacy({ resource, ...props }: RealPcModelProps & { resource: ModelAttempt }) {
  const urls = props.boardRevision === 'v2' ? [REAL_PC_MODEL_URL]
    : [REAL_PC_BOARD_URL, ...parts.map(id => `/models/real-pc/blender-parts/v4.1/${id}.glb`)];
  const loaded = resource.read('legacy', urls);
  useReportPreview('legacy');
  return <LegacyModel {...props} loaded={loaded} cloneMaterial={resource.cloneMaterial} />;
}

function OwnedModel(props: RealPcModelProps) {
  const owner = useModelOwner()!;
  const preview = useOptionalRealPcPreview();
  const clearDisplay = preview?.clearDisplay;
  const previewKey = preview?.resourceKey;
  const [attempt, setAttempt] = useState(0);
  const key = JSON.stringify([props.assetBase ?? defaultBase, props.boardRevision ?? 'blender', preview?.resourceKey ?? 'environment', attempt]);
  const retry = useCallback(() => {
    if (previewKey) clearDisplay?.(previewKey);
    setAttempt(value => value + 1);
  }, [clearDisplay, previewKey]);
  const resource = owner.attempt(key, () => createModelAttempt(key));
  const standardSet = (props.boardRevision ?? 'blender') === 'blender' && (props.assetBase ?? defaultBase) === defaultBase;
  const useVrmCandidate = standardSet && (preview ? preview.selection.motherboard === 'candidate' : import.meta.env.VITE_REAL_PC_VRM_CANDIDATE === 'true');
  const usePbrCandidate = standardSet && (preview
    ? preview.selection.motherboard === 'pbr'
    : import.meta.env.VITE_REAL_PC_PBR_CANDIDATE === 'true');
  const useGpuCandidate = standardSet && (preview ? preview.selection.gpu === 'candidate' : import.meta.env.VITE_REAL_PC_GPU_CANDIDATE === 'true');
  const useCpuCandidate = standardSet && (preview ? preview.selection.cpu === 'candidate' : import.meta.env.VITE_REAL_PC_CPU_CANDIDATE === 'true');
  const useMemoryCandidate = standardSet && (preview ? preview.selection.memory === 'candidate' : import.meta.env.VITE_REAL_PC_DIMM_CANDIDATE === 'true');
  const useStorageCandidate = standardSet && (preview ? preview.selection.storage === 'candidate' : import.meta.env.VITE_REAL_PC_NVME_CANDIDATE === 'true');
  const usePsuCandidate = standardSet && (preview
    ? 'psu' in preview.selection && preview.selection.psu === 'candidate'
    : import.meta.env.VITE_REAL_PC_PSU_CANDIDATE === 'true');
  const useCoolerCandidate = standardSet && (preview
    ? 'cooler' in preview.selection && preview.selection.cooler === 'candidate'
    : import.meta.env.VITE_REAL_PC_COOLER_CANDIDATE === 'true');
  const useCaseCandidate = standardSet && (preview
    ? 'case' in preview.selection && preview.selection.case === 'candidate'
    : import.meta.env.VITE_REAL_PC_CASE_CANDIDATE === 'true');
  const useSideCandidate = standardSet && (preview
    ? 'sidePanel' in preview.selection && preview.selection.sidePanel === 'candidate'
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
        ? <ModelBoundary fallback={<Current {...props} resource={resource} />}>
            <CandidateCurrent {...props} resource={resource} vrmCandidate={useVrmCandidate} pbrCandidate={usePbrCandidate} gpuCandidate={useGpuCandidate} cpuCandidate={useCpuCandidate} memoryCandidate={useMemoryCandidate} storageCandidate={useStorageCandidate} psuCandidate={usePsuCandidate} coolerCandidate={useCoolerCandidate} caseCandidate={useCaseCandidate} sideCandidate={useSideCandidate} backCandidate={useBackCandidate} cablingCandidate={useCablingCandidate} />
          </ModelBoundary>
        : <Current {...props} resource={resource} />}
    </ModelBoundary>
  );
}

export function RealPcModel(props: RealPcModelProps) {
  const owner = useModelOwner();
  const model = <OwnedModel {...props} />;
  return owner ? model : <RealPcAssetBoundary fallback={null}>{model}</RealPcAssetBoundary>;
}
