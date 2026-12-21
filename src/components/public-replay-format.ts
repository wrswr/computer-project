import type { PublicReplayMode } from '../game/public-match-replay';
import { caseCoolingBuildCategory, captureCardBuildCategory, getBuildHardwarePart, hardwareCategories, laptopBuildCategories, monitorBuildCategory, networkAdapterBuildCategory, networkAntennaBuildCategory, powerCablingBuildCategory, secondaryStorageBuildCategory, ssdCoolingBuildCategory, videoCableBuildCategory, type HardwareCatalogVersion } from '../content/hardware';

export const MAX_PUBLIC_REPLAY_ROWS = 200;

export const publicReplayModeLabels: Record<PublicReplayMode, string> = {
  adventure: '冒险战役',
  'precision-arena': '精准竞技',
  build: '装机挑战',
  'tower-defense': '硬件防线',
  multiplayer: '多人竞技',
};

export function asReplayRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function short(value: unknown): string {
  return typeof value === 'string' || typeof value === 'number' ? String(value) : '';
}

function describeAction(value: unknown, index: number, mode: string): string {
  const item = asReplayRecord(value) ?? {};
  const command = asReplayRecord(item.command) ?? item;
  if (mode === 'adventure') {
    if (item.kind === 'move') return `无人机移动至 ${short(item.x)}, ${short(item.z)}`;
    if (item.kind === 'scan') return `扫描 ${short(item.component)} · ${short(item.reading)}`;
    if (item.kind === 'lock') return `锁定判断：${short(item.target)}`;
    if (item.kind === 'observation') return `验证根因：${short(item.cause)} · ${item.correct === true ? '正确' : '未命中'}`;
    if (item.kind === 'repair') return `维修方案：${short(item.approach)}`;
  }
  if (command.type === 'inspect') return `读取 ${short(command.component)}`;
  if (command.type === 'repair-component') return `维修 ${short(command.component)}`;
  if (command.type === 'set-variable') return `调整 ${short(command.variable)} → ${short(command.value)}`;
  if (command.type === 'deploy') return `部署 ${short(command.lane)} 至机位 ${Number(command.slot) + 1}`;
  if (command.type === 'resolve') return '迎击一波硬件压力';
  if (command.type === 'set-cpu-cache') return `缓存容量调整为 ${short(command.cacheCapacityMb)} MB`;
  if (command.type === 'set-process-scheduler') return `后台任务优先级调整为 ${short(command.backgroundPriority)}`;
  if (command.type === 'set-paging-file') return `分页文件调整为 ${short(command.mode)} · ${short(command.capacityGb)} GB`;
  if (item.kind) return `${short(item.kind)} · ${short(item.component ?? item.target ?? item.cause ?? item.approach)}`;
  if (command.type === 'submit-build') return `提交整机配置 · ${short(command.challengeId)}`;
  if (command.type) return `${short(command.type)} · ${short(command.component ?? command.variable ?? command.lane ?? '')}`;
  return `行动 ${index + 1}`;
}

export function publicBuildReplayMetrics(payloadValue: unknown) {
  const evaluation = asReplayRecord(asReplayRecord(payloadValue)?.evaluation);
  return [
    ['estimatedSystemPowerW', '估算整机功耗', 'W'], ['batteryRuntimeMinutes', '教学续航', '分钟'],
    ['caseAirflowCfm', '额定教学风量', 'CFM'], ['storageThermallyLimitedReadMbps', '热限制持续读取', 'MB/s'],
    ['motherboardVrmTemperatureC', '主板 VRM 教学温度', '°C'], ['motherboardVrmPowerLimitPercent', 'VRM 教学功率限制', '%'],
    ['motherboardVrmCoolingEfficiencyPercent', 'VRM 教学热管理档', '%'],
    ['effectiveCpuTier', '持续 CPU 教学等级', '级'],
    ['networkThroughputMbps', '网络可用教学吞吐', 'Mbps'], ['networkLatencyMs', '网络教学延迟', 'ms'],
    ['networkPacketLossPercent', '无线丢包趋势', '%'],
  ].flatMap(([key, label, unit]) => {
    const value = evaluation?.[key];
    return typeof value === 'number' && Number.isFinite(value) ? [{ label, value: `${value} ${unit}` }] : [];
  });
}

