import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { contentManifestSchema } from '../../apps/api/content-manifest.mjs';
import { parseWorldDocument } from '../../apps/api/adventure-content.mjs';
import { inspectGlbAsset } from '../../apps/api/glb-qa.mjs';
import { toggleClinicRootCause as updateClinicRootCauses } from '../content/clinic-editor.mjs';
import type { ClinicComponentId, ComponentId, GameCase } from '../game/types';
import type { BuildChallenge } from '../content/hardware';
import { encodeStudioDraft, decodeStudioDraft, parseStudioDraftArchive, serializeStudioDraftArchive, type StudioDraftPayload } from '../storage/studio-draft';
import { compareStudioDrafts } from './content-studio-draft-diff';
import { AssetModelPreview } from './AssetModelPreview';
import './ContentStudio.css';

type WorldRelation = 'practice' | 'diagnosis' | 'assembly' | 'defense' | 'boot-recovery';
type WorldReference = { relation: WorldRelation; worldId: string };
type World = { id: string; type: string; title: string; objective: string; contentFile: string; sha256: string; references?: WorldReference[] };
type Asset = { id: string; path: string; sha256: string; kind: string; license: string; source: string };
type Manifest = { schemaVersion: 1; contentVersion: string; simulationVersion: string; releaseNotes: string; worlds: World[]; assets: Asset[] };
type Workspace = { manifest: Manifest; worldDocuments: Record<string, string>; sourceFiles: Map<string, File> };
type RemoteStudioDraft = { revision: number; updated_at: string; payload: StudioDraftPayload };

type SavedConflictDraft = { workspace: Workspace; conflictVersion: string; savedAt: string };
type SavedPublishAttempt = { version: string; manifestHash: string };
type UncertainPublish = SavedPublishAttempt & { absenceConfirmed: boolean };
type Release = {
  content_version: string; manifest_hash: string; status: string; published_at: string | null; created_at: string;
  rollout_percent: number; submitted_by_role: string | null; reviewed_by_role: string | null; reviewed_at: string | null;
  review_note: string | null; release_notes: string; world_count: number; asset_count: number;
};
type PublishPackage = { manifest: Manifest; worldDocuments: Array<{ id: string; contentBase64: string }>; assets: Array<{ id: string; contentBase64: string }>; notes: string[] };
type AdminPermissions = {
  role: 'owner' | 'content_reviewer' | 'content_publisher' | 'release_manager';
  canPublish: boolean; canReview: boolean; canRollout: boolean; canRollback: boolean;
};
type ArenaScenarioDraft = {
  id: string; title: string; symptom: string; rootComponent: string; rootLabel: string;
  expectedSignals: string[]; workload: string; goal: string; debrief: string;
  practiceSeed: number; setup: Record<string, unknown>;
};
type TowerWaveDraft = { id: string; name: string; alert: string; loads: Record<string, number>; lesson: string };
type TowerDefenseDraft = { id: string; title: string; intro: string; waves: TowerWaveDraft[] };
type BootOptionDraft = { id: string; label: string; detail: string };
type BootStepDraft = {
  id: string; phase: string; title: string; evidence: string; question: string;
  hint: string; options: BootOptionDraft[]; correctOptionId: string; explanation: string;
};
type BootScenarioDraft = { id: string; title: string; intro: string; steps: BootStepDraft[] };
type AdventureRuleDraft = {
  workload: string; component: string; faultAmount: number; patchWear?: number;
  expected: string; variable?: { name: string; value: number }; scanRoute?: string[];
};
const CONFLICT_DRAFT_DB = 'pc-world-content-studio';
const CONFLICT_DRAFT_STORE = 'drafts';
const CONFLICT_DRAFT_KEY = 'publish-conflict';
const WORKSPACE_BACKUP_PREFIX = 'workspace-backup:';
type WorkspaceBackup = { key: string; draft: SavedConflictDraft };

function openConflictDraftDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(CONFLICT_DRAFT_DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(CONFLICT_DRAFT_STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('无法打开本地草稿存储。'));
  });
}

async function writeStudioDraftEntry(entry: SavedConflictDraft | SavedPublishAttempt | null, key: string): Promise<void> {
  if (!('indexedDB' in window)) throw new Error('此浏览器不支持本地草稿恢复。');
  const db = await openConflictDraftDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(CONFLICT_DRAFT_STORE, 'readwrite');
      const store = transaction.objectStore(CONFLICT_DRAFT_STORE);
      if (entry) store.put(entry, key);
      else store.delete(key);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error('本地草稿保存失败。'));
      transaction.onabort = () => reject(transaction.error ?? new Error('本地草稿保存已取消。'));
    });
  } finally { db.close(); }
}

function writeConflictDraft(draft: SavedConflictDraft | null, key: string) {
  return writeStudioDraftEntry(draft, key);
}

function publishAttemptPrefix(scope: string) {
  return 'pending-publish:' + scope + ':';
}

function publishAttemptId(attempt: SavedPublishAttempt) {
  return attempt.version + ':' + attempt.manifestHash;
}

function writePublishAttempt(scope: string, attempt: SavedPublishAttempt, remove = false) {
  return writeStudioDraftEntry(remove ? null : { version: attempt.version, manifestHash: attempt.manifestHash },
    publishAttemptPrefix(scope) + publishAttemptId(attempt));
}

async function readPublishAttempts(scope: string): Promise<UncertainPublish[]> {
  const db = await openConflictDraftDb();
  try {
    const prefix = publishAttemptPrefix(scope);
    const values = await new Promise<unknown[]>((resolve, reject) => {
      const range = IDBKeyRange.bound(prefix, prefix + '\uffff');
      const request = db.transaction(CONFLICT_DRAFT_STORE, 'readonly').objectStore(CONFLICT_DRAFT_STORE).getAll(range);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error('发布查证记录读取失败。'));
    });
    return values.flatMap(value => isRecord(value) &&
      typeof value.version === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]{2,99}$/.test(value.version) &&
      typeof value.manifestHash === 'string' && /^[a-f0-9]{64}$/.test(value.manifestHash)
      ? [{ version: value.version, manifestHash: value.manifestHash, absenceConfirmed: false }] : []);
  } finally { db.close(); }
}

async function readConflictDraft(key: string): Promise<SavedConflictDraft | null> {
  if (!('indexedDB' in window)) return null;
  const db = await openConflictDraftDb();
  try {
    return await new Promise<SavedConflictDraft | null>((resolve, reject) => {
      const request = db.transaction(CONFLICT_DRAFT_STORE, 'readonly').objectStore(CONFLICT_DRAFT_STORE).get(key);
      request.onsuccess = () => {
        const value: unknown = request.result;
        if (!isRecord(value) || !isRecord(value.workspace) || !isRecord(value.workspace.manifest) ||
            !isRecord(value.workspace.worldDocuments) || !(value.workspace.sourceFiles instanceof Map) ||
            typeof value.conflictVersion !== 'string' || typeof value.savedAt !== 'string') {
          resolve(null);
          return;
        }
        resolve(value as unknown as SavedConflictDraft);
      };
      request.onerror = () => reject(request.error ?? new Error('本地草稿读取失败。'));
    });
  } finally { db.close(); }
}

async function readWorkspaceBackups(scope: string): Promise<WorkspaceBackup[]> {
  const db = await openConflictDraftDb();
  try {
    const keys = await new Promise<IDBValidKey[]>((resolve, reject) => {
      const request = db.transaction(CONFLICT_DRAFT_STORE, 'readonly').objectStore(CONFLICT_DRAFT_STORE).getAllKeys();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const backups = await Promise.all(keys.filter((key): key is string => typeof key === 'string' && key.startsWith(WORKSPACE_BACKUP_PREFIX + scope + ':'))
      .map(async key => ({ key, draft: await readConflictDraft(key) })));
    return backups.filter((entry): entry is WorkspaceBackup => Boolean(entry.draft))
      .sort((a, b) => b.draft.savedAt.localeCompare(a.draft.savedAt));
  } finally { db.close(); }
}

async function credentialScope(token: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

function conflictDraftKey(scope: string) {
  if (!scope) throw new Error('请先连接管理后台。');
  return CONFLICT_DRAFT_KEY + ':' + scope;
}
const roleLabels: Record<AdminPermissions['role'], string> = { owner: '管理员', content_reviewer: '审核员', content_publisher: '发布员', release_manager: '发布管理员' };
const releaseStatusLabels: Record<string, string> = {
  in_review: '等待复核', approved: '审核通过', gray: '灰度中', published: '全量上线',
  retired: '已归档', rejected: '已驳回', draft: '草稿',
};
const relationTypes: Record<WorldRelation, string> = {
  practice: 'arena', diagnosis: 'clinic', assembly: 'builder', defense: 'tower-defense', 'boot-recovery': 'boot-escape',
};
const relationLabels: Record<WorldRelation, string> = {
  practice: '性能擂台', diagnosis: '门诊病例', assembly: '装机挑战', defense: '硬件防线', 'boot-recovery': '启动密室',
};
const relationOrder: WorldRelation[] = ['practice', 'diagnosis', 'assembly', 'defense', 'boot-recovery'];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function formatAssetSize(bytes: number) {
  return bytes < 1_048_576 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1_048_576).toFixed(1)} MB`;
}

function readClinicDraft(text: string): GameCase | null {
  try {
    const document: unknown = JSON.parse(text);
    return isRecord(document) && isRecord(document.gameCase) ? document.gameCase as unknown as GameCase : null;
  } catch {
    return null;
  }
}

function readBuilderDraft(text: string): BuildChallenge | null {
  try {
    const document: unknown = JSON.parse(text);
    return isRecord(document) && isRecord(document.challenge) ? document.challenge as unknown as BuildChallenge : null;
  } catch {
    return null;
  }
}

function readNestedDraft<T>(text: string, key: string): T | null {
  try {
    const document: unknown = JSON.parse(text);
    return isRecord(document) && isRecord(document[key]) ? document[key] as T : null;
  } catch {
    return null;
  }
}

function readAdventureRules(text: string): AdventureRuleDraft | null {
  try {
    const document: unknown = JSON.parse(text);
    return isRecord(document) && typeof document.workload === 'string' && typeof document.component === 'string'
      ? document as unknown as AdventureRuleDraft
      : null;
  } catch {
    return null;
  }
}

function referenceTargetHint(world: World, text: string, component: string | undefined) {
  if (world.type === 'arena') {
    const scenario = readNestedDraft<ArenaScenarioDraft>(text, 'scenario');
    return { text: scenario ? `擂台 · ${scenario.rootLabel || scenario.rootComponent}` : '擂台规则待修复', matches: scenario && component ? scenario.rootComponent === component : null };
  }
  if (world.type === 'clinic') {
    const gameCase = readClinicDraft(text);
    const causes = gameCase ? [...new Set([gameCase.rootCause, ...(gameCase.rootCauses ?? [])])] : [];
    const labels = gameCase?.choices?.filter((choice) => causes.includes(choice.id)).map((choice) => choice.label) ?? [];
    return { text: gameCase ? `病因 · ${labels.join('、') || causes.join('、') || '未设置'}` : '病例规则待修复', matches: gameCase && component ? causes.includes(component as ComponentId) : null };
  }
  if (world.type === 'builder') {
    const challenge = readBuilderDraft(text);
    return { text: challenge ? `装机 · ${challenge.scenario}` : '装机规则待修复', matches: true };
  }
  if (world.type === 'tower-defense') {
    const challenge = readNestedDraft<TowerDefenseDraft>(text, 'challenge');
    return { text: challenge ? `防线 · ${challenge.title}` : '防线规则待修复', matches: true };
  }
  const scenario = readNestedDraft<BootScenarioDraft>(text, 'scenario');
  return { text: scenario ? `启动 · ${scenario.title}` : '启动规则待修复', matches: true };
}

function worldTypeLabel(type: string) {
  return ({ adventure: '战役', clinic: '门诊', builder: '装机', arena: '竞技', 'tower-defense': '防线', 'boot-escape': '密室' } as Record<string, string>)[type] ?? type;
}

const validationFieldLabels: Record<string, string> = {
  schemaVersion: '文档版本', worldId: '任务 ID', contentVersion: '内容版本', simulationVersion: '模拟规则版本',
  worlds: '任务列表', assets: '素材列表', references: '关联任务', relation: '关联玩法', id: '标识', path: '文件路径',
  title: '标题', objective: '任务目标', contentFile: '任务文件', sha256: '文件哈希', type: '玩法类型',
  challenge: '挑战规则', scenario: '情境规则', workload: '工作负载', component: '观察部件', faultAmount: '故障强度',
  patchWear: '维护损耗', expected: '目标判断', variable: '附加工况', value: '数值', scanRoute: '扫描路线',
  cpuCache: '缓存训练规则', cacheCapacityMb: '缓存容量', workingSetMb: '工作集大小', accessPattern: '访问模式',
  virtualMemory: '虚拟内存情境', physicalMemoryGb: '物理内存', pagingFileCapacityGb: '分页文件',
  commitChargeGb: '提交量', fieldPatchCapacityGb: '应急修复容量', recoveredCapacityGb: '修复后容量',
  setup: '初始工况', profile: '硬件档位', workloadWeights: '工作负载权重', expectedSignals: '预期信号',
  componentConditions: '部件状态', cpu: 'CPU', gpu: '显卡', memory: '内存', storage: '存储', cooling: '散热',
  rootComponent: '根因部件', rootLabel: '根因名称', requiredInspections: '必要检查部件', practiceSeed: '训练种子',
  minimumCaseAirflowCfm: '最低风道流量', minimumCaseAirflowHeadroomRatio: '风道余量目标',
  minimumPowerCableIntegrityPercent: '供电线完整度目标', minimumDedicatedGpuCables: '独立显卡线数量',
  minimumStorageHeatsinkEfficiencyPercent: 'SSD 散热效率目标', targetBatteryRuntimeMinutes: '电池续航目标',
  requiredComponentCategories: '必要部件类别', maximumCaseVolumeLiters: '机箱体积上限',
  waves: '攻势波次', name: '名称', alert: '战场警报', loads: '硬件负载', lesson: '教学复盘',
  steps: '检查节点', phase: '启动阶段', evidence: '可观察证据', question: '判断问题', hint: '提示',
  options: '判断选项', correctOptionId: '正确选项', explanation: '答案解释', label: '选项名称', detail: '结果说明',
  gameCase: '病例规则', choices: '诊断选项', rootCause: '主要病因', rootCauses: '关联病因', repair: '维修方案',
  domain: '维修领域', workflow: '维修方式', deviceFormFactor: '设备形态', maintenanceConsole: '维护步骤',
  actions: '维修动作', action: '动作', idempotencyKey: '操作标识',
};

const validationMessageCopy: Record<string, string> = {
  'workload weights must sum to 1': 'CPU、显卡、内存和存储的工作负载权重合计必须为 1。',
  'each wave must contain a non-zero load': '每个攻势波次都至少要有一项大于 0 的硬件负载。',
  'wave IDs must be unique': '波次标识不能重复。',
  'option IDs must be unique': '判断选项 ID 不能重复。',
  'correct option must exist': '正确答案必须对应一个仍保留的选项。',
  'step IDs must be unique': '启动检查节点 ID 不能重复。',
  'expected signals must be unique': '预期信号不能重复。',
  'required inspections must be unique': '必要检查部件不能重复。',
  'cpuCache is only supported by the CPU campaign with a CPU/memory scan route.': '缓存训练只可用于 CPU 战役，且扫描路线必须同时包含 CPU 和内存。',
  'virtualMemory is only supported by the operating-system mission with a running game workload.': '虚拟内存情境只可用于运行游戏负载的操作系统关卡。',
  'the initial commit charge must exceed physical memory plus paging-file capacity.': '初始提交量必须大于物理内存与分页文件容量之和。',
  'the field patch must allow the application to launch.': '应急修复后的容量必须足以启动应用。',
  'full recovery capacity must not be below the field patch.': '完整修复容量不能低于应急修复容量。',
  'variable value is outside simulation bounds': '该参数超出模拟规则允许的范围。',
  'worldId must match its manifest entry': '任务 ID 必须与清单中的任务 ID 完全一致。',
  'worldId must match arena-<scenario id>': '任务 ID 必须是 arena- 加场景 ID。',
  'worldId must match boot-<scenario id>': '任务 ID 必须是 boot- 加情境 ID。',
  'worldId must match the lower-case challenge ID': '任务 ID 必须与小写格式的装机挑战 ID 一致。',
  'worldId must match the lower-case case ID': '任务 ID 必须与小写格式的病例 ID 一致。',
  'world IDs must be unique': '任务 ID 不能重复。',
  'content references must be unique': '同一任务的关联项不能重复。',
  'content cannot reference itself': '任务不能关联到自身。',
  'manifest IDs must be unique': '素材 ID 不能重复。',
  'asset paths must be unique': '素材路径不能重复。',
  'model assets must use a self-contained .glb file': '3D 模型必须是依赖已打包在文件内的 GLB。',
  'replacement options must be unique': '备件候选项不能重复。',
  'compatible replacements must be unique': '兼容备件不能重复。',
  'pre-repair check IDs must be unique': '维修前检查项 ID 不能重复。',
  'replacement plans must use the hardware bench': '涉及更换部件的维修方案必须使用硬件维修台。',
  'hardware repairs must use the hardware bench or in-place service': '硬件维修须选择硬件维修台或原位服务。',
  'software, firmware, and configuration repairs must use the system console': '软件、固件和配置维修须使用系统维护台。',
  'battery and adapter diagnostics require a laptop form factor': '电池和适配器诊断需要将设备形态设为笔记本。',
  'battery runtime goals require a laptop form factor': '电池续航目标只适用于笔记本。',
  'maintenance console procedures require the system-console workflow': '虚拟维护台步骤需要将维修方式设为系统维护台。',
  'maintenance action IDs must be unique': '维护动作 ID 不能重复。',
  'maintenance procedures must have exactly one correct action': '维护流程必须且只能设置一个正确动作。',
  'diagnosis choices must be unique': '诊断选项 ID 不能重复。',
  'case IDs must be unique': '病例 ID 不能重复。',
};

function formatValidationIssue(path: unknown[], message: string, fallbackPath: string) {
  const rawPath = path.map(String).join('.');
  const readablePath = path.map((segment) => typeof segment === 'number'
    ? `第 ${segment + 1} 项`
    : typeof segment === 'string' ? validationFieldLabels[segment] ?? segment : String(segment)).join(' › ') || fallbackPath;
  let readableMessage = validationMessageCopy[message];
  if (!readableMessage && message.startsWith('Invalid string: must match pattern')) readableMessage = '标识格式不正确，请按此字段对应的格式要求填写。';
  if (!readableMessage) {
    const tooSmallString = message.match(/^Too small: expected string to have >=(\d+) characters$/);
    const tooLargeString = message.match(/^Too big: expected string to have <=(\d+) characters$/);
    const tooSmallNumber = message.match(/^Too small: expected number to be >=([\d.-]+)$/);
    const tooLargeNumber = message.match(/^Too big: expected number to be <=([\d.-]+)$/);
    if (tooSmallString) readableMessage = `至少填写 ${tooSmallString[1]} 个字符。`;
    else if (tooLargeString) readableMessage = `最多填写 ${tooLargeString[1]} 个字符。`;
    else if (tooSmallNumber) readableMessage = `数值不能低于 ${tooSmallNumber[1]}。`;
    else if (tooLargeNumber) readableMessage = `数值不能高于 ${tooLargeNumber[1]}。`;
    else if (message.startsWith('Invalid option:')) readableMessage = '所选值不在允许的选项中。';
    else if (message.startsWith('Invalid input:')) readableMessage = '此值不符合字段要求，请检查是否填写完整并符合预期格式。';
    else readableMessage = message;
  }
  return `${readablePath}${rawPath && readablePath !== rawPath ? `（${rawPath}）` : ''}：${readableMessage}`;
}

function encodeBase64(bytes: Uint8Array) {
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 0x8000) binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  return btoa(binary);
}

async function sha256(bytes: ArrayBuffer) {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function hashPublishManifest(manifest: Manifest) {
  // The API hashes the schema-parsed manifest, including its property order.
  const parsed = contentManifestSchema.safeParse(manifest);
  if (!parsed.success) throw new Error('Invalid manifest');
  return sha256(new TextEncoder().encode(JSON.stringify(parsed.data)).buffer);
}

async function validateWorkspace(workspace: Workspace): Promise<PublishPackage> {
  const checked = contentManifestSchema.safeParse(workspace.manifest);
  if (!checked.success) throw new Error(checked.error.issues.map((issue) => formatValidationIssue(issue.path, issue.message, '内容清单')).join('\n'));
  const manifest = checked.data as Manifest;
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{2,99}$/.test(manifest.contentVersion)) throw new Error('版本号需为 3–100 位，只能使用英文字母、数字、点、下划线或短横线。');
  const worlds: World[] = [];
  const worldDocuments: PublishPackage['worldDocuments'] = [];
  const documentTexts = new Map<string, string>();
  const assets: PublishPackage['assets'] = [];
  const notes: string[] = [];
  for (const world of manifest.worlds) {
    const text = workspace.worldDocuments[world.id];
    if (typeof text !== 'string') throw new Error(`缺少区域文件：${world.contentFile}`);
    let document: unknown;
    try { document = JSON.parse(text); } catch (error) {
      throw new Error(`${world.title} 的 JSON 无法解析：${error instanceof Error ? error.message : '格式错误'}`);
    }
    const parsed = parseWorldDocument(world.type, world.id, document);
    if (!parsed.success) throw new Error(`${world.title} 的任务规则无效\n${parsed.error.issues.map((issue) => formatValidationIssue(issue.path, issue.message, world.id)).join('\n')}`);
    const bytes = new TextEncoder().encode(text);
    documentTexts.set(world.id, text);
    if (bytes.byteLength > 512_000) throw new Error(`${world.title} 超过 512 KB 的区域文件限制。`);
    worlds.push({ ...world, sha256: await sha256(bytes.buffer) });
    worldDocuments.push({ id: world.id, contentBase64: encodeBase64(bytes) });
  }
  for (const source of manifest.worlds.filter((world) => world.type === 'adventure')) {
    const adventure = readAdventureRules(documentTexts.get(source.id) ?? '');
    if (!adventure) continue;
    for (const reference of source.references ?? []) {
      const target = manifest.worlds.find((world) => world.id === reference.worldId);
      const targetText = target ? documentTexts.get(target.id) ?? '' : '';
      if (reference.relation === 'practice') {
        const scenario = readNestedDraft<ArenaScenarioDraft>(targetText, 'scenario');
        if (scenario && scenario.rootComponent !== adventure.component) throw new Error(`${source.title} 的性能擂台路线关联了「${scenario.rootLabel || scenario.rootComponent}」，与本关观察部件「${adventure.component}」不一致。`);
      } else if (reference.relation === 'diagnosis') {
        const gameCase = readClinicDraft(targetText);
        const causes = gameCase ? [...new Set([gameCase.rootCause, ...(gameCase.rootCauses ?? [])])] : [];
        if (gameCase && !causes.includes(adventure.component as ComponentId)) throw new Error(`${source.title} 的门诊路线「${target?.title ?? reference.worldId}」不包含本关观察部件「${adventure.component}」作为病因。`);
      }
    }
  }
  let totalAssetBytes = 0;
  for (const asset of manifest.assets) {
    const file = workspace.sourceFiles.get(asset.path);
    if (!file) throw new Error(`缺少素材文件：${asset.path}`);
    totalAssetBytes += file.size;
    if (file.size > 16_777_216) throw new Error(`${asset.path} 超过 16 MiB 的单文件限制。`);
    if (totalAssetBytes > 67_108_864) throw new Error('素材总量超过此版本 64 MiB 的限制。');
    const buffer = await file.arrayBuffer();
    if (await sha256(buffer) !== asset.sha256.toLowerCase()) throw new Error(`素材校验失败：${asset.path} 的 SHA-256 与清单不一致。`);
    if (asset.kind === 'model' && asset.path.toLowerCase().endsWith('.glb')) {
      const inspection = inspectGlbAsset(buffer);
      if (!inspection.valid) {
        const report = inspection.errors.map((issue) => {
          if (issue.includes('references external file')) return `存在外链依赖（${issue.match(/"([^"]+)"/)?.[1] ?? '纹理或缓冲区'}）；请在 Blender 中打包依赖并导出为自包含 GLB。`;
          if (issue.includes('triangle count')) return `三角面过多：${inspection.stats.triangles.toLocaleString()}，上限为 100,000；请减面或提供 LOD。`;
          if (issue.includes('vertex count')) return `顶点过多：${inspection.stats.vertices.toLocaleString()}，上限为 500,000；请优化网格。`;
          if (issue.includes('draw primitive count')) return `绘制网格过多：${inspection.stats.primitives}，上限为 128；请合并网格或材质。`;
          if (issue.includes('KHR_draco_mesh_compression') || issue.includes('EXT_meshopt_compression')) return `当前预览不支持此压缩方式（${issue.split(' ')[0]}）；请导出未压缩的 GLB。`;
          return `GLB 结构检查：${issue}`;
        });
        throw new Error(`模型质量检查未通过：${asset.path}\n${report.join('\n')}`);
      }
      for (const warning of inspection.warnings) {
        notes.push(`${asset.path}：${warning.includes('triangles') ? '三角面较多，建议为移动设备减面或提供 LOD。' : '绘制网格较多，建议合并材质或网格以减少绘制调用。'}`);
      }
    }
    assets.push({ id: asset.id, contentBase64: encodeBase64(new Uint8Array(buffer)) });
  }
  return { manifest: { ...manifest, worlds }, worldDocuments, assets, notes };
}

