import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer as createTcpServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';

const webOrigin = process.env.PCWORLD_BROWSER_TEST_WEB ?? 'http://127.0.0.1:5174';
const challengeId = 'BUILD-1080P-001';
const edgePath = [
  process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
  process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
].filter(Boolean).find(existsSync);
assert.ok(edgePath, 'Microsoft Edge is required for the isolated builder challenge.');
let edge;
let devtools;
let profile;
let cleanupError;
const browserErrors = [];
const checks = [];

async function reservePort() {
  const server = createTcpServer();
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not allocate an Edge debugging port.');
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  return address.port;
}

function connectDevTools(endpoint) {
  const socket = new WebSocket(endpoint);
  let nextId = 0;
  const pending = new Map();
  const ready = new Promise((resolve, reject) => { socket.once('open', resolve); socket.once('error', reject); });
  socket.on('message', (raw) => {
    const message = JSON.parse(raw.toString());
    if (message.method === 'Runtime.exceptionThrown') browserErrors.push(message.params.exceptionDetails?.exception?.description ?? message.params.exceptionDetails?.text ?? 'uncaught browser exception');
    if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') browserErrors.push(message.params.args?.map((item) => item.value ?? item.description ?? '').join(' '));
    if (!pending.has(message.id)) return;
    const item = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) item.reject(new Error(message.error.message));
    else item.resolve(message.result);
  });
  function command(method, params = {}) {
    const id = ++nextId;
    return new Promise((resolve, reject) => { pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params })); });
  }
  return { socket, ready, command };
}

async function evaluate(expression) {
  const response = await devtools.command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
  if (response.exceptionDetails) throw new Error(response.exceptionDetails.exception?.description ?? response.exceptionDetails.text);
  return response.result?.value;
}

