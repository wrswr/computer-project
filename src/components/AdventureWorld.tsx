import { startTransition, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  advanceSimulation,
  applySimulationCommand,
  createComputerState,
  fingerprintStringsMatch,
  type ComputerState,
  type SimulationCommand,
  type SimulationComponentId,
  type TimedSimulationCommand,
  replaySimulationFrom,
  simulationFingerprint,
} from '../simulation/engine';
import { AdventureMapScene } from '../scene/GameStages';
import { isFeedbackLandmark, type AdventureLandmarkCue } from '../scene/AdventureLandmarkSignal';
import { useRenderProfile } from '../scene/render-quality';
import { droneMovePosition, nextDronePosition } from '../game/adventure-flight';
import { getComparableGhostReplay, replayActionBoundary, replayDroneMovePath, replayDronePositionAtTick, type MissionReplayAction, type WorldMissionReplay } from '../game/mission-replay';
import { createAdventureCheckpoint, restoreAdventureCheckpoint, type AdventureCheckpoint } from '../game/adventure-checkpoint';
import { sampleReplayClock, type ReplayClock } from '../game/replay-clock';
import { fetchLatestAdventureMissions } from '../storage/content-release';
import { ApiError, completeAdventureRun, createAdventureRun } from '../storage/cloud-progress';
import { adventureMissions as missions } from '../game/adventure-mission';
import type { AdventureFollowUp } from '../game/adventure-mission';
import type { AdventureMission as Mission, AdventureMissionCopies } from '../game/adventure-mission';
import { adventureChapters, adventureDispatch, chapterForWorld } from '../game/adventure-story';
import {
  chapterRoutes, narrativeChapter, readNarrativeRoutes, saveNarrativeRoutes,
  type NarrativeChapter, type NarrativeChoice,
} from '../game/adventure-chapter-routes';
import { playGameSfx } from '../audio/game-sfx';
import { AdventureCausalReview } from './AdventureCausalReview';
import { AdventureRouteBudget } from './AdventureRouteBudget';
import { AdventureChapterVictory } from './AdventureChapterVictory';
import { AdventureCampaignMapStory } from './AdventureCampaignMapStory';
import { AdventureNarrativeChoices } from './AdventureNarrativeChoices';
import { AdventureTransferPractice } from './AdventureTransferPractice';
import { AdventureDueTransferReminders } from './AdventureDueTransferReminders';
import './AdventureCombatDesktop.css';
import './AdventureSettlement.css';
import './AdventurePcLayout.css';
import './AdventureFirstRunGuide.css';
import {
  adventureTacticalGoals,
  adventureCrossCheck,
  adventureScoreRecovery,
  replayTacticalGoals,
  tacticalGoalRecordKey,
  droneMoveTicks,
  droneMovesAlongRoute,
  evaluateMissionContract,
  fieldPatchTicks,
  fullRepairTicks,
  identifyMissionCause,
  missionApproachCommands,
  missionSignalsCleared,
  missionWindowTicksForRoute,
  scanBeaconPosition,
  scanCandidates,
  scanInteractionRadius,
  simulationStepTicks,
  startAdventureMission,
  readMissionScan,
  scoreAdventureMission,
  ADVENTURE_RULES_VERSION,
  type RepairApproach,
} from '../game/adventure-rules';

const componentNames: Record<SimulationComponentId, string> = {
  cooling: '散热', cpu: 'CPU', gpu: 'GPU', memory: '内存', storage: '存储', psu: '电源',
  motherboard: '主板', case: '机箱', network: '网络', firmware: 'BIOS/UEFI',
  operatingSystem: '操作系统', driver: '驱动', display: '显示器',
};
const landmarkScanHints: Partial<Record<Mission['world'], { compare: SimulationComponentId; text: string }>> = {
  cpu: { compare: 'memory', text: '观察处理器的金属顶盖。核对 CPU 的占用和扫描给出的其他指标，再对照内存信标，判断等待数据是否可能拖慢计算。' },
  gpu: { compare: 'cpu', text: '找到双风扇下方的显卡板卡。把 GPU 占用和显存使用分开读，再与 CPU 信标的占用对照。' },
  memory: { compare: 'storage', text: '观察地标上的内存条。核对工作集和内存压力，再查看存储信标，判断磁盘活动是否可能来自内存吃紧。' },
  storage: { compare: 'memory', text: '在细节画面里辨认带金手指的 M.2 裸板和带两个线口的 SATA 盒。再将存储扫描与内存压力对照，区分存储自身异常和内存吃紧产生的磁盘活动。' },
  cooling: { compare: 'cpu', text: '找到连接底座和鳍片的热管。接着核对 CPU 信标，复测时一起看核心温度和降频。' },
  psu: { compare: 'gpu', text: '找到电源的格栅和接线端。对照 GPU 负载，复测时一起看整机功耗和供电余量。' },
  case: { compare: 'cooling', text: '沿机箱开孔辨认空气进出的路径。对照散热信标，再用原工况复测核心温度。' },
};
const missionByWorld = Object.fromEntries(missions.map((mission) => [mission.world, mission])) as Record<Mission['world'], Mission>;
const emptyMissionCopies: AdventureMissionCopies = {};
const BUILTIN_ADVENTURE_CONTENT_VERSION = 'builtin-adventure-v1';
const predictionOptions = ['CPU', 'GPU', '内存', '存储', '散热', '供电', '网络', '显示器', '主板', 'BIOS/UEFI', '操作系统', '驱动', '没有明显瓶颈'];
const predictionChoicesByWorld: Record<Mission['world'], string[]> = {
  cpu: ['GPU', 'CPU', '散热', '内存'],
  gpu: ['供电', '显示器', 'GPU', 'CPU'],
  memory: ['存储', '操作系统', '内存', 'CPU'],
  storage: ['操作系统', '存储', '内存', '驱动'],
  cooling: ['CPU', '散热', '供电', '机箱'],
  psu: ['供电', '主板', 'GPU', '散热'],
  motherboard: ['BIOS/UEFI', '主板', '供电', '操作系统'],
  case: ['CPU', '机箱', '散热', '供电'],
  network: ['驱动', '操作系统', '网络', '主板'],
  firmware: ['BIOS/UEFI', '主板', '操作系统', '存储'],
  operatingSystem: ['存储', '驱动', '操作系统', 'BIOS/UEFI'],
  driver: ['操作系统', '驱动', 'GPU', '显示器'],
  display: ['显示器', 'GPU', '驱动', 'CPU'],
};
function predictionGlyph(target: string): string {
  const glyphs: Record<string, string> = { CPU: '⬡', GPU: '◉', 内存: '▤', 存储: '▱', 散热: '❄', 供电: 'ϟ', 网络: '⌘', 显示器: '▭', 主板: '▦', 'BIOS/UEFI': '◈', 操作系统: '▧', 驱动: '✳', '没有明显瓶颈': '✓' };
  return glyphs[target] ?? '◇';
}

function approachDescription(mission: Mission, approach: RepairApproach): string {
  if (mission.cpuCache) return approach === 'full' ? '2 秒 · 提高热点复用并保留完整画质 · 不扣分' : '1 秒 · 缩小热点工作集快速提速 · −8 分';
  if (mission.world === 'gpu') return approach === 'full' ? '2 秒 · 维持 1.0×画质 · 不扣分' : '1 秒 · 降至 0.85×画质 · -8 分';
  if (mission.world === 'memory') return approach === 'full' ? '2 秒 · 工作集压至 12 GB · 不扣分' : '1 秒 · 快速收缩至 8 GB · -8 分';
  if (mission.world === 'storage') return approach === 'full' ? '2 秒 · 修复存储并切换游戏负载 · 不扣分' : '1 秒 · 切回桌面负载 · 保留磨损 · −8 分';
  if (mission.world === 'cooling') return approach === 'full' ? '2 秒 · 完整恢复散热节点 · 不扣分' : '1 秒 · 临时恢复散热 · 保留 ' + (mission.patchWear ?? 15) + '% 磨损 · −8 分';
  if (mission.world === 'psu') return approach === 'full' ? '2 秒 · 完整恢复供电节点 · 不扣分' : '1 秒 · 临时恢复供电 · 保留 ' + (mission.patchWear ?? 15) + '% 磨损 · −8 分';
  if (mission.world === 'network' && approach === 'field-patch') return '1 秒 · 临时接管链路 · 保留 5% 磨损 · -8 分';
  if (mission.world === 'case' && approach === 'field-patch') return '1 秒 · 清理风道并保留 5% 结构磨损 · -8 分';
  if (approach === 'full') return '2 秒 · 节点恢复至 100%';
  return '1 秒 · 保留 ' + (mission.patchWear ?? 15) + '% 节点磨损 · -8 分';
}

function approachOutcome(mission: Mission, approach: RepairApproach): string {
  if (mission.cpuCache) return approach === 'full' ? '提高热点数据复用，保留完整工作集与画质' : '缩小热点工作集，以空间换响应速度';
  if (mission.world === 'gpu') return approach === 'full' ? '维持标准画质' : '降低渲染画质抢回帧率';
  if (mission.world === 'memory') return approach === 'full' ? '释放至 12 GB 工作集' : '紧急裁切至 8 GB 工作集';
  if (mission.world === 'storage') return approach === 'full' ? '修复存储并切换游戏负载' : '切回桌面负载并保留存储磨损';
  if (mission.world === 'cooling') return approach === 'full' ? '散热节点完全恢复' : '散热节点临时恢复，保留 ' + (mission.patchWear ?? 15) + '% 磨损';
  if (mission.world === 'psu') return approach === 'full' ? '供电节点完整恢复' : '供电节点临时恢复，保留 ' + (mission.patchWear ?? 15) + '% 磨损';
  if (mission.world === 'case' && approach === 'field-patch') return '清理堵塞风道并保留 5% 结构磨损';
  if (approach === 'full') return '核心节点完全修复';
  return '核心节点临时修复，保留 ' + (mission.patchWear ?? 15) + '% 磨损';
}

function canonicalFingerprintValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalFingerprintValue);
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return Object.fromEntries(Object.keys(record).sort().map((key) => [key, canonicalFingerprintValue(record[key])]));
  }
  return value;
}

function fingerprintsMatch(left: string, right: string): boolean {
  try {
    return JSON.stringify(canonicalFingerprintValue(JSON.parse(left))) ===
      JSON.stringify(canonicalFingerprintValue(JSON.parse(right)));
  } catch {
    return false;
  }
}

function rankForScore(score: number): string {
  return score >= 95 ? 'S' : score >= 80 ? 'A' : score >= 60 ? 'B' : score > 0 ? 'C' : '';
}

function nextRankTargetForScore(score: number): number {
  return score >= 95 ? 100 : score >= 80 ? 95 : score >= 60 ? 80 : 60;
}

function rankProgressForScore(score: number): number {
  const target = nextRankTargetForScore(score);
  const floor = score >= 95 ? 95 : score >= 80 ? 80 : score >= 60 ? 60 : 0;
  return Math.max(0, Math.min(100, Math.round((score - floor) / Math.max(1, target - floor) * 100)));
}

function RollingNumber({ value, duration = 400, skip = false }: { value: number; duration?: number; skip?: boolean }) {
  const [displayed, setDisplayed] = useState(0);
  const displayedRef = useRef(0);
  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;
    let startedAt: number | null = null;
    const from = displayedRef.current;
    const finish = () => {
      displayedRef.current = value;
      setDisplayed(value);
    };
    if (skip || preference.matches || from === value) {
      finish();
      return;
    }
    const update = (now: number) => {
      if (preference.matches) {
        finish();
        return;
      }
      if (startedAt === null) startedAt = now;
      const progress = Math.min(1, (now - startedAt) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      const next = Math.round(from + (value - from) * eased);
      displayedRef.current = next;
      setDisplayed(next);
      if (progress < 1) frame = window.requestAnimationFrame(update);
    };
    frame = window.requestAnimationFrame(update);
    return () => window.cancelAnimationFrame(frame);
  }, [duration, skip, value]);
  return <span aria-hidden="true">{displayed}</span>;
}

function missionLearningNote(world: Mission['world'], cpuCache = false): string {
  if (world === 'cpu' && cpuCache) return '主存容量充足，卡顿来自 CPU 反复等待远端数据。相同负载下，顺序访问可保留完整工作集；缩小热点工作集则更快，但会牺牲细节。本关缓存与性能读数是简化教学模型，不代表真实处理器的通用跑分。';
  const notes: Record<Mission['world'], string> = {
    cpu: 'CPU 来不及处理游戏主线程时，GPU 可能仍有余量，但帧率已经被 CPU 卡住；先比对两者负载再决定是否动显卡画质。',
    gpu: '提高渲染分辨率会增加 GPU 像素处理量；降低渲染比例能换回帧率，但会牺牲画面清晰度。',
    memory: '工作集超过可用内存后，系统会把部分数据换到存储设备；内存压力与磁盘活动需要一起判断。',
    storage: '存储队列繁忙会拖慢加载与写入；磁盘活动度反映忙碌程度，剩余空间则是另一项指标。',
    cooling: 'CPU 温度过高会触发保护性降频；修复散热后要同时复测温度和降频，不能只看一个读数。',
    psu: '供电余量不足会限制高负载部件；总功耗、剩余余量和功率限制要结合起来看。',
    motherboard: '主板负责让处理器、内存和设备完成上电自检；POST 未通过时，系统还没进入操作系统启动阶段。',
    case: '机箱风道决定冷空气能否进入、热空气能否排出；风道受阻会把整机温度一起推高。',
    network: '延迟是数据往返所需时间，丢包是数据没有成功抵达；两者都会影响联机，但成因和处理方式不同。',
    firmware: 'POST 是固件对硬件的自检与初始化。自检通过后，固件按启动配置选择设备并运行引导程序。引导程序随后装载操作系统内核，并把控制权交给内核。',
    operatingSystem: '固件通过后才会载入操作系统映像；启动失败要区分“硬件自检失败”和“系统文件无法载入”。',
    driver: '驱动让操作系统能够与设备通信。诊断时先核对设备初始化状态，再比较显示输出能力。显示器刷新率属于输出设备限制，需要与驱动初始化状态分别检查。',
    display: 'GPU 渲染帧率描述每秒生成的画面数，屏幕刷新率描述每秒更新的上限。本局模拟有效帧率同时受到渲染能力与输出上限约束。结合驱动初始化状态，可以区分显示输出限制和驱动故障。',
  };
  return notes[world];
}

function missionIsUnlocked(index: number, completedMissionIds: string[], world: Mission['world']): boolean {
  return completedMissionIds.includes(world) || index === 0 || completedMissionIds.includes(missions[index - 1].world);
}

type ScanReceipt = { component: SimulationComponentId; health: number; tick: number; reading: string };
type MissionAttemptSummary = {
  seed: number;
  passed: boolean;
  score: number | null;
  approach: RepairApproach;
  approachApplied: boolean;
  wrongPredictions: number;
  observations: number;
  extraScans: number;
  failureIntel: string | null;
};

function attemptApproachLabel(attempt: MissionAttemptSummary): string {
  if (!attempt.approachApplied) return '未进入维修';
  return attempt.approach === 'field-patch' ? '抢时' : '稳态';
}

function attemptOutcomeLabel(attempt: MissionAttemptSummary): string {
  return attempt.passed && attempt.score !== null
    ? `${attempt.score} 分 · ${rankForScore(attempt.score)} 级`
    : '未突破';
}

function failureIntelHeadline(intel: string | null): string {
  if (!intel) return '本次行动未能达成目标；检查现场线索后调整部署。';
  const headline = intel.split(/[；;。！？]/u).map((part) => part.trim()).find(Boolean);
  return headline ? headline + (/[。！？.!?]$/u.test(headline) ? '' : '。') : '本次行动未能守住目标节点。';
}

function failureNextStep(intel: string | null): string {
  if (intel?.startsWith('侦察路线超出时间预算') || intel?.startsWith('行动窗口已耗尽')) {
    return '沿必扫信标直走，先为判断和维修复测留出时间。';
  }
  if (intel?.startsWith('突入判断偏离')) return '重扫必需信标，对照已采集读数后再锁定故障。';
  if (intel?.startsWith('根因判断正确')) return '保持判断路线，减少绕行，为维修和固定工况复测留出时间。';
  if (intel?.startsWith('修复复测仍有异常信号')) return '复查异常证据与维修目标，修复后再做固定工况复测。';
  if (intel?.startsWith('异常信号已清除')) return '展开完整失守原因，对照通关契约的当前值与目标值。';
  return '重新扫描必需信标，核对证据后再判断和维修。';
}

