import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { rolloutBucket } from '../apps/api/content-rollout.mjs';
import { clinicCaseWorldDocumentSchema } from '../apps/api/clinic-content.mjs';
import { buildChallengeWorldDocumentSchema } from '../apps/api/builder-content.mjs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const apiUrl = 'http://127.0.0.1:3000';
const token = randomUUID() + randomUUID();
const readToken = randomUUID() + randomUUID();
const publishToken = randomUUID() + randomUUID();
const rollbackToken = randomUUID() + randomUUID();
const roleEnvironmentNames = ['ADMIN_API_TOKEN', 'CONTENT_READ_TOKEN', 'CONTENT_PUBLISH_TOKEN', 'CONTENT_ROLLBACK_TOKEN'];
const priorRoleEnvironment = Object.fromEntries(roleEnvironmentNames.map((name) => [name, process.env[name]]));
const contentAdminEnvironment = { ...process.env, ADMIN_API_TOKEN: token, CONTENT_READ_TOKEN: readToken, CONTENT_PUBLISH_TOKEN: publishToken, CONTENT_ROLLBACK_TOKEN: rollbackToken };
const version = 'e2e-content-' + randomUUID();
const rollbackVersion = version + '-rollback';
const selfReviewVersion = version + '-owner-check';
const tempRoot = await mkdtemp(path.join(os.tmpdir(), 'pc-world-content-'));
let previousPublished = '';
let previousGrayVersion = '';
let previousGrayPercent = 0;
const rolloutUserId = findUserIdInRollout(true);
const controlUserId = findUserIdInRollout(false);
const rolloutSessionToken = randomUUID() + randomUUID();
const controlSessionToken = randomUUID() + randomUUID();
const checks = [];

function findUserIdInRollout(inside) {
  for (let attempt = 0; attempt < 1000; attempt += 1) {
    const candidate = randomUUID();
    if ((rolloutBucket(candidate, version) < 10) === inside) return candidate;
  }
  throw new Error('could not find deterministic user IDs for gray cohort coverage');
}

function compose(args, env = process.env) {
  return execFileSync('docker', ['compose', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env });
}

async function expectStatus(response, expected, label) {
  const payload = await response.json().catch(() => ({}));
  if (response.status !== expected) throw new Error(`${label}: expected ${expected}, received ${response.status}: ${JSON.stringify(payload)}`);
  checks.push({ step: label, status: response.status });
  return payload;
}

