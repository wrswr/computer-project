import { Suspense, lazy, startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import './App.css';
import './index.css';
import type { ComputerState } from './simulation/engine';
import { fingerprintStringsMatch, simulationFingerprint } from './simulation/fingerprint';
import { componentNames } from './content/component-names';
import { getRepairDomain, repairDomainOptions, repairDomainLabel } from './content/repair-domain';
import { buildCampaignCaseIndex, campaignCaseIds, getCompletedChapterIds, getNextUnlockedCaseId, isCaseUnlocked, resolveCampaignCaseId, type CampaignCaseIndexEntry } from './content/campaign-core';
import starterCaseData from './content/starter-case.json';
import { lessons } from './content/lessons';
import type { BuildChallenge, BuildSelection } from './content/hardware';
import type { LoadedClinicCase } from './content/clinic-case-catalog';
import { getRootCauses, type ClinicComponentId, type GameCase, type PartReading } from './game/types';
import type { WorldMissionReplay } from './game/mission-replay';
import type { ImportedOnlineReplay } from './game/public-match-replay';
import type { ReplayEnvelope, ReplayMode } from './game/replay-envelope';
import type { AdventureCheckpoint } from './game/adventure-checkpoint';
import type { AdventureFollowUp } from './game/adventure-mission';
import type { ClinicCaseRecord } from './game/clinic-record';
import { useLocalProgress } from './storage/use-local-progress';
import { useDialogFocus } from './components/useDialogFocus';
import { GameLoadBoundary } from './components/GameLoadBoundary';
import { ModeLoadingSkeleton } from './components/ModeLoadingSkeleton';
import { clearModeForReload, readModeForReload, type AppMode } from './storage/mode-load-recovery';
import { CLINIC_RECORDS_PER_CASE, MAX_CLINIC_RECORDS } from './game/clinic-record-limits';
import type { SimulationMetrics } from './simulation/engine';
import { ProcessWaitGraph } from './components/ProcessWaitGraph';
import { ProcessSchedulerQueue } from './components/ProcessSchedulerQueue';
import { LaptopPowerRoute } from './components/LaptopPowerRoute';
import { ClinicEvidenceComparison } from './components/ClinicEvidenceComparison';
import { ClinicMaintenanceWorkstation } from './components/ClinicMaintenanceWorkstation';
import { nextRenderQuality, renderQualityLabel, setRenderQualityPreference, useRenderProfile, useRenderQualityPreference } from './scene/render-quality';
import type { ComputerSceneControls } from './scene/ComputerCanvas';
import { getGameSoundEnabled, getGameSoundVolume, playGameSfx, setGameSoundEnabled, setGameSoundVolume } from './audio/game-sfx';

type Phase = 'inspect' | 'diagnose' | 'repair' | 'retest' | 'complete';
type PartState = 'initial' | 'pending' | 'repaired';
type ClinicRuntime = Pick<typeof import('./simulation/clinic-scenarios'), 'caseCauseEvidence' | 'createClinicSimulation' | 'createClinicPartialSimulation' | 'supportsIndividualClinicRepair' | 'readClinicPart'> &
  Pick<typeof import('./game/clinic-checkpoint'), 'createClinicCheckpoint' | 'normalizeClinicCheckpoint'> &
  Pick<typeof import('./game/clinic-record'), 'createClinicCaseRecord'> &
  Pick<typeof import('./content/hardware'), 'getBuildHardwarePart' | 'getClinicReplacementParts'>;

const BUILDER_CHALLENGE_IDS = ['BUILD-1080P-001', 'BUILD-VRAM-003', 'BUILD-CREATOR-002'] as const;
const individualRepairLabels: Partial<Record<ClinicComponentId, string>> = {
  memory: '扩充内存容量', storage: '释放系统盘空间', cpu: '提升 CPU 处理能力',
  gpu: '调整纹理工作集', cooling: '恢复散热路径', psu: '补足电源供电余量',
};

function getInitialAppMode(): AppMode {
  const recoveryMode = readModeForReload();
  if (recoveryMode) return recoveryMode;
  try {
    const savedRoom = JSON.parse(window.localStorage.getItem('pc-world-multiplayer-room') ?? 'null') as { roomCode?: unknown } | null;
    if (typeof savedRoom?.roomCode === 'string' && /^[2-9A-HJ-NP-Z]{6}$/i.test(savedRoom.roomCode)) return 'multiplayer';
  } catch { /* A blocked local storage should fall back to the adventure home. */ }
  return 'adventure';
}

const ComputerCanvas = lazy(() => import('./scene/ComputerCanvas'));
const BuilderChallenge = lazy(() => import('./components/BuilderChallenge').then((module) => ({ default: module.BuilderChallenge })));
const FreeLab = lazy(() => import('./components/FreeLab').then((module) => ({ default: module.FreeLab })));
const AdventureWorld = lazy(() => import('./components/AdventureWorld').then((module) => ({ default: module.AdventureWorld })));
const PrecisionArena = lazy(() => import('./components/PrecisionArena').then((module) => ({ default: module.PrecisionArena })));
const TowerDefense = lazy(() => import('./components/TowerDefense').then((module) => ({ default: module.TowerDefense })));
const BootCampaignHub = lazy(() => import('./components/BootCampaignHub').then((module) => ({ default: module.BootCampaignHub })));
const BootEscape = lazy(() => import('./components/BootEscape').then((module) => ({ default: module.BootEscape })));
const MultiplayerRoom = lazy(() => import('./components/MultiplayerRoom').then((module) => ({ default: module.MultiplayerRoom })));
const AccountPanel = lazy(() => import('./components/AccountPanel').then((module) => ({ default: module.AccountPanel })));
const ReplayLibraryPanel = lazy(() => import('./components/ReplayLibraryPanel').then((module) => ({ default: module.ReplayLibraryPanel })));
const ContentStudio = lazy(() => import('./components/ContentStudio').then((module) => ({ default: module.ContentStudio })));
const OperationsStudio = lazy(() => import('./components/OperationsStudio').then((module) => ({ default: module.OperationsStudio })));
const LearningPath = lazy(() => import('./components/LearningPath').then((module) => ({ default: module.LearningPath })));
const CauseReplay = lazy(() => import('./components/CauseReplay').then((module) => ({ default: module.CauseReplay })));
const NewPlayerGuide = lazy(() => import('./components/NewPlayerGuide').then((module) => ({ default: module.NewPlayerGuide })));
const ClinicCaseRecordView = lazy(() => import('./components/ClinicCaseRecordView').then((module) => ({ default: module.ClinicCaseRecordView })));
const ClinicRepairCloseup = lazy(() => import('./components/ClinicRepairCloseup').then((module) => ({ default: module.ClinicRepairCloseup })));
const ClinicScanCloseup = lazy(() => import('./components/ClinicScanCloseup').then((module) => ({ default: module.ClinicScanCloseup })));
const ClinicNotebookPractice = lazy(() => import('./components/ClinicNotebookPractice').then((module) => ({ default: module.ClinicNotebookPractice })));
const ClinicMiniPcBlindDuel = lazy(() => import('./components/ClinicMiniPcBlindDuel').then((module) => ({ default: module.ClinicMiniPcBlindDuel })));
const DiagnosticLab = lazy(() => import('./components/DiagnosticLab'));
const ClinicFirstLookPractice = lazy(() => import('./components/ClinicFirstLookPractice').then((module) => ({ default: module.ClinicFirstLookPractice })));

const phaseLabels: Record<Phase, string> = {
  inspect: '扫描设备',
  diagnose: '定位病根',
  repair: '执行修复',
  retest: '运行复测',
  complete: '诊断完成',
};

function primaryCaseResult(metrics: SimulationMetrics, gameCase?: GameCase): string {
  if (metrics.bootStatus !== '就绪') return metrics.bootStatus;
  if (metrics.writeFailure) return '写入失败';
  if (gameCase?.targetNetworkLatencyMs !== undefined || gameCase?.targetPacketLossPercent !== undefined) {
    return `${metrics.networkLatencyMs ?? 0} ms · 丢包 ${metrics.packetLossPercent ?? 0}%`;
  }
  if (gameCase?.targetBatteryRuntimeMinutes !== undefined) {
    return `${metrics.batteryRuntimeMinutes ?? 0} 分钟续航 · 电量 ${metrics.batteryChargePercent ?? 0}%`;
  }
  if (gameCase && getRootCauses(gameCase).some((id) => id === 'display' || id === 'displayCable' || id === 'displayPanelCable' || id === 'displayDock')) {
    return `${metrics.displayRefreshHz ?? 0} Hz 输出 · ${metrics.gpuRenderFps ?? metrics.fps} FPS 渲染`;
  }
  return metrics.fps + ' FPS';
}

function GameApp() {
  useEffect(() => { clearModeForReload(); }, []);
  const [campaignCases, setCampaignCases] = useState<CampaignCaseIndexEntry[]>([]);
  const [clinicCaseData, setClinicCaseData] = useState<GameCase>(starterCaseData as GameCase);
  const [clinicCaseContentVersion, setClinicCaseContentVersion] = useState<string | null>('builtin-clinic-v1');
  const [clinicCaseDataReady, setClinicCaseDataReady] = useState(false);
  const [isClinicCaseTransitionLoading, setIsClinicCaseTransitionLoading] = useState(false);
  const [clinicCaseLoadError, setClinicCaseLoadError] = useState('');
  const [clinicCaseVersionsById, setClinicCaseVersionsById] = useState<Record<string, string>>({});
  const clinicCaseIndexRef = useRef<CampaignCaseIndexEntry[]>([]);
  const [clinicContentReady, setClinicContentReady] = useState(false);
  const [clinicRuntime, setClinicRuntime] = useState<ClinicRuntime | null>(null);
  const [clinicRuntimeError, setClinicRuntimeError] = useState('');
  const clinicContentLoading = useRef<Promise<void> | null>(null);
  const [buildChallengeCopies, setBuildChallengeCopies] = useState<BuildChallenge[]>([]);
  const [buildContentReady, setBuildContentReady] = useState(false);
  const [buildContentVersion, setBuildContentVersion] = useState('builtin-build-v9');
  const { progress, ready: saveReady, status: saveStatus, updateProgress, recovery: saveRecovery, resolveRecovery, retryLoad, retrySave } =
    useLocalProgress('PC-014');
  const recoveryDialogRef = useDialogFocus<HTMLDivElement>(Boolean(saveRecovery), () => {});
  const [onlineReplays, setOnlineReplays] = useState<ImportedOnlineReplay[]>([]);
  const [onlineReplayStorageError, setOnlineReplayStorageError] = useState('');
  useEffect(() => {
    if (!saveReady) return;
    let active = true;
    void import('./storage/local-progress').then(({ loadImportedOnlineReplays }) => loadImportedOnlineReplays()).then((loaded) => {
      if (active) setOnlineReplays((current) => {
        const byMatchId = new Map([...loaded, ...current].map((replay) => [replay.matchId, replay]));
        return [...byMatchId.values()].sort((left, right) => right.importedAt - left.importedAt).slice(0, 12);
      });
    }).catch(() => {
      if (active) setOnlineReplayStorageError('本机线上回放库无法读取；原有游戏进度不受影响。');
    });
    return () => { active = false; };
  }, [saveReady]);
  const saveOnlineReplay = useCallback(async (replay: ImportedOnlineReplay) => {
    const { saveImportedOnlineReplayRecord } = await import('./storage/local-progress');
    const saved = await saveImportedOnlineReplayRecord(replay);
    setOnlineReplays(saved);
    setOnlineReplayStorageError('');
  }, []);
  const removeOnlineReplay = useCallback(async (matchId: string) => {
    const { removeImportedOnlineReplayRecord } = await import('./storage/local-progress');
    await removeImportedOnlineReplayRecord(matchId);
    setOnlineReplays((current) => current.filter((replay) => replay.matchId !== matchId));
  }, []);
  const [currentCaseId, setCurrentCaseId] = useState('PC-014');
  const [clinicDomainFilter, setClinicDomainFilter] = useState<'all' | NonNullable<GameCase['repair']['domain']>>('all');
  const [phase, setPhase] = useState<Phase>('inspect');
  const [selected, setSelected] = useState<ClinicComponentId>('cooling');
  const [observedClinicPart, setObservedClinicPart] = useState<{ caseId: string; partId: ClinicComponentId } | null>(null);
  const [pinnedClinicEvidence, setPinnedClinicEvidence] = useState<ClinicComponentId[]>([]);
  const [repaired, setRepaired] = useState(false);
  const [partRemoved, setPartRemoved] = useState(false);
  const [servicedRootIds, setServicedRootIds] = useState<ClinicComponentId[]>([]);
  const [replacementPartId, setReplacementPartId] = useState('');
  const [wrongGuesses, setWrongGuesses] = useState(0);
  const [diagnosisSelection, setDiagnosisSelection] = useState<ClinicComponentId[]>([]);
  const [maintenanceActionId, setMaintenanceActionId] = useState('');
  const [completedPreRepairCheckIds, setCompletedPreRepairCheckIds] = useState<string[]>([]);
  const [notice, setNotice] = useState('');
  const [result, setResult] = useState<ComputerState | null>(null);
  const [clinicCaseSnapshot, setClinicCaseSnapshot] = useState<GameCase | null>(null);
  const [clinicRecordReplayId, setClinicRecordReplayId] = useState<string | null>(null);
  const [clinicRecordReplayError, setClinicRecordReplayError] = useState('');
  const [clinicRecordReplayErrorId, setClinicRecordReplayErrorId] = useState<string | null>(null);
  const [clinicCheckpointRestored, setClinicCheckpointRestored] = useState(false);
  const [clinicProgressHydrated, setClinicProgressHydrated] = useState(false);
  const clinicCheckpointRestoreAttempted = useRef(false);
  const clinicCaseSelectionChanged = useRef(false);
  const [showGuide, setShowGuide] = useState(false);
  const [recoveryExported, setRecoveryExported] = useState(false);
  const [recoveryActionError, setRecoveryActionError] = useState('');
  const [showAccountPanel, setShowAccountPanel] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return params.has('email_verify') || params.has('password_reset');
  });
  const [accountPanelInitialized, setAccountPanelInitialized] = useState(() => {
    if (showAccountPanel) return true;
    try { return window.localStorage.getItem('pcw-account-panel-initialized') === 'yes'; }
    catch { return false; }
  });
  const [activeMode, setActiveMode] = useState<AppMode>(getInitialAppMode);
  const [soundEnabled, setSoundEnabled] = useState(getGameSoundEnabled);
  const [soundVolume, setSoundVolume] = useState(getGameSoundVolume);
  const [showSoundVolume, setShowSoundVolume] = useState(false);
  const soundVolumeWrapRef = useRef<HTMLDivElement>(null);
  const soundVolumeToggleRef = useRef<HTMLButtonElement>(null);
  const [showReplayLibrary, setShowReplayLibrary] = useState(false);
  const [replayMissionTarget, setReplayMissionTarget] = useState<string | null>(null);
  const [autoPlayTowerReplay, setAutoPlayTowerReplay] = useState(false);
  const [relatedModeFocus, setRelatedModeFocus] = useState<AdventureFollowUp | null>(null);
  const [relatedModeLoadFailure, setRelatedModeLoadFailure] = useState<AdventureFollowUp | null>(null);
  const [relatedModeLoading, setRelatedModeLoading] = useState<AdventureFollowUp | null>(null);
  const modeNavigationIntent = useRef(0);
  const relatedModeRequestIntent = useRef<number | null>(null);
  const relatedModeLoadingTimer = useRef<number | null>(null);
  const renderQuality = useRenderQualityPreference();
  const renderProfile = useRenderProfile();

  useEffect(() => {
    modeNavigationIntent.current += 1;
    relatedModeRequestIntent.current = null;
    if (relatedModeLoadingTimer.current !== null) window.clearTimeout(relatedModeLoadingTimer.current);
    relatedModeLoadingTimer.current = null;
    setRelatedModeLoading(null);
  }, [activeMode]);

  useEffect(() => {
    if (!showSoundVolume) return undefined;
    const handlePointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !soundVolumeWrapRef.current?.contains(event.target)) setShowSoundVolume(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      setShowSoundVolume(false);
      soundVolumeToggleRef.current?.focus();
    };
    document.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [showSoundVolume]);

  const clinicRefresh = useRef<Promise<unknown> | null>(null);
  const refreshClinicCatalog = useCallback(() => {
    if (clinicRefresh.current) return clinicRefresh.current;
    const pending = import('./storage/content-release').then(({ refreshClinicReleaseIndex }) => refreshClinicReleaseIndex());
    clinicRefresh.current = pending;
    void pending.finally(() => { if (clinicRefresh.current === pending) clinicRefresh.current = null; }).catch(() => undefined);
    return pending;
  }, []);

  useEffect(() => {
    if (activeMode === 'clinic') void refreshClinicCatalog().catch(() => undefined);
  }, [activeMode, refreshClinicCatalog]);

  const loadClinicCase = useCallback(async (caseId: string) => {
    if (clinicRefresh.current) await clinicRefresh.current.catch(() => undefined);
    const { fetchClinicCaseWithVersion } = await import('./content/clinic-case-catalog');
    const loadedCase = await fetchClinicCaseWithVersion(caseId);
    setClinicCaseVersionsById((current) => current[loadedCase.gameCase.id] === loadedCase.contentVersion
      ? current
      : { ...current, [loadedCase.gameCase.id]: loadedCase.contentVersion });
    return loadedCase;
  }, []);
  const renderQualityText = renderQuality === 'auto' && renderProfile.autoAdjusted
    ? `自动 · ${renderProfile.label}`
    : renderQualityLabel(renderQuality);
  const sceneControlHandle = useRef<ComputerSceneControls | null>(null);
  const simulationState = progress.sharedComputer;
  const updateSimulationState = useCallback((next: ComputerState) => {
    const nextFingerprint = simulationFingerprint(next);
    updateProgress((current) => fingerprintStringsMatch(simulationFingerprint(current.sharedComputer), nextFingerprint)
      ? current
      : { ...current, sharedComputer: next });
  }, [updateProgress]);
  const [showMoreModes, setShowMoreModes] = useState(false);
  const modeNavRef = useRef<HTMLElement | null>(null);
  const activeSecondaryLabel = activeMode === 'boot-escape' ? '密室' :
    activeMode === 'multiplayer' ? '竞技' :
    activeMode === 'lab' ? '实验室' :
    activeMode === 'clinic' ? '门诊' :
    activeMode === 'academy' ? '图鉴' : null;

  function openAccountPanel() {
    try { window.localStorage.setItem('pcw-account-panel-initialized', 'yes'); }
    catch { /* The account panel can still initialize for this session. */ }
    setAccountPanelInitialized(true);
    setShowAccountPanel(true);
  }

  const ensureClinicContent = useCallback(() => {
    if (clinicContentReady && clinicRuntime) return Promise.resolve();
    if (clinicContentLoading.current) return clinicContentLoading.current;
    setClinicRuntimeError('');
    const loading = Promise.all([
      import('./content/clinic-case-catalog'),
      import('./simulation/clinic-scenarios'),
      import('./game/clinic-checkpoint'),
      import('./game/clinic-record'),
      import('./content/hardware'),
    ])
      .then(async ([clinicCatalog, clinicSimulation, clinicCheckpoint, clinicRecord, hardware]) => {
        const caseIndex = await clinicCatalog.fetchClinicCaseIndex();
        const orderedCaseIndex = buildCampaignCaseIndex(caseIndex);
        if (orderedCaseIndex.length !== campaignCaseIds.length) {
          throw new Error(`Clinic case index is incomplete (${orderedCaseIndex.length}/${campaignCaseIds.length})`);
        }
        clinicCaseIndexRef.current = orderedCaseIndex;
        setCampaignCases(orderedCaseIndex);
        setClinicRuntime(() => ({
          caseCauseEvidence: clinicSimulation.caseCauseEvidence,
          createClinicSimulation: clinicSimulation.createClinicSimulation,
          createClinicPartialSimulation: clinicSimulation.createClinicPartialSimulation,
          supportsIndividualClinicRepair: clinicSimulation.supportsIndividualClinicRepair,
          readClinicPart: clinicSimulation.readClinicPart,
          createClinicCheckpoint: clinicCheckpoint.createClinicCheckpoint,
          normalizeClinicCheckpoint: clinicCheckpoint.normalizeClinicCheckpoint,
          createClinicCaseRecord: clinicRecord.createClinicCaseRecord,
          getBuildHardwarePart: hardware.getBuildHardwarePart,
          getClinicReplacementParts: hardware.getClinicReplacementParts,
        }));
        setClinicContentReady(true);
      })
      .catch((error) => {
        // Keep the starter clinic available if the optional content chunk cannot be fetched.
        setClinicRuntimeError(error instanceof Error ? error.message : '门诊数据暂时不可用');
        setClinicContentReady(true);
      })
      .finally(() => { clinicContentLoading.current = null; });
    clinicContentLoading.current = loading;
    return loading;
  }, [clinicContentReady, clinicRuntime]);

  useEffect(() => {
    if (activeMode === 'clinic' || (saveReady && (progress.clinicCheckpoint || progress.lastCaseId !== 'PC-014'))) {
      void ensureClinicContent();
    }
  }, [activeMode, saveReady, progress.clinicCheckpoint, progress.lastCaseId, ensureClinicContent]);

  useEffect(() => {
    if (!clinicContentReady) return;
    if (clinicCaseSnapshot?.id === currentCaseId || (clinicCaseDataReady && clinicCaseData.id === currentCaseId)) return;
    let active = true;
    void loadClinicCase(currentCaseId)
      .then((loadedCase) => {
        if (!active) return;
        setClinicCaseData(loadedCase.gameCase);
        setClinicCaseContentVersion(loadedCase.contentVersion);
        setClinicCaseDataReady(true);
        setSelected(getRootCauses(loadedCase.gameCase)[0]);
      })
      .catch((error) => {
        if (active) setClinicCaseLoadError(error instanceof Error ? error.message : '病例档案载入失败');
      });
    return () => { active = false; };
  }, [clinicContentReady, clinicCaseSnapshot?.id, clinicCaseData.id, clinicCaseDataReady, currentCaseId, loadClinicCase]);

  useEffect(() => {
    if (activeMode !== 'builder') return;
    const controller = new AbortController();
    void import('./content/hardware')
      .then(({ buildChallenges, CURRENT_HARDWARE_CATALOG_VERSION }) => {
        if (controller.signal.aborted) return;
        setBuildChallengeCopies(buildChallenges);
        setBuildContentVersion(`builtin-build-v${CURRENT_HARDWARE_CATALOG_VERSION}`);
        setBuildContentReady(true);
        void import('./storage/content-release')
          .then(({ fetchLatestBuildChallenges }) => fetchLatestBuildChallenges(buildChallenges.map((challenge) => challenge.id), controller.signal))
          .then((loaded) => {
            if (controller.signal.aborted || !loaded || loaded.challenges.length !== buildChallenges.length) return;
            setBuildChallengeCopies(loaded.challenges);
            setBuildContentVersion(loaded.contentVersion);
          })
          .catch(() => undefined);
      })
      .catch(() => {
        if (!controller.signal.aborted) setBuildContentReady(true);
      });
    return () => controller.abort();
  }, [activeMode]);

  useEffect(() => {
    if (!showMoreModes) return;
    const closeOnPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (target && !modeNavRef.current?.contains(target)) setShowMoreModes(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setShowMoreModes(false);
    };
    document.addEventListener('pointerdown', closeOnPointerDown);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnPointerDown);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [showMoreModes]);

  useEffect(() => {
    if (!saveReady || !clinicContentReady || !clinicRuntime) return;
    if (saveReady) {
      if (!clinicCheckpointRestoreAttempted.current) {
        clinicCheckpointRestoreAttempted.current = true;
        const checkpoint = clinicRuntime.normalizeClinicCheckpoint(progress.clinicCheckpoint);
        if (checkpoint) {
          startTransition(() => {
            setCurrentCaseId(checkpoint.gameCase.id);
            setClinicCaseSnapshot(checkpoint.gameCase);
            setClinicCaseContentVersion(checkpoint.contentVersion ?? null);
            setPhase(checkpoint.phase);
            setSelected(checkpoint.selected);
            setRepaired(checkpoint.repaired);
            setPartRemoved(checkpoint.partRemoved);
            setServicedRootIds(checkpoint.servicedRootIds ?? (checkpoint.phase === 'retest' ? getRootCauses(checkpoint.gameCase) : []));
            setReplacementPartId(checkpoint.replacementPartId);
            setWrongGuesses(checkpoint.wrongGuesses);
            setDiagnosisSelection(checkpoint.diagnosisSelection);
            setPinnedClinicEvidence(checkpoint.pinnedClinicEvidence ?? []);
            setMaintenanceActionId(checkpoint.maintenanceActionId);
            setCompletedPreRepairCheckIds(checkpoint.completedPreRepairCheckIds ?? []);
            setNotice(checkpoint.notice);
            setClinicCheckpointRestored(true);
            setActiveMode('clinic');
            setClinicProgressHydrated(true);
          });
        } else {
          startTransition(() => setClinicProgressHydrated(true));
        }
        if (checkpoint) return;
      }
      if (clinicCheckpointRestored || clinicCaseSelectionChanged.current) return;
      const savedCaseId = resolveCampaignCaseId(progress.lastCaseId, progress.completedLessonIds, progress.completedCaseIds);
      if (savedCaseId !== currentCaseId && phase !== 'complete') {
        const savedCase = clinicCaseIndexRef.current.find((item) => item.id === savedCaseId) ?? clinicCaseIndexRef.current[0];
        if (savedCase) {
          void loadClinicCase(savedCase.id).then((loadedCase) => {
            setClinicCaseData(loadedCase.gameCase);
            setClinicCaseContentVersion(loadedCase.contentVersion);
            setClinicCaseDataReady(true);
            startTransition(() => {
              setCurrentCaseId(loadedCase.gameCase.id);
              setSelected(getRootCauses(loadedCase.gameCase)[0]);
            });
          }).catch((error) => setClinicCaseLoadError(error instanceof Error ? error.message : '病例档案载入失败'));
        }
      }
    }
  }, [saveReady, clinicContentReady, clinicRuntime, progress.lastCaseId, progress.completedLessonIds, progress.completedCaseIds, progress.clinicCheckpoint, currentCaseId, phase, campaignCases, clinicCheckpointRestored, loadClinicCase]);

  const caseIndex = Math.max(0, campaignCases.findIndex((item) => item.id === currentCaseId));
  const clinicCaseDetailReady = clinicCaseSnapshot?.id === currentCaseId || (clinicCaseDataReady && clinicCaseData.id === currentCaseId);
  const isClinicCaseLoading = isClinicCaseTransitionLoading
    || (clinicContentReady && !clinicCaseDetailReady && !clinicCaseLoadError);
  const gameCase = clinicCaseSnapshot?.id === currentCaseId
    ? clinicCaseSnapshot
    : clinicCaseDetailReady ? clinicCaseData : starterCaseData as GameCase;
  const currentClinicContentVersion = clinicCaseSnapshot?.id === currentCaseId
    ? clinicCaseContentVersion
    : clinicCaseVersionsById[currentCaseId] ?? clinicCaseContentVersion;
  const filteredClinicCases = clinicDomainFilter === 'all'
    ? campaignCases
    : campaignCases.filter((item) => getRepairDomain(item) === clinicDomainFilter);
  const activeClinicCaseEntry = campaignCases.find((item) => item.id === currentCaseId);
  const clinicPickerCases = filteredClinicCases.some((item) => item.id === currentCaseId)
    ? filteredClinicCases
    : activeClinicCaseEntry ? [activeClinicCaseEntry, ...filteredClinicCases] : filteredClinicCases;
  const rootCauses = getRootCauses(gameCase);
  const isCombinedCase = rootCauses.length > 1;
  const isDisplayCase = rootCauses.some((id) => id === 'display' || id === 'displayCable' || id === 'displayPanelCable' || id === 'displayDock');
  const visibleComponents = Array.from(new Set(gameCase.choices.map((choice) => choice.id)));
  const canSwitchCase = saveReady && clinicCaseDetailReady && !isClinicCaseLoading && (phase === 'inspect' || phase === 'complete');
  const initialCaseState = clinicRuntime?.createClinicSimulation(gameCase) ?? simulationState;
  const isBootCase = initialCaseState.workloadId === 'boot-check';
  const individualClinicRepair = Boolean(clinicRuntime?.supportsIndividualClinicRepair(gameCase));
  const currentServiceRoot = getRootCauses(gameCase).find(id => !servicedRootIds.includes(id));
  const readingState = result ?? (individualClinicRepair && servicedRootIds.length
    ? clinicRuntime?.createClinicPartialSimulation(gameCase, servicedRootIds) ?? initialCaseState : initialCaseState);
  const metrics = readingState.metrics;
  const score = Math.max(55, 100 - wrongGuesses * 15);
  const scoreRank = score >= 95 ? 'S' : score >= 85 ? 'A' : score >= 70 ? 'B' : 'C';
  const completedCount = campaignCases.filter((item) => progress.completedCaseIds.includes(item.id)).length;
  const bestScore = progress.bestScores[gameCase.id];
  const clinicCaseRecords = progress.clinicCaseRecords
    .filter((record) => record.caseId === gameCase.id)
    .slice(-CLINIC_RECORDS_PER_CASE)
    .reverse();
  const clinicUnlocked = campaignCaseIds.some((caseId) => isCaseUnlocked(caseId, progress.completedLessonIds, progress.completedCaseIds));
  const nextCaseId = getNextUnlockedCaseId(progress.completedLessonIds, progress.completedCaseIds);
  const replacementPlan = gameCase.replacementPlan;
  const systemConsoleRepair = gameCase.repair.workflow === 'system-console';
  const inPlaceServiceRepair = gameCase.repair.workflow === 'in-place-service';
  const replacementOptions = replacementPlan && clinicRuntime ? clinicRuntime.getClinicReplacementParts(replacementPlan.category) : [];
  const replacementAccepted = Boolean(replacementPlan && replacementPlan.compatiblePartIds.includes(replacementPartId));
  const installedPart = replacementPlan && replacementAccepted && (phase === 'retest' || phase === 'complete')
    ? clinicRuntime?.getBuildHardwarePart(replacementPlan.category, replacementPartId)
    : undefined;
  const graduationUnlocked =
    progress.completedWorldMissionIds.length >= 13 &&
    progress.builderCompletedChallengeIds.includes('BUILD-1080P-001');
  const partState: PartState = phase === 'retest' ? 'pending' : phase === 'complete' ||
    (individualClinicRepair && phase === 'repair' && servicedRootIds.includes(selected)) ? 'repaired' : 'initial';
  const currentPart: PartReading = clinicRuntime?.readClinicPart(gameCase, selected, readingState, installedPart?.id) ?? gameCase.partReadings[selected] ?? {
    role: componentNames[selected],
    initial: '门诊读数载入中',
    pending: '门诊读数载入中',
    repaired: '门诊读数载入中',
    status: { initial: '等待门诊规则', pending: '等待门诊规则', repaired: '等待门诊规则' },
  };
  const currentReading = currentPart[partState];
  const scannedMaintenanceEvidence = gameCase.maintenanceConsole ? [...new Set([
    ...pinnedClinicEvidence,
    ...(observedClinicPart?.caseId === gameCase.id ? [observedClinicPart.partId] : []),
  ])].filter(id => visibleComponents.includes(id)).flatMap(id => {
    const reading = clinicRuntime?.readClinicPart(gameCase, id, initialCaseState) ?? gameCase.partReadings[id];
    return reading ? [{ id, name: componentNames[id], reading: reading.initial }] : [];
  }) : [];
  const currentStatus = currentPart.status[partState];
  const causeLabels = { root: '病根', complication: '并发症', normal: '正常' } as const;
  const preRepairChecks = gameCase.repair.preRepairChecks ?? [];
  const preRepairChecksComplete = preRepairChecks.every(({ id }) => completedPreRepairCheckIds.includes(id));
  const clinicCheckpointDraft = useMemo(() => !clinicRuntime || !clinicCaseDetailReady || phase === 'complete' ? null : clinicRuntime.createClinicCheckpoint({
    schemaVersion: 1,
    ...(currentClinicContentVersion ? { contentVersion: currentClinicContentVersion } : {}),
    gameCase,
    phase,
    selected,
    repaired,
    partRemoved,
    replacementPartId,
    wrongGuesses,
    diagnosisSelection,
    pinnedClinicEvidence,
    maintenanceActionId,
    completedPreRepairCheckIds,
    ...(individualClinicRepair && (phase === 'repair' || phase === 'retest') ? { servicedRootIds } : {}),
    notice,
  }), [clinicRuntime, currentClinicContentVersion, clinicCaseDetailReady, completedPreRepairCheckIds, diagnosisSelection, pinnedClinicEvidence, gameCase, individualClinicRepair, maintenanceActionId, notice, partRemoved, phase, repaired, replacementPartId, selected, servicedRootIds, wrongGuesses]);

  useEffect(() => {
    if (!saveReady || !clinicProgressHydrated || !clinicCaseDetailReady || isClinicCaseLoading) return;
    const checkpoint = clinicCheckpointDraft;
    updateProgress((current) => JSON.stringify(current.clinicCheckpoint) === JSON.stringify(checkpoint)
      ? current
      : { ...current, clinicCheckpoint: checkpoint });
  }, [clinicCheckpointDraft, clinicCaseDetailReady, clinicProgressHydrated, isClinicCaseLoading, saveReady, updateProgress]);

  function clearAttempt(nextCase: GameCase = gameCase) {
    setPhase('inspect');
    setObservedClinicPart(null);
    setPinnedClinicEvidence([]);
    setSelected(getRootCauses(nextCase)[0]);
    setDiagnosisSelection([]);
    setRepaired(false);
    setPartRemoved(false);
    setServicedRootIds([]);
    setReplacementPartId('');
    setWrongGuesses(0);
    setMaintenanceActionId('');
    setCompletedPreRepairCheckIds([]);
    setNotice('');
    setResult(null);
    setClinicCaseSnapshot(null);
    setClinicCheckpointRestored(false);
    updateProgress((current) => current.clinicCheckpoint ? { ...current, clinicCheckpoint: null } : current);
  }

  function chooseNavMode(mode: AppMode) {
    modeNavigationIntent.current += 1;
    relatedModeRequestIntent.current = null;
    if (relatedModeLoadingTimer.current !== null) window.clearTimeout(relatedModeLoadingTimer.current);
    relatedModeLoadingTimer.current = null;
    setRelatedModeLoading(null);
    setRelatedModeLoadFailure(null);
    if (mode === 'clinic') {
      void ensureClinicContent();
      void import('./components/ClinicCaseRecordView').catch(() => undefined);
    }
    setRelatedModeFocus(null);
    setActiveMode(mode);
    setShowMoreModes(false);
  }

  function openReplayMode(mode: ReplayMode, envelope: ReplayEnvelope) {
    if (envelope.verificationMode !== 'deterministic') return;
    setShowReplayLibrary(false);
    if (mode === 'adventure' && envelope.mode === 'adventure') setReplayMissionTarget(envelope.payload.missionId);
    if (mode === 'tower-defense') setAutoPlayTowerReplay(true);
    const targetMode: AppMode = mode === 'adventure' ? 'adventure'
      : mode === 'tower-defense' ? 'tower-defense'
        : mode === 'precision-arena' ? 'arena' : 'lab';
    chooseNavMode(targetMode);
  }

  async function openRelatedMode(followUp: AdventureFollowUp) {
    if (followUp.relation === 'diagnosis' && relatedModeRequestIntent.current !== null) return;
    if (relatedModeRequestIntent.current !== null) {
      relatedModeRequestIntent.current = null;
      if (relatedModeLoadingTimer.current !== null) window.clearTimeout(relatedModeLoadingTimer.current);
      relatedModeLoadingTimer.current = null;
      setRelatedModeLoading(null);
    }
    const intent = ++modeNavigationIntent.current;
    setRelatedModeLoadFailure(null);
    if (followUp.relation === 'diagnosis') {
      relatedModeRequestIntent.current = intent;
      relatedModeLoadingTimer.current = window.setTimeout(() => {
        if (relatedModeRequestIntent.current === intent && modeNavigationIntent.current === intent) {
          setRelatedModeLoading(followUp);
        }
        relatedModeLoadingTimer.current = null;
      }, 350);
    }
    try {
      if (followUp.relation === 'diagnosis') {
        await ensureClinicContent();
        if (intent !== modeNavigationIntent.current) return;
        const targetEntry = clinicCaseIndexRef.current.find((item) => item.id.toLowerCase() === followUp.worldId);
        if (!targetEntry) {
          setRelatedModeLoadFailure(followUp);
          return;
        }
        if (isCaseUnlocked(targetEntry.id, progress.completedLessonIds, progress.completedCaseIds)) {
          const targetCase = await loadClinicCase(targetEntry.id);
          if (intent !== modeNavigationIntent.current) return;
          setClinicCaseData(targetCase.gameCase);
          setClinicCaseContentVersion(targetCase.contentVersion);
          setClinicCaseDataReady(true);
          setClinicCaseLoadError('');
          clinicCaseSelectionChanged.current = true;
          setCurrentCaseId(targetCase.gameCase.id);
          clearAttempt(targetCase.gameCase);
          updateProgress((current) => ({ ...current, lastCaseId: targetCase.gameCase.id }));
        }
      }
      if (intent !== modeNavigationIntent.current) return;
      setRelatedModeFocus(followUp);
      setActiveMode(followUp.mode);
      setShowMoreModes(false);
    } catch {
      if (intent === modeNavigationIntent.current) setRelatedModeLoadFailure(followUp);
    } finally {
      if (relatedModeRequestIntent.current === intent) {
        relatedModeRequestIntent.current = null;
        if (relatedModeLoadingTimer.current !== null) window.clearTimeout(relatedModeLoadingTimer.current);
        relatedModeLoadingTimer.current = null;
        setRelatedModeLoading(null);
      }
    }
  }

  function cancelRelatedModeLoad() {
    if (relatedModeRequestIntent.current === null) return;
    modeNavigationIntent.current += 1;
    relatedModeRequestIntent.current = null;
    if (relatedModeLoadingTimer.current !== null) window.clearTimeout(relatedModeLoadingTimer.current);
    relatedModeLoadingTimer.current = null;
    setRelatedModeLoading(null);
  }

  function finishGuide() {
    setShowGuide(false);
    setActiveMode('adventure');
    updateProgress((current) => ({ ...current, tutorialCompleted: true }));
  }

  async function switchCase(caseId: string) {
    if (!canSwitchCase || caseId === currentCaseId) return;
    if (!isCaseUnlocked(caseId, progress.completedLessonIds, progress.completedCaseIds)) return;
    const nextEntry = clinicCaseIndexRef.current.find((item) => item.id === caseId);
    if (!nextEntry) return;

    setIsClinicCaseTransitionLoading(true);
    setClinicCaseLoadError('');
    let loadedCase: LoadedClinicCase;
    try {
      loadedCase = await loadClinicCase(nextEntry.id);
    } catch (error) {
      setClinicCaseLoadError(error instanceof Error ? error.message : '病例档案载入失败');
      setIsClinicCaseTransitionLoading(false);
      return;
    }
    const nextCase = loadedCase.gameCase;
    setClinicCaseData(nextCase);
    setClinicCaseContentVersion(loadedCase.contentVersion);
    setClinicCaseDataReady(true);
    clinicCaseSelectionChanged.current = true;
    setCurrentCaseId(nextCase.id);
    clearAttempt(nextCase);
    setNotice('已切换病例。先观察当前读数，再找出最上游的故障原因。');
    updateProgress((current) => ({ ...current, lastCaseId: nextCase.id }));
    setIsClinicCaseTransitionLoading(false);
  }

  async function startCampaignCase(caseId: string) {
    if (activeMode !== 'clinic') await refreshClinicCatalog().catch(() => undefined);
    await ensureClinicContent();
    if (!isCaseUnlocked(caseId, progress.completedLessonIds, progress.completedCaseIds)) return;
    const nextEntry = clinicCaseIndexRef.current.find((item) => item.id === caseId);
    if (!nextEntry) return;
    const loadedCase = await loadClinicCase(nextEntry.id);
    const nextCase = loadedCase.gameCase;

    setClinicCaseData(nextCase);
    setClinicCaseContentVersion(loadedCase.contentVersion);
    setClinicCaseDataReady(true);
    clinicCaseSelectionChanged.current = true;
    setCurrentCaseId(nextCase.id);
    clearAttempt(nextCase);
    setActiveMode('clinic');
    updateProgress((current) => ({ ...current, lastCaseId: nextCase.id }));
  }

  function inspectClinicPart(id: ClinicComponentId) {
    setSelected(id);
    if (phase === 'inspect' || phase === 'diagnose') setObservedClinicPart({ caseId: gameCase.id, partId: id });
  }

  function toggleClinicEvidence(id: ClinicComponentId) {
    setPinnedClinicEvidence((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  }

  function chooseRootCause(id: ClinicComponentId) {
    setSelected(id);
    if (isCombinedCase) {
      setDiagnosisSelection((current) => current.includes(id)
        ? current.filter((componentId) => componentId !== id)
        : [...current, id]);
      return;
    }
    confirmDiagnosis([id]);
  }

  function confirmDiagnosis(selectedCauses: ClinicComponentId[] = diagnosisSelection) {
    const uniqueSelection = [...new Set(selectedCauses)];
    const correct = uniqueSelection.length === rootCauses.length &&
      rootCauses.every((id) => uniqueSelection.includes(id));
    if (correct) {
      playGameSfx('correct');
      setDiagnosisSelection([]);
      setSelected(rootCauses[0]);
      setNotice(gameCase.maintenanceConsole ? '根因已确认。请在维护工作台对照证据，预览并确认处置。' : isCombinedCase
        ? `组合病根全部锁定：${rootCauses.map((id) => componentNames[id]).join(' + ')}。完整修复后才能清除两条故障链。`
        : '根因确认：' + gameCase.completionMessage);
      setPhase('repair');
      return;
    }

    playGameSfx('blocked');
    setWrongGuesses((count) => count + 1);
    const missed = rootCauses.filter((id) => !uniqueSelection.includes(id));
    const extra = uniqueSelection.find((id) => !rootCauses.includes(id));
    const feedbackId = extra ?? missed[0] ?? rootCauses[0];
    setNotice(gameCase.wrongFeedback[feedbackId] ?? (isCombinedCase
      ? `还没锁定全部病根。${missed.length ? `仍有 ${missed.map((id) => componentNames[id]).join('、')} 未确认。` : '检查是否把并发症当成了病根。'}误判会降低评级，重新对照证据。`
      : '这个部件受到影响，但不是最上游的故障原因。继续对照读数。'));
  }

  function applyRepair() {
    if (!partRemoved) {
      playGameSfx('blocked');
      setNotice('先拆下并检查病因部件。拆下后会显示缺件占位，再执行维护或安装备件。');
      return;
    }
    if (replacementPlan && !replacementAccepted) {
      playGameSfx('blocked');
      setNotice(replacementPartId ? replacementPlan.rejectionReasons[replacementPartId] ?? '该备件不满足本病例要求。' : '请先从备件仓选择符合要求的更换件。');
      return;
    }
    const missingSafetyCheck = preRepairChecks.find(({ id }) => !completedPreRepairCheckIds.includes(id));
    if (missingSafetyCheck) {
      playGameSfx('blocked');
      setNotice(`继续维修前，请完成安全步骤：${missingSafetyCheck.label}`);
      return;
    }
    setResult(null);
    setRepaired(true);
    setPartRemoved(false);
    setSelected(rootCauses[0]);
    playGameSfx('repair');
    setNotice(gameCase.repair.confirmation);
    setPhase('retest');
  }

  function serviceIndividualRoot() {
    if (!currentServiceRoot || (gameCase.repair.workflow === 'hardware-bench' && !partRemoved)) return;
    const next = [...servicedRootIds, currentServiceRoot];
    setServicedRootIds(next);
    setPartRemoved(false);
    const nextRoot = rootCauses.find(id => !next.includes(id));
    setSelected(nextRoot ?? currentServiceRoot);
    playGameSfx('repair');
    setNotice(`${componentNames[currentServiceRoot]} 已完成处置。${nextRoot ? `继续处理 ${componentNames[nextRoot]}。` : '两条故障链均已处理，可以开始复测。'}`);
  }

  function finishIndividualRepair() {
    if (currentServiceRoot || partRemoved) return;
    setResult(null);
    setRepaired(true);
    setSelected(rootCauses[0]);
    playGameSfx('repair');
    setNotice(gameCase.repair.confirmation);
    setPhase('retest');
  }

  function applySystemRepair() {
    const procedure = gameCase.maintenanceConsole;
    let actionConfirmation = '';
    if (procedure) {
      const action = procedure.actions.find((item) => item.id === maintenanceActionId);
      if (!action) {
        playGameSfx('blocked');
        setNotice('先结合维护台日志选择一项处置，再运行复测。');
        return;
      }
      if (!action.correct) {
        playGameSfx('blocked');
        setWrongGuesses((count) => count + 1);
        setNotice(action.feedback);
        return;
      }
      actionConfirmation = action.feedback;
    }
    setResult(null);
    setRepaired(true);
    setPartRemoved(false);
    setSelected(rootCauses[0]);
    playGameSfx('repair');
    setNotice(actionConfirmation ? `${actionConfirmation} ${gameCase.repair.confirmation}` : gameCase.repair.confirmation);
    setPhase('retest');
  }

  function runRetest() {
    if (!clinicRuntime) {
      setNotice('门诊规则仍在载入，请稍后重试。');
      return;
    }
    const repairedState = clinicRuntime.createClinicSimulation(gameCase, true, installedPart?.id);
    setResult(repairedState);

    const performancePassed = isBootCase
      ? repairedState.metrics.bootStatus === '就绪'
      : repairedState.metrics.fps >= gameCase.targetFps && repairedState.metrics.networkServerReachable !== false;
    const batteryRuntimePassed = gameCase.targetBatteryRuntimeMinutes === undefined ||
      (repairedState.metrics.batteryRuntimeMinutes ?? 0) >= gameCase.targetBatteryRuntimeMinutes;
    const networkLatencyPassed = gameCase.targetNetworkLatencyMs === undefined || repairedState.metrics.networkLatencyMs <= gameCase.targetNetworkLatencyMs;
    const packetLossPassed = gameCase.targetPacketLossPercent === undefined || repairedState.metrics.packetLossPercent <= gameCase.targetPacketLossPercent;
    const networkTargetsPassed = networkLatencyPassed && packetLossPassed;
    const retestPassed = repairedState.activeSignals.length === 0 && !repairedState.metrics.writeFailure && performancePassed && batteryRuntimePassed && networkTargetsPassed;
    if (!retestPassed) {
      playGameSfx('blocked');
      setResult(null);
      setRepaired(false);
      setPartRemoved(Boolean(replacementPlan));
      if (replacementPlan) setReplacementPartId('');
      setPhase('repair');
      setNotice(isBootCase
        ? `启动链复测未通过（${repairedState.metrics.bootStatus}），检查处置后重试。`
        : !batteryRuntimePassed
          ? `移动续航复测只有 ${repairedState.metrics.batteryRuntimeMinutes ?? 0} 分钟，未达到 ${gameCase.targetBatteryRuntimeMinutes} 分钟目标。`
        : !networkTargetsPassed
          ? `网络复测延迟 ${repairedState.metrics.networkLatencyMs} ms、丢包 ${repairedState.metrics.packetLossPercent}%；目标为延迟 ≤${gameCase.targetNetworkLatencyMs ?? '—'} ms、丢包 ≤${gameCase.targetPacketLossPercent ?? '—'}%。继续检查驱动、链路与策略。`
          : repairedState.metrics.networkServerReachable === false
            ? repairedState.metrics.networkPolicyAllowsGameService === false
              ? '网络复测仍被操作系统安全策略拦截；只修正已确认的游戏服务规则，并保持防火墙开启。'
              : (repairedState.metrics.dnsResolutionMs ?? 0) > 25
                ? `网络复测仍无法解析游戏服务器域名（DNS ${repairedState.metrics.dnsResolutionMs ?? '—'} ms）；核对解析器配置后再试。`
                : `游戏服务器仍不可达：延迟 ${repairedState.metrics.networkLatencyMs} ms、丢包 ${repairedState.metrics.packetLossPercent}%。`
            : `复测只有 ${repairedState.metrics.fps} FPS，未达到 ${gameCase.targetFps} FPS 目标。继续检修后再试。`);
      return;
    }

    const clinicRecord = clinicRuntime.createClinicCaseRecord({
      gameCase,
      ...(currentClinicContentVersion ? { contentVersion: currentClinicContentVersion } : {}),
      parts: visibleComponents.map((id) => {
        const condition = gameCase.componentConditions[id] ?? 'normal';
        const beforeReading = clinicRuntime.readClinicPart(gameCase, id, initialCaseState).initial;
        const afterReading = clinicRuntime.readClinicPart(gameCase, id, repairedState, installedPart?.id).repaired;
        const fallbackExplanation = condition === 'root'
          ? '该部件处于本案故障链上游，处置后通过固定工况复测验证。'
          : condition === 'complication'
            ? '该部件受到上游病根影响，应随病根修复后恢复。'
            : '该部件作为正常对照，用于排除相似症状。';
        return {
          id,
          condition,
          role: gameCase.partReadings[id]?.role ?? componentNames[id],
          beforeReading,
          afterReading,
          explanation: gameCase.rootCauseExplanations?.[id] ?? gameCase.partReadings[id]?.causeExplanation ?? fallbackExplanation,
        };
      }),
      before: initialCaseState.metrics,
      after: repairedState.metrics,
      score,
      wrongGuesses,
      ...(installedPart ? { installedPart: { id: installedPart.id, name: installedPart.name, summary: installedPart.summary } } : {}),
    });

    setNotice('复测完成。同一病例、同一 seed，结果可重复。');
    playGameSfx('victory');
    setPhase('complete');
    setClinicCheckpointRestored(false);

    updateProgress((current) => {
      const previousBest = current.bestScores[gameCase.id] ?? 0;
      const completionCount = current.completionCounts[gameCase.id] ?? 0;
      const completedCaseIds = current.completedCaseIds.includes(gameCase.id)
        ? current.completedCaseIds
        : [...current.completedCaseIds, gameCase.id];
      return {
        ...current,
        lastCaseId: gameCase.id,
        completedCaseIds,
        completedChapterIds: getCompletedChapterIds(current.completedLessonIds, completedCaseIds),
        bestScores: {
          ...current.bestScores,
          [gameCase.id]: Math.max(previousBest, score),
        },
        completionCounts: {
          ...current.completionCounts,
          [gameCase.id]: completionCount + 1,
        },
        clinicCaseRecords: [...current.clinicCaseRecords, clinicRecord].slice(-MAX_CLINIC_RECORDS),
        clinicCheckpoint: null,
      };
    });
  }

  const saveStatusLabel: Record<typeof saveStatus, string> = {
    loading: '读取存档',
    ready: '本机存档就绪',
    saving: '正在保存',
    saved: '本机已保存',
    error: '存档不可用',
    recovery: '存档待确认',
  };

  function downloadSaveRecovery() {
    if (!saveRecovery) return;
    const seen = new WeakSet<object>();
    const content = JSON.stringify({
      format: 'pc-world-save-recovery-v1',
      detectedAt: saveRecovery.detectedAt,
      recoveredSections: saveRecovery.recoveredSections,
      damagedSections: saveRecovery.damagedSections ?? [],
      originalSnapshot: saveRecovery.snapshot,
    }, (_key, value: unknown) => {
      if (typeof value === 'bigint') return value.toString();
      if (value && typeof value === 'object') {
        if (seen.has(value)) return '[Circular reference]';
        seen.add(value);
      }
      return value;
    }, 2);
    const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `pc-world-save-recovery-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setRecoveryExported(true);
    setRecoveryActionError('');
  }

  function downloadCurrentProgress() {
    const blob = new Blob([JSON.stringify(progress)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'pc-world-progress-backup.json';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function replayClinicRecord(record: ClinicCaseRecord) {
    if (phase !== 'complete' || clinicRecordReplayId || !record.contentVersion) return;
    setClinicRecordReplayId(record.id);
    setClinicRecordReplayError('');
    setClinicRecordReplayErrorId(null);
    try {
      const { fetchClinicCaseAtVersion } = await import('./content/clinic-case-catalog');
      const loaded = await fetchClinicCaseAtVersion(record.caseId, record.contentVersion);
      if (!loaded || loaded.gameCase.id !== record.caseId) {
        throw new Error(`无法读取 ${record.caseId} 的内容版本 ${record.contentVersion}；当前结案档案保持不变。`);
      }
      const historicalCase = loaded.gameCase;
      await ensureClinicContent();
      setClinicCaseLoadError('');
      setClinicCaseData(historicalCase);
      setClinicCaseContentVersion(loaded.contentVersion);
      setClinicCaseDataReady(true);
      clinicCaseSelectionChanged.current = true;
      setCurrentCaseId(historicalCase.id);
      clearAttempt(historicalCase);
      setClinicCaseSnapshot(historicalCase);
      setNotice(`已按 ${loaded.contentVersion} 重开原始病例；重新检查证据并完成维修。`);
      setActiveMode('clinic');
      setShowMoreModes(false);
      updateProgress((current) => ({ ...current, lastCaseId: historicalCase.id, clinicCheckpoint: null }));
    } catch (error) {
      setClinicRecordReplayError(error instanceof Error ? error.message : '原版本病例载入失败；当前结案档案保持不变。');
      setClinicRecordReplayErrorId(record.id);
    } finally {
      setClinicRecordReplayId(null);
    }
  }

  async function retryClinicLoading() {
    if (!clinicRuntime) {
      await ensureClinicContent();
      return;
    }
    setClinicCaseLoadError('');
    setIsClinicCaseTransitionLoading(true);
    try {
      const loadedCase = await loadClinicCase(currentCaseId);
      setClinicCaseData(loadedCase.gameCase);
      setClinicCaseContentVersion(loadedCase.contentVersion);
      setClinicCaseDataReady(true);
      setSelected(getRootCauses(loadedCase.gameCase)[0]);
    } catch (error) {
      setClinicCaseLoadError(error instanceof Error ? error.message : '病例档案载入失败');
    } finally {
      setIsClinicCaseTransitionLoading(false);
    }
  }

  return (
    <main className={'app-shell' + (activeMode === 'adventure' ? ' app-shell-adventure' : '')}>
      {!saveReady && saveStatus === 'error' && <div className="save-load-recovery" role="alert">
        <section><span>本机存档</span><h1>暂时无法读取进度</h1><p>为保护已有存档，游戏操作已暂停。请检查浏览器存储权限后重试。</p>
          <button type="button" onClick={retryLoad}>重试读取存档</button></section>
      </div>}
      {saveReady && saveStatus === 'error' && !saveRecovery && <div className="save-write-warning" role="alert">
        <span>本机进度尚未保存，请重试或下载当前副本。</span>
        <button type="button" onClick={retrySave}>重试保存</button>
        <button type="button" onClick={downloadCurrentProgress}>下载副本</button>
      </div>}
      <header className="topbar">
        <div className="brand-lockup">
          <div className="brand-mark" aria-hidden="true"><span /><span /><span /></div>
          <div>
            <div className="brand-name">PC WORLD</div>
            <div className="brand-caption">HARDWARE ADVENTURE</div>
          </div>
        </div>

        <div className="topbar-center">
          <span className="live-dot" />
          {activeMode === 'clinic' ? (
            <>
              <span>门诊支线</span>
              <span className="topbar-divider">/</span>
              <strong>CASE {gameCase.id.slice(-3)}</strong>
              <span className="topbar-divider">/</span>
              <span>{caseIndex + 1} / {campaignCases.length}</span>
            </>
          ) : activeMode === 'builder' ? (
            <><span>整机挑战</span><span className="topbar-divider">/</span><strong>BUILD ARENA</strong></>
          ) : activeMode === 'arena' ? (
            <><span>性能擂台</span><span className="topbar-divider">/</span><strong>ARENA</strong></>
          ) : activeMode === 'adventure' ? (
            <><span>冒险世界</span><span className="topbar-divider">/</span><strong>WORLD MAP</strong></>
          ) : activeMode === 'lab' ? (
            <><span>自由实验室</span><span className="topbar-divider">/</span><strong>SIM LAB</strong></>
          ) : activeMode === 'tower-defense' ? (
            <><span>硬件防线</span><span className="topbar-divider">/</span><strong>TOWER DEFENSE</strong></>
          ) : activeMode === 'boot-escape' ? (
            <><span>启动密室</span><span className="topbar-divider">/</span><strong>BOOT CHAIN</strong></>
          ) : activeMode === 'multiplayer' ? (
            <><span>真人竞技房间</span><span className="topbar-divider">/</span><strong>LIVE MATCH</strong></>
          ) : (
            <><span>硬件图鉴</span><span className="topbar-divider">/</span><strong>FIELD GUIDE</strong></>
          )}
        </div>

        <div className="topbar-actions">
          <button
            className="render-quality-button audio-toggle-button"
            onClick={() => {
              const enabled = !soundEnabled;
              setSoundEnabled(enabled);
              setGameSoundEnabled(enabled);
              if (enabled) playGameSfx('ui');
            }}
            title={soundEnabled ? '关闭游戏音效' : '开启游戏音效'}
            aria-label={soundEnabled ? '关闭游戏音效' : '开启游戏音效'}
            aria-pressed={soundEnabled}
          ><span aria-hidden="true">{soundEnabled ? '♫' : '♪̸'}</span><span className="render-quality-copy">音效 · {soundEnabled ? '开' : '关'}</span></button>
          <div className="audio-volume-setting" ref={soundVolumeWrapRef}>
            <button ref={soundVolumeToggleRef} type="button" className="render-quality-button audio-volume-toggle" aria-expanded={showSoundVolume} aria-controls="game-sound-volume" onClick={() => setShowSoundVolume(open => !open)} aria-label="调整游戏音量">
              <span aria-hidden="true">◖</span><span className="render-quality-copy">音量</span>
            </button>
            <div className="audio-volume-popover" id="game-sound-volume" hidden={!showSoundVolume}>
              <label htmlFor="game-sound-volume-range">游戏音量 <output>{soundVolume}%</output></label>
              <input id="game-sound-volume-range" type="range" min="0" max="100" step="5" value={soundVolume} aria-label="游戏音量" aria-valuetext={`${soundVolume}%`} onChange={event => {
                const volume = Number(event.currentTarget.value);
                setSoundVolume(volume);
                setGameSoundVolume(volume);
              }} />
              <small>静音开关不会重置此音量</small>
              <button type="button" className="audio-volume-preview" disabled={!soundEnabled} onClick={() => playGameSfx('victory')}>试听音效</button>
              {!soundEnabled && <small role="status">请先开启音效，再试听。</small>}
            </div>
          </div>
          <button
            className="render-quality-button"
            onClick={() => setRenderQualityPreference(nextRenderQuality(renderQuality))}
            title={`当前画质：${renderQualityText}。自动模式会根据连续帧率降低渲染负载；点击可切换自动、性能、均衡和精细。`}
            aria-label={`当前画质：${renderQualityText}，点击切换`}
            disabled={!saveReady}
          ><span aria-hidden="true">◒</span><span className="render-quality-copy">画质 · {renderQualityText}</span></button>
          <span className="mode-pill"><span className="mode-icon">◈</span> {activeMode === 'multiplayer' ? '在线对战' : '单机冒险'}</span>
          <button className="account-open-button" onClick={openAccountPanel} title="登录账号并同步云存档" disabled={!saveReady}>
            <span aria-hidden="true">◉</span> 账号 / 云存档
          </button>
          <button className="guide-button" onClick={() => setShowGuide(true)} title="打开新手指南" disabled={!saveReady}>
            <span aria-hidden="true">?</span> 新手指南
          </button>
          {activeMode === 'clinic' && (
            <button
              className="icon-button"
              onClick={() => clearAttempt()}
              title="重新开始当前病例"
              aria-label="重新开始当前病例"
              disabled={!saveReady}
            >
              ↻
            </button>
          )}
        </div>
      </header>

      <nav ref={modeNavRef} className={'game-mode-nav' + (activeMode === 'adventure' ? ' game-mode-nav-hud' : '')} aria-label="游戏模式">
        <button className={activeMode === 'adventure' ? 'game-mode-active' : ''} onClick={() => chooseNavMode('adventure')} aria-current={activeMode === 'adventure' ? 'page' : undefined} aria-label="冒险世界" title="探索硬件群岛，夺回战区" disabled={!saveReady}>
          <span className="game-mode-index">01</span><span className="game-mode-label">冒险世界</span> {progress.completedWorldMissionIds.length === 13 ? '✓' : ''}
        </button>
        <button className={activeMode === 'builder' ? 'game-mode-active' : ''} onClick={() => chooseNavMode('builder')} aria-current={activeMode === 'builder' ? 'page' : undefined} aria-label="整机挑战" title="组装兼容配置，解决性能约束" disabled={!saveReady}>
          <span className="game-mode-index">02</span><span className="game-mode-label">整机挑战</span> {progress.builderCompletedChallengeIds.includes('BUILD-CREATOR-002') ? '✓' : ''}
        </button>
        <button className={activeMode === 'arena' ? 'game-mode-active' : ''} onClick={() => chooseNavMode('arena')} aria-current={activeMode === 'arena' ? 'page' : undefined} aria-label="性能擂台" title="同一工况较量，刷新个人纪录" disabled={!saveReady}>
          <span className="game-mode-index">03</span><span className="game-mode-label">性能擂台</span>
        </button>
        <button className={activeMode === 'tower-defense' ? 'game-mode-active' : ''} onClick={() => chooseNavMode('tower-defense')} aria-current={activeMode === 'tower-defense' ? 'page' : undefined} aria-label="硬件防线" title="布置硬件防御，守住多波压力" disabled={!saveReady}>
          <span className="game-mode-index">04</span><span className="game-mode-label">硬件防线</span> {progress.towerDefenseWins > 0 ? '✓' : ''}
        </button>
        <div className="game-mode-more">
          <button
            type="button"
            className={'game-mode-more-toggle' + (activeSecondaryLabel ? ' game-mode-more-selected' : '') + (showMoreModes ? ' game-mode-active' : '')}
            onClick={() => setShowMoreModes((open) => !open)}
            aria-haspopup="true"
            aria-expanded={showMoreModes}
            aria-controls="game-mode-overflow"
            aria-label={activeSecondaryLabel ? `更多玩法，当前${activeSecondaryLabel}` : '展开更多玩法'}
            title={activeSecondaryLabel ? `打开更多玩法；当前：${activeSecondaryLabel}` : '启动密室、真人竞技、实验室、门诊与硬件图鉴'}
            disabled={!saveReady}
          >
            <span className="game-mode-more-icon" aria-hidden="true">{showMoreModes ? '−' : '＋'}</span>
            <span className="game-mode-more-copy">{activeSecondaryLabel ? `更多 · ${activeSecondaryLabel}` : '更多玩法'}</span>
            <span className="game-mode-more-caret" aria-hidden="true">{showMoreModes ? '⌄' : '⌃'}</span>
          </button>
          {showMoreModes && (
            <div id="game-mode-overflow" className="game-mode-more-panel" role="group" aria-label="更多游戏模式">
              <span className="game-mode-more-heading">其他战区与玩法</span>
              <button className={activeMode === 'boot-escape' ? 'game-mode-active' : ''} onClick={() => chooseNavMode('boot-escape')} aria-current={activeMode === 'boot-escape' ? 'page' : undefined} disabled={!saveReady}>
                <span className="game-mode-index">05</span><span className="game-mode-label">启动密室</span> {progress.bootEscapeCompletions > 0 ? '✓' : ''}
              </button>
              <button className={activeMode === 'multiplayer' ? 'game-mode-active' : ''} onClick={() => chooseNavMode('multiplayer')} aria-current={activeMode === 'multiplayer' ? 'page' : undefined} disabled={!saveReady}>
                <span className="game-mode-index">06</span><span className="game-mode-label">真人竞技</span>
              </button>
              <button className={activeMode === 'lab' ? 'game-mode-active' : ''} onClick={() => chooseNavMode('lab')} aria-current={activeMode === 'lab' ? 'page' : undefined} disabled={!saveReady}>
                <span className="game-mode-index">07</span><span className="game-mode-label">自由实验室</span>
              </button>
              <button className={activeMode === 'clinic' ? 'game-mode-active' : ''} onClick={() => chooseNavMode('clinic')} aria-current={activeMode === 'clinic' ? 'page' : undefined} title={clinicUnlocked ? '打开电脑门诊' : '完成前置战役后解锁电脑门诊'} disabled={!saveReady || !clinicUnlocked}>
                <span className="game-mode-index">08</span><span className="game-mode-label">电脑门诊</span>
              </button>
              <button className={activeMode === 'academy' ? 'game-mode-active' : ''} onClick={() => chooseNavMode('academy')} aria-current={activeMode === 'academy' ? 'page' : undefined} disabled={!saveReady}>
                <span className="game-mode-index">09</span><span className="game-mode-label">硬件图鉴</span> {progress.completedLessonIds.length === lessons.length ? '✓' : ''}
              </button>
              <button type="button" onClick={() => { setShowMoreModes(false); setShowReplayLibrary(true); }} disabled={!saveReady}>
                <span className="game-mode-index">↺</span><span className="game-mode-label">回放档案库</span> {Object.values(progress.replayLibrary).filter(Boolean).length}/4 · {onlineReplays.length} 线上
              </button>
            </div>
          )}
        </div>
        <div className="game-mode-progress">{progress.completedWorldMissionIds.length}/13 区域已突破 · {progress.towerDefenseWins} 次防线胜利 · {progress.bootEscapeCompletions} 次密室通关 · {progress.builderCompletedChallengeIds.includes('BUILD-CREATOR-002') ? '终局挑战已通过' : '终局挑战未完成'}</div>
      </nav>

      {activeMode === 'adventure' && relatedModeLoadFailure && (
        <div className="related-mode-load-error" role="alert" aria-live="assertive">
          <p>关联门诊暂时无法打开。你仍在冒险世界，进度未更改；可以重试，或再次点击战区的门诊入口。</p>
          <div className="related-mode-load-error-actions">
            <button type="button" className="mode-return-button" onClick={() => void openRelatedMode(relatedModeLoadFailure)}>重试打开门诊</button>
            <button type="button" className="mode-return-button" onClick={() => setRelatedModeLoadFailure(null)}>关闭提示</button>
          </div>
        </div>
      )}
      {activeMode === 'adventure' && relatedModeLoading && (
        <div className="related-mode-load-pending" role="status" aria-live="polite">
          <span>正在读取关联门诊病例。载入期间尚未切换模式或修改病例进度。</span>
          <button type="button" className="mode-return-button" onClick={cancelRelatedModeLoad}>取消并留在冒险世界</button>
        </div>
      )}

      {(['clinic', 'builder', 'lab', 'arena', 'tower-defense', 'boot-escape'] as AppMode[]).includes(activeMode) && (
        <div className="mode-return-row">
          <button type="button" className="mode-return-button" onClick={() => chooseNavMode('adventure')}>
            <span aria-hidden="true">←</span> 返回冒险世界
          </button>
        </div>
      )}

      <GameLoadBoundary key={activeMode} mode={activeMode} canReload={saveStatus !== 'saving'} onReturn={() => chooseNavMode(activeMode === 'adventure' ? 'builder' : 'adventure')} returnLabel={activeMode === 'adventure' ? '进入整机挑战' : '返回冒险世界'}>
      {!saveReady ? (
        <div className="learning-loading" role="status" aria-live="polite">{saveStatus === 'error' ? '等待本机存档恢复…' : '正在读取本机进度…'}</div>
      ) : activeMode === 'academy' ? (
        saveReady ? (
          <Suspense fallback={<div className="learning-loading">正在载入硬件图鉴…</div>}>
          <LearningPath
            completedLessonIds={progress.completedLessonIds}
            completedCaseIds={progress.completedCaseIds}
            onCompleteLesson={(lessonId) => updateProgress((current) => {
              const completedLessonIds = current.completedLessonIds.includes(lessonId)
                ? current.completedLessonIds
                : [...current.completedLessonIds, lessonId];
              return {
                ...current,
                completedLessonIds,
                completedChapterIds: getCompletedChapterIds(completedLessonIds, current.completedCaseIds),
              };
            })}
            onStartCase={startCampaignCase}
            onOpenBuilder={() => chooseNavMode('builder')}
          />
          </Suspense>
        ) : <div className="learning-loading">正在读取战役存档…</div>
      ) : activeMode === 'clinic' ? (!clinicRuntime || !clinicCaseDetailReady) ? (
      clinicRuntimeError || clinicCaseLoadError
        ? <div className="learning-loading" role="alert"><span>电脑门诊载入失败：{clinicRuntimeError || clinicCaseLoadError}</span><button className="secondary-button" onClick={() => void retryClinicLoading()}>重试载入</button></div>
        : <ModeLoadingSkeleton mode="clinic" canReload={saveStatus !== 'saving'} onReturn={() => chooseNavMode('adventure')} />
      ) : (
      <div
        className="workspace"
        data-clinic-progress-hydrated={clinicProgressHydrated}
        data-clinic-checkpoint-present={Boolean(progress.clinicCheckpoint)}
        data-clinic-checkpoint-candidate={Boolean(clinicCheckpointDraft)}
        data-clinic-content-version={currentClinicContentVersion ?? 'unversioned'}
      >
        <aside className="case-panel">
          {clinicCheckpointRestored && <div className="clinic-save-status" role="status">已恢复未结案病例 · {phaseLabels[phase]} · 误判 {wrongGuesses} 次</div>}
          <div className="eyebrow"><span className="eyebrow-line" /> CURRENT CASE</div>
          <div className="case-id">病例编号 <span>{gameCase.id}</span></div>
          <div className={'clinic-domain-badge clinic-domain-' + getRepairDomain(gameCase)}>{repairDomainLabel(getRepairDomain(gameCase))}</div>
          <h1>{gameCase.headline[0]}<br />{gameCase.headline[1]}</h1>
          <p className="case-summary">{gameCase.description}</p>
          <Suspense fallback={null}><DiagnosticLab /></Suspense>

          <div className="case-picker">
            <div className="case-picker-heading">
              <label htmlFor="case-picker">练习病例</label>
              <span>已完成 {completedCount} / {campaignCases.length}</span>
            </div>
            <div className="clinic-domain-filters" role="group" aria-label="按维修方向筛选病例">
              {repairDomainOptions.map((option) => {
                const count = option.id === 'all' ? campaignCases.length : campaignCases.filter((item) => getRepairDomain(item) === option.id).length;
                return <button
                  type="button"
                  key={option.id}
                  className={clinicDomainFilter === option.id ? 'clinic-domain-filter active' : 'clinic-domain-filter'}
                  aria-pressed={clinicDomainFilter === option.id}
                  title={option.description}
                  onClick={() => setClinicDomainFilter(option.id)}
                >{option.shortLabel}<span>{count}</span></button>;
              })}
            </div>
            <select
              id="case-picker"
              value={currentCaseId}
              onChange={(event) => switchCase(event.target.value)}
              disabled={!canSwitchCase}
            >
              {clinicPickerCases.map((item) => (
                <option
                  key={item.id}
                  value={item.id}
                  disabled={!isCaseUnlocked(item.id, progress.completedLessonIds, progress.completedCaseIds)}
                >
                  {item.id} · {item.name} · {repairDomainLabel(getRepairDomain(item))}{progress.completedCaseIds.includes(item.id) ? ' ✓' : !isCaseUnlocked(item.id, progress.completedLessonIds, progress.completedCaseIds) ? ' · 未解锁' : ''}
                </option>
              ))}
            </select>
            {!canSwitchCase && <small>完成或重新开始当前病例后可以切换</small>}
            {canSwitchCase && !clinicUnlocked && <small>先完成当前章节课程，开启第一个诊断病例</small>}
            {bestScore !== undefined && (
              <small className="case-best-score">本案最佳评分 {bestScore}</small>
            )}
          </div>

          {phase !== 'complete' && clinicCaseRecords.length > 0 && (
            <Suspense fallback={<div className="learning-loading">正在载入历史档案…</div>}>
              <details className="clinic-record-history">
                <summary>本案历史复盘 · {clinicCaseRecords.length} 局</summary>
                <div className="clinic-record-history-list">
                  {clinicCaseRecords.map((record) => <ClinicCaseRecordView key={record.id} record={record} compact />)}
                </div>
              </details>
            </Suspense>
          )}

          <div className="symptom-card">
            <div className="symptom-icon">!</div>
            <div><span className="card-kicker">用户主诉</span><strong>{gameCase.symptom}</strong></div>
          </div>

          {gameCase.maintenanceConsole && (
            <section className="maintenance-evidence" aria-label="虚拟系统维护台日志">
              <div className="maintenance-evidence-heading"><span className="maintenance-live-dot" />
                <div><span className="card-kicker">SYSTEM EVENT LOG</span><strong>{gameCase.maintenanceConsole.station}</strong></div>
              </div>
              <ul>{gameCase.maintenanceConsole.evidence.map((entry, index) => <li key={`${index}-${entry}`}>{entry}</li>)}</ul>
            </section>
          )}

          {initialCaseState.processWaitGraph && (
            <ProcessWaitGraph
              deadlocked={metrics.processDeadlockDetected}
              blockedProcessCount={metrics.blockedProcessCount}
              cycleLength={metrics.deadlockCycleLength}
            />
          )}
          {initialCaseState.processScheduler && (
            <ProcessSchedulerQueue
              starved={metrics.processStarvationDetected}
              foregroundSharePercent={metrics.processForegroundCpuSharePercent}
              queueDelayMs={metrics.processSchedulerQueueDelayMs}
            />
          )}

          <div className="section-label">
            <span>实时读数</span>
            <span className="reading-live"><i /> SIM LIVE</span>
          </div>

          <div className="metric-grid">
            <div className="metric-card metric-fps">
              <span>{isBootCase ? 'SYSTEM POST' : initialCaseState.networkStack ? 'GAME SERVER' : isDisplayCase ? 'GPU RENDER' : 'FRAME RATE'}</span>
              <strong>{isBootCase ? metrics.bootStatus : initialCaseState.networkStack ? (metrics.networkServerReachable ? '已连接' : metrics.networkPolicyAllowsGameService === false ? '策略拦截' : (metrics.dnsResolutionMs ?? 0) > 25 ? '域名不可达' : metrics.networkLatencyMs >= 120 || metrics.packetLossPercent >= 20 ? '链路拥塞' : '服务器不可达') : metrics.writeFailure ? '写入失败' : isDisplayCase ? metrics.gpuRenderFps ?? metrics.fps : metrics.fps}{!isBootCase && !initialCaseState.networkStack && !metrics.writeFailure && <small> FPS</small>}</strong>
              <div className="metric-foot">
                <span className={phase === 'complete' ? 'good-text' : 'bad-text'}>
                  {isBootCase ? (phase === 'complete' ? '启动自检完成' : '系统未启动') : initialCaseState.networkStack ? (phase === 'complete' ? `延迟 ${metrics.networkLatencyMs} ms · 丢包 ${metrics.packetLossPercent}% · 复测通过` : phase === 'retest' ? '等待网络服务复测' : metrics.networkPolicyAllowsGameService === false ? '防火墙规则拦截' : (metrics.dnsResolutionMs ?? 0) > 25 ? 'DNS 域名不可达' : metrics.networkLatencyMs >= 120 || metrics.packetLossPercent >= 20 ? '网络链路拥塞' : '等待网络复测') : isDisplayCase ? `有效显示帧率 ${metrics.fps} FPS · 输出 ${metrics.displayRefreshHz ?? 0} Hz` : phase === 'complete' ? '复测稳定' : phase === 'retest' ? '等待复测' : '低于目标'}
                </span>
                <span>{isBootCase ? '目标 POST 通过' : gameCase.targetNetworkLatencyMs !== undefined || gameCase.targetPacketLossPercent !== undefined ? `目标 ≤${gameCase.targetNetworkLatencyMs ?? '—'} ms · ≤${gameCase.targetPacketLossPercent ?? '—'}%` : initialCaseState.networkStack ? '目标 域名可解析' : `目标 ${gameCase.targetFps}`}</span>
              </div>
            </div>
            {isDisplayCase && <div className="metric-card">
              <span>PANEL OUTPUT</span>
              <strong>{metrics.displayRefreshHz ?? 0}<small> Hz</small></strong>
              <div className="metric-foot"><span>{phase === 'complete' ? '面板模式已恢复' : 'GPU 渲染与面板输出分开判断'}</span></div>
            </div>}
            <div className="metric-card">
              <span>CPU LOAD</span>
              <strong>{metrics.cpuUtilization}<small>%</small></strong>
              <div className="meter"><i style={{ width: metrics.cpuUtilization + '%' }} /></div>
            </div>
            <div className="metric-card">
              <span>CPU TEMP</span>
              <strong className={metrics.cpuTemperature > 90 ? 'hot-value' : 'good-value'}>
                {metrics.cpuTemperature}<small>°C</small>
              </strong>
              <div className="meter">
                <i
                  style={{ width: Math.min(metrics.cpuTemperature, 100) + '%' }}
                  className={metrics.cpuTemperature > 90 ? 'meter-hot' : 'meter-good'}
                />
              </div>
            </div>
            <div className="metric-card">
              <span>GPU LOAD</span>
              <strong>{metrics.gpuUtilization}<small>%</small></strong>
              <div className="meter"><i style={{ width: metrics.gpuUtilization + '%' }} /></div>
            </div>
            {metrics.gpuVrmTemperatureC !== undefined && <div className="metric-card">
              <span>GPU VRM · BOARD POWER</span>
              <strong className={(metrics.gpuVrmPowerLimitPercent ?? 0) > 0 ? 'hot-value' : 'good-value'}>
                {metrics.gpuVrmTemperatureC}<small>°C</small>
              </strong>
              <div className="metric-foot">
                <span className={(metrics.gpuVrmPowerLimitPercent ?? 0) > 0 ? 'bad-text' : 'good-text'}>
                  {(metrics.gpuVrmPowerLimitPercent ?? 0) > 0 ? `供电保护限幅 ${metrics.gpuVrmPowerLimitPercent}%` : '供电保护正常'}
                </span>
                <span>热传递 {metrics.gpuVrmCoolingEfficiencyPercent ?? 100}%</span>
              </div>
              <div className="meter"><i className={metrics.gpuVrmTemperatureC > 100 ? 'meter-hot' : 'meter-good'} style={{ width: Math.min(metrics.gpuVrmTemperatureC / 1.2, 100) + '%' }} /></div>
            </div>}
            {metrics.memoryUtilization !== undefined && (
              <div className="metric-card">
                <span>MEMORY LOAD</span>
                <strong className={metrics.memoryUtilization >= 90 ? 'hot-value' : 'good-value'}>{metrics.memoryUtilization}<small>%</small></strong>
                <div className="meter"><i className={metrics.memoryUtilization >= 90 ? 'meter-hot' : 'meter-good'} style={{ width: metrics.memoryUtilization + '%' }} /></div>
              </div>
            )}
            {metrics.storageActivity !== undefined && (
              <div className="metric-card">
                <span>DISK ACTIVITY</span>
                <strong className={metrics.storageActivity >= 90 ? 'hot-value' : 'good-value'}>{metrics.storageActivity}<small>%</small></strong>
                <div className="meter"><i className={metrics.storageActivity >= 90 ? 'meter-hot' : 'meter-good'} style={{ width: metrics.storageActivity + '%' }} /></div>
              </div>
            )}
            {metrics.storageControllerTemperatureC !== undefined && (
              <div className="metric-card">
                <span>SSD CONTROLLER</span>
                <strong className={metrics.storageControllerTemperatureC >= 75 ? 'hot-value' : 'good-value'}>{metrics.storageControllerTemperatureC}<small>°C</small></strong>
                <div className="meter"><i className={metrics.storageControllerTemperatureC >= 75 ? 'meter-hot' : 'meter-good'} style={{ width: Math.min(100, metrics.storageControllerTemperatureC) + '%' }} /></div>
              </div>
            )}
            {metrics.storageThermalThrottlePercent !== undefined && (
              <div className="metric-card">
                <span>SSD THERMAL THROTTLE</span>
                <strong className={metrics.storageThermalThrottlePercent > 0 ? 'hot-value' : 'good-value'}>{metrics.storageThermalThrottlePercent}<small>%</small></strong>
                <div className="meter"><i className={metrics.storageThermalThrottlePercent > 0 ? 'meter-hot' : 'meter-good'} style={{ width: Math.max(metrics.storageThermalThrottlePercent, 4) + '%' }} /></div>
              </div>
            )}
            {metrics.gpuPowerLimit !== undefined && (
              <div className="metric-card">
                <span>GPU POWER LIMIT</span>
                <strong className={metrics.gpuPowerLimit > 0 ? 'hot-value' : 'good-value'}>{metrics.gpuPowerLimit}<small>%</small></strong>
                <div className="meter"><i className={metrics.gpuPowerLimit > 0 ? 'meter-hot' : 'meter-good'} style={{ width: Math.max(metrics.gpuPowerLimit, 4) + '%' }} /></div>
              </div>
            )}
            <div className="metric-card">
              <span>CPU THROTTLE</span>
              <strong className={metrics.cpuThrottle > 0 ? 'hot-value' : 'good-value'}>
                {metrics.cpuThrottle}<small>%</small>
              </strong>
              <div className="meter">
                <i
                  style={{ width: Math.max(metrics.cpuThrottle, 4) + '%' }}
                  className={metrics.cpuThrottle > 0 ? 'meter-hot' : 'meter-good'}
                />
              </div>
            </div>
          </div>

          <div className="section-label parts-heading"><span>部件检查</span><span>点击查看</span></div>
          <div className="part-list">
            {visibleComponents.map((id) => {
              const condition = gameCase.componentConditions[id] ?? 'normal';
              const showCausalStates = phase === 'repair' || phase === 'retest';
              const missing = phase === 'repair' && partRemoved && (individualClinicRepair ? id === currentServiceRoot : rootCauses.includes(id));
              const status = missing
                ? '已拆下 · 缺件占位'
                : individualClinicRepair && phase === 'repair' && servicedRootIds.includes(id) ? '已处理 · 等待复测'
                : phase === 'complete'
                ? condition === 'normal' ? '运行正常' : '已恢复'
                : phase === 'inspect' || phase === 'diagnose'
                  ? condition === 'normal' ? '读数正常' : '读数异常'
                  : showCausalStates ? causeLabels[condition] : gameCase.partReadings[id]?.status[partState] ?? '本案未检查';
              const indicatorClass =
                missing
                  ? 'indicator-alert'
                  : phase === 'complete' || condition === 'normal'
                  ? 'indicator-ok'
                  : showCausalStates && condition === 'root'
                    ? 'indicator-alert'
                    : 'indicator-warn';

              return (
                <button
                  key={id}
                  className={'part-row ' + (selected === id ? 'part-row-active' : '')}
                  onClick={() => inspectClinicPart(id)}
                >
                  <span className={'part-symbol part-symbol-' + id}>
                    {id === 'cooling' || id === 'wifiAntenna' ? '⌁' : id === 'fan' ? '✣' : id === 'cpu' || id === 'motherboard' ? '▦' : id === 'gpu' ? '▰' : id === 'memory' || id === 'battery' || id === 'cmosBattery' ? '▤' : id === 'networkDriver' ? '⌘' : id === 'networkCable' || id === 'displayCable' || id === 'displayPanelCable' || id === 'usbCable' || id === 'usbPdCable' || id === 'sataCable' || id === 'gpuPowerCable' || id === 'cpuPowerCable' || id === 'atxPowerCable' ? '↔' : id === 'storage' || id === 'storageLink' || id === 'storageHeatsink' ? '▱' : id === 'psu' || id === 'adapter' || id === 'dcJack' || id === 'usbPdController' ? 'ϟ' : '▣'}
                  </span>
                  <span className="part-copy">
                    <strong>{componentNames[id]}</strong>
                    <small>{status}</small>
                  </span>
                  <span className={'part-indicator ' + indicatorClass} />
                </button>
              );
            })}
          </div>

          <div className="progress-card">
            <div className="progress-top"><span>本局诊断进度</span><strong>{phase === 'complete' ? '100' : phase === 'inspect' ? '20' : phase === 'diagnose' ? '45' : phase === 'repair' ? '68' : '86'}%</strong></div>
            <div className="progress-track"><i style={{ width: (phase === 'complete' ? 100 : phase === 'inspect' ? 20 : phase === 'diagnose' ? 45 : phase === 'repair' ? 68 : 86) + '%' }} /></div>
            <div className="progress-caption">
              <span>{completedCount} 个病例已完成</span>
              <span>{saveStatusLabel[saveStatus]}</span>
            </div>
          </div>
        </aside>

        <section className="scene-panel">
          <div className="scene-toolbar">
            <div className="scene-location">
              <span className="location-glyph">⌖</span>
              <span>{gameCase.maintenanceConsole ? '隔离系统维护台' : '设备内部'}</span>
              <span className="location-chevron">/</span>
              <strong>{componentNames[selected]}</strong>
            </div>
            <div className="scene-tools">
              <span className="scene-scale">拖动旋转 · 滚轮缩放</span>
              <span className="scene-divider" />
              <div className="scene-camera-controls" role="group" aria-label="电脑 3D 视角控制">
                <button type="button" aria-label="缩小电脑视角" title="缩小视角" onClick={() => sceneControlHandle.current?.zoomOut()}>−</button>
                <button type="button" aria-label="放大电脑视角" title="放大视角" onClick={() => sceneControlHandle.current?.zoomIn()}>＋</button>
                <button type="button" aria-label="复位电脑视角" title="复位视角" onClick={() => sceneControlHandle.current?.reset()}>↺</button>
              </div>
              <button className="scene-reset" onClick={() => setSelected(rootCauses[0])} disabled={phase === 'inspect' || phase === 'diagnose'}>
                ⌕ <span>{isCombinedCase ? '定位病根组' : '定位病根'}</span>
              </button>
            </div>
          </div>

          <LaptopPowerRoute state={readingState} />

          <div className="scene-stage">
            <div className="scene-grid" />
            <div className="scene-vignette" />
            <div className="scene-orbit orbit-one" />
            <div className="scene-orbit orbit-two" />
            <div className="scene-caption scene-caption-top">
              <span className="caption-index">{caseIndex + 1 < 10 ? '0' + (caseIndex + 1) : caseIndex + 1}</span>
              <div><strong>{gameCase.maintenanceConsole ? 'SYSTEM / VIRTUAL MAINTENANCE' : gameCase.deviceFormFactor === 'laptop' ? 'LAPTOP / POWER LAB' : gameCase.deviceFormFactor === 'mini-pc' ? 'SFF / AIRFLOW LAB' : 'DESKTOP / INTERIOR'}</strong><small>虚拟电脑 · 游戏内模拟</small></div>
            </div>

            <div className="scene-object">
              <Suspense fallback={<div className="scene-loading">正在载入电脑场景…</div>}>
                <ComputerCanvas
                  selected={selected}
                  availableComponents={visibleComponents}
                  deviceFormFactor={gameCase.deviceFormFactor ?? 'desktop'}
                  powerMode={readingState.portablePower?.rulesVersion === 'laptop-power-v2' ? readingState.portablePower.mode : undefined}
                  powerRatio={metrics.portablePowerRatio}
                  repairedComponents={repaired && (phase === 'retest' || phase === 'complete') ? rootCauses : individualClinicRepair && phase === 'repair' ? servicedRootIds : []}
                  removedComponents={phase === 'repair' && partRemoved ? individualClinicRepair && currentServiceRoot ? [currentServiceRoot] : rootCauses : []}
                  installedPart={installedPart}
                  onSelect={inspectClinicPart}
                  controlHandle={sceneControlHandle}
                />
              </Suspense>
            </div>

            {installedPart && (
              <div className="scene-installed-part" role="status" aria-label={`已装入${installedPart.name}`}>
                <span>REPLACEMENT ONLINE · 已装回</span>
                <strong>{installedPart.name}</strong>
                <small>{installedPart.summary}</small>
              </div>
            )}

            {visibleComponents.map((id) => {
              const reading = phase === 'repair' && partRemoved && (individualClinicRepair ? id === currentServiceRoot : rootCauses.includes(id))
                ? '已拆下 · 缺件占位'
                :
                id === 'cpu' ? `${metrics.cpuTemperature}°C` :
                id === 'gpu' ? `${metrics.gpuUtilization}% 利用率 · 显存 ${metrics.vramUtilization}%` :
                id === 'memory' && metrics.memoryUtilization !== undefined ? `${metrics.memoryUtilization}% 使用` :
                id === 'storage' && metrics.storageActivity !== undefined ? `${metrics.storageActivity}% 活动 · 剩余 ${metrics.storageFreeSpaceGb} GB` :
                id === 'usbCable' && readingState.usbPeripheralDriver ? 'USB 3.2 链路稳定 · 重试 0.1%' :
                id === 'usbCable' ? `USB 外置 SSD ${metrics.usbStorageLinkMaxReadMbps ?? 0} MB/s · 队列 ${metrics.storageActivity}%` :
                id === 'usbPdCable' ? `PD 线缆额定 ${metrics.usbPdCableRatedPowerW ?? 0} W · 协商 ${metrics.usbPdNegotiatedPowerW ?? 0} W` :
                id === 'usbPdController' ? `PD 控制器协商 ${metrics.usbPdNegotiatedPowerW ?? 0} W · 主机输入 ${metrics.dcInputAvailablePowerW ?? 0} W` :
                id === 'sataCable' ? `SATA 链路 ${metrics.sataStorageLinkMaxReadMbps ?? 0} MB/s · 队列 ${metrics.storageActivity}%` :
                id === 'gpuPowerCable' ? `插头完整度 ${metrics.gpuPowerConnectorIntegrityPercent ?? 100}% · 显卡 ${metrics.gpuUtilization}% · ${metrics.fps} FPS` :
                id === 'cpuPowerCable' ? `EPS 接触完整度 ${metrics.cpuPowerConnectorIntegrityPercent ?? 100}% · CPU 占用 ${metrics.cpuUtilization}% · ${metrics.fps} FPS` :
                id === 'atxPowerCable' ? `24-pin 主供电 ${metrics.atxMainPowerIntegrityPercent ?? 100}% · POST ${metrics.bootStatus}` :
                id === 'gpuPcieSlot' ? `PCIe ${readingState.gpuPcieLink?.generation ?? 0} ×${readingState.gpuPcieLink?.laneCount ?? 0} · ${metrics.gpuPcieLinkCapacityGbps ?? 0} GB/s · ${metrics.fps} FPS` :
                id === 'dimmChannel' ? `通道 ${metrics.memoryChannelCount ?? 2} · ${metrics.memoryBandwidthCapacityGbps ?? 0}/${metrics.memoryBandwidthDemandGbps ?? 0} GB/s · ${metrics.fps} FPS` :
                id === 'radiatorFins' ? `鳍片换热 ${metrics.heatsinkEfficiencyPercent ?? 100}% · 风扇 ${metrics.fanRpm ?? 0} RPM · CPU ${metrics.cpuTemperature}°C · ${metrics.cpuThrottle}% 降频` :
                id === 'dustFilter' ? `机箱进风量 ${metrics.intakeAirflowEfficiencyPercent ?? 100}% · 风扇 ${metrics.fanRpm ?? 0} RPM · 鳍片 ${metrics.heatsinkEfficiencyPercent ?? 100}% · CPU ${metrics.cpuTemperature}°C` :
                id === 'heatPipe' ? `热管传热 ${metrics.heatPipeTransferEfficiencyPercent ?? 100}% · CPU ${metrics.cpuTemperature}°C · ${metrics.cpuThrottle}% 降频` :
                id === 'networkDriver' ? `驱动路径 ${metrics.networkDriverCapacityPercent ?? 100}% · ${metrics.networkLatencyMs} ms · 丢包 ${metrics.packetLossPercent}%` :
                id === 'driver' && metrics.chipsetDriverCpuLimitPercent !== undefined ? `平台策略上限 ${metrics.chipsetDriverCpuLimitPercent}% · ${metrics.fps} FPS` :
                id === 'driver' && metrics.storageDriverReadCapacityMbps !== undefined ? `存储驱动 ${metrics.storageDriverDmaEnabled ? 'DMA' : 'PIO'} · ${metrics.storageDriverReadCapacityMbps} MB/s` :
                id === 'operatingSystem' && metrics.applicationWriteAllowed !== undefined ? `文件系统 ${readingState.fileSystem?.mountMode === 'read-only' ? '只读' : '读写'} · 游戏目录 ACL ${metrics.applicationWriteAllowed ? '允许写入' : '拒绝写入'} · ${metrics.storageFreeSpaceGb} GB 可用` :
                id === 'psu' && metrics.gpuPowerLimit !== undefined ? `GPU 限制 ${metrics.gpuPowerLimit}%` :
                id === 'battery' ? `${metrics.batteryRuntimeMinutes ?? 0} 分钟续航 · 健康 ${readingState.components.battery?.health ?? 100}%` :
                id === 'adapter' ? `${metrics.adapterAvailablePowerW ?? 0} W 输入 · ${Math.round((metrics.portablePowerRatio ?? 1) * 100)}%` :
                id === 'dcJack' ? `${metrics.dcInputAvailablePowerW ?? 0} W 通过插孔 · ${metrics.dcInputIntegrityPercent ?? 100}% 接触效率` :
                gameCase.partReadings[id]?.status[partState] ?? '查看读数';
              return (
                <button
                  key={id}
                  className={'scene-hotspot hotspot-' + id + ' ' + (selected === id ? 'hotspot-active' : '')}
                  onClick={() => inspectClinicPart(id)}
                >
                  <span className="hotspot-point" /><span>{componentNames[id]}</span><small>{reading}</small>
                </button>
              );
            })}

            <div className="scene-caption scene-caption-bottom">
              <span className="scan-status"><i /> {phase === 'repair' && partRemoved ? `${(individualClinicRepair && currentServiceRoot ? [currentServiceRoot] : rootCauses).map((id) => componentNames[id]).join('、')} 已拆下 · 缺件占位` : phase === 'complete' ? gameCase.repair.repairedStatus : phase === 'retest' ? '等待复测' : phase === 'repair' ? `${rootCauses.map((id) => componentNames[id]).join('、')} 已确认为病根` : '扫描读数中 · 异常与正常项目已标记'}</span>
              <span className="scene-coordinate">X 04.18 <b>/</b> Y 02.35 <b>/</b> Z 00.62</span>
            </div>

            <div className="scene-focus-card" aria-live="polite" aria-label={componentNames[selected] + '，' + currentStatus}>
              <div className="focus-top"><span className="focus-dot" /> FOCUS COMPONENT</div>
              <strong>{componentNames[selected]}</strong>
              <small className="focus-reading">{currentReading}</small>
              <p>{currentPart.role}</p>
            </div>
          </div>

          <div className="scene-footer">
            <span><i className="legend-root" /> 病根</span>
            <span><i className="legend-effect" /> 连带影响</span>
            <span><i className="legend-ok" /> 状态正常</span>
            <span className="scene-footer-note">所有部件与数值均为游戏内模拟</span>
          </div>
        </section>

        <aside className="diagnosis-panel">
          <div className="diagnosis-topline">
            <span className="eyebrow"><span className="eyebrow-line" /> DIAGNOSTIC FLOW</span>
            <span className="step-count">0{phase === 'inspect' ? 1 : phase === 'diagnose' ? 2 : phase === 'repair' ? 3 : phase === 'retest' ? 4 : 5} <i>/ 05</i></span>
          </div>

          <div className="phase-tag"><span className="phase-dot" /> {phaseLabels[phase]}</div>
          <h2>
            {phase === 'inspect' && <>先看清<br />哪里出了问题</>}
            {phase === 'diagnose' && <>{isCombinedCase ? <>锁定全部<br />并行病根</> : <>找出真正<br />导致掉帧的病根</>}</>}
            {phase === 'repair' && <>选择处置<br />让问题得到处理</>}
            {phase === 'retest' && <>用同一项任务<br />验证修复结果</>}
            {phase === 'complete' && <>这次诊断<br />完成得很好</>}
          </h2>
          <p className="diagnosis-instruction">
            {phase === 'inspect' && '点击机箱里的部件查看读数，比较处理器、显卡和散热状态。'}
            {phase === 'diagnose' && (isCombinedCase ? '本案有多条故障链。逐个锁定病根后提交组合诊断；漏掉任何一个，整机仍无法稳定。' : '哪些读数是故障根源，哪些只是被连带影响？选择最上游的原因。')}
            {phase === 'repair' && (gameCase.maintenanceConsole ? '对照维护日志和扫描读数，预览单项变更后确认执行。' : gameCase.repair.detail)}
            {phase === 'retest' && '保持病例与 seed 不变，比较修复前后的结果。'}
            {phase === 'complete' && gameCase.completionMessage}
          </p>

          {phase === 'complete' && ['PC-138', 'PC-139'].includes(gameCase.id) && (
            <Suspense fallback={<p role="status">正在读取结案后练习…</p>}>
              <ClinicNotebookPractice key={gameCase.id} caseId={gameCase.id} />
            </Suspense>
          )}

          <section className="part-dossier" aria-label={`${componentNames[selected]}部件档案`}>
            <div className="part-dossier-heading"><span>部件档案</span><strong>{componentNames[selected]}</strong></div>
            {(phase === 'inspect' || phase === 'diagnose') && visibleComponents.includes(selected) && (
              <button type="button" className="secondary-button" aria-pressed={pinnedClinicEvidence.includes(selected)}
                onClick={() => toggleClinicEvidence(selected)}>
                {pinnedClinicEvidence.includes(selected) ? '取消复测对照标记' : '标记为复测对照'}
              </button>
            )}
            <div className="part-dossier-row"><span>当前配置</span><p>{currentPart.currentConfiguration ?? '本案虚拟配置见扫描读数'}</p></div>
            <div className="part-dossier-row"><span>实测状态</span><p>{currentReading}</p></div>
            <div className="part-dossier-row"><span>正常参照</span><p>{currentPart.normalReference ?? '与同类虚拟部件的健康状态对照'}</p></div>
            {(phase === 'inspect' || phase === 'diagnose') &&
              observedClinicPart?.caseId === gameCase.id && observedClinicPart.partId === selected &&
              ['PC-102', 'PC-108', 'PC-120', 'PC-123', 'PC-124', 'PC-125', 'PC-132', 'PC-134', 'PC-135', 'PC-140', 'PC-145', 'PC-146', 'PC-151', 'PC-162'].includes(gameCase.id) && (
                <Suspense fallback={null}>
                  <ClinicScanCloseup key={gameCase.id + ':' + selected} caseId={gameCase.id} partId={selected} />
                </Suspense>
              )}
            {(phase === 'repair' || phase === 'retest' || phase === 'complete') && (
              <>
                <div className="part-dossier-row"><span>病因关系</span><p>{currentPart.causeExplanation ?? '继续对照因果链与其他部件读数。'}</p></div>
                {!(phase === 'repair' && gameCase.maintenanceConsole) && <div className="part-dossier-row"><span>处置建议</span><p>{currentPart.treatmentAdvice ?? gameCase.repair.detail}</p></div>}
              </>
            )}
          </section>

          {(phase === 'retest' || phase === 'complete') && clinicRuntime && (
            <ClinicEvidenceComparison
              key={gameCase.id}
              complete={phase === 'complete' && Boolean(result)}
              pinned={pinnedClinicEvidence}
              onToggle={toggleClinicEvidence}
              rows={visibleComponents.map((id) => ({
                id,
                label: componentNames[id],
                before: clinicRuntime.readClinicPart(gameCase, id, initialCaseState).initial,
                ...(phase === 'complete' && result ? {
                  after: clinicRuntime.readClinicPart(gameCase, id, result, installedPart?.id).repaired,
                  explanation: gameCase.rootCauseExplanations?.[id] ?? gameCase.partReadings[id]?.causeExplanation,
                } : {}),
              }))}
            />
          )}

          <div className="evidence-title">
            <span>因果过程回放</span>
            <span className="evidence-count">{phase === 'complete' ? '已解锁' : '复测后解锁'}</span>
          </div>
          <Suspense fallback={<div className="learning-loading">正在载入因果复盘…</div>}>
            <CauseReplay
              key={`${gameCase.id}-${phase}`}
              unlocked={phase === 'complete'}
              initial={[
                ...(clinicRuntime?.caseCauseEvidence(initialCaseState) ?? []),
                '同一任务初始结果：' + primaryCaseResult(initialCaseState.metrics, gameCase),
                '显存占用 ' + initialCaseState.metrics.vramUtilization + '% · 系统盘剩余 ' + initialCaseState.metrics.storageFreeSpaceGb + ' GB',
              ]}
              repaired={[
                ...(clinicRuntime?.caseCauseEvidence(readingState) ?? []),
                '同一任务复测结果：' + primaryCaseResult(metrics, gameCase),
                '显存占用 ' + metrics.vramUtilization + '% · 系统盘剩余 ' + metrics.storageFreeSpaceGb + ' GB',
              ]}
            />
          </Suspense>

          {phase === 'inspect' && (
            <div className="action-card">
              <div className="action-card-label">扫描完成后</div>
              <p>从温度、占用率和部件状态的关系中，找出最上游的异常。</p>
              <button
                className="primary-button"
                onClick={() => { setDiagnosisSelection([]); setPhase('diagnose'); setNotice(isCombinedCase ? '逐个锁定并行病根，再提交组合诊断。' : '选出你认为最上游的根因。'); }}
                disabled={!saveReady}
              >
                完成扫描 <span>→</span>
              </button>
            </div>
          )}

          {phase === 'diagnose' && (
            <div className="choice-block">
              <div className="action-card-label">{isCombinedCase ? `锁定并行病根 · ${diagnosisSelection.length}/${rootCauses.length}` : '选择根因'}</div>
              {gameCase.choices.map((choice, index) => (
                <button
                  key={choice.id}
                  className={'choice-button ' + (diagnosisSelection.includes(choice.id) ? 'choice-button-selected' : '')}
                  onClick={() => chooseRootCause(choice.id)}
                  disabled={!saveReady}
                  aria-pressed={isCombinedCase ? diagnosisSelection.includes(choice.id) : undefined}
                >
                  <span className="choice-marker">{isCombinedCase && diagnosisSelection.includes(choice.id) ? '✓' : String.fromCharCode(65 + index)}</span>
                  <span><strong>{choice.label}</strong><small>{choice.clue}</small></span>
                  <span className="choice-arrow">{isCombinedCase ? (diagnosisSelection.includes(choice.id) ? 'LOCKED' : '＋') : '↗'}</span>
                </button>
              ))}
              {isCombinedCase && <button className="primary-button diagnosis-submit" onClick={() => confirmDiagnosis()} disabled={!saveReady || diagnosisSelection.length === 0}>提交组合诊断 <span>→</span></button>}
              <div className="attempt-note">误判次数 <strong>{wrongGuesses}</strong><span>每次误判会影响最终评分</span></div>
            </div>
          )}

          {phase === 'repair' && (
            <div className="repair-card">
              <div className="repair-icon">✳</div>
              <div className="repair-copy">
                <strong>{gameCase.maintenanceConsole ? '虚拟系统维护工作台' : gameCase.repair.title}</strong>
                <small>{gameCase.maintenanceConsole ? '选择处置并查看变更预览，确认后进入原工况复测。' : gameCase.repair.detail}</small>
              </div>
              <span className="repair-time">{gameCase.repair.time}</span>
              {['PC-102', 'PC-108', 'PC-123', 'PC-125', 'PC-132', 'PC-134', 'PC-135', 'PC-140', 'PC-145', 'PC-146'].includes(gameCase.id) && (!individualClinicRepair || currentServiceRoot) && (
                <Suspense fallback={null}>
                  <ClinicRepairCloseup caseId={gameCase.id} partId={individualClinicRepair ? currentServiceRoot ?? gameCase.rootCause : gameCase.rootCause} />
                </Suspense>
              )}
              {individualClinicRepair ? (
                <section className="clinic-individual-repair" aria-label="组合故障逐项处置">
                  <div className="action-card-label">故障链处置 · {servicedRootIds.length}/{rootCauses.length}</div>
                  <ol>{rootCauses.map(id => <li key={id}>
                    <strong>{servicedRootIds.includes(id) ? '✓' : id === currentServiceRoot ? '▶' : '○'} {componentNames[id]}</strong>
                    <small>{servicedRootIds.includes(id) ? '已处理 · 等待统一复测' : id === currentServiceRoot ? '当前处置' : '等待处理'}</small>
                  </li>)}</ol>
                  {currentServiceRoot ? <>
                    <p>{gameCase.rootCauseExplanations?.[currentServiceRoot] ?? gameCase.partReadings[currentServiceRoot]?.causeExplanation}</p>
                    {gameCase.repair.workflow === 'hardware-bench' && !partRemoved
                      ? <button className="primary-button" disabled={!saveReady} onClick={() => { setSelected(currentServiceRoot); setPartRemoved(true); setNotice(`${componentNames[currentServiceRoot]} 已拆下，检查后完成维护。`); }}>拆下 {componentNames[currentServiceRoot]} ↓</button>
                      : <button className="primary-button" disabled={!saveReady} onClick={serviceIndividualRoot}>
                        {gameCase.repair.workflow === 'hardware-bench' ? `维护并装回 ${componentNames[currentServiceRoot]}` : individualRepairLabels[currentServiceRoot] ?? `处置 ${componentNames[currentServiceRoot]}`} →
                      </button>}
                  </> : <button className="primary-button" disabled={!saveReady} onClick={finishIndividualRepair}>全部处置完成 · 进入复测 →</button>}
                </section>
              ) : systemConsoleRepair ? (
                <>
                  {gameCase.maintenanceConsole ? <ClinicMaintenanceWorkstation
                    procedure={gameCase.maintenanceConsole} selectedId={maintenanceActionId}
                    scanned={scannedMaintenanceEvidence} workload={initialCaseState.workloadId} seed={gameCase.seed}
                    target={isBootCase ? '启动就绪状态' : initialCaseState.networkStack ? '网络连通与链路目标' : `${gameCase.targetFps} FPS 目标`}
                    disabled={!saveReady} notice={notice}
                    onSelect={id => { setMaintenanceActionId(id); setNotice(''); }} onExecute={applySystemRepair}
                  /> : <>
                    <p className="repair-return-note">本案通过系统维护台完成。执行后保持同一工况复测。</p>
                    <button className="primary-button" onClick={applySystemRepair} disabled={!saveReady}>应用处置方案并复测 →</button>
                  </>}
                </>
              ) : inPlaceServiceRepair ? (
                <>
                  <p className="repair-return-note">本案在机箱和部件保持安装的状态下完成原位维护，不会产生缺件。完成后复测相同负载。</p>
                  <button className="primary-button" onClick={applySystemRepair} disabled={!saveReady}>
                    完成原位维护并复测 <span>→</span>
                  </button>
                </>
              ) : !partRemoved ? (
                  <button className="primary-button" onClick={() => { setPartRemoved(true); setNotice(`${rootCauses.map((id) => componentNames[id]).join('、')} 已拆下，插槽显示缺件占位。`); }} disabled={!saveReady}>
                    {isCombinedCase ? '拆下全部病根部件' : '拆下并检查病因部件'} <span>↓</span>
                  </button>
                ) : (
                  <>
                    <div className="missing-part-notice"><strong>{isCombinedCase ? '全部病根部件已拆下' : '缺件占位已显示'}</strong><span>{rootCauses.map((id) => componentNames[id]).join('、')} 已从虚拟电脑拆下。完成维护并装回后才能进入复测。</span></div>
                    {replacementPlan && (
                <div className="spare-picker">
                  <label htmlFor="spare-part-select">备件仓 · 选择更换件</label>
                  <select
                    id="spare-part-select"
                    value={replacementPartId}
                    onChange={(event) => setReplacementPartId(event.target.value)}
                    disabled={!saveReady}
                  >
                    <option value="">选择一个备件</option>
                    {replacementOptions.filter((part) => replacementPlan.optionPartIds.includes(part.id)).map((part) => (
                      <option key={part.id} value={part.id}>{part.name} · {part.summary}</option>
                    ))}
                  </select>
                  {replacementPartId && (
                    <p className={replacementAccepted ? 'spare-feedback spare-valid' : 'spare-feedback spare-invalid'}>
                      {replacementAccepted ? '规格符合，可安装。' : replacementPlan.rejectionReasons[replacementPartId] ?? '此备件不符合本案要求。'}
                    </p>
                  )}
                </div>
                    )}
                    {preRepairChecks.length > 0 && (
                      <fieldset className="pre-repair-checks">
                        <legend>安全步骤 · 完成后才能维修</legend>
                        {preRepairChecks.map(({ id, label }) => (
                          <label key={id}>
                            <input
                              type="checkbox"
                              checked={completedPreRepairCheckIds.includes(id)}
                              disabled={!saveReady}
                              onChange={(event) => setCompletedPreRepairCheckIds((current) => event.target.checked
                                ? [...new Set([...current, id])]
                                : current.filter((item) => item !== id))}
                            />
                            <span>{label}</span>
                          </label>
                        ))}
                        {!preRepairChecksComplete && <p>完成以上维修前安全检查后，才能安装备件并开始复测。</p>}
                      </fieldset>
                    )}
                    {!replacementPlan && <p className="repair-return-note">在维修台完成维护后，将部件装回原位并运行固定 seed 复测。</p>}
                    <button className="primary-button" onClick={applyRepair} disabled={!saveReady || Boolean(replacementPlan && !replacementAccepted)}>
                      {replacementPlan ? '安装备件并装回' : '完成维护并装回'} <span>→</span>
                    </button>
                  </>
                )}
            </div>
          )}

          {phase === 'retest' && (
            <div className="result-preview">
              <div><span>{initialCaseState.workloadId === 'boot-check' ? '复测目标' : '目标帧率'}</span><strong>{initialCaseState.workloadId === 'boot-check' ? '启动就绪' : <>{gameCase.targetFps} <small>FPS</small></>}</strong></div>
              <div><span>固定随机种子</span><strong>{gameCase.seed}</strong></div>
              {installedPart && <p className="retest-installed-part">已安装：{installedPart.name} · 实际规格将参与本次复测</p>}
              <button className="primary-button" onClick={runRetest} disabled={!saveReady}>
                开始复测 <span>→</span>
              </button>
            </div>
          )}

          {phase === 'complete' && (
            <>
            <Suspense fallback={<div className="learning-loading">正在整理结案档案…</div>}>
              {clinicCaseRecords[0] && <ClinicCaseRecordView
                record={clinicCaseRecords[0]}
                onReplay={replayClinicRecord}
                replayDisabled={Boolean(clinicRecordReplayId)}
                replaying={clinicRecordReplayId === clinicCaseRecords[0].id}
                replayError={clinicRecordReplayErrorId === clinicCaseRecords[0].id ? clinicRecordReplayError : ''}
              />}
              {clinicCaseRecords.length > 1 && (
                <details className="clinic-record-history">
                  <summary>之前的结案档案 · {clinicCaseRecords.length - 1} 局</summary>
                  <div className="clinic-record-history-list">
                    {clinicCaseRecords.slice(1).map((record) => <ClinicCaseRecordView
                      key={record.id}
                      record={record}
                      compact
                      onReplay={replayClinicRecord}
                      replayDisabled={Boolean(clinicRecordReplayId)}
                      replaying={clinicRecordReplayId === record.id}
                      replayError={clinicRecordReplayErrorId === record.id ? clinicRecordReplayError : ''}
                    />)}
                  </div>
                </details>
              )}
            </Suspense>
            <div className="completion-card">
              <div className="completion-score"><strong>{scoreRank}</strong><span>{score} 分 · 本次评级</span></div>
              <div className="completion-stats">
                <div><span>修复前</span><strong>{primaryCaseResult(initialCaseState.metrics, gameCase)}</strong></div>
                <div><span>修复后</span><strong>{primaryCaseResult(metrics, gameCase)}</strong></div>
                <div><span>本案最佳</span><strong>{progress.bestScores[gameCase.id] ?? score}</strong></div>
                <div><span>冲刺目标</span><strong>零误判 · S 级</strong></div>
              </div>
              <div className="completion-actions">
                <button className="secondary-button" onClick={() => clearAttempt()} disabled={!saveReady}>再玩一次 <span>↻</span></button>
                {nextCaseId && <button className="primary-button" onClick={() => startCampaignCase(nextCaseId)}>开始下一病例 <span>→</span></button>}
                {!nextCaseId && graduationUnlocked && <button className="primary-button" onClick={() => setActiveMode('builder')}>进入毕业挑战 <span>→</span></button>}
                {!nextCaseId && !graduationUnlocked && <button className="primary-button" onClick={() => setActiveMode('adventure')}>回到冒险世界 <span>→</span></button>}
              </div>
            </div>
            {!['PC-138', 'PC-139', 'PC-152', 'PC-163'].includes(gameCase.id) && (
              <Suspense fallback={null}>
                <ClinicFirstLookPractice key={gameCase.id} gameCase={gameCase} completedCaseIds={progress.completedCaseIds} loadCase={loadClinicCase} />
              </Suspense>
            )}
            {progress.completedCaseIds.includes('PC-152') && progress.completedCaseIds.includes('PC-163') && (
              <Suspense fallback={<div className="learning-loading">正在准备迷你主机热岛盲测…</div>}>
                <ClinicMiniPcBlindDuel
                  loadCase={loadClinicCase}
                  bestScore={progress.bestScores['clinic-blind-mini-pc'] ?? 0}
                  onBestScore={(blindScore) => updateProgress((current) => ({
                    ...current,
                    bestScores: {
                      ...current.bestScores,
                      'clinic-blind-mini-pc': Math.max(current.bestScores['clinic-blind-mini-pc'] ?? 0, blindScore),
                    },
                  }))}
                />
              </Suspense>
            )}
            </>
          )}

          {notice && (
            <div className={'notice-box ' + (phase === 'repair' || phase === 'retest' || phase === 'complete' ? 'notice-good' : '')}>
              <span>{phase === 'repair' || phase === 'retest' || phase === 'complete' ? '✓' : 'i'}</span>
              {notice}
            </div>
          )}

          <div className="panel-bottom">
            <span className="hint-symbol">✦</span>
            <span>提示帮助观察，不会直接透露答案。</span>
            <button onClick={() => setNotice(gameCase.hint)}>查看提示</button>
          </div>
        </aside>
      </div>
      ) : activeMode === 'builder' ? !buildContentReady ? (
        <ModeLoadingSkeleton mode="builder" canReload={saveStatus !== 'saving'} onReturn={() => chooseNavMode('adventure')} />
      ) : (
        <Suspense fallback={<ModeLoadingSkeleton mode="builder" canReload={saveStatus !== 'saving'} onReturn={() => chooseNavMode('adventure')} />}>
          <BuilderChallenge
            focusChallengeId={relatedModeFocus?.mode === 'builder' ? relatedModeFocus.worldId : undefined}
            challenges={buildChallengeCopies}
            contentVersion={buildContentVersion}
            selection={progress.builderSelection}
            completedChallengeIds={progress.builderCompletedChallengeIds}
            completedResults={progress.builderResults}
            graduationUnlocked={graduationUnlocked}
            onRequireLogin={openAccountPanel}
            onSelectionChange={(builderSelection: BuildSelection) => updateProgress((current) => ({ ...current, builderSelection }))}
            onComplete={async (challengeId, result) => {
              const { selectBuildPersonalBest } = await import('./simulation/build-compatibility');
              updateProgress((current) => ({
                ...current,
                builderCompleted: current.builderCompleted || challengeId === BUILDER_CHALLENGE_IDS[0],
                builderCompletedChallengeIds: current.builderCompletedChallengeIds.includes(challengeId)
                  ? current.builderCompletedChallengeIds
                  : [...current.builderCompletedChallengeIds, challengeId],
                builderResults: {
                  ...current.builderResults,
                  [challengeId]: selectBuildPersonalBest(current.builderResults[challengeId], result),
                },
              }));
            }}
          />
        </Suspense>
      ) : activeMode === 'adventure' ? (
        <Suspense fallback={
          <div className="adventure-loading-screen" role="status" aria-live="polite" aria-busy="true" aria-label="正在载入主板群岛战役">
            <div className="adventure-loading-copy">
              <span className="adventure-loading-kicker"><i /> PC WORLD · CAMPAIGN LINK</span>
              <h1>主板群岛</h1>
              <p>噪潮正在切断硬件航线。远征无人机米卡正在寻找第一座失联信标。</p>
              <div className="adventure-loading-track" aria-hidden="true"><i /></div>
              <span className="adventure-loading-status"><i /> 正在同步战役航线与本机进度</span>
            </div>
            <div className="adventure-loading-scene" aria-hidden="true">
              <div className="adventure-loading-island adventure-loading-island-core"><span>CORE</span><b>主板中枢</b></div>
              <div className="adventure-loading-island adventure-loading-island-ram"><span>RAM</span></div>
              <div className="adventure-loading-island adventure-loading-island-cpu"><span>CPU</span></div>
              <div className="adventure-loading-beacon"><i /><i /><i /></div>
              <img src="/art/pcw-mica-repair-drone.webp" alt="" draggable={false} />
              <div className="adventure-loading-route"><i /><i /><i /></div>
            </div>
          </div>
        }>
          <AdventureWorld
            saveReady={saveReady}
            firstRunEligible={!progress.tutorialCompleted && !progress.builderCompleted &&
              !progress.completedCaseIds.length && !progress.completedLessonIds.length &&
              !progress.towerDefenseCheckpoint && !progress.bootEscapeCheckpoint &&
              !progress.freeLabCheckpoint && !progress.precisionArenaCheckpoint && !progress.clinicCheckpoint &&
              !progress.bootEscapeRuns.length && !progress.clinicCaseRecords.length &&
              !Object.keys(progress.bestScores).length && !Object.keys(progress.completionCounts).length &&
              !Object.values(progress.replayLibrary).some(Boolean)}
            checkpoint={progress.adventureCheckpoint}
            onCheckpointChange={(checkpoint: AdventureCheckpoint | null) => updateProgress((current) =>
              JSON.stringify(current.adventureCheckpoint) === JSON.stringify(checkpoint)
                ? current
                : { ...current, adventureCheckpoint: checkpoint })}
            computer={simulationState}
            completedMissionIds={progress.completedWorldMissionIds}
            bestScores={progress.bestScores}
            completionCounts={progress.completionCounts}
            worldMissionReplays={progress.worldMissionReplays}
            replayMissionTarget={replayMissionTarget}
            onReplayMissionOpened={() => setReplayMissionTarget(null)}
            unlockedClinicWorldIds={campaignCases.filter((item) => isCaseUnlocked(item.id, progress.completedLessonIds, progress.completedCaseIds)).map((item) => item.id.toLowerCase())}
            unlockedBuilderWorldIds={[
              BUILDER_CHALLENGE_IDS[0].toLowerCase(),
              ...(progress.builderCompletedChallengeIds.includes(BUILDER_CHALLENGE_IDS[0]) ? [BUILDER_CHALLENGE_IDS[1].toLowerCase()] : []),
              ...(graduationUnlocked ? [BUILDER_CHALLENGE_IDS[2].toLowerCase()] : []),
            ].filter((id): id is string => Boolean(id))}
            onComputerChange={updateSimulationState}
            onRequireLogin={openAccountPanel}
            onOpenBuilder={() => chooseNavMode('builder')}
            onOpenRelatedMode={openRelatedMode}
            onMissionComplete={async (missionId, score, replay: WorldMissionReplay) => {
              const { createAdventureReplayEnvelope } = await import('./game/replay-envelope');
              const { replayTacticalGoals, tacticalGoalRecordKey } = await import('./game/adventure-rules');
              const envelope = createAdventureReplayEnvelope(replay);
              return updateProgress((current) => ({
                ...current,
                completedWorldMissionIds: current.completedWorldMissionIds.includes(missionId)
                  ? current.completedWorldMissionIds
                  : [...current.completedWorldMissionIds, missionId],
                bestScores: {
                  ...current.bestScores,
                  ['world:' + missionId]: Math.max(current.bestScores['world:' + missionId] ?? 0, score),
                },
                completionCounts: {
                  ...current.completionCounts,
                  ['world:' + missionId]: (current.completionCounts['world:' + missionId] ?? 0) + 1,
                  ...Object.fromEntries([current.worldMissionReplays[missionId], replay]
                    .filter((entry): entry is WorldMissionReplay => Boolean(entry))
                    .flatMap((entry) => replayTacticalGoals(entry).filter((goal) => goal.achieved)
                      .map((goal) => [tacticalGoalRecordKey(missionId, goal.id), 1]))),
                },
                worldMissionReplays: score >= (current.bestScores['world:' + missionId] ?? 0) || !current.worldMissionReplays[missionId]
                  ? { ...current.worldMissionReplays, [missionId]: replay }
                  : current.worldMissionReplays,
                replayLibrary: envelope && (!current.replayLibrary.adventure || replay.createdAt >= current.replayLibrary.adventure.recordedAt)
                  ? { ...current.replayLibrary, adventure: envelope }
                  : current.replayLibrary,
              }));
            }}
          />
        </Suspense>
      ) : activeMode === 'arena' ? (
        <Suspense fallback={<div className="learning-loading">正在载入精准竞技…</div>}>
          <PrecisionArena
            initialScenarioId={relatedModeFocus?.mode === 'arena' ? relatedModeFocus.worldId : undefined}
            bestScores={progress.bestScores}
            completionCounts={progress.completionCounts}
            checkpoint={progress.precisionArenaCheckpoint}
            onCheckpointChange={(checkpoint) => updateProgress((current) =>
              JSON.stringify(current.precisionArenaCheckpoint) === JSON.stringify(checkpoint)
                ? current
                : { ...current, precisionArenaCheckpoint: checkpoint })}
            onComplete={(scoreKey, score, passed) => updateProgress((current) => ({
              ...current,
              bestScores: passed ? { ...current.bestScores, [scoreKey]: Math.max(current.bestScores[scoreKey] ?? 0, score) } : current.bestScores,
              completionCounts: { ...current.completionCounts, [scoreKey]: (current.completionCounts[scoreKey] ?? 0) + 1 },
            }))}
            onReplayComplete={async (payload) => {
              const { createPrecisionReplayEnvelope } = await import('./game/replay-envelope');
              const envelope = createPrecisionReplayEnvelope(payload);
              if (!envelope) return;
              updateProgress((current) => !current.replayLibrary['precision-arena'] ||
                envelope.score !== null && envelope.score >= (current.replayLibrary['precision-arena']?.score ?? 0)
                ? { ...current, replayLibrary: { ...current.replayLibrary, 'precision-arena': envelope } }
                : current);
            }}
            onRequireLogin={openAccountPanel}
          />
        </Suspense>
      ) : activeMode === 'tower-defense' ? (
        <Suspense fallback={<div className="learning-loading">正在载入硬件防线…</div>}>
          <TowerDefense
            bestScore={progress.towerDefenseBestScore}
            wins={progress.towerDefenseWins}
            bestReplay={progress.towerDefenseBestReplay}
            checkpoint={progress.towerDefenseCheckpoint}
            autoPlaySavedReplay={autoPlayTowerReplay}
            onAutoReplayStarted={() => setAutoPlayTowerReplay(false)}
            onCheckpointChange={(checkpoint) => updateProgress((current) =>
              (current.towerDefenseCheckpoint?.finalFingerprint === checkpoint?.finalFingerprint ||
                (typeof current.towerDefenseCheckpoint?.finalFingerprint === 'string' &&
                  typeof checkpoint?.finalFingerprint === 'string' &&
                  fingerprintStringsMatch(current.towerDefenseCheckpoint.finalFingerprint, checkpoint.finalFingerprint)))
                ? current
                : { ...current, towerDefenseCheckpoint: checkpoint })}
            onRequireLogin={openAccountPanel}
            onComplete={async (won, score, replay) => {
              const { createTowerDefenseReplayEnvelope } = await import('./game/replay-envelope');
              return updateProgress((current) => {
              const isNewBest = score > current.towerDefenseBestScore;
              const fillsLegacyReplayGap = !current.towerDefenseBestReplay && score >= current.towerDefenseBestScore;
              const envelope = isNewBest || fillsLegacyReplayGap ? createTowerDefenseReplayEnvelope(replay) : null;
              return {
                ...current,
                towerDefenseBestScore: Math.max(current.towerDefenseBestScore, score),
                towerDefenseWins: current.towerDefenseWins + (won ? 1 : 0),
                towerDefenseBestReplay: isNewBest || fillsLegacyReplayGap ? replay : current.towerDefenseBestReplay,
                replayLibrary: envelope ? { ...current.replayLibrary, 'tower-defense': envelope } : current.replayLibrary,
              };
              });
            }}
          />
        </Suspense>
      ) : activeMode === 'boot-escape' ? (
        <Suspense fallback={<div className="learning-loading">正在载入启动密室…</div>}>
          <BootCampaignHub computer={simulationState} onComputerChange={updateSimulationState} fixedTask={(modeNavigation) => <BootEscape modeNavigation={modeNavigation}
            initialScenarioId={relatedModeFocus?.mode === 'boot-escape' ? relatedModeFocus.worldId : undefined}
            bestScore={progress.bootEscapeBestScore}
            completions={progress.bootEscapeCompletions}
            runs={progress.bootEscapeRuns}
            checkpoint={progress.bootEscapeCheckpoint}
            computer={simulationState}
            onCheckpointChange={(checkpoint) => updateProgress((current) =>
              JSON.stringify(current.bootEscapeCheckpoint) === JSON.stringify(checkpoint)
                ? current
                : { ...current, bootEscapeCheckpoint: checkpoint })}
            onComplete={async (run) => {
              const { retainBootEscapeRuns } = await import('./simulation/boot-escape');
              updateProgress((current) => ({
                ...current,
                bootEscapeBestScore: Math.max(current.bootEscapeBestScore, run.score),
                bootEscapeCompletions: current.bootEscapeCompletions + 1,
                bootEscapeRuns: retainBootEscapeRuns([run, ...current.bootEscapeRuns.filter((item) => item.id !== run.id)]),
                bootEscapeCheckpoint: null,
              }));
            }}
          />} />
        </Suspense>
      ) : activeMode === 'multiplayer' ? (
        <Suspense fallback={<div className="learning-loading">正在连接实时房间…</div>}>
          <MultiplayerRoom onOpenAccount={openAccountPanel} />
        </Suspense>
      ) : (
        <Suspense fallback={<ModeLoadingSkeleton mode="lab" canReload={saveStatus !== 'saving'} onReturn={() => chooseNavMode('adventure')} />}>
          <FreeLab
            computer={simulationState}
            checkpoint={progress.freeLabCheckpoint}
            onComputerChange={updateSimulationState}
            onCheckpointChange={(checkpoint) => updateProgress((current) =>
              JSON.stringify(current.freeLabCheckpoint) === JSON.stringify(checkpoint)
                ? current
                : { ...current, freeLabCheckpoint: checkpoint })}
            onReplayComplete={async (payload) => {
              const { createFreeLabReplayEnvelope } = await import('./game/replay-envelope');
              const envelope = createFreeLabReplayEnvelope(payload);
              if (envelope) updateProgress((current) => ({
                ...current,
                replayLibrary: { ...current.replayLibrary, 'free-lab': envelope },
              }));
            }}
          />
        </Suspense>
      )}
      </GameLoadBoundary>
      {showGuide && (
        <Suspense fallback={<div className="learning-loading">正在载入新手指南…</div>}>
          <NewPlayerGuide open onFinish={finishGuide} />
        </Suspense>
      )}
      {saveRecovery && (
        <div ref={recoveryDialogRef} tabIndex={-1} className="save-recovery-backdrop" role="alertdialog" aria-modal="true" aria-labelledby="save-recovery-title" aria-describedby="save-recovery-description">
          <section className="save-recovery-dialog">
            <div className="save-recovery-kicker"><i /> LOCAL SAVE / RECOVERY</div>
            <h2 id="save-recovery-title">发现需要修复的本机存档</h2>
            <p id="save-recovery-description">
              {saveRecovery.backupStored
                ? '原始存档已隔离保存。我们尽力恢复了可识别的进度；先下载原始副本，再确认写入修复版。'
                : '当前浏览器暂时无法隔离保存原档。请先下载原始副本，再继续游戏，避免丢失唯一的恢复线索。'}
            </p>
            {!!saveRecovery.damagedSections?.length && (
              <p>{saveRecovery.damagedSections.join('、')}无法验证。修复版将移除这些断点，原始副本仍会保留。</p>
            )}
            {saveRecovery.recoveredSections.length > 0 ? (
              <div className="save-recovery-list"><strong>已找回的进度</strong><div>{saveRecovery.recoveredSections.map((section) => <span key={section}>✓ {section}</span>)}</div></div>
            ) : (
              <div className="save-recovery-empty">无法识别可安全恢复的进度。继续后会从新档开始；原始存档副本会保留。</div>
            )}
            <div className="save-recovery-actions">
              <button type="button" className="save-recovery-download" onClick={downloadSaveRecovery}>下载原始存档副本</button>
              <button
                type="button"
                className="save-recovery-continue"
                disabled={!recoveryExported}
                onClick={() => void resolveRecovery(recoveryExported).then((resolved) => {
                  if (!resolved) setRecoveryActionError('恢复版存档没有成功写入，请检查浏览器存储空间后重试。');
                  else { setRecoveryExported(false); setRecoveryActionError(''); }
                })}
              >
                {saveRecovery.recoveredSections.length ? '保留原档并继续' : '保留原档并开始新档'}
              </button>
            </div>
            {!recoveryExported && <small className="save-recovery-hint">先下载原始副本，继续按钮才会解锁；隔离成功时，浏览器内也会保留一份副本。</small>}
            {recoveryExported && <small className="save-recovery-hint">原始副本已导出；确认后才会写入修复版或新档。</small>}
            {recoveryActionError && <div className="save-recovery-error" role="alert">{recoveryActionError}</div>}
          </section>
        </div>
      )}
      {accountPanelInitialized && (
        <Suspense fallback={showAccountPanel ? <div className="account-loading-overlay">正在载入账号面板…</div> : null}>
          <AccountPanel
            open={showAccountPanel}
            progress={progress}
            progressReady={saveReady && !saveRecovery}
            onlineReplays={onlineReplays}
            onSaveOnlineReplay={saveOnlineReplay}
            onClose={() => setShowAccountPanel(false)}
            onRestore={(cloudProgress) => updateProgress(() => cloudProgress)}
          />
        </Suspense>
      )}
      {showReplayLibrary && (
        <Suspense fallback={<div className="account-loading-overlay">正在载入回放档案…</div>}>
          <ReplayLibraryPanel
            open
            library={progress.replayLibrary}
            onlineReplays={onlineReplays}
            storageError={onlineReplayStorageError}
            onRemoveOnlineReplay={removeOnlineReplay}
            onSaveOnlineReplay={saveOnlineReplay}
            onClose={() => setShowReplayLibrary(false)}
            onOpenMode={openReplayMode}
          />
        </Suspense>
      )}
    </main>
  );
}

function App() {
  if (window.location.pathname.replace(/\/+$/, '') === '/admin/content') {
    return <Suspense fallback={<div className="learning-loading">正在载入内容运营工作台…</div>}><ContentStudio /></Suspense>;
  }
  if (window.location.pathname.replace(/\/+$/, '') === '/admin/operations') {
    return <Suspense fallback={<div className="learning-loading">正在载入赛季与赛事运营台…</div>}><OperationsStudio /></Suspense>;
  }
  return <GameApp />;
}

export default App;

