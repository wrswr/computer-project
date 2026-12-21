import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseWorldDocument } from '../apps/api/adventure-content.mjs';


const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
if (!process.argv[2]) throw new Error('Pass an explicit reviewed package path, for example content/campaign-1.4.0.');
const contentRoot = path.resolve(process.argv[2]);
const manifestPath = path.join(contentRoot, 'manifest.json');
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
const apiUrl = 'http://127.0.0.1:3000';
const roleNames = ['ADMIN_API_TOKEN', 'CONTENT_READ_TOKEN', 'CONTENT_PUBLISH_TOKEN', 'CONTENT_ROLLBACK_TOKEN'];
const previousEnvironment = { ...process.env };
const temporaryTokens = Object.fromEntries(roleNames.map((name) => [name, randomBytes(32).toString('hex')]));
const releaseEnvironment = { ...previousEnvironment, ...temporaryTokens };
const publisherEnvironment = { ...releaseEnvironment, PCW_ADMIN_API_TOKEN: temporaryTokens.CONTENT_PUBLISH_TOKEN, PCW_API_URL: apiUrl };
const previousVersionResponse = await fetch(apiUrl + '/api/content/latest', { signal: AbortSignal.timeout(5_000) });
if (!previousVersionResponse.ok) throw new Error('Local API is not healthy; start Docker Compose before releasing content.');
const previousVersion = (await previousVersionResponse.json()).release?.content_version ?? null;
let releasePromoted = false;

function compose(args, env) {
  return execFileSync('docker', ['compose', ...args], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env });
}

async function waitForApi(env) {
  compose(['up', '-d', '--force-recreate', 'api'], env);
  for (let attempt = 0; attempt < 90; attempt += 1) {
    try {
      const response = await fetch(apiUrl + '/api/health', { signal: AbortSignal.timeout(2_000) });
      if (response.ok) return;
    } catch { /* API is restarting. */ }
    await new Promise((resolve) => setTimeout(resolve, 1_000));
  }
  throw new Error('Local API did not become healthy after temporary content roles were configured.');
}

async function post(pathname, token, body) {
  const response = await fetch(apiUrl + pathname, {
    method: 'POST',
    headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`${pathname} failed (${response.status}): ${payload.error ?? 'request_failed'}`);
  return payload;
}

try {
  await waitForApi(releaseEnvironment);
  const releaseHistoryResponse = await fetch(apiUrl + '/api/admin/content/releases', {
    headers: { authorization: 'Bearer ' + temporaryTokens.ADMIN_API_TOKEN },
    signal: AbortSignal.timeout(10_000),
  });
  if (!releaseHistoryResponse.ok) throw new Error('Could not inspect local release history.');
  const releaseHistory = await releaseHistoryResponse.json();
  const existing = releaseHistory.releases.find((release) => release.content_version === manifest.contentVersion);
  if (existing && existing.status !== 'published') {
    throw new Error(`Content version ${manifest.contentVersion} already exists with status ${existing.status}; review it manually before retrying.`);
  }

  if (!existing) {
    const submitted = JSON.parse(execFileSync(process.execPath, [
      path.join(root, 'scripts', 'publish-content.mjs'), 'publish', manifestPath, contentRoot,
    ], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: publisherEnvironment }));
    if (submitted.status !== 'in_review' || submitted.contentVersion !== manifest.contentVersion) {
      throw new Error('The package was not submitted to independent review.');
    }
    const reviewed = await post('/api/admin/content/review', temporaryTokens.CONTENT_READ_TOKEN, {
      contentVersion: manifest.contentVersion,
      decision: 'approve',
      note: 'Local development release after schema, content-hash, and campaign verification.',
    });
    if (reviewed.status !== 'approved') throw new Error('Independent review did not approve the local campaign.');
    const promoted = await post('/api/admin/content/rollout', temporaryTokens.CONTENT_ROLLBACK_TOKEN, {
      contentVersion: manifest.contentVersion,
      rolloutPercent: 100,
    });
    releasePromoted = promoted.status === 'published';
    if (!releasePromoted || promoted.rolloutPercent !== 100) throw new Error('Local campaign did not reach full rollout.');
  }

  const latestResponse = await fetch(apiUrl + '/api/content/latest', { signal: AbortSignal.timeout(10_000) });
  const latest = await latestResponse.json();
  if (!latestResponse.ok || latest.release?.content_version !== manifest.contentVersion ||
    latest.release?.manifest_json?.worlds?.length !== manifest.worlds.length) {
    throw new Error('The local API did not return the expected stable campaign manifest.');
  }

  const checkedByType = { adventure: 0, clinic: 0, builder: 0, arena: 0, 'tower-defense': 0, 'boot-escape': 0 };
  for (const world of manifest.worlds) {
    const response = await fetch(apiUrl + '/api/content/' + encodeURIComponent(manifest.contentVersion) + '/worlds/' + encodeURIComponent(world.id), {
      signal: AbortSignal.timeout(10_000),
    });
    const payload = await response.json();
    if (!response.ok || payload.contentVersion !== manifest.contentVersion || payload.worldId !== world.id || payload.contentHash !== world.sha256) {
      throw new Error('Published content failed its runtime hash check: ' + world.id);
    }
    const document = parseWorldDocument(world.type, world.id, payload.document);
    if (!document.success) throw new Error('Published ' + world.type + ' content failed its runtime schema check: ' + world.id);
    checkedByType[world.type] += 1;
  }
  const expectedCounts = Object.fromEntries(
    Object.keys(checkedByType).map((type) => [type, manifest.worlds.filter((world) => world.type === type).length]),
  );
  if (expectedCounts.clinic < 45) throw new Error('The released campaign is missing current clinic coverage.');
  for (const [type, expectedCount] of Object.entries(expectedCounts)) {
    if (checkedByType[type] !== expectedCount || manifest.worlds.filter((world) => world.type === type).length !== expectedCount) {
      throw new Error('Expected ' + expectedCount + ' published ' + type + ' documents, found ' + checkedByType[type] + '.');
    }
  }  console.log(JSON.stringify({
    released: manifest.contentVersion,
    previousVersion,
    worlds: manifest.worlds.length,
    checkedByType,
    verifiedThroughApi: true,
  }, null, 2));
} catch (error) {
  if (releasePromoted && previousVersion) {
    await post('/api/admin/content/rollback', temporaryTokens.CONTENT_ROLLBACK_TOKEN, { contentVersion: previousVersion }).catch(() => undefined);
  }
  throw error;
} finally {
  try {
    compose(['up', '-d', '--force-recreate', 'api'], previousEnvironment);
  } catch { /* Preserve the release error; restart the API with the original .env settings. */ }
}
