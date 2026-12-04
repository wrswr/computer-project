import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import './App.css';
import './index.css';
import { createComputerState, type ComputerState } from './simulation/engine';
import { selectBuildPersonalBest } from './simulation/build-compatibility';
import { LearningPath } from './components/LearningPath';
import { CauseReplay } from './components/CauseReplay';
import { NewPlayerGuide } from './components/NewPlayerGuide';
import { componentNames } from './content/cases';
import { campaignCases as defaultCampaignCases, buildCampaignCases, campaignCaseIds, getCompletedChapterIds, getNextUnlockedCaseId, isCaseUnlocked, resolveCampaignCaseId } from './content/campaign';
import { lessons } from './content/lessons';
import { buildChallenges as defaultBuildChallenges, getHardwarePart, hardwareCatalog, type BuildSelection } from './content/hardware';
import { getRootCauses, type ComponentId, type PartReading } from './game/types';
import type { WorldMissionReplay } from './game/mission-replay';
import type { AdventureFollowUp } from './game/adventure-mission';
import { useLocalProgress } from './storage/use-local-progress';
import { CLINIC_RECORDS_PER_CASE, MAX_CLINIC_RECORDS, createClinicCaseRecord } from './game/clinic-record';
import { ClinicCaseRecordView } from './components/ClinicCaseRecordView';
import type { SimulationMetrics } from './simulation/engine';
import { caseCauseEvidence, createClinicSimulation, readClinicPart } from './simulation/clinic-scenarios';
import { fetchLatestBuildChallenges, fetchLatestClinicCases } from './storage/content-release';
import { nextRenderQuality, renderQualityLabel, setRenderQualityPreference, useRenderQualityPreference } from './scene/render-quality';
import type { ComputerSceneControls } from './scene/ComputerCanvas';

type Phase = 'inspect' | 'diagnose' | 'repair' | 'retest' | 'complete';
type PartState = 'initial' | 'pending' | 'repaired';
type AppMode = 'academy' | 'clinic' | 'builder' | 'adventure' | 'lab' | 'arena' | 'tower-defense' | 'boot-escape' | 'multiplayer';

const ComputerCanvas = lazy(() => import('./scene/ComputerCanvas'));
const BuilderChallenge = lazy(() => import('./components/BuilderChallenge').then((module) => ({ default: module.BuilderChallenge })));
const FreeLab = lazy(() => import('./components/FreeLab').then((module) => ({ default: module.FreeLab })));
const AdventureWorld = lazy(() => import('./components/AdventureWorld').then((module) => ({ default: module.AdventureWorld })));
const PrecisionArena = lazy(() => import('./components/PrecisionArena').then((module) => ({ default: module.PrecisionArena })));
const TowerDefense = lazy(() => import('./components/TowerDefense').then((module) => ({ default: module.TowerDefense })));
const BootEscape = lazy(() => import('./components/BootEscape').then((module) => ({ default: module.BootEscape })));
const MultiplayerRoom = lazy(() => import('./components/MultiplayerRoom').then((module) => ({ default: module.MultiplayerRoom })));
const AccountPanel = lazy(() => import('./components/AccountPanel').then((module) => ({ default: module.AccountPanel })));
const ContentStudio = lazy(() => import('./components/ContentStudio').then((module) => ({ default: module.ContentStudio })));
const OperationsStudio = lazy(() => import('./components/OperationsStudio').then((module) => ({ default: module.OperationsStudio })));

const phaseLabels: Record<Phase, string> = {
  inspect: '扫描设备',
  diagnose: '定位病根',
  repair: '执行修复',
  retest: '运行复测',
  complete: '诊断完成',
};

function primaryCaseResult(metrics: SimulationMetrics): string {
  if (metrics.bootStatus !== '就绪') return metrics.bootStatus;
  if (metrics.writeFailure) return '写入失败';
  return metrics.fps + ' FPS';
}