function attemptComparisonReason(previous: MissionAttemptSummary, current: MissionAttemptSummary): string {
  if (previous.score === null || current.score === null) {
    if (previous.failureIntel) return `上局失败线索：${failureIntelHeadline(previous.failureIntel)}`;
    if (current.failureIntel) return `本局失败线索：${failureIntelHeadline(current.failureIntel)}`;
    return '已记录同一工况的两次战报。';
  }

  const factors = [
    { label: '误判', previous: previous.wrongPredictions * 18, current: current.wrongPredictions * 18 },
    { label: '多余推演', previous: Math.max(0, previous.observations - 1) * 6, current: Math.max(0, current.observations - 1) * 6 },
    { label: '额外扫描', previous: previous.extraScans * 5, current: current.extraScans * 5 },
    { label: '抢时代价', previous: previous.approachApplied && previous.approach === 'field-patch' ? 8 : 0, current: current.approachApplied && current.approach === 'field-patch' ? 8 : 0 },
  ];
  const changes = factors.flatMap((factor) => {
    const scoreImpact = factor.previous - factor.current;
    if (scoreImpact === 0) return [];
    return [`${factor.label}${scoreImpact > 0 ? '少扣' : '多扣'} ${Math.abs(scoreImpact)} 分`];
  });
  const difference = current.score - previous.score;
  return changes.length > 0
    ? `分差 ${difference > 0 ? '+' : ''}${difference} 分 · ${changes.join(' · ')}`
    : '分数持平 · 两局的计分因素相同';
}

type AdventureWorldProps = {
  saveReady: boolean;
  firstRunEligible: boolean;
  checkpoint: AdventureCheckpoint | null;
  onCheckpointChange: (checkpoint: AdventureCheckpoint | null) => void;
  computer: ComputerState;
  completedMissionIds: string[];
  bestScores: Record<string, number>;
  completionCounts: Record<string, number>;
  worldMissionReplays: Partial<Record<string, WorldMissionReplay>>;
  replayMissionTarget?: string | null;
  onReplayMissionOpened?: () => void;
  unlockedClinicWorldIds: string[];
  unlockedBuilderWorldIds: string[];
  onComputerChange: (state: ComputerState) => void;
  onMissionComplete: (missionId: string, score: number, replay: WorldMissionReplay) => void;
  onRequireLogin: () => void;
  onOpenBuilder: () => void;
  onOpenRelatedMode: (followUp: AdventureFollowUp) => void;
};