function formatDate(value: string | null) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? value : new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

function nextContentVersion(currentVersion: string, usedVersions: Set<string>) {
  for (let revision = 1; revision <= 9999; revision += 1) {
    const suffix = `.rev${revision}`;
    const candidate = `${currentVersion.slice(0, 100 - suffix.length)}${suffix}`;
    if (!usedVersions.has(candidate)) return candidate;
  }
  throw new Error('无法自动生成新的内容版本号，请手动填写。');
}

function apiError(value: unknown, fallback: string) {
  if (!isRecord(value) || typeof value.error !== 'string') return fallback;
  const messages: Record<string, string> = {
    unauthorized: '管理口令不正确或已过期。',
    insufficient_admin_scope: '当前角色没有执行此操作的权限。',
    content_admin_configuration_invalid: '服务端内容后台角色口令配置无效；每个角色需使用不同且至少 32 位的口令。',
    content_publishing_not_configured: '服务端尚未配置内容后台口令。',
    content_version_conflict: '这个版本号已发布过不同内容，请递增版本号后再发布。',
    content_documents_conflict: '该版本已存在不同的区域文件，请使用新的版本号。',
    content_self_review_forbidden: '提交者不能审核自己的版本，请由另一位审核员复核。',
    content_release_not_in_review: '这个版本已处理过，刷新列表后再查看当前状态。',
    content_release_not_approved: '只有审核通过的版本才能开始灰度或上线。',
    content_rollout_must_be_paused: '请先暂停灰度版本，再执行回滚。',
    content_release_not_rollbackable: '只有已归档版本可以恢复。',
  };
  return messages[value.error] ?? `服务端拒绝了请求：${value.error}`;
}