function GameApp() {
  const [campaignCases, setCampaignCases] = useState(defaultCampaignCases);
  const [buildChallengeCopies, setBuildChallengeCopies] = useState(defaultBuildChallenges);
  const [buildContentVersion, setBuildContentVersion] = useState('builtin-build-v2');
  const { progress, ready: saveReady, status: saveStatus, updateProgress, recovery: saveRecovery, resolveRecovery } =
    useLocalProgress(campaignCases[0].id);
  const [currentCaseId, setCurrentCaseId] = useState(campaignCases[0].id);
  const [phase, setPhase] = useState<Phase>('inspect');
  const [selected, setSelected] = useState<ComponentId>('cooling');
  const [repaired, setRepaired] = useState(false);
  const [partRemoved, setPartRemoved] = useState(false);
  const [replacementPartId, setReplacementPartId] = useState('');
  const [wrongGuesses, setWrongGuesses] = useState(0);
  const [diagnosisSelection, setDiagnosisSelection] = useState<ComponentId[]>([]);
  const [notice, setNotice] = useState('');
  const [result, setResult] = useState<ComputerState | null>(null);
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
  const [activeMode, setActiveMode] = useState<AppMode>('adventure');
  const [relatedModeFocus, setRelatedModeFocus] = useState<AdventureFollowUp | null>(null);
  const renderQuality = useRenderQualityPreference();
  const sceneControlHandle = useRef<ComputerSceneControls | null>(null);
  const [simulationState, setSimulationState] = useState<ComputerState>(() => createComputerState(51029, 'game-1080p'));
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

  useEffect(() => {
    const controller = new AbortController();
    void fetchLatestClinicCases(campaignCaseIds, controller.signal).then((loadedCases) => {
      if (!loadedCases || loadedCases.length !== campaignCaseIds.length) return;
      const orderedCases = buildCampaignCases(loadedCases);
      if (orderedCases.length === campaignCaseIds.length) setCampaignCases(orderedCases);
    });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void fetchLatestBuildChallenges(defaultBuildChallenges.map((challenge) => challenge.id), controller.signal).then((loaded) => {
      if (!loaded || loaded.challenges.length !== defaultBuildChallenges.length) return;
      setBuildChallengeCopies(loaded.challenges);
      setBuildContentVersion(loaded.contentVersion);
    });
    return () => controller.abort();
  }, []);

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
    if (saveReady) {
      const savedCaseId = resolveCampaignCaseId(progress.lastCaseId, progress.completedLessonIds, progress.completedCaseIds);
      if (savedCaseId !== currentCaseId && phase !== 'complete') {
        setCurrentCaseId(savedCaseId);
        const savedCase = campaignCases.find((item) => item.id === savedCaseId) ?? campaignCases[0];
        setSelected(getRootCauses(savedCase)[0]);
      }
    }
  }, [saveReady, progress.lastCaseId, progress.completedLessonIds, progress.completedCaseIds, currentCaseId, phase, campaignCases]);

  const caseIndex = Math.max(0, campaignCases.findIndex((item) => item.id === currentCaseId));
  const gameCase = campaignCases[caseIndex] ?? campaignCases[0];
  const rootCauses = getRootCauses(gameCase);
  const isCombinedCase = rootCauses.length > 1;
  const visibleComponents = Array.from(new Set(gameCase.choices.map((choice) => choice.id)));
  const canSwitchCase = saveReady && (phase === 'inspect' || phase === 'complete');
  const initialCaseState = createClinicSimulation(gameCase);
  const isBootCase = initialCaseState.workloadId === 'boot-check';
  const readingState = result ?? initialCaseState;
  const metrics = readingState.metrics;
  const score = Math.max(55, 100 - wrongGuesses * 15);
  const scoreRank = score >= 95 ? 'S' : score >= 85 ? 'A' : score >= 70 ? 'B' : 'C';
  const completedCount = campaignCases.filter((item) => progress.completedCaseIds.includes(item.id)).length;
  const bestScore = progress.bestScores[gameCase.id];
  const clinicCaseRecords = progress.clinicCaseRecords
    .filter((record) => record.caseId === gameCase.id)
    .slice(-CLINIC_RECORDS_PER_CASE)
    .reverse();
  const clinicUnlocked = campaignCases.some((item) => isCaseUnlocked(item.id, progress.completedLessonIds, progress.completedCaseIds));
  const nextCaseId = getNextUnlockedCaseId(progress.completedLessonIds, progress.completedCaseIds);
  const replacementPlan = gameCase.replacementPlan;
  const systemConsoleRepair = gameCase.repair.workflow === 'system-console';
  const inPlaceServiceRepair = gameCase.repair.workflow === 'in-place-service';
  const replacementOptions = replacementPlan ? hardwareCatalog[replacementPlan.category] : [];
  const replacementAccepted = Boolean(replacementPlan && replacementPlan.compatiblePartIds.includes(replacementPartId));
  const installedPart = replacementPlan && replacementAccepted && (phase === 'retest' || phase === 'complete')
    ? getHardwarePart(replacementPlan.category, replacementPartId)
    : undefined;
  const graduationUnlocked =
    progress.completedWorldMissionIds.length >= 13 &&
    progress.builderCompletedChallengeIds.includes('BUILD-1080P-001');
  const partState: PartState = phase === 'retest' ? 'pending' : phase === 'complete' ? 'repaired' : 'initial';
  const currentPart: PartReading = readClinicPart(gameCase, selected, readingState, installedPart?.id);
  const currentReading = currentPart[partState];
  const currentStatus = currentPart.status[partState];
  const causeLabels = { root: '病根', complication: '并发症', normal: '正常' } as const;
  function clearAttempt(caseId: string = gameCase.id) {
    const nextCase = campaignCases.find((item) => item.id === caseId) ?? campaignCases[0];
    setPhase('inspect');
    setSelected(getRootCauses(nextCase)[0]);
    setDiagnosisSelection([]);
    setRepaired(false);
    setPartRemoved(false);
    setReplacementPartId('');
    setWrongGuesses(0);
    setNotice('');
    setResult(null);
  }

  function chooseNavMode(mode: AppMode) {
    setRelatedModeFocus(null);
    setActiveMode(mode);
    setShowMoreModes(false);
  }

  function openRelatedMode(followUp: AdventureFollowUp) {
    setRelatedModeFocus(followUp);
    if (followUp.relation === 'diagnosis') {
      const targetCase = campaignCases.find((item) => item.id.toLowerCase() === followUp.worldId);
      if (targetCase && isCaseUnlocked(targetCase.id, progress.completedLessonIds, progress.completedCaseIds)) {
        setCurrentCaseId(targetCase.id);
        clearAttempt(targetCase.id);
        updateProgress((current) => ({ ...current, lastCaseId: targetCase.id }));
      }
    }
    setActiveMode(followUp.mode);
    setShowMoreModes(false);
  }

  function finishGuide() {
    setShowGuide(false);
    setActiveMode('adventure');
    updateProgress((current) => ({ ...current, tutorialCompleted: true }));
  }

  function switchCase(caseId: string) {
    if (!canSwitchCase || caseId === gameCase.id) return;
    if (!isCaseUnlocked(caseId, progress.completedLessonIds, progress.completedCaseIds)) return;
    const nextCase = campaignCases.find((item) => item.id === caseId);
    if (!nextCase) return;

    setCurrentCaseId(nextCase.id);
    clearAttempt(nextCase.id);
    setNotice('已切换病例。先观察当前读数，再找出最上游的故障原因。');
    updateProgress((current) => ({ ...current, lastCaseId: nextCase.id }));
  }

  function startCampaignCase(caseId: string) {
    if (!isCaseUnlocked(caseId, progress.completedLessonIds, progress.completedCaseIds)) return;
    const nextCase = campaignCases.find((item) => item.id === caseId);
    if (!nextCase) return;

    setCurrentCaseId(nextCase.id);
    clearAttempt(nextCase.id);
    setActiveMode('clinic');
    updateProgress((current) => ({ ...current, lastCaseId: nextCase.id }));
  }

  function chooseRootCause(id: ComponentId) {
    setSelected(id);
    if (isCombinedCase) {
      setDiagnosisSelection((current) => current.includes(id)
        ? current.filter((componentId) => componentId !== id)
        : [...current, id]);
      return;
    }
    confirmDiagnosis([id]);
  }

  function confirmDiagnosis(selectedCauses: ComponentId[] = diagnosisSelection) {
    const uniqueSelection = [...new Set(selectedCauses)];
    const correct = uniqueSelection.length === rootCauses.length &&
      rootCauses.every((id) => uniqueSelection.includes(id));
    if (correct) {
      setSelected(rootCauses[0]);
      setNotice(isCombinedCase
        ? `组合病根全部锁定：${rootCauses.map((id) => componentNames[id]).join(' + ')}。完整修复后才能清除两条故障链。`
        : '根因确认：' + gameCase.completionMessage);
      setPhase('repair');
      return;
    }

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
      setNotice('先拆下并检查病因部件。拆下后会显示缺件占位，再执行维护或安装备件。');
      return;
    }
    if (replacementPlan && !replacementAccepted) {
      setNotice(replacementPartId ? replacementPlan.rejectionReasons[replacementPartId] ?? '该备件不满足本病例要求。' : '请先从备件仓选择符合要求的更换件。');
      return;
    }
    setResult(null);
    setRepaired(true);
    setPartRemoved(false);
    setSelected(rootCauses[0]);
    setNotice(gameCase.repair.confirmation);
    setPhase('retest');
  }

  function applySystemRepair() {
    setResult(null);
    setRepaired(true);
    setPartRemoved(false);
    setSelected(rootCauses[0]);
    setNotice(gameCase.repair.confirmation);
    setPhase('retest');
  }

  function runRetest() {
    const repairedState = createClinicSimulation(gameCase, true, installedPart?.id);
    setResult(repairedState);

    const retestPassed = repairedState.activeSignals.length === 0 && !repairedState.metrics.writeFailure &&
      (isBootCase ? repairedState.metrics.bootStatus === '就绪' : repairedState.metrics.fps >= gameCase.targetFps);
    if (!retestPassed) {
      setResult(null);
      setRepaired(false);
      setPartRemoved(Boolean(replacementPlan));
      if (replacementPlan) setReplacementPartId('');
      setPhase('repair');
      setNotice(isBootCase
        ? `启动链复测未通过（${repairedState.metrics.bootStatus}），检查处置后重试。`
        : `复测只有 ${repairedState.metrics.fps} FPS，未达到 ${gameCase.targetFps} FPS 目标。继续检修后再试。`);
      return;
    }

    const clinicRecord = createClinicCaseRecord({
      gameCase,
      parts: visibleComponents.map((id) => {
        const condition = gameCase.componentConditions[id] ?? 'normal';
        const beforeReading = readClinicPart(gameCase, id, initialCaseState).initial;
        const afterReading = readClinicPart(gameCase, id, repairedState, installedPart?.id).repaired;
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
    setPhase('complete');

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

  return (
    <main className={'app-shell' + (activeMode === 'adventure' ? ' app-shell-adventure' : '')}>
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
            className="render-quality-button"
            onClick={() => setRenderQualityPreference(nextRenderQuality(renderQuality))}
            title={`当前画质：${renderQualityLabel(renderQuality)}。点击循环切换自动、性能、均衡和精细。`}
            aria-label={`当前画质：${renderQualityLabel(renderQuality)}，点击切换`}
            disabled={!saveReady}
          ><span aria-hidden="true">◒</span><span className="render-quality-copy">画质 · {renderQualityLabel(renderQuality)}</span></button>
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
            </div>
          )}
        </div>
        <div className="game-mode-progress">{progress.completedWorldMissionIds.length}/13 区域已突破 · {progress.towerDefenseWins} 次防线胜利 · {progress.bootEscapeCompletions} 次密室通关 · {progress.builderCompletedChallengeIds.includes('BUILD-CREATOR-002') ? '终局挑战已通过' : '终局挑战未完成'}</div>
      </nav>

      {activeMode === 'academy' ? (
        saveReady ? (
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
            onOpenBuilder={() => setActiveMode('builder')}
          />
        ) : <div className="learning-loading">正在读取战役存档…</div>
      ) : activeMode === 'clinic' ? (
      <div className="workspace">
        <aside className="case-panel">
          <div className="eyebrow"><span className="eyebrow-line" /> CURRENT CASE</div>
          <div className="case-id">病例编号 <span>{gameCase.id}</span></div>
          <h1>{gameCase.headline[0]}<br />{gameCase.headline[1]}</h1>
          <p className="case-summary">{gameCase.description}</p>

          <div className="case-picker">
            <div className="case-picker-heading">
              <label htmlFor="case-picker">练习病例</label>
              <span>已完成 {completedCount} / {campaignCases.length}</span>
            </div>
            <select
              id="case-picker"
              value={gameCase.id}
              onChange={(event) => switchCase(event.target.value)}
              disabled={!canSwitchCase}
            >
              {campaignCases.map((item) => (
                <option
                  key={item.id}
                  value={item.id}
                  disabled={!isCaseUnlocked(item.id, progress.completedLessonIds, progress.completedCaseIds)}
                >
                  {item.id} · {item.name}{progress.completedCaseIds.includes(item.id) ? ' ✓' : !isCaseUnlocked(item.id, progress.completedLessonIds, progress.completedCaseIds) ? ' · 未解锁' : ''}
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
            <details className="clinic-record-history">
              <summary>本案历史复盘 · {clinicCaseRecords.length} 局</summary>
              <div className="clinic-record-history-list">
                {clinicCaseRecords.map((record) => <ClinicCaseRecordView key={record.id} record={record} compact />)}
              </div>
            </details>
          )}

          <div className="symptom-card">
            <div className="symptom-icon">!</div>
            <div><span className="card-kicker">用户主诉</span><strong>{gameCase.symptom}</strong></div>
          </div>

          <div className="section-label">
            <span>实时读数</span>
            <span className="reading-live"><i /> SIM LIVE</span>
          </div>

          <div className="metric-grid">
            <div className="metric-card metric-fps">
              <span>{isBootCase ? 'SYSTEM POST' : 'FRAME RATE'}</span>
              <strong>{isBootCase ? metrics.bootStatus : metrics.writeFailure ? '写入失败' : metrics.fps}{!isBootCase && !metrics.writeFailure && <small> FPS</small>}</strong>
              <div className="metric-foot">
                <span className={phase === 'complete' ? 'good-text' : 'bad-text'}>
                  {isBootCase ? (phase === 'complete' ? '启动自检完成' : '系统未启动') : phase === 'complete' ? '复测稳定' : phase === 'retest' ? '等待复测' : '低于目标'}
                </span>
                <span>{isBootCase ? '目标 POST 通过' : `目标 ${gameCase.targetFps}`}</span>
              </div>
            </div>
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
              const missing = phase === 'repair' && partRemoved && rootCauses.includes(id);
              const status = missing
                ? '已拆下 · 缺件占位'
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
                  onClick={() => setSelected(id)}
                >
                  <span className={'part-symbol part-symbol-' + id}>
                    {id === 'cooling' ? '⌁' : id === 'cpu' || id === 'motherboard' ? '▦' : id === 'gpu' ? '▰' : id === 'memory' ? '▤' : id === 'storage' ? '▱' : id === 'psu' ? 'ϟ' : '▣'}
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
              <span>设备内部</span>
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

          <div className="scene-stage">
            <div className="scene-grid" />
            <div className="scene-vignette" />
            <div className="scene-orbit orbit-one" />
            <div className="scene-orbit orbit-two" />
            <div className="scene-caption scene-caption-top">
              <span className="caption-index">{caseIndex + 1 < 10 ? '0' + (caseIndex + 1) : caseIndex + 1}</span>
              <div><strong>DESKTOP / INTERIOR</strong><small>虚拟电脑 · 游戏内模拟</small></div>
            </div>

            <div className="scene-object">
              <Suspense fallback={<div className="scene-loading">正在载入电脑场景…</div>}>
                <ComputerCanvas
                  selected={selected}
                  repairedComponents={repaired && (phase === 'retest' || phase === 'complete') ? rootCauses : []}
                  removedComponents={phase === 'repair' && partRemoved ? rootCauses : []}
                  installedPart={installedPart}
                  onSelect={setSelected}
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
              const reading = phase === 'repair' && partRemoved && rootCauses.includes(id)
                ? '已拆下 · 缺件占位'
                :
                id === 'cpu' ? `${metrics.cpuTemperature}°C` :
                id === 'gpu' ? `${metrics.gpuUtilization}% 利用率 · 显存 ${metrics.vramUtilization}%` :
                id === 'memory' && metrics.memoryUtilization !== undefined ? `${metrics.memoryUtilization}% 使用` :
                id === 'storage' && metrics.storageActivity !== undefined ? `${metrics.storageActivity}% 活动 · 剩余 ${metrics.storageFreeSpaceGb} GB` :
                id === 'psu' && metrics.gpuPowerLimit !== undefined ? `GPU 限制 ${metrics.gpuPowerLimit}%` :
                gameCase.partReadings[id]?.status[partState] ?? '查看读数';
              return (
                <button
                  key={id}
                  className={'scene-hotspot hotspot-' + id + ' ' + (selected === id ? 'hotspot-active' : '')}
                  onClick={() => setSelected(id)}
                >
                  <span className="hotspot-point" /><span>{componentNames[id]}</span><small>{reading}</small>
                </button>
              );
            })}

            <div className="scene-caption scene-caption-bottom">
              <span className="scan-status"><i /> {phase === 'repair' && partRemoved ? `${rootCauses.map((id) => componentNames[id]).join('、')} 已拆下 · 缺件占位` : phase === 'complete' ? gameCase.repair.repairedStatus : phase === 'retest' ? '等待复测' : phase === 'repair' ? `${rootCauses.map((id) => componentNames[id]).join('、')} 已确认为病根` : '扫描读数中 · 异常与正常项目已标记'}</span>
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
            {phase === 'repair' && gameCase.repair.detail}
            {phase === 'retest' && '保持病例与 seed 不变，比较修复前后的结果。'}
            {phase === 'complete' && gameCase.completionMessage}
          </p>

          <section className="part-dossier" aria-label={`${componentNames[selected]}部件档案`}>
            <div className="part-dossier-heading"><span>部件档案</span><strong>{componentNames[selected]}</strong></div>
            <div className="part-dossier-row"><span>当前配置</span><p>{currentPart.currentConfiguration ?? '本案虚拟配置见扫描读数'}</p></div>
            <div className="part-dossier-row"><span>实测状态</span><p>{currentReading}</p></div>
            <div className="part-dossier-row"><span>正常参照</span><p>{currentPart.normalReference ?? '与同类虚拟部件的健康状态对照'}</p></div>
            {(phase === 'repair' || phase === 'retest' || phase === 'complete') && (
              <>
                <div className="part-dossier-row"><span>病因关系</span><p>{currentPart.causeExplanation ?? '继续对照因果链与其他部件读数。'}</p></div>
                <div className="part-dossier-row"><span>处置建议</span><p>{currentPart.treatmentAdvice ?? gameCase.repair.detail}</p></div>
              </>
            )}
          </section>

          <div className="evidence-title">
            <span>因果过程回放</span>
            <span className="evidence-count">{phase === 'complete' ? '已解锁' : '复测后解锁'}</span>
          </div>
          <CauseReplay
            key={`${gameCase.id}-${phase}`}
            unlocked={phase === 'complete'}
            initial={[
              ...caseCauseEvidence(initialCaseState),
              '同一任务初始结果：' + primaryCaseResult(initialCaseState.metrics),
              '显存占用 ' + initialCaseState.metrics.vramUtilization + '% · 系统盘剩余 ' + initialCaseState.metrics.storageFreeSpaceGb + ' GB',
            ]}
            repaired={[
              ...caseCauseEvidence(readingState),
              '同一任务复测结果：' + primaryCaseResult(metrics),
              '显存占用 ' + metrics.vramUtilization + '% · 系统盘剩余 ' + metrics.storageFreeSpaceGb + ' GB',
            ]}
          />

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
                <strong>{gameCase.repair.title}</strong>
                <small>{gameCase.repair.detail}</small>
              </div>
              <span className="repair-time">{gameCase.repair.time}</span>
              {systemConsoleRepair ? (
                <>
                  <p className="repair-return-note">本案通过系统维护台完成，不需要拆下或更换实体部件。执行后会保持同一工况复测。</p>
                  <button className="primary-button" onClick={applySystemRepair} disabled={!saveReady}>
                    应用处置方案并复测 <span>→</span>
                  </button>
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
            {clinicCaseRecords[0] && <ClinicCaseRecordView record={clinicCaseRecords[0]} />}
            {clinicCaseRecords.length > 1 && (
              <details className="clinic-record-history">
                <summary>之前的结案档案 · {clinicCaseRecords.length - 1} 局</summary>
                <div className="clinic-record-history-list">
                  {clinicCaseRecords.slice(1).map((record) => <ClinicCaseRecordView key={record.id} record={record} compact />)}
                </div>
              </details>
            )}
            <div className="completion-card">
              <div className="completion-score"><strong>{scoreRank}</strong><span>{score} 分 · 本次评级</span></div>
              <div className="completion-stats">
                <div><span>修复前</span><strong>{primaryCaseResult(initialCaseState.metrics)}</strong></div>
                <div><span>修复后</span><strong>{primaryCaseResult(metrics)}</strong></div>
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
      ) : activeMode === 'builder' ? (
        <Suspense fallback={<div className="learning-loading">正在载入装机挑战…</div>}>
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
            onComplete={(challengeId, result) => updateProgress((current) => ({
              ...current,
              builderCompleted: current.builderCompleted || challengeId === 'BUILD-1080P-001',
              builderCompletedChallengeIds: current.builderCompletedChallengeIds.includes(challengeId)
                ? current.builderCompletedChallengeIds
                : [...current.builderCompletedChallengeIds, challengeId],
              builderResults: {
                ...current.builderResults,
                [challengeId]: selectBuildPersonalBest(current.builderResults[challengeId], result),
              },
            }))}
          />
        </Suspense>
      ) : activeMode === 'adventure' ? (
        <Suspense fallback={<div className="learning-loading">正在载入冒险世界…</div>}>
          <AdventureWorld
            computer={simulationState}
            completedMissionIds={progress.completedWorldMissionIds}
            bestScores={progress.bestScores}
            worldMissionReplays={progress.worldMissionReplays}
            unlockedClinicWorldIds={campaignCases.filter((item) => isCaseUnlocked(item.id, progress.completedLessonIds, progress.completedCaseIds)).map((item) => item.id.toLowerCase())}
            unlockedBuilderWorldIds={[
              defaultBuildChallenges[0]?.id.toLowerCase(),
              ...(progress.builderCompletedChallengeIds.includes(defaultBuildChallenges[0]?.id ?? '') ? [defaultBuildChallenges[1]?.id.toLowerCase()] : []),
              ...(graduationUnlocked ? [defaultBuildChallenges[2]?.id.toLowerCase()] : []),
            ].filter((id): id is string => Boolean(id))}
            onComputerChange={setSimulationState}
            onRequireLogin={openAccountPanel}
            onOpenBuilder={() => setActiveMode('builder')}
            onOpenRelatedMode={openRelatedMode}
            onMissionComplete={(missionId, score, replay: WorldMissionReplay) => updateProgress((current) => ({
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
              },
              worldMissionReplays: score >= (current.bestScores['world:' + missionId] ?? 0) || !current.worldMissionReplays[missionId]
                ? { ...current.worldMissionReplays, [missionId]: replay }
                : current.worldMissionReplays,
            }))}
          />
        </Suspense>
      ) : activeMode === 'arena' ? (
        <Suspense fallback={<div className="learning-loading">正在载入精准竞技…</div>}>
          <PrecisionArena
            initialScenarioId={relatedModeFocus?.mode === 'arena' ? relatedModeFocus.worldId : undefined}
            onComputerChange={setSimulationState}
            bestScores={progress.bestScores}
            completionCounts={progress.completionCounts}
            onComplete={(scoreKey, score, passed) => updateProgress((current) => ({
              ...current,
              bestScores: passed ? { ...current.bestScores, [scoreKey]: Math.max(current.bestScores[scoreKey] ?? 0, score) } : current.bestScores,
              completionCounts: { ...current.completionCounts, [scoreKey]: (current.completionCounts[scoreKey] ?? 0) + 1 },
            }))}
            onRequireLogin={openAccountPanel}
          />
        </Suspense>
      ) : activeMode === 'tower-defense' ? (
        <Suspense fallback={<div className="learning-loading">正在载入硬件防线…</div>}>
          <TowerDefense
            bestScore={progress.towerDefenseBestScore}
            wins={progress.towerDefenseWins}
            bestReplay={progress.towerDefenseBestReplay}
            onRequireLogin={openAccountPanel}
            onComplete={(won, score, replay) => updateProgress((current) => {
              const isNewBest = score > current.towerDefenseBestScore;
              const fillsLegacyReplayGap = !current.towerDefenseBestReplay && score >= current.towerDefenseBestScore;
              return {
                ...current,
                towerDefenseBestScore: Math.max(current.towerDefenseBestScore, score),
                towerDefenseWins: current.towerDefenseWins + (won ? 1 : 0),
                towerDefenseBestReplay: isNewBest || fillsLegacyReplayGap ? replay : current.towerDefenseBestReplay,
              };
            })}
          />
        </Suspense>
      ) : activeMode === 'boot-escape' ? (
        <Suspense fallback={<div className="learning-loading">正在载入启动密室…</div>}>
          <BootEscape
            initialScenarioId={relatedModeFocus?.mode === 'boot-escape' ? relatedModeFocus.worldId : undefined}
            bestScore={progress.bootEscapeBestScore}
            completions={progress.bootEscapeCompletions}
            runs={progress.bootEscapeRuns}
            computer={simulationState}
            onComputerChange={setSimulationState}
            onComplete={(run) => updateProgress((current) => ({
              ...current,
              bootEscapeBestScore: Math.max(current.bootEscapeBestScore, run.score),
              bootEscapeCompletions: current.bootEscapeCompletions + 1,
              bootEscapeRuns: [run, ...current.bootEscapeRuns.filter((item) => item.id !== run.id)].slice(0, 5),
            }))}
          />
        </Suspense>
      ) : activeMode === 'multiplayer' ? (
        <Suspense fallback={<div className="learning-loading">正在连接实时房间…</div>}>
          <MultiplayerRoom onOpenAccount={openAccountPanel} />
        </Suspense>
      ) : (
        <Suspense fallback={<div className="learning-loading">正在载入自由实验室…</div>}>
          <FreeLab computer={simulationState} onComputerChange={setSimulationState} />
        </Suspense>
      )}
      <NewPlayerGuide open={showGuide} onFinish={finishGuide} />
      {saveRecovery && (
        <div className="save-recovery-backdrop" role="alertdialog" aria-modal="true" aria-labelledby="save-recovery-title" aria-describedby="save-recovery-description">
          <section className="save-recovery-dialog">
            <div className="save-recovery-kicker"><i /> LOCAL SAVE / RECOVERY</div>
            <h2 id="save-recovery-title">发现需要修复的本机存档</h2>
            <p id="save-recovery-description">
              {saveRecovery.backupStored
                ? '原始存档已隔离保存。我们尽力恢复了可识别的进度；先下载原始副本，再确认写入修复版。'
                : '当前浏览器暂时无法隔离保存原档。请先下载原始副本，再继续游戏，避免丢失唯一的恢复线索。'}
            </p>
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
            onClose={() => setShowAccountPanel(false)}
            onRestore={(cloudProgress) => updateProgress(() => cloudProgress)}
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