export function AdventureWorld({ saveReady, firstRunEligible, checkpoint, onCheckpointChange, computer: campaignComputer, completedMissionIds: savedCompletedMissionIds, bestScores, completionCounts, worldMissionReplays, replayMissionTarget, onReplayMissionOpened, unlockedClinicWorldIds, unlockedBuilderWorldIds, onComputerChange: onCampaignComputerChange, onMissionComplete, onRequireLogin, onOpenBuilder, onOpenRelatedMode }: AdventureWorldProps) {
  const [narrativeRoutes, setNarrativeRoutes] = useState(readNarrativeRoutes);
  const [narrativePersistent, setNarrativePersistent] = useState(true);
  function chooseNarrativeRoute(chapter: NarrativeChapter, choice: NarrativeChoice) {
    const next = { ...narrativeRoutes, [chapter]: choice };
    setNarrativeRoutes(next);
    setNarrativePersistent(saveNarrativeRoutes(next));
  }
  const [locallyCompletedMissionIds, setLocallyCompletedMissionIds] = useState<string[]>([]);
  const completedMissionIds = useMemo(
    () => [...new Set([...savedCompletedMissionIds, ...locallyCompletedMissionIds])],
    [savedCompletedMissionIds, locallyCompletedMissionIds],
  );
  // Ranked runs use the server-issued seed and must never overwrite the campaign computer.
  const rankedSession = useRef(false);
  const [rankedComputer, setRankedComputer] = useState<ComputerState | null>(null);
  const computer = rankedComputer ?? campaignComputer;
  const onComputerChange = useCallback((next: ComputerState) => {
    if (rankedSession.current) setRankedComputer(next);
    else onCampaignComputerChange(next);
  }, [onCampaignComputerChange]);
  function leaveRankedComputer() {
    rankedSession.current = false;
    setRankedComputer(null);
  }
  const initialWorld = computer.activeWorld === 'overview' ? 'cpu' : computer.activeWorld;
  const initialMissionIndex = missions.findIndex((item) => item.world === initialWorld);
  const startingWorld = missionIsUnlocked(initialMissionIndex, completedMissionIds, initialWorld) ? initialWorld : missions[0].world;
  const [selectedWorld, setSelectedWorld] = useState<Mission['world']>(startingWorld);
  const [reminderPracticeWorld, setReminderPracticeWorld] = useState<Mission['world'] | null>(null);
  function recordMissionCompletion(missionId: string, score: number, replay: WorldMissionReplay) {
    setLocallyCompletedMissionIds((completed) => completed.includes(missionId) ? completed : [...completed, missionId]);
    onMissionComplete(missionId, score, replay);
  }
  const [prediction, setPrediction] = useState('');
  const [predictionLocked, setPredictionLocked] = useState(false);
  const [predictionResult, setPredictionResult] = useState<string | null>(null);
  const [prepared, setPrepared] = useState(false);
  const [activeMission, setActiveMission] = useState<Mission | null>(null);
  const [activeContentVersionForRun, setActiveContentVersionForRun] = useState(BUILTIN_ADVENTURE_CONTENT_VERSION);
  const [repairComplete, setRepairComplete] = useState(false);
  const [settlementSkipped, setSettlementSkipped] = useState(false);
  const [returnedRoute, setReturnedRoute] = useState<{ from: Mission['world']; to: Mission['world'] } | null>(null);
  const renderProfile = useRenderProfile();
  const routeShown = useRef(false);
  const routeSkipButton = useRef<HTMLButtonElement>(null);
  const finishRoute = useCallback(() => {
    if (routeSkipButton.current === document.activeElement) {
      routeSkipButton.current?.parentElement?.querySelector<HTMLButtonElement>('.adventure-map-marker-active')?.focus();
    }
    setReturnedRoute(null);
  }, []);
  useEffect(() => {
    if (!returnedRoute) return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => { if (motion.matches || renderProfile.resolved === 'performance') finishRoute(); };
    sync();
    motion.addEventListener('change', sync);
    const timer = window.setTimeout(finishRoute, 1400);
    return () => { window.clearTimeout(timer); motion.removeEventListener('change', sync); };
  }, [returnedRoute, renderProfile.resolved, finishRoute]);
  const skipButton = useRef<HTMLButtonElement>(null);
  const finishSettlement = useCallback(() => {
    const button = skipButton.current;
    if (button && button === document.activeElement) {
      button.parentElement?.querySelector<HTMLButtonElement>('button:not(.adventure-settlement-skip):not(:disabled)')?.focus();
    }
    setSettlementSkipped(true);
  }, []);
  useEffect(() => {
    if (!repairComplete || settlementSkipped) return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onMotionChange = () => { if (motion.matches) finishSettlement(); };
    motion.addEventListener('change', onMotionChange);
    onMotionChange();
    const timer = window.setTimeout(finishSettlement, 1200);
    return () => {
      window.clearTimeout(timer);
      motion.removeEventListener('change', onMotionChange);
    };
  }, [repairComplete, settlementSkipped, finishSettlement]);
  const [baseline, setBaseline] = useState<ComputerState | null>(null);
  const [missionBase, setMissionBase] = useState<ComputerState | null>(null);
  const [observationCount, setObservationCount] = useState(0);
  const [wrongPredictionCount, setWrongPredictionCount] = useState(0);
  const [scanTarget, setScanTarget] = useState<SimulationComponentId>(missionByWorld[startingWorld].component);
  const [scanReceipts, setScanReceipts] = useState<ScanReceipt[]>([]);
  const [scanPulseId, setScanPulseId] = useState(0);
  const [landmarkCue, setLandmarkCue] = useState<AdventureLandmarkCue | null>(null);
  useEffect(() => {
    if (!landmarkCue) return;
    const timeout = window.setTimeout(() => {
      setLandmarkCue(current => current === landmarkCue ? null : current);
    }, 1800);
    return () => window.clearTimeout(timeout);
  }, [landmarkCue]);
  const [clearPulseId, setClearPulseId] = useState(0);
  const [clearPulseWorld, setClearPulseWorld] = useState<Mission['world'] | null>(null);
  useEffect(() => {
    if (clearPulseId === 0) return;
    const timeout = window.setTimeout(() => setClearPulseId(0), 900);
    return () => window.clearTimeout(timeout);
  }, [clearPulseId]);
  const [busXrayEnabled, setBusXrayEnabled] = useState(false);
  const [dronePosition, setDronePosition] = useState<[number, number]>([0, 0]);
  const [missionFailed, setMissionFailed] = useState(false);
  const [failureIntel, setFailureIntel] = useState<string | null>(null);
  const [finalScore, setFinalScore] = useState<number | null>(null);
  const [reviewRetest, setReviewRetest] = useState('');
  const [repairAttempted, setRepairAttempted] = useState(false);
  const [comparisonAttempt, setComparisonAttempt] = useState<MissionAttemptSummary | null>(null);
  const previousAttemptByWorld = useRef<Partial<Record<Mission['world'], MissionAttemptSummary>>>({});
  const [repairApproach, setRepairApproach] = useState<RepairApproach>('full');
  const [repairPreviewApproach, setRepairPreviewApproach] = useState<RepairApproach | null>(null);
  const [droneFlightPath, setDroneFlightPath] = useState<readonly (readonly [number, number])[]>([]);
  const [previousBestScore, setPreviousBestScore] = useState(0);
  const [rankedRunId, setRankedRunId] = useState<string | null>(null);
  const [rankedStatus, setRankedStatus] = useState('');
  const [rankedSubmitting, setRankedSubmitting] = useState(false);
  const [rankedVerified, setRankedVerified] = useState(false);
  const [checkpointRestored, setCheckpointRestored] = useState(false);
  const [staleCheckpointDiscarded, setStaleCheckpointDiscarded] = useState(false);
  const [checkpointHydrated, setCheckpointHydrated] = useState(false);
  const checkpointRestoreAttempted = useRef(false);
  const freshAdventureSave = useRef<boolean | null>(null);
  const firstRunGuideStarted = useRef(false);
  const busXrayManuallyChanged = useRef(false);
  const [firstRunGuideOpen, setFirstRunGuideOpen] = useState(false);
  const [hasPendingRankedReplay, setHasPendingRankedReplay] = useState(false);
  const pendingRankedReplay = useRef<WorldMissionReplay | null>(null);
  const replayCommands = useRef<TimedSimulationCommand[]>([]);
  const replayActions = useRef<MissionReplayAction[]>([]);
  const [replayOpen, setReplayOpen] = useState(false);
  const [replayTick, setReplayTick] = useState(0);
  const [replayPlaying, setReplayPlaying] = useState(false);
  const [replaySpeed, setReplaySpeed] = useState(1);
  const replayTickRef = useRef(replayTick);
  const [publishedCatalog, setPublishedCatalog] = useState<{ contentVersion: string; missions: AdventureMissionCopies; followUps: Partial<Record<string, AdventureFollowUp[]>> } | null>(null);
  const publishedMissionCopies = publishedCatalog?.missions ?? emptyMissionCopies;
  const activeContentVersion = useRef(BUILTIN_ADVENTURE_CONTENT_VERSION);
  const followUps = publishedCatalog?.followUps[selectedWorld] ?? [];
  const relationLabel: Record<AdventureFollowUp['relation'], string> = {
    practice: '精准擂台', diagnosis: '门诊', assembly: '整机挑战', defense: '硬件防线', 'boot-recovery': '启动密室',
  };
  useEffect(() => {
    if (!saveReady || checkpointRestoreAttempted.current) return;
    checkpointRestoreAttempted.current = true;
    const restored = restoreAdventureCheckpoint(checkpoint);
    if (restored && fingerprintStringsMatch(simulationFingerprint(restored.computer), simulationFingerprint(computer))) {
      startTransition(() => {
        setSelectedWorld(restored.missionId);
        setActiveMission(restored.missionSnapshot);
        activeContentVersion.current = restored.contentVersion;
        setActiveContentVersionForRun(restored.contentVersion);
        replayCommands.current = [...restored.commands];
        replayActions.current = [...restored.actions];
        onComputerChange(restored.computer);
        setMissionBase(restored.missionBase);
        setBaseline(restored.baseline);
        setPrepared(true);
        setPrediction(restored.prediction);
        setPredictionLocked(restored.predictionLocked);
        setPredictionResult(restored.predictionResult);
        setRepairApproach(restored.repairApproach);
        setScanTarget(restored.scanTarget);
        setScanReceipts(restored.scanReceipts);
        setDronePosition(restored.dronePosition);
        setObservationCount(restored.observationCount);
        setWrongPredictionCount(restored.wrongPredictionCount);
        setMissionFailed(restored.missionFailed);
        setFailureIntel(restored.failureIntel);
        setRepairAttempted(restored.repairAttempted);
        setRepairComplete(false);
        setCheckpointRestored(true);
      });
    } else if (restored) {
      startTransition(() => setStaleCheckpointDiscarded(true));
      onCheckpointChange(null);
    }
    startTransition(() => setCheckpointHydrated(true));
  }, [checkpoint, computer, onCheckpointChange, onComputerChange, saveReady]);

  useEffect(() => {
    if (!saveReady || !checkpointHydrated || freshAdventureSave.current !== null) return;
    freshAdventureSave.current = firstRunEligible && completedMissionIds.length === 0 &&
      Object.keys(worldMissionReplays).length === 0 && checkpoint === null && !checkpointRestored &&
      campaignComputer.activeWorld === 'overview' && campaignComputer.tick === 0;
  }, [firstRunEligible, campaignComputer.activeWorld, campaignComputer.tick, checkpoint, checkpointHydrated, checkpointRestored, completedMissionIds.length, saveReady, worldMissionReplays]);

  useEffect(() => {
    if (!saveReady || !checkpointHydrated || rankedSession.current) return;
    const nextCheckpoint = prepared && !repairComplete && !rankedRunId && activeMission && missionBase && baseline
      ? createAdventureCheckpoint({
          missionId: activeMission.world,
          contentVersion: activeContentVersion.current,
          missionSnapshot: activeMission,
          missionBase,
          computer,
          commands: replayCommands.current,
          actions: replayActions.current,
          prediction,
          predictionLocked,
          predictionResult,
          repairApproach,
          scanTarget,
          scanReceipts,
          dronePosition,
          observationCount,
          wrongPredictionCount,
          missionFailed,
          failureIntel,
          repairAttempted,
        })
      : null;
    onCheckpointChange(JSON.stringify(checkpoint) === JSON.stringify(nextCheckpoint) ? checkpoint : nextCheckpoint);
  }, [activeMission, baseline, checkpoint, checkpointHydrated, computer, dronePosition, failureIntel, missionBase, missionFailed, observationCount, onCheckpointChange, prediction, predictionLocked, predictionResult, prepared, repairApproach, repairAttempted, repairComplete, scanReceipts, scanTarget, saveReady, wrongPredictionCount, rankedRunId]);
  useEffect(() => {
    const controller = new AbortController();
    void fetchLatestAdventureMissions(missions.map((item) => item.world), controller.signal).then((catalog) => {
      if (catalog && !controller.signal.aborted) setPublishedCatalog(catalog);
    });
    return () => controller.abort();
  }, []);
  const candidateMission = useMemo(
    () => ({ ...missionByWorld[selectedWorld], ...(publishedMissionCopies[selectedWorld] ?? {}) }),
    [publishedMissionCopies, selectedWorld],
  );
  const mission = prepared && activeMission ? activeMission : candidateMission;
  const tacticalChoices = useMemo(() => {
    const choices = predictionChoicesByWorld[mission.world] ?? predictionOptions;
    return choices.includes(mission.expected) ? choices : [mission.expected, ...choices.filter((choice) => choice !== mission.expected).slice(0, 3)];
  }, [mission]);
  const missionTitleFor = (item: Mission) => prepared && activeMission?.world === item.world ? activeMission.name : publishedMissionCopies[item.world]?.name ?? item.name;
  const missionObjectiveFor = (item: Mission) => prepared && activeMission?.world === item.world ? activeMission.focus : publishedMissionCopies[item.world]?.focus ?? item.focus;
  const missionTitle = missionTitleFor(mission);
  const missionObjective = missionObjectiveFor(mission);
  const commitTelemetry = activeMission?.world === 'operatingSystem' && activeMission.virtualMemory && computer.pagingFile &&
      computer.metrics.memoryCommitChargeGb !== undefined && computer.metrics.memoryCommitLimitGb !== undefined
    ? {
      chargeGb: computer.metrics.memoryCommitChargeGb,
      limitGb: computer.metrics.memoryCommitLimitGb,
      physicalMemoryGb: activeMission.virtualMemory.physicalMemoryGb,
      pagingFileGb: computer.pagingFile.capacityGb,
      percent: computer.metrics.memoryCommitPercent ?? 0,
      blocked: computer.metrics.applicationLaunchBlocked === true,
    }
    : null;
  const activeBeaconPosition = useMemo(() => scanBeaconPosition(scanTarget), [scanTarget]);
  const savedReplay = worldMissionReplays[selectedWorld];
  useEffect(() => {
    if (!replayMissionTarget) return;
    const replay = worldMissionReplays[replayMissionTarget];
    if (replay && missions.some((mission) => mission.world === replayMissionTarget)) {
      startTransition(() => {
        setSelectedWorld(replayMissionTarget as Mission['world']);
        setReplayTick(replay.initialState.tick);
        setReplayPlaying(false);
        setReplayOpen(true);
      });
    }
    onReplayMissionOpened?.();
  }, [onReplayMissionOpened, replayMissionTarget, worldMissionReplays]);
  const replayedComputer = useMemo(() => replayOpen && savedReplay
    ? replaySimulationFrom(savedReplay.initialState, savedReplay.commands, replayTick).state
    : null, [replayOpen, replayTick, savedReplay]);
  const replayAction = useMemo(() => savedReplay
    ? savedReplay.actions.reduce<MissionReplayAction | null>((latest, action) => action.atTick <= replayTick ? action : latest, null)
    : null, [savedReplay, replayTick]);
  const replayDronePosition = useMemo<readonly [number, number]>(() => {
    if (!savedReplay) return [0, 0];
    const lastMove = savedReplay.actions.reduce<Extract<MissionReplayAction, { kind: 'move' }> | null>(
      (latest, action) => action.kind === 'move' && action.atTick <= replayTick ? action : latest, null,
    );
    return lastMove ? [lastMove.x, lastMove.z] : [0, 0];
  }, [savedReplay, replayTick]);
  const replayBeaconPosition = useMemo(() => {
    if (!savedReplay) return activeBeaconPosition;
    const upcomingScan = savedReplay.actions.find((action) => action.kind === 'scan' && action.atTick > replayTick);
    const lastScan = savedReplay.actions.reduce<Extract<MissionReplayAction, { kind: 'scan' }> | null>(
      (latest, action) => action.kind === 'scan' && action.atTick <= replayTick ? action : latest, null,
    );
    const component = upcomingScan?.kind === 'scan' ? upcomingScan.component : lastScan?.component;
    return component ? scanBeaconPosition(component) : activeBeaconPosition;
  }, [savedReplay, replayTick, activeBeaconPosition]);
  const replayDescription = replayAction ? replayAction.kind === 'move'
    ? '维修无人机正在穿越信号航线。'
    : replayAction.kind === 'scan' ? '扫描 ' + componentNames[replayAction.component] + '：' + replayAction.reading
      : replayAction.kind === 'lock' ? '锁定突入节点：' + replayAction.target
        : replayAction.kind === 'observation' ? '战场推演：' + replayAction.cause + (replayAction.correct ? '，信号匹配' : '，判断偏离')
          : '执行' + (replayAction.approach === 'full' ? '稳态修复' : '抢时抢修') + '方案。'
    : '行动开始，等待无人机部署。';
  const scanRoute = useMemo(() => mission.scanRoute ?? [mission.component], [mission]);
  const missionWindowTicks = missionWindowTicksForRoute(scanRoute);
  const remainingTicks = baseline ? Math.max(0, missionWindowTicks - (computer.tick - baseline.tick)) : missionWindowTicks;
  const predictionCorrect = predictionLocked && predictionResult === mission.expected && prediction === mission.expected;
  const observedComponents = useMemo(() => replayOpen ? [] : scanReceipts.map((receipt) => receipt.component), [replayOpen, scanReceipts]);
  const landmarkHint = landmarkScanHints[mission.world];
  const landmarkReceipt = landmarkHint && mission.component === mission.world && scanRoute.includes(landmarkHint.compare)
    ? scanReceipts.find(receipt => receipt.component === mission.component) : undefined;
  const repairTicks = repairApproach === 'field-patch' ? fieldPatchTicks : fullRepairTicks;
  const hasWindowForAction = !missionFailed && !repairComplete && remainingTicks >= simulationStepTicks * 2;
  const canRepair = predictionCorrect && !missionFailed && remainingTicks >= repairTicks;
  const beaconDistance = Math.hypot(dronePosition[0] - activeBeaconPosition[0], dronePosition[1] - activeBeaconPosition[1]);
  const remainingScanRoute = useMemo(() => scanReceipts.length < scanRoute.length ? scanRoute.slice(scanReceipts.length) : [scanTarget], [scanRoute, scanReceipts.length, scanTarget]);
  const scanPathSteps = droneMovesAlongRoute(dronePosition, remainingScanRoute);
  const remainingRequiredScans = Math.max(0, scanRoute.length - scanReceipts.length);
  const scanWindowReserve = simulationStepTicks * 2 + fieldPatchTicks + remainingRequiredScans * simulationStepTicks + scanPathSteps * droneMoveTicks;
  const canMoveDrone = prepared && !predictionLocked && !missionFailed && !repairComplete && remainingTicks >= scanWindowReserve + droneMoveTicks && scanPathSteps > 0;
  const canApproachScan = prepared && !predictionLocked && !missionFailed && !repairComplete && remainingTicks >= simulationStepTicks * 3;
  const [scanNotice, setScanNotice] = useState('');
  const tacticalAnswersRef = useRef<HTMLDivElement>(null);
  const mapLabels = useRef<Partial<Record<Mission['world'], HTMLButtonElement>>>({});
  const mapShell = useRef<HTMLElement>(null);
  const previousKeyboardStage = useRef('briefing');
  const keyboardInput = useRef(false);
  const pendingCrossCheckFocus = useRef(false);
  const pendingBriefingFocus = useRef(false);
  const replayReturnFocus = useRef<HTMLElement | null>(null);
  const replayDialog = useRef<HTMLDivElement>(null);
  const unlockedWorlds = missions.filter((item, index) => missionIsUnlocked(index, completedMissionIds, item.world)).map((item) => item.world);
  const nextUnlockWorld = missions.find((item, index) => !missionIsUnlocked(index, completedMissionIds, item.world))?.world ?? null;
  const availableScanTargets = scanCandidates.filter((component) => !scanReceipts.some((receipt) => receipt.component === component));
  const bestMissionScore = bestScores['world:' + selectedWorld] ?? 0;
  const nextRankTarget = nextRankTargetForScore(bestMissionScore);
  const pointsToNextRank = Math.max(0, nextRankTarget - bestMissionScore);
  const firstRankFloor = nextRankTargetForScore(0);
  const firstSprintTarget = nextRankTargetForScore(firstRankFloor);
  const firstSprintRank = rankForScore(firstSprintTarget);
  const rankProgress = rankProgressForScore(bestMissionScore);
  const projectedScore = scoreAdventureMission(repairApproach, wrongPredictionCount, observationCount, scanReceipts.length - scanRoute.length);
  const crossCheck = adventureCrossCheck(mission);
  const crossCheckReceipt = crossCheck ? scanReceipts.find((receipt) => receipt.component === crossCheck.component) : undefined;
  const networkScoutOutcome = mission.world === 'network' && crossCheck
    ? crossCheckReceipt ? '对照侦察' : scanReceipts.length > scanRoute.length ? '其他额外侦察' : '直达定位'
    : null;
  const tacticalGoals = adventureTacticalGoals({ wrongPredictions: wrongPredictionCount, extraScans: Math.max(0, scanReceipts.length - scanRoute.length), observations: observationCount, approach: repairApproach, complete: repairComplete,
    mission, scannedComponents: scanReceipts.map((receipt) => receipt.component) });
  const scoreRecovery = adventureScoreRecovery({ approach: repairApproach, wrongPredictions: wrongPredictionCount,
    observations: observationCount, extraScans: Math.max(0, scanReceipts.length - scanRoute.length) });
  const earnedTacticalGoals = new Set([
    ...(savedReplay ? replayTacticalGoals(savedReplay).filter((goal) => goal.achieved).map((goal) => goal.id) : []),
    ...tacticalGoals.filter((goal) => (completionCounts[tacticalGoalRecordKey(selectedWorld, goal.id)] ?? 0) > 0).map((goal) => goal.id),
  ]);
  const missionContract = evaluateMissionContract(mission, computer);
  const bootChainRecovery = (mission.world === 'firmware' || mission.world === 'driver') && repairComplete && baseline
    ? computer.events.find((event) =>
      event.tick > baseline.tick && event.kind === 'recovered' && event.code === 'boot-chain-failure')
    : undefined;
  const scansComplete = scanReceipts.length >= scanRoute.length;
  function dismissFirstRunGuide() {
    setFirstRunGuideOpen(false);
    if (firstRunGuideOpen && !busXrayManuallyChanged.current) setBusXrayEnabled(false);
  }

  function renderFirstRunGuide() {
    if (!firstRunGuideOpen || rankedRunId || replayOpen || missionFailed || !prepared) return null;
    const step = predictionCorrect ? 2 : scansComplete ? 1 : 0;
    const estimate = (approach: RepairApproach) =>
      scoreAdventureMission(approach, wrongPredictionCount, observationCount, Math.max(0, scanReceipts.length - scanRoute.length));
    const tip = [
      `下一处目标是 ${componentNames[scanTarget]}（已取证 ${scanReceipts.length} / ${scanRoute.length}）。点场景里发光信标，或 Tab 到“扫描${componentNames[scanTarget]}”后按 Enter；无人机会自动飞抵。每次扫描耗时 ${simulationStepTicks / 10} 秒，沿剩余路线飞行约 ${(scanPathSteps * droneMoveTicks / 10).toFixed(1)} 秒。`,
      `已收集 ${scanReceipts.length} 项证据。先比对读数，再在左侧选择最能解释异常的部件并锁定判断；误判后仍可改选。当前预计 ${projectedScore} 分，重复推演与额外扫描也会影响得分。`,
      `选择维修方案后按“执行维修并复测”。标准维修耗时 ${fullRepairTicks / 10} 秒，预计 ${estimate('full')} 分；快速维修耗时 ${fieldPatchTicks / 10} 秒，预计 ${estimate('field-patch')} 分。先看本关复测条件，再决定稳态或抢时。`,
    ][step];
    return <section className="adventure-first-run-guide" aria-label="首局远征简报">
      <div aria-live="polite" aria-atomic="true">
        <strong>{step + 1} / 3 · {['执行扫描', '判断根因', '维修复测'][step]}</strong>
        <p>{tip}</p>
      </div>
      <button type="button" onClick={dismissFirstRunGuide}>跳过引导</button>
    </section>;
  }
  const encounterActive = prepared && !missionFailed && !repairComplete;
  const keyboardStage = replayOpen ? 'replay'
    : repairComplete ? 'clear'
      : missionFailed ? 'failure'
        : !prepared ? 'briefing'
          : !scansComplete ? 'scan'
            : predictionCorrect ? 'repair' : 'diagnose';
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Tab' || event.key === 'Enter' || event.key === ' ') keyboardInput.current = true;
    };
    const onPointerDown = () => { keyboardInput.current = false; };
    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('pointerdown', onPointerDown, true);
    };
  }, []);
  useLayoutEffect(() => {
    if (!pendingCrossCheckFocus.current || !crossCheckReceipt) return;
    pendingCrossCheckFocus.current = false;
    const target = document.querySelector<HTMLElement>('.adventure-combat-options button:not(:disabled)');
    target?.focus({ preventScroll: true });
    if (target) target.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
  }, [crossCheckReceipt]);
  useLayoutEffect(() => {
    if (keyboardStage === 'briefing' && pendingBriefingFocus.current) {
      pendingBriefingFocus.current = false;
      previousKeyboardStage.current = keyboardStage;
      const target = document.querySelector<HTMLElement>('.adventure-map-objective > .primary-button:not(:disabled)');
      target?.focus({ preventScroll: true });
      if (target) {
        const rect = target.getBoundingClientRect();
        if (rect.top < 0 || rect.bottom > window.innerHeight) target.scrollIntoView({ block: 'nearest', behavior: 'instant' });
      }
      return;
    }
    if (previousKeyboardStage.current === keyboardStage) return;
    const previousStage = previousKeyboardStage.current;
    previousKeyboardStage.current = keyboardStage;
    if (previousStage === 'replay' && keyboardStage !== 'replay') {
      const returnTarget = replayReturnFocus.current;
      replayReturnFocus.current = null;
      returnTarget?.focus({ preventScroll: true });
      return;
    }
    if (keyboardStage === 'replay') {
      replayReturnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    }
    const selector = keyboardStage === 'scan' ? '.adventure-required-scan button:not(:disabled)'
      : keyboardStage === 'diagnose' ? '.adventure-combat-options button:not(:disabled)'
        : keyboardStage === 'repair' ? '.adventure-repair-plans button[aria-pressed="true"]'
          : keyboardStage === 'failure' ? '.adventure-redeploy:not(:disabled)'
            : keyboardStage === 'clear' ? '.adventure-clear-actions button:not(.adventure-settlement-skip):not(:disabled)'
              : keyboardStage === 'replay' ? '.adventure-replay-shade button[aria-label="关闭回放"]'
                : null;
    if (!selector) return;
    const target = document.querySelector<HTMLElement>(selector);
    target?.focus({ preventScroll: true });
    if (target && keyboardInput.current) {
      const rect = target.getBoundingClientRect();
      if (rect.top < 0 || rect.bottom > window.innerHeight || rect.left < 0 || rect.right > window.innerWidth) {
        target.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
      }
    }
  }, [keyboardStage, selectedWorld]);
  useEffect(() => {
    if (!replayOpen) return;
    function handleReplayKeys(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        setReplayOpen(false);
        setReplayPlaying(false);
        return;
      }
      if (event.key !== 'Tab' || !replayDialog.current) return;
      const controls = [...replayDialog.current.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled)')]
        .filter((element) => element.getClientRects().length > 0);
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (!first || !last) return;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener('keydown', handleReplayKeys);
    return () => document.removeEventListener('keydown', handleReplayKeys);
  }, [replayOpen]);
  const currentReplayContentVersion = activeContentVersionForRun;
  const ghostReplay = useMemo(() => !baseline || !encounterActive || replayOpen ? null : getComparableGhostReplay(savedReplay, {
    missionId: selectedWorld,
    contentVersion: currentReplayContentVersion,
    missionSnapshot: activeMission ?? mission,
    initialState: baseline,
    ranked: Boolean(rankedRunId),
  }), [activeMission, baseline, currentReplayContentVersion, encounterActive, mission, rankedRunId, replayOpen, savedReplay, selectedWorld]);
  const ghostDronePosition = useMemo<readonly [number, number] | null>(() => {
    return ghostReplay ? replayDronePositionAtTick(ghostReplay, computer.tick) : null;
  }, [computer.tick, ghostReplay]);
  const ghostDronePath = useMemo<readonly (readonly [number, number])[]>(() => {
    return ghostReplay ? replayDroneMovePath(ghostReplay) : [];
  }, [ghostReplay]);
  const currentAttempt: MissionAttemptSummary = {
    seed: baseline?.seed ?? computer.seed,
    passed: repairComplete,
    score: repairComplete ? finalScore : null,
    approach: repairApproach,
    approachApplied: repairAttempted,
    wrongPredictions: wrongPredictionCount,
    observations: observationCount,
    extraScans: Math.max(0, scanReceipts.length - scanRoute.length),
    failureIntel,
  };

  const recordMissionAttempt = useCallback((passed: boolean, score: number | null, intel: string | null, approachApplied: boolean, errors = wrongPredictionCount) => {
    if (!baseline) return;
    const previous = previousAttemptByWorld.current[selectedWorld];
    setComparisonAttempt(previous?.seed === baseline.seed ? previous : null);
    previousAttemptByWorld.current[selectedWorld] = {
      seed: baseline.seed,
      passed,
      score,
      approach: repairApproach,
      approachApplied,
      wrongPredictions: errors,
      observations: observationCount,
      extraScans: Math.max(0, scanReceipts.length - scanRoute.length),
      failureIntel: intel,
    };
  }, [baseline, observationCount, repairApproach, scanReceipts.length, scanRoute.length, selectedWorld, wrongPredictionCount]);

  const moveDrone = useCallback((dx: number, dz: number) => {
    if (!canMoveDrone) return;
    const destination = droneMovePosition(dronePosition, dx, dz);
    setDronePosition(destination);
    setDroneFlightPath([]);
    const advanced = advanceSimulation(computer, droneMoveTicks);
    replayActions.current.push({ kind: 'move', atTick: advanced.tick, x: destination[0], z: destination[1] });
    onComputerChange(advanced);
    if (baseline) {
      const ticksRemainingAfterMove = missionWindowTicks - (advanced.tick - baseline.tick);
      const movesStillNeeded = droneMovesAlongRoute(destination, remainingScanRoute);
      const scansStillNeeded = Math.max(0, scanRoute.length - scanReceipts.length);
      const minimumClearTime = simulationStepTicks * 2 + fieldPatchTicks + scansStillNeeded * simulationStepTicks + movesStillNeeded * droneMoveTicks;
      if (ticksRemainingAfterMove <= 0 || (scansStillNeeded > 0 && ticksRemainingAfterMove < minimumClearTime)) {
        const remainingSeconds = Math.max(0, Math.ceil(ticksRemainingAfterMove / 10));
        const minimumSeconds = Math.ceil(minimumClearTime / 10);
        const intel = scansStillNeeded > 0
          ? '侦察路线超出时间预算：还需扫描 ' + scansStillNeeded + ' 个信标并移动 ' + movesStillNeeded + ' 段，至少需要 ' + minimumSeconds + ' 秒；移动后只剩 ' + remainingSeconds + ' 秒。复仇时沿信标航线直走，扫描完再锁定。'
          : '行动窗口已耗尽：移动后只剩 ' + remainingSeconds + ' 秒，不足以完成判断与复测。复仇时少绕路，并为突入和复测留出时间。';
        setFailureIntel(intel);
        dismissFirstRunGuide();
        setMissionFailed(true);
        recordMissionAttempt(false, null, intel, false);
      }
    }
  }, [canMoveDrone, dronePosition, computer, onComputerChange, baseline, scanRoute, remainingScanRoute, missionWindowTicks, scanReceipts.length, recordMissionAttempt]);

  function selectWorld(world: Mission['world']) {
    const targetIndex = missions.findIndex((item) => item.world === world);
    if (targetIndex < 0 || !missionIsUnlocked(targetIndex, completedMissionIds, world)) return;
    if (repairComplete && !replayOpen && !routeShown.current && Math.abs(targetIndex - missions.findIndex(item => item.world === selectedWorld)) === 1 && world !== selectedWorld && renderProfile.resolved !== 'performance' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      routeShown.current = true;
      setReturnedRoute({ from: selectedWorld, to: world });
    } else {
      setReturnedRoute(null);
    }
    dismissFirstRunGuide();
    setCheckpointRestored(false);
    setReplayOpen(false);
    setReplayPlaying(false);
    setRankedRunId(null);
    setRankedStatus('');
    setRankedVerified(false);
    pendingRankedReplay.current = null;
    setHasPendingRankedReplay(false);
    setSelectedWorld(world);
    setReminderPracticeWorld(null);
    setDronePosition([0, 0]);
    setDroneFlightPath([]);
    setRepairPreviewApproach(null);
    setActiveMission(null);
    setPrediction('');
    setScanNotice('');
    setPredictionLocked(false);
    setPredictionResult(null);
    setPrepared(false);
    setRepairComplete(false);
    setBaseline(null);
    setMissionBase(null);
    setObservationCount(0);
    setWrongPredictionCount(0);
    setScanTarget((missionByWorld[world].scanRoute ?? [missionByWorld[world].component])[0]);
    setScanReceipts([]);
    setLandmarkCue(null);
    setMissionFailed(false);
    setFailureIntel(null);
    setFinalScore(null);
    setRepairAttempted(false);
    setComparisonAttempt(null);
    setRepairApproach('full');
    leaveRankedComputer();
    onCampaignComputerChange(applySimulationCommand(campaignComputer, { type: 'switch-world', world }).state);
  }

  function startMission(source: ComputerState, missionToStart: Mission = mission, contentVersion = publishedCatalog?.contentVersion ?? BUILTIN_ADVENTURE_CONTENT_VERSION) {
    setReviewRetest('');
    setCheckpointRestored(false);
    setStaleCheckpointDiscarded(false);
    setActiveMission(missionToStart);
    activeContentVersion.current = contentVersion;
    setActiveContentVersionForRun(contentVersion);
    replayCommands.current = [];
    replayActions.current = [];
    setReplayOpen(false);
    setReplayPlaying(false);
    const next = startAdventureMission(source, missionToStart);
    onComputerChange(next);
    setDronePosition([0, 0]);
    setDroneFlightPath([]);
    setRepairPreviewApproach(null);
    setPrepared(true);
    setRepairComplete(false);
    setPrediction('');
    setScanNotice('');
    setPredictionLocked(false);
    setPredictionResult(null);
    setBaseline(next);
    setObservationCount(0);
    setWrongPredictionCount(0);
    setScanTarget((missionToStart.scanRoute ?? [missionToStart.component])[0]);
    setScanReceipts([]);
    setLandmarkCue(null);
    setMissionFailed(false);
    setFailureIntel(null);
    setFinalScore(null);
    setRepairAttempted(false);
    setComparisonAttempt(previousAttemptByWorld.current[missionToStart.world]?.seed === next.seed ? previousAttemptByWorld.current[missionToStart.world] ?? null : null);
    setRepairApproach('full');
    setPreviousBestScore(bestScores['world:' + selectedWorld] ?? 0);
  }

  function prepareMission() {
    routeShown.current = false;
    leaveRankedComputer();
    setRankedRunId(null);
    setRankedStatus('');
    setRankedVerified(false);
    pendingRankedReplay.current = null;
    setHasPendingRankedReplay(false);
    if (freshAdventureSave.current && !firstRunGuideStarted.current) {
      firstRunGuideStarted.current = true;
      setFirstRunGuideOpen(true);
      if (!busXrayManuallyChanged.current) setBusXrayEnabled(true);
    }
    setMissionBase(campaignComputer);
    startMission(campaignComputer);
  }

  async function prepareRankedMission() {
    dismissFirstRunGuide();
    setRankedStatus('正在向赛季服务器申请正式挑战…');
    try {
      const run = await createAdventureRun(selectedWorld);
      if (run.worldId !== selectedWorld || run.mission.world !== selectedWorld) throw new Error('服务器挑战区域与当前航线不一致');
      freshAdventureSave.current = false;
      const base = createComputerState(run.seed, 'game-1080p');
      rankedSession.current = true;
      setRankedComputer(base);
      setRankedRunId(run.id);
      setRankedVerified(false);
      pendingRankedReplay.current = null;
    setHasPendingRankedReplay(false);
      setMissionBase(base);
      setRankedStatus('正式排位已开始 · 本局操作将在服务器复算');
      startMission(base, run.mission, run.contentVersion);
    } catch (error) {
      setRankedStatus(error instanceof ApiError && error.status === 401 ? '排位需要登录账号。' : '无法创建正式排位：' + (error instanceof Error ? error.message : '服务暂不可用'));
      if (error instanceof ApiError && error.status === 401) onRequireLogin();
    }
  }

  async function submitRankedResult() {
    const runId = rankedRunId;
    const replay = pendingRankedReplay.current;
    if (!runId || !replay || rankedSubmitting) return;
    setRankedSubmitting(true);
    setRankedStatus('正在复算本局操作并提交赛季榜…');
    try {
      const verified = await completeAdventureRun(runId, replay.actions);
      if (!verified.verified || verified.score !== replay.score ||
          verified.finalTick !== replay.finalTick || !fingerprintsMatch(verified.finalFingerprint, replay.finalFingerprint)) {
        throw new Error('服务器复算结果与本机战报不一致，成绩未计入榜单');
      }
      recordMissionCompletion(replay.missionId, verified.score, {
        ...replay,
        score: verified.score,
        finalTick: verified.finalTick,
        finalFingerprint: verified.finalFingerprint,
      });
      setRankedStatus('✓ 服务器验分通过 · 已计入赛季排行榜');
      setRankedVerified(true);
      setRankedRunId(null);
      pendingRankedReplay.current = null;
    setHasPendingRankedReplay(false);
    } catch (error) {
      setRankedStatus('正式成绩暂未确认：' + (error instanceof Error ? error.message : '网络错误') + '。可重试提交。');
      if (error instanceof ApiError && error.status === 401) onRequireLogin();
    } finally {
      setRankedSubmitting(false);
    }
  }

  function restartMission() {
    dismissFirstRunGuide();
    const source = missionBase ?? computer;
    onComputerChange(source);
    startMission(source, activeMission ?? mission, activeContentVersion.current);
  }

  function scanComponent() {
    if (!baseline || !canApproachScan || scanReceipts.some((receipt) => receipt.component === scanTarget)) return;
    if (remainingRequiredScans > 0 && scanTarget !== remainingScanRoute[0]) return;
    let position = dronePosition;
    let state = computer;
    const flight: Array<{ kind: 'move'; atTick: number; x: number; z: number }> = [];
    while (Math.hypot(position[0] - activeBeaconPosition[0], position[1] - activeBeaconPosition[1]) > scanInteractionRadius) {
      const remaining = missionWindowTicks - (state.tick - baseline.tick);
      const reserve = simulationStepTicks * 2 + fieldPatchTicks + remainingRequiredScans * simulationStepTicks + droneMovesAlongRoute(position, remainingScanRoute) * droneMoveTicks;
      if (remaining < simulationStepTicks * 3 + droneMoveTicks || (remainingRequiredScans > 0 && remaining < reserve + droneMoveTicks)) {
        setScanNotice('剩余时间不足，无法飞抵并扫描。');
        return;
      }
      const destination = nextDronePosition(position, activeBeaconPosition);
      if (!destination) {
        setScanNotice('无人机未能抵达信标，请手动调整位置。');
        return;
      }
      position = destination;
      state = advanceSimulation(state, droneMoveTicks);
      flight.push({ kind: 'move', atTick: state.tick, x: position[0], z: position[1] });
    }
    setScanNotice('');
    setDronePosition(position);
    setDroneFlightPath(flight.map((step) => [step.x, step.z] as const));
    replayActions.current.push(...flight);
    const advanced = advanceSimulation(state, simulationStepTicks);
    const inspectCommand: SimulationCommand = { type: 'inspect', component: scanTarget };
    replayCommands.current.push({ atTick: advanced.tick, command: inspectCommand });
    const next = applySimulationCommand(advanced, inspectCommand).state;
    const reading = readMissionScan(scanTarget, next);
    if (keyboardInput.current && scanTarget === crossCheck?.component) pendingCrossCheckFocus.current = true;
    replayActions.current.push({ kind: 'scan', atTick: next.tick, component: scanTarget, reading });
    setScanPulseId((pulseId) => pulseId + 1);
    if (scanTarget === selectedWorld && isFeedbackLandmark(selectedWorld)) {
      setLandmarkCue({ world: selectedWorld, phase: 'scan' });
    }
    onComputerChange(next);
    playGameSfx('scan');
    setScanReceipts((receipts) => [...receipts, {
      component: scanTarget,
      health: next.components[scanTarget].health,
      tick: next.tick,
      reading,
    }]);
    const routeTarget = scanRoute[scanReceipts.length + 1];
    const nextTarget = routeTarget ?? availableScanTargets.find((component) => component !== scanTarget);
    if (nextTarget) setScanTarget(nextTarget);
  }

  function runObservation(prediction: string) {
    if (!baseline || !prepared || predictionLocked || !scansComplete || !hasWindowForAction) return;
    setPrediction(prediction);
    setPredictionLocked(true);
    replayActions.current.push({ kind: 'lock', atTick: computer.tick, target: prediction });
    const next = advanceSimulation(computer, simulationStepTicks);
    onComputerChange(next);
    const cause = identifyMissionCause(next);
    const nextObservationCount = observationCount + 1;
    const correct = prediction === mission.expected && cause === mission.expected;
    playGameSfx(correct ? 'correct' : 'blocked');
    replayActions.current.push({ kind: 'observation', atTick: next.tick, cause, correct });
    const ticksRemainingAfterScan = Math.max(0, missionWindowTicks - (next.tick - baseline.tick));
    setObservationCount(nextObservationCount);
    setPredictionResult(cause);
    if (!correct) {
      if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        document.querySelector<HTMLElement>('.adventure-map-art-encounter')?.animate([
          { transform: 'translate3d(0, 0, 0)' },
          { transform: 'translate3d(-2px, 1px, 0)' },
          { transform: 'translate3d(2px, -1px, 0)' },
          { transform: 'translate3d(-1px, 0, 0)' },
          { transform: 'translate3d(0, 0, 0)' },
        ], { duration: 190, easing: 'ease-out' });
      }
      setWrongPredictionCount((count) => count + 1);
      setPredictionLocked(false);
      if (ticksRemainingAfterScan < simulationStepTicks * 2) {
        const intel = '突入判断偏离：你锁定了 ' + prediction + '，但现场信号指向 ' + cause + '；窗口只剩 ' + Math.max(0, Math.ceil(ticksRemainingAfterScan / 10)) + ' 秒，不足以继续修复。复仇时先对照已扫描证据，再锁定目标。';
        setFailureIntel(intel);
        dismissFirstRunGuide();
        setMissionFailed(true);
        recordMissionAttempt(false, null, intel, false, wrongPredictionCount + 1);
      }
    } else if (ticksRemainingAfterScan < fieldPatchTicks) {
      const intel = '根因判断正确，但只剩 ' + Math.max(0, Math.ceil(ticksRemainingAfterScan / 10)) + ' 秒，连抢时维修和固定工况复测都无法完成。复仇时少推进一步，为修复留足时间。';
      setFailureIntel(intel);
      dismissFirstRunGuide();
      setMissionFailed(true);
      recordMissionAttempt(false, null, intel, false);
    }
  }

  function repairAndRetest() {
    if (!canRepair || !baseline) return;
    setRepairAttempted(true);
    const repairCommands = missionApproachCommands(mission, repairApproach);
    let repaired = computer;
    for (const command of repairCommands) {
      replayCommands.current.push({ atTick: repaired.tick, command });
      repaired = applySimulationCommand(repaired, command).state;
    }
    replayActions.current.push({ kind: 'repair', atTick: computer.tick, approach: repairApproach });
    const next = advanceSimulation(repaired, repairTicks);
    onComputerChange(next);
    const signalsCleared = missionSignalsCleared(next);
    const contractAfterRepair = evaluateMissionContract(mission, next);
    const passed = signalsCleared && contractAfterRepair.passed;
    if (isFeedbackLandmark(selectedWorld)) {
      setLandmarkCue({ world: selectedWorld, phase: passed ? 'passed' : 'failed' });
    }
    setSettlementSkipped(renderProfile.resolved === 'performance' || window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    setRepairComplete(passed);
    if (!passed) {
      playGameSfx('blocked');
      const intel = !signalsCleared
        ? '修复复测仍有异常信号：' + identifyMissionCause(next) + '。复仇时先排除这条根因，再执行复测。'
        : '异常信号已清除，但通关契约“' + contractAfterRepair.title + '”未达成：当前 ' + contractAfterRepair.current + '，目标 ' + contractAfterRepair.target + '。复仇时先盯住契约读数再修复。';
      setFailureIntel(intel);
      dismissFirstRunGuide();
      setMissionFailed(true);
      recordMissionAttempt(false, null, intel, true);
      return;
    }
    playGameSfx('repair');
    const routeTarget = missions[missions.findIndex(item => item.world === selectedWorld) + 1];
    if (!rankedRunId && !replayOpen && routeTarget && renderProfile.resolved !== 'performance' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      routeShown.current = true;
      setReturnedRoute({ from: selectedWorld, to: routeTarget.world });
    }
    setReviewRetest(contractAfterRepair.current);
    dismissFirstRunGuide();
    const score = scoreAdventureMission(repairApproach, wrongPredictionCount, observationCount, scanReceipts.length - scanRoute.length);
    if (renderProfile.resolved !== 'performance' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setClearPulseWorld(selectedWorld);
      setClearPulseId((pulseId) => pulseId + 1);
    }
    setFinalScore(score);
    recordMissionAttempt(true, score, null, true);
    const replay: WorldMissionReplay = {
      missionId: selectedWorld,
      rulesVersion: ADVENTURE_RULES_VERSION,
      contentVersion: activeContentVersion.current,
      missionSnapshot: activeMission ?? mission,
      score,
      approach: repairApproach,
      initialState: baseline,
      commands: [...replayCommands.current],
      actions: [...replayActions.current],
      finalTick: next.tick,
      finalFingerprint: simulationFingerprint(next),
      createdAt: Date.now(),
    };
    if (rankedRunId) {
      pendingRankedReplay.current = replay;
      setHasPendingRankedReplay(true);
      void submitRankedResult();
      return;
    }
    recordMissionCompletion(selectedWorld, score, replay);
  }

  function resetComputer() {
    dismissFirstRunGuide();
    setCheckpointRestored(false);
    leaveRankedComputer();
    onCampaignComputerChange(createComputerState(51029, 'game-1080p'));
    setSelectedWorld('cpu');
    setActiveMission(null);
    setPrediction('');
    setScanNotice('');
    setPredictionLocked(false);
    setPredictionResult(null);
    setPrepared(false);
    setRepairComplete(false);
    setBaseline(null);
    setMissionBase(null);
    setObservationCount(0);
    setWrongPredictionCount(0);
    setScanTarget('cpu');
    setScanReceipts([]);
    setMissionFailed(false);
    setFailureIntel(null);
    setFinalScore(null);
    setRepairApproach('full');
    setRankedRunId(null);
    setRankedStatus('');
    setRankedVerified(false);
    pendingRankedReplay.current = null;
    setHasPendingRankedReplay(false);
  }

  const events = computer.events.slice(-4).reverse();
  const selectedMissionIndex = missions.findIndex((item) => item.world === selectedWorld);
  const nextMission = missions[selectedMissionIndex + 1];
  const isCampaignFinale = repairComplete && !nextMission && missions.every((item) => completedMissionIds.includes(item.world) || item.world === selectedWorld);
  const currentChapter = chapterForWorld(selectedWorld);
  const currentNarrativeChapter = narrativeChapter(currentChapter.number);
  const currentNarrativeChoice = currentNarrativeChapter ? narrativeRoutes[currentNarrativeChapter] : undefined;
  const previousNarrativeChapter = adventureChapters
    .slice(0, adventureChapters.indexOf(currentChapter))
    .reverse().find(chapter => {
      const number = narrativeChapter(chapter.number);
      return number && chapter.worlds.every(world => completedMissionIds.includes(world)) && Boolean(narrativeRoutes[number]);
    });
  const previousNarrativeNumber = previousNarrativeChapter && narrativeChapter(previousNarrativeChapter.number);
  const previousNarrativeChoice = previousNarrativeNumber && narrativeRoutes[previousNarrativeNumber];
  const chapterNarrativeComplete = currentChapter.worlds.every(world => completedMissionIds.includes(world));
  const victoryNextWorld = nextMission && unlockedWorlds.includes(nextMission.world) ? nextMission.world : null;
  const victoryTitles = Object.fromEntries(missions
    .filter((item) => completedMissionIds.includes(item.world) || item.world === victoryNextWorld)
    .map((item) => [item.world, missionTitleFor(item)]));
  const campaignRadioLine = missionFailed
    ? '小麦：失守情报已回传。把这次的扫描记录带上，换一条行动路线再来。'
    : repairComplete
      ? isCampaignFinale
        ? '小麦：十三座信标全部点亮——噪潮巨鳐失去了寄生的链路，正在撤出主板群岛。'
        : '小麦：信标重新亮起来了，岛与岛之间的航线已接通。下一站坐标同步完成。'
      : completedMissionIds.includes(selectedWorld)
        ? '小麦：本区航线已经归队。想刷新段位的话，换一套行动节奏再战。'
        : !prepared
          ? `小麦：点亮${componentNames[mission.component]}信标，派米卡扫描故障线索。`
          : adventureDispatch[selectedWorld];

  useEffect(() => {
    replayTickRef.current = replayTick;
  }, [replayTick]);

  useEffect(() => {
    if (!replayOpen || !replayPlaying || !savedReplay) return;
    const startTick = replayTickRef.current;
    let clock: ReplayClock = { elapsedMs: 0, lastTime: document.hidden ? null : performance.now() };
    let frame = 0;
    let paintedBucket = 0;
    const onVisibilityChange = () => {
      clock = { ...clock, lastTime: document.hidden ? null : performance.now() };
    };
    const advance = (now: number) => {
      const sample = sampleReplayClock(clock, now, !document.hidden, startTick, savedReplay.finalTick, replaySpeed);
      clock = sample.clock;
      const bucket = Math.floor(sample.clock.elapsedMs / 100);
      // Keep the expensive replay reconstruction at the existing 10 Hz display rate.
      if (bucket !== paintedBucket || sample.complete) {
        paintedBucket = bucket;
        setReplayTick(sample.tick);
      }
      if (sample.complete) {
        setReplayPlaying(false);
        return;
      }
      frame = window.requestAnimationFrame(advance);
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    frame = window.requestAnimationFrame(advance);
    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [replayOpen, replayPlaying, savedReplay, replaySpeed]);

  useEffect(() => {
    if (!encounterActive) return;
    const directions: Record<string, [number, number]> = {
      ArrowUp: [0, -1], w: [0, -1], ArrowDown: [0, 1], s: [0, 1],
      ArrowLeft: [-1, 0], a: [-1, 0], ArrowRight: [1, 0], d: [1, 0],
    };
    function handleKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || target.closest('input, select, textarea'))) return;
      const direction = directions[event.key] ?? directions[event.key.toLowerCase()];
      if (!direction) return;
      event.preventDefault();
      moveDrone(direction[0], direction[1]);
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [encounterActive, moveDrone]);
  const currentMissionGuide = (() => {
    if (!scansComplete) {
      return {
        title: `步骤 1/3 · 扫描故障线索（${scanReceipts.length}/${scanRoute.length}）`,
        body: `点击发光信标，让无人机飞去扫描${componentNames[scanTarget]}。线索可随时查看，阅读不会消耗行动预算。`,
      };
    }
    if (predictionResult !== null && !predictionCorrect && !predictionLocked) {
      const observedCause = componentNames[predictionResult as SimulationComponentId] ?? predictionResult;
      return { title: '判断未匹配 · 返回第 2 步', body: `模拟指向${observedCause}。改选目标后再验证。` };
    }
    if (!predictionLocked) {
      return { title: '步骤 2/3 · 判断故障部件', body: '对照证据选择故障部件，系统会立即推演。' };
    }
    if (!canRepair) {
      return {
        title: '剩余时间不足',
        body: remainingTicks < fieldPatchTicks
          ? '行动窗口不足，重新部署并减少绕路与误判。'
          : '剩余时间不够稳态维修，切换抢时方案。',
      };
    }
    return {
      title: '步骤 3/3 · 维修并复测',
      body: `选择${repairApproach === 'full' ? '稳态' : '抢时'}方案，完成维修复测。`,
    };
  })();
  const droneControlPanel = (
    <div className="adventure-drone-controls" role="group" aria-label="维修无人机移动控制">
              <span>移动 · WASD/方向键</span>
              <button type="button" aria-label="无人机向上移动" onClick={() => moveDrone(0, -1)} disabled={!canMoveDrone}>W</button>
              <button type="button" aria-label="无人机向左移动" onClick={() => moveDrone(-1, 0)} disabled={!canMoveDrone}>A</button>
              <button type="button" aria-label="无人机向下移动" onClick={() => moveDrone(0, 1)} disabled={!canMoveDrone}>S</button>
              <button type="button" aria-label="无人机向右移动" onClick={() => moveDrone(1, 0)} disabled={!canMoveDrone}>D</button>
              <span role="status" aria-live="polite">{beaconDistance <= scanInteractionRadius ? '已到达扫描点' : '距扫描点 ' + beaconDistance.toFixed(1) + ' m'}</span>
            </div>
  );

  return (
    <section className={'adventure-page' + (encounterActive ? ' adventure-page-combat' : '')} aria-labelledby="adventure-title">
      <header className="adventure-header">
        <div>
          <div className="eyebrow"><span className="eyebrow-line" /> 硬件远征 · 第{currentChapter.number}章</div>
          <h1 id="adventure-title">主板群岛</h1>
          <p>航线被异常信号切断。带领维修小队登岛，在危机扩散前夺回核心节点。</p>
        </div>
        <button className="text-button" onClick={resetComputer}>重整初始战区</button>
      </header>
      {checkpointRestored && <div className="adventure-save-status" role="status">战役进度已恢复 · {missionTitle} · 已找回当前设备状态、侦察记录与行动判断。</div>}
      {staleCheckpointDiscarded && <div className="adventure-save-status" role="status">整机状态已在其他玩法更新 · 旧战役断点已清除，当前设备状态保留。重新部署可从这台虚拟电脑继续。</div>}

      <section ref={mapShell} tabIndex={-1} className={'adventure-map-shell' + (returnedRoute ? ' adventure-settlement-map-return' : '')} aria-label={missionFailed ? `主板群岛战役地图，${missionTitle}岛屿行动失败，已出现红色断流告警。` : "主板群岛战役地图"}>
        {missionFailed && <span className="sr-only" role="status">{missionTitle}岛屿上局失守；地图已标出故障线路。立即复仇后故障标记清除。</span>}
        <div className={"adventure-map-toolbar" + (encounterActive ? " adventure-map-toolbar-encounter" : "")}>
          <div><span>PC WORLD · 主板群岛</span><strong>{completedMissionIds.length} / {missions.length} 个岛屿已夺回</strong></div>
          <div className="adventure-map-progress"><i style={{ width: (completedMissionIds.length / missions.length * 100) + '%' }} /></div>
          <span className="adventure-map-chapter">第 {currentChapter.number} 章 · {currentChapter.title}</span>
          <button type="button" className="adventure-map-xray" aria-pressed={busXrayEnabled} onClick={() => { busXrayManuallyChanged.current = true; setBusXrayEnabled((enabled) => !enabled); }} title={predictionCorrect || repairComplete ? '已锁定本局侦察路线；修复后线路会恢复为绿色' : '显示整机的数据、供电、启动和散热连接；锁定正确病因后高亮本局线路'}>
            <span aria-hidden="true">◎</span> 总线透视 <b>{busXrayEnabled ? 'ON' : 'OFF'}</b>
          </button>
        </div>
        {!encounterActive && !replayOpen && <AdventureDueTransferReminders
          accessibleWorlds={unlockedWorlds.filter(world => completedMissionIds.includes(world))}
          titles={Object.fromEntries(missions.filter(item => unlockedWorlds.includes(item.world)).map(item => [item.world, missionTitleFor(item)]))}
          onVisit={world => {
            pendingBriefingFocus.current = false;
            selectWorld(world);
            setReminderPracticeWorld(world);
          }}
        />}
        <div className={'adventure-map-art' + (encounterActive ? ' adventure-map-art-encounter' : '')}>
          {returnedRoute && <button ref={routeSkipButton} type="button" className="adventure-route-skip" onClick={finishRoute}>跳过航线点亮</button>}
          <AdventureMapScene landmarkCue={replayOpen ? null : landmarkCue} returnedRoute={returnedRoute} selected={selectedWorld} completed={completedMissionIds} unlockedWorlds={unlockedWorlds} nextUnlockWorld={nextUnlockWorld} failedWorld={missionFailed ? selectedWorld : null} repairApproach={replayOpen && savedReplay ? savedReplay.approach : repairPreviewApproach ?? repairApproach} onSelect={selectWorld} focus={encounterActive || replayOpen} dronePosition={replayOpen ? replayDronePosition : dronePosition} droneFlightPath={!replayOpen ? droneFlightPath : undefined} beaconPosition={replayOpen ? replayBeaconPosition : activeBeaconPosition} scanPulseId={scanPulseId} clearPulseId={clearPulseId} clearPulseWorld={clearPulseWorld} scannedBeaconPosition={!replayOpen && scanReceipts.length > 0 ? scanBeaconPosition(scanReceipts[scanReceipts.length - 1].component) : undefined} labels={mapLabels} onScanBeacon={encounterActive && !scansComplete && !replayOpen ? scanComponent : undefined} busXray={busXrayEnabled} traceComponents={scanRoute} traceRevealed={predictionCorrect || repairComplete} traceCompleted={repairComplete || completedMissionIds.includes(selectedWorld)} observedComponents={observedComponents} judgmentPulseId={replayOpen ? 0 : observationCount} judgmentAccepted={predictionCorrect || repairComplete} ghostDronePosition={ghostDronePosition} ghostDronePath={ghostDronePath} />
          {encounterActive && <div className="adventure-combat-tactical-bar" aria-label="战区战术信息">
            <div className="adventure-tactical-mission"><span>CH {String(currentChapter.number).padStart(2, '0')} · {selectedWorld.toUpperCase()}</span><strong>{missionTitle}</strong><small>{currentMissionGuide.title}</small></div>
            <div className="adventure-tactical-telemetry" aria-label={`稳定性 ${Math.round(computer.metrics.stabilityScore)}%，CPU ${Math.round(computer.metrics.cpuUtilization)}%，GPU ${Math.round(computer.metrics.gpuUtilization)}%，${Math.round(computer.metrics.fps)} 帧每秒`}>
              <span className="adventure-tactical-stability"><b>{Math.round(computer.metrics.stabilityScore)}<small>%</small></b><i><em style={{ width: computer.metrics.stabilityScore + '%' }} /></i></span>
              <span className="adventure-tactical-load"><b>CPU</b><i><em style={{ width: computer.metrics.cpuUtilization + '%' }} /></i><small>{Math.round(computer.metrics.cpuUtilization)}%</small></span>
              <span className="adventure-tactical-load"><b>GPU</b><i><em style={{ width: computer.metrics.gpuUtilization + '%' }} /></i><small>{Math.round(computer.metrics.gpuUtilization)}%</small></span>
              <span className="adventure-tactical-fps"><b><RollingNumber value={Math.round(computer.metrics.fps)} /></b><small>FPS</small></span>
            </div>
            <div className={'adventure-tactical-signal' + (scansComplete ? ' is-locked' : '')} aria-live="polite"><span>信标信号</span><strong>{scansComplete ? '已完成定位' : componentNames[scanTarget]}</strong><small aria-label="必需证据进度">{Math.min(scanReceipts.length, scanRoute.length)} / {scanRoute.length} 证据</small></div>
          </div>}
          {wrongPredictionCount > 0 && !predictionCorrect && <span key={wrongPredictionCount} className="adventure-error-arc" aria-hidden="true" />}
          {!encounterActive && !replayOpen && <div className="adventure-map-label">
            {missions.map((item, index) => {
              const unlocked = missionIsUnlocked(index, completedMissionIds, item.world);
              const nextUnlock = item.world === nextUnlockWorld;
              const locked = !unlocked;
              const bestScore = bestScores['world:' + item.world] ?? 0;
              const rank = rankForScore(bestScore);
              return (
                <button key={item.world} data-world={item.world} type="button" disabled={locked} title={locked ? '完成前一座岛屿后开放' : undefined} className={'adventure-map-marker' + (returnedRoute?.from === item.world ? ' adventure-route-departure' : '') + (returnedRoute?.to === item.world ? ' adventure-route-arrival' : '') + (selectedWorld === item.world ? ' adventure-map-marker-active' : '') + (completedMissionIds.includes(item.world) ? ' adventure-map-marker-complete' : '') + (nextUnlock ? ' adventure-map-marker-next-unlock' : '') + (locked ? ' adventure-map-marker-locked' : '') + (missionFailed && selectedWorld === item.world ? ' adventure-map-marker-failed' : '')} ref={(element) => { if (element) mapLabels.current[item.world] = element; else delete mapLabels.current[item.world]; }} onClick={() => selectWorld(item.world)} aria-label={(missionTitleFor(item) || componentNames[item.component] + '战区') + (locked ? '，完成前一区域后解锁' : '') + (rank ? '，最佳评级 ' + rank : '') + (missionFailed && selectedWorld === item.world ? '，上局行动失败' : '')}>
                  <span>{completedMissionIds.includes(item.world) ? '✓' : String(index + 1).padStart(2, '0')}</span>
                  {rank && <i className="adventure-map-rank" aria-hidden="true">{rank}</i>}
                  <small>{componentNames[item.component]}{nextUnlock && locked ? ' · 下一航线' : ''}</small>
                </button>
              );
            })}
          </div>}
          <div className={'adventure-map-objective' + (encounterActive ? ' adventure-map-objective-encounter' : '') + (missionFailed ? ' adventure-map-objective-failed' : '') + (repairComplete ? ' adventure-map-objective-clear' : '') + (isCampaignFinale ? ' adventure-map-objective-finale' : '')}>
            <div className="adventure-objective-ribbon"><span>{encounterActive ? '战区交火 · 抢修中' : missionFailed ? '行动失败 · 复仇情报' : repairComplete || completedMissionIds.includes(selectedWorld) ? '领地已夺回 · 可再战' : '战区警报 · 等待部署'}</span><b>{String(missions.findIndex((item) => item.world === selectedWorld) + 1).padStart(2, '0')} / 13</b></div>
            <div className="adventure-objective-heading">
              <span className="adventure-objective-hardware">{componentNames[mission.component]}战区</span>
              <h2>{missionTitle}</h2>
            </div>
            <p>{missionObjective}</p>
            {!encounterActive && <div className="adventure-radio-comms" aria-live="polite" aria-atomic="true">
              <img className="adventure-radio-avatar" src="/art/pcw-mica-repair-drone.webp" alt="" aria-hidden="true" title="米卡 · 随队维修无人机" draggable={false} />
              <div><b>小麦 · 远征电台</b><p>{campaignRadioLine}</p>
                {!rankedRunId && currentNarrativeChapter && currentNarrativeChoice &&
                  <p className="adventure-narrative-brief">本章通讯路线 · {chapterRoutes[currentNarrativeChapter][currentNarrativeChoice].brief}</p>}
                {!rankedRunId && previousNarrativeNumber && previousNarrativeChoice &&
                  <p className="adventure-narrative-brief">第 {previousNarrativeNumber} 章回报 · {chapterRoutes[previousNarrativeNumber][previousNarrativeChoice].followup}</p>}
              </div>
            </div>}
            <div className="adventure-objective-howto"><span>玩法步骤</span><b>{mission.world === 'firmware' && !prepared
              ? '扫描主板、固件和存储信标，判断启动链停在哪一段。'
              : '扫描线索 → 判断根因 → 修复复测'}</b></div>
            {mission.world === 'firmware' && !prepared && <p>先核对 POST 硬件自检，再查固件能否选择启动设备并运行引导程序。操作系统由引导程序接手载入。</p>}
            {mission.world === 'display' && !prepared && <p>扫描 GPU 与显示器，比较画面生成速度和输出刷新上限。有余量时可检查驱动信标，完成最后一座导航塔的修复。</p>}
            <div className="adventure-objective-meta"><span>个人纪录 {bestMissionScore ? bestMissionScore + ' · ' + rankForScore(bestMissionScore) + '级' : '暂无'}</span></div>
          {missionFailed && <div className="adventure-revenge-brief" aria-label="失败情报与复仇目标">
            <div className="adventure-revenge-heading"><span>DEFEAT INTEL · 失败复盘</span><b>{bestMissionScore > 0 ? '最佳 ' + bestMissionScore + ' 分' : '首战行动'}</b></div>
            <p>{failureIntelHeadline(failureIntel)}</p>
            <p><strong>下局先做</strong> · {failureNextStep(failureIntel)}</p>
            {failureIntel && <details className="adventure-failure-detail"><summary>查看完整失守原因</summary><p>{failureIntel}</p></details>}
            <div className="adventure-revenge-target"><span>下一局目标</span><strong>{bestMissionScore >= 100 ? '守住 100 分 S 级' : bestMissionScore > 0 ? '冲击 ' + nextRankTarget + ' 分 · ' + rankForScore(nextRankTarget) + ' 级' : '拿下 60 分 · 获得 B 级'}</strong></div>
            <small>{bestMissionScore > 0 ? '改变一项关键配置，再回来打破自己的纪录。' : '带着这条情报立即返场，先完成第一次突围。'}</small>
          </div>}
            {!prepared && <div className={"adventure-rank-chase" + (completedMissionIds.length === 0 ? " adventure-rank-chase-first-run" : "")} aria-label="个人段位冲分目标">
              <div><span>{bestMissionScore >= 100 ? '满分纪录' : bestMissionScore > 0 ? '段位冲分' : '首战目标'}</span><strong>{bestMissionScore >= 100 ? '守住 100 分' : bestMissionScore > 0 ? '再赢 ' + pointsToNextRank + ' 分，冲 ' + rankForScore(nextRankTarget) + ' 级' : firstRankFloor + ' 分保底 ' + rankForScore(firstRankFloor) + ' · ' + firstSprintTarget + ' 分冲刺 ' + firstSprintRank}</strong></div>
              <div className="adventure-rank-track" role="progressbar" aria-label="距离下一段位" aria-valuemin={0} aria-valuemax={100} aria-valuenow={rankProgress}><i style={{ width: rankProgress + '%' }} /></div>
              <small>{bestMissionScore > 0 ? '个人最佳 ' + bestMissionScore + ' · 下一档 ' + nextRankTarget : '扫描更准、少走一步，把本区战绩推上新段位'}</small>
            </div>}
            {!prepared && <button className="primary-button" onClick={prepareMission}>开始任务 <span aria-hidden="true">⚔</span></button>}
            {!prepared && !missionFailed && !replayOpen && <AdventureRouteBudget key={selectedWorld} route={scanRoute} />}
            {!prepared && !missionFailed && <details className="adventure-tactical-goals">
              <summary>可选战术目标 · 已获得 {earnedTacticalGoals.size} / {tacticalGoals.length}</summary>
              <div>{tacticalGoals.map((goal) => <p key={goal.id}><strong>{earnedTacticalGoals.has(goal.id) ? '✓' : '○'} {goal.title}</strong><span>{goal.description}</span></p>)}</div>
              <small>目标跨局保留。稳态与抢时需要分别完成。</small>
            </details>}
            {!prepared && completedMissionIds.length > 0 && <button type="button" className="adventure-ranked-button" onClick={() => void prepareRankedMission()}>🏆 赛季排位 · 正式计分</button>}
            {!prepared && rankedStatus && <small className="adventure-ranked-status" role="status">{rankedStatus}</small>}
            {!prepared && savedReplay && <button type="button" className="adventure-replay-trigger adventure-replay-trigger-idle" onClick={() => { setReplayTick(savedReplay.initialState.tick); setReplayOpen(true); setReplayPlaying(false); }}>回放最佳成绩 <span>▶</span></button>}

            {missionFailed && <button className="primary-button adventure-redeploy" onClick={restartMission}>重开本区 · 再次扫描 <span aria-hidden="true">↻</span></button>}
            {missionFailed && <button type="button" className="text-button" onClick={() => mapShell.current?.focus()}>查看地图 · 选择已解锁战区</button>}
            {repairComplete ? (
              <>
                <div className="adventure-clear-scroll">
                {renderFirstRunGuide()}
                  {isCampaignFinale && <section className="adventure-campaign-finale" aria-label="主板群岛战役终章">
                    <div className="adventure-campaign-finale-copy">
                      <span>CAMPAIGN CLEAR · 13 / 13</span>
                      <h3>噪潮巨鳐，撤离群岛</h3>
                      <p>小麦：“十三座信标重新连成整网。你把散落的硬件航线接回了一台完整的电脑。”</p>
                      <small>终章已完成。先完成基础整机合同，即可解锁陌生用途终局挑战。</small>
                    </div>
                    <img src="/art/pcw-glitch-leviathan.png" alt="噪潮巨鳐的信号正在消散" draggable={false} />
                  </section>}
                  {finalScore !== null && <div className={'adventure-clear-result' + (settlementSkipped ? ' adventure-settlement-skipped' : ' adventure-settlement-playing')} role="status" aria-live="polite">
                    <div key={finalScore} className={'adventure-clear-seal adventure-clear-seal-' + rankForScore(finalScore).toLowerCase()}>{rankForScore(finalScore)}</div>
                    <div className="adventure-clear-summary">
                      <span>区域突破 · 行动评级</span>
                      <strong key={finalScore} className="adventure-score-countup"><RollingNumber value={finalScore} duration={600} skip={settlementSkipped} /><small> / 100</small></strong>
                      <span className="sr-only">最终得分 {finalScore} 分</span>
                      <em>{rankedRunId ? '排位结果等待服务器复算' : finalScore > previousBestScore ? '新纪录 +' + (finalScore - previousBestScore) + ' 分 · 航线已推进' : finalScore === previousBestScore ? '追平个人纪录 · 再冲下一档' : '距个人纪录还差 ' + (previousBestScore - finalScore) + ' 分 · 再战可追'}</em>
                    </div>
                    <div className="adventure-clear-stats"><span>扫描 <b>{scanReceipts.length}</b></span><span>误判 <b>{wrongPredictionCount}</b></span><span>{repairApproach === 'field-patch' ? '抢时方案' : '稳态方案'}</span></div>
                    {rankedRunId && hasPendingRankedReplay && <div className="adventure-ranked-settlement"><span role="status">{rankedStatus}</span><button type="button" className="secondary-button" onClick={() => void submitRankedResult()} disabled={rankedSubmitting}>{rankedSubmitting ? "正在验分…" : "提交 / 重试正式结算"}</button></div>}
                    {rankedVerified && <div className="adventure-ranked-confirmed" role="status">{rankedStatus}</div>}
                    {savedReplay && <button type="button" className="adventure-replay-trigger" onClick={() => { setReplayTick(savedReplay.initialState.tick); setReplayOpen(true); setReplayPlaying(false); }}>回放最佳成绩 <span>▶</span></button>}
                  </div>}
                  {!rankedRunId && finalScore !== null && completedMissionIds.includes(selectedWorld) && <AdventureChapterVictory
                    chapter={currentChapter} completed={completedMissionIds} selected={selectedWorld}
                    nextWorld={victoryNextWorld} titles={victoryTitles} onVisit={(world) => { pendingBriefingFocus.current = true; selectWorld(world); }}
                  />}
                  {!rankedRunId && finalScore !== null && chapterNarrativeComplete && currentNarrativeChapter && currentNarrativeChoice &&
                    <p className="adventure-narrative-brief">章节电台回顾 · {chapterRoutes[currentNarrativeChapter][currentNarrativeChoice].followup}</p>}
                  {!rankedRunId && <section className="adventure-score-recovery" aria-label="下局追分建议">
                    <div><span>下局追分</span><strong>{scoreRecovery.options.length ? '同工况战术调整' : '已达满分'}</strong></div>
                    {scoreRecovery.options.length ? <ul>{scoreRecovery.options.map((option) => <li key={option.id}>
                      <span><b>{option.title}</b><small>{option.detail}</small></span><em>{option.score} 分{option.gain > 0 ? ` · +${option.gain}` : ''}</em>
                    </li>)}</ul> : <p>试试快速维修，解锁本区的抢时突破战术目标。</p>}
                    {scoreRecovery.options.length > 0 && <small>按其他操作不变估算，各项收益不可直接相加。</small>}
                  </section>}
                  <details className="adventure-tactical-goals">
                    <summary>本局战术目标 · {tacticalGoals.filter((goal) => goal.achieved).length} / {tacticalGoals.length}</summary>
                    <div>{tacticalGoals.map((goal) => <p key={goal.id}><strong>{goal.achieved ? '✓' : '○'} {goal.title}</strong><span>{goal.description}</span></p>)}</div>
                    <small>稳态与抢时目标需要分别完成两局。</small>
                  </details>
                  {comparisonAttempt && comparisonAttempt.seed === currentAttempt.seed && <div className="adventure-attempt-comparison" aria-label="同工况战术对比" role="status">
                    <div className="adventure-attempt-comparison-heading"><span>同工况 · 前后战报</span><b>上局 → 本局</b></div>
                    <strong>{attemptOutcomeLabel(comparisonAttempt)} · {attemptApproachLabel(comparisonAttempt)} <i>→</i> {attemptOutcomeLabel(currentAttempt)} · {attemptApproachLabel(currentAttempt)}</strong>
                    <p>{attemptComparisonReason(comparisonAttempt, currentAttempt)}</p>
                  </div>}
                  <details className="adventure-debrief">
                    <summary><span>战术复盘 · 这场仗学到了什么</span><b>＋</b></summary>
                    <div className="adventure-debrief-body">
                      <p>{missionLearningNote(mission.world, Boolean(mission.cpuCache))}</p>
                      {mission.world === 'case' && baseline && <div>
                        <span>风道复测 · 本局模拟</span>
                        <strong>核心温度 {baseline.metrics.cpuTemperature} → {computer.metrics.cpuTemperature}°C</strong>
                        <p>CPU 降频 {baseline.metrics.cpuThrottle}% → {computer.metrics.cpuThrottle}%</p>
                      </div>}
                      {(mission.world === 'firmware' || mission.world === 'driver') && <div>
                        <span>本局模拟启动状态</span>
                        <strong>{baseline ? `${baseline.metrics.bootStatus} → ` : ''}{computer.metrics.bootStatus}</strong>
                        {bootChainRecovery && <p>{bootChainRecovery.message}</p>}
                        {mission.world === 'driver' && baseline && <p>驱动健康度 {baseline.components.driver.health}% → {computer.components.driver.health}% · 显示器健康度 {baseline.components.display.health}% → {computer.components.display.health}%</p>}
                      </div>}
                      {mission.world === 'display' && baseline && <div>
                        <span>显示链路 · 本局模拟复测</span>
                        <strong>有效帧率 {baseline.metrics.fps} → {computer.metrics.fps} FPS</strong>
                        {baseline.metrics.gpuRenderFps !== undefined && computer.metrics.gpuRenderFps !== undefined &&
                          <p>GPU 渲染 {baseline.metrics.gpuRenderFps} → {computer.metrics.gpuRenderFps} FPS</p>}
                        {baseline.metrics.displayRefreshHz !== undefined && computer.metrics.displayRefreshHz !== undefined &&
                          <p>有效刷新上限 {baseline.metrics.displayRefreshHz} → {computer.metrics.displayRefreshHz} Hz</p>}
                        <p>显示器健康 {baseline.components.display.health}% → {computer.components.display.health}% · 启动状态 {baseline.metrics.bootStatus} → {computer.metrics.bootStatus}</p>
                      </div>}
                      <div><span>你捕捉到的情报</span><strong>{scanReceipts.map((receipt) => componentNames[receipt.component] + '：' + receipt.reading).join(' · ')}</strong></div>
                      <div><span>本局战术与结果</span><strong>{approachOutcome(mission, repairApproach)} · {missionContract.title}达成（{missionContract.current}）</strong></div>
                    </div>
                  </details>
                  {!rankedRunId && finalScore !== null && reviewRetest && <AdventureCausalReview
                    key={selectedWorld} mission={mission} actions={replayActions.current} names={componentNames}
                    explanation={missionLearningNote(mission.world, Boolean(mission.cpuCache))} retest={reviewRetest}
                  />}
                </div>
                <div className="adventure-clear-actions">
                  {isCampaignFinale ? (
                    <button type="button" className={'primary-button adventure-redeploy' + (!settlementSkipped ? ' adventure-settlement-cta' : '')} onClick={onOpenBuilder}>继续整机挑战 <span aria-hidden="true">→</span></button>
                  ) : (
                    <>
                      <button type="button" className="secondary-button adventure-rematch" onClick={restartMission}>↻ 同工况再战 · 换一种维修方案</button>
                      {nextMission && (!rankedRunId || rankedVerified) && <button className={'primary-button adventure-redeploy' + (!settlementSkipped ? ' adventure-settlement-cta' : '')} onClick={() => { pendingBriefingFocus.current = true; selectWorld(nextMission.world); }}>追击 · 前往{componentNames[nextMission.component]}战区</button>}
                    </>
                  )}
                  {!settlementSkipped && <button type="button" ref={skipButton} className="adventure-settlement-skip" onClick={() => { finishSettlement(); finishRoute(); }}>跳过演出 ›</button>}
                  {followUps.length > 0 && <details className="adventure-follow-up-list">
                    <summary><span>解锁关联战术路线</span><b>{followUps.length} 项　＋</b></summary>
                    <div>{followUps.map((followUp) => {
                      const locked = followUp.relation === 'diagnosis' && !unlockedClinicWorldIds.includes(followUp.worldId) ||
                        followUp.relation === 'assembly' && !unlockedBuilderWorldIds.includes(followUp.worldId);
                      return (
                        <button key={followUp.relation + ':' + followUp.worldId} type="button" disabled={locked} title={locked ? '完成前置门诊或装机挑战后解锁' : undefined} onClick={() => onOpenRelatedMode(followUp)}>
                          <span>{relationLabel[followUp.relation]}{locked ? ' · 未解锁' : ''}</span><strong>{followUp.title}</strong><i aria-hidden="true">{locked ? '🔒' : '→'}</i>
                        </button>
                      );
                    })}</div>
                  </details>}
                </div>
              </>
            ) : missionFailed && comparisonAttempt && comparisonAttempt.seed === currentAttempt.seed ? (
              <details className="adventure-attempt-comparison adventure-attempt-comparison-collapsible" aria-label="同工况战术对比">
                <summary className="adventure-attempt-comparison-heading"><span>同工况 · 前后战报</span><b>上局 → 本局</b></summary>
                <strong>{attemptOutcomeLabel(comparisonAttempt)} · {attemptApproachLabel(comparisonAttempt)} <i>→</i> {attemptOutcomeLabel(currentAttempt)} · {attemptApproachLabel(currentAttempt)}</strong>
                <p>{attemptComparisonReason(comparisonAttempt, currentAttempt)}</p>
              </details>
            ) : null}
          </div>
          {encounterActive && <div className={"adventure-combat-hud" + (!scansComplete ? " adventure-combat-hud-scan" : predictionCorrect ? " adventure-combat-hud-repair" : " adventure-combat-hud-diagnose")} aria-label="战区行动控制">
            <div className="adventure-console-heading"><div><span>任务操作台 // {selectedWorld.toUpperCase()}</span><strong aria-live="polite">{currentMissionGuide.title}</strong>{ghostReplay && <em className="adventure-ghost-status" role="status">◇ 幽灵路线 · 个人最佳 {ghostReplay.score} 分</em>}</div><b>{scanReceipts.length >= scanRoute.length ? '线索已采集' : '等待扫描'}</b><span className="adventure-mobile-score" aria-live="polite">预估 {projectedScore} · {rankForScore(projectedScore)}级</span></div>
            <div className="adventure-tactical-steps" aria-label="任务步骤">
              <span className={scanReceipts.length >= scanRoute.length ? 'is-complete' : 'is-active'}><b>01</b> 扫描线索</span>
              <span className={predictionLocked ? 'is-complete' : scanReceipts.length >= scanRoute.length ? 'is-active' : ''}><b>02</b> 判断故障</span>
              <span className={repairComplete ? 'is-complete' : predictionCorrect ? 'is-active' : ''}><b>03</b> 修复复测</span>
            </div>
            <div className="adventure-combat-instruction" role="status" aria-live="polite">
              <span>{!scansComplete ? '直点发光信标，或用 Tab 找到扫描按钮并按 Enter。无人机将飞抵取证，信标回传后亮起；也可用 WASD 手动驾驶。' : currentMissionGuide.body}</span>
            </div>
            {activeMission?.cpuCache && computer.cpuCache && <section className="adventure-cache-telemetry" aria-label="CPU 缓存命中与访问延迟实时遥测">
              <div className="adventure-cache-telemetry-head"><span><i />CPU 数据链 <small>MEMORY BRIDGE</small></span><strong>{computer.metrics.cpuCacheHitRatePercent}% 命中 · {computer.cpuCache.accessPattern === 'random' ? '随机访问' : computer.cpuCache.accessPattern === 'sequential' ? '顺序访问' : '重复热点'}</strong></div>
              <div className="adventure-cache-telemetry-values"><span>平均访问延迟 <b>{computer.metrics.cpuCacheAverageAccessNs} ns</b></span><span>有效算力 <b>{computer.metrics.cpuCacheEffectiveCapacityPercent}%</b></span></div>
              <div className="adventure-cache-meter" role="progressbar" aria-label="简化模型缓存命中率" aria-valuemin={0} aria-valuemax={100} aria-valuenow={computer.metrics.cpuCacheHitRatePercent ?? 0}><b style={{ width: `${computer.metrics.cpuCacheHitRatePercent ?? 0}%` }} /></div>
              <small className="adventure-cache-telemetry-note">主存容量正常；随机读取让 CPU 等待数据。结算时选择保留完整工作集，或缩小热点工作集换取速度。</small>
            </section>}
            {commitTelemetry && <section className={'adventure-commit-telemetry' + (commitTelemetry.blocked ? ' is-blocked' : ' is-ready')} aria-label="操作系统提交额度实时遥测">
              <div className="adventure-commit-telemetry-head"><span><i />系统内存防线 <small>COMMIT LIMIT</small></span><strong role="status">{commitTelemetry.blocked ? `超出 ${Math.max(0, commitTelemetry.chargeGb - commitTelemetry.limitGb).toFixed(1)} GB · 出击受阻` : `额度恢复 · 余量 ${Math.max(0, commitTelemetry.limitGb - commitTelemetry.chargeGb).toFixed(1)} GB`}</strong></div>
              <div className="adventure-commit-telemetry-values"><span>固定负载需求 <b>{commitTelemetry.chargeGb} GB</b></span><span>系统提交上限 <b>{commitTelemetry.limitGb} GB</b></span></div>
              <div className="adventure-commit-meter" role="progressbar" aria-label="提交需求占系统上限比例" aria-valuemin={0} aria-valuemax={130} aria-valuenow={Math.min(130, commitTelemetry.percent)} aria-valuetext={`${commitTelemetry.percent.toFixed(1)}% · ${commitTelemetry.blocked ? '超过上限，应用无法启动' : '应用可以启动'}`}>
                <i className="adventure-commit-limit-marker" aria-hidden="true" /><b style={{ width: Math.min(100, commitTelemetry.percent / 130 * 100) + '%' }} />
              </div>
              <div className="adventure-commit-telemetry-legend"><span>物理 RAM {commitTelemetry.physicalMemoryGb} GB</span><span>分页文件 {commitTelemetry.pagingFileGb} GB</span><span>{commitTelemetry.percent.toFixed(1)}% 已提交</span></div>
              <small className="adventure-commit-telemetry-note">本关模型：RAM 与分页文件共同形成提交上限；分页文件不能替代物理 RAM。</small>
            </section>}
            <div className="adventure-console-columns">
              <div className="adventure-console-column adventure-console-left">
                {renderFirstRunGuide()}
                <div className={"adventure-combat-window" + (remainingTicks <= simulationStepTicks * 2 ? " adventure-combat-window-urgent" : "")} aria-label={`剩余行动预算 ${Math.ceil(remainingTicks / 10)} 秒；初始预算 ${Math.ceil(missionWindowTicks / 10)} 秒；按操作消耗模拟工时，阅读线索不计时`}>
                  <div><span>预算剩余</span><strong data-testid="adventure-remaining-time" aria-live="off">{Math.ceil(remainingTicks / 10)}<small> 秒</small></strong></div>
                  <i role="progressbar" aria-label="行动窗口剩余进度" aria-valuemin={0} aria-valuemax={missionWindowTicks} aria-valuenow={remainingTicks}><b style={{ width: (remainingTicks / missionWindowTicks * 100) + '%' }} /></i>
                  <small className="adventure-combat-window-note">初始预算 {Math.ceil(missionWindowTicks / 10)} 秒 · 操作消耗模拟工时，阅读线索不计时</small>
                </div>
                <div className="adventure-live-score" aria-live="polite">
                  <div><span>本局预估分</span><strong>{projectedScore}<small> / 100 · {rankForScore(projectedScore)}级预估</small></strong></div>
                  <details className="adventure-score-breakdown"><summary>查看扣分明细</summary><div><span>误判 −{wrongPredictionCount * 18}</span><span>多推演 −{Math.max(0, observationCount - 1) * 6}</span><span>抢时 −{repairApproach === 'field-patch' ? 8 : 0}</span><span>额外扫描 −{Math.max(0, scanReceipts.length - scanRoute.length) * 5}</span></div></details>
                </div>
                {!scansComplete ? (
                  <>
                    <div className="adventure-required-scan">
                      <div><span>当前扫描目标</span><strong>{componentNames[scanTarget]} · 健康 {computer.components[scanTarget].health}%</strong></div>
                      <button className="secondary-button" onClick={scanComponent} disabled={!canApproachScan || !availableScanTargets.includes(scanTarget)}>
                        {`扫描${componentNames[scanTarget]}`}
                      </button>
                    </div>
                    <details><summary>手动驾驶</summary>{droneControlPanel}</details>
                  </>
                ) : (
                  <>
                    {mission.world === 'network' && crossCheck && !predictionLocked && <section className="adventure-cross-check" aria-label="断链前哨战术分支">
                      <span>战术分支 · 远端链路</span><strong>直达定位或先做计算对照</strong>
                      <p>直达可保留分数。对照路线先飞往 CPU 信标，检查本机计算状态，再锁定链路。额外扫描消耗时间并扣 5 分，首次判对可取得对照勋章。</p>
                      <div className="adventure-action-row">
                        {crossCheckReceipt ? <small role="status">✓ 对照已采集 · {crossCheckReceipt.reading}。结合网络读数判断。</small> : <button type="button" className="secondary-button" disabled={!canApproachScan}
                          onClick={() => scanTarget === crossCheck.component ? scanComponent() : setScanTarget(crossCheck.component)}>
                          {scanTarget === crossCheck.component ? '扫描 CPU 对照信标' : '选择对照路线 · 定位 CPU'}
                        </button>}
                        <button type="button" className="secondary-button" onClick={() => {
                          setScanNotice(crossCheckReceipt ? '对照完成，选择最符合证据的根因。' : '直达定位 · 跳过额外扫描，保留行动时间与分数。');
                          tacticalAnswersRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
                        }}>{crossCheckReceipt ? '进入根因锁定' : '直达根因锁定'}</button>
                      </div>
                    </section>}
                    {mission.world !== 'network' && crossCheck && <section className="adventure-cross-check" aria-label="可选对照侦察">
                    <span>战术支线 · 对照侦察</span><strong>{crossCheck.title}</strong>
                    <p>{crossCheck.detail} 额外扫描消耗行动时间并扣 5 分，首次判对可获得勋章。</p>
                    {crossCheckReceipt ? <small role="status">✓ 已采集 · {crossCheckReceipt.reading}</small> :
                      <button type="button" className="secondary-button" disabled={predictionLocked || !canApproachScan}
                        onClick={() => scanTarget === crossCheck.component ? scanComponent() : setScanTarget(crossCheck.component)}>
                        {scanTarget === crossCheck.component ? `扫描对照信标 · ${componentNames[crossCheck.component]}` : `定位对照信标 · ${componentNames[crossCheck.component]}`}
                      </button>}
                  </section>}
                  <details className="adventure-extra-scan">
                    <summary>额外扫描（可选，可能扣分）</summary>
                    <div className="adventure-combat-scan">
                      <select aria-label="选择额外扫描部件" value={scanTarget} onChange={(event) => setScanTarget(event.target.value as SimulationComponentId)} disabled={predictionLocked || missionFailed || repairComplete}>
                        {scanCandidates.map((component) => <option key={component} value={component}>{componentNames[component]} · {computer.components[component].health}%</option>)}
                      </select>
                      <button className="secondary-button" onClick={scanComponent} disabled={!canApproachScan || !availableScanTargets.includes(scanTarget)}>额外扫描</button>
                    </div>
                    {droneControlPanel}
                  </details>
                  </>
                )}
                {scanNotice && <p role="status">{scanNotice}</p>}
                {scanReceipts.length > 0 && <div className="adventure-combat-evidence"><b>扫描结果</b><span key={scanReceipts[scanReceipts.length - 1].tick + ':' + scanReceipts[scanReceipts.length - 1].component} className="adventure-evidence-chip">{scanReceipts[scanReceipts.length - 1].reading}</span></div>}
                {landmarkReceipt && !predictionLocked && <details>
                  <summary>对照地标与扫描</summary>
                  <p>{landmarkReceipt.reading}。{landmarkReceipt.health < 65 && mission.world !== 'storage' && !isFeedbackLandmark(mission.world)
                    ? '先记下这次结构异常，再核对路线上的另一条证据。' : landmarkHint?.text}</p>
                </details>}
              </div>
              <div className={"adventure-console-column adventure-console-right" + (!scansComplete ? " adventure-console-right-hidden" : "")}>
            {scansComplete && !predictionCorrect && mission.world === 'driver' && <p>先比较系统载入与设备驱动的扫描读数。有余量时可扫描显示信标，核对输出链路和刷新上限，再锁定异常环节。</p>}
            {scansComplete && !predictionCorrect && mission.world === 'display' && <div>
              <p>模拟读数 · 有效帧率 {computer.metrics.fps} FPS
                {computer.metrics.gpuRenderFps !== undefined && <> · GPU 渲染 {computer.metrics.gpuRenderFps} FPS</>}
                {computer.metrics.displayRefreshHz !== undefined && <> · 输出上限 {computer.metrics.displayRefreshHz} Hz</>}
              </p>
              <p>显示信标标注的是面板额定上限 {computer.profile.displayRefreshHz} Hz。对照 GPU 渲染速度与当前有效上限，再结合启动状态 {computer.metrics.bootStatus} 判断。有余量时可扫描驱动信标补充证据。</p>
            </div>}
            {predictionResult !== null && <div key={observationCount} className={predictionCorrect ? 'adventure-combat-feedback adventure-combat-feedback-good' : 'adventure-combat-feedback'} role="status">
              {predictionCorrect ? `✓ 目标锁定：${componentNames[predictionResult as SimulationComponentId] ?? predictionResult}` : `判断不匹配 · 模拟结果指向 ${componentNames[predictionResult as SimulationComponentId] ?? predictionResult}`}
            </div>}
              </div>
            </div>
            {(scansComplete && !predictionCorrect || predictionCorrect) && <div className="adventure-combat-footer">
              {scansComplete && !predictionCorrect && <div ref={tacticalAnswersRef} className="adventure-combat-options" role="group" aria-label="选择故障部件">
                {tacticalChoices.map((answer) => <button key={answer} type="button" aria-pressed={prediction === answer} className={prediction === answer ? 'adventure-answer adventure-answer-active' : 'adventure-answer'} onClick={() => runObservation(answer)} disabled={predictionLocked || !hasWindowForAction}>
                  <span className="adventure-target-glyph" aria-hidden="true">{predictionGlyph(answer)}</span><span>{answer}</span>
                </button>)}
              </div>}
              {predictionCorrect && <div className="adventure-repair-plans" role="group" aria-label="选择本区维修方案">
                <span>{mission.world === 'storage' ? '补给调度 · 选择恢复方式' : mission.world === 'cooling' ? '冷却塔调度 · 选择恢复方式' : mission.world === 'psu' ? '能源中继 · 选择恢复方式' : '选择维修方案'}</span>
                {mission.world === 'storage' && <p>当前存储活动度 {computer.metrics.storageActivity}% · 通关要求 ≤ 80%。完整恢复切换到游戏负载，紧急卸载则回到桌面并保留存储磨损。</p>}
                {mission.world === 'cooling' && <p>当前核心 {computer.metrics.cpuTemperature}°C · 降频 {computer.metrics.cpuThrottle}%。复测需低于 86°C 且降频低于 5%。临修节省 1 秒，仍须满足同一散热目标。</p>}
                {mission.world === 'psu' && <p>整机负载 {computer.metrics.systemPowerW} W · 供电余量 {computer.metrics.powerHeadroomW} W。完整恢复可恢复模拟有效供电能力；临修节省 1 秒，保留磨损，仍需至少 50 W 余量。</p>}
                <div>
                  <button type="button" aria-pressed={repairApproach === 'full'} className={repairApproach === 'full' ? 'adventure-repair-plan adventure-repair-plan-active' : 'adventure-repair-plan'} onPointerEnter={() => setRepairPreviewApproach('full')} onPointerLeave={() => setRepairPreviewApproach(null)} onFocus={() => setRepairPreviewApproach('full')} onBlur={() => setRepairPreviewApproach(null)} onClick={() => { setRepairApproach('full'); setRepairPreviewApproach(null); }}>
                    {mission.world === 'storage' ? '恢复游戏航线' : mission.world === 'cooling' ? '完整恢复冷却塔' : mission.world === 'psu' ? '完整恢复供电' : '标准维修'} <small>{approachDescription(mission, 'full')}</small>
                  </button>
                  <button type="button" aria-pressed={repairApproach === 'field-patch'} className={repairApproach === 'field-patch' ? 'adventure-repair-plan adventure-repair-plan-active' : 'adventure-repair-plan'} onPointerEnter={() => setRepairPreviewApproach('field-patch')} onPointerLeave={() => setRepairPreviewApproach(null)} onFocus={() => setRepairPreviewApproach('field-patch')} onBlur={() => setRepairPreviewApproach(null)} onClick={() => { setRepairApproach('field-patch'); setRepairPreviewApproach(null); }}>
                    {mission.world === 'storage' ? '紧急卸载补给' : mission.world === 'cooling' ? '紧急恢复冷却' : mission.world === 'psu' ? '临时接管供电' : '快速维修'} <small>{approachDescription(mission, 'field-patch')}</small>
                  </button>
                </div>
              </div>}
              {predictionCorrect && <div className="adventure-combat-actions"><button className="primary-button" onClick={repairAndRetest} disabled={!canRepair}>{repairApproach === 'field-patch' ? '执行快速维修并复测' : '执行标准维修并复测'}</button></div>}
            </div>}
          </div>}
        </div>
      </section>

      {!encounterActive && !replayOpen && !rankedRunId && !rankedVerified && completedMissionIds.includes(selectedWorld) &&
        (finalScore !== null || reminderPracticeWorld === selectedWorld) &&
        <AdventureTransferPractice key={selectedWorld} world={selectedWorld} names={componentNames} openOnArrival={reminderPracticeWorld === selectedWorld} focusOnArrival={reminderPracticeWorld === selectedWorld} />}

      {!encounterActive && !repairComplete && !missionFailed && !replayOpen && <AdventureCampaignMapStory
        completed={completedMissionIds} unlocked={unlockedWorlds} selected={selectedWorld}
        titles={Object.fromEntries(missions.filter(item => unlockedWorlds.includes(item.world)).map(item => [item.world, missionTitleFor(item)]))}
        onVisit={world => { pendingBriefingFocus.current = true; selectWorld(world); }}
      />}
      {!encounterActive && !repairComplete && !missionFailed && !replayOpen && !rankedRunId &&
        <AdventureNarrativeChoices unlocked={unlockedWorlds} completed={completedMissionIds} routes={narrativeRoutes}
          persistent={narrativePersistent} onChoose={chooseNarrativeRoute} />}
      {!encounterActive && <details className="adventure-intel">
        <summary><span>战区情报</span><small>展开整机状态、事件记录与任务规则</small><b>＋</b></summary>
        <div className="adventure-grid">
        <main className="adventure-mission-card">
          <div className="card-kicker">WORLD MISSION · {selectedWorld.toUpperCase()}</div>
          <h2>{missionTitle}</h2>
          <p>{missionObjective}</p>
            {mission.world === 'motherboard' && !prepared && <section className="adventure-cross-check" aria-label="主板 POST 战前简报">
              <span>战术简报 · 平台自检</span><strong>先确认硬件自检链</strong>
              <p>沿主板、固件和存储信标检查启动链。POST 是固件启动阶段的硬件自检与初始化环节。完成后固件再尝试选择启动设备并移交控制权。固件握手或系统载入异常不能仅凭一次黑屏判为主板损坏。</p>
            </section>}
            {mission.world === 'motherboard' && repairComplete && <section className="adventure-cross-check" aria-label="主板 POST 复测解释">
              <span>POST 复测</span><strong>平台自检通过</strong>
              <p>主板健康 {computer.components.motherboard.health}% · 整机启动状态 {computer.metrics.bootStatus}。
                {baseline && <> 出击时主板健康 {baseline.components.motherboard.health}% · 启动状态 {baseline.metrics.bootStatus}。</>}</p>
              <small>本局主板处置后整机启动状态为就绪。POST 恢复说明平台自检已通过，后续固件设备选择和系统载入仍有各自的故障环节。</small>
            </section>}
            {mission.world === 'psu' && !prepared && <section className="adventure-cross-check" aria-label="能源中继战前简报">
              <span>战术简报 · 能源中继</span><strong>保留供电余量</strong>
              <p>余量是模拟有效供电能力减去整机功耗。扫描电源与 GPU，区分负载需求和供电能力。完整恢复用 2 秒；临时接管用 1 秒，保留磨损并扣 8 分。</p>
              <small>两条路线都需复测达到至少 50 W 余量并清除异常信号。</small>
            </section>}
            {mission.world === 'psu' && repairComplete && <section className="adventure-cross-check" aria-label="供电余量因果复盘">
              <span>供电复测 · {repairApproach === 'full' ? '完整恢复' : '临时接管'}</span><strong>余量达到通关目标</strong>
              <p>{baseline && <>出击余量 {baseline.metrics.powerHeadroomW} W → </>}
                复测余量 {computer.metrics.powerHeadroomW} W · 整机功耗 {computer.metrics.systemPowerW} W · 电源健康 {computer.components.psu.health}%。</p>
              <small>{repairApproach === 'full' ? '完整恢复节点健康，提高模型中的有效供电能力。' : '临时方案保留节点磨损，有效供电能力低于完整恢复。'}余量还受整机负载影响。</small>
            </section>}
            {mission.world === 'cooling' && !prepared && <section className="adventure-cross-check" aria-label="冷却塔战前简报">
              <span>战术简报 · 冷却塔</span><strong>稳态恢复或抢时降温</strong>
              <p>扫描散热与 CPU，确认热保护信号。完整恢复用 2 秒；临修用 1 秒，保留节点磨损并扣 8 分。两种方案都要通过温度与降频复测。</p>
            </section>}
            {mission.world === 'cooling' && repairComplete && <section className="adventure-cross-check" aria-label="冷却塔因果复盘">
              <span>冷却复测 · {repairApproach === 'full' ? '完整恢复' : '临时恢复'}</span>
              <strong>热保护解除</strong>
              <p>{baseline && <>出击时 {baseline.metrics.cpuTemperature}°C · 降频 {baseline.metrics.cpuThrottle}% → </>}
                复测 {computer.metrics.cpuTemperature}°C · 降频 {computer.metrics.cpuThrottle}% · 散热健康 {computer.components.cooling.health}%。</p>
              <small>{repairApproach === 'full' ? '散热节点已完整恢复。' : '临修保留磨损并节省维修时间，复测仍须满足相同温度和降频条件。'}</small>
            </section>}
            {mission.world === 'storage' && !prepared && <section className="adventure-cross-check" aria-label="存储补给简报">
              <span>战术简报 · 存储补给</span><strong>恢复航线还是紧急卸载</strong>
              <p>先完成信标扫描，定位队列压力。恢复游戏航线需要 2 秒；紧急卸载用 1 秒切回桌面负载，保留磨损并扣 8 分。</p>
            </section>}
            {mission.world === 'storage' && repairComplete && <section className="adventure-cross-check" aria-label="存储补给复测">
              <span>补给复测</span><strong>{repairApproach === 'full' ? '游戏航线恢复' : '桌面负载接管'}</strong>
              <p>存储活动度 {computer.metrics.storageActivity}% · 目标 ≤ 80% · 存储健康 {computer.components.storage.health}%。
                {repairApproach === 'field-patch' ? ' 紧急方案保留磨损，复测使用较轻负载。' : ' 标准方案修复存储并恢复游戏负载。'}</p>
            </section>}
          <div className="adventure-mission-facts">
            <div><span>本区部件</span><strong>{componentNames[mission.component]}</strong></div>
            <div><span>当前工作负载</span><strong>{mission.workload}</strong></div>
            <div><span>共享虚拟世界</span><strong>{computer.activeWorld === 'overview' ? '整机总览' : componentNames[computer.activeWorld]}</strong></div>
          </div>
          <div className={'adventure-contract' + (repairComplete ? ' adventure-contract-passed' : missionFailed ? ' adventure-contract-failed' : '')}>
            <div><span>本区通关契约 · CLEAR CONDITION</span><strong>{missionContract.title}</strong></div>
            <div className="adventure-contract-values"><span>目标 <b>{missionContract.target}</b></span>{prepared && <span>当前 <b>{missionContract.current}</b></span>}</div>
            {repairComplete && <small>契约达成 · 区域航线已开放</small>}
          </div>
          {!prepared ? (
              <>
              {mission.world === 'network' && crossCheck && <section className="adventure-cross-check" aria-label="断链前哨出击简报">
                <span>战术简报 · 断链前哨</span><strong>选择侦察节奏</strong>
                <p>完成必需信标后，可直接锁定链路，或飞往 CPU 做计算对照。对照扫描多耗时间、扣 5 分，首次判对可争取对照勋章。</p>
              </section>}
            <button className="primary-button adventure-primary" onClick={prepareMission}>准备本区任务 <span>→</span></button>
              </>
          ) : (
            <div className="adventure-step-card">
              <span className="card-kicker">TACTICAL BUDGET · {Math.ceil(missionWindowTicks / 10)} SIMULATED SEC</span>
              <div className="adventure-window-meter" aria-label={'剩余行动预算 ' + Math.ceil(remainingTicks / 10) + ' 秒模拟工时'}>
                <div><span>剩余行动预算</span><strong>{Math.ceil(remainingTicks / 10)} / {Math.ceil(missionWindowTicks / 10)} 秒模拟工时</strong></div>
                <i><b style={{ width: (remainingTicks / missionWindowTicks * 100) + '%' }} /></i>
                <small>扫描、判断、移动和维修按各自代价扣除模拟工时；阅读线索不会计时。</small>
              </div>
              <p>挑选部件做战术扫描，寻找异常线索。行动预算只会被操作消耗，至少留出 2 秒用于判断与复测。</p>
              <div className="adventure-action-row">
                <select className="adventure-scan-select" aria-label="选择扫描部件" value={scanTarget} onChange={(event) => setScanTarget(event.target.value as SimulationComponentId)} disabled={predictionLocked || missionFailed || repairComplete}>
                  {scanCandidates.map((component) => <option key={component} value={component}>{scanReceipts.some((receipt) => receipt.component === component) ? '已扫描 · ' : ''}{componentNames[component]} · {computer.components[component].health}%</option>)}
                </select>
                <button className="secondary-button" onClick={scanComponent} disabled={!canApproachScan || !availableScanTargets.includes(scanTarget)}>扫描部件 · 1 秒</button>
                <span>已取证 {scanReceipts.length} 次</span>
              </div>
              {scanReceipts.length > 0 && <div className="adventure-scan-log" aria-label="扫描证据">
                {scanReceipts.slice(-3).reverse().map((receipt) => <div key={receipt.tick + ':' + receipt.component}><span>STEP {receipt.tick} · {componentNames[receipt.component]}</span><strong>{receipt.reading}</strong></div>)}
              </div>}
            </div>
          )}
          {prepared && (
            <div className="adventure-step-card">
              <span className="card-kicker">TARGET LOCK · 锁定突入节点</span>
              <p>根据现场信号选择突入节点，立即推演。误判会消耗行动窗口。</p>
              <div className="adventure-answer-options">
                {tacticalChoices.map((answer) => (
                  <button key={answer} type="button" aria-pressed={prediction === answer} className={prediction === answer ? 'adventure-answer adventure-answer-active' : 'adventure-answer'} onClick={() => runObservation(answer)} disabled={predictionLocked || !hasWindowForAction}>
                  <span className="adventure-target-glyph" aria-hidden="true">{predictionGlyph(answer)}</span><span>{answer}</span>
                </button>
                ))}
              </div>
              {!predictionLocked ? (
                <>
                  {predictionResult !== null && <div className="adventure-result" role="status"><strong>突入受阻 · 信号偏向 {predictionResult}</strong><span>更换突入节点后重新锁定。交火期间稳定窗口持续消耗。</span></div>}
                </>
              ) : (
                <div className={predictionCorrect ? 'adventure-result adventure-result-good' : 'adventure-result'}>
                  <strong>{predictionResult === null ? `突入节点：${prediction}` : predictionCorrect ? '信号对齐 · 维修小队可以行动' : '节点未接通 · 重新部署目标'}</strong>
                  {predictionResult !== null && <span>模拟信号：{predictionResult} · 任务目标：{mission.expected}</span>}
                  {baseline && <small>实验开始于第 {baseline.tick} 步，当前第 {computer.tick} 步。</small>}
                </div>
              )}
              <div className="adventure-action-row">
                {predictionCorrect && !repairComplete && <button className="secondary-button" onClick={repairAndRetest} disabled={!canRepair}>{repairApproach === 'field-patch' ? '执行快速维修并复测' : '执行稳态维修并复测'}</button>}
              </div>
              {missionFailed && <div className="adventure-result adventure-result-fail" role="status"><strong>契约未达成 · 本次行动失败</strong><span>{failureIntel ?? '行动窗口内未能满足本区通关目标。'} 返回战区目标面板，查看复仇目标并再次部署。</span></div>}
              {repairComplete && <div className="adventure-result adventure-result-good" role="status"><strong>维修复测完成</strong><span>本局评级、得分与下一航线已在主结算面板展示。</span></div>}
              {repairComplete && networkScoutOutcome && <p className="adventure-cross-check">侦察路线 · {networkScoutOutcome} · 额外扫描 {Math.max(0, scanReceipts.length - scanRoute.length)} 次，扣 {Math.max(0, scanReceipts.length - scanRoute.length) * 5} 分。{crossCheckReceipt ? `CPU 对照 · ${crossCheckReceipt.reading}` : '未采集 CPU 对照。'}</p>}
            </div>
          )}
        </main>

        <aside className="adventure-observation-card">
          <div className="lab-card-heading"><div><span className="card-kicker">WHOLE SYSTEM SNAPSHOT</span><h2>整机状态</h2></div><span className="lab-chip">第 {computer.tick} 步</span></div>
          <div className="adventure-metrics">
            <div><span>帧率</span><strong>{computer.metrics.fps} FPS</strong></div>
            <div><span>CPU</span><strong>{computer.metrics.cpuUtilization}% · {computer.metrics.cpuTemperature}°C</strong></div>
            <div><span>GPU</span><strong>{computer.metrics.gpuUtilization}%</strong></div>
            <div><span>内存</span><strong>{computer.metrics.memoryUtilization}%</strong></div>
            <div><span>存储</span><strong>{computer.metrics.storageActivity}%</strong></div>
            <div><span>启动链</span><strong>{computer.metrics.bootStatus}</strong></div>
          </div>
          <div className="adventure-cause-list">
            <span className="card-kicker">战区事件 · FIELD LOG</span>
            {events.length ? events.map((item) => <p key={item.id}><b>STEP {item.tick}</b>{item.message}</p>) : <p>尚无新因果事件。开始一个世界任务后，变化会记录在这里。</p>}
          </div>
          <button className="secondary-button adventure-lab-link" onClick={() => { const next = applySimulationCommand(computer, { type: 'switch-world', world: 'overview' }).state; onComputerChange(next); }}>返回整机总览</button>
        </aside>
        </div>
      </details>}
      {replayOpen && savedReplay && replayedComputer && <div ref={replayDialog} className="adventure-replay-shade" role="dialog" aria-modal="true" aria-labelledby="adventure-replay-title">
        <div className="adventure-replay-panel">
          <header><div><span>MISSION REPLAY · 最佳突围{savedReplay.contentVersion ? ` · ${savedReplay.contentVersion}` : ' · 旧版记录'}</span><h2 id="adventure-replay-title">{savedReplay.missionSnapshot?.name ?? missionTitle}</h2></div><button type="button" aria-label="关闭回放" onClick={() => { setReplayOpen(false); setReplayPlaying(false); }}>×</button></header>
          <p className="adventure-replay-narration">{replayDescription}</p>
          <div className="adventure-replay-metrics">
            <span>帧率 <b>{replayedComputer.metrics.fps} FPS</b></span>
            <span>温度 <b>{replayedComputer.metrics.cpuTemperature}°C</b></span>
            <span>启动链 <b>{replayedComputer.metrics.bootStatus}</b></span>
          </div>
          <label className="adventure-replay-timeline"><span>行动进度</span><input type="range" min={savedReplay.initialState.tick} max={savedReplay.finalTick} value={Math.min(savedReplay.finalTick, Math.max(savedReplay.initialState.tick, replayTick))} onChange={(event) => { setReplayPlaying(false); setReplayTick(Number(event.target.value)); }} /><b>{Math.max(0, replayTick - savedReplay.initialState.tick)} / {savedReplay.finalTick - savedReplay.initialState.tick} 步</b></label>
          <label className="adventure-replay-speed">播放速度 <select value={replaySpeed} onChange={(event) => setReplaySpeed(Number(event.target.value))}>
            <option value={0.25}>0.25×</option><option value={0.5}>0.5×</option><option value={1}>1×</option><option value={2}>2×</option>
          </select></label>
          <div className="adventure-replay-events" aria-label="关键行动跳转" role="group">
            <button type="button" aria-disabled={replayTick <= savedReplay.initialState.tick} onClick={() => {
              if (replayTick <= savedReplay.initialState.tick) return;
              setReplayPlaying(false); setReplayTick(replayActionBoundary(savedReplay, replayTick, -1));
            }}>← 上一关键行动</button>
            <button type="button" aria-disabled={replayTick >= savedReplay.finalTick} onClick={() => {
              if (replayTick >= savedReplay.finalTick) return;
              setReplayPlaying(false); setReplayTick(replayActionBoundary(savedReplay, replayTick, 1));
            }}>下一关键行动 →</button>
          </div>
          <div className="adventure-replay-actions">
            <button type="button" className="primary-button" onClick={() => {
              if (replayTick >= savedReplay.finalTick) setReplayTick(savedReplay.initialState.tick);
              setReplayPlaying((playing) => !playing || replayTick >= savedReplay.finalTick);
            }}>{replayPlaying ? '暂停回放' : replayTick >= savedReplay.finalTick ? '从头播放' : '继续播放'} <span>{replayPlaying ? 'Ⅱ' : '▶'}</span></button>
            <button type="button" className="secondary-button" onClick={() => { setReplayPlaying(false); setReplayTick(savedReplay.initialState.tick); }}>回到开场</button>
          </div>
          {replayTick >= savedReplay.finalTick && <div className={'adventure-replay-verification' + (fingerprintStringsMatch(simulationFingerprint(replayedComputer), savedReplay.finalFingerprint) ? ' is-verified' : ' is-mismatch')} role="status">
            {fingerprintStringsMatch(simulationFingerprint(replayedComputer), savedReplay.finalFingerprint) ? '✓ 终局状态校验通过 · ' : '⚠ 终局状态与存档记录不一致 · '}{replayAction?.kind === 'repair' ? replayAction.approach === 'full' ? '稳态方案' : '抢时方案' : '最佳行动'} · {savedReplay.score} 分
          </div>}
          <small>回放不会改动当前战区状态。</small>
        </div>
      </div>}
    </section>
  );
}

