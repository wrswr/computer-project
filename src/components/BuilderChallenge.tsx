import { Suspense, lazy, useEffect, useState } from 'react';
import {
  getHardwarePart,
  starterBuildChallenge,
  vramSurvivalChallenge,
  graduationChallenge,
  laptopFieldOpsChallenge,
  caseAirflowChallenge,
  powerCablingChallenge,
  sffBuildChallenge,
  ssdThermalChallenge,
  displaySignalChallenge,
  vrmSustainedChallenge,
  pcieExpansionChallenge,
  storageTopologyChallenge,
  networkUplinkChallenge,
  integratedGraphicsPracticeChallenge,
  memoryBandwidthPracticeChallenge,
  storageLinkPracticeChallenge,
  getDefaultBuildSelection,
  getBuildCategories,
  getBuildHardwarePart,
  getBuildParts,
  CURRENT_HARDWARE_CATALOG_VERSION,
  type BuildSelection,
  type BuildChallenge as BuildChallengeData,
  type BuildSubmission,
  type BuildComponentCategory,
  type PowerCablingPart,
} from '../content/hardware';
import { evaluateBuild, hasBuildResultForRules, resolveBuildGraphics } from '../simulation/build-compatibility';
import { resolveBuildMemoryBandwidth } from '../simulation/build-memory-bandwidth';
import { ApiError, submitBuildLeaderboardResult } from '../storage/cloud-progress';
import { playGameSfx } from '../audio/game-sfx';
import { BuildHardwareComparison } from './BuildHardwareComparison';
import { BuildConflictWorkbench } from './BuildConflictWorkbench';
import { BuildGraphicsPrediction } from './BuildGraphicsPrediction';
import { BuildPlatformPrediction } from './BuildPlatformPrediction';
import { AudioWorkstationPractice } from './AudioWorkstationPractice';
import { BuildPowerCoolingPrediction } from './BuildPowerCoolingPrediction';
import { BuildCaseClearancePreview } from './BuildCaseClearancePreview';
import { BuildPostSequence } from './BuildPostSequence';
import { BuildStoragePrediction } from './BuildStoragePrediction';
import { BuilderGpuPowerTopology } from './BuilderGpuPowerTopology';
import { assessRtx4070SuperFeAdapterPath } from '../simulation/build-gpu-power';
import { CpuCacheStructureStudy } from './CpuCacheStructureStudy';
import { BuildGraphicsSelectionInfo, ProcessorGraphicsInfo } from './ProcessorGraphicsInfo';
import './BuilderChallenge.css';

const AtlasModelViewer = lazy(() => import('./AtlasModelViewer').then(module => ({ default: module.AtlasModelViewer })));

function BuilderGpuReference({ asus6600Xt }: { asus6600Xt: boolean }) {
  const [open, setOpen] = useState(false);
  const referenceId = asus6600Xt ? 'reference-asus-dual-rx6600xt-photo' : 'reference-radeon-rx6800xt-photo';
  return <details className="builder-gpu-reference" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>查看独立 GPU 外观参考</summary>
    <small>参考样件独立于当前选件，不会改变配置或评分。</small>
    {open && <Suspense fallback={<p role="status">正在载入 GPU 观察器…</p>}>
      <AtlasModelViewer key={referenceId} partId="gpu" name={asus6600Xt ? 'ASUS Dual RX 6600 XT 外观参考' : 'RX 6800 XT 外观参考'} initialModelId={referenceId} />
    </Suspense>}
  </details>;
}

function BuilderCoolerReference() {
  const [open, setOpen] = useState(false);
  return <details className="builder-cooler-reference" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>观察 NH-D14 照片参考样件</summary>
    <small>独立教学外观参考，不放入主装配位，也不改变当前装配或评分。</small>
    {open && <Suspense fallback={<p role="status">正在载入 NH-D14 观察器…</p>}>
      <AtlasModelViewer partId="cooling" name="Noctua NH-D14 外观参考" initialModelId="reference-noctua-nh-d14-photo" />
    </Suspense>}
  </details>;
}

type BuilderChallengeProps = {
  focusChallengeId?: string;
  challenges: BuildChallengeData[];
  contentVersion: string;
  selection: BuildSelection;
  completedChallengeIds: string[];
  completedResults: Record<string, BuildSubmission>;
  graduationUnlocked: boolean;
  onRequireLogin: () => void;
  onSelectionChange: (selection: BuildSelection) => void;
  onComplete: (challengeId: string, result: BuildSubmission) => void;
};

const issueKindLabels = {
  compatibility: '兼容性',
  requirement: '任务要求',
} as const;

const linkedConflictParts: Record<string, BuildComponentCategory[]> = {
  'case-board-size': ['case', 'motherboard'],
  'case-psu-size': ['case', 'psu'],
  'case-volume-target': ['case'],
  'gpu-clearance': ['case', 'gpu'],
  'cooler-clearance': ['case', 'cooler'],
  'display-connector': ['monitor', 'videoCable'],
  'pcie-slot-conflict': ['motherboard', 'captureCard'],
  'pcie-gpu-lane-share': ['motherboard', 'gpu', 'captureCard'],
  'storage-shared-sata-port': ['motherboard', 'storage', 'secondaryStorage'],
  'storage-primary-sata-port-required': ['motherboard', 'storage'],
  'network-antenna-interface': ['networkAdapter', 'networkAntenna'],
  'network-antenna-missing': ['networkAdapter', 'networkAntenna'],
  'network-throughput-target': ['networkAdapter', 'networkAntenna'],
  'network-latency-target': ['networkAdapter', 'networkAntenna'],
};

const compactBuildIssueLabels: Record<string, string> = {
  'case-board-size': '主板尺寸不匹配',
  'case-psu-size': '电源外形不匹配',
  'case-volume-target': '机箱体积超限',
  'gpu-clearance': '显卡长度超限',
  'cooler-clearance': '散热器高度超限',
  'vram-target': '显存容量不足',
  'case-airflow-target': '风道风量不足',
  'display-resolution-target': '面板分辨率不足',
  'display-refresh-target': '面板刷新不足',
  'display-connector': '视频线接口不匹配',
  'display-cable-bandwidth': '线缆无法承载目标模式',
  'pcie-slot-conflict': '扩展槽通道不足',
  'pcie-gpu-lane-share': 'GPU 通道被共享',
  'capture-throughput-target': '采集卡流送能力不足',
  'storage-shared-sata-port': 'M.2_2 让 SATA 系统盘掉线',
  'secondary-storage-speed-target': '扩展盘读取不足',
  'network-antenna-interface': '网卡与天线不匹配',
  'network-antenna-missing': '无线天线未接齐',
  'network-throughput-target': '回传吞吐不足',
  'network-latency-target': '指挥延迟过高',
};

const BuilderAssemblyPreview = lazy(() => import('../scene/BuilderAssemblyPreview').then((module) => ({ default: module.BuilderAssemblyPreview })));
const ArcA380Candidate = lazy(() => import('../scene/ArcA380Preview').then((module) => ({ default: module.ArcA380Candidate })));

