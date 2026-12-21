import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';

export async function verifyPublishedRuntime({ apiOrigin, webOrigin, command, evaluate, waitFor, publisherToken, reviewerToken, releaseManagerToken }) {
  const root = path.resolve('content/campaign-1.5.97');
  const original = JSON.parse(await readFile(path.join(root, 'manifest.json'), 'utf8'));
  const source = new Map();
  for (const world of original.worlds) source.set(world.id, await readFile(path.join(root, world.contentFile)));
  const suffix = randomUUID().slice(0, 8);
  const versions = ['runtime-a-' + suffix, 'runtime-b-' + suffix];
  const digest = bytes => createHash('sha256').update(bytes).digest('hex');
  async function post(endpoint, token, body) {
    const response = await fetch(apiOrigin + '/api/admin/content/' + endpoint, {
      method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(body), signal: AbortSignal.timeout(60_000),
    });
    const result = await response.json();
    assert.equal(response.ok, true, endpoint + ' failed: ' + JSON.stringify(result).slice(0, 1500));
    return result;
  }
  async function publish(version, label, rolloutPercent = 100) {
    const manifest = structuredClone(original);
    manifest.contentVersion = version;
    manifest.releaseNotes = '隔离运行时验收 ' + label;
    manifest.worlds.find(world => world.id === 'cpu').title = 'CPU 发布版本 ' + label;
    const clinic = manifest.worlds.find(world => world.id === 'pc-014');
    const documents = new Map(source);
    const doc = JSON.parse(documents.get(clinic.id).toString('utf8'));
    doc.gameCase.name = '门诊发布版本 ' + label;
    const bytes = Buffer.from(JSON.stringify(doc));
    documents.set(clinic.id, bytes);
    clinic.sha256 = digest(bytes);
    // Give boot scenarios a different answer key in B so historical replay
    // must use the saved scenario after a rollback.
    for (const world of manifest.worlds.filter(world => world.type === 'boot-escape')) {
      const document = JSON.parse(documents.get(world.id).toString('utf8'));
      document.scenario.title = '启动版本 ' + label;
      if (label === 'B') {
        const step = document.scenario.steps[0];
        step.correctOptionId = step.options.find(option => option.id !== step.correctOptionId).id;
        step.explanation = '隔离版本 B 的答案说明';
      }
      world.title = document.scenario.title;
      const updated = Buffer.from(JSON.stringify(document));
      documents.set(world.id, updated);
      world.sha256 = digest(updated);
    }
    // Give each ranked snapshot distinct content in A and B.
    for (const world of manifest.worlds.filter(world => world.type === 'arena' || world.id === 'build-1080p-001' || world.id === 'hardware-defense')) {
      const document = JSON.parse(documents.get(world.id).toString('utf8'));
      if (world.type === 'arena') document.scenario.title = '竞技版本 ' + label;
      if (world.type === 'builder') document.challenge.title = '装机版本 ' + label;
      if (world.type === 'tower-defense') document.challenge.title = '防线版本 ' + label;
      world.title = world.type === 'arena' ? '竞技版本 ' + label : world.type === 'builder' ? '装机版本 ' + label : '防线版本 ' + label;
      const updated = Buffer.from(JSON.stringify(document));
      documents.set(world.id, updated);
      world.sha256 = digest(updated);
    }
    await post('publish', publisherToken, { manifest, worldDocuments: manifest.worlds.map(world => ({
      id: world.id, contentBase64: documents.get(world.id).toString('base64'),
    })), assets: [] });
    await post('review', reviewerToken, { contentVersion: version, decision: 'approve', note: '隔离验收' });
    await post('rollout', releaseManagerToken, { contentVersion: version, rolloutPercent });
  }
  const ids = Object.fromEntries(['adventure', 'arena', 'boot-escape', 'builder', 'tower-defense'].map(type =>
    [type, original.worlds.filter(world => world.type === type).map(world => world.id)]));
  async function inspect(version, label, historicalVersion) {
    const expression = `(async () => {
      const release = await import('/src/storage/content-release.ts');
      const arena = await import('/src/game/precision-challenge.ts');
      const boot = await import('/src/simulation/boot-escape.ts');
      const defense = await import('/apps/api/tower-defense-content.mjs');
      const ids = ${JSON.stringify(ids)};
      await release.refreshClinicReleaseIndex();
      const clinic = await release.fetchLatestClinicCaseWithVersion('PC-014');
      const adventure = await release.fetchLatestAdventureMissions(ids.adventure.map(id => id === 'operating-system' ? 'operatingSystem' : id));
      const builder = await release.fetchLatestBuildChallenges(ids.builder);
      const arenaCatalog = await release.fetchLatestModeCatalog('arena', ids.arena, arena.parsePrecisionScenarioDocument);
      const bootCatalog = await release.fetchLatestModeCatalog('boot-escape', ids['boot-escape'], (doc, id) => boot.parsePlayableBootScenario(doc, id.slice(5)));
      const defenseCatalog = await release.fetchLatestModeCatalog('tower-defense', ids['tower-defense'], doc => {
        const parsed = defense.towerDefenseWorldDocumentSchema.safeParse(doc);
        return parsed.success ? parsed.data.challenge : null;
      });
      const historical = ${JSON.stringify(historicalVersion ?? '')} ? await release.fetchClinicCaseAtVersion('PC-014', ${JSON.stringify(historicalVersion ?? '')}) : null;
      return { clinic: clinic && { version: clinic.contentVersion, name: clinic.gameCase.name },
        adventure: adventure && { version: adventure.contentVersion, cpu: adventure.missions.cpu?.name, count: Object.keys(adventure.missions).length },
        builder: builder && { version: builder.contentVersion, count: builder.challenges.length },
        arena: arenaCatalog && { version: arenaCatalog.contentVersion, count: arenaCatalog.entries.length },
        boot: bootCatalog && { version: bootCatalog.contentVersion, count: bootCatalog.entries.length },
        defense: defenseCatalog && { version: defenseCatalog.contentVersion, count: defenseCatalog.entries.length },
        historical: historical && { version: historical.contentVersion, name: historical.gameCase.name } };
    })()`;
    const result = await evaluate(command, expression, 'published runtime ' + label);
    assert.deepEqual(result.clinic, { version, name: '门诊发布版本 ' + label });
    assert.equal(result.adventure?.cpu, 'CPU 发布版本 ' + label);
    assert.equal(result.adventure?.version, version);
    assert.equal(result.adventure?.count, ids.adventure.length);
    assert.ok(result.builder?.version?.startsWith(version + '-hw'));
    assert.match(result.builder.version.slice(version.length), /^-hw[0-9]+$/);
    assert.equal(result.builder.count, ids.builder.length, 'builder count');
    for (const [key, type] of [['arena','arena'], ['boot','boot-escape'], ['defense','tower-defense']]) {
      assert.equal(result[key]?.version, version, key + ' version');
      assert.equal(result[key]?.count, ids[type].length, key + ' count');
    }
    if (historicalVersion) assert.deepEqual(result.historical, { version: historicalVersion, name: '门诊发布版本 A' });
    return result;
  }
  // Check the unmodified package before introducing the synthetic A/B snapshots.
  const version = original.contentVersion;
  assert.equal(original.assets.length, 0, 'add asset publication before testing future campaigns with files');
  const submitted = await post('publish', publisherToken, { manifest: original, assets: [],
    worldDocuments: original.worlds.map(world => ({ id: world.id, contentBase64: source.get(world.id).toString('base64') })) });
  assert.equal(submitted.status, 'in_review');
  assert.equal((await post('review', reviewerToken, { contentVersion: version, decision: 'approve', note: '隔离测试库 · 原始包回读' })).status, 'approved');
  assert.equal((await post('rollout', releaseManagerToken, { contentVersion: version, rolloutPercent: 100 })).status, 'published');
  const latest = await fetch(apiOrigin + '/api/content/latest', { signal: AbortSignal.timeout(10000) });
  assert.equal((await latest.json()).release.content_version, version);
  const counts = {};
  for (const world of original.worlds) {
    const response = await fetch(apiOrigin + '/api/content/' + version + '/worlds/' + world.id, { signal: AbortSignal.timeout(10000) });
    assert.equal(response.status, 200, world.id);
    const payload = await response.json();
    assert.equal(payload.contentVersion, version);
    assert.equal(payload.worldId, world.id);
    assert.equal(payload.contentHash, world.sha256);
    assert.equal(digest(source.get(world.id)), world.sha256);
    assert.deepEqual(payload.document, JSON.parse(source.get(world.id).toString('utf8')), world.id);
    counts[world.type] = (counts[world.type] ?? 0) + 1;
  }
  assert.ok(source.has('pc-164') && counts.clinic === 73);
  console.log(JSON.stringify({ version, checked: original.worlds.length, counts }));
  await publish(versions[0], 'A');
  await command('Page.navigate', { url: webOrigin + '/' });
  await waitFor(command, "document.querySelector('.adventure-map-objective h2')?.textContent.trim()", value => value === 'CPU 发布版本 A', 'published A on adventure map', 45_000);
  const a = await inspect(versions[0], 'A');
  const captureScreenshots = !process.argv.includes('--no-screenshots');
  const evidence = path.resolve('docs/evidence/2026-12-15', captureScreenshots ? 'content-runtime-versions' : 'content-runtime-versions-gate');
  await mkdir(evidence, { recursive: true });
  async function screenshot(name) {
    if (!captureScreenshots) return;
    const image = await command('Page.captureScreenshot', { format: 'png', fromSurface: true });
    await writeFile(path.join(evidence, name), Buffer.from(image.data, 'base64'));
  }
  await screenshot('published-a-map.png');
  async function registerPlayer(label) {
    const response = await fetch(apiOrigin + '/api/auth/register', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: label + '-' + suffix + '@example.test', password: 'Isolated-test-password-42!', nickname: '灰度' + label }),
    });
    const data = await response.json();
    assert.equal(response.status, 201, 'isolated player registration');
    const cookie = response.headers.getSetCookie().join(';').match(/(?:^|;\s*)pcw_session=([^;]+)/)?.[1];
    assert.ok(cookie && data.user?.id, 'isolated player session');
    return { id: data.user.id, cookie };
  }
  const players = [await registerPlayer('alpha'), await registerPlayer('beta')];
  const bucket = (version, id) => createHash('sha256').update(version + ':' + id).digest().readUInt32BE(0) % 100;
  let candidate;
  for (let i = 0; i < 1000; i += 1) {
    const version = 'runtime-b-' + suffix + '-' + i;
    if ((bucket(version, players[0].id) < 50) !== (bucket(version, players[1].id) < 50)) { candidate = version; break; }
  }
  assert.ok(candidate, 'find distinct deterministic gray cohorts');
  versions[1] = candidate;
  const eligible = players.find(player => bucket(candidate, player.id) < 50);
  const control = players.find(player => bucket(candidate, player.id) >= 50);
  await publish(versions[1], 'B', 50);
  async function checkLatest(player, expected) {
    const response = await fetch(apiOrigin + '/api/content/latest', { headers: player ? { cookie: 'pcw_session=' + player.cookie } : {} });
    assert.equal((await response.json()).release?.content_version, expected, 'gray cohort selection');
  }
  await checkLatest(null, versions[0]);
  await checkLatest(eligible, versions[1]);
  await checkLatest(control, versions[0]);
  const denied = await fetch(apiOrigin + '/api/content/' + versions[1] + '/worlds/cpu', { headers: { cookie: 'pcw_session=' + control.cookie } });
  assert.equal(denied.status, 404, 'gray documents stay private to eligible accounts');
  async function selectPlayer(player) {
    const result = await command('Network.setCookie', { name: 'pcw_session', value: player.cookie, url: webOrigin, httpOnly: true, sameSite: 'Lax' });
    assert.equal(result.success, true);
    await command('Page.reload', { ignoreCache: true });
  }
  await selectPlayer(eligible);
  await waitFor(command, "document.querySelector('.adventure-map-objective h2')?.textContent.trim()", value => value === 'CPU 发布版本 B', 'eligible player sees gray B', 45_000);
  await screenshot('gray-eligible-map.png');
  await selectPlayer(control);
  await waitFor(command, "document.querySelector('.adventure-map-objective h2')?.textContent.trim()", value => value === 'CPU 发布版本 A', 'control player sees stable A', 45_000);
  await post('rollout', releaseManagerToken, { contentVersion: versions[1], rolloutPercent: 100 });
  await checkLatest(control, versions[1]);
  const b = await inspect(versions[1], 'B', versions[0]);
  await command('Page.reload', { ignoreCache: true });
  await waitFor(command, "document.querySelector('.adventure-map-objective h2')?.textContent.trim()", value => value === 'CPU 发布版本 B', 'published B on refreshed adventure map', 45_000);
  await screenshot('published-b-map.png');
  const bootHistory = await evaluate(command, `(async () => {
    const release = await import('/src/storage/content-release.ts');
    const boot = await import('/src/simulation/boot-escape.ts');
    const engine = await import('/src/simulation/engine.ts');
    const catalog = await release.fetchLatestModeCatalog('boot-escape', ${JSON.stringify(ids['boot-escape'])},
      (doc, id) => boot.parsePlayableBootScenario(doc, id.slice(5)));
    const scenario = catalog.entries[0];
    const source = engine.createComputerState(12345, 'game-1080p');
    const answer = step => ({ stepId: step.id, kind: 'answer', optionId: step.correctOptionId, correct: true });
    const run = boot.normalizeBootEscapeRun({
      id: 'historical-boot-run', rulesVersion: boot.BOOT_ESCAPE_RULES_VERSION,
      scenarioId: scenario.id, contentVersion: catalog.contentVersion, scenarioSnapshot: scenario,
      score: 100, wrongAnswers: 0, hintsUsed: 0, createdAt: 1700000000000, actions: scenario.steps.map(answer),
    });
    const checkpoint = boot.createBootEscapeCheckpoint({ scenario, contentVersion: catalog.contentVersion,
      sourceSeed: source.seed, sourceProfile: source.profile, sourceVariables: source.variables,
      runNumber: 1, actions: [answer(scenario.steps[0])] });
    return { run, checkpoint };
  })()`, 'capture published B boot history');
  assert.ok(bootHistory.run && bootHistory.checkpoint, 'B boot history must be valid before rollback');
  assert.equal(bootHistory.run.contentVersion, versions[1]);
  const { stdout } = await promisify(execFile)(process.execPath, ['--experimental-strip-types', 'scripts/e2e-ranked-release-pinning.mjs'], {
    cwd: process.cwd(), windowsHide: true, timeout: 120000,
    env: { ...process.env, PCWORLD_ISOLATED_RANKED: '1', PCWORLD_RANKED_TEST_API: apiOrigin,
      PCWORLD_RANKED_TEST_ORIGIN: webOrigin, PCWORLD_RANKED_TEST_COOKIE: 'pcw_session=' + control.cookie,
      PCWORLD_RANKED_TEST_RELEASE_TOKEN: releaseManagerToken, PCWORLD_RANKED_TEST_VERSION_A: versions[0],
      PCWORLD_RANKED_TEST_VERSION_B: versions[1] },
  });
  const ranked = JSON.parse(stdout.trim());
  assert.equal(ranked.status, 'passed');
  const restored = await inspect(versions[0], 'A', versions[0]);
  const bootRestored = await evaluate(command, `(async () => {
    const boot = await import('/src/simulation/boot-escape.ts');
    const fixture = ${JSON.stringify(bootHistory)};
    const run = boot.normalizeBootEscapeRun(fixture.run);
    const checkpoint = boot.restoreBootEscapeCheckpoint(fixture.checkpoint);
    const wrongScore = boot.normalizeBootEscapeRun({ ...fixture.run, score: 99 });
    const wrongAction = structuredClone(fixture.run);
    wrongAction.actions[0].correct = false;
    return { runVersion: run?.contentVersion, title: run?.scenarioSnapshot?.title,
      checkpointVersion: checkpoint?.contentVersion, stepIndex: checkpoint?.stepIndex,
      rejectsScore: wrongScore === null, rejectsAction: boot.normalizeBootEscapeRun(wrongAction) === null };
  })()`, 'restore B boot history after rollback');
  assert.deepEqual(bootRestored, { runVersion: versions[1], title: '启动版本 B',
    checkpointVersion: versions[1], stepIndex: 0, rejectsScore: true, rejectsAction: true });
  await command('Network.deleteCookies', { name: 'pcw_session', url: webOrigin });
  // A full catalog can issue more than 120 immutable document requests in a short session.
  for (let batch = 0; batch < 13; batch += 1) {
    const responses = await Promise.all(Array.from({ length: 10 }, () =>
      fetch(apiOrigin + '/api/content/' + versions[0] + '/worlds/cpu', { signal: AbortSignal.timeout(10_000) })));
    assert.ok(responses.every(response => response.ok), 'content reads must not exhaust the general API rate limit');
    await Promise.all(responses.map(response => response.arrayBuffer()));
  }
  await writeFile(path.join(evidence, 'report.json'), JSON.stringify({
    status: 'passed', recordedAt: new Date().toISOString(), sourceCampaign: original.contentVersion, exactPackageReadback: counts,
    versions, checks: ['four ranked modes remain verifiable after rollback', 'authenticated gray and control cohorts, protected documents and full rollout', '130 bounded content reads', 'six mode client loaders', 'adventure map renders A and B', 'clinic cache refresh and immutable historical retrieval', 'boot B run and checkpoint restore after rollback with tampering rejected', 'rollback restores A'],
    results: { a, b, restored, ranked, bootRestored }, screenshots: captureScreenshots,
    scope: 'isolated database and Edge; full rollout and rollback, no production deployment',
  }, null, 2) + '\n');
}