export function ContentStudio() {
  const [token, setToken] = useState('');
  const [connected, setConnected] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [releases, setReleases] = useState<Release[]>([]);
  const [permissions, setPermissions] = useState<AdminPermissions>({ role: 'owner', canPublish: false, canReview: false, canRollout: false, canRollback: false });
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [remoteDraft, setRemoteDraft] = useState<RemoteStudioDraft | null>(null);
  const [personalDraftPreview, setPersonalDraftPreview] = useState(false);
  const [portableDraft, setPortableDraft] = useState<StudioDraftPayload | null>(null);
  const [workspaceBackups, setWorkspaceBackups] = useState<WorkspaceBackup[]>([]);
  const [draftScope, setDraftScope] = useState('');
  const [draftRevision, setDraftRevision] = useState(0);
  const [sharedDraftUpdateRevision, setSharedDraftUpdateRevision] = useState<number | null>(null);
  const [draftBroadcastSupported, setDraftBroadcastSupported] = useState<boolean | null>(null);
  const [draftBusy, setDraftBusy] = useState(false);
  const [selectedWorldId, setSelectedWorldId] = useState('');
  const [worldSearch, setWorldSearch] = useState('');
  const [worldTypeFilter, setWorldTypeFilter] = useState('');
  const [selectedAssetId, setSelectedAssetId] = useState('');
  const [issues, setIssues] = useState<string[]>([]);
  const [validated, setValidated] = useState<PublishPackage | null>(null);
  const [uncertainPublishes, setUncertainPublishes] = useState<UncertainPublish[]>([]);
  const [existingLookupVersions, setExistingLookupVersions] = useState<string[]>([]);
  const [publishStorageNotice, setPublishStorageNotice] = useState('');
  const [publishConfirmedRefreshVersion, setPublishConfirmedRefreshVersion] = useState<string | null>(null);
  const [publishStatusChecking, setPublishStatusChecking] = useState(false);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [rollbackTarget, setRollbackTarget] = useState('');
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [rolloutValues, setRolloutValues] = useState<Record<string, number>>({});
  const [clinicPreviewSelections, setClinicPreviewSelections] = useState<string[]>([]);
  const [clinicPreviewSubmitted, setClinicPreviewSubmitted] = useState(false);
  const [publishConflictVersion, setPublishConflictVersion] = useState<string | null>(null);
  const [savedConflictDraft, setSavedConflictDraft] = useState<SavedConflictDraft | null>(null);
  const [conflictDraftPersistenceError, setConflictDraftPersistenceError] = useState('');
  const directoryInput = useRef<HTMLInputElement | null>(null);
  const filesInput = useRef<HTMLInputElement | null>(null);
  const portableInput = useRef<HTMLInputElement | null>(null);
  const contentVersionInput = useRef<HTMLInputElement | null>(null);
  const draftBroadcastChannel = useRef<BroadcastChannel | null>(null);
  const bindDirectoryInput = useCallback((input: HTMLInputElement | null) => {
    directoryInput.current = input;
    input?.setAttribute('webkitdirectory', '');
    input?.setAttribute('directory', '');
  }, []);
  const selectedWorld = workspace?.manifest.worlds.find((world) => world.id === selectedWorldId) ?? workspace?.manifest.worlds[0];
  const worldTypes = [...new Set(workspace?.manifest.worlds.map(world => world.type) ?? [])];
  const worldQuery = worldSearch.trim().toLocaleLowerCase();
  const filteredWorlds = (workspace?.manifest.worlds ?? []).map((world, index) => ({ world, index })).filter(({ world }) =>
    (!worldTypeFilter || world.type === worldTypeFilter) &&
    (!worldQuery || [world.title, world.id, world.type, worldTypeLabel(world.type)].some(value => value.toLocaleLowerCase().includes(worldQuery))),
  );
  const selectedAsset = workspace?.manifest.assets.find((asset) => asset.id === selectedAssetId) ?? workspace?.manifest.assets[0] ?? null;
  const selectedAssetFile = selectedAsset ? workspace?.sourceFiles.get(selectedAsset.path) ?? null : null;
  const selectedDocument = selectedWorld && workspace ? workspace.worldDocuments[selectedWorld.id] : '';
  const selectedBuildChallenge = selectedWorld?.type === 'builder' ? readBuilderDraft(selectedDocument) : null;
  const selectedClinicCase = selectedWorld?.type === 'clinic' ? readClinicDraft(selectedDocument) : null;
  const selectedArenaScenario = selectedWorld?.type === 'arena' ? readNestedDraft<ArenaScenarioDraft>(selectedDocument, 'scenario') : null;
  const selectedTowerDefense = selectedWorld?.type === 'tower-defense' ? readNestedDraft<TowerDefenseDraft>(selectedDocument, 'challenge') : null;
  const selectedBootScenario = selectedWorld?.type === 'boot-escape' ? readNestedDraft<BootScenarioDraft>(selectedDocument, 'scenario') : null;
  const selectedAdventureRules = selectedWorld?.type === 'adventure' ? readAdventureRules(selectedDocument) : null;
  const clinicRootCauses = selectedClinicCase
    ? [...new Set([selectedClinicCase.rootCause, ...(selectedClinicCase.rootCauses ?? [])].filter((id) => typeof id === 'string'))]
    : [];
  const clinicPreviewIsCorrect = clinicPreviewSelections.length === clinicRootCauses.length &&
    clinicRootCauses.every((rootCause) => clinicPreviewSelections.includes(rootCause));
  const activeRelease = releases.find((release) => release.status === 'published');
  const usedVersions = useMemo(() => new Set([...releases.map(release => release.content_version), ...existingLookupVersions]),
    [releases, existingLookupVersions]);
  const hasUncheckedPublish = uncertainPublishes.some(attempt => !attempt.absenceConfirmed);
  const uncertainVersions = new Set(uncertainPublishes.map(attempt => attempt.version));
  const remoteDraftComparison = useMemo(() => workspace && remoteDraft
    ? compareStudioDrafts(workspace, remoteDraft.payload)
    : null, [workspace, remoteDraft]);
  const [draftHashCheck, setDraftHashCheck] = useState<{
    files: Map<string, File>; assets: Asset[]; remote: RemoteStudioDraft; issues: string[];
  } | null>(null);
  const draftFiles = workspace?.sourceFiles;
  const draftAssets = workspace?.manifest.assets;
  useEffect(() => {
    if (!draftFiles || !draftAssets || !remoteDraft) return;
    let cancelled = false;
    const files = draftFiles;
    const assets = draftAssets;
    const remote = remoteDraft;
    void (async () => {
      const issues: string[] = [];
      try {
        const cloudFiles = decodeStudioDraft(remote.payload);
        const cloudManifest = remote.payload.manifest as Partial<Manifest> | null;
        for (const [label, sourceAssets, sources] of [
          ['本机', assets, files],
          ['云端', Array.isArray(cloudManifest?.assets) ? cloudManifest.assets : [], cloudFiles],
        ] as const) {
          for (const asset of sourceAssets) {
            if (cancelled) return;
            const file = sources.get(asset.path);
            if (file && await sha256(await file.arrayBuffer()) !== asset.sha256.toLowerCase()) {
              issues.push(`${label}素材「${asset.id}」的文件与清单哈希不一致。`);
            }
          }
        }
      } catch {
        issues.push('无法校验素材文件哈希，差异预览可能不完整。');
      }
      if (!cancelled) setDraftHashCheck({ files, assets, remote, issues });
    })();
    return () => { cancelled = true; };
  }, [draftFiles, draftAssets, remoteDraft]);
  const currentHashCheck = draftHashCheck?.files === draftFiles && draftHashCheck?.assets === draftAssets && draftHashCheck?.remote === remoteDraft ? draftHashCheck : null;
  const knownSharedDraftRevision = Math.max(draftRevision, personalDraftPreview ? 0 : remoteDraft?.revision ?? 0);

  useEffect(() => {
    setSharedDraftUpdateRevision(null);
    if (!connected || !permissions.canPublish || !draftScope) {
      draftBroadcastChannel.current = null;
      setDraftBroadcastSupported(null);
      return;
    }
    if (typeof BroadcastChannel === 'undefined') {
      setDraftBroadcastSupported(false);
      return;
    }
    let channel: BroadcastChannel;
    try {
      // The scope is a credential digest. Broadcast only the revision, never the credential or draft payload.
      channel = new BroadcastChannel(`pc-world-content-draft:${draftScope}`);
    } catch {
      setDraftBroadcastSupported(false);
      return;
    }
    draftBroadcastChannel.current = channel;
    setDraftBroadcastSupported(true);
    channel.onmessage = (event: MessageEvent<unknown>) => {
      if (!isRecord(event.data) || event.data.type !== 'shared-draft-saved' || event.data.scope !== draftScope ||
          !Number.isSafeInteger(event.data.revision) || (event.data.revision as number) <= knownSharedDraftRevision) return;
      const revision = event.data.revision as number;
      setSharedDraftUpdateRevision(current => current === null ? revision : Math.max(current, revision));
    };
    return () => {
      if (draftBroadcastChannel.current === channel) draftBroadcastChannel.current = null;
      channel.close();
    };
  }, [connected, permissions.canPublish, draftScope, knownSharedDraftRevision]);

  async function loadReleases(secret: string): Promise<{ access: AdminPermissions; releases: Release[] }> {
    const response = await fetch('/api/admin/content/releases', { headers: { Authorization: `Bearer ${secret}`, Accept: 'application/json' }, cache: 'no-store' });
    const payload: unknown = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(apiError(payload, `读取版本历史失败（${response.status}）。`));
    if (!isRecord(payload) || !Array.isArray(payload.releases) || !isRecord(payload.permissions)) throw new Error('版本历史或权限响应格式无效。');
    const rawPermissions = payload.permissions;
    if (rawPermissions.role !== 'owner' && rawPermissions.role !== 'content_reviewer' && rawPermissions.role !== 'content_publisher' && rawPermissions.role !== 'release_manager') throw new Error('内容后台返回了未知角色。');
    const access: AdminPermissions = {
      role: rawPermissions.role,
      canPublish: rawPermissions.canPublish === true,
      canReview: rawPermissions.canReview === true,
      canRollout: rawPermissions.canRollout === true,
      canRollback: rawPermissions.canRollback === true,
    };
    const nextReleases = payload.releases as Release[];
    setReleases(nextReleases);
    setPermissions(access);
    return { access, releases: nextReleases };
  }

  async function connect() {
    if (connecting) return;
    const candidate = token.trim();
    if (candidate.length < 32) { setNotice('请输入服务端配置的管理口令（至少 32 位）。'); return; }
    setConnecting(true);
    setNotice('正在验证管理权限…');
    try {
      const { access } = await loadReleases(candidate);
      const scope = await credentialScope(candidate);
      let savedDraft = access.canPublish ? await readConflictDraft(conflictDraftKey(scope)).catch(() => null) : null;
      // Legacy drafts have no recorded owner. Only the administrator can recover them.
      if (!savedDraft && access.role === 'owner') {
        const legacy = await readConflictDraft(CONFLICT_DRAFT_KEY).catch(() => null);
        if (legacy) {
          await writeConflictDraft(legacy, conflictDraftKey(scope));
          await writeConflictDraft(null, CONFLICT_DRAFT_KEY);
          savedDraft = legacy;
        }
      }
      const backups = access.canPublish ? await readWorkspaceBackups(scope).catch(() => []) : [];
      let publishStorageUnavailable = false;
      const savedPublishes = access.canPublish ? await readPublishAttempts(scope).catch(() => {
        publishStorageUnavailable = true;
        return [];
      }) : [];
      setPermissions(access);
      setToken(candidate);
      setConnected(true);
      setDraftScope(scope);
      setUncertainPublishes(savedPublishes);
      setPublishStorageNotice(publishStorageUnavailable
        ? '无法读取本机发布查证记录。如有结果未知的提交，请先核对发布历史。'
        : '');
      setSharedDraftUpdateRevision(null);
      setSavedConflictDraft(savedDraft);
      setWorkspaceBackups(backups);
      setNotice(savedDraft
        ? `后台已连接。发现 ${savedDraft.conflictVersion} 的未解决冲突草稿，可恢复后继续编辑。`
        : '后台已连接。管理口令只保留在当前页面内存中。');
    } catch (error) {
      setConnected(false);
      setNotice(error instanceof Error ? error.message : '无法连接内容后台。');
    } finally { setConnecting(false); }
  }

  async function disconnect() {
    if (busy || draftBusy || publishStatusChecking) return;
    setDraftBusy(true);
    try { await backupCurrentWorkspace(); }
    catch {
      if (!window.confirm('无法备份当前工作区。仍要断开连接并丢弃未保存的编辑吗？')) { setDraftBusy(false); return; }
    }
    setConnected(false);
    setToken('');
    setDraftScope('');
    setUncertainPublishes([]);
    setExistingLookupVersions([]);
    setPublishStorageNotice('');
    setPublishConfirmedRefreshVersion(null);
    setSharedDraftUpdateRevision(null);
    setDraftBroadcastSupported(null);
    setWorkspace(null);
    setValidated(null);
    setIssues([]);
    setSavedConflictDraft(null);
    setPublishConflictVersion(null);
    setRemoteDraft(null);
    setPortableDraft(null);
    setWorkspaceBackups([]);
    setDraftRevision(0);
    setReleases([]);
    setPermissions({ role: 'owner', canPublish: false, canReview: false, canRollout: false, canRollback: false });
    setNotice('已清除本页管理口令。');
    setDraftBusy(false);
  }

  async function fetchCloudDraft(personal = false): Promise<RemoteStudioDraft | null> {
    const response = await fetch(personal ? '/api/admin/content/draft' : '/api/admin/content/shared-draft', { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
    const data: unknown = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(apiError(data, `读取云端草稿失败（${response.status}）。`));
    if (!isRecord(data)) throw new Error('云端草稿响应无效。');
    if (data.draft === null) return null;
    if (!isRecord(data.draft) || !Number.isSafeInteger(data.draft.revision) || typeof data.draft.updated_at !== 'string' ||
        !isRecord(data.draft.payload) || !isRecord(data.draft.payload.manifest) ||
        !Array.isArray(data.draft.payload.manifest.worlds) || !Array.isArray(data.draft.payload.manifest.assets) ||
        !isRecord(data.draft.payload.worldDocuments) || !Array.isArray(data.draft.payload.assets)) throw new Error('云端草稿格式无效。');
    return data.draft as RemoteStudioDraft;
  }

  async function inspectCloudDraft(personal = false) {
    setDraftBusy(true);
    try {
      const draft = await fetchCloudDraft(personal);
      setPersonalDraftPreview(personal);
      setRemoteDraft(draft);
      if (!personal) setSharedDraftUpdateRevision(null);
      setNotice(draft ? `${personal ? '旧个人' : '共享'}草稿 v${draft.revision} 已读取，请选择恢复或保留本机内容。` : personal ? '此管理口令尚无旧个人草稿。' : '尚无共享草稿。');
    } catch (error) { setNotice(error instanceof Error ? error.message : '读取云端草稿失败。'); }
    finally { setDraftBusy(false); }
  }

  async function saveCloudDraft(expectedRevision = draftRevision) {
    if (!workspace || !connected || !permissions.canPublish) return;
    setDraftBusy(true);
    try {
      const payload = await encodeStudioDraft(workspace);
      const response = await fetch('/api/admin/content/shared-draft', {
        method: 'PUT', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ revision: expectedRevision, payload }),
      });
      const data: unknown = await response.json().catch(() => ({}));
      if (response.status === 409) {
        await backupCurrentWorkspace();
        setPersonalDraftPreview(false);
        setRemoteDraft(await fetchCloudDraft());
        setNotice('共享草稿已被其他管理员更新。本机工作区已备份，请选择恢复共享草稿或显式覆盖。');
        return;
      }
      if (!response.ok || !isRecord(data) || !isRecord(data.draft) || !Number.isSafeInteger(data.draft.revision))
        throw new Error(apiError(data, `保存云端草稿失败（${response.status}）。`));
      setDraftRevision(data.draft.revision as number);
      setRemoteDraft(null);
      setSharedDraftUpdateRevision(null);
      try {
        draftBroadcastChannel.current?.postMessage({ type: 'shared-draft-saved', scope: draftScope, revision: data.draft.revision });
      } catch { setDraftBroadcastSupported(false); }
      setNotice(`共享草稿 v${data.draft.revision} 已保存，其他有发布权限的管理员可读取。`);
    } catch (error) { setNotice(error instanceof Error ? error.message : '保存云端草稿失败。'); }
    finally { setDraftBusy(false); }
  }

  async function backupCurrentWorkspace() {
    if (!workspace) return;
    const savedAt = new Date().toISOString();
    if (!draftScope) throw new Error('请先连接管理后台。');
    const entry = { key: WORKSPACE_BACKUP_PREFIX + draftScope + ':' + crypto.randomUUID(), draft: {
      workspace, conflictVersion: workspace.manifest.contentVersion, savedAt,
    } };
    await writeConflictDraft(entry.draft, entry.key);
    setWorkspaceBackups(current => [entry, ...current]);
  }

  function showWorkspace(next: Workspace, revision: number) {
    setWorkspace(next);
    setSelectedWorldId(next.manifest.worlds[0]?.id ?? '');
    setSelectedAssetId(next.manifest.assets[0]?.id ?? '');
    setValidated(null);
    setIssues([]);
    setPublishConflictVersion(null);
    setClinicPreviewSelections([]);
    setClinicPreviewSubmitted(false);
    setDraftRevision(revision);
  }

  async function downloadPortableDraft() {
    if (!workspace) return;
    setDraftBusy(true);
    try {
      const text = serializeStudioDraftArchive(await encodeStudioDraft(workspace));
      const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = `pc-world-${workspace.manifest.contentVersion.replace(/[^a-zA-Z0-9._-]/g, '_')}.studio.json`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setNotice('草稿文件已生成，可在其他浏览器或轮换口令后导入。');
    } catch (error) { setNotice(error instanceof Error ? error.message : '导出草稿失败。'); }
    finally { setDraftBusy(false); }
  }

  async function stagePortableDraft(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    setDraftBusy(true);
    try {
      if (file.size > 100_000_000) throw new Error('草稿文件超过 100 MB。');
      const payload = parseStudioDraftArchive(await file.text());
      setPortableDraft(payload);
      setNotice('草稿文件已检查，请确认后恢复。当前工作区尚未更改。');
    } catch (error) { setPortableDraft(null); setNotice(error instanceof Error ? error.message : '读取草稿失败。'); }
    finally { setDraftBusy(false); }
  }

  async function restorePortableDraft() {
    if (!portableDraft) return;
    setDraftBusy(true);
    try {
      const manifest = portableDraft.manifest as Manifest;
      const next = { manifest, worldDocuments: portableDraft.worldDocuments, sourceFiles: decodeStudioDraft(portableDraft) };
      await backupCurrentWorkspace();
      showWorkspace(next, 0);
      setPortableDraft(null);
      setRemoteDraft(null);
      setNotice('草稿文件已恢复。请重新校验；保存云端时仍会检查版本。');
    } catch (error) { setNotice(error instanceof Error ? error.message : '恢复失败，当前工作区未更改。'); }
    finally { setDraftBusy(false); }
  }

  async function restoreWorkspaceBackup(entry: WorkspaceBackup) {
    setDraftBusy(true);
    try {
      await backupCurrentWorkspace();
      showWorkspace(entry.draft.workspace, 0);
      setRemoteDraft(null);
      setNotice('本机工作区备份已恢复，替换前的工作区已另存备份。');
    } catch (error) { setNotice(error instanceof Error ? error.message : '恢复失败，当前工作区未更改。'); }
    finally { setDraftBusy(false); }
  }

  async function deleteWorkspaceBackup(key: string) {
    if (!window.confirm('确定删除这份本机工作区备份？此操作无法撤销。')) return;
    try {
      await writeConflictDraft(null, key);
      setWorkspaceBackups(current => current.filter(entry => entry.key !== key));
    } catch (error) { setNotice(error instanceof Error ? error.message : '删除备份失败。'); }
  }

  async function restoreCloudDraft() {
    if (!remoteDraft) return;
    setDraftBusy(true);
    try {
      const manifest = remoteDraft.payload.manifest as Manifest;
      const sourceFiles = decodeStudioDraft(remoteDraft.payload);
      if (manifest.schemaVersion !== 1 || !manifest.worlds.every(world => typeof world.id === 'string' &&
          typeof remoteDraft.payload.worldDocuments[world.id] === 'string') ||
          !manifest.assets.every(asset => sourceFiles.has(asset.path))) throw new Error('云端草稿缺少任务或素材。');
      await backupCurrentWorkspace();
      showWorkspace({ manifest, worldDocuments: remoteDraft.payload.worldDocuments, sourceFiles }, personalDraftPreview ? 0 : remoteDraft.revision);
      setRemoteDraft(null);
      setNotice('云端草稿已恢复到本机工坊。');
    } catch (error) { setNotice(error instanceof Error ? error.message : '恢复云端草稿失败。'); }
    finally { setDraftBusy(false); }
  }

  async function importDirectory(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.currentTarget.files ?? []);
    const hasRelativePaths = files.some((file) => Boolean(file.webkitRelativePath));
    event.currentTarget.value = '';
    setPublishConflictVersion(null);
    setIssues([]);
    setValidated(null);
    setNotice('正在读取内容包并检查文件…');
    try {
      const paths = files.map((file) => (file.webkitRelativePath || file.name).replaceAll('\\', '/').replace(/^\.\//, ''));
      const manifests = paths.map((path, index) => ({ path, file: files[index] })).filter(({ path }) => path.endsWith('/manifest.json') || path === 'manifest.json');
      if (manifests.length !== 1) throw new Error(manifests.length ? '选择中有多个 manifest.json；请只选择单个版本的内容包。' : '选择中没有 manifest.json。');
      const manifestFile = manifests[0];
      const prefix = manifestFile.path.slice(0, manifestFile.path.lastIndexOf('/') + 1);
      const sourceFiles = new Map<string, File>();
      const parsed = contentManifestSchema.safeParse(JSON.parse(await manifestFile.file.text()));
      if (!parsed.success) throw new Error(`manifest 校验失败\n${parsed.error.issues.map((issue) => `${issue.path.join('.') || 'manifest'}：${issue.message}`).join('\n')}`);
      const manifest = parsed.data as Manifest;
      const declaredPaths = [...new Set([...manifest.worlds.map(world => world.contentFile), ...manifest.assets.map(asset => asset.path)])];
      if (hasRelativePaths) {
        files.forEach((file, index) => {
          if (paths[index].startsWith(prefix)) sourceFiles.set(paths[index].slice(prefix.length), file);
        });
      } else {
        const basenameCount = (value: string) => declaredPaths.filter(path => path.split('/').at(-1) === value).length;
        for (const declared of declaredPaths) {
          const exact = files.map((file, index) => ({ file, path: paths[index] })).filter(item => item.path === declared);
          if (exact.length === 1) { sourceFiles.set(declared, exact[0].file); continue; }
          if (exact.length > 1) throw new Error(`文件路径重复：${declared}。请改用目录方式导入。`);
          const basename = declared.split('/').at(-1) ?? declared;
          const matches = files.map((file, index) => ({ file, path: paths[index] })).filter(item => item.path.split('/').at(-1) === basename);
          if (matches.length !== 1 || basenameCount(basename) !== 1) {
            throw new Error(`无法唯一映射“${basename}”到内容包声明的路径“${declared}”。嵌套目录中有同名文件时，请使用目录方式导入。`);
          }
          sourceFiles.set(declared, matches[0].file);
        }
      }
      const worldDocuments: Record<string, string> = {};
      for (const world of manifest.worlds) {
        const file = sourceFiles.get(world.contentFile);
        if (!file) throw new Error(`目录缺少区域文件：${world.contentFile}`);
        worldDocuments[world.id] = await file.text();
      }
      for (const asset of manifest.assets) if (!sourceFiles.has(asset.path)) throw new Error(`目录缺少素材文件：${asset.path}`);
      const imported = { manifest, worldDocuments, sourceFiles };
      const result = await validateWorkspace(imported);
      await backupCurrentWorkspace();
      setWorkspace(imported);
      setDraftRevision(0);
      setSelectedWorldId(manifest.worlds[0]?.id ?? '');
      setSelectedAssetId(manifest.assets[0]?.id ?? '');
      setClinicPreviewSelections([]);
      setClinicPreviewSubmitted(false);
      const versionExists = usedVersions.has(result.manifest.contentVersion);
      setValidated(versionExists ? null : result);
      setNotice(versionExists
        ? `内容包可编辑；版本 ${result.manifest.contentVersion} 已存在，请提高版本号后再发布。`
        : `内容包已载入：${manifest.worlds.length} 个战区、${manifest.assets.length} 个素材，校验通过。`);
    } catch (error) {
      setIssues((error instanceof Error ? error.message : '内容包读取失败。').split('\n'));
      setNotice('导入未完成，请检查内容包后重试。');
    }
  }

  function patchManifest(patch: Partial<Pick<Manifest, 'contentVersion' | 'releaseNotes'>>) {
    setWorkspace((current) => current ? { ...current, manifest: { ...current.manifest, ...patch } } : current);
    if (patch.contentVersion && patch.contentVersion !== publishConflictVersion) setPublishConflictVersion(null);
    setValidated(null);
  }
  function patchWorld(patch: Partial<Pick<World, 'title' | 'objective' | 'references'>>) {
    if (!selectedWorld) return;
    setWorkspace((current) => current ? { ...current, manifest: { ...current.manifest, worlds: current.manifest.worlds.map((world) => world.id === selectedWorld.id ? { ...world, ...patch } : world) } } : current);
    setValidated(null);
  }
  function toggleWorldReference(relation: WorldRelation, worldId: string, checked: boolean) {
    if (!selectedWorld || selectedWorld.type !== 'adventure') return;
    const current = selectedWorld.references ?? [];
    const next = current.filter((reference) => !(reference.relation === relation && reference.worldId === worldId));
    if (checked) next.push({ relation, worldId });
    patchWorld({ references: next });
  }
  function patchDocument(text: string) {
    if (!selectedWorld) return;
    setWorkspace((current) => current ? { ...current, worldDocuments: { ...current.worldDocuments, [selectedWorld.id]: text } } : current);
    setValidated(null);
    setClinicPreviewSelections([]);
    setClinicPreviewSubmitted(false);
  }
  function patchClinicCase(patch: Partial<GameCase>) {
    if (!workspace || !selectedWorld || selectedWorld.type !== 'clinic') return;
    let document: unknown;
    try { document = JSON.parse(selectedDocument); } catch { return; }
    if (!isRecord(document) || !isRecord(document.gameCase)) return;
    const gameCase = { ...document.gameCase, ...patch };
    const nextDocument = JSON.stringify({ ...document, gameCase }, null, 2);
    setWorkspace((current) => current ? {
      ...current,
      manifest: {
        ...current.manifest,
        worlds: current.manifest.worlds.map((world) => world.id === selectedWorld.id ? {
          ...world,
          ...(typeof gameCase.name === 'string' ? { title: gameCase.name } : {}),
          ...(typeof gameCase.symptom === 'string' ? { objective: gameCase.symptom } : {}),
        } : world),
      },
      worldDocuments: { ...current.worldDocuments, [selectedWorld.id]: nextDocument },
    } : current);
    setValidated(null);
    setClinicPreviewSelections([]);
    setClinicPreviewSubmitted(false);
  }
  function patchBuilderChallenge(patch: Partial<BuildChallenge>) {
    if (!workspace || !selectedWorld || selectedWorld.type !== 'builder') return;
    let document: unknown;
    try { document = JSON.parse(selectedDocument); } catch { return; }
    if (!isRecord(document) || !isRecord(document.challenge)) return;
    const challenge = { ...document.challenge, ...patch };
    const nextDocument = JSON.stringify({ ...document, challenge }, null, 2);
    setWorkspace((current) => current ? {
      ...current,
      manifest: {
        ...current.manifest,
        worlds: current.manifest.worlds.map((world) => world.id === selectedWorld.id ? {
          ...world,
          ...(typeof challenge.title === 'string' ? { title: challenge.title } : {}),
          ...(typeof challenge.brief === 'string' ? { objective: challenge.brief } : {}),
        } : world),
      },
      worldDocuments: { ...current.worldDocuments, [selectedWorld.id]: nextDocument },
    } : current);
    setValidated(null);
  }
  function patchStructuredSection(sectionKey: 'scenario' | 'challenge', patch: object) {
    if (!workspace || !selectedWorld) return;
    let document: unknown;
    try { document = JSON.parse(selectedDocument); } catch { return; }
    if (!isRecord(document) || !isRecord(document[sectionKey])) return;
    const section = { ...document[sectionKey], ...patch } as Record<string, unknown>;
    const nextDocument = JSON.stringify({ ...document, [sectionKey]: section }, null, 2);
    const displayTitle = typeof section.title === 'string' ? section.title : selectedWorld.title;
    const displayObjective = typeof section.intro === 'string'
      ? section.intro
      : typeof section.symptom === 'string' ? section.symptom : selectedWorld.objective;
    setWorkspace((current) => current ? {
      ...current,
      manifest: {
        ...current.manifest,
        worlds: current.manifest.worlds.map((world) => world.id === selectedWorld.id
          ? { ...world, title: displayTitle, objective: displayObjective }
          : world),
      },
      worldDocuments: { ...current.worldDocuments, [selectedWorld.id]: nextDocument },
    } : current);
    setValidated(null);
  }
  function patchArenaScenario(patch: Partial<ArenaScenarioDraft>) { patchStructuredSection('scenario', patch); }
  function patchTowerDefense(patch: Partial<TowerDefenseDraft>) { patchStructuredSection('challenge', patch); }
  function patchBootScenario(patch: Partial<BootScenarioDraft>) { patchStructuredSection('scenario', patch); }
  function patchAdventureRules(patch: Partial<AdventureRuleDraft>) {
    if (!workspace || !selectedWorld || selectedWorld.type !== 'adventure') return;
    let document: unknown;
    try { document = JSON.parse(selectedDocument); } catch { return; }
    if (!isRecord(document)) return;
    setWorkspace((current) => current ? {
      ...current,
      worldDocuments: { ...current.worldDocuments, [selectedWorld.id]: JSON.stringify({ ...document, ...patch }, null, 2) },
    } : current);
    setValidated(null);
  }
  function patchBootStep(index: number, patch: Partial<BootStepDraft>) {
    if (!selectedBootScenario) return;
    patchBootScenario({ steps: selectedBootScenario.steps.map((step, stepIndex) => stepIndex === index ? { ...step, ...patch } : step) });
  }
  function patchBootOption(stepIndex: number, optionIndex: number, patch: Partial<BootOptionDraft>) {
    if (!selectedBootScenario) return;
    patchBootStep(stepIndex, { options: selectedBootScenario.steps[stepIndex].options.map((option, index) => index === optionIndex ? { ...option, ...patch } : option) });
  }
  function patchClinicRepair(patch: Partial<GameCase['repair']>) {
    if (!selectedClinicCase?.repair) return;
    patchClinicCase({ repair: { ...selectedClinicCase.repair, ...patch } });
  }
  function patchClinicChoice(index: number, patch: Partial<GameCase['choices'][number]>) {
    if (!selectedClinicCase?.choices) return;
    patchClinicCase({ choices: selectedClinicCase.choices.map((choice, choiceIndex) => choiceIndex === index ? { ...choice, ...patch } : choice) });
  }
  function toggleClinicRootCause(componentId: ClinicComponentId, checked: boolean) {
    if (!selectedClinicCase) return;
    const nextCase = updateClinicRootCauses(selectedClinicCase, componentId, checked);
    if (nextCase) patchClinicCase(nextCase);
  }
  function toggleClinicPreviewChoice(componentId: string) {
    setClinicPreviewSubmitted(false);
    setClinicPreviewSelections((current) => current.includes(componentId)
      ? current.filter((id) => id !== componentId)
      : [...current, componentId]);
  }

  async function validate() {
    if (!workspace) return;
    setBusy(true); setIssues([]); setNotice('正在校验任务规则、素材哈希和发布包…');
    try {
      const result = await validateWorkspace(workspace);
      if (usedVersions.has(result.manifest.contentVersion)) throw new Error('这个版本号已经存在于发布历史中；请提高版本号，内容版本不可覆写。');
      setValidated(result);
      setNotice(`校验通过：${result.manifest.worlds.length} 个区域文件和 ${result.manifest.assets.length} 个素材。`);
    } catch (error) {
      setValidated(null);
      setIssues((error instanceof Error ? error.message : '发布包校验失败。').split('\n'));
      setNotice('校验未通过，当前版本无法发布。');
    } finally { setBusy(false); }
  }

  async function publish() {
    if (busy || draftBusy || publishStatusChecking || !workspace || !validated || !connected || !draftScope || !permissions.canPublish ||
        hasUncheckedPublish || uncertainVersions.has(validated.manifest.contentVersion)) return;
    if (usedVersions.has(validated.manifest.contentVersion)) {
      setValidated(null);
      setNotice('内容版本不可覆写。请提高版本号后重新校验。');
      return;
    }
    const packageToPublish = validated;
    const publishingVersion = packageToPublish.manifest.contentVersion;
    setBusy(true);
    let attempt: SavedPublishAttempt;
    try {
      attempt = { version: publishingVersion, manifestHash: await hashPublishManifest(packageToPublish.manifest) };
    } catch {
      setNotice('无法生成请求前的清单指纹，发布请求尚未发送。请检查加密 API 后重试。');
      setBusy(false);
      return;
    }
    // Persist before sending so a reload during the request is recoverable too.
    await writePublishAttempt(draftScope, attempt).catch(() => {
      setPublishStorageNotice(`无法保存 ${publishingVersion} 的本机查证记录。若结果未知，请在当前页面查证。刷新后可能无法恢复该记录。`);
    });
    function markPublishUncertain() {
      setUncertainPublishes(current => [
        ...current.filter(item => publishAttemptId(item) !== publishAttemptId(attempt)),
        { ...attempt, absenceConfirmed: false },
      ]);
    }
    setNotice('正在创建不可变内容版本…');
    let response: Response;
    try {
      response = await fetch('/api/admin/content/publish', {
        method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ manifest: packageToPublish.manifest, worldDocuments: packageToPublish.worldDocuments, assets: packageToPublish.assets }),
      });
    } catch {
      markPublishUncertain();
      setNotice(`发布请求连接中断，版本 ${publishingVersion} 的结果未知。不要重复提交，先查证服务端发布记录。`);
      setBusy(false);
      return;
    }
    try {
      const payload: unknown = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (response.status >= 500 || response.status === 408) {
          markPublishUncertain();
          setNotice(`服务端返回 ${response.status}，版本 ${publishingVersion} 是否已创建无法确认。不要重复提交，先查证发布记录。`);
          return;
        }
        await clearSavedPublishAttempt(attempt);
        if (response.status === 409 && isRecord(payload) && ['content_version_conflict', 'content_documents_conflict', 'content_assets_conflict'].includes(String(payload.error))) {
          const conflictVersion = publishingVersion;
          setValidated(null);
          try {
            await writeConflictDraft({ workspace, conflictVersion, savedAt: new Date().toISOString() }, conflictDraftKey(draftScope));
            setConflictDraftPersistenceError('');
          } catch (storageError) {
            setConflictDraftPersistenceError(storageError instanceof Error ? storageError.message : '本地草稿保存失败；请勿关闭此页面。');
          }
          setPublishConflictVersion(conflictVersion);
          await loadReleases(token).catch(() => undefined);
        }
        throw new Error(apiError(payload, `发布失败（${response.status}）。`));
      }
      setValidated(null);
      await clearSavedPublishAttempt(attempt);
      setPublishConfirmedRefreshVersion(publishingVersion);
      setNotice(`服务端已确认版本 ${publishingVersion} 创建成功；正在刷新发布记录。`);
      await writeConflictDraft(null, conflictDraftKey(draftScope)).catch(() => undefined);
      setSavedConflictDraft(null);
      try {
        await loadReleases(token);
        setPublishConfirmedRefreshVersion(null);
        setNotice(`版本 ${publishingVersion} 已提交，等待另一位审核员复核后才能灰度上线。`);
      } catch {
        setNotice(`服务端已确认版本 ${publishingVersion} 创建成功，但发布记录刷新失败。可单独重读记录，不要重新提交该版本。`);
      }
    } catch (error) { setNotice(error instanceof Error ? error.message : '发布失败。'); }
    finally { setBusy(false); }
  }

  async function clearSavedPublishAttempt(attempt: SavedPublishAttempt) {
    await writePublishAttempt(draftScope, attempt, true).catch(() => {
      setPublishStorageNotice(`无法清除 ${attempt.version} 的本机查证记录。重新连接后，该记录可能再次出现。`);
    });
  }

  async function checkUncertainPublish(uncertain: UncertainPublish) {
    if (!connected || !draftScope || !token || busy || draftBusy || publishStatusChecking) return;
    const attemptId = publishAttemptId(uncertain);
    setPublishStatusChecking(true);
    try {
      const query = new URLSearchParams({ contentVersion: uncertain.version });
      const response = await fetch(`/api/admin/content/releases/lookup?${query}`, {
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
        cache: 'no-store',
      });
      const payload: unknown = await response.json().catch(() => null);
      if (!response.ok || !isRecord(payload)) throw new Error('版本查证请求失败。');
      const release = payload.release;
      if (release === null) {
        setUncertainPublishes(current => current.map(attempt =>
          publishAttemptId(attempt) === attemptId ? { ...attempt, absenceConfirmed: true } : attempt));
        setNotice(`服务端当前没有版本 ${uncertain.version} 的记录。原请求仍待确认，可另存为新版本后继续。`);
        return;
      }
      if (!isRecord(release) || release.contentVersion !== uncertain.version ||
          typeof release.manifestHash !== 'string' || !/^[a-f0-9]{64}$/.test(release.manifestHash)) {
        throw new Error('版本查证响应格式无效。');
      }
      setExistingLookupVersions(current => current.includes(uncertain.version) ? current : [...current, uncertain.version]);
      if (release.manifestHash === uncertain.manifestHash) {
        await clearSavedPublishAttempt(uncertain);
        setUncertainPublishes(current => current.filter(attempt => publishAttemptId(attempt) !== attemptId));
        if (validated?.manifest.contentVersion === uncertain.version &&
            await hashPublishManifest(validated.manifest).catch(() => null) === uncertain.manifestHash) {
          setValidated(current => current === validated ? null : current);
        }
        setNotice(`已在服务端发布记录中查到与请求前保存的清单哈希一致的版本 ${uncertain.version}。该版本已创建，请勿重复提交。`);
      } else {
        setUncertainPublishes(current => current.map(attempt =>
          publishAttemptId(attempt) === attemptId ? { ...attempt, absenceConfirmed: false } : attempt));
        setNotice(`服务端存在同名版本 ${uncertain.version}，但其清单哈希与请求前保存的发布包不一致。结果仍未知，请勿覆盖或重复提交，需由发布管理员查证。`);
      }
    } catch {
      setNotice(`暂时无法查证 ${uncertain.version} 的发布结果，请稍后重试。`);
    } finally {
      setPublishStatusChecking(false);
    }
  }

  function continueWithNewPublishVersion() {
    if (!uncertainPublishes.length || hasUncheckedPublish || !workspace) return;
    const nextVersion = nextContentVersion(workspace.manifest.contentVersion, new Set([...usedVersions, ...uncertainVersions]));
    setWorkspace(current => current ? { ...current, manifest: { ...current.manifest, contentVersion: nextVersion } } : current);
    setValidated(null);
    setIssues([]);
    setNotice(`已另存当前工作区为 ${nextVersion}。请重新校验后提交。`);
  }

  async function refreshConfirmedPublish() {
    if (!publishConfirmedRefreshVersion || !token || busy || draftBusy || publishStatusChecking) return;
    setPublishStatusChecking(true);
    try {
      const { releases: history } = await loadReleases(token);
      const version = publishConfirmedRefreshVersion;
      setPublishConfirmedRefreshVersion(null);
      setNotice(history.some(release => release.content_version === version)
        ? `发布记录已刷新，版本 ${version} 已列出。`
        : `服务端已确认版本 ${version} 创建；刷新后的列表暂未列出该版本，请稍后重读记录。`);
    } catch {
      setNotice(`服务端已确认版本 ${publishConfirmedRefreshVersion} 创建成功，但列表仍无法刷新。该版本不会重复提交。`);
    } finally {
      setPublishStatusChecking(false);
    }
  }

  async function forkConflictedDraft() {
    if (!workspace || !publishConflictVersion) return;
    const nextVersion = nextContentVersion(publishConflictVersion, usedVersions);
    setWorkspace((current) => current ? { ...current, manifest: { ...current.manifest, contentVersion: nextVersion } } : current);
    setValidated(null);
    setIssues([]);
    setPublishConflictVersion(null);
    // Keep the recoverable conflict copy until the new version is published successfully.
    setNotice(`已将当前草稿另存为 ${nextVersion}；任务与素材编辑均保留。${conflictDraftPersistenceError ? '本地副本保存失败，请导出草稿以保留进度。' : '原冲突副本保留至成功提交。'}请重新校验后提交。`);
    requestAnimationFrame(() => contentVersionInput.current?.focus());
  }

  function restoreSavedConflictDraft() {
    if (!savedConflictDraft) return;
    setWorkspace(savedConflictDraft.workspace);
    setPublishConflictVersion(savedConflictDraft.conflictVersion);
    setSelectedWorldId(savedConflictDraft.workspace.manifest.worlds[0]?.id ?? '');
    setSelectedAssetId(savedConflictDraft.workspace.manifest.assets[0]?.id ?? '');
    setValidated(null);
    setIssues([]);
    setSavedConflictDraft(null);
    setNotice(`已恢复 ${savedConflictDraft.conflictVersion} 的本地冲突草稿；请另存为新版本并重新校验。`);
  }

  async function discardSavedConflictDraft() {
    try {
      await writeConflictDraft(null, conflictDraftKey(draftScope));
      setSavedConflictDraft(null);
      setNotice('已丢弃本地冲突草稿。');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : '无法清理本地草稿，请稍后重试。');
    }
  }

  async function review(contentVersion: string, decision: 'approve' | 'reject') {
    if (!connected || !token || !permissions.canReview) return;
    setBusy(true); setNotice(`正在${decision === 'approve' ? '批准' : '驳回'}版本 ${contentVersion}…`);
    try {
      const response = await fetch('/api/admin/content/review', {
        method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ contentVersion, decision, note: reviewNotes[contentVersion] ?? '' }),
      });
      const payload: unknown = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(apiError(payload, `审核失败（${response.status}）。`));
      await loadReleases(token);
      setNotice(decision === 'approve' ? `版本 ${contentVersion} 审核通过，可进入灰度发布。` : `版本 ${contentVersion} 已驳回。`);
    } catch (error) { setNotice(error instanceof Error ? error.message : '审核失败。'); }
    finally { setBusy(false); }
  }

  async function setRollout(contentVersion: string, rolloutPercent: number) {
    if (!connected || !token || !permissions.canRollout) return;
    setBusy(true); setNotice(rolloutPercent === 0 ? `正在暂停版本 ${contentVersion} 的灰度…` : `正在将版本 ${contentVersion} 调整到 ${rolloutPercent}%…`);
    try {
      const response = await fetch('/api/admin/content/rollout', {
        method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ contentVersion, rolloutPercent }),
      });
      const payload: unknown = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(apiError(payload, `发布阶段调整失败（${response.status}）。`));
      await loadReleases(token);
      setNotice(rolloutPercent === 0 ? `版本 ${contentVersion} 灰度已暂停。` : rolloutPercent === 100 ? `版本 ${contentVersion} 已全量上线。` : `版本 ${contentVersion} 正在向 ${rolloutPercent}% 的玩家灰度。`);
    } catch (error) { setNotice(error instanceof Error ? error.message : '发布阶段调整失败。'); }
    finally { setBusy(false); }
  }

  async function rollback(contentVersion: string) {
    if (!connected || !token || !permissions.canRollback) return;
    setBusy(true); setNotice(`正在恢复版本 ${contentVersion}…`);
    try {
      const response = await fetch('/api/admin/content/rollback', {
        method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ contentVersion }),
      });
      const payload: unknown = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(apiError(payload, `回滚失败（${response.status}）。`));
      await loadReleases(token); setRollbackTarget(''); setNotice(`已将线上内容恢复到 ${contentVersion}。`);
    } catch (error) { setNotice(error instanceof Error ? error.message : '回滚失败。'); }
    finally { setBusy(false); }
  }

  return (
    <main className="content-studio">
      <header className="studio-topbar">
        <a className="studio-brand" href="/" aria-label="返回 PC WORLD"><span className="studio-brand-mark"><i /><i /><i /></span><span><strong>PC WORLD</strong><small>CONTENT STUDIO</small></span></a>
        <div className="studio-topbar-center"><span className="studio-live-dot" /> CONTENT OPS <span>/</span> LIVE RELEASES</div>
        <div className="studio-topbar-actions"><a className="studio-text-link" href="/">返回游戏</a>{connected && <button className="studio-quiet-button" disabled={draftBusy || busy || publishStatusChecking} onClick={disconnect}>断开连接</button>}</div>
      </header>
      <div className="studio-shell">
        <section className="studio-hero"><div><div className="studio-kicker"><span>运营控制台</span><b>·</b> STORY & MISSION PIPELINE</div><h1>让每一片战区<br /><em>都能安全更新。</em></h1><p>编辑任务、复核规则、预览战区，再把经过校验的内容版本发布给玩家。</p></div>
          <div className="studio-hero-visual" aria-hidden="true"><div className="studio-orbit studio-orbit-a" /><div className="studio-orbit studio-orbit-b" /><div className="studio-hero-core"><span>PC</span><i /><i /><i /></div><div className="studio-orbit-tag">WORLD BUILD <b>CAMPAIGN + CLINIC</b></div></div>
        </section>
        {!connected ? (
          <section className="studio-connect panel-surface"><div className="studio-section-index">00 / ACCESS CONTROL</div><div className="studio-connect-copy"><span className="studio-lock">⌑</span><div><h2>连接内容后台</h2><p>使用审核、发布或回滚角色口令连接。口令不会写入存档、浏览器存储或 URL。</p></div></div>
            <div className="studio-token-row"><label className="studio-sr-only" htmlFor="studio-token">管理口令</label><input id="studio-token" type="password" autoComplete="new-password" placeholder="粘贴管理口令（至少 32 位）" value={token} onChange={(event) => setToken(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') void connect(); }} /><button className="studio-primary-button" onClick={() => void connect()} disabled={connecting}>{connecting ? '验证中…' : '安全连接'} <span>↗</span></button></div>
          </section>
        ) : (
          <div className="studio-grid">
            <section className="studio-main-column">
              <div className="studio-section-heading"><div><span className="studio-section-index">01 / BUILD</span><h2>内容版本工坊</h2></div><span className="studio-connected"><i /> {roleLabels[permissions.role]} · {permissions.canPublish ? '可提交' : '只读'}{permissions.canReview ? ' · 可审核' : ''}{permissions.canRollout ? ' · 可灰度' : ''}{permissions.canRollback ? ' · 可回滚' : ''}</span></div>
              {publishStorageNotice && <p className="studio-publish-recovery" role="status">{publishStorageNotice}</p>}
              {uncertainPublishes.length > 0 && <section className="studio-publish-recovery" aria-label="待查证的发布请求">
                <div>
                  {uncertainPublishes.map(attempt => <div key={publishAttemptId(attempt)}>
                    <strong>版本 {attempt.version} 发布结果未知</strong>
                    <p>{attempt.absenceConfirmed ? '服务端当前没有该版本的记录。' : '按版本号查询服务端记录。'}</p>
                    <button type="button" onClick={() => void checkUncertainPublish(attempt)} disabled={busy || draftBusy || publishStatusChecking}>
                      {publishStatusChecking ? '正在查证…' : `查证 ${attempt.version}`}
                    </button>
                  </div>)}
                </div>
                {workspace && permissions.canPublish && !hasUncheckedPublish &&
                  <button type="button" onClick={continueWithNewPublishVersion} disabled={busy || draftBusy || publishStatusChecking}>另存为新版本继续</button>}
              </section>}
              <section className="studio-package panel-surface"><div className="studio-package-top"><div><h3>导入一个完整内容目录</h3><p>选择包含 manifest.json、worlds/ 和素材的目录；区域规则与素材会一并校验、随版本入库。</p></div><span className="studio-package-icon">▧</span></div>
                <input ref={bindDirectoryInput} type="file" multiple hidden onChange={(event) => void importDirectory(event)} />
                <input ref={filesInput} type="file" multiple accept=".json,.glb,.png,.jpg,.jpeg,.webp,.wav,.ogg,.mp3" hidden onChange={(event) => void importDirectory(event)} />
                <div className="studio-editor-actions">
                  <button type="button" className="studio-import-button" onClick={() => directoryInput.current?.click()}><span>＋</span> 选择内容目录 <small>JSON · GLB · PNG · WAV</small></button>
                  <button type="button" className="studio-secondary-button" onClick={() => filesInput.current?.click()}>多选文件导入</button>
                </div>
                <p className="studio-package-import-hint">多选导入按 manifest 声明路径匹配。平铺文件仅在名称唯一时可用；嵌套目录含同名文件时，请选择内容目录。</p>
              </section>
              {permissions.canPublish && <section className="studio-package panel-surface" aria-label="云端草稿">
                <div className="studio-package-top"><div><h3>共享工作草稿</h3><p>有发布权限的管理员可读取共享草稿。保存时检查版本，冲突时保留本机内容。草稿不会自动发布。{draftRevision > 0 ? ` 当前基准 v${draftRevision}。` : ''}</p></div></div>
                <div className="studio-editor-actions">
                  <button type="button" className="studio-secondary-button" disabled={draftBusy || busy} onClick={() => void inspectCloudDraft()}>查看共享草稿</button>
                  <button type="button" className="studio-secondary-button" disabled={draftBusy || busy} onClick={() => void inspectCloudDraft(true)}>读取旧个人草稿</button>
                  <button type="button" className="studio-primary-button" disabled={draftBusy || busy || !workspace} onClick={() => void saveCloudDraft()}>{draftBusy ? '处理中…' : '保存到云端'}</button>
                </div>
                {draftBroadcastSupported === false && <p role="status">此浏览器无法提供可靠的跨标签更新提醒。可随时手动点“查看共享草稿”读取最新版本。</p>}
                {sharedDraftUpdateRevision !== null && <div className="studio-saved-conflict" role="status"><div>
                  <strong>共享草稿已在其他标签更新到 v{sharedDraftUpdateRevision}</strong>
                  <p>本机编辑保持不变。读取最新版只会载入差异预览，不会自动恢复或覆盖。</p>
                </div><div>
                  <button type="button" disabled={draftBusy || busy} onClick={() => void inspectCloudDraft()}>读取最新版并比较</button>
                  <button type="button" className="studio-discard-draft" onClick={() => setSharedDraftUpdateRevision(null)}>稍后处理</button>
                </div></div>}
                <div className="studio-editor-actions">
                  <input ref={portableInput} type="file" accept=".json,application/json" hidden onChange={event => void stagePortableDraft(event)} />
                  <button type="button" className="studio-secondary-button" disabled={draftBusy || busy || !workspace} onClick={() => void downloadPortableDraft()}>下载草稿文件</button>
                  <button type="button" className="studio-secondary-button" disabled={draftBusy || busy} onClick={() => portableInput.current?.click()}>导入草稿文件</button>
                </div>
                {portableDraft && <div className="studio-saved-conflict" role="status"><div><strong>待恢复的草稿文件</strong><p>版本 {String((portableDraft.manifest as Manifest).contentVersion)} · {(portableDraft.manifest as Manifest).worlds.length} 个任务。替换前会保存当前工作区。</p></div><div>
                  <button type="button" disabled={draftBusy} onClick={() => void restorePortableDraft()}>恢复草稿文件</button>
                  <button type="button" disabled={draftBusy} onClick={() => setPortableDraft(null)}>取消</button>
                </div></div>}
                {workspaceBackups.length > 0 && <details className="studio-saved-conflict"><summary>本机工作区备份 · {workspaceBackups.length}</summary>
                  {workspaceBackups.map(entry => <div key={entry.key}><p>{entry.draft.conflictVersion} · {new Date(entry.draft.savedAt).toLocaleString()}</p>
                    <button type="button" disabled={draftBusy} onClick={() => void restoreWorkspaceBackup(entry)}>恢复此备份</button>
                    <button type="button" disabled={draftBusy} onClick={() => void deleteWorkspaceBackup(entry.key)}>删除备份</button></div>)}
                </details>}
                {remoteDraft && <div className="studio-saved-conflict"><div><strong>{personalDraftPreview ? '旧个人' : '共享'}草稿 v{remoteDraft.revision}</strong><p>更新于 {new Date(remoteDraft.updated_at).toLocaleString()}。恢复前会备份当前工坊内容。</p>
                  {workspace && remoteDraftComparison ? <section aria-label="本机与云端草稿差异">
                    <strong>本机与云端差异预览</strong>
                    {!currentHashCheck && <p>正在核对素材文件哈希，结果可能尚不完整。</p>}
                    {currentHashCheck && currentHashCheck.issues.length > 0 && <div role="alert"><ul>{currentHashCheck.issues.map((issue) => <li key={issue}>{issue}</li>)}</ul></div>}
                    {remoteDraftComparison.issues.length > 0 && <div role="alert"><p>部分数据缺失或格式异常，结果不完整，建议先检查草稿。</p><ul>{remoteDraftComparison.issues.map((issue, index) => <li key={`${index}:${issue}`}>{issue}</li>)}</ul></div>}
                    {remoteDraftComparison.manifestAreas.length > 0 && <p>清单设置有变更 · {remoteDraftComparison.manifestAreas.join('、')}</p>}
                    {currentHashCheck && currentHashCheck.issues.length === 0 && remoteDraftComparison.issues.length === 0 && remoteDraftComparison.manifestAreas.length === 0 && remoteDraftComparison.differences.length === 0 && <p>按任务/素材 ID 和哈希比较后，未发现差异。列表顺序变化不计为正文变更。</p>}
                    {remoteDraftComparison.differences.length > 0 && <><p>共 {remoteDraftComparison.differences.length} 项差异。此处仅供查看，不会自动恢复或覆盖。</p><ul>
                      {remoteDraftComparison.differences.map((difference) => <li key={`${difference.category}:${difference.kind}:${difference.id}`}>
                        {difference.category === 'world' ? '任务' : '素材'} · {difference.kind === 'added' ? '云端新增' : difference.kind === 'removed' ? '云端已删除' : '内容有变更'} · <code>{difference.id}</code> · {difference.areas.join('、')}
                      </li>)}
                    </ul></>}
                  </section> : <p>请先载入本机工作区，才能比较两份草稿。查看云端内容不会改动当前数据。</p>}
                </div><div>
                  <button type="button" disabled={draftBusy} onClick={restoreCloudDraft}>恢复云端草稿</button>
                  {workspace && !personalDraftPreview && <button type="button" disabled={draftBusy} onClick={() => void saveCloudDraft(remoteDraft.revision)}>用本机草稿覆盖共享草稿</button>}
                  <button type="button" disabled={draftBusy} onClick={() => setRemoteDraft(null)}>关闭</button>
                </div></div>}
              </section>}
              {savedConflictDraft && !workspace && <section className="studio-saved-conflict panel-surface" role="status"><div><span className="studio-section-index">LOCAL DRAFT / RECOVER</span><strong>发现未解决的版本冲突草稿</strong><p>版本 {savedConflictDraft.conflictVersion} · 保存于 {new Date(savedConflictDraft.savedAt).toLocaleString()} · {savedConflictDraft.workspace.manifest.worlds.length} 个任务 · {savedConflictDraft.workspace.manifest.assets.length} 个素材</p><small>草稿保存在此浏览器的本机 IndexedDB；需要在同一浏览器配置文件恢复。</small></div><div><button type="button" onClick={restoreSavedConflictDraft}>恢复草稿</button><button type="button" className="studio-discard-draft" onClick={() => void discardSavedConflictDraft()}>丢弃</button></div></section>}
              {workspace && <>
                {workspace.manifest.assets.length > 0 && <section className="studio-assets panel-surface" aria-label="版本素材检查"><div className="studio-card-title"><div><span className="studio-section-index">ASSET LAB / 04</span><h3>素材与 3D 预览</h3></div><span className="studio-mini-chip">{workspace.manifest.assets.length.toString().padStart(2, '0')} ASSETS</span></div>
                  <div className="studio-asset-browser"><div className="studio-asset-list" role="tablist" aria-label="选择版本素材">{workspace.manifest.assets.map((asset) => {
                    const file = workspace.sourceFiles.get(asset.path);
                    return <button key={asset.id} type="button" role="tab" data-asset-id={asset.id} aria-selected={selectedAsset?.id === asset.id} className={selectedAsset?.id === asset.id ? 'studio-asset-active' : ''} onClick={() => setSelectedAssetId(asset.id)}><span className="studio-asset-kind">{asset.kind === 'model' ? '3D' : asset.path.split('.').pop()?.toUpperCase() ?? 'FILE'}</span><span className="studio-asset-copy"><strong>{asset.path}</strong><small>{asset.kind} · {file ? formatAssetSize(file.size) : '文件缺失'}</small></span></button>;
                  })}</div>
                    {selectedAsset && <div className="studio-asset-inspector" role="tabpanel"><div className="studio-asset-viewport">{selectedAsset.kind === 'model' && selectedAsset.path.toLowerCase().endsWith('.glb') && selectedAssetFile
                      ? <AssetModelPreview key={`${selectedAsset.id}:${selectedAssetFile.name}:${selectedAssetFile.size}:${selectedAssetFile.lastModified}`} file={selectedAssetFile} />
                      : <div className="studio-asset-placeholder"><span>◈</span><strong>{selectedAsset.path}</strong><small>素材已随内容版本载入；当前仅对 GLB 模型提供实时 3D 检查。</small></div>}</div>
                      <div className="studio-asset-meta"><div><small>SHA-256</small><code>{selectedAsset.sha256}</code></div><div><small>授权</small><span>{selectedAsset.license}</span></div><div><small>来源</small><span>{selectedAsset.source}</span></div></div>
                    </div>}
                  </div>
                </section>}
                <section className="studio-release-fields panel-surface"><div className="studio-card-title"><div><span className="studio-section-index">02 / RELEASE IDENTITY</span><h3>版本信息</h3></div><span className="studio-mini-chip">IMMUTABLE RELEASE</span></div>
                  <label className="studio-field"><span>内容版本号</span><input id="studio-content-version" ref={contentVersionInput} value={workspace.manifest.contentVersion} onChange={(event) => patchManifest({ contentVersion: event.target.value })} spellCheck={false} /><small>每次发布都必须使用一个新版本号。</small></label>
                  <label className="studio-field"><span>版本说明</span><textarea value={workspace.manifest.releaseNotes} onChange={(event) => patchManifest({ releaseNotes: event.target.value })} rows={3} maxLength={4000} placeholder="本次更新了哪些剧情、任务或规则？" /><small>{workspace.manifest.releaseNotes.length} / 4000</small></label>
                </section>
                <section className="studio-world-editor panel-surface"><div className="studio-card-title"><div><span className="studio-section-index">03 / WORLD DESIGN</span><h3>任务与病例</h3></div><span className="studio-mini-chip">{workspace.manifest.worlds.length.toString().padStart(2, '0')} ENTRIES</span></div>
                  <div className="studio-editor-layout"><div className="studio-world-browser">
                    <div className="studio-world-filters">
                      <label>搜索标题、ID 或类型<input type="search" value={worldSearch} onChange={event => setWorldSearch(event.target.value)} placeholder="输入关键词" /></label>
                      <label>玩法类型<select value={worldTypeFilter} onChange={event => setWorldTypeFilter(event.target.value)}>
                        <option value="">全部类型</option>
                        {worldTypes.map(type => <option key={type} value={type}>{worldTypeLabel(type)}</option>)}
                      </select></label>
                      <div><span role="status">匹配 {filteredWorlds.length} / {workspace.manifest.worlds.length}</span>
                        <button type="button" className="text-button" disabled={!worldSearch && !worldTypeFilter} onClick={() => { setWorldSearch(''); setWorldTypeFilter(''); }}>清除筛选</button></div>
                      {selectedWorld && !filteredWorlds.some(({ world }) => world.id === selectedWorld.id) && <small>当前编辑项仍保留，已被筛选隐藏。</small>}
                    </div>
                    <div className="studio-world-list" role="tablist" aria-label="选择战区或病例">{filteredWorlds.map(({ world, index }) => <button key={world.id} role="tab" aria-selected={selectedWorld?.id === world.id} className={selectedWorld?.id === world.id ? 'studio-world-active' : ''} onClick={() => { setSelectedWorldId(world.id); setClinicPreviewSelections([]); setClinicPreviewSubmitted(false); }}><span>{(index + 1).toString().padStart(2, '0')}</span><strong>{world.title}</strong><i>{worldTypeLabel(world.type)}</i></button>)}</div>
                    {!filteredWorlds.length && <p className="studio-world-empty">没有匹配的任务。请调整关键词或清除筛选。</p>}
                  </div>
                    {selectedWorld && <div className="studio-world-detail" role="tabpanel"><div className="studio-world-meta"><span>{selectedWorld.type === 'clinic' ? 'CASE FILE' : selectedWorld.type === 'builder' ? 'BUILD CHALLENGE' : 'SECTOR'} / {selectedWorld.id.toUpperCase()}</span><span>{selectedWorld.contentFile}</span></div>
                      {selectedWorld.type === 'adventure' && <section className="studio-reference-editor" aria-label="冒险关卡关联玩法">
                        <div className="studio-clinic-authoring-heading"><div><small>UNLOCKED ROUTES</small><strong>关联后续玩法入口</strong></div><span>通关后出现 · {selectedWorld.references?.length ?? 0} 条路线</span></div>
                        <p>选择与本关知识点相符的支线。擂台和病例会在发布校验时核对观察部件与根因。</p>
                        <div className="studio-reference-groups">{relationOrder.map((relation) => {
                          const targets = workspace.manifest.worlds.filter((world) => world.type === relationTypes[relation]);
                          const linkedIds = new Set((selectedWorld.references ?? []).filter((reference) => reference.relation === relation).map((reference) => reference.worldId));
                          return <fieldset className="studio-reference-group" key={relation}>
                            <legend><span>{relationLabels[relation]}</span><small>{linkedIds.size}/{targets.length}</small></legend>
                            {targets.length === 0 ? <span className="studio-reference-empty">此版本没有可关联内容</span> : targets.map((target) => {
                              const hint = referenceTargetHint(target, workspace.worldDocuments[target.id] ?? '', selectedAdventureRules?.component);
                              const linked = linkedIds.has(target.id);
                              return <label className={'studio-reference-option' + (linked && hint.matches === false ? ' studio-reference-mismatch' : '')} key={target.id}>
                                <input type="checkbox" checked={linked} onChange={(event) => toggleWorldReference(relation, target.id, event.target.checked)} />
                                <span><strong>{target.title}</strong><small>{hint.text}{hint.matches === false ? ' · 知识点不匹配' : ''}</small></span>
                              </label>;
                            })}
                          </fieldset>;
                        })}</div>
                      </section>}
                      {selectedWorld.type === 'builder' ? (
                        <>
                          {selectedBuildChallenge ? <>
                            <div className="studio-clinic-editor-grid">
                              <label className="studio-field"><span>挑战标题</span><input value={selectedBuildChallenge.title} onChange={(event) => patchBuilderChallenge({ title: event.target.value })} maxLength={120} /></label>
                              <label className="studio-field"><span>负载场景</span><input value={selectedBuildChallenge.scenario} onChange={(event) => patchBuilderChallenge({ scenario: event.target.value })} maxLength={160} /></label>
                              <label className="studio-field studio-clinic-wide"><span>玩家任务简报</span><textarea value={selectedBuildChallenge.brief} onChange={(event) => patchBuilderChallenge({ brief: event.target.value })} rows={3} maxLength={1000} /></label>
                            </div>
                            <div className="studio-clinic-authoring-group"><div className="studio-clinic-authoring-heading"><div><small>BUILD RULES</small><strong>装机验收目标</strong></div><span>规则会用于模拟计分</span></div>
                              <div className="studio-clinic-editor-grid">
                              <label className="studio-field"><span>设备形态</span><select value={selectedBuildChallenge.deviceFormFactor ?? 'desktop'} onChange={(event) => {
                                const deviceFormFactor = event.currentTarget.value as 'desktop' | 'laptop';
                                patchBuilderChallenge(deviceFormFactor === 'laptop'
                                  ? { deviceFormFactor, targetBatteryRuntimeMinutes: selectedBuildChallenge.targetBatteryRuntimeMinutes ?? 60, maximumCaseVolumeLiters: undefined, requiredComponentCategories: undefined, minimumCaseAirflowCfm: undefined, minimumCaseAirflowHeadroomRatio: undefined, minimumPowerCableIntegrityPercent: undefined, minimumDedicatedGpuCables: undefined }
                                  : { deviceFormFactor, targetBatteryRuntimeMinutes: undefined });
                              }}><option value="desktop">台式机</option><option value="laptop">笔记本</option></select></label>
                              {selectedBuildChallenge.deviceFormFactor === 'laptop' && <label className="studio-field"><span>最低电池续航 · 分钟</span><input type="number" min={1} max={1440} value={selectedBuildChallenge.targetBatteryRuntimeMinutes ?? 60} onChange={(event) => { const value = event.currentTarget.valueAsNumber; if (Number.isInteger(value) && value >= 1 && value <= 1440) patchBuilderChallenge({ targetBatteryRuntimeMinutes: value }); }} /></label>}
                              {selectedBuildChallenge.deviceFormFactor !== 'laptop' && <label className="studio-field"><span>机箱体积上限 · L <small>不填写则不限</small></span><input type="number" min={1} max={200} placeholder="未设定" value={selectedBuildChallenge.maximumCaseVolumeLiters ?? ''} onChange={(event) => { const value = event.currentTarget.valueAsNumber; if (event.currentTarget.value === '') patchBuilderChallenge({ maximumCaseVolumeLiters: undefined }); else if (Number.isFinite(value) && value >= 1 && value <= 200) patchBuilderChallenge({ maximumCaseVolumeLiters: value }); }} /></label>}
                              {selectedBuildChallenge.deviceFormFactor !== 'laptop' && <label className="studio-field"><span>机箱风扇独立选型</span><select value={selectedBuildChallenge.requiredComponentCategories?.includes('caseCooling') ? 'enabled' : 'disabled'} onChange={(event) => {
                                const enabled = event.currentTarget.value === 'enabled';
                                const categories = new Set(selectedBuildChallenge.requiredComponentCategories ?? []);
                                if (enabled) categories.add('caseCooling'); else categories.delete('caseCooling');
                                patchBuilderChallenge({ requiredComponentCategories: categories.size ? [...categories] : undefined,
                                  minimumCaseAirflowCfm: enabled ? selectedBuildChallenge.minimumCaseAirflowCfm ?? 100 : undefined,
                                  minimumCaseAirflowHeadroomRatio: enabled ? selectedBuildChallenge.minimumCaseAirflowHeadroomRatio ?? 1.15 : undefined });
                              }}><option value="disabled">不纳入本关</option><option value="enabled">加入风扇与风道规则</option></select></label>}
                              {selectedBuildChallenge.deviceFormFactor !== 'laptop' && <label className="studio-field"><span>电源线束独立选型</span><select value={selectedBuildChallenge.requiredComponentCategories?.includes('powerCabling') ? 'enabled' : 'disabled'} onChange={(event) => {
                                const enabled = event.currentTarget.value === 'enabled';
                                const categories = new Set(selectedBuildChallenge.requiredComponentCategories ?? []);
                                if (enabled) categories.add('powerCabling'); else categories.delete('powerCabling');
                                patchBuilderChallenge({ requiredComponentCategories: categories.size ? [...categories] : undefined,
                                  minimumPowerCableIntegrityPercent: enabled ? selectedBuildChallenge.minimumPowerCableIntegrityPercent ?? 90 : undefined,
                                  minimumDedicatedGpuCables: enabled ? selectedBuildChallenge.minimumDedicatedGpuCables ?? 1 : undefined });
                              }}><option value="disabled">不纳入本关</option><option value="enabled">加入线束与接点规则</option></select></label>}
                              {selectedBuildChallenge.requiredComponentCategories?.includes('caseCooling') && <>
                                <label className="studio-field"><span>最低额定风量 · CFM <small>游戏教学模型</small></span><input type="number" min={10} max={1000} step={1} value={selectedBuildChallenge.minimumCaseAirflowCfm ?? 100} onChange={(event) => { const value = event.currentTarget.valueAsNumber; if (Number.isFinite(value) && value >= 10 && value <= 1000) patchBuilderChallenge({ minimumCaseAirflowCfm: value }); }} /></label>
                                <label className="studio-field"><span>风道余量倍率</span><input type="number" min={1} max={5} step={0.05} value={selectedBuildChallenge.minimumCaseAirflowHeadroomRatio ?? 1.15} onChange={(event) => { const value = event.currentTarget.valueAsNumber; if (Number.isFinite(value) && value >= 1 && value <= 5) patchBuilderChallenge({ minimumCaseAirflowHeadroomRatio: value }); }} /></label>
                              </>}
                              {selectedBuildChallenge.requiredComponentCategories?.includes('powerCabling') && <>
                                <label className="studio-field"><span>供电接点完整度 · % <small>游戏教学模型</small></span><input type="number" min={1} max={100} value={selectedBuildChallenge.minimumPowerCableIntegrityPercent ?? 90} onChange={(event) => { const value = event.currentTarget.valueAsNumber; if (Number.isInteger(value) && value >= 1 && value <= 100) patchBuilderChallenge({ minimumPowerCableIntegrityPercent: value }); }} /></label>
                                <label className="studio-field"><span>GPU 专用供电线最低数量</span><input type="number" min={1} max={4} value={selectedBuildChallenge.minimumDedicatedGpuCables ?? 1} onChange={(event) => { const value = event.currentTarget.valueAsNumber; if (Number.isInteger(value) && value >= 1 && value <= 4) patchBuilderChallenge({ minimumDedicatedGpuCables: value }); }} /></label>
                              </>}
                                <label className="studio-field"><span>CPU 最低性能级</span><input type="number" min={1} max={10} value={selectedBuildChallenge.minCpuTier} onChange={(event) => { const value = event.currentTarget.valueAsNumber; if (Number.isInteger(value) && value >= 1 && value <= 10) patchBuilderChallenge({ minCpuTier: value }); }} /></label>
                                <label className="studio-field"><span>GPU 最低性能级</span><input type="number" min={1} max={10} value={selectedBuildChallenge.minGpuTier} onChange={(event) => { const value = event.currentTarget.valueAsNumber; if (Number.isInteger(value) && value >= 1 && value <= 10) patchBuilderChallenge({ minGpuTier: value }); }} /></label>
                                <label className="studio-field"><span>系统可用内存 · GB</span><input type="number" min={1} max={1024} value={selectedBuildChallenge.minMemoryGb} onChange={(event) => { const value = event.currentTarget.valueAsNumber; if (Number.isInteger(value) && value >= 1 && value <= 1024) patchBuilderChallenge({ minMemoryGb: value }); }} /></label>
                                <label className="studio-field"><span>显存 · GB</span><input type="number" min={1} max={128} value={selectedBuildChallenge.minVramGb} onChange={(event) => { const value = event.currentTarget.valueAsNumber; if (Number.isInteger(value) && value >= 1 && value <= 128) patchBuilderChallenge({ minVramGb: value }); }} /></label>
                                <label className="studio-field"><span>纹理工作集 · GB</span><input type="number" min={0.5} max={128} step={0.5} value={selectedBuildChallenge.textureWorkingSetGb} onChange={(event) => { const value = event.currentTarget.valueAsNumber; if (Number.isFinite(value) && value >= 0.5 && value <= 128) patchBuilderChallenge({ textureWorkingSetGb: value }); }} /></label>
                                <label className="studio-field"><span>存储容量 · GB</span><input type="number" min={1} max={100000} value={selectedBuildChallenge.minStorageGb} onChange={(event) => { const value = event.currentTarget.valueAsNumber; if (Number.isInteger(value) && value >= 1 && value <= 100000) patchBuilderChallenge({ minStorageGb: value }); }} /></label>
                                <label className="studio-field"><span>最低读取 · MB/s</span><input type="number" min={1} max={100000} value={selectedBuildChallenge.minStorageReadMb} onChange={(event) => { const value = event.currentTarget.valueAsNumber; if (Number.isInteger(value) && value >= 1 && value <= 100000) patchBuilderChallenge({ minStorageReadMb: value }); }} /></label>
                                <label className="studio-field"><span>参考整机功耗 · W</span><input type="number" min={50} max={3000} value={selectedBuildChallenge.efficiencyReferencePowerW} onChange={(event) => { const value = event.currentTarget.valueAsNumber; if (Number.isInteger(value) && value >= 50 && value <= 3000) patchBuilderChallenge({ efficiencyReferencePowerW: value }); }} /></label>
                                <label className="studio-field"><span>电源余量倍率</span><input type="number" min={1} max={5} step={0.05} value={selectedBuildChallenge.minimumPowerHeadroomRatio} onChange={(event) => { const value = event.currentTarget.valueAsNumber; if (Number.isFinite(value) && value >= 1 && value <= 5) patchBuilderChallenge({ minimumPowerHeadroomRatio: value }); }} /></label>
                                <label className="studio-field"><span>散热余量倍率</span><input type="number" min={1} max={5} step={0.05} value={selectedBuildChallenge.minimumCoolingHeadroomRatio} onChange={(event) => { const value = event.currentTarget.valueAsNumber; if (Number.isFinite(value) && value >= 1 && value <= 5) patchBuilderChallenge({ minimumCoolingHeadroomRatio: value }); }} /></label>
                              </div>
                              <div className="studio-clinic-authoring-heading"><div><small>SCORING WEIGHTS</small><strong>评分比重</strong></div><span>合计必须为 100%</span></div>
                              <div className="studio-clinic-editor-grid">
                                {(['cpu', 'gpu', 'memory', 'storage'] as const).map((key) => <label className="studio-field" key={key}><span>{({ cpu: 'CPU', gpu: 'GPU', memory: '内存', storage: '存储' })[key]} · {Math.round(selectedBuildChallenge.workloadWeights[key] * 100)}%</span><input type="number" min={0} max={1} step={0.05} value={selectedBuildChallenge.workloadWeights[key]} onChange={(event) => { const value = event.currentTarget.valueAsNumber; if (Number.isFinite(value) && value >= 0 && value <= 1) patchBuilderChallenge({ workloadWeights: { ...selectedBuildChallenge.workloadWeights, [key]: value } }); }} /></label>)}
                              </div>
                            </div>
                            <div className="studio-preview"><div className="studio-preview-label"><span className="studio-preview-pulse" /> BUILDER / PLAYER VIEW</div><strong>{selectedBuildChallenge.title}</strong><p>{selectedBuildChallenge.brief}</p><div className="studio-preview-footer"><span>{selectedBuildChallenge.deviceFormFactor === 'laptop' ? '笔记本 · ' : selectedBuildChallenge.maximumCaseVolumeLiters ? `小机箱 · ${selectedBuildChallenge.maximumCaseVolumeLiters} L · ` : '台式机 · '}{selectedBuildChallenge.scenario}</span><span>CPU {selectedBuildChallenge.minCpuTier}+ · GPU {selectedBuildChallenge.minGpuTier}+ · 内存 {selectedBuildChallenge.minMemoryGb} GB · 显存 {selectedBuildChallenge.minVramGb} GB{selectedBuildChallenge.deviceFormFactor === 'laptop' ? ` · 续航 ${selectedBuildChallenge.targetBatteryRuntimeMinutes ?? 0} 分钟` : selectedBuildChallenge.requiredComponentCategories?.includes('caseCooling') ? ` · 风量 ${selectedBuildChallenge.minimumCaseAirflowCfm ?? 0} CFM` : ''}{selectedBuildChallenge.requiredComponentCategories?.includes('powerCabling') ? ` · 线束完整度 ${selectedBuildChallenge.minimumPowerCableIntegrityPercent ?? 0}%` : ''}</span></div></div>
                            <details className="studio-clinic-json"><summary>高级编辑：查看完整装机规则 JSON</summary><label className="studio-field studio-json-field"><span>完整挑战文档 <small>内容包校验会检查数值范围和评分权重</small></span><textarea value={selectedDocument} onChange={(event) => patchDocument(event.target.value)} rows={16} spellCheck={false} autoCapitalize="off" autoCorrect="off" /></label></details>
                          </> : <div className="studio-validation-errors"><strong>装机挑战 JSON 暂不可解析</strong><p>请在高级编辑中修复 JSON 语法和 challenge 对象。</p><label className="studio-field studio-json-field"><span>完整挑战文档</span><textarea value={selectedDocument} onChange={(event) => patchDocument(event.target.value)} rows={16} spellCheck={false} autoCapitalize="off" autoCorrect="off" /></label></div>}
                        </>
                      ) : selectedWorld.type === 'clinic' ? (
                        <>
                          {selectedClinicCase ? <>
                            <div className="studio-clinic-editor-grid">
                              <label className="studio-field"><span>病例标题</span><input value={selectedClinicCase.name ?? ''} onChange={(event) => patchClinicCase({ name: event.target.value })} maxLength={120} /></label>
                              <label className="studio-field"><span>玩家看到的症状</span><input value={selectedClinicCase.symptom ?? ''} onChange={(event) => patchClinicCase({ symptom: event.target.value })} maxLength={500} /></label>
                              <label className="studio-field"><span>维修领域</span><select value={selectedClinicCase.repair?.domain ?? 'configuration'} onChange={(event) => {
                                const domain = event.target.value as NonNullable<GameCase['repair']['domain']>;
                                const workflow = domain === 'hardware'
                                  ? selectedClinicCase.repair?.workflow === 'in-place-service' ? 'in-place-service' : 'hardware-bench'
                                  : 'system-console';
                                patchClinicRepair({ domain, workflow });
                              }}><option value="hardware">硬件维修</option><option value="software">软件维修</option><option value="firmware">固件维修</option><option value="configuration">配置调校</option></select></label>
                              <label className="studio-field"><span>设备外形 <small>决定门诊 2.5D 场景</small></span><select value={selectedClinicCase.deviceFormFactor ?? 'desktop'} onChange={(event) => patchClinicCase({ deviceFormFactor: event.target.value as NonNullable<GameCase['deviceFormFactor']> })}><option value="desktop">台式电脑</option><option value="laptop">笔记本电脑</option><option value="mini-pc">迷你主机 / SFF</option></select></label>
                              <label className="studio-field"><span>维修方式 <small>决定实际交互流程</small></span><select value={selectedClinicCase.repair?.workflow ?? (selectedClinicCase.repair?.domain === 'hardware' ? 'hardware-bench' : 'system-console')} disabled={selectedClinicCase.repair?.domain !== 'hardware'} onChange={(event) => patchClinicRepair({ workflow: event.target.value as GameCase['repair']['workflow'] })}><option value="hardware-bench">维修台拆装 / 更换部件</option><option value="in-place-service">现场服务 / 调整位置与连接</option><option value="system-console">虚拟系统维护台</option></select></label>
                              <label className="studio-field studio-clinic-wide"><span>病例简报</span><textarea value={selectedClinicCase.description ?? ''} onChange={(event) => patchClinicCase({ description: event.target.value })} rows={3} maxLength={1000} /></label>
                              <label className="studio-field"><span>修复目标帧率 <small>教学目标，不是真实基准</small></span><input type="number" min={1} max={500} value={selectedClinicCase.targetFps ?? ''} onChange={(event) => { const value = event.currentTarget.valueAsNumber; if (Number.isInteger(value) && value >= 1 && value <= 500) patchClinicCase({ targetFps: value }); }} /></label>
                              <label className="studio-field"><span>诊断提示</span><textarea value={selectedClinicCase.hint ?? ''} onChange={(event) => patchClinicCase({ hint: event.target.value })} rows={3} maxLength={1000} /></label>
                              <label className="studio-field"><span>维修动作标题</span><input value={selectedClinicCase.repair?.title ?? ''} onChange={(event) => patchClinicRepair({ title: event.target.value })} maxLength={160} /></label>
                              <label className="studio-field"><span>维修步骤</span><textarea value={selectedClinicCase.repair?.detail ?? ''} onChange={(event) => patchClinicRepair({ detail: event.target.value })} rows={3} maxLength={500} /></label>
                            </div>
                            <div className="studio-clinic-authoring-group"><div className="studio-clinic-authoring-heading"><div><small>DIAGNOSIS DESIGN</small><strong>诊断选项与正确病根</strong></div><span>至少保留一个病根</span></div>
                              {(selectedClinicCase.choices ?? []).map((choice, index) => <div className="studio-clinic-author-choice" key={`${choice.id}-${index}`}>
                                <label className="studio-clinic-root-toggle"><input type="checkbox" checked={clinicRootCauses.includes(choice.id)} disabled={clinicRootCauses.length === 1 && clinicRootCauses.includes(choice.id)} onChange={(event) => toggleClinicRootCause(choice.id, event.target.checked)} /><span>病根</span></label>
                                <div className="studio-clinic-choice-fields"><label className="studio-field"><span>选项名称 · {choice.id.toUpperCase()}</span><input value={choice.label ?? ''} onChange={(event) => patchClinicChoice(index, { label: event.target.value })} maxLength={120} /></label><label className="studio-field"><span>给玩家的线索</span><input value={choice.clue ?? ''} onChange={(event) => patchClinicChoice(index, { clue: event.target.value })} maxLength={500} /></label></div>
                              </div>)}
                            </div>
                            <div className="studio-clinic-preview">
                              <div className="studio-preview-label"><span className="studio-preview-pulse" /> CLINIC / PLAYER VIEW</div>
                              <div className="studio-clinic-preview-heading"><div><small>诊断委托 · {selectedClinicCase.id ?? selectedWorld.id.toUpperCase()}</small><h4>{selectedClinicCase.name || '未命名病例'}</h4></div><span className="studio-clinic-alert">{selectedClinicCase.deviceFormFactor === 'mini-pc' ? '迷你主机 / SFF' : selectedClinicCase.deviceFormFactor === 'laptop' ? '笔记本电脑' : '台式电脑'} · {({ hardware: '硬件维修', software: '软件维修', firmware: '固件维修', configuration: '配置调校' } as const)[selectedClinicCase.repair?.domain ?? 'configuration']} · {({ 'hardware-bench': '维修台', 'in-place-service': '现场服务', 'system-console': '系统维护台' } as const)[selectedClinicCase.repair?.workflow ?? 'system-console']}</span></div>
                              <p>{selectedClinicCase.description || '尚未填写病例简报。'}</p>
                              <div className="studio-clinic-symptom"><small>患者描述</small><strong>{selectedClinicCase.symptom || '尚未填写症状'}</strong><span>目标 ≥ {selectedClinicCase.targetFps ?? '—'} FPS</span></div>
                              <div className="studio-clinic-metrics">{[
                                ['帧率', selectedClinicCase.initialMetrics?.fps, 'FPS'],
                                ['CPU 温度', selectedClinicCase.initialMetrics?.cpuTemperature, '°C'],
                                ['CPU 占用', selectedClinicCase.initialMetrics?.cpuUtilization, '%'],
                                ['GPU 占用', selectedClinicCase.initialMetrics?.gpuUtilization, '%'],
                              ].map(([label, value, unit]) => <div key={String(label)}><small>{label}</small><strong>{value ?? '—'}<i>{unit}</i></strong></div>)}</div>
                              <div className="studio-clinic-preview-section"><small>扫描线索 · 玩家可见读数</small><ol>{(selectedClinicCase.choices ?? []).map((choice, index) => { const reading = selectedClinicCase.partReadings?.[choice.id]; return <li key={`${choice.id}-${index}`}><i>{String(index + 1).padStart(2, '0')}</i><span><strong>{choice.label}</strong><br />{reading?.initial ?? '尚未配置初始读数'}{reading?.normalReference ? ` · 参照：${reading.normalReference}` : ''}</span></li>; })}</ol></div>
                              <div className="studio-clinic-preview-section"><small>选择你认为的病因 · 可多选</small><div className="studio-clinic-choice-list">{(selectedClinicCase.choices ?? []).map((choice) => <button key={choice.id} className={clinicPreviewSelections.includes(choice.id) ? 'studio-clinic-choice-selected' : ''} onClick={() => toggleClinicPreviewChoice(choice.id)}><strong>{choice.label}</strong><span>{choice.clue}</span></button>)}</div>
                                <div className="studio-clinic-submit-row"><span>{clinicPreviewSubmitted ? clinicPreviewIsCorrect ? '病因组合正确 · 可以进入维修阶段' : '病根组合不完整 · 玩家还需要继续诊断' : '诊断提交前，正确病因保持隐藏'}</span><button onClick={() => setClinicPreviewSubmitted(true)} disabled={clinicPreviewSelections.length === 0}>提交诊断预览</button></div>
                              </div>
                              <details className="studio-clinic-author-answer"><summary>作者答案与维修预览</summary><p>病根：{clinicRootCauses.map((id) => selectedClinicCase.choices?.find((choice) => choice.id === id)?.label ?? id).join('、') || '尚未设置'}</p><p>维修：{selectedClinicCase.repair?.title ?? '—'} · {selectedClinicCase.repair?.detail ?? '尚未填写'}</p><p>修复后因果：{(selectedClinicCase.causeChain?.repaired ?? []).join(' → ') || '尚未填写'}</p></details>
                            </div>
                            <details className="studio-clinic-json"><summary>高级编辑：查看完整病例 JSON</summary><label className="studio-field studio-json-field"><span>完整病例文档 <small>保存后仍须通过服务端 Schema 和因果规则检查</small></span><textarea value={selectedDocument} onChange={(event) => patchDocument(event.target.value)} rows={16} spellCheck={false} autoCapitalize="off" autoCorrect="off" /></label></details>
                          </> : <div className="studio-validation-errors"><strong>病例 JSON 暂不可解析</strong><p>请在高级编辑中修复 JSON 语法和 gameCase 对象，再继续结构化编辑。</p><label className="studio-field studio-json-field"><span>完整病例文档</span><textarea value={selectedDocument} onChange={(event) => patchDocument(event.target.value)} rows={16} spellCheck={false} autoCapitalize="off" autoCorrect="off" /></label></div>}
                        </>
                      ) : selectedWorld.type === 'adventure' ? (
                        <>
                          <div className="studio-clinic-authoring-heading"><div><small>ADVENTURE MISSION</small><strong>主线工况与教学目标</strong></div><span>战役规则会固定在新战报中</span></div>
                          <div className="studio-clinic-editor-grid">
                            <label className="studio-field"><span>关卡标题</span><input value={selectedWorld.title} maxLength={120} onChange={(event) => patchWorld({ title: event.target.value })} /></label>
                            <label className="studio-field studio-clinic-wide"><span>玩家任务简报</span><textarea value={selectedWorld.objective} rows={3} maxLength={500} onChange={(event) => patchWorld({ objective: event.target.value })} /></label>
                            {selectedAdventureRules ? <>
                              <label className="studio-field"><span>工作负载</span><select value={selectedAdventureRules.workload} onChange={(event) => patchAdventureRules({ workload: event.target.value })}>{[['desktop', '日常桌面'], ['game-1080p', '1080p 游戏'], ['creator-4k', '4K 创作'], ['network-lab', '网络工况'], ['boot-check', '启动检查']].map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
                              <label className="studio-field"><span>主要观察部件</span><select value={selectedAdventureRules.component} onChange={(event) => patchAdventureRules({ component: event.target.value })}>{[['cooling', '散热'], ['cpu', '处理器'], ['gpu', '显卡'], ['memory', '内存'], ['storage', '存储'], ['psu', '电源'], ['motherboard', '主板'], ['case', '机箱'], ['network', '网络'], ['firmware', '固件'], ['operatingSystem', '操作系统'], ['driver', '驱动'], ['display', '显示器']].map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
                              <label className="studio-field"><span>故障强度</span><input type="number" min={0} max={100} value={selectedAdventureRules.faultAmount} onChange={(event) => { const value = event.currentTarget.valueAsNumber; if (Number.isInteger(value) && value >= 0 && value <= 100) patchAdventureRules({ faultAmount: value }); }} /></label>
                              <label className="studio-field"><span>修补耐久度</span><input type="number" min={1} max={100} value={selectedAdventureRules.patchWear ?? 100} onChange={(event) => { const value = event.currentTarget.valueAsNumber; if (Number.isInteger(value) && value >= 1 && value <= 100) patchAdventureRules({ patchWear: value }); }} /></label>
                              <label className="studio-field studio-clinic-wide"><span>结案观察目标</span><select value={selectedAdventureRules.expected} onChange={(event) => patchAdventureRules({ expected: event.target.value })}>{['CPU', 'GPU', '内存', '存储', '散热', '供电', '网络', '显示器', '主板', 'BIOS/UEFI', '操作系统', '驱动', '没有明显瓶颈'].map((target) => <option key={target} value={target}>{target}</option>)}</select></label>
                              <label className="studio-field studio-clinic-wide"><span>额外工况变量</span><select value={selectedAdventureRules.variable?.name ?? ''} onChange={(event) => { const name = event.target.value; const value = name === 'resolution-scale' ? 1 : name === 'fan-curve' ? 70 : name === 'storage-free-space-gb' ? 20 : name === 'network-distance-km' ? 20 : 8; patchAdventureRules({ variable: name ? { name, value: selectedAdventureRules.variable?.name === name ? selectedAdventureRules.variable.value : value } : undefined }); }}><option value="">不增加变量</option><option value="resolution-scale">分辨率比例</option><option value="working-set-gb">内存工作集 · GB</option><option value="texture-workset-gb">纹理工作集 · GB</option><option value="storage-free-space-gb">存储剩余空间 · GB</option><option value="fan-curve">风扇曲线 · %</option><option value="network-distance-km">网络距离 · km</option></select></label>
                              {selectedAdventureRules.variable && <label className="studio-field"><span>变量数值</span><input type="number" step="0.5" value={selectedAdventureRules.variable.value} onChange={(event) => { const value = event.currentTarget.valueAsNumber; if (Number.isFinite(value)) patchAdventureRules({ variable: { ...selectedAdventureRules.variable!, value } }); }} /></label>}
                            </> : <div className="studio-validation-errors"><strong>冒险任务规则不可解析</strong><p>请在高级编辑中修复任务文档。</p></div>}
                          </div>
                          <div className="studio-preview"><div className="studio-preview-label"><span className="studio-preview-pulse" /> WORLD / MISSION BRIEF</div><strong>{selectedWorld.title || '未命名战区'}</strong><p>{selectedWorld.objective || '尚未填写任务简报。'}</p>{selectedAdventureRules && <div className="studio-preview-footer"><span>{selectedAdventureRules.workload} · {selectedAdventureRules.component}</span><span>故障强度 {selectedAdventureRules.faultAmount}% · 目标 {selectedAdventureRules.expected}</span></div>}</div>
                          <details className="studio-clinic-json"><summary>高级编辑：完整冒险任务规则 JSON</summary><label className="studio-field studio-json-field"><span>完整战役任务文档 <small>扫描路线和扩展信号仍可在这里配置</small></span><textarea value={selectedDocument} onChange={(event) => patchDocument(event.target.value)} rows={16} spellCheck={false} autoCapitalize="off" autoCorrect="off" /></label></details>
                        </>
                      ) : selectedWorld.type === 'arena' ? (
                        <>
                          {selectedArenaScenario ? <>
                            <div className="studio-clinic-authoring-heading"><div><small>PRECISION ARENA</small><strong>竞技工况与胜利目标</strong></div><span>排行榜回放按这些固定规则复算</span></div>
                            <div className="studio-clinic-editor-grid">
                              <label className="studio-field"><span>场景标题</span><input value={selectedArenaScenario.title} maxLength={120} onChange={(event) => patchArenaScenario({ title: event.target.value })} /></label>
                              <label className="studio-field"><span>玩家看到的症状</span><input value={selectedArenaScenario.symptom} maxLength={500} onChange={(event) => patchArenaScenario({ symptom: event.target.value })} /></label>
                              <label className="studio-field"><span>瓶颈部件</span><select value={selectedArenaScenario.rootComponent} onChange={(event) => patchArenaScenario({ rootComponent: event.target.value })}>{['cooling', 'cpu', 'gpu', 'memory', 'storage', 'psu', 'motherboard', 'case', 'network', 'firmware', 'operatingSystem', 'driver', 'display'].map((part) => <option key={part} value={part}>{part}</option>)}</select></label>
                              <label className="studio-field"><span>工况类型</span><select value={selectedArenaScenario.workload} onChange={(event) => patchArenaScenario({ workload: event.target.value })}>{[['desktop', '日常桌面'], ['game-1080p', '1080p 游戏'], ['creator-4k', '4K 创作'], ['network-lab', '网络实验'], ['boot-check', '启动检查']].map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
                              <label className="studio-field"><span>结算指标</span><select value={selectedArenaScenario.goal} onChange={(event) => patchArenaScenario({ goal: event.target.value })}><option value="fps">帧率</option><option value="display-refresh">显示输出刷新率</option><option value="network-latency">网络延迟</option><option value="boot">启动表现</option></select></label>
                              <label className="studio-field"><span>练习随机种子</span><input type="number" min={1} max={4294967295} value={selectedArenaScenario.practiceSeed} onChange={(event) => { const value = event.currentTarget.valueAsNumber; if (Number.isInteger(value) && value > 0 && value <= 4294967295) patchArenaScenario({ practiceSeed: value }); }} /></label>
                              <label className="studio-field studio-clinic-wide"><span>结算复盘 · 知识解释</span><textarea rows={3} maxLength={1000} value={selectedArenaScenario.debrief} onChange={(event) => patchArenaScenario({ debrief: event.target.value })} /></label>
                              <label className="studio-field studio-clinic-wide"><span>预期监测信号 <small>用英文逗号分隔信号 ID</small></span><input value={selectedArenaScenario.expectedSignals.join(', ')} onChange={(event) => patchArenaScenario({ expectedSignals: [...new Set(event.target.value.split(/[,，、\s]+/).map((signal) => signal.trim()).filter(Boolean))] })} /></label>
                            </div>
                            <div className="studio-preview"><div className="studio-preview-label"><span className="studio-preview-pulse" /> ARENA / PLAYER BRIEF</div><strong>{selectedArenaScenario.title}</strong><p>{selectedArenaScenario.symptom}</p><div className="studio-preview-footer"><span>{selectedArenaScenario.workload} · {selectedArenaScenario.goal}</span><span>根因 {selectedArenaScenario.rootComponent} · Seed {selectedArenaScenario.practiceSeed}</span></div></div>
                            <details className="studio-clinic-json"><summary>高级编辑：工况配置与完整规则 JSON</summary><label className="studio-field studio-json-field"><span>完整竞技场景文档</span><textarea value={selectedDocument} onChange={(event) => patchDocument(event.target.value)} rows={16} spellCheck={false} autoCapitalize="off" autoCorrect="off" /></label></details>
                          </> : <div className="studio-validation-errors"><strong>竞技场景 JSON 暂不可解析</strong><p>请在高级编辑中修复 scenario 对象。</p><textarea className="studio-json-field" value={selectedDocument} onChange={(event) => patchDocument(event.target.value)} rows={16} spellCheck={false} /></div>}
                        </>
                      ) : selectedWorld.type === 'tower-defense' ? (
                        <>
                          {selectedTowerDefense ? <>
                            <div className="studio-clinic-editor-grid">
                              <label className="studio-field"><span>防线挑战标题</span><input value={selectedTowerDefense.title} maxLength={120} onChange={(event) => patchTowerDefense({ title: event.target.value })} /></label>
                              <label className="studio-field studio-clinic-wide"><span>开战简报</span><textarea value={selectedTowerDefense.intro} rows={3} maxLength={500} onChange={(event) => patchTowerDefense({ intro: event.target.value })} /></label>
                            </div>
                            <div className="studio-clinic-authoring-heading"><div><small>WAVE DIRECTOR</small><strong>攻势波次编排 · {selectedTowerDefense.waves.length}/12</strong></div><span>每波至少设置一项非零负载</span></div>
                            {selectedTowerDefense.waves.map((wave, waveIndex) => <section className="studio-clinic-authoring-group" key={wave.id}>
                              <div className="studio-clinic-authoring-heading"><div><small>WAVE {String(waveIndex + 1).padStart(2, '0')} · {wave.id}</small><strong>{wave.name || '未命名波次'}</strong></div>{selectedTowerDefense.waves.length > 3 && <button type="button" className="studio-secondary-button" onClick={() => patchTowerDefense({ waves: selectedTowerDefense.waves.filter((_, index) => index !== waveIndex) })}>移除此波</button>}</div>
                              <div className="studio-clinic-editor-grid">
                                <label className="studio-field"><span>波次名称</span><input value={wave.name} maxLength={100} onChange={(event) => patchTowerDefense({ waves: selectedTowerDefense.waves.map((item, index) => index === waveIndex ? { ...item, name: event.target.value } : item) })} /></label>
                                <label className="studio-field studio-clinic-wide"><span>战场警报</span><input value={wave.alert} maxLength={300} onChange={(event) => patchTowerDefense({ waves: selectedTowerDefense.waves.map((item, index) => index === waveIndex ? { ...item, alert: event.target.value } : item) })} /></label>
                                <label className="studio-field studio-clinic-wide"><span>本波复盘教学</span><textarea value={wave.lesson} rows={2} maxLength={1000} onChange={(event) => patchTowerDefense({ waves: selectedTowerDefense.waves.map((item, index) => index === waveIndex ? { ...item, lesson: event.target.value } : item) })} /></label>
                                {(['memory', 'storage', 'cpu', 'gpu', 'cooling', 'psu'] as const).map((lane) => <label className="studio-field" key={lane}><span>{({ memory: '内存', storage: '存储', cpu: '处理器', gpu: '显卡', cooling: '散热', psu: '供电' })[lane]} 通道负载</span><input type="number" min={0} max={100} value={wave.loads[lane] ?? 0} onChange={(event) => { const value = event.currentTarget.valueAsNumber; if (Number.isInteger(value) && value >= 0 && value <= 100) patchTowerDefense({ waves: selectedTowerDefense.waves.map((item, index) => index === waveIndex ? { ...item, loads: { ...item.loads, [lane]: value } } : item) }); }} /></label>)}
                              </div>
                            </section>)}
                            <button type="button" className="studio-secondary-button" disabled={selectedTowerDefense.waves.length >= 12} onClick={() => { const existing = new Set(selectedTowerDefense.waves.map((wave) => wave.id)); let suffix = selectedTowerDefense.waves.length + 1; while (existing.has(`custom-wave-${suffix}`)) suffix += 1; patchTowerDefense({ waves: [...selectedTowerDefense.waves, { id: `custom-wave-${suffix}`, name: `新攻势 ${suffix}`, alert: '描述敌方负载变化与战场警报。', loads: { cpu: 1 }, lesson: '解释该波次怎样反映硬件瓶颈及应对逻辑。' }] }); }}>＋ 添加攻势波次</button>
                            <details className="studio-clinic-json"><summary>高级编辑：完整防线规则 JSON</summary><label className="studio-field studio-json-field"><span>完整挑战文档</span><textarea value={selectedDocument} onChange={(event) => patchDocument(event.target.value)} rows={16} spellCheck={false} autoCapitalize="off" autoCorrect="off" /></label></details>
                          </> : <div className="studio-validation-errors"><strong>防线挑战 JSON 暂不可解析</strong><p>请在高级编辑中修复 challenge 对象。</p><textarea className="studio-json-field" value={selectedDocument} onChange={(event) => patchDocument(event.target.value)} rows={16} spellCheck={false} /></div>}
                        </>
                      ) : selectedWorld.type === 'boot-escape' ? (
                        <>
                          {selectedBootScenario ? <>
                            <div className="studio-clinic-editor-grid">
                              <label className="studio-field"><span>密室情境标题</span><input value={selectedBootScenario.title} maxLength={160} onChange={(event) => patchBootScenario({ title: event.target.value })} /></label>
                              <label className="studio-field studio-clinic-wide"><span>剧情序章</span><textarea value={selectedBootScenario.intro} rows={3} maxLength={1000} onChange={(event) => patchBootScenario({ intro: event.target.value })} /></label>
                            </div>
                            <div className="studio-clinic-authoring-heading"><div><small>BOOT SEQUENCE</small><strong>启动链剧情节点 · {selectedBootScenario.steps.length}/12</strong></div><span>必须按阶段呈现证据、判断与解释</span></div>
                            {selectedBootScenario.steps.map((step, stepIndex) => <section className="studio-clinic-authoring-group" key={step.id}>
                              <div className="studio-clinic-authoring-heading"><div><small>STEP {String(stepIndex + 1).padStart(2, '0')} · {step.id}</small><strong>{step.title || '未命名检查点'}</strong></div>{selectedBootScenario.steps.length > 6 && <button type="button" className="studio-secondary-button" onClick={() => patchBootScenario({ steps: selectedBootScenario.steps.filter((_, index) => index !== stepIndex) })}>移除此节点</button>}</div>
                              <div className="studio-clinic-editor-grid">
                                <label className="studio-field"><span>启动阶段</span><input value={step.phase} maxLength={80} onChange={(event) => patchBootStep(stepIndex, { phase: event.target.value })} /></label>
                                <label className="studio-field"><span>节点标题</span><input value={step.title} maxLength={160} onChange={(event) => patchBootStep(stepIndex, { title: event.target.value })} /></label>
                                <label className="studio-field studio-clinic-wide"><span>玩家可观测证据</span><textarea value={step.evidence} rows={2} maxLength={1000} onChange={(event) => patchBootStep(stepIndex, { evidence: event.target.value })} /></label>
                                <label className="studio-field studio-clinic-wide"><span>关键判断问题</span><textarea value={step.question} rows={2} maxLength={500} onChange={(event) => patchBootStep(stepIndex, { question: event.target.value })} /></label>
                                <label className="studio-field"><span>提示</span><textarea value={step.hint} rows={2} maxLength={500} onChange={(event) => patchBootStep(stepIndex, { hint: event.target.value })} /></label>
                                <label className="studio-field"><span>答案解释</span><textarea value={step.explanation} rows={2} maxLength={1000} onChange={(event) => patchBootStep(stepIndex, { explanation: event.target.value })} /></label>
                                <label className="studio-field studio-clinic-wide"><span>正确选项</span><select value={step.correctOptionId} onChange={(event) => patchBootStep(stepIndex, { correctOptionId: event.target.value })}>{step.options.map((option) => <option value={option.id} key={option.id}>{option.label}</option>)}</select></label>
                                {step.options.map((option, optionIndex) => <div className="studio-field" key={option.id}><span>选项 {optionIndex + 1} {step.correctOptionId === option.id ? '· 正确答案' : ''}</span><input aria-label={`选项 ${optionIndex + 1} 名称`} value={option.label} maxLength={240} onChange={(event) => patchBootOption(stepIndex, optionIndex, { label: event.target.value })} /><textarea aria-label={`选项 ${optionIndex + 1} 结果说明`} value={option.detail} rows={2} maxLength={500} onChange={(event) => patchBootOption(stepIndex, optionIndex, { detail: event.target.value })} />{step.options.length > 2 && <button type="button" className="studio-secondary-button" onClick={() => { const nextOptions = step.options.filter((_, index) => index !== optionIndex); patchBootStep(stepIndex, { options: nextOptions, correctOptionId: step.correctOptionId === option.id ? nextOptions[0].id : step.correctOptionId }); }}>删除选项</button>}</div>)}
                              </div>
                              <button type="button" className="studio-secondary-button" disabled={step.options.length >= 6} onClick={() => { const ids = new Set(step.options.map((option) => option.id)); let suffix = step.options.length + 1; while (ids.has(`${step.id}-option-${suffix}`)) suffix += 1; const optionId = `${step.id}-option-${suffix}`; patchBootStep(stepIndex, { options: [...step.options, { id: optionId, label: '新判断选项', detail: '说明选择后的可观察结果。' }] }); }}>＋ 添加选项</button>
                            </section>)}
                            <button type="button" className="studio-secondary-button" disabled={selectedBootScenario.steps.length >= 12} onClick={() => { const existing = new Set(selectedBootScenario.steps.map((step) => step.id)); let suffix = selectedBootScenario.steps.length + 1; while (existing.has(`custom-check-${suffix}`)) suffix += 1; const first = `continue-chain-${suffix}`; const second = `skip-check-${suffix}`; patchBootScenario({ steps: [...selectedBootScenario.steps, { id: `custom-check-${suffix}`, phase: `0${suffix} · CHECK`, title: `新增启动检查 ${suffix}`, evidence: '补充本阶段可观测的指示灯、设备状态或启动日志。', question: '根据证据判断下一步应该检查什么？', hint: '从启动链所在阶段和当前证据出发，不要跳过上游验证。', options: [{ id: first, label: '继续验证当前启动阶段', detail: '先完成当前阶段可证明的检查。' }, { id: second, label: '跳过检查直接进入下一阶段', detail: '缺少验证会让后续故障原因无法定位。' }], correctOptionId: first, explanation: '启动链需要从硬件自检到系统加载逐段验证。' }] }); }}>＋ 添加检查节点</button>
                            <details className="studio-clinic-json"><summary>高级编辑：完整启动情境 JSON</summary><label className="studio-field studio-json-field"><span>完整启动场景文档</span><textarea value={selectedDocument} onChange={(event) => patchDocument(event.target.value)} rows={16} spellCheck={false} autoCapitalize="off" autoCorrect="off" /></label></details>
                          </> : <div className="studio-validation-errors"><strong>启动情境 JSON 暂不可解析</strong><p>请在高级编辑中修复 scenario 对象。</p><textarea className="studio-json-field" value={selectedDocument} onChange={(event) => patchDocument(event.target.value)} rows={16} spellCheck={false} /></div>}
                        </>
                      ) : <>
                        <label className="studio-field"><span>区域标题</span><input value={selectedWorld.title} onChange={(event) => patchWorld({ title: event.target.value })} maxLength={120} /></label>
                        <label className="studio-field"><span>任务简报</span><textarea value={selectedWorld.objective} onChange={(event) => patchWorld({ objective: event.target.value })} rows={3} maxLength={500} /></label>
                        <label className="studio-field studio-json-field"><span>任务规则 JSON <small>服务端会再次按游戏规则校验</small></span><textarea value={selectedDocument} onChange={(event) => patchDocument(event.target.value)} rows={12} spellCheck={false} autoCapitalize="off" autoCorrect="off" /></label>
                        <div className="studio-preview"><div className="studio-preview-label"><span className="studio-preview-pulse" /> MISSION PREVIEW</div><strong>{selectedWorld.title || '未命名战区'}</strong><p>{selectedWorld.objective || '尚未填写任务简报。'}</p><div className="studio-preview-footer"><span>任务文件 <b>{selectedWorld.contentFile}</b></span><span>哈希将在校验时更新</span></div></div>
                      </>}
                    </div>}
                  </div>
                  <div className="studio-editor-actions">
                    <button className="studio-secondary-button" onClick={() => void validate()} disabled={busy || hasUncheckedPublish}>{busy ? '处理中…' : '校验并生成预览'} <span>↗</span></button>
                    <button className="studio-primary-button" onClick={() => void publish()} disabled={busy || draftBusy || publishStatusChecking || !validated || !permissions.canPublish || hasUncheckedPublish || uncertainVersions.has(validated.manifest.contentVersion) || usedVersions.has(validated.manifest.contentVersion)}>{busy ? '处理中…' : '提交审核'} <span>↑</span></button>
                  </div>
                {publishConfirmedRefreshVersion && <section className="studio-publish-recovery studio-publish-confirmed" role="status" aria-live="polite"><div><strong>版本 {publishConfirmedRefreshVersion} 已由服务端确认创建</strong><p>发布列表刷新失败；发布包已从可提交状态清除，可单独重读记录。</p></div><button type="button" onClick={() => void refreshConfirmedPublish()} disabled={publishStatusChecking}>{publishStatusChecking ? '正在刷新…' : '重读发布记录'}</button></section>}
                {publishConflictVersion && <section className="studio-conflict-recovery" role="alert" aria-live="assertive"><div><strong>版本冲突，当前草稿已保留</strong><p>另一位编辑者已先占用 {publishConflictVersion}。发布记录已刷新，你的关卡、规则和素材仍留在当前工作区。</p><small>{conflictDraftPersistenceError || '已保存在本机浏览器；重新连接内容后台后可恢复。请另存为新版本并重新校验，再提交审核。'}</small></div><button type="button" onClick={() => void forkConflictedDraft()} disabled={busy}>另存为新版本 <span>↗</span></button></section>}
                  {validated && <div className="studio-validation-ok"><i>✓</i><span><strong>发布包已通过校验</strong><small>{validated.manifest.worlds.length} 个区域 · {validated.manifest.assets.length} 个素材 · 哈希已复核</small></span>{validated.notes.map((note) => <small className="studio-validation-note" key={note}>{note}</small>)}</div>}
                  {issues.length > 0 && <div className="studio-validation-errors"><strong>需要先修复这些问题</strong>{issues.map((issue, index) => <p key={`${index}-${issue}`}>{issue}</p>)}</div>}
                </section>
              </>}
            </section>
            <aside className="studio-side-column">
              <section className="studio-live-card panel-surface"><div className="studio-section-index">LIVE / CURRENT BUILD</div><div className="studio-live-state"><i /> ONLINE</div><small>当前线上版本</small><strong>{activeRelease?.content_version ?? '尚无已发布版本'}</strong>{activeRelease && <p>{activeRelease.world_count} 个战区 · 更新于 {formatDate(activeRelease.published_at)}</p>}</section>
              <section className="studio-history panel-surface"><div className="studio-card-title"><div><span className="studio-section-index">04 / VERSION CONTROL</span><h3>发布记录</h3></div><span className="studio-history-count">{releases.length}</span></div>
                {releases.length === 0 ? <div className="studio-empty">还没有内容版本。</div> : <div className="studio-release-list">{releases.map((release) => <article className={'studio-release-row' + (release.status === 'published' ? ' studio-release-current' : '')} key={release.content_version}><div className="studio-release-marker"><i /></div><div className="studio-release-copy"><div className="studio-release-title"><strong>{release.content_version}</strong><span className={`studio-status studio-status-${release.status}`}>{releaseStatusLabels[release.status] ?? release.status}</span></div><p>{release.release_notes || '无版本说明'}</p><small>{formatDate(release.published_at ?? release.created_at)} · {release.world_count} 区{release.status === 'gray' ? ` · ${release.rollout_percent}% 玩家` : ''}</small>
                  {release.review_note && <p className="studio-review-note">审核意见：{release.review_note}</p>}
                  {release.status === 'in_review' && permissions.canReview && <div className="studio-review-actions"><textarea aria-label={`${release.content_version} 审核意见`} maxLength={1000} rows={2} placeholder="驳回时可填写原因" value={reviewNotes[release.content_version] ?? ''} onChange={(event) => setReviewNotes((current) => ({ ...current, [release.content_version]: event.target.value }))} /><button onClick={() => void review(release.content_version, 'approve')} disabled={busy}>批准</button><button onClick={() => void review(release.content_version, 'reject')} disabled={busy}>驳回</button></div>}
                  {(release.status === 'approved' || release.status === 'gray') && permissions.canRollout && <div className="studio-rollout-actions"><label><span>灰度比例 <b>{rolloutValues[release.content_version] ?? (release.status === 'gray' ? release.rollout_percent : 10)}%</b></span><input type="range" min="1" max="100" value={rolloutValues[release.content_version] ?? (release.status === 'gray' ? release.rollout_percent : 10)} onChange={(event) => setRolloutValues((current) => ({ ...current, [release.content_version]: Number(event.target.value) }))} /></label><button onClick={() => void setRollout(release.content_version, rolloutValues[release.content_version] ?? (release.status === 'gray' ? release.rollout_percent : 10))} disabled={busy}>{(rolloutValues[release.content_version] ?? (release.status === 'gray' ? release.rollout_percent : 10)) === 100 ? '全量上线' : '应用灰度'}</button>{release.status === 'gray' && <button onClick={() => void setRollout(release.content_version, 0)} disabled={busy}>暂停</button>}</div>}
                  {release.status === 'retired' && (permissions.canRollback ? (rollbackTarget === release.content_version ? <div className="studio-rollback-confirm"><span>恢复此归档版本？</span><button onClick={() => void rollback(release.content_version)} disabled={busy}>确认恢复</button><button onClick={() => setRollbackTarget('')}>取消</button></div> : <button className="studio-rollback-button" onClick={() => setRollbackTarget(release.content_version)} disabled={busy}>恢复归档版本 ↺</button>) : null)}
                </div></article>)}</div>}
              </section><div className="studio-safety-note"><span>◈</span><p>发布会将当前线上版本归档。既有对局仍会固定读取创建时使用的内容版本。</p></div>
            </aside>
          </div>
        )}
        {notice && <div className="studio-toast" role="status"><span>{notice.includes('校验通过') || notice.includes('已发布') || notice.startsWith('内容包已载入') ? '✓' : '◌'}</span>{notice}</div>}
        <footer className="studio-footer"><span>PC WORLD · OPERATIONS</span><span>VALIDATE <i /> REVIEW <i /> RELEASE</span><span>CONTENT PIPELINE / 01</span></footer>
      </div>
    </main>
  );
}
