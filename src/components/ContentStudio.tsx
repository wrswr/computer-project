import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { contentManifestSchema } from '../../apps/api/content-manifest.mjs';
import { parseWorldDocument } from '../../apps/api/adventure-content.mjs';
import { toggleClinicRootCause as updateClinicRootCauses } from '../content/clinic-editor.mjs';
import type { ComponentId, GameCase } from '../game/types';
import type { BuildChallenge } from '../content/hardware';
import './ContentStudio.css';

type WorldRelation = 'practice' | 'diagnosis' | 'assembly' | 'defense' | 'boot-recovery';
type WorldReference = { relation: WorldRelation; worldId: string };
type World = { id: string; type: string; title: string; objective: string; contentFile: string; sha256: string; references?: WorldReference[] };
type Asset = { id: string; path: string; sha256: string; kind: string; license: string; source: string };
type Manifest = { schemaVersion: 1; contentVersion: string; simulationVersion: string; releaseNotes: string; worlds: World[]; assets: Asset[] };
type Workspace = { manifest: Manifest; worldDocuments: Record<string, string>; sourceFiles: Map<string, File> };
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

function encodeBase64(bytes: Uint8Array) {
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 0x8000) binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  return btoa(binary);
}

async function sha256(bytes: ArrayBuffer) {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function validateWorkspace(workspace: Workspace): Promise<PublishPackage> {
  const checked = contentManifestSchema.safeParse(workspace.manifest);
  if (!checked.success) throw new Error(checked.error.issues.map((issue) => `${issue.path.join('.') || 'manifest'}：${issue.message}`).join('\n'));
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
    if (!parsed.success) throw new Error(`${world.title} 的任务规则无效\n${parsed.error.issues.map((issue) => `${issue.path.join('.') || world.id}：${issue.message}`).join('\n')}`);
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
      const view = new DataView(buffer);
      if (buffer.byteLength < 20 || new TextDecoder().decode(new Uint8Array(buffer, 0, 4)) !== 'glTF' || view.getUint32(4, true) !== 2 || view.getUint32(8, true) !== buffer.byteLength) {
        throw new Error(`模型文件不是有效的 glTF 2.0 二进制：${asset.path}`);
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
  const [selectedWorldId, setSelectedWorldId] = useState('');
  const [issues, setIssues] = useState<string[]>([]);
  const [validated, setValidated] = useState<PublishPackage | null>(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [rollbackTarget, setRollbackTarget] = useState('');
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [rolloutValues, setRolloutValues] = useState<Record<string, number>>({});
  const [clinicPreviewSelections, setClinicPreviewSelections] = useState<string[]>([]);
  const [clinicPreviewSubmitted, setClinicPreviewSubmitted] = useState(false);
  const directoryInput = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    directoryInput.current?.setAttribute('webkitdirectory', '');
    directoryInput.current?.setAttribute('directory', '');
  }, []);
  const selectedWorld = workspace?.manifest.worlds.find((world) => world.id === selectedWorldId) ?? workspace?.manifest.worlds[0];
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
  const usedVersions = useMemo(() => new Set(releases.map((release) => release.content_version)), [releases]);

  async function loadReleases(secret: string) {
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
    setReleases(payload.releases as Release[]);
    setPermissions(access);
    return access;
  }

  async function connect() {
    const candidate = token.trim();
    if (candidate.length < 32) { setNotice('请输入服务端配置的管理口令（至少 32 位）。'); return; }
    setConnecting(true);
    setNotice('正在验证管理权限…');
    try {
      const access = await loadReleases(candidate);
      setPermissions(access);
      setToken(candidate);
      setConnected(true);
      setNotice('后台已连接。管理口令只保留在当前页面内存中。');
    } catch (error) {
      setConnected(false);
      setNotice(error instanceof Error ? error.message : '无法连接内容后台。');
    } finally { setConnecting(false); }
  }

  function disconnect() {
    setConnected(false);
    setToken('');
    setReleases([]);
    setPermissions({ role: 'owner', canPublish: false, canReview: false, canRollout: false, canRollback: false });
    setNotice('已清除本页管理口令。');
  }

  async function importDirectory(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = '';
    setIssues([]);
    setValidated(null);
    setNotice('正在读取内容包并检查文件…');
    try {
      const paths = files.map((file) => (file.webkitRelativePath || file.name).replaceAll('\\', '/'));
      const manifests = paths.map((path, index) => ({ path, file: files[index] })).filter(({ path }) => path.endsWith('/manifest.json') || path === 'manifest.json');
      if (manifests.length !== 1) throw new Error(manifests.length ? '目录中有多个 manifest.json；请只选择单个版本的内容目录。' : '目录内没有 manifest.json。');
      const manifestFile = manifests[0];
      const prefix = manifestFile.path.slice(0, manifestFile.path.lastIndexOf('/') + 1);
      const sourceFiles = new Map<string, File>();
      files.forEach((file, index) => { if (paths[index].startsWith(prefix)) sourceFiles.set(paths[index].slice(prefix.length), file); });
      const parsed = contentManifestSchema.safeParse(JSON.parse(await manifestFile.file.text()));
      if (!parsed.success) throw new Error(`manifest 校验失败\n${parsed.error.issues.map((issue) => `${issue.path.join('.') || 'manifest'}：${issue.message}`).join('\n')}`);
      const manifest = parsed.data as Manifest;
      const worldDocuments: Record<string, string> = {};
      for (const world of manifest.worlds) {
        const file = sourceFiles.get(world.contentFile);
        if (!file) throw new Error(`目录缺少区域文件：${world.contentFile}`);
        worldDocuments[world.id] = await file.text();
      }
      for (const asset of manifest.assets) if (!sourceFiles.has(asset.path)) throw new Error(`目录缺少素材文件：${asset.path}`);
      const imported = { manifest, worldDocuments, sourceFiles };
      const result = await validateWorkspace(imported);
      setWorkspace(imported);
      setSelectedWorldId(manifest.worlds[0]?.id ?? '');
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
  function toggleClinicRootCause(componentId: ComponentId, checked: boolean) {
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
    if (!workspace || !validated || !connected || !permissions.canPublish) return;
    if (usedVersions.has(validated.manifest.contentVersion)) {
      setValidated(null);
      setNotice('内容版本不可覆写。请提高版本号后重新校验。');
      return;
    }
    setBusy(true); setNotice('正在创建不可变内容版本…');
    try {
      const response = await fetch('/api/admin/content/publish', {
        method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ manifest: validated.manifest, worldDocuments: validated.worldDocuments, assets: validated.assets }),
      });
      const payload: unknown = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(apiError(payload, `发布失败（${response.status}）。`));
      await loadReleases(token);
      setNotice(`版本 ${validated.manifest.contentVersion} 已提交，等待另一位审核员复核后才能灰度上线。`);
      setValidated(null);
    } catch (error) { setNotice(error instanceof Error ? error.message : '发布失败。'); }
    finally { setBusy(false); }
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
        <div className="studio-topbar-actions"><a className="studio-text-link" href="/">返回游戏</a>{connected && <button className="studio-quiet-button" onClick={disconnect}>断开连接</button>}</div>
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
              <section className="studio-package panel-surface"><div className="studio-package-top"><div><h3>导入一个完整内容目录</h3><p>选择包含 manifest.json、worlds/ 和素材的目录；区域规则与素材会一并校验、随版本入库。</p></div><span className="studio-package-icon">▧</span></div>
                <input ref={directoryInput} type="file" multiple hidden onChange={(event) => void importDirectory(event)} /><button className="studio-import-button" onClick={() => directoryInput.current?.click()}><span>＋</span> 选择内容目录 <small>JSON · GLB · PNG · WAV</small></button>
              </section>
              {workspace && <>
                <section className="studio-release-fields panel-surface"><div className="studio-card-title"><div><span className="studio-section-index">02 / RELEASE IDENTITY</span><h3>版本信息</h3></div><span className="studio-mini-chip">IMMUTABLE RELEASE</span></div>
                  <label className="studio-field"><span>内容版本号</span><input value={workspace.manifest.contentVersion} onChange={(event) => patchManifest({ contentVersion: event.target.value })} spellCheck={false} /><small>每次发布都必须使用一个新版本号。</small></label>
                  <label className="studio-field"><span>版本说明</span><textarea value={workspace.manifest.releaseNotes} onChange={(event) => patchManifest({ releaseNotes: event.target.value })} rows={3} maxLength={4000} placeholder="本次更新了哪些剧情、任务或规则？" /><small>{workspace.manifest.releaseNotes.length} / 4000</small></label>
                </section>
                <section className="studio-world-editor panel-surface"><div className="studio-card-title"><div><span className="studio-section-index">03 / WORLD DESIGN</span><h3>任务与病例</h3></div><span className="studio-mini-chip">{workspace.manifest.worlds.length.toString().padStart(2, '0')} ENTRIES</span></div>
                  <div className="studio-editor-layout"><div className="studio-world-list" role="tablist" aria-label="选择战区或病例">{workspace.manifest.worlds.map((world, index) => <button key={world.id} role="tab" aria-selected={selectedWorld?.id === world.id} className={selectedWorld?.id === world.id ? 'studio-world-active' : ''} onClick={() => { setSelectedWorldId(world.id); setClinicPreviewSelections([]); setClinicPreviewSubmitted(false); }}><span>{(index + 1).toString().padStart(2, '0')}</span><strong>{world.title}</strong><i>{worldTypeLabel(world.type)}</i></button>)}</div>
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
                            <div className="studio-preview"><div className="studio-preview-label"><span className="studio-preview-pulse" /> BUILDER / PLAYER VIEW</div><strong>{selectedBuildChallenge.title}</strong><p>{selectedBuildChallenge.brief}</p><div className="studio-preview-footer"><span>{selectedBuildChallenge.scenario}</span><span>CPU {selectedBuildChallenge.minCpuTier}+ · GPU {selectedBuildChallenge.minGpuTier}+ · 内存 {selectedBuildChallenge.minMemoryGb} GB · 显存 {selectedBuildChallenge.minVramGb} GB</span></div></div>
                            <details className="studio-clinic-json"><summary>高级编辑：查看完整装机规则 JSON</summary><label className="studio-field studio-json-field"><span>完整挑战文档 <small>内容包校验会检查数值范围和评分权重</small></span><textarea value={selectedDocument} onChange={(event) => patchDocument(event.target.value)} rows={16} spellCheck={false} autoCapitalize="off" autoCorrect="off" /></label></details>
                          </> : <div className="studio-validation-errors"><strong>装机挑战 JSON 暂不可解析</strong><p>请在高级编辑中修复 JSON 语法和 challenge 对象。</p><label className="studio-field studio-json-field"><span>完整挑战文档</span><textarea value={selectedDocument} onChange={(event) => patchDocument(event.target.value)} rows={16} spellCheck={false} autoCapitalize="off" autoCorrect="off" /></label></div>}
                        </>
                      ) : selectedWorld.type === 'clinic' ? (
                        <>
                          {selectedClinicCase ? <>
                            <div className="studio-clinic-editor-grid">
                              <label className="studio-field"><span>病例标题</span><input value={selectedClinicCase.name ?? ''} onChange={(event) => patchClinicCase({ name: event.target.value })} maxLength={120} /></label>
                              <label className="studio-field"><span>玩家看到的症状</span><input value={selectedClinicCase.symptom ?? ''} onChange={(event) => patchClinicCase({ symptom: event.target.value })} maxLength={500} /></label>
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
                              <div className="studio-clinic-preview-heading"><div><small>诊断委托 · {selectedClinicCase.id ?? selectedWorld.id.toUpperCase()}</small><h4>{selectedClinicCase.name || '未命名病例'}</h4></div><span className="studio-clinic-alert">症状警报</span></div>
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
                              <label className="studio-field"><span>结算指标</span><select value={selectedArenaScenario.goal} onChange={(event) => patchArenaScenario({ goal: event.target.value })}><option value="fps">帧率</option><option value="network-latency">网络延迟</option><option value="boot">启动表现</option></select></label>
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
                  <div className="studio-editor-actions"><button className="studio-secondary-button" onClick={() => void validate()} disabled={busy}>{busy ? '处理中…' : '校验并生成预览'} <span>↗</span></button><button className="studio-primary-button" onClick={() => void publish()} disabled={busy || !validated || !permissions.canPublish || usedVersions.has(validated?.manifest.contentVersion ?? '')}>{busy ? '处理中…' : '提交审核'} <span>↑</span></button></div>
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
