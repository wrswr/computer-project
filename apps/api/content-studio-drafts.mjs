// Drafts may contain unfinished world JSON and unresolved references. Publication performs full validation.
const stableId = value => typeof value === 'string' && /^[a-z0-9][a-z0-9._-]{1,63}$/.test(value);
const safePath = value => typeof value === 'string' && value.length <= 240 &&
  /^[a-zA-Z0-9_./-]+$/.test(value) && value.split('/').every(part => part && part !== '.' && part !== '..');
const text = (value, max) => typeof value === 'string' && value.length <= max && !value.includes(String.fromCharCode(0)) && !/[\uD800-\uDFFF]/u.test(value);
const only = (value, keys) => value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).every(key => keys.includes(key));
const worldTypes = new Set(['adventure', 'arena', 'tower-defense', 'clinic', 'boot-escape', 'builder']);
const relations = new Set(['practice', 'diagnosis', 'assembly', 'defense', 'boot-recovery']);
const utf8 = new TextEncoder();
export function validStudioDraft(value) {
  if (!only(value, ['manifest', 'worldDocuments', 'assets'])) return false;
  const { manifest, worldDocuments, assets } = value;
  if (!only(manifest, ['schemaVersion', 'contentVersion', 'simulationVersion', 'releaseNotes', 'worlds', 'assets']) || manifest.schemaVersion !== 1 || !text(manifest.contentVersion, 200) ||
      !text(manifest.simulationVersion, 200) || !text(manifest.releaseNotes, 8000) ||
      !Array.isArray(manifest.worlds) || manifest.worlds.length > 500 ||
      !Array.isArray(manifest.assets) || manifest.assets.length > 5000 ||
      !worldDocuments || typeof worldDocuments !== 'object' || Array.isArray(worldDocuments) ||
      !Array.isArray(assets) || assets.length !== manifest.assets.length) return false;
  const ids = new Set();
  for (const world of manifest.worlds) {
    if (!only(world, ['id', 'type', 'title', 'objective', 'contentFile', 'sha256', 'references']) || !stableId(world.id) || ids.has(world.id) || !worldTypes.has(world.type) ||
        !text(world.title, 240) || !text(world.objective, 1000) || !safePath(world.contentFile) ||
        !text(world.sha256, 100) || (world.references !== undefined && (!Array.isArray(world.references) ||
        world.references.length > 32 || world.references.some(ref => !only(ref, ['relation', 'worldId']) || !relations.has(ref.relation) || !stableId(ref.worldId))))) return false;
    ids.add(world.id);
  }
  const docs = Object.entries(worldDocuments);
  let docBytes = 0;
  if (docs.length !== ids.size || docs.some(([id, body]) => {
    if (!ids.has(id) || !text(body, 512000)) return true;
    docBytes += utf8.encode(body).byteLength;
    return docBytes > 8 * 1024 * 1024;
  })) return false;
  const paths = new Set();
  const assetIds = new Set();
  for (const asset of manifest.assets) {
    if (!only(asset, ['id', 'path', 'sha256', 'kind', 'license', 'source']) || !stableId(asset.id) || ids.has(asset.id) || assetIds.has(asset.id) || !safePath(asset.path) ||
        paths.has(asset.path) || !text(asset.sha256, 100) || !text(asset.kind, 40) ||
        !text(asset.license, 240) || !text(asset.source, 1000)) return false;
    assetIds.add(asset.id);
    paths.add(asset.path);
  }
  const seen = new Set();
  let bytes = 0;
  for (const asset of assets) {
    if (!only(asset, ['path', 'type', 'base64']) || !safePath(asset.path) || !paths.has(asset.path) || seen.has(asset.path) ||
        !text(asset.type, 100) || typeof asset.base64 !== 'string' ||
        asset.base64.length > 22369624 || asset.base64.length % 4 !== 0 ||
        !/^[A-Za-z0-9+/]*={0,2}$/.test(asset.base64)) return false;
    let decoded;
    try { decoded = atob(asset.base64); } catch { return false; }
    if (btoa(decoded) !== asset.base64) return false;
    bytes += decoded.length;
    if (bytes > 67108864) return false;
    seen.add(asset.path);
  }
  return true;
}