try {
  previousPublished = compose(['exec', '-T', 'db', 'psql', '-U', 'pcworld', '-d', 'pcworld', '-Atc', "SELECT content_version FROM content_releases WHERE status = 'published' LIMIT 1"]).trim();
  const worldFile = path.join(tempRoot, 'worlds', 'cpu.json');
  const clinicCatalog = JSON.parse(await readFile(new URL('../src/content/cases-data.json', import.meta.url), 'utf8'));
  const clinicCase = clinicCatalog.cases[0];
  const clinicWorldId = clinicCase.id.toLowerCase();
  const clinicFile = path.join(tempRoot, 'worlds', 'clinic', clinicWorldId + '.json');
  const builderWorldId = 'build-1080p-001';
  const builderFile = path.join(tempRoot, 'worlds', 'builder', builderWorldId + '.json');
  const assetFile = path.join(tempRoot, 'assets', 'marker.bin');
  await mkdir(path.dirname(worldFile), { recursive: true });
  await mkdir(path.dirname(clinicFile), { recursive: true });
  await mkdir(path.dirname(builderFile), { recursive: true });
  await mkdir(path.dirname(assetFile), { recursive: true });
  const worldBytes = Buffer.from(JSON.stringify({ schemaVersion: 1, worldId: 'cpu', workload: 'game-1080p', component: 'cpu', faultAmount: 50, expected: 'CPU', scanRoute: ['cpu'] }));
  const clinicBytes = Buffer.from(JSON.stringify({ schemaVersion: 1, worldId: clinicWorldId, gameCase: clinicCase }));
  const builderChallenge = {
    id: 'BUILD-1080P-001', title: 'E2E 1080p assembly', brief: 'Build a stable gaming PC.', scenario: '1080p high-quality game',
    minCpuTier: 2, minGpuTier: 3, minMemoryGb: 16, minVramGb: 8, textureWorkingSetGb: 8,
    minStorageGb: 1000, minStorageReadMb: 3000, efficiencyReferencePowerW: 320,
    minimumPowerHeadroomRatio: 1.25, minimumCoolingHeadroomRatio: 1.2,
    workloadWeights: { cpu: 0.2, gpu: 0.5, memory: 0.15, storage: 0.15 },
  };
  const builderBytes = Buffer.from(JSON.stringify({ schemaVersion: 1, worldId: builderWorldId, challenge: builderChallenge }));
  if (buildChallengeWorldDocumentSchema.safeParse({ schemaVersion: 1, worldId: builderWorldId, challenge: { ...builderChallenge, workloadWeights: { ...builderChallenge.workloadWeights, gpu: 0.9 } } }).success) {
    throw new Error('builder schema must reject scoring weights that do not total one');
  }
  if (buildChallengeWorldDocumentSchema.safeParse({ schemaVersion: 1, worldId: builderWorldId, challenge: { ...builderChallenge, scoreModelVersion: 3 } }).success) {
    throw new Error('builder schema must reject unknown scoring model versions');
  }
  if (!buildChallengeWorldDocumentSchema.safeParse({ schemaVersion: 1, worldId: builderWorldId, challenge: { ...builderChallenge, scoreModelVersion: 2 } }).success) {
    throw new Error('builder schema must accept the explicitly versioned V2 score model');
  }
  const assetBytes = Buffer.from('pc-world-test-asset');
  await writeFile(worldFile, worldBytes);
  await writeFile(clinicFile, clinicBytes);
  await writeFile(builderFile, builderBytes);
  await writeFile(assetFile, assetBytes);
  const manifest = {
    schemaVersion: 1,
    contentVersion: version,
    simulationVersion: 'pc-world-sim-2',
    releaseNotes: 'temporary end-to-end publication check',
    worlds: [{
      id: 'cpu', type: 'adventure', title: 'CPU island', objective: 'Restore the core signal.',
      contentFile: 'worlds/cpu.json',
      sha256: createHash('sha256').update(worldBytes).digest('hex'),
      references: [{ relation: 'diagnosis', worldId: clinicWorldId }],
    }, {
      id: clinicWorldId, type: 'clinic', title: clinicCase.name, objective: clinicCase.symptom,
      contentFile: `worlds/clinic/${clinicWorldId}.json`,
      sha256: createHash('sha256').update(clinicBytes).digest('hex'),
    }, {
      id: builderWorldId, type: 'builder', title: builderChallenge.title, objective: builderChallenge.brief,
      contentFile: `worlds/builder/${builderWorldId}.json`,
      sha256: createHash('sha256').update(builderBytes).digest('hex'),
    }],
    assets: [{
      id: 'marker', path: 'assets/marker.bin', sha256: createHash('sha256').update(assetBytes).digest('hex'),
      kind: 'texture', license: 'CC0', source: 'synthetic E2E fixture',
    }],
  };
  const publication = {
    manifest,
    worldDocuments: [
      { id: 'cpu', contentBase64: worldBytes.toString('base64') },
      { id: clinicWorldId, contentBase64: clinicBytes.toString('base64') },
      { id: builderWorldId, contentBase64: builderBytes.toString('base64') },
    ],
    assets: [{ id: 'marker', contentBase64: assetBytes.toString('base64') }],
  };
  const manifestPath = path.join(tempRoot, 'manifest.json');
  await writeFile(manifestPath, JSON.stringify(manifest));
  execFileSync(process.execPath, ['scripts/publish-content.mjs', 'validate', manifestPath, tempRoot], { stdio: 'ignore' });
  checks.push({ step: 'manifest schema and content file hash validation', status: 'passed' });

  compose(['up', '-d', '--force-recreate', 'api'], contentAdminEnvironment);
  let apiReady = false;
  for (let attempt = 0; attempt < 90; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 2_000);
    try {
      const health = await fetch(apiUrl + '/api/health', { signal: controller.signal });
      if (health.ok) { apiReady = true; break; }
    } catch { /* Wait for API restart. */ }
    finally { clearTimeout(timeout); }
    await new Promise((resolve) => setTimeout(resolve, 1_000));
  }
  if (!apiReady) throw new Error('API did not become healthy after the admin configuration restart.');
  const previousGray = compose(['exec', '-T', 'db', 'psql', '-U', 'pcworld', '-d', 'pcworld', '-Atc', "SELECT content_version || ':' || rollout_percent FROM content_releases WHERE status = 'gray' LIMIT 1"]).trim();
  if (previousGray) [previousGrayVersion, previousGrayPercent] = [previousGray.slice(0, previousGray.lastIndexOf(':')), Number(previousGray.slice(previousGray.lastIndexOf(':') + 1))];

  const publishUrl = apiUrl + '/api/admin/content/publish';
  await expectStatus(await fetch(publishUrl, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(publication), signal: AbortSignal.timeout(10_000) }), 401, 'publishing requires admin secret');
  const adminReleasesUrl = apiUrl + '/api/admin/content/releases';
  await expectStatus(await fetch(adminReleasesUrl, { signal: AbortSignal.timeout(10_000) }), 401, 'release history requires admin secret');
  const ownerHeaders = { authorization: 'Bearer ' + token, 'content-type': 'application/json' };
  const reviewerHeaders = { authorization: 'Bearer ' + readToken, 'content-type': 'application/json' };
  const publisherHeaders = { authorization: 'Bearer ' + publishToken, 'content-type': 'application/json' };
  const rollbackHeaders = { authorization: 'Bearer ' + rollbackToken, 'content-type': 'application/json' };
  const reviewerAccess = await expectStatus(await fetch(adminReleasesUrl, { headers: reviewerHeaders, signal: AbortSignal.timeout(10_000) }), 200, 'reviewer can read release history');
  if (reviewerAccess.permissions?.role !== 'content_reviewer' || reviewerAccess.permissions.canPublish || !reviewerAccess.permissions.canReview || reviewerAccess.permissions.canRollout || reviewerAccess.permissions.canRollback) throw new Error('reviewer received unexpected permissions');
  await expectStatus(await fetch(publishUrl, { method: 'POST', headers: reviewerHeaders, body: JSON.stringify(publication), signal: AbortSignal.timeout(10_000) }), 403, 'reviewer cannot publish content');
  const publisherAccess = await expectStatus(await fetch(adminReleasesUrl, { headers: publisherHeaders, signal: AbortSignal.timeout(10_000) }), 200, 'publisher can inspect release history');
  if (publisherAccess.permissions?.role !== 'content_publisher' || !publisherAccess.permissions.canPublish || publisherAccess.permissions.canReview || publisherAccess.permissions.canRollout || publisherAccess.permissions.canRollback) throw new Error('publisher received unexpected permissions');
  await expectStatus(await fetch(publishUrl, { method: 'POST', headers: rollbackHeaders, body: JSON.stringify(publication), signal: AbortSignal.timeout(10_000) }), 403, 'rollback manager cannot publish content');
  const ownerAccess = await expectStatus(await fetch(adminReleasesUrl, { headers: ownerHeaders, signal: AbortSignal.timeout(10_000) }), 200, 'break-glass owner retains all permissions');
  if (ownerAccess.permissions?.role !== 'owner' || !ownerAccess.permissions.canPublish || !ownerAccess.permissions.canReview || !ownerAccess.permissions.canRollout || !ownerAccess.permissions.canRollback) throw new Error('owner permissions regressed');
  const headers = publisherHeaders;
  await expectStatus(await fetch(publishUrl, { method: 'POST', headers, body: JSON.stringify({ manifest, worldDocuments: [] }), signal: AbortSignal.timeout(10_000) }), 400, 'publishing rejects missing world files');
  await expectStatus(await fetch(publishUrl, { method: 'POST', headers, body: JSON.stringify({ ...publication, assets: [] }), signal: AbortSignal.timeout(10_000) }), 400, 'publishing rejects missing asset binaries');
  const changedAssetBytes = Buffer.from('tampered-content-asset');
  await expectStatus(await fetch(publishUrl, {
    method: 'POST', headers,
    body: JSON.stringify({ ...publication, assets: [{ id: 'marker', contentBase64: changedAssetBytes.toString('base64') }] }),
    signal: AbortSignal.timeout(10_000),
  }), 400, 'publishing rejects an asset with a mismatched hash');
  const tamperedBytes = Buffer.from(JSON.stringify({ schemaVersion: 1, worldId: 'cpu', workload: 'game-1080p', component: 'cpu', faultAmount: 49, expected: 'CPU', scanRoute: ['cpu'] }));
  await expectStatus(await fetch(publishUrl, {
    method: 'POST', headers,
    body: JSON.stringify({ ...publication, worldDocuments: [{ id: 'cpu', contentBase64: tamperedBytes.toString('base64') }] }),
    signal: AbortSignal.timeout(10_000),
  }), 400, 'publishing rejects a world file with a mismatched hash');
  const invalidBytes = Buffer.from(JSON.stringify({ schemaVersion: 1, worldId: 'cpu', workload: 'game-1080p', component: 'cpu', faultAmount: 101, expected: 'CPU', scanRoute: ['cpu'] }));
  const invalidManifest = {
    ...manifest,
    worlds: manifest.worlds.map((world) => ({ ...world, sha256: createHash('sha256').update(invalidBytes).digest('hex') })),
  };
  await expectStatus(await fetch(publishUrl, {
    method: 'POST', headers,
    body: JSON.stringify({
      manifest: invalidManifest,
      worldDocuments: [{ id: 'cpu', contentBase64: invalidBytes.toString('base64') }],
    }),
    signal: AbortSignal.timeout(10_000),
  }), 400, 'publishing rejects out-of-range simulation rules');
  const first = await expectStatus(await fetch(publishUrl, { method: 'POST', headers, body: JSON.stringify(publication), signal: AbortSignal.timeout(10_000) }), 200, 'publish validated content version');
  if (first.contentVersion !== version || first.status !== 'in_review' || !first.submittedForReview) throw new Error('new content was not held for independent review');
  const repeat = await expectStatus(await fetch(publishUrl, { method: 'POST', headers, body: JSON.stringify(publication), signal: AbortSignal.timeout(10_000) }), 200, 'same publication is idempotent');
  if (!repeat.alreadySubmitted || repeat.status !== 'in_review') throw new Error('identical content submission was not idempotent');
  const adminReleases = await expectStatus(await fetch(adminReleasesUrl, { headers: { authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(10_000) }), 200, 'authorized release history');
  if (!adminReleases.releases.some((release) => release.content_version === version && release.status === 'in_review' && release.rollout_percent === 0)) throw new Error('release history omitted the pending review state');
  const reviewUrl = apiUrl + '/api/admin/content/review';
  const rolloutUrl = apiUrl + '/api/admin/content/rollout';
  const selfReviewManifest = { ...manifest, contentVersion: selfReviewVersion, releaseNotes: 'temporary self-review guard fixture' };
  await expectStatus(await fetch(publishUrl, { method: 'POST', headers: ownerHeaders, body: JSON.stringify({ ...publication, manifest: selfReviewManifest }), signal: AbortSignal.timeout(10_000) }), 200, 'owner submits a separate self-review guard fixture');
  await expectStatus(await fetch(reviewUrl, { method: 'POST', headers: ownerHeaders, body: JSON.stringify({ contentVersion: selfReviewVersion, decision: 'approve' }), signal: AbortSignal.timeout(10_000) }), 403, 'submitter cannot self-approve with owner credentials');
  await expectStatus(await fetch(reviewUrl, { method: 'POST', headers: reviewerHeaders, body: JSON.stringify({ contentVersion: selfReviewVersion, decision: 'reject', note: 'E2E rejection fixture' }), signal: AbortSignal.timeout(10_000) }), 200, 'independent reviewer can reject with an auditable note');
  await expectStatus(await fetch(reviewUrl, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ contentVersion: version, decision: 'approve' }), signal: AbortSignal.timeout(10_000) }), 401, 'review requires admin secret');
  await expectStatus(await fetch(reviewUrl, { method: 'POST', headers: publisherHeaders, body: JSON.stringify({ contentVersion: version, decision: 'approve' }), signal: AbortSignal.timeout(10_000) }), 403, 'publisher cannot review their own submission');
  await expectStatus(await fetch(reviewUrl, { method: 'POST', headers: rollbackHeaders, body: JSON.stringify({ contentVersion: version, decision: 'approve' }), signal: AbortSignal.timeout(10_000) }), 403, 'release manager cannot review content');
  const stableDuringReview = await fetch(apiUrl + '/api/content/latest', { signal: AbortSignal.timeout(10_000) });
  const stableDuringReviewPayload = await stableDuringReview.json();
  if (!stableDuringReview.ok || (stableDuringReviewPayload.release?.content_version ?? null) !== (previousPublished || null) || stableDuringReview.headers.get('cache-control') !== 'private, no-store' || stableDuringReview.headers.get('vary') !== 'Cookie') throw new Error('unreviewed content replaced or leaked through the stable release response');
  await expectStatus(await fetch(apiUrl + '/api/content/' + version + '/worlds/cpu', { signal: AbortSignal.timeout(10_000) }), 404, 'unreviewed world data is not public');
  const approved = await expectStatus(await fetch(reviewUrl, { method: 'POST', headers: reviewerHeaders, body: JSON.stringify({ contentVersion: version, decision: 'approve', note: 'E2E reviewer approval' }), signal: AbortSignal.timeout(10_000) }), 200, 'independent reviewer approves the package');
  if (approved.status !== 'approved') throw new Error('review did not move content to approved state');
  await expectStatus(await fetch(reviewUrl, { method: 'POST', headers: reviewerHeaders, body: JSON.stringify({ contentVersion: version, decision: 'approve' }), signal: AbortSignal.timeout(10_000) }), 409, 'review decision cannot be repeated');
  await expectStatus(await fetch(rolloutUrl, { method: 'POST', headers: reviewerHeaders, body: JSON.stringify({ contentVersion: version, rolloutPercent: 10 }), signal: AbortSignal.timeout(10_000) }), 403, 'reviewer cannot change rollout');
  const gray = await expectStatus(await fetch(rolloutUrl, { method: 'POST', headers: rollbackHeaders, body: JSON.stringify({ contentVersion: version, rolloutPercent: 10 }), signal: AbortSignal.timeout(10_000) }), 200, 'release manager starts a ten-percent gray release');
  if (gray.status !== 'gray' || gray.rolloutPercent !== 10) throw new Error('gray release did not persist its selected percentage');

  const rolloutEmail = 'pcw-e2e-rollout-' + rolloutUserId.replaceAll('-', '') + '@example.test';
  const controlEmail = 'pcw-e2e-control-' + controlUserId.replaceAll('-', '') + '@example.test';
  const testUsersSql = [
    'BEGIN;',
    `INSERT INTO users (id, email, password_hash, email_verified_at) VALUES ('${rolloutUserId}', '${rolloutEmail}', 'e2e-placeholder', now()), ('${controlUserId}', '${controlEmail}', 'e2e-placeholder', now());`,
    `INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ('${createHash('sha256').update(rolloutSessionToken).digest('hex')}', '${rolloutUserId}', now() + interval '1 hour'), ('${createHash('sha256').update(controlSessionToken).digest('hex')}', '${controlUserId}', now() + interval '1 hour');`,
    'COMMIT;',
  ].join(' ');
  compose(['exec', '-T', 'db', 'psql', '-U', 'pcworld', '-d', 'pcworld', '-c', testUsersSql]);
  const cohortCookie = { cookie: 'pcw_session=' + rolloutSessionToken };
  const controlCookie = { cookie: 'pcw_session=' + controlSessionToken };
  const latestCohort = await fetch(apiUrl + '/api/content/latest', { headers: cohortCookie, signal: AbortSignal.timeout(10_000) });
  const latestCohortPayload = await latestCohort.json();
  if (!latestCohort.ok || latestCohortPayload.release?.content_version !== version) throw new Error('eligible account did not receive the gray release');
  const latestControl = await fetch(apiUrl + '/api/content/latest', { headers: controlCookie, signal: AbortSignal.timeout(10_000) });
  const latestControlPayload = await latestControl.json();
  if (!latestControl.ok || (latestControlPayload.release?.content_version ?? null) !== (previousPublished || null)) throw new Error('account outside the gray cohort received the candidate');
  const anonymousLatest = await fetch(apiUrl + '/api/content/latest', { signal: AbortSignal.timeout(10_000) });
  const anonymousLatestPayload = await anonymousLatest.json();
  if (!anonymousLatest.ok || (anonymousLatestPayload.release?.content_version ?? null) !== (previousPublished || null)) throw new Error('anonymous player did not remain on the stable release');
  checks.push({ step: 'stable user-hash cohort selects the gray release for only eligible accounts', status: 'passed' });
  const cohortWorld = await fetch(apiUrl + '/api/content/' + version + '/worlds/cpu', { headers: cohortCookie, signal: AbortSignal.timeout(10_000) });
  if (!cohortWorld.ok) throw new Error('gray cohort could not fetch its versioned world');
  const cohortClinic = await fetch(apiUrl + '/api/content/' + version + '/worlds/' + clinicWorldId, { headers: cohortCookie, signal: AbortSignal.timeout(10_000) });
  const cohortClinicPayload = await cohortClinic.json();
  const validatedClinic = clinicCaseWorldDocumentSchema.safeParse(cohortClinicPayload.document);
  if (!cohortClinic.ok || cohortClinicPayload.contentHash !== manifest.worlds[1].sha256 || !validatedClinic.success || validatedClinic.data.gameCase.id !== clinicCase.id) {
    throw new Error('gray cohort clinic document did not pass its content hash and typed schema checks');
  }
  checks.push({ step: 'gray cohort receives a versioned, schema-validated clinic case', status: cohortClinic.status });
  await expectStatus(await fetch(apiUrl + '/api/content/' + version + '/worlds/cpu', { headers: controlCookie, signal: AbortSignal.timeout(10_000) }), 404, 'world endpoint hides gray content from outside accounts');
  await expectStatus(await fetch(apiUrl + '/api/content/' + version + '/worlds/cpu', { signal: AbortSignal.timeout(10_000) }), 404, 'world endpoint hides gray content from anonymous users');
  await expectStatus(await fetch(apiUrl + '/api/content/' + version + '/worlds/' + clinicWorldId, { headers: controlCookie, signal: AbortSignal.timeout(10_000) }), 404, 'clinic endpoint hides gray content from outside accounts');
  await expectStatus(await fetch(apiUrl + '/api/content/' + version + '/worlds/' + clinicWorldId, { signal: AbortSignal.timeout(10_000) }), 404, 'clinic endpoint hides gray content from anonymous users');
  const cohortAsset = await fetch(apiUrl + '/api/content/' + version + '/assets/marker', { headers: cohortCookie, signal: AbortSignal.timeout(10_000) });
  if (!cohortAsset.ok || !Buffer.from(await cohortAsset.arrayBuffer()).equals(assetBytes) || cohortAsset.headers.get('cache-control') !== 'private, no-store' || cohortAsset.headers.get('vary') !== 'Cookie') throw new Error('cohort asset delivery was not private and byte-correct');
  await expectStatus(await fetch(apiUrl + '/api/content/' + version + '/assets/marker', { headers: controlCookie, signal: AbortSignal.timeout(10_000) }), 404, 'asset endpoint hides gray content from outside accounts');

  const paused = await expectStatus(await fetch(rolloutUrl, { method: 'POST', headers: rollbackHeaders, body: JSON.stringify({ contentVersion: version, rolloutPercent: 0 }), signal: AbortSignal.timeout(10_000) }), 200, 'release manager can pause a gray release');
  if (paused.status !== 'approved' || paused.rolloutPercent !== 0) throw new Error('gray release did not return to approved state when paused');
  const afterPause = await fetch(apiUrl + '/api/content/latest', { headers: cohortCookie, signal: AbortSignal.timeout(10_000) });
  const afterPausePayload = await afterPause.json();
  if ((afterPausePayload.release?.content_version ?? null) !== (previousPublished || null)) throw new Error('paused cohort continued receiving the candidate');
  await expectStatus(await fetch(apiUrl + '/api/content/' + version + '/worlds/cpu', { headers: cohortCookie, signal: AbortSignal.timeout(10_000) }), 404, 'paused candidate documents are no longer available');
  await expectStatus(await fetch(rolloutUrl, { method: 'POST', headers: rollbackHeaders, body: JSON.stringify({ contentVersion: version, rolloutPercent: 10 }), signal: AbortSignal.timeout(10_000) }), 200, 'release manager can resume a paused gray release');

  const fullRollout = await expectStatus(await fetch(rolloutUrl, { method: 'POST', headers: rollbackHeaders, body: JSON.stringify({ contentVersion: version, rolloutPercent: 100 }), signal: AbortSignal.timeout(10_000) }), 200, 'release manager promotes the reviewed version to all players');
  if (fullRollout.status !== 'published' || fullRollout.rolloutPercent !== 100) throw new Error('full rollout did not promote the candidate');
  const rollbackManifest = { ...manifest, contentVersion: rollbackVersion, releaseNotes: 'temporary rollback target' };
  const rollbackPublication = { ...publication, manifest: rollbackManifest };
  await expectStatus(await fetch(publishUrl, { method: 'POST', headers, body: JSON.stringify(rollbackPublication), signal: AbortSignal.timeout(10_000) }), 200, 'submit second immutable release');
  await expectStatus(await fetch(reviewUrl, { method: 'POST', headers: reviewerHeaders, body: JSON.stringify({ contentVersion: rollbackVersion, decision: 'approve' }), signal: AbortSignal.timeout(10_000) }), 200, 'reviewer approves rollback fixture');
  await expectStatus(await fetch(rolloutUrl, { method: 'POST', headers: rollbackHeaders, body: JSON.stringify({ contentVersion: rollbackVersion, rolloutPercent: 100 }), signal: AbortSignal.timeout(10_000) }), 200, 'second reviewed release becomes stable');
  const rollbackUrl = apiUrl + '/api/admin/content/rollback';
  await expectStatus(await fetch(rollbackUrl, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ contentVersion: version }), signal: AbortSignal.timeout(10_000) }), 401, 'rollback requires admin secret');
  await expectStatus(await fetch(rollbackUrl, { method: 'POST', headers: publisherHeaders, body: JSON.stringify({ contentVersion: version }), signal: AbortSignal.timeout(10_000) }), 403, 'publisher cannot roll back a release');
  const rollbackAccess = await expectStatus(await fetch(adminReleasesUrl, { headers: rollbackHeaders, signal: AbortSignal.timeout(10_000) }), 200, 'rollback manager can inspect release history');
  if (rollbackAccess.permissions?.role !== 'release_manager' || rollbackAccess.permissions.canPublish || !rollbackAccess.permissions.canRollback) throw new Error('rollback manager received unexpected permissions');
  await expectStatus(await fetch(rollbackUrl, { method: 'POST', headers: rollbackHeaders, body: JSON.stringify({ contentVersion: version + '-missing' }), signal: AbortSignal.timeout(10_000) }), 404, 'rollback rejects an unknown release');
  const rolledBack = await expectStatus(await fetch(rollbackUrl, { method: 'POST', headers: rollbackHeaders, body: JSON.stringify({ contentVersion: version }), signal: AbortSignal.timeout(10_000) }), 200, 'rollback manager restores a previously validated release');
  if (!rolledBack.rolledBack || rolledBack.contentVersion !== version || rolledBack.previousContentVersion !== rollbackVersion) throw new Error('rollback did not atomically restore the requested content version');
  const retiredWorld = await fetch(apiUrl + '/api/content/' + rollbackVersion + '/worlds/cpu', { signal: AbortSignal.timeout(10_000) });
  if (!retiredWorld.ok) throw new Error('retired release must remain available for pinned match content');
  checks.push({ step: 'retired release remains available for pinned matches', status: retiredWorld.status });
  const retiredAsset = await fetch(apiUrl + '/api/content/' + rollbackVersion + '/assets/marker', { signal: AbortSignal.timeout(10_000) });
  if (!retiredAsset.ok || !Buffer.from(await retiredAsset.arrayBuffer()).equals(assetBytes)) throw new Error('retired release asset must remain available for pinned clients');
  checks.push({ step: 'retired release asset remains available after rollback', status: retiredAsset.status });
  const auditVersions = "'" + version + "','" + rollbackVersion + "','" + selfReviewVersion + "'";
  const auditSummary = compose(['exec', '-T', 'db', 'psql', '-U', 'pcworld', '-d', 'pcworld', '-Atc', "SELECT count(*) FILTER (WHERE action = 'content_submitted') || ':' || count(*) FILTER (WHERE action = 'content_approved') || ':' || count(*) FILTER (WHERE action = 'content_rejected') || ':' || count(*) FILTER (WHERE action = 'content_rollout') || ':' || count(*) FILTER (WHERE action = 'content_rollout_paused') || ':' || count(*) FILTER (WHERE action = 'content_published') || ':' || count(*) FILTER (WHERE action = 'content_rollback') || ':' || count(*) FILTER (WHERE actor_role = 'content_publisher' AND action = 'content_submitted') || ':' || count(*) FILTER (WHERE actor_role = 'owner' AND action = 'content_submitted') || ':' || count(*) FILTER (WHERE actor_role = 'content_reviewer' AND action = 'content_approved') || ':' || count(*) FILTER (WHERE actor_role = 'content_reviewer' AND action = 'content_rejected') || ':' || count(*) FILTER (WHERE actor_role = 'release_manager' AND action IN ('content_rollout', 'content_published')) || ':' || count(*) FILTER (WHERE actor_role = 'release_manager' AND action = 'content_rollback') || ':' || count(*) FILTER (WHERE actor_key_id IS NOT NULL) FROM admin_audit_events WHERE target_content_version IN (" + auditVersions + ")"]).trim();
  if (auditSummary !== '3:2:1:2:1:2:1:2:1:2:1:4:1:12') throw new Error('review, rollout, publication and rollback audit did not preserve scoped actor roles and key fingerprints; received ' + auditSummary);
  checks.push({ step: 'review, rollout, publication and rollback actions are audited', status: auditSummary });
  const latestResponse = await fetch(apiUrl + '/api/content/latest', { signal: AbortSignal.timeout(10_000) });
  const latestPayload = await latestResponse.json();
  if (!latestResponse.ok || latestPayload.release?.content_version !== version) throw new Error('published content was not returned by latest release endpoint after rollback');
  checks.push({ step: 'latest release exposes published manifest', status: latestResponse.status });
  const worldResponse = await fetch(apiUrl + '/api/content/' + version + '/worlds/cpu', { signal: AbortSignal.timeout(10_000) });
  const worldPayload = await worldResponse.json();
  if (!worldResponse.ok || worldPayload.document?.worldId !== 'cpu' || worldPayload.contentHash !== manifest.worlds[0].sha256) {
    throw new Error('published versioned world document did not round-trip with its hash');
  }
  checks.push({ step: 'versioned world document is available to the game client', status: worldResponse.status });
  const clinicResponse = await fetch(apiUrl + '/api/content/' + version + '/worlds/' + clinicWorldId, { signal: AbortSignal.timeout(10_000) });
  const clinicPayload = await clinicResponse.json();
  const publishedClinic = clinicCaseWorldDocumentSchema.safeParse(clinicPayload.document);
  if (!clinicResponse.ok || clinicPayload.contentHash !== manifest.worlds[1].sha256 || !publishedClinic.success || publishedClinic.data.gameCase.id !== clinicCase.id) {
    throw new Error('published clinic case did not round-trip with its content hash and schema');
  }
  checks.push({ step: 'published clinic case is available as typed runtime content', status: clinicResponse.status });
  const builderResponse = await fetch(apiUrl + '/api/content/' + version + '/worlds/' + builderWorldId, { signal: AbortSignal.timeout(10_000) });
  const builderPayload = await builderResponse.json();
  const publishedBuilder = buildChallengeWorldDocumentSchema.safeParse(builderPayload.document);
  if (!builderResponse.ok || builderPayload.contentHash !== manifest.worlds[2].sha256 || !publishedBuilder.success || publishedBuilder.data.challenge.id !== builderChallenge.id) {
    throw new Error('published builder challenge did not round-trip with its content hash and strict schema');
  }
  checks.push({ step: 'published builder challenge is available as typed runtime content', status: builderResponse.status });
  const assetResponse = await fetch(apiUrl + '/api/content/' + version + '/assets/marker', { signal: AbortSignal.timeout(10_000) });
  const servedAsset = Buffer.from(await assetResponse.arrayBuffer());
  if (!assetResponse.ok || !servedAsset.equals(assetBytes) || assetResponse.headers.get('etag') !== '"' + manifest.assets[0].sha256 + '"' || assetResponse.headers.get('content-type') !== 'application/octet-stream') {
    throw new Error('published versioned asset did not round-trip with its hash and safe content type');
  }
  checks.push({ step: 'versioned asset is served byte-for-byte with immutable hash metadata', status: assetResponse.status });
  const cachedAsset = await fetch(apiUrl + '/api/content/' + version + '/assets/marker', { headers: { 'if-none-match': assetResponse.headers.get('etag') ?? '' }, signal: AbortSignal.timeout(10_000) });
  await expectStatus(cachedAsset, 304, 'versioned asset supports immutable ETag caching');
  await expectStatus(await fetch(apiUrl + '/api/content/' + version + '/worlds/missing', { signal: AbortSignal.timeout(10_000) }), 404, 'unknown world content is not exposed');
  await expectStatus(await fetch(apiUrl + '/api/content/' + version + '/assets/missing', { signal: AbortSignal.timeout(10_000) }), 404, 'unknown versioned asset is not exposed');
  const changed = { ...manifest, releaseNotes: 'conflicting reuse of an immutable version' };
  await expectStatus(await fetch(publishUrl, { method: 'POST', headers, body: JSON.stringify({ ...publication, manifest: changed }), signal: AbortSignal.timeout(10_000) }), 409, 'immutable version rejects different content');
} finally {
  try {
    const auditCleanupSql = "DELETE FROM admin_audit_events WHERE target_content_version IN ('" + version + "','" + rollbackVersion + "','" + selfReviewVersion + "') OR previous_content_version IN ('" + version + "','" + rollbackVersion + "','" + selfReviewVersion + "')";
    compose(['exec', '-T', 'db', 'psql', '-U', 'pcworld', '-d', 'pcworld', '-c', auditCleanupSql]);
    const cleanupReleasesSql = `UPDATE content_releases SET status = 'approved', rollout_percent = 0 WHERE status = 'gray'; DELETE FROM content_releases WHERE content_version IN ('${version}','${rollbackVersion}','${selfReviewVersion}');`;
    compose(['exec', '-T', 'db', 'psql', '-U', 'pcworld', '-d', 'pcworld', '-c', cleanupReleasesSql]);
    if (previousPublished) compose(['exec', '-T', 'db', 'psql', '-U', 'pcworld', '-d', 'pcworld', '-c', `UPDATE content_releases SET status = 'published', rollout_percent = 100 WHERE content_version = '${previousPublished}';`]);
    if (previousGrayVersion) compose(['exec', '-T', 'db', 'psql', '-U', 'pcworld', '-d', 'pcworld', '-c', `UPDATE content_releases SET status = 'gray', rollout_percent = ${previousGrayPercent} WHERE content_version = '${previousGrayVersion}';`]);
    compose(['exec', '-T', 'db', 'psql', '-U', 'pcworld', '-d', 'pcworld', '-c', `DELETE FROM users WHERE id IN ('${rolloutUserId}','${controlUserId}');`]);
  } catch { /* Keep the primary validation failure visible; the temporary version is identifiable by its e2e-content prefix. */ }
  const restoredEnvironment = { ...process.env };
  for (const name of roleEnvironmentNames) {
    if (priorRoleEnvironment[name] === undefined) delete restoredEnvironment[name];
    else restoredEnvironment[name] = priorRoleEnvironment[name];
  }
  compose(['up', '-d', '--force-recreate', 'api'], restoredEnvironment);
  await rm(tempRoot, { recursive: true, force: true });
}

console.log(JSON.stringify({ checks }, null, 2));
