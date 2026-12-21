export type StudioDraftPayload = {
  manifest: unknown;
  worldDocuments: Record<string, string>;
  assets: { path: string; type: string; base64: string }[];
};

export function parseStudioDraftArchive(text: string): StudioDraftPayload {
  let archive: unknown;
  try { archive = JSON.parse(text); } catch { throw new Error('草稿文件不是有效 JSON。'); }
  if (!archive || typeof archive !== 'object' || !('format' in archive) || archive.format !== 'pc-world-studio-draft' ||
      !('version' in archive) || archive.version !== 1 || !('payload' in archive) || !validStudioDraft(archive.payload)) {
    throw new Error('草稿格式、路径或素材数据无效。');
  }
  return archive.payload as StudioDraftPayload;
}

export function serializeStudioDraftArchive(payload: StudioDraftPayload): string {
  if (!validStudioDraft(payload)) throw new Error('当前草稿结构无效，请先修正任务或素材路径。');
  return JSON.stringify({ format: 'pc-world-studio-draft', version: 1, payload });
}

export async function encodeStudioDraft(workspace: {
  manifest: { assets: { path: string }[] };
  worldDocuments: Record<string, string>;
  sourceFiles: Map<string, File>;
}): Promise<StudioDraftPayload> {
  let total = 0;
  const assets: StudioDraftPayload['assets'] = [];
  for (const asset of workspace.manifest.assets) {
    const file = workspace.sourceFiles.get(asset.path);
    if (!file) throw new Error('缺少素材：' + asset.path);
    total += file.size;
    if (file.size > 16777216 || total > 67108864) throw new Error('草稿素材超过大小限制。');
    const bytes = new Uint8Array(await file.arrayBuffer());
    let binary = '';
    for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
    assets.push({ path: asset.path, type: file.type, base64: btoa(binary) });
  }
  return { manifest: workspace.manifest, worldDocuments: workspace.worldDocuments, assets };
}

export function decodeStudioDraft(payload: StudioDraftPayload): Map<string, File> {
  const files = new Map<string, File>();
  for (const asset of payload.assets) {
    const binary = atob(asset.base64);
    const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
    files.set(asset.path, new File([bytes], asset.path.split('/').at(-1) ?? 'asset', { type: asset.type }));
  }
  return files;
}
import { validStudioDraft } from '../../apps/api/content-studio-drafts.mjs';