export function publicReplayRows(mode: string, payloadValue: unknown, { includeBuildMetrics = true } = {}): string[] {
  const payload = asReplayRecord(payloadValue) ?? {};
  if (mode === 'build') {
    const selection = asReplayRecord(payload.selection) ?? {};
    const version = payload.hardwareCatalogVersion;
    const catalog = typeof version === 'number' && Number.isInteger(version) && version >= 1 && version <= 12 ? version as HardwareCatalogVersion : undefined;
    const categories = asReplayRecord(payload.challenge)?.deviceFormFactor === 'laptop' ? laptopBuildCategories
      : [...hardwareCategories, caseCoolingBuildCategory, powerCablingBuildCategory, ssdCoolingBuildCategory, monitorBuildCategory, videoCableBuildCategory, captureCardBuildCategory, secondaryStorageBuildCategory, networkAdapterBuildCategory, networkAntennaBuildCategory];
    const rows = categories.flatMap(({ id, label }) => {
      const partId = short(selection[id]);
      if (!partId) return [];
      const part = catalog === undefined ? undefined : getBuildHardwarePart(id, partId, catalog);
      return [`${label}：${part?.name ?? partId}`];
    });
    if (includeBuildMetrics) rows.push(...publicBuildReplayMetrics(payload).map(({ label, value }) => `${label}：${value}`));
    return rows;
  }
  const rounds = asReplayRecord(payload.result_json)?.rounds;
  if (Array.isArray(rounds)) {
    return rounds.slice(0, MAX_PUBLIC_REPLAY_ROWS).map((value, index) => {
      const round = asReplayRecord(value) ?? {};
      const engineer = asReplayRecord(round.engineer) ?? {};
      const auditor = asReplayRecord(round.auditor) ?? {};
      return `第 ${index + 1} 轮 · 根因 ${short(round.rootCause)} · 维修 ${short(engineer.component)} / ${short(engineer.repairActionId)}（${short(engineer.points)} 分）· 审核 ${short(auditor.component)}（${short(auditor.points)} 分）`;
    });
  }
  const actions = Array.isArray(payload.actions) ? payload.actions : Array.isArray(payload.commands) ? payload.commands : null;
  if (actions) return actions.slice(0, MAX_PUBLIC_REPLAY_ROWS).map((action, index) => `${String(index + 1).padStart(2, '0')} · ${describeAction(action, index, mode)}`);
  const selection = asReplayRecord(payload.selection);
  if (selection) return Object.entries(selection).slice(0, MAX_PUBLIC_REPLAY_ROWS).map(([part, id]) => `${part}：${short(id)}`);
  return [];
}

export function importedReplayTitle(mode: PublicReplayMode, payloadValue: unknown): string {
  const payload = asReplayRecord(payloadValue) ?? {};
  const challenge = asReplayRecord(payload.challenge);
  const mission = asReplayRecord(payload.missionSnapshot);
  const result = asReplayRecord(payload.result_json);
  const challengeId = short(payload.challengeId ?? payload.worldId ?? mission?.name ?? challenge?.scenarioId);
  if (mode === 'multiplayer') return '多人竞技 · 六轮对局';
  if (mode === 'build') return short(challenge?.title) || `整机挑战 · ${challengeId || '配置对决'}`;
  if (mode === 'adventure') return `冒险战役 · ${challengeId || '区域任务'}`;
  if (mode === 'precision-arena') return `精准竞技 · ${challengeId || '固定种子挑战'}`;
  const release = asReplayRecord(payload.release);
  const defense = asReplayRecord(release?.challenge);
  return short(defense?.title) || short(result?.reason) || '硬件防线 · 战局回放';
}