export function BuilderChallenge({
  focusChallengeId,
  challenges,
  contentVersion,
  selection,
  completedChallengeIds,
  completedResults,
  graduationUnlocked,
  onRequireLogin,
  onSelectionChange,
  onComplete,
}: BuilderChallengeProps) {
  const [submitted, setSubmitted] = useState(false);
  const [submittedScoreDelta, setSubmittedScoreDelta] = useState<number | null>(null);
  const [focusedPartId, setFocusedPartId] = useState<BuildComponentCategory | null>(null);
  const [focusRequest, setFocusRequest] = useState(0);
  const [rankedStatus, setRankedStatus] = useState<'idle' | 'submitting' | 'submitted' | 'login' | 'error'>('idle');
  const [rankedMessage, setRankedMessage] = useState('');
  const starterChallenge = challenges.find((item) => item.id === starterBuildChallenge.id) ?? starterBuildChallenge;
  const graduationChallengeData = challenges.find((item) => item.id === graduationChallenge.id) ?? graduationChallenge;
  const laptopChallenge = challenges.find((item) => item.id === laptopFieldOpsChallenge.id) ?? laptopFieldOpsChallenge;
  const caseAirflowChallengeData = challenges.find((item) => item.id === caseAirflowChallenge.id) ?? caseAirflowChallenge;
  const powerCablingChallengeData = challenges.find((item) => item.id === powerCablingChallenge.id) ?? powerCablingChallenge;
  const sffBuildChallengeData = challenges.find((item) => item.id === sffBuildChallenge.id) ?? sffBuildChallenge;
  const ssdThermalChallengeData = challenges.find((item) => item.id === ssdThermalChallenge.id) ?? ssdThermalChallenge;
  const displaySignalChallengeData = challenges.find((item) => item.id === displaySignalChallenge.id) ?? displaySignalChallenge;
  const vrmSustainedChallengeData = challenges.find((item) => item.id === vrmSustainedChallenge.id) ?? vrmSustainedChallenge;
  const pcieExpansionChallengeData = challenges.find((item) => item.id === pcieExpansionChallenge.id) ?? pcieExpansionChallenge;
  const storageTopologyChallengeData = challenges.find((item) => item.id === storageTopologyChallenge.id) ?? storageTopologyChallenge;
  const networkUplinkChallengeData = challenges.find((item) => item.id === networkUplinkChallenge.id) ?? networkUplinkChallenge;
  const vramChallenge = challenges.find((item) => item.id === vramSurvivalChallenge.id) ?? vramSurvivalChallenge;
  const starterCompleted = completedChallengeIds.includes(starterChallenge.id);
  const defaultChallengeId = graduationUnlocked
    ? graduationChallengeData.id
    : starterCompleted
      ? vramChallenge.id
      : starterChallenge.id;
  const normalizedFocusId = focusChallengeId?.toUpperCase();
  const focusIsAvailable = normalizedFocusId === starterChallenge.id ||
    (normalizedFocusId === storageLinkPracticeChallenge.id && starterCompleted) ||
    (normalizedFocusId === memoryBandwidthPracticeChallenge.id && starterCompleted) ||
    (normalizedFocusId === integratedGraphicsPracticeChallenge.id && starterCompleted) ||
    (normalizedFocusId === vramChallenge.id && starterCompleted) ||
    (normalizedFocusId === graduationChallengeData.id && graduationUnlocked) ||
    (normalizedFocusId === laptopChallenge.id && starterCompleted) ||
    (normalizedFocusId === caseAirflowChallengeData.id && starterCompleted) ||
    (normalizedFocusId === powerCablingChallengeData.id && starterCompleted) ||
    (normalizedFocusId === sffBuildChallengeData.id && starterCompleted) ||
    (normalizedFocusId === ssdThermalChallengeData.id && starterCompleted) ||
    (normalizedFocusId === displaySignalChallengeData.id && starterCompleted) ||
    (normalizedFocusId === vrmSustainedChallengeData.id && starterCompleted) ||
    (normalizedFocusId === storageTopologyChallengeData.id && starterCompleted) ||
    (normalizedFocusId === networkUplinkChallengeData.id && starterCompleted);
  const pcieFocusAvailable = normalizedFocusId === pcieExpansionChallengeData.id && starterCompleted;
  const finalFocusIsAvailable = focusIsAvailable || pcieFocusAvailable;
  const initialChallengeId = finalFocusIsAvailable ? normalizedFocusId! : defaultChallengeId;
  const [challengeId, setChallengeId] = useState(initialChallengeId);
  const [draftSelection, setDraftSelection] = useState(() => completedResults[initialChallengeId]?.selection ??
    (initialChallengeId === memoryBandwidthPracticeChallenge.id || initialChallengeId === storageLinkPracticeChallenge.id ? getDefaultBuildSelection(initialChallengeId) :
    ([caseAirflowChallengeData.id, powerCablingChallengeData.id, sffBuildChallengeData.id, ssdThermalChallengeData.id, displaySignalChallengeData.id, vrmSustainedChallengeData.id, pcieExpansionChallengeData.id, storageTopologyChallengeData.id, networkUplinkChallengeData.id, integratedGraphicsPracticeChallenge.id].includes(initialChallengeId) ? getDefaultBuildSelection(initialChallengeId) : selection)));
  const challenge = challenges.find((item) => item.id === challengeId) ?? starterChallenge;
  const completed = completedChallengeIds.includes(challenge.id);
  const completedResult = completedResults[challenge.id];
  const comparableResult = hasBuildResultForRules(completedResult, challenge, contentVersion)
    ? completedResult
    : undefined;
  const isGraduation = challenge.id === graduationChallengeData.id;
  const isVramChallenge = challenge.id === vramChallenge.id;
  const isLaptopChallenge = challenge.deviceFormFactor === 'laptop';
  const isPowerCablingChallenge = challenge.requiredComponentCategories?.includes('powerCabling') === true;
  const isSffChallenge = challenge.maximumCaseVolumeLiters !== undefined;
  const isSsdThermalChallenge = challenge.requiredComponentCategories?.includes('ssdCooling') === true;
  const isDisplayChallenge = challenge.requiredComponentCategories?.includes('monitor') === true;
  const isVrmSustainedChallenge = challenge.targetCpuLoadPercent !== undefined;
  const isPcieExpansionChallenge = challenge.requiredComponentCategories?.includes('captureCard') === true;
  const isStorageTopologyChallenge = challenge.requiredComponentCategories?.includes('secondaryStorage') === true;
  const isNetworkUplinkChallenge = challenge.requiredComponentCategories?.includes('networkAdapter') === true;
  const visiblePrimarySataPort = challenge.primarySataPortOptions
    ? draftSelection.primarySataPort
    : challenge.primarySataPort;
  const challengeCategories = getBuildCategories(challenge);
  useEffect(() => {
    if (!focusedPartId) return;
    const mobileAssemblyPicker = window.matchMedia('(max-width: 720px)').matches;
    const stageAssemblyPicker = window.matchMedia('(min-width: 1100px)').matches;
    const selector = document.getElementById(mobileAssemblyPicker || stageAssemblyPicker ? 'builder-stage-part-select' : `part-${focusedPartId}`);
    selector?.focus({ preventScroll: true });
    if (!mobileAssemblyPicker && !stageAssemblyPicker) {
      selector?.scrollIntoView({
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
        block: 'center',
      });
    }
  }, [challenge.id, focusRequest, focusedPartId]);
  const report = evaluateBuild(draftSelection, challenge);
  const memoryBandwidth = challenge.minimumMemoryBandwidthGBs !== undefined ? resolveBuildMemoryBandwidth(draftSelection, CURRENT_HARDWARE_CATALOG_VERSION) : undefined;
  const selectedNetworkAdapter = getBuildHardwarePart('networkAdapter', draftSelection.networkAdapter ?? '');
  const selectedNetworkAntenna = getBuildHardwarePart('networkAntenna', draftSelection.networkAntenna ?? '');
  const displaySignalState = report.issues.some((issue) => issue.id === 'display-connector')
    ? 'disconnected' as const
    : report.issues.some((issue) => issue.id === 'display-refresh-target' || issue.id === 'display-cable-bandwidth')
      ? 'limited' as const
      : 'ready' as const;
  const missionTelemetry = isSsdThermalChallenge
    ? `NVMe 实况：${report.storageControllerTemperatureC ?? '—'}°C · 热降速 ${report.storageThermalThrottlePercent ?? '—'}% · 稳态读取 ${report.storageThermallyLimitedReadMbps?.toLocaleString('zh-CN') ?? '—'} / ${challenge.minStorageReadMb?.toLocaleString('zh-CN') ?? '—'} MB/s`
      : isDisplayChallenge
      ? `${displaySignalState === 'disconnected' ? '信号中断' : displaySignalState === 'limited' ? '信号受限' : '信号已达标'} · 渲染等级 ${getHardwarePart('gpu', draftSelection.gpu)?.tier ?? 0}/${challenge.minGpuTier} · 输出 ${report.displayWidthPx ?? 0}×${report.displayHeightPx ?? 0} @ ${report.displayRefreshHz ?? 0} Hz → 目标 ${challenge.minimumDisplayWidthPx}×${challenge.minimumDisplayHeightPx} @ ${challenge.minimumDisplayRefreshHz} Hz`
      : isVrmSustainedChallenge
        ? `CPU ${challenge.targetCpuLoadPercent}% 持续负载 · VRM ${report.motherboardVrmTemperatureC ?? '—'}°C · 功率限制 ${report.motherboardVrmPowerLimitPercent ?? '—'}% · 有效 CPU 等级 ${report.effectiveCpuTier ?? '—'} / ${challenge.minCpuTier}`
        : isPcieExpansionChallenge
          ? (() => {
            const board = getHardwarePart('motherboard', draftSelection.motherboard);
            const card = getBuildHardwarePart('captureCard', draftSelection.captureCard ?? '');
            return `GPU 通道 x${board?.gpuPcieLanesWithCaptureCard ?? 0} / 目标 x${challenge.minimumGpuPcieLanesWithCaptureCard} · 扩展卡 x${card && 'requiredPcieLanes' in card ? card.requiredPcieLanes : 0} / 主板槽 x${board?.secondaryPcieSlotLanes ?? 0} · 流送 ${card && 'streamThroughputMbps' in card ? card.streamThroughputMbps.toLocaleString('zh-CN') : 0} / ${challenge.minimumCaptureCardThroughputMbps?.toLocaleString('zh-CN')} 教学 Mbps`;
          })()
        : isStorageTopologyChallenge
          ? (() => {
            const board = getHardwarePart('motherboard', draftSelection.motherboard);
            const primary = getHardwarePart('storage', draftSelection.storage);
            const expansion = getBuildHardwarePart('secondaryStorage', draftSelection.secondaryStorage ?? '');
            const shared = visiblePrimarySataPort !== undefined && expansion?.interface === 'M.2 NVMe' && primary?.interface === 'SATA' && board?.m2Slot2DisablesSataPorts?.includes(visiblePrimarySataPort);
            const expansionLink = expansion?.interface === 'M.2 NVMe' ? 'M.2_2' : expansion?.interface === 'SATA' ? 'SATA 扩展盘' : '未选择扩展盘';
            return `主盘 SATA_${visiblePrimarySataPort ?? '待确认'} · 扩展盘 ${expansionLink} ${expansion && 'readSpeedMb' in expansion ? expansion.readSpeedMb.toLocaleString('zh-CN') : 0}/${challenge.minimumSecondaryStorageReadMb?.toLocaleString('zh-CN')} MB/s · ${shared ? '端口冲突' : visiblePrimarySataPort === undefined ? '端口待确认' : '未触发禁用'}`;
          })()
        : isNetworkUplinkChallenge
          ? `标称 ${selectedNetworkAdapter && 'nominalLinkMbps' in selectedNetworkAdapter ? selectedNetworkAdapter.nominalLinkMbps.toLocaleString('zh-CN') : '—'} Mbps · 可用 ${report.networkThroughputMbps?.toLocaleString('zh-CN') ?? '—'} / ${challenge.minimumNetworkThroughputMbps?.toLocaleString('zh-CN')} Mbps · 延迟 ${report.networkLatencyMs ?? '—'} / ≤${challenge.maximumNetworkLatencyMs} ms · 丢包趋势 ${report.networkPacketLossPercent ?? '—'}%`
      : undefined;
  const selectedCaseCooling = getBuildHardwarePart('caseCooling', draftSelection.caseCooling ?? '');
  const selectedPowerCabling = getBuildHardwarePart('powerCabling', draftSelection.powerCabling ?? '');
  const selectedGpu = getHardwarePart('gpu', draftSelection.gpu);
  const selectedSsdCooling = getBuildHardwarePart('ssdCooling', draftSelection.ssdCooling ?? '');
  const selectedMonitor = getBuildHardwarePart('monitor', draftSelection.monitor ?? '');
  const selectedVideoCable = getBuildHardwarePart('videoCable', draftSelection.videoCable ?? '');
  const selectedCaptureCard = getBuildHardwarePart('captureCard', draftSelection.captureCard ?? '');
  const assemblyParts = challengeCategories.map(({ id, label }) => {
    const relatedIssues = report.issues.filter((issue) => issue.category === id || linkedConflictParts[issue.id]?.includes(id));
    const primaryIssue = relatedIssues.find((issue) => issue.category === id) ?? relatedIssues[0];
    return {
      id,
      label: id === 'gpu' && draftSelection.gpu === 'gpu-integrated' ? '显卡位 · CPU 集显' : label,
      // The integrated option leaves the physical expansion-card slot empty.
      name: id === 'gpu' && draftSelection.gpu === 'gpu-integrated' ? '' : getBuildHardwarePart(id, draftSelection[id] ?? '')?.name ?? '',
      selectedId: draftSelection[id] ?? '',
      choices: getBuildParts(id, challenge).map(({ id: partId, name }) => ({ id: partId, name })),
      fanCount: selectedCaseCooling && 'fanCount' in selectedCaseCooling && id === 'caseCooling' ? selectedCaseCooling.fanCount : undefined,
      fanSizeMm: selectedCaseCooling && 'fanSizeMm' in selectedCaseCooling && id === 'caseCooling' ? selectedCaseCooling.fanSizeMm : undefined,
      airflowCfm: selectedCaseCooling && 'airflowCfm' in selectedCaseCooling && id === 'caseCooling' ? selectedCaseCooling.airflowCfm : undefined,
      atx24PinConnected: selectedPowerCabling && 'atx24PinConnected' in selectedPowerCabling && id === 'powerCabling' ? selectedPowerCabling.atx24PinConnected : undefined,
      cpuEpsConnected: selectedPowerCabling && 'cpuEpsConnector' in selectedPowerCabling && id === 'powerCabling' ? selectedPowerCabling.cpuEpsConnector === 'EPS-8-pin' : undefined,
      gpuPowerConnected: selectedPowerCabling && 'gpuConnectors' in selectedPowerCabling && id === 'powerCabling' ? selectedPowerCabling.gpuConnectors.length > 0 : undefined,
      gpuPowerConnector: id === 'gpu' && draftSelection.gpu !== 'gpu-integrated' ? getHardwarePart('gpu', draftSelection.gpu)?.powerConnector : undefined,
      heatsinkEfficiencyPercent: selectedSsdCooling && 'heatsinkEfficiencyPercent' in selectedSsdCooling && id === 'ssdCooling' ? selectedSsdCooling.heatsinkEfficiencyPercent : undefined,
      resolutionWidthPx: selectedMonitor && 'resolutionWidthPx' in selectedMonitor && id === 'monitor' ? selectedMonitor.resolutionWidthPx : undefined,
      resolutionHeightPx: selectedMonitor && 'resolutionHeightPx' in selectedMonitor && id === 'monitor' ? selectedMonitor.resolutionHeightPx : undefined,
      refreshHz: selectedMonitor && 'refreshHz' in selectedMonitor && id === 'monitor' ? selectedMonitor.refreshHz : undefined,
      vrmTemperatureC: id === 'motherboard' && isVrmSustainedChallenge ? report.motherboardVrmTemperatureC : undefined,
      vrmPowerLimitPercent: id === 'motherboard' && isVrmSustainedChallenge ? report.motherboardVrmPowerLimitPercent : undefined,
      vrmCoolingEfficiencyPercent: id === 'motherboard' && isVrmSustainedChallenge ? report.motherboardVrmCoolingEfficiencyPercent : undefined,
      pcieSlotLanes: id === 'motherboard' && isPcieExpansionChallenge ? getHardwarePart('motherboard', draftSelection.motherboard)?.secondaryPcieSlotLanes : undefined,
      gpuPcieLanesWithCaptureCard: id === 'motherboard' && isPcieExpansionChallenge ? getHardwarePart('motherboard', draftSelection.motherboard)?.gpuPcieLanesWithCaptureCard : undefined,
      captureCardRequiredLanes: id === 'captureCard' && selectedCaptureCard && 'requiredPcieLanes' in selectedCaptureCard ? selectedCaptureCard.requiredPcieLanes : undefined,
      captureCardThroughputMbps: id === 'captureCard' && selectedCaptureCard && 'streamThroughputMbps' in selectedCaptureCard ? selectedCaptureCard.streamThroughputMbps : undefined,
      networkAdapterInterface: id === 'networkAdapter' && selectedNetworkAdapter && 'interface' in selectedNetworkAdapter ? selectedNetworkAdapter.interface : undefined,
      networkAdapterAntennaPorts: id === 'networkAdapter' && selectedNetworkAdapter && 'antennaPorts' in selectedNetworkAdapter ? selectedNetworkAdapter.antennaPorts : undefined,
      networkAntennaCount: id === 'networkAntenna' && selectedNetworkAntenna && 'connectedAntennas' in selectedNetworkAntenna ? selectedNetworkAntenna.connectedAntennas : undefined,
      networkSignalQualityPercent: id === 'networkAntenna' && selectedNetworkAntenna && 'modeledSignalQualityPercent' in selectedNetworkAntenna ? selectedNetworkAntenna.modeledSignalQualityPercent : undefined,
      networkThroughputMbps: isNetworkUplinkChallenge ? report.networkThroughputMbps : undefined,
      networkLatencyMs: isNetworkUplinkChallenge ? report.networkLatencyMs : undefined,
      connectors: selectedMonitor && 'connectors' in selectedMonitor && id === 'monitor' ? selectedMonitor.connectors : undefined,
      cableConnector: selectedVideoCable && 'connector' in selectedVideoCable && id === 'videoCable' ? selectedVideoCable.connector : undefined,
      cableMaxWidthPx: selectedVideoCable && 'maxWidthPx' in selectedVideoCable && id === 'videoCable' ? selectedVideoCable.maxWidthPx : undefined,
      cableMaxHeightPx: selectedVideoCable && 'maxHeightPx' in selectedVideoCable && id === 'videoCable' ? selectedVideoCable.maxHeightPx : undefined,
      cableMaxRefreshHz: selectedVideoCable && 'maxRefreshHz' in selectedVideoCable && id === 'videoCable' ? selectedVideoCable.maxRefreshHz : undefined,
      displaySignalState: id === 'monitor' && isDisplayChallenge ? displaySignalState : undefined,
      connectorMismatch: id === 'videoCable' && report.issues.some((issue) => issue.id === 'display-connector'),
      cableBandwidthLimited: id === 'videoCable' && report.issues.some((issue) => issue.id === 'display-cable-bandwidth'),
      compactCase: id === 'case' && draftSelection.case === 'case-sff-12l',
      miniItxBoard: id === 'motherboard' && getHardwarePart('motherboard', draftSelection.motherboard)?.formFactor === 'Mini-ITX',
      sfxPsu: id === 'psu' && getHardwarePart('psu', draftSelection.psu)?.formFactor === 'SFX',
      lowProfileCooler: id === 'cooler' && (getHardwarePart('cooler', draftSelection.cooler)?.heightMm ?? Infinity) <= 65,
      gpuLengthMm: id === 'gpu' ? getHardwarePart('gpu', draftSelection.gpu)?.lengthMm : undefined,
      gpuClearanceMm: id === 'gpu' ? getHardwarePart('case', draftSelection.case)?.gpuClearanceMm : undefined,
      coolerHeightMm: id === 'cooler' ? getHardwarePart('cooler', draftSelection.cooler)?.heightMm : undefined,
      coolerClearanceMm: id === 'cooler' ? getHardwarePart('case', draftSelection.case)?.coolerClearanceMm : undefined,
      issue: relatedIssues.length > 0,
      issueMessage: relatedIssues.map((issue) => compactBuildIssueLabels[issue.id] ?? issue.title).join(' · '),
      issueDetail: primaryIssue?.detail,
    };
  });
  const focusedPartLabel = challengeCategories.find(({ id }) => id === focusedPartId)?.label;
  const selectedCpu = getHardwarePart('cpu', draftSelection.cpu);
  const selectedMotherboard = getHardwarePart('motherboard', draftSelection.motherboard);
  const selectedMemory = getHardwarePart('memory', draftSelection.memory);
  const selectedPsu = getHardwarePart('psu', draftSelection.psu);
  const powerCablingRequired = challenge.requiredComponentCategories?.includes('powerCabling') === true;
  const gpuAdapterAssessment = assessRtx4070SuperFeAdapterPath({
    gpu: selectedGpu,
    psu: selectedPsu,
    powerCabling: powerCablingRequired && selectedPowerCabling && 'compatiblePsuCableFamilies' in selectedPowerCabling ? selectedPowerCabling as PowerCablingPart : undefined,
    challengeRequiresPowerCabling: powerCablingRequired,
    catalogVersion: CURRENT_HARDWARE_CATALOG_VERSION,
  });
  const selectedLaptopMemory = getBuildHardwarePart('laptopMemory', draftSelection.laptopMemory ?? '');
  const selectedBattery = getBuildHardwarePart('battery', draftSelection.battery ?? '');
  const selectedAdapter = getBuildHardwarePart('adapter', draftSelection.adapter ?? '');
  const selectedLaptopPlatform = getBuildHardwarePart('laptopPlatform', draftSelection.laptopPlatform ?? '');
  const laptopMobileWorkload = selectedLaptopPlatform && 'mobileWorkloadPowerW' in selectedLaptopPlatform ? selectedLaptopPlatform.mobileWorkloadPowerW : 0;
  const laptopAdapterRatio = selectedAdapter && 'wattageW' in selectedAdapter ? selectedAdapter.wattageW / Math.max(report.estimatedSystemPowerW, 1) : 0;
  const powerRatio = isLaptopChallenge ? laptopAdapterRatio : selectedPsu ? selectedPsu.wattageW / Math.max(report.estimatedSystemPowerW, 1) : 0;
  const savedBuildDetails = completedResult && (
    <details className="builder-saved-config">
      <summary>查看已保存的结案配置 · {completedResult.contentVersion ?? '旧档规则'}</summary>
      <ul>
        {getBuildCategories(completedResult.challengeSnapshot ?? challenge).map(({ id, label }) => (
          <li key={id}><span>{label}</span><strong>{getBuildHardwarePart(id, completedResult.selection[id] ?? '')?.name ?? '未记录'}</strong></li>
        ))}
      </ul>
    </details>
  );

  function choosePart(category: BuildComponentCategory, id: string) {
    const nextSelection = { ...draftSelection, [category]: id };
    if (draftSelection[category] !== id) playGameSfx('ui');
    setDraftSelection(nextSelection);
    setFocusedPartId(category);
    onSelectionChange(nextSelection);
    setSubmitted(false);
    setSubmittedScoreDelta(null);
    setRankedStatus('idle');
    setRankedMessage('');
  }

  function choosePrimarySataPort(value: string) {
    if (!(value === '1' || value === '2' || value === '3' || value === '4' || value === '5' || value === '6')) return;
    const nextSelection: BuildSelection = { ...draftSelection, primarySataPort: Number(value) as 1 | 2 | 3 | 4 | 5 | 6 };
    setDraftSelection(nextSelection);
    onSelectionChange(nextSelection);
    setSubmitted(false);
    setSubmittedScoreDelta(null);
    setRankedStatus('idle');
    setRankedMessage('');
  }

  function focusAssemblyPart(category: BuildComponentCategory) {
    setFocusedPartId(category);
    setFocusRequest((request) => request + 1);
  }

  function submitBuild() {
    if (!report.passed) return;
    playGameSfx('victory');
    setSubmitted(true);
    setSubmittedScoreDelta(comparableResult ? report.score - comparableResult.score : null);
    setRankedStatus('idle');
    setRankedMessage('');
    onComplete(challenge.id, {
      selection: { ...draftSelection },
      score: report.score,
      performanceScore: report.performanceScore,
      stabilityScore: report.stabilityScore,
      efficiencyScore: report.efficiencyScore,
      estimatedSystemPowerW: report.estimatedSystemPowerW,
      powerHeadroomW: report.powerHeadroomW,
      usableMemoryGb: report.usableMemoryGb,
      ...(report.memoryBandwidthGBs !== undefined ? { memoryBandwidthGBs: report.memoryBandwidthGBs } : {}),
      ...(report.batteryRuntimeMinutes !== undefined ? { batteryRuntimeMinutes: report.batteryRuntimeMinutes } : {}),
      ...(report.adapterHeadroomW !== undefined ? { adapterHeadroomW: report.adapterHeadroomW } : {}),
      ...(report.caseAirflowCfm !== undefined ? { caseAirflowCfm: report.caseAirflowCfm } : {}),
      ...(report.powerCableIntegrityPercent !== undefined ? { powerCableIntegrityPercent: report.powerCableIntegrityPercent } : {}),
      ...(report.storageControllerTemperatureC !== undefined ? { storageControllerTemperatureC: report.storageControllerTemperatureC } : {}),
      ...(report.storageThermalThrottlePercent !== undefined ? { storageThermalThrottlePercent: report.storageThermalThrottlePercent } : {}),
      ...(report.storageHeatsinkEfficiencyPercent !== undefined ? { storageHeatsinkEfficiencyPercent: report.storageHeatsinkEfficiencyPercent } : {}),
      ...(report.storageThermallyLimitedReadMbps !== undefined ? { storageThermallyLimitedReadMbps: report.storageThermallyLimitedReadMbps } : {}),
      ...(report.displayWidthPx !== undefined ? { displayWidthPx: report.displayWidthPx } : {}),
      ...(report.displayHeightPx !== undefined ? { displayHeightPx: report.displayHeightPx } : {}),
      ...(report.displayRefreshHz !== undefined ? { displayRefreshHz: report.displayRefreshHz } : {}),
      ...(report.networkThroughputMbps !== undefined ? { networkThroughputMbps: report.networkThroughputMbps } : {}),
      ...(report.networkLatencyMs !== undefined ? { networkLatencyMs: report.networkLatencyMs } : {}),
      ...(report.networkPacketLossPercent !== undefined ? { networkPacketLossPercent: report.networkPacketLossPercent } : {}),
      challengeSnapshot: { ...challenge, workloadWeights: { ...challenge.workloadWeights } },
      contentVersion,
      hardwareCatalogVersion: CURRENT_HARDWARE_CATALOG_VERSION,
    });
  }

  function chooseChallenge(nextId: string) {
    if (nextId === storageLinkPracticeChallenge.id && !starterCompleted) return;
    if (nextId === memoryBandwidthPracticeChallenge.id && !starterCompleted) return;
    if (nextId === integratedGraphicsPracticeChallenge.id && !starterCompleted) return;
    if (nextId === vramChallenge.id && !starterCompleted) return;
    if (nextId === graduationChallengeData.id && !graduationUnlocked) return;
    if (nextId === laptopChallenge.id && !starterCompleted) return;
    if (nextId === caseAirflowChallengeData.id && !starterCompleted) return;
    if (nextId === powerCablingChallengeData.id && !starterCompleted) return;
    if (nextId === sffBuildChallengeData.id && !starterCompleted) return;
    if (nextId === ssdThermalChallengeData.id && !starterCompleted) return;
    if (nextId === displaySignalChallengeData.id && !starterCompleted) return;
    if (nextId === vrmSustainedChallengeData.id && !starterCompleted) return;
    if (nextId === pcieExpansionChallengeData.id && !starterCompleted) return;
    if (nextId === storageTopologyChallengeData.id && !starterCompleted) return;
    if (nextId === networkUplinkChallengeData.id && !starterCompleted) return;
    setChallengeId(nextId);
    setFocusedPartId(null);
    const savedSelection = completedResults[nextId]?.selection ??
      (nextId === memoryBandwidthPracticeChallenge.id || nextId === storageLinkPracticeChallenge.id ? getDefaultBuildSelection(nextId) :
      ([caseAirflowChallengeData.id, powerCablingChallengeData.id, sffBuildChallengeData.id, ssdThermalChallengeData.id, displaySignalChallengeData.id, vrmSustainedChallengeData.id, pcieExpansionChallengeData.id, storageTopologyChallengeData.id, networkUplinkChallengeData.id, integratedGraphicsPracticeChallenge.id].includes(nextId) ? getDefaultBuildSelection(nextId) : undefined));
    if (savedSelection) {
      setDraftSelection(savedSelection);
      onSelectionChange(savedSelection);
    }
    setSubmitted(false);
    setSubmittedScoreDelta(null);
    setRankedStatus('idle');
    setRankedMessage('');
  }

  async function submitRankedBuild() {
    setRankedStatus('submitting');
    setRankedMessage('正在由服务器复核配置与评分…');
    try {
      const result = await submitBuildLeaderboardResult({ challengeId: challenge.id, contentVersion, selection: draftSelection });
      setRankedStatus('submitted');
      setRankedMessage(result.personalBest
        ? `服务器复核通过 · ${result.score} 分已刷新个人最佳，验证回放已保存。`
        : `服务器复核通过 · ${result.score} 分已记录；个人最佳保持不变。`);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        setRankedStatus('login');
        setRankedMessage('登录后才能提交正式榜单；当前本机通关与存档不受影响。');
        onRequireLogin();
        return;
      }
      setRankedStatus('error');
      const code = error instanceof ApiError ? error.code : '';
      setRankedMessage(code === 'build_content_not_ranked'
        ? '当前挑战规则处于灰度发布或已过期，不能进入正式榜单；请刷新游戏后重试。'
        : code === 'build_challenge_unavailable'
          ? '服务器暂时无法读取这道挑战的正式规则，请稍后再试。'
          : code === 'build_requirements_not_met' || code === 'invalid_build_selection'
            ? '服务器复核未通过，请重新检查整机配置后提交。'
          : error instanceof Error ? `提交失败：${error.message}` : '提交失败，请检查网络后重试。');
    }
  }

  return (
    <section className="builder-layout" aria-label="整机配置挑战">
      <Suspense fallback={<div className="builder-assembly-loading" role="status">正在唤醒装配舱…</div>}>
        <BuilderAssemblyPreview key={challenge.id} laptop={isLaptopChallenge} parts={assemblyParts} missionTitle={challenge.title} missionBrief={challenge.brief} missionGap={report.issues[0] ? { title: report.issues[0].title, detail: report.issues[0].detail } : undefined} missionTelemetry={missionTelemetry} passed={report.passed} submitted={submitted} focusedPartId={focusedPartId} onFocusPart={focusAssemblyPart} onChangePart={choosePart} onPreviewPart={(category, id) => {
          const trial = evaluateBuild({ ...draftSelection, [category]: id }, challenge);
          const before = new Set(report.issues.map((issue) => issue.id));
          const after = new Set(trial.issues.map((issue) => issue.id));
          return {
            score: trial.score, delta: trial.score - report.score, passed: trial.passed,
            resolved: report.issues.filter((issue) => !after.has(issue.id)).map((issue) => issue.title),
            added: trial.issues.filter((issue) => !before.has(issue.id)).map((issue) => issue.title),
            remaining: trial.issues.length,
          };
        }} />
      </Suspense>
      <aside className="builder-brief">
        <div className="eyebrow"><span className="eyebrow-line" /> BUILD CHALLENGE</div>
        {!isLaptopChallenge && <BuildHardwareComparison challenge={challenge} selection={draftSelection} />}
        {graduationUnlocked && isGraduation && <AudioWorkstationPractice />}
        {!isLaptopChallenge && <BuildGraphicsPrediction selection={draftSelection} />}
        {!isLaptopChallenge && <BuildPlatformPrediction key={challenge.id} challenge={challenge} selection={draftSelection} />}
        {!isLaptopChallenge && <BuildPowerCoolingPrediction key={challenge.id} challenge={challenge} selection={draftSelection} />}
        {!isLaptopChallenge && <BuildCaseClearancePreview caseId={draftSelection.case} gpuId={draftSelection.gpu} psuId={draftSelection.psu} />}
        {!isLaptopChallenge && <BuildStoragePrediction key={challenge.id} challenge={challenge} selection={draftSelection} />}
        <div className="builder-challenge-switch" role="group" aria-label="选择装机任务">
          {challenges.map((item) => {
            const locked = item.id === memoryBandwidthPracticeChallenge.id || item.id === storageLinkPracticeChallenge.id ? !starterCompleted : item.id === vramChallenge.id
              ? !starterCompleted
              : item.id === graduationChallengeData.id
                ? !graduationUnlocked
                : (item.id === laptopChallenge.id || item.id === caseAirflowChallengeData.id || item.id === powerCablingChallengeData.id || item.id === sffBuildChallengeData.id || item.id === ssdThermalChallengeData.id || item.id === displaySignalChallengeData.id || item.id === vrmSustainedChallengeData.id || item.id === pcieExpansionChallengeData.id || item.id === storageTopologyChallengeData.id || item.id === networkUplinkChallengeData.id || item.id === integratedGraphicsPracticeChallenge.id) && !starterCompleted;
            const done = completedChallengeIds.includes(item.id);
            const stageLabel = item.id === starterChallenge.id ? '练习' : item.id === integratedGraphicsPracticeChallenge.id ? '集显' : item.id === graduationChallengeData.id ? '毕业' : item.id === laptopChallenge.id ? '移动' : item.id === caseAirflowChallengeData.id ? '风道' : item.id === powerCablingChallengeData.id ? '线束' : item.id === sffBuildChallengeData.id ? '迷你' : item.id === ssdThermalChallengeData.id ? '存储' : item.id === displaySignalChallengeData.id ? '画面' : item.id === vrmSustainedChallengeData.id ? '供电' : item.id === pcieExpansionChallengeData.id ? '扩展' : item.id === storageTopologyChallengeData.id ? '双盘' : item.id === networkUplinkChallengeData.id ? '网络' : '进阶';
            return (
              <button
                className={challenge.id === item.id ? 'challenge-switch-active' : ''}
                key={item.id}
                data-challenge-id={item.id}
                onClick={() => chooseChallenge(item.id)}
                disabled={locked}
                aria-label={`${item.title}${done ? '，已完成' : locked ? '，未解锁' : ''}`}
                aria-pressed={challenge.id === item.id}
              >
                <span>{item.id === storageLinkPracticeChallenge.id ? '链路' : item.id === memoryBandwidthPracticeChallenge.id ? '带宽' : stageLabel}</span>{done ? '✓' : locked ? '🔒' : ''}
              </button>
            );
          })}
        </div>
        <div className="builder-case-id">任务编号 <span>{challenge.id}</span><span className="builder-content-version">规则版本 {contentVersion}</span></div>
        <h1>{challenge.title}</h1>
        <p className="builder-description">{challenge.brief}</p>
        {challenge.primarySataPortOptions && <fieldset className="builder-sata-port-choice">
          <legend>现有 SATA 系统盘端口</legend>
          <p className="builder-sata-port-prompt">查看主板端口丝印、手册或设备记录，再点选系统盘实际连接端。</p>
          <div className="builder-sata-board-map" aria-describedby="builder-sata-port-help">
            <div className="builder-sata-board-outline">
              <span className="builder-sata-board-label">SATA 端口示意 · 非实际主板布局</span>
              <span className="builder-sata-board-chip" aria-hidden="true">M.2_2</span>
              <div className="builder-sata-port-bank" role="group" aria-label="系统盘 SATA 端口选择">
                {challenge.primarySataPortOptions.map((port) => {
                  const selected = draftSelection.primarySataPort === port;
                  return <button
                    key={port}
                    type="button"
                    className={`builder-sata-port ${selected ? 'is-selected' : ''}`}
                    aria-pressed={selected}
                    aria-label={`选择 SATA ${port}${selected ? '，当前已选择' : ''}`}
                    onClick={() => choosePrimarySataPort(String(port))}
                  >
                    <span className="builder-sata-port-jack" aria-hidden="true" />
                    <span>SATA_{port}</span>
                    <span className="builder-sata-port-cable-state">{selected ? '已记录' : '未选'}</span>
                  </button>;
                })}
              </div>
            </div>
          </div>
          <output className="builder-sata-port-status" aria-live="polite">
            {visiblePrimarySataPort === undefined
              ? '系统盘端口：未知 · 连接状态：尚未确认'
              : `系统盘端口：SATA_${visiblePrimarySataPort} · 连接状态：已按玩家确认记录`}
          </output>
          <small id="builder-sata-port-help">这是键盘与读屏可用的教学示意，不表示精确接口位置或自动检测线缆。未知时先查证，不要猜测。</small>
        </fieldset>}
        {!graduationUnlocked && !isLaptopChallenge && <div className="graduation-lock-note">突破冒险世界全部 13 个区域，并通过基础装机任务，解锁终局整机挑战。</div>}

        {isLaptopChallenge ? <div className="builder-quick-metrics">
          <span>移动设备实战读数</span>
          <div><span>笔记本可用内存</span><strong className={report.usableMemoryGb < challenge.minMemoryGb ? 'bad-text' : ''}>{report.usableMemoryGb} GB · {selectedLaptopMemory?.name ?? '未配置'}</strong></div>
          <div><span>估算游戏续航</span><strong className={(report.batteryRuntimeMinutes ?? 0) < (challenge.targetBatteryRuntimeMinutes ?? 0) ? 'bad-text' : ''}>{report.batteryRuntimeMinutes ?? 0} 分钟</strong></div>
          <div><span>适配器余量</span><strong className={(report.adapterHeadroomW ?? 0) < 0 ? 'bad-text' : ''}>{report.adapterHeadroomW ?? 0} W</strong></div>
          <div><span>电池 / 适配器</span><strong>{selectedBattery?.name ?? '未选择'} / {selectedAdapter?.name ?? '未选择'}</strong></div>
          <div><span>满载与移动负载</span><strong>{report.estimatedSystemPowerW} W / {laptopMobileWorkload} W</strong></div>
          <small>续航按电池可用容量与本局移动负载估算；实际会受亮度、网络、温度和帧率影响。</small>
        </div> : <div className="builder-quick-metrics">
          <span>整机模拟读数</span>
          <div><span>已安装内存</span><strong>{getHardwarePart('memory', draftSelection.memory)?.capacityGb ?? 0} GB</strong></div>
          <div><span>系统可用内存</span><strong className={report.usableMemoryGb < challenge.minMemoryGb ? 'bad-text' : ''}>{report.usableMemoryGb} GB</strong></div>
          <div><span>CPU 内存控制器</span><strong>{selectedCpu?.memoryChannels ?? 0} 通道 · 容量上限 {selectedCpu?.maxMemoryGb !== undefined ? `${selectedCpu.maxMemoryGb} GB` : '官方资料未列明'}</strong></div>
          {selectedCpu?.l3CacheMb !== undefined && <div>
            <span>CPU L3 缓存 · 官方规格</span>
            <strong>{selectedCpu.l3CacheMb} MB · {selectedCpu.l3CacheDesign === '3d-v-cache' ? '3D V-Cache' : '常规 L3'}</strong>
            <small>规格容量不代表固定帧率；可点选下方结构概念图查看差异。</small>
          </div>}
          {(selectedCpu?.id === 'cpu-r7-7800x3d' || selectedCpu?.id === 'cpu-r7-9700x') &&
            <CpuCacheStructureStudy cpuId={selectedCpu.id} />}
          <div><span>启用通道 / DIMM</span><strong className={report.activeMemoryChannels < report.memoryChannelsSupported ? 'bad-text' : ''}>{report.activeMemoryChannels}/{report.memoryChannelsSupported} · {report.memorySlotsUsed}/{report.memorySlotsTotal} 插槽</strong></div>
          <div><span>CPU / 主板 / 系统上限</span><strong>{report.platformMemoryLimitGb} GB</strong></div>
          <div><span>预估负载</span><strong>{report.estimatedSystemPowerW} W</strong></div>
          <div><span>电源余量 / 负载比</span><strong className={report.powerHeadroomW < 0 ? 'bad-text' : ''}>{report.powerHeadroomW} W · {powerRatio.toFixed(2)}×</strong></div>
          {challenge.minimumMemoryBandwidthGBs !== undefined && <div>
            <span>内存带宽 · 教学理论值</span>
            <strong className={(memoryBandwidth?.bandwidthGBs ?? 0) < challenge.minimumMemoryBandwidthGBs ? 'bad-text' : ''}>
              {memoryBandwidth ? `${memoryBandwidth.bandwidthGBs} / ${challenge.minimumMemoryBandwidthGBs} GB/s · ${memoryBandwidth.channels} 通道 · ${memoryBandwidth.effectiveMtps} MT/s` : '配置或速率未知'}
            </strong>
            <small>{memoryBandwidth ? `${memoryBandwidth.ratedProfile} ${memoryBandwidth.ratedMtps} MT/s，CPU 官方速率上限 ${memoryBandwidth.platformCapMtps} MT/s。教学假设启用标称档并限制在该上限，XMP 超频稳定性需实机确认。` : '请核对处理器、主板和内存兼容性。'} 每通道 64 bit，每次传输 8 字节。容量以 GB 单独计算。</small>
          </div>}
          {challenge.minimumCaseAirflowCfm !== undefined && <div><span>机箱风道 / 挑战目标</span><strong className={(report.caseAirflowCfm ?? 0) < challenge.minimumCaseAirflowCfm ? 'bad-text' : ''}>{report.caseAirflowCfm ?? 0} / {challenge.minimumCaseAirflowCfm} CFM · {selectedCaseCooling && 'fanCount' in selectedCaseCooling ? `${selectedCaseCooling.fanCount} 把 ${selectedCaseCooling.fanSizeMm} mm` : '未配置'}</strong></div>}
          {isSffChallenge && <div><span>机箱体积 / 上限</span><strong className={report.issues.some(({ id }) => id === 'case-volume-target') ? 'bad-text' : ''}>{getHardwarePart('case', draftSelection.case)?.volumeLiters ?? '—'} / {challenge.maximumCaseVolumeLiters} L · {getHardwarePart('motherboard', draftSelection.motherboard)?.formFactor} / {getHardwarePart('psu', draftSelection.psu)?.formFactor ?? 'ATX'}</strong></div>}
          {isPowerCablingChallenge && <div><span>线束接点 / 挑战底线</span><strong className={(report.powerCableIntegrityPercent ?? 0) < (challenge.minimumPowerCableIntegrityPercent ?? 0) ? 'bad-text' : ''}>{report.powerCableIntegrityPercent ?? 0}% / {challenge.minimumPowerCableIntegrityPercent ?? 0}% · {selectedPowerCabling && 'atx24PinConnected' in selectedPowerCabling && selectedPowerCabling.atx24PinConnected ? '24-pin 已连接' : '24-pin 未连接'}</strong></div>}
          {isSsdThermalChallenge && <div><span>SSD 控制器 / 稳态读取</span><strong className={(report.storageThermalThrottlePercent ?? 0) > 0 ? 'bad-text' : ''}>{report.storageControllerTemperatureC ?? '—'}°C · 降速 {report.storageThermalThrottlePercent ?? 0}% · {report.storageThermallyLimitedReadMbps ?? 0} MB/s</strong></div>}
          {isVrmSustainedChallenge && <>
            <div><span>CPU 持续负载</span><strong>{challenge.targetCpuLoadPercent}% · CPU 原始等级 {selectedCpu?.tier ?? 0}</strong></div>
            <div><span>主板 VRM 教学实况</span><strong className={(report.motherboardVrmPowerLimitPercent ?? 0) > 0 ? 'bad-text' : ''}>{report.motherboardVrmTemperatureC ?? '—'}°C · 功率限制 {report.motherboardVrmPowerLimitPercent ?? 0}%</strong></div>
            <div><span>持续 CPU 有效等级 / 目标</span><strong className={(report.effectiveCpuTier ?? 0) < challenge.minCpuTier ? 'bad-text' : ''}>{report.effectiveCpuTier ?? '—'} / {challenge.minCpuTier} · VRM 教学热管理 {report.motherboardVrmCoolingEfficiencyPercent ?? '—'}%</strong></div>
            <small>温度、功率限制和 CPU 等级由本关简化模型演示因果，不是实测硬件数据或真实跑分。</small>
          </>}
          {isPcieExpansionChallenge && <>
            <div><span>GPU 链路 / 任务目标</span><strong className={(getHardwarePart('motherboard', draftSelection.motherboard)?.gpuPcieLanesWithCaptureCard ?? 0) < (challenge.minimumGpuPcieLanesWithCaptureCard ?? 0) ? 'bad-text' : ''}>x{getHardwarePart('motherboard', draftSelection.motherboard)?.gpuPcieLanesWithCaptureCard ?? 0} / x{challenge.minimumGpuPcieLanesWithCaptureCard}</strong></div>
            <div><span>扩展卡需求 / 主板槽</span><strong className={(getHardwarePart('motherboard', draftSelection.motherboard)?.secondaryPcieSlotLanes ?? 0) < (selectedCaptureCard && 'requiredPcieLanes' in selectedCaptureCard ? selectedCaptureCard.requiredPcieLanes : 0) ? 'bad-text' : ''}>x{selectedCaptureCard && 'requiredPcieLanes' in selectedCaptureCard ? selectedCaptureCard.requiredPcieLanes : 0} / x{getHardwarePart('motherboard', draftSelection.motherboard)?.secondaryPcieSlotLanes ?? 0}</strong></div>
            <div><span>采集流送能力 / 目标</span><strong className={(selectedCaptureCard && 'streamThroughputMbps' in selectedCaptureCard ? selectedCaptureCard.streamThroughputMbps : 0) < (challenge.minimumCaptureCardThroughputMbps ?? 0) ? 'bad-text' : ''}>{selectedCaptureCard && 'streamThroughputMbps' in selectedCaptureCard ? selectedCaptureCard.streamThroughputMbps.toLocaleString('zh-CN') : 0} / {challenge.minimumCaptureCardThroughputMbps?.toLocaleString('zh-CN')} 教学 Mbps</strong></div>
            <small>插槽外形、实际电气通道和主板分配拓扑都要核对；GPU x 值与采集卡流送数值是本局虚构训练参数。</small>
          </>}
          {isNetworkUplinkChallenge && <>
            <div><i className="target-check">✓</i><span>可用吞吐 ≥ {challenge.minimumNetworkThroughputMbps?.toLocaleString('zh-CN')} 教学 Mbps</span></div>
            <div><i className="target-check">✓</i><span>指挥延迟 ≤ {challenge.maximumNetworkLatencyMs} ms · Wi-Fi 需要接齐两根天线</span></div>
          </>}
          {isDisplayChallenge && <>
            <div><span>GPU 教学渲染能力</span><strong className={(getHardwarePart('gpu', draftSelection.gpu)?.tier ?? 0) < challenge.minGpuTier ? 'bad-text' : ''}>性能等级 {getHardwarePart('gpu', draftSelection.gpu)?.tier ?? 0} / 目标 {challenge.minGpuTier}</strong></div>
            <div><span>最终显示输出</span><strong className={(report.displayRefreshHz ?? 0) < (challenge.minimumDisplayRefreshHz ?? 0) ? 'bad-text' : ''}>{report.displayWidthPx ?? 0} × {report.displayHeightPx ?? 0} @ {report.displayRefreshHz ?? 0} Hz</strong></div>
            <small>GPU 负责渲染帧；面板刷新率和视频链路决定可输出的画面模式。性能等级是教学模型，不是实测 FPS。</small>
          </>}
          <small>平台可用内存取 CPU 控制器、主板和系统三者最低值；功耗按 CPU/GPU 标称值加其他部件 100 W 估算，不代表实测。</small>
          {selectedCpu?.specSourceUrl && <a className="builder-spec-source" href={selectedCpu.specSourceUrl} target="_blank" rel="noreferrer">查看处理器官方规格 ↗</a>}
        </div>}

        <div className="builder-targets">
          <div className="section-label"><span>任务目标</span><span>用途优先</span></div>
          <div><i className="target-check">✓</i><span>{challenge.scenario}</span></div>
          <div><i className="target-check">✓</i><span>{isLaptopChallenge ? '笔记本 CPU' : 'CPU'} 性能等级 ≥ {challenge.minCpuTier}</span></div>
          <div><i className="target-check">✓</i><span>{isLaptopChallenge ? '笔记本 GPU' : 'GPU'} 性能等级 ≥ {challenge.minGpuTier}</span></div>
          <div><i className="target-check">✓</i><span>系统可用内存 ≥ {challenge.minMemoryGb} GB</span></div>
          <div><i className="target-check">✓</i><span>{challenge.allowIntegratedGraphics ? `允许使用 CPU 集显 · 集显需启用 ${challenge.minimumIntegratedMemoryChannels ?? 2} 个内存通道并具备主板视频输出` : `显卡显存 ≥ ${challenge.minVramGb} GB（本局纹理约 ${challenge.textureWorkingSetGb} GB）`}</span></div>
          <div><i className="target-check">✓</i><span>存储 ≥ {challenge.minStorageGb / 1000} TB</span></div>
          <div><i className="target-check">✓</i><span>读取能力 ≥ {challenge.minStorageReadMb.toLocaleString('zh-CN')} MB/s</span></div>
          {challenge.minimumCaseAirflowCfm !== undefined && <div><i className="target-check">✓</i><span>机箱风扇额定风量 ≥ {challenge.minimumCaseAirflowCfm} CFM · 安装尺寸和数量必须匹配</span></div>}
          {isSffChallenge && <div><i className="target-check">✓</i><span>机箱 ≤ {challenge.maximumCaseVolumeLiters} L · Mini-ITX 主板 · SFX 电源 · 显卡与散热器都要通过空间检查</span></div>}
          {isPowerCablingChallenge && <div><i className="target-check">✓</i><span>接好主板 ATX 24-pin、CPU/EPS 与显卡专用 PCIe 线；模块化线材匹配电源，接点 ≥ {challenge.minimumPowerCableIntegrityPercent ?? 0}%</span></div>}
          {isSsdThermalChallenge && <div><i className="target-check">✓</i><span>NVMe 稳态读取 ≥ {challenge.minStorageReadMb.toLocaleString('zh-CN')} MB/s · 散热效率 ≥ {challenge.minimumStorageHeatsinkEfficiencyPercent}%</span></div>}
          {isDisplayChallenge && <>
            <div><i className="target-check">✓</i><span>显示器 ≥ {challenge.minimumDisplayWidthPx} × {challenge.minimumDisplayHeightPx} · 刷新率 ≥ {challenge.minimumDisplayRefreshHz} Hz</span></div>
            <div><i className="target-check">✓</i><span>视频线接口匹配，并能承载目标分辨率与刷新模式</span></div>
          </>}
          {isVrmSustainedChallenge && <div><i className="target-check">✓</i><span>VRM 热管理 ≥ {challenge.minimumVrmCoolingEfficiencyPercent}% · 持续 CPU 等级 ≥ {challenge.minCpuTier}</span></div>}
          {isPcieExpansionChallenge && <>
            <div><i className="target-check">✓</i><span>PCIe 采集卡至少 x4 · 主板扩展槽要提供足够电气通道</span></div>
            <div><i className="target-check">✓</i><span>插卡后 GPU 保持 x{challenge.minimumGpuPcieLanesWithCaptureCard} · 采集流送 ≥ {challenge.minimumCaptureCardThroughputMbps?.toLocaleString('zh-CN')} 教学 Mbps</span></div>
          </>}
          {isLaptopChallenge && <div><i className="target-check">✓</i><span>游戏续航 ≥ {challenge.targetBatteryRuntimeMinutes ?? 0} 分钟 · 原装协议适配器供电</span></div>}
        </div>

        <div className="builder-progress-card">
          <span className="progress-status-dot" />
          <div><strong>{completed ? (isLaptopChallenge ? '移动设备挑战已通过' : isGraduation ? '陌生用途挑战已通过' : isVramChallenge ? '进阶配置挑战已通过' : challenge.id === caseAirflowChallengeData.id ? '风道挑战已通过' : isPowerCablingChallenge ? '线束挑战已通过' : isSffChallenge ? '迷你主机挑战已通过' : isSsdThermalChallenge ? '存储热战挑战已通过' : isDisplayChallenge ? '画面链路挑战已通过' : isVrmSustainedChallenge ? 'VRM 持续负载挑战已通过' : isPcieExpansionChallenge ? '扩展通道挑战已通过' : isNetworkUplinkChallenge ? '战术回传挑战已通过' : '练习配置已通过') : '等待提交配置'}</strong><small>{challenge.scoreModelVersion === 2 ? '达到交付底线即可通关；性能余量、稳定储备和能效会拉开方案评分' : '兼容和最低性能要求通过后可结案；同时比较稳定性与能效'}</small></div>
        </div>
      </aside>

      <div className="builder-parts-panel">
        <div className="builder-panel-heading">
          <div><div className="eyebrow"><span className="eyebrow-line" /> COMPONENT SELECTION</div><h2>选择整机部件</h2></div>
          <span className="parts-count">{focusedPartLabel ? `已定位 · ${focusedPartLabel}` : `${challengeCategories.length} 个部件位`}</span>
        </div>

        <div className="builder-parts-grid">
          {challengeCategories.map(({ id, label, hint }, index) => {
            const selectedPart = getBuildHardwarePart(id, draftSelection[id] ?? '');
            const choices = getBuildParts(id, challenge);
            const hasIssue = report.issues.some((issue) => issue.category === id);

            return (
              <article className={'builder-part-card ' + (hasIssue ? 'builder-part-warning ' : '') + (focusedPartId === id ? 'builder-part-focused' : '')} key={id}>
                <div className="builder-part-topline">
                  <span className="builder-part-index">0{index + 1}</span>
                  <span className="builder-part-title">{label}</span>
                  <span className={'builder-part-state ' + (hasIssue ? 'part-state-warning' : 'part-state-ok')}>
                    {hasIssue ? '需检查' : '已选'}
                  </span>
                </div>
                <label className="sr-only" htmlFor={`part-${id}`}>{label}型号</label>
                <select id={`part-${id}`} value={draftSelection[id] ?? ''} onChange={(event) => choosePart(id, event.target.value)}>
                  {choices.map((part) => (
                    <option value={part.id} key={part.id}>{part.name}</option>
                  ))}
                </select>
                <div className="builder-part-summary">{selectedPart?.summary}</div>
                <p>{selectedPart?.detail || hint}</p>
                {id === 'cooler' && selectedPart?.category === 'cooler' && (() => {
                  const selectedCaseForCooler = getHardwarePart('case', draftSelection.case);
                  const coolerClearanceMm = selectedCaseForCooler?.coolerClearanceMm;
                  const clearanceDeltaMm = coolerClearanceMm === undefined ? undefined : coolerClearanceMm - selectedPart.heightMm;
                  return <section className="builder-cooler-fit-note" aria-label="散热器与机箱限高对照">
                    <strong>机箱限高对照 · 当前目录尺寸</strong>
                    <div><span>散热器高度</span><span>{selectedPart.heightMm} mm</span></div>
                    <div><span>当前机箱限高</span><span>{coolerClearanceMm === undefined ? '目录未提供' : `${coolerClearanceMm} mm`}</span></div>
                    <div><span>按高度规则计算</span><span>{clearanceDeltaMm === undefined
                      ? '无法比较'
                      : clearanceDeltaMm >= 0
                        ? `余量 ${clearanceDeltaMm} mm`
                        : `超出 ${Math.abs(clearanceDeltaMm)} mm`}</span></div>
                    <small>这里只复述目录尺寸和现有机箱限高规则，不包含 DIMM、主板散热片、风扇偏移或具体主板装配净空验证。</small>
                    {selectedPart.id === 'cooler-noctua-nh-d14' && <small>主装配位会尝试显示 NH-D14 教学近似外观，保持现有装拆动画；资源失败时回退标准散热器示意并提示。显示效果不代表已验证机械兼容。</small>}
                    {selectedPart.id === 'cooler-noctua-nh-d14' && <BuilderCoolerReference />}
                  </section>;
                })()}
                {id === 'gpu' && selectedGpu && <section className="builder-gpu-power-note" aria-label="显卡供电字段说明" aria-live="polite">
                  <strong>显卡供电核对 · 目录信息</strong>
                  <div><span>型号插头要求</span><span>{selectedGpu.id === 'gpu-rx-7800-xt-reference'
                    ? 'AMD 参考规格为 2 × 8-pin。具体零售型号请核对厂商手册。'
                    : selectedGpu.id === 'gpu-rx-6800-xt-reference'
                      ? 'AMD 公版规格为 2 × 8-pin。当前目录只记录 8-pin 类别，不能确认线束数量或实际连接。'
                    : selectedGpu.id === 'gpu-rtx-4070-super-fe'
                      ? 'NVIDIA FE 为 16-pin PCIe Gen 5，可用随卡双 8-pin 转接器；具体零售型号请核对厂商手册。'
                      : selectedGpu.powerConnector === 'none'
                        ? '该目录型号未标独立显卡辅助供电接口。'
                        : '当前目录未记录此型号所需插头数量，请以具体厂商型号的手册为准。'}</span></div>
                  <div><span>目录接口类别</span><span>{selectedGpu.powerConnector === 'none' ? '无需独显辅助接口' : selectedGpu.powerConnector}</span></div>
                  <div><span>供电线束来源</span><span>{powerCablingRequired && selectedPowerCabling?.category === 'powerCabling'
                    ? `${selectedPowerCabling.gpuConnectors.length > 0 ? [...new Set(selectedPowerCabling.gpuConnectors)].join('、') : '未列出 GPU 接口类别'} · 专用 GPU 线束数 ${selectedPowerCabling.dedicatedGpuCables}`
                    : powerCablingRequired ? '尚未选择线束样件' : '本挑战不单独选择线束，转接路径只能依据精确 PSU SKU 的已核实原配线材资料'} </span></div>
                  <small>目录接口类别不能证明端头数或实际连接。V34 对双 8-pin 转接只接受独立线缆、端头数量有厂商证据且线材家族匹配的路径；未选择线束时查 PSU 原配线材资料，缺少证据则不放行。</small>
                  <BuilderGpuPowerTopology
                    gpuId={selectedGpu.id}
                    powerCableId={powerCablingRequired ? selectedPowerCabling?.id : undefined}
                    cableCount={powerCablingRequired && selectedPowerCabling && 'dedicatedGpuCables' in selectedPowerCabling ? selectedPowerCabling.dedicatedGpuCables : undefined}
                    psuCableFamily={selectedPsu?.cableFamily}
                    compatiblePsuCableFamilies={powerCablingRequired && selectedPowerCabling && 'compatiblePsuCableFamilies' in selectedPowerCabling ? selectedPowerCabling.compatiblePsuCableFamilies : undefined}
                    adapterAssessment={gpuAdapterAssessment}
                  />
                  {selectedGpu.id === 'gpu-rx-6800-xt-reference' && <small>主装配位当前使用通用显卡示意，不加载有桌面背景与平面投影问题的照片样件。可单独打开下方 RX 6800 XT 公版照片参考；其照片由 Vitaly Zdanevich 提供，许可为 <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">CC BY-SA 4.0</a>，且不代表主装配外观或净空。<a href={`${import.meta.env.BASE_URL}models/radeon-rx6800xt-photo-study/ATTRIBUTION.md`} target="_blank" rel="noreferrer">查看照片来源与修改说明</a>。</small>}
                  {selectedGpu.id === 'gpu-asus-dual-rx-6600-xt' && <small>主装配位当前使用通用显卡示意，不加载未通过资产验收的照片投影模型。可单独打开下方 ASUS Dual RX 6600 XT 照片参考，查看其来源与许可；参考样件不代表主装配外观或净空。</small>}
                  {!isLaptopChallenge && (selectedGpu.id === 'gpu-rx-6800-xt-reference' || selectedGpu.id === 'gpu-asus-dual-rx-6600-xt') && <BuilderGpuReference asus6600Xt={selectedGpu.id === 'gpu-asus-dual-rx-6600-xt'} />}
                </section>}
                {id === 'gpu' && draftSelection.gpu === 'gpu-arc-a380-cli' && !isLaptopChallenge && <Suspense fallback={<p role="status">正在准备候选入口…</p>}><ArcA380Candidate /></Suspense>}
                {id === 'cpu' && selectedPart?.category === 'cpu' && <ProcessorGraphicsInfo
                  processor={selectedPart}
                  requiresDiscreteGpu={!challenge.allowIntegratedGraphics || challenge.minVramGb > 0}
                />}
                {id === 'gpu' && !isLaptopChallenge && <BuildGraphicsSelectionInfo
                  processor={selectedCpu}
                  motherboard={selectedMotherboard}
                  resolution={resolveBuildGraphics(draftSelection)}
                  integratedSelected={draftSelection.gpu === 'gpu-integrated'}
                  activeMemoryChannels={report.activeMemoryChannels}
                  memoryChannelsSupported={report.memoryChannelsSupported}
                  requiresDiscreteGpu={!challenge.allowIntegratedGraphics || challenge.minVramGb > 0}
                  graphicsIssues={draftSelection.gpu === 'gpu-integrated' ? report.issues.filter((issue) =>
                    issue.id === 'integrated-memory-channels' || issue.id === 'gpu-target'
                  ).map((issue) => issue.detail) : []}
                />}
                {id === 'gpu' && !isLaptopChallenge && draftSelection.gpu !== 'gpu-integrated' && (() => {
                  const graphics = resolveBuildGraphics(draftSelection);
                  return <p className="builder-graphics-path-note">
                    当前独显路径 · {graphics.name} · 专用显存 {graphics.dedicatedVramGb} GB。此容量不包含系统内存。
                    {!graphics.valid && graphics.reason ? ` ${graphics.reason}` : ''}
                  </p>;
                })()}
                {selectedPart && 'specSourceUrl' in selectedPart && selectedPart.specSourceUrl
                  ? <a className="builder-part-data-note" href={selectedPart.specSourceUrl} target="_blank" rel="noreferrer">厂商规格 · {selectedPart.specCheckedAt ?? '未注明'} 核对 · 游戏性能等级为相对模型 ↗</a>
                  : <span className="builder-part-data-note">教学模拟参数 · 非特定商品</span>}
              </article>
            );
          })}
        </div>

      </div>

      <aside className="builder-report-panel">
        <div className="eyebrow"><span className="eyebrow-line" /> COMPATIBILITY CHECK</div>
        <div className="builder-report-heading">
          <h2>整机检查</h2>
          <span className={report.passed ? 'report-pass-pill' : 'report-issue-pill'}>
            {report.passed ? '全部通过' : `${report.issues.length} 项待处理`}
          </span>
        </div>
        <div className="builder-report-total"><span>方案评分</span><strong>{report.score} / 100</strong></div>
        {(comparableResult || submitted) && (
          <div
            className={'builder-score-comparison ' + (submittedScoreDelta === null ? 'score-comparison-first' : submittedScoreDelta > 0 ? 'score-comparison-up' : submittedScoreDelta < 0 ? 'score-comparison-down' : 'score-comparison-even')}
            role="status"
            aria-live="polite"
          >
            {submitted
              ? submittedScoreDelta === null
                ? '当前规则首个方案已交付 · 继续调整可挑战更高分'
                : submittedScoreDelta > 0
                  ? `打破个人最佳 +${submittedScoreDelta} 分`
                  : submittedScoreDelta < 0
                    ? `距个人最佳还差 ${Math.abs(submittedScoreDelta)} 分`
                    : '追平个人最佳'
              : report.score > comparableResult!.score
                ? `当前方案可超越个人最佳 +${report.score - comparableResult!.score} 分`
                : report.score < comparableResult!.score
                  ? `距个人最佳还差 ${comparableResult!.score - report.score} 分`
                  : '当前方案追平个人最佳'}
          </div>
        )}
        <div className="builder-evaluation-grid" aria-label="方案评估指标">
          <div><span>任务性能</span><strong>{report.performanceScore}</strong><i><b style={{ width: `${report.performanceScore}%` }} /></i></div>
          <div><span>稳定性</span><strong>{report.stabilityScore}</strong><i><b style={{ width: `${report.stabilityScore}%` }} /></i></div>
          <div><span>能效</span><strong>{report.efficiencyScore}</strong><i><b style={{ width: `${report.efficiencyScore}%` }} /></i></div>
        </div>
        {challenge.scoreModelVersion === 2 && <small className="builder-score-model-note">评分模型 V2：每项达到任务底线约为 70 分；额外性能与散热/供电余量可继续加分，能效按本任务负载估算。</small>}
        {isLaptopChallenge
          ? <div className="builder-power-summary">笔记本内存 {selectedLaptopMemory && 'capacityGb' in selectedLaptopMemory ? selectedLaptopMemory.capacityGb : 0} GB · 通道 {report.activeMemoryChannels}/{report.memoryChannelsSupported} · 电池健康度 {selectedBattery && 'healthPercent' in selectedBattery ? selectedBattery.healthPercent : 0}% · 游戏续航 {report.batteryRuntimeMinutes ?? 0} 分钟 · 适配器余量 {report.adapterHeadroomW ?? 0} W</div>
          : <div className="builder-power-summary">已装 RAM {selectedMemory?.capacityGb ?? 0} GB · 启用内存通道 {report.activeMemoryChannels}/{report.memoryChannelsSupported} · 占用 DIMM {report.memorySlotsUsed}/{report.memorySlotsTotal} · 平台上限 {report.platformMemoryLimitGb} GB · 负载 {report.estimatedSystemPowerW} W · 电源余量 {report.powerHeadroomW} W</div>}

        {report.insights.length > 0 && (
          <div className="build-insight-list" aria-label="配置取舍情报">
            {report.insights.map((insight) => (
              <article className="build-insight" key={insight.id}>
                <div><span>配置情报</span><strong>{insight.title}</strong></div>
                <p>{insight.detail}</p>
              </article>
            ))}
          </div>
        )}
        {report.passed && (
          <div className="report-success" role="status">
            <span>✓</span>
            <div><strong>{submitted || completed ? '这台电脑可以交付' : '配置满足任务条件'}</strong><small>{challenge.scenario}的性能门槛与硬性兼容要求均达标。</small></div>
          </div>
        )}
        {!isLaptopChallenge && submitted && report.passed && <BuildPostSequence key={`${challenge.id}:${JSON.stringify(draftSelection)}`} selection={draftSelection} report={report} />}
        {completed && isGraduation && (
          <div className="graduation-victory" role="status">
            <span className="graduation-victory-badge">毕业</span>
            <div>
              <strong>PC WORLD 单机主线通关</strong>
              <small>{completedResult
                ? `已保存结案配置 · 性能 ${completedResult.performanceScore} · 稳定 ${completedResult.stabilityScore} · 能效 ${completedResult.efficiencyScore}`
                : '已恢复此前的通关记录；提交有效配置后，可补存本次结案快照。'}</small>
              {savedBuildDetails}
            </div>
          </div>
        )}
        {completed && completedResult && !report.passed && (
          <div className="report-success" role="status">
            <span>✓</span>
            <div><strong>已保存通过时的配置</strong><small>已保存方案得分 {completedResult.score}/100。当前调整尚未达到本任务要求。</small>{savedBuildDetails}</div>
          </div>
        )}
        {!report.passed && (
          <div className="issue-list" aria-live="polite">
            {report.issues.map((issue) => (
              <article className="build-issue" key={issue.id}>
                <div><span className={'issue-kind issue-kind-' + issue.kind}>{issueKindLabels[issue.kind]}</span><strong>{issue.title}</strong></div>
                <p>{issue.detail}</p>
              </article>
            ))}
          </div>
        )}

        <BuildConflictWorkbench key={challenge.id} selection={draftSelection} challenge={challenge}
          report={report} linkedParts={linkedConflictParts} onApply={choosePart} />

        {isStorageTopologyChallenge && (
          <details className="build-reference-note">
            <summary>查看真实主板的端口共享示例</summary>
            <p>先核对主板型号、插槽模式和手册中的共享表。不同主板可能在不同条件下禁用 SATA 端口。本局使用虚构拓扑。</p>
            <ul>
              <li><a href="https://rog.asus.com/motherboards/rog-strix/rog-strix-b550-f-gaming-model/spec/" target="_blank" rel="noreferrer">ASUS ROG STRIX B550-F GAMING 规格</a> · M.2_2 插槽填入设备时 SATA6G_5/6 会禁用。</li>
              <li><a href="https://dlcdnets.asus.com/pub/ASUS/mb/LGA1200/TUF_GAMING_H570-PRO/E17649_TUF_GAMING_H570-PRO_UM_web.pdf#page=10" target="_blank" rel="noreferrer">华硕 TUF GAMING H570-PRO 手册</a> · M.2_2 使用 SATA 模式时，SATA6G_2 不可用。</li>
              <li><a href="https://dlcdnets.asus.com/pub/ASUS/mb/LGA1200/PRIME_Z490-A/E17233_PRIME_Z490-A_UM_V2_WEB.pdf#page=11" target="_blank" rel="noreferrer">华硕 PRIME Z490-A 手册</a> · M.2_2 使用 PCIe x4 时，SATA6G_5/6 不可用。</li>
            </ul>
          </details>
        )}

        <div className="builder-report-footer">
          <div className="report-score"><span>配置得分</span><strong>{report.score}<small> / 100</small></strong></div>
          <button className="primary-button" onClick={submitBuild} disabled={!report.passed}>
            {completed ? (report.passed ? '更新已存配置' : (isGraduation ? '毕业挑战已完成' : isVramChallenge ? '进阶挑战已完成' : '练习配置已记录')) : report.passed ? (isGraduation ? '提交毕业配置' : '提交整机方案') : `先修复 ${report.issues.length} 项问题`}
            <span>{completed && !report.passed ? '✓' : '→'}</span>
          </button>
          {completed && <small className="builder-completed-note">挑战结果已保存在本机进度中。</small>}
          {challenge.id !== integratedGraphicsPracticeChallenge.id && challenge.id !== memoryBandwidthPracticeChallenge.id && challenge.id !== storageLinkPracticeChallenge.id && (submitted || completed) && report.passed && (
            <div className="builder-ranked-submit">
              <button className="secondary-button" onClick={() => void submitRankedBuild()} disabled={rankedStatus === 'submitting'}>
                {rankedStatus === 'submitting' ? '服务器复核中…' : rankedStatus === 'submitted' ? '再次提交新成绩' : '提交正式排行榜'}
              </button>
              {rankedMessage && <small role={rankedStatus === 'error' ? 'alert' : 'status'}>{rankedMessage}</small>}
              {rankedStatus === 'login' && <button className="text-button" onClick={onRequireLogin}>打开账号面板</button>}
            </div>
          )}
        </div>
      </aside>
    </section>
  );
}