async function waitFor(expression, predicate, label, timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs;
  let value;
  while (Date.now() < deadline) {
    value = await evaluate(expression);
    if (predicate(value)) return value;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  const tail = await evaluate("document.body?.innerText.slice(-1200) ?? ''").catch(() => '');
  throw new Error(label + ' timed out; state=' + JSON.stringify(value) + '; page=' + JSON.stringify(tail) + '; browserErrors=' + JSON.stringify(browserErrors.slice(-8)));
}

async function click(selector, label, text = '') {
  const expression = "(() => { const button = [...document.querySelectorAll(" + JSON.stringify(selector) + ")].find((item) => !item.disabled && (item.textContent.includes(" + JSON.stringify(text) + ") || (item.getAttribute('aria-label') || '').includes(" + JSON.stringify(text) + "))); if (!button) return false; button.click(); return true; })()";
  assert.equal(await evaluate(expression), true, 'button unavailable: ' + label);
}

async function selectValue(selector, value) {
  const expression = "(() => { const select = document.querySelector(" + JSON.stringify(selector) + "); if (!select || ![...select.options].some((option) => option.value === " + JSON.stringify(value) + ")) return false; select.value = " + JSON.stringify(value) + "; select.dispatchEvent(new Event('change', { bubbles: true })); return true; })()";
  return evaluate(expression);
}

async function fetchPublishedChallenge() {
  const latestResponse = await fetch(webOrigin + '/api/content/latest', { signal: AbortSignal.timeout(15_000), headers: { Accept: 'application/json' }, cache: 'no-store' });
  assert.equal(latestResponse.ok, true, 'published content API is required to derive the builder challenge');
  const latest = await latestResponse.json();
  const release = latest?.release;
  assert.ok(release && typeof release.content_version === 'string' && release.manifest_json?.contentVersion === release.content_version, 'latest builder manifest must be versioned');
  const worldId = challengeId.toLowerCase();
  const world = release.manifest_json.worlds.find((item) => item.type === 'builder' && item.id === worldId);
  assert.ok(world?.sha256, 'latest published manifest must contain the starter builder challenge');
  const response = await fetch(webOrigin + '/api/content/' + encodeURIComponent(release.content_version) + '/worlds/' + encodeURIComponent(worldId), { signal: AbortSignal.timeout(15_000), headers: { Accept: 'application/json' }, cache: 'no-store' });
  assert.equal(response.ok, true, 'published builder challenge document is unavailable');
  const payload = await response.json();
  assert.equal(payload.contentVersion, release.content_version);
  assert.equal(payload.worldId, worldId);
  assert.equal(payload.contentHash, world.sha256, 'published challenge hash must match its manifest');
  assert.equal(payload.document?.worldId, worldId);
  assert.equal(payload.document?.challenge?.id, challengeId);
  return { contentVersion: release.content_version, challenge: payload.document.challenge };
}

async function readProgress(project) {
  const expression = "(async () => { const db = await new Promise((resolve, reject) => { const request = indexedDB.open('pc-world'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); }); const progress = await new Promise((resolve, reject) => { const request = db.transaction('player-progress', 'readonly').objectStore('player-progress').get('local-player'); request.onsuccess = () => resolve(request.result ?? null); request.onerror = () => reject(request.error); }); db.close(); return progress ? (" + project + ") : null; })()";
  return evaluate(expression);
}

async function readSharedComputer() {
  return readProgress('progress.sharedComputer');
}

async function freshCampaignComputer() {
  return evaluate("(async () => { const { createEmptyProgress } = await import('/src/storage/local-progress.ts'); return createEmptyProgress('PC-014').sharedComputer; })()");
}

async function deriveAcceptableBuild(challenge) {
  const expression = "(async () => { " +
    "const challenge = " + JSON.stringify(challenge) + "; " +
    "const [hardware, rules] = await Promise.all([import('/src/content/hardware.ts'), import('/src/simulation/build-compatibility.ts')]); " +
    "const categories = hardware.getBuildCategories(challenge); " +
    "let selection = { ...hardware.defaultBuildSelection }; " +
    "const valueOf = (report) => (report.passed ? 1000000 : 0) - report.issues.length * 10000 + report.score; " +
    "for (let round = 0; round < categories.length + 2; round += 1) { " +
      "let changed = false; " +
      "for (const category of categories) { " +
        "let bestSelection = selection; " +
        "let bestReport = rules.evaluateBuild(selection, challenge, hardware.CURRENT_HARDWARE_CATALOG_VERSION); " +
        "let bestValue = valueOf(bestReport); " +
        "for (const part of hardware.getBuildParts(category.id)) { " +
          "const candidate = { ...selection, [category.id]: part.id }; " +
          "const report = rules.evaluateBuild(candidate, challenge, hardware.CURRENT_HARDWARE_CATALOG_VERSION); " +
          "const value = valueOf(report); " +
          "if (value > bestValue) { bestValue = value; bestSelection = candidate; bestReport = report; } " +
        "} " +
        "if (bestSelection !== selection) { selection = bestSelection; changed = true; } " +
      "} " +
      "const report = rules.evaluateBuild(selection, challenge, hardware.CURRENT_HARDWARE_CATALOG_VERSION); " +
      "if (report.passed) return { selection, passed: report.passed, score: report.score, performanceScore: report.performanceScore, stabilityScore: report.stabilityScore, efficiencyScore: report.efficiencyScore, issues: report.issues, contentVersion: hardware.CURRENT_HARDWARE_CATALOG_VERSION, categories: categories.map((category) => ({ id: category.id, label: category.label, selectedId: selection[category.id], options: hardware.getBuildParts(category.id).map((part) => ({ id: part.id, name: part.name })) })) }; " +
      "if (!changed) return { selection, passed: false, issues: report.issues, categories: categories.map((category) => ({ id: category.id, label: category.label, selectedId: selection[category.id] })) }; " +
    "} " +
    "const report = rules.evaluateBuild(selection, challenge, hardware.CURRENT_HARDWARE_CATALOG_VERSION); " +
    "return { selection, passed: report.passed, score: report.score, issues: report.issues, categories: categories.map((category) => ({ id: category.id, label: category.label, selectedId: selection[category.id] })) }; " +
  "})()";
  const result = await evaluate(expression);
  assert.equal(result?.passed, true, 'authoritative build rules must produce an acceptable UI selection: ' + JSON.stringify(result?.issues));
  assert.ok(result.categories.length > 0);
  assert.ok(result.contentVersion > 0);
  return result;
}

async function startEdge() {
  const port = await reservePort();
  profile = await mkdtemp(path.join(path.resolve(os.tmpdir()), 'pcw-builder-isolation-'));
  edge = spawn(edgePath, [
    '--headless=new', '--no-first-run', '--disable-extensions', '--disable-background-mode',
    '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader',
    '--disable-breakpad', '--disable-crash-reporter', '--disable-features=Crashpad',
    '--remote-debugging-port=' + port, '--user-data-dir=' + profile, 'about:blank',
  ], { windowsHide: true, stdio: 'ignore' });
  for (let attempt = 0; attempt < 300; attempt += 1) {
    if (edge.exitCode !== null) throw new Error('Isolated Edge exited before DevTools was ready.');
    try {
      const response = await fetch('http://127.0.0.1:' + port + '/json/list');
      if (response.ok) {
        const targets = await response.json();
        const target = targets.find((item) => item.type === 'page' && item.webSocketDebuggerUrl);
        if (target) {
          devtools = connectDevTools(target.webSocketDebuggerUrl.replace('localhost', '127.0.0.1'));
          await devtools.ready;
          await devtools.command('Runtime.enable');
          await devtools.command('Page.enable');
          return;
        }
      }
    } catch { /* Edge is starting. */ }
    await new Promise((resolve) => setTimeout(resolve, 60));
  }
  throw new Error('Isolated Edge DevTools endpoint did not become ready.');
}

async function waitGameShell() {
  await waitFor("Boolean(document.querySelector('nav.game-mode-nav button[aria-label=\"整机挑战\"]:not(:disabled)'))", Boolean, 'game shell and local profile load', 60_000);
}

async function openBuilder() {
  await click('nav.game-mode-nav button[aria-label="整机挑战"]', 'open the builder challenge');
  await waitFor("Boolean(document.querySelector('.builder-layout'))", Boolean, 'builder challenge UI opens', 30_000);
}

async function readSavedBuild() {
  return readProgress("({ sharedComputer: progress.sharedComputer, selection: progress.builderSelection, completedChallengeIds: progress.builderCompletedChallengeIds, builderCompleted: progress.builderCompleted, result: progress.builderResults['BUILD-1080P-001'] ?? null })");
}

try {
  const published = await fetchPublishedChallenge();
  const health = await fetch(webOrigin, { signal: AbortSignal.timeout(10_000) });
  assert.equal(health.ok, true, 'local game web is unavailable at ' + webOrigin);

  await startEdge();
  await devtools.command('Page.navigate', { url: webOrigin + '/' });
  await waitGameShell();
  const profile = await readProgress("({ schemaVersion: progress.schemaVersion, sharedComputer: progress.sharedComputer, builderSelection: progress.builderSelection, completedChallengeIds: progress.builderCompletedChallengeIds })");
  assert.equal(profile, null, 'the isolated Edge profile starts without any pre-existing save or fixture');
  const campaignComputerBefore = await freshCampaignComputer();
  assert.ok(campaignComputerBefore && typeof campaignComputerBefore === 'object', 'capture the app’s authoritative fresh-profile campaign computer before opening builder');

  const beforeOpen = await readSharedComputer();
  assert.equal(beforeOpen, null, 'no campaign save exists before opening builder in the isolated profile');
  assert.deepEqual(await freshCampaignComputer(), campaignComputerBefore, 'fresh campaign computer baseline is captured before opening builder');
  await openBuilder();
  const initialUi = await waitFor("({ id: document.querySelector('.builder-case-id span')?.textContent.trim(), version: document.querySelector('.builder-content-version')?.textContent.trim(), report: document.querySelector('.builder-report-heading')?.innerText.trim(), challengeCount: document.querySelectorAll('.builder-challenge-switch button').length })", (value) => value?.id === challengeId && value.version?.includes(published.contentVersion), 'published starter challenge and current rules open');
  assert.equal(initialUi.challengeCount, 8, 'the currently published builder catalog is present');
  assert.ok(initialUi.version.includes(published.contentVersion), 'builder UI is using the current published rules');
  assert.equal(await readSharedComputer(), null, 'opening the fixed build challenge does not create or change a campaign save');
  assert.deepEqual(await freshCampaignComputer(), campaignComputerBefore, 'opening the fixed build challenge leaves the app’s fresh campaign computer baseline unchanged');
  checks.push('Opened the unlocked starter build challenge from the UI with the current published content.');

  const candidate = await deriveAcceptableBuild(published.challenge);
  const expectedContentVersion = published.contentVersion + '-hw' + candidate.contentVersion;
  assert.ok(initialUi.version.includes(expectedContentVersion));
  const uiOptions = await evaluate("([...document.querySelectorAll('.builder-part-card')].map((card) => ({ label: card.querySelector('.builder-part-title')?.textContent.trim(), id: card.querySelector('select')?.id, selected: card.querySelector('select')?.value, options: [...card.querySelector('select')?.options ?? []].map((option) => ({ id: option.value, name: option.textContent.trim() })) })))");
  assert.equal(uiOptions.length, candidate.categories.length, 'visible component selectors match the authoritative challenge categories');
  for (const category of candidate.categories) {
    const partCard = uiOptions.find((item) => item.id === 'part-' + category.id);
    assert.ok(partCard, 'builder UI exposes published category ' + category.id);
    const expectedPart = category.options.find((part) => part.id === candidate.selection[category.id]);
    assert.ok(expectedPart, 'authoritative catalog provides selected component for ' + category.id);
    assert.ok(partCard.options.some((option) => option.id === expectedPart.id && option.name === expectedPart.name), 'UI option for ' + category.id + ' matches the authoritative hardware catalog');
  }

  for (const category of candidate.categories) {
    const nextPart = candidate.selection[category.id];
    const selector = '#part-' + category.id;
    const current = uiOptions.find((item) => item.id === selector.slice(1))?.selected;
    if (current !== nextPart) assert.equal(await selectValue(selector, nextPart), true, 'select rule-derived ' + category.label + ' component');
  }
  const acceptedUi = await waitFor("({ id: document.querySelector('.builder-case-id span')?.textContent.trim(), passed: document.querySelector('.builder-report-heading .report-pass-pill')?.textContent.trim(), score: document.querySelector('.builder-report-total strong')?.textContent.trim(), issues: document.querySelector('.issue-list')?.innerText ?? '', submit: document.querySelector('.builder-report-footer button.primary-button')?.textContent.trim(), disabled: document.querySelector('.builder-report-footer button.primary-button')?.disabled })", (value) => value?.id === challengeId && value.passed === '全部通过', 'rule-derived configuration passes the UI compatibility check', 30_000);
  assert.equal(acceptedUi.disabled, false, 'acceptable build can be submitted');
  assert.match(acceptedUi.score, new RegExp(candidate.score + '\\s*/\\s*100'));
  assert.deepEqual(await readSharedComputer(), campaignComputerBefore, 'choosing build components remains isolated from the campaign computer');
  checks.push('Derived each component by evaluating the published challenge against the current hardware catalog, then applied those IDs through the UI selectors.');

  await click('.builder-report-footer button.primary-button', 'submit the accepted build challenge', '提交整机方案');
  const saved = await waitFor("(async () => { const db = await new Promise((resolve, reject) => { const request = indexedDB.open('pc-world'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); }); const progress = await new Promise((resolve, reject) => { const request = db.transaction('player-progress', 'readonly').objectStore('player-progress').get('local-player'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); }); db.close(); const result = progress?.builderResults?.['BUILD-1080P-001']; return result ? { schemaVersion: progress.schemaVersion, sharedComputer: progress.sharedComputer, builderCompleted: progress.builderCompleted, completedChallengeIds: progress.builderCompletedChallengeIds, result } : null; })()", (value) => value?.completedChallengeIds?.includes(challengeId), 'builder result and completion ID save');
  assert.equal(saved.schemaVersion, 26);
  assert.equal(saved.builderCompleted, true);
  assert.equal(saved.result.challengeSnapshot?.id, challengeId);
  assert.equal(saved.result.contentVersion, expectedContentVersion);
  assert.equal(saved.result.hardwareCatalogVersion, candidate.contentVersion);
  assert.equal(saved.result.score, candidate.score);
  assert.equal(saved.result.selection.cpu, candidate.selection.cpu);
  assert.equal(saved.result.selection.motherboard, candidate.selection.motherboard);
  assert.equal(saved.result.selection.memory, candidate.selection.memory);
  assert.equal(saved.result.selection.gpu, candidate.selection.gpu);
  assert.equal(saved.result.selection.storage, candidate.selection.storage);
  assert.deepEqual(saved.sharedComputer, campaignComputerBefore, 'successful submission does not write a fixed build snapshot into the campaign computer');
  const completedUi = await waitFor("({ status: document.querySelector('.builder-progress-card strong')?.textContent.trim(), complete: document.querySelector('.builder-completed-note')?.textContent.trim(), comparison: document.querySelector('.builder-score-comparison')?.textContent.trim(), submit: document.querySelector('.builder-report-footer button.primary-button')?.textContent.trim() })", (value) => value?.status?.includes('已通过') && value.complete?.includes('保存在本机'), 'builder UI shows its stored completion and best score');
  assert.match(completedUi.comparison, /首个方案已交付|追平个人最佳/);
  assert.match(completedUi.submit, /更新已存配置|提交整机方案/);
  assert.deepEqual(await readSharedComputer(), campaignComputerBefore, 'campaign computer remains unchanged after successful submit');
  checks.push('Saved an acceptable configuration, personal-best score, completion ID, content snapshot, and hardware selection outside sharedComputer.');

  await devtools.command('Page.reload', { ignoreCache: true });
  await waitGameShell();
  assert.deepEqual(await readSharedComputer(), campaignComputerBefore, 'campaign computer is unchanged immediately after refresh');
  await openBuilder();
  await waitFor("Boolean(document.querySelector('.builder-layout'))", Boolean, 'builder screen restores after refresh');
  const currentChallenge = await evaluate("document.querySelector('.builder-case-id span')?.textContent.trim() ?? ''");
  if (currentChallenge !== challengeId) {
    await click('.builder-challenge-switch button', 'select the completed starter challenge after refresh', '练习');
    await waitFor("document.querySelector('.builder-case-id span')?.textContent.trim() ?? ''", (id) => id === challengeId, 'completed starter challenge opens from its route button');
  }
  const restoredUi = await waitFor("({ id: document.querySelector('.builder-case-id span')?.textContent.trim(), version: document.querySelector('.builder-content-version')?.textContent.trim(), status: document.querySelector('.builder-progress-card strong')?.textContent.trim(), complete: document.querySelector('.builder-completed-note')?.textContent.trim(), score: document.querySelector('.builder-report-total strong')?.textContent.trim(), submit: document.querySelector('.builder-report-footer button.primary-button')?.textContent.trim() })", (value) => value?.id === challengeId && value.status?.includes('已通过') && value.version?.includes(expectedContentVersion), 'saved builder challenge and published rules restore after refresh');
  assert.ok(restoredUi.version.includes(expectedContentVersion));
  assert.ok(restoredUi.complete.includes('保存在本机'));
  assert.match(restoredUi.score, new RegExp(candidate.score + '\\s*/\\s*100'));
  assert.match(restoredUi.submit, /更新已存配置/);
  const restored = await readSavedBuild();
  assert.deepEqual(restored.sharedComputer, campaignComputerBefore, 'refresh preserves the campaign computer baseline');
  assert.ok(restored.completedChallengeIds.includes(challengeId));
  assert.equal(restored.result.score, candidate.score);
  assert.deepEqual(await readSharedComputer(), campaignComputerBefore, 'opening the completed builder challenge after refresh stays isolated');
  assert.deepEqual(browserErrors, [], 'browser exceptions/errors: ' + browserErrors.join(' | '));
  checks.push('Refresh restored the completed challenge, selected build, best score and completion ID while preserving the exact campaign computer snapshot.');
  console.log(JSON.stringify({
    status: 'passed',
    challengeId,
    contentVersion: published.contentVersion,
    hardwareCatalogVersion: candidate.contentVersion,
    score: candidate.score,
    performanceScore: candidate.performanceScore,
    stabilityScore: candidate.stabilityScore,
    efficiencyScore: candidate.efficiencyScore,
    selection: Object.fromEntries(candidate.categories.map((category) => [category.id, candidate.selection[category.id]])),
    campaignSharedComputerUnchanged: true,
    checks,
  }, null, 2));
} finally {
  if (devtools?.socket.readyState === WebSocket.OPEN) devtools.socket.close();
  if (edge?.pid && process.platform === 'win32') {
    await new Promise((resolve) => {
      const killer = spawn('taskkill.exe', ['/PID', String(edge.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
      const timeout = setTimeout(resolve, 5_000);
      killer.once('close', () => { clearTimeout(timeout); resolve(); });
      killer.once('error', () => { clearTimeout(timeout); resolve(); });
    });
  }
  if (edge && edge.exitCode === null) {
    edge.kill();
    await Promise.race([new Promise((resolve) => edge.once('close', resolve)), new Promise((resolve) => setTimeout(resolve, 3_000))]);
  }
  if (profile) {
    const tempRoot = path.resolve(os.tmpdir());
    if (!profile.startsWith(tempRoot + path.sep)) cleanupError = new Error('Refusing to remove Edge profile outside the temp directory.');
    else {
      try { await rm(profile, { recursive: true, force: true, maxRetries: 6, retryDelay: 250 }); }
      catch (error) { cleanupError = error; }
    }
  }
}
if (cleanupError) throw cleanupError;
