type DraftRecord = Record<string, unknown>;

export type StudioDraftDifference = {
  id: string;
  category: 'world' | 'asset';
  kind: 'added' | 'removed' | 'changed';
  areas: string[];
};

export type StudioDraftComparison = {
  differences: StudioDraftDifference[];
  issues: string[];
  manifestAreas: string[];
};

function isRecord(value: unknown): value is DraftRecord {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (isRecord(value)) {
    return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

function canonicalDocument(value: string): string {
  try { return canonical(JSON.parse(value) as unknown); }
  catch { return value; }
}

function canonicalWithout(record: DraftRecord, omittedKey: string): string {
  return canonical(Object.fromEntries(Object.entries(record).filter(([key]) => key !== omittedKey)));
}

function idMap(value: unknown, label: string, issues: string[]): Map<string, DraftRecord> {
  if (!Array.isArray(value)) {
    issues.push(`${label}清单缺失或格式无效。`);
    return new Map();
  }
  const result = new Map<string, DraftRecord>();
  for (const entry of value) {
    if (!isRecord(entry) || typeof entry.id !== 'string' || !entry.id.trim()) {
      issues.push(`${label}中有项目缺少有效 ID。`);
      continue;
    }
    if (result.has(entry.id)) issues.push(`${label}中 ID「${entry.id}」重复，无法可靠比较。`);
    else result.set(entry.id, entry);
  }
  return result;
}

function documentMap(value: unknown, label: string, issues: string[]): Map<string, string> {
  if (!isRecord(value)) {
    issues.push(`${label}的 worldDocuments 缺失或格式无效。`);
    return new Map();
  }
  const result = new Map<string, string>();
  for (const [id, content] of Object.entries(value)) {
    if (typeof content !== 'string') issues.push(`${label}任务「${id}」正文不是文本，无法比较。`);
    else result.set(id, content);
  }
  return result;
}

function assetPaths(value: unknown, label: string, issues: string[]): Set<string> {
  if (value instanceof Map) {
    return new Set([...value.keys()].filter((path): path is string => typeof path === 'string'));
  }
  if (!Array.isArray(value)) {
    issues.push(`${label}素材文件清单缺失或格式无效。`);
    return new Set();
  }
  const paths = new Set<string>();
  for (const entry of value) {
    if (!isRecord(entry) || typeof entry.path !== 'string') issues.push(`${label}中有素材文件缺少路径。`);
    else paths.add(entry.path);
  }
  return paths;
}

function compareCollection(
  before: Map<string, DraftRecord>,
  after: Map<string, DraftRecord>,
  label: string,
  category: StudioDraftDifference['category'],
  differences: StudioDraftDifference[],
  compareShared: (left: DraftRecord, right: DraftRecord) => string[],
) {
  for (const id of new Set([...before.keys(), ...after.keys()])) {
    const left = before.get(id);
    const right = after.get(id);
    if (!left) differences.push({ id, category, kind: 'added', areas: [`新增${label}`] });
    else if (!right) differences.push({ id, category, kind: 'removed', areas: [`删除${label}`] });
    else {
      const areas = compareShared(left, right);
      if (areas.length) differences.push({ id, category, kind: 'changed', areas });
    }
  }
}

/** Compares a local editor workspace with a cloud draft by stable IDs, never by list position. */
export function compareStudioDrafts(local: unknown, cloud: unknown): StudioDraftComparison {
  const issues: string[] = [];
  const differences: StudioDraftDifference[] = [];
  const manifestAreas: string[] = [];
  if (!isRecord(local) || !isRecord(cloud)) return { differences, manifestAreas, issues: ['本机或云端草稿数据缺失，无法比较。'] };

  const localManifest = isRecord(local.manifest) ? local.manifest : null;
  const cloudManifest = isRecord(cloud.manifest) ? cloud.manifest : null;
  if (!localManifest || !cloudManifest) return { differences, manifestAreas, issues: ['本机或云端草稿缺少 manifest，无法比较。'] };
  for (const key of new Set([...Object.keys(localManifest), ...Object.keys(cloudManifest)])) {
    if (key !== 'worlds' && key !== 'assets' && canonical(localManifest[key]) !== canonical(cloudManifest[key])) manifestAreas.push(key);
  }

  const localWorlds = idMap(localManifest.worlds, '本机任务', issues);
  const cloudWorlds = idMap(cloudManifest.worlds, '云端任务', issues);
  const localDocuments = documentMap(local.worldDocuments, '本机草稿', issues);
  const cloudDocuments = documentMap(cloud.worldDocuments, '云端草稿', issues);
  const localAssets = idMap(localManifest.assets, '本机素材', issues);
  const cloudAssets = idMap(cloudManifest.assets, '云端素材', issues);
  const localFiles = assetPaths(local.sourceFiles, '本机草稿', issues);
  const cloudFiles = assetPaths(cloud.assets, '云端草稿', issues);

  for (const [id] of localWorlds) {
    if (!localDocuments.has(id)) issues.push(`本机任务「${id}」正文缺失。`);
  }
  for (const [id] of cloudWorlds) {
    if (!cloudDocuments.has(id)) issues.push(`云端任务「${id}」正文缺失。`);
  }
  for (const id of localDocuments.keys()) if (!localWorlds.has(id)) issues.push(`本机存在未关联任务 ID「${id}」的正文。`);
  for (const id of cloudDocuments.keys()) if (!cloudWorlds.has(id)) issues.push(`云端存在未关联任务 ID「${id}」的正文。`);
  for (const [label, assets, files] of [['本机', localAssets, localFiles], ['云端', cloudAssets, cloudFiles]] as const) {
    for (const [id, asset] of assets) {
      if (typeof asset.sha256 !== 'string' || !/^[a-f\d]{64}$/i.test(asset.sha256)) issues.push(`${label}素材「${id}」缺少有效 SHA-256，无法确认素材是否变化。`);
      if (typeof asset.path === 'string' && !files.has(asset.path)) issues.push(`${label}素材「${id}」的文件「${asset.path}」缺失。`);
    }
  }

  compareCollection(localWorlds, cloudWorlds, '任务', 'world', differences, (left, right) => {
    const areas: string[] = [];
    if (canonicalWithout(left, 'sha256') !== canonicalWithout(right, 'sha256')) areas.push('任务定义/元数据');
    const localText = localDocuments.get(String(left.id));
    const cloudText = cloudDocuments.get(String(right.id));
    if (localText !== undefined && cloudText !== undefined && canonicalDocument(localText) !== canonicalDocument(cloudText)) areas.push('任务正文');
    return areas;
  });
  compareCollection(localAssets, cloudAssets, '素材', 'asset', differences, (left, right) => {
    const areas: string[] = [];
    if (left.sha256 !== right.sha256) areas.push('素材内容（SHA-256）');
    if (canonicalWithout(left, 'sha256') !== canonicalWithout(right, 'sha256')) areas.push('素材路径/说明');
    return areas;
  });

  return { differences, manifestAreas, issues: [...new Set(issues)] };
}
