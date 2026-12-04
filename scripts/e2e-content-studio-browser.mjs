import { spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer as createTcpServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { Pool } from 'pg';
import WebSocket from 'ws';
import { createServer } from 'vite';

const root = process.cwd();
const packageDirectory = path.join(root, 'content', 'campaign-1.5.2');
const baseManifest = JSON.parse(await readFile(path.join(packageDirectory, 'manifest.json'), 'utf8'));
const envFile = await readFile(path.join(root, '.env'), 'utf8').catch(() => '');
function configuredValue(name, fallback) {
  if (process.env[name]) return process.env[name];
  const match = envFile.match(new RegExp('^' + name + '=(.*)$', 'm'));
  if (!match) return fallback;
  const value = match[1].trim();
  return value.length >= 2 && ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'")))
    ? value.slice(1, -1)
    : value;
}

const dbPort = Number(configuredValue('PCWORLD_DB_HOST_PORT', '5432'));
const dbPassword = configuredValue('POSTGRES_PASSWORD', 'pcworld-dev-only');
const testDatabase = 'pcw_content_ui_' + randomUUID().replaceAll('-', '');
if (!/^pcw_content_ui_[a-f0-9]{32}$/.test(testDatabase)) throw new Error('Unsafe temporary database identifier.');
const ownerToken = randomBytes(32).toString('hex');
const publisherToken = randomBytes(32).toString('hex');
const reviewerToken = randomBytes(32).toString('hex');
const releaseManagerToken = randomBytes(32).toString('hex');
const apiPort = await reserveLoopbackPort();
const apiOrigin = 'http://127.0.0.1:' + apiPort;
const edgeCandidates = [
  process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
  process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
].filter(Boolean);
const edgePath = edgeCandidates.find(existsSync);
if (!edgePath) throw new Error('Microsoft Edge is required for isolated content studio verification.');

function postgresUrl(database) {
  return `postgresql://pcworld:${encodeURIComponent(dbPassword)}@127.0.0.1:${dbPort}/${database}`;
}

async function reserveLoopbackPort() {
  const listener = createTcpServer();
  await new Promise((resolve, reject) => {
    listener.once('error', reject);
    listener.listen(0, '127.0.0.1', resolve);
  });
  const address = listener.address();
  if (!address || typeof address === 'string') throw new Error('Could not allocate an isolated service port.');
  await new Promise((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()));
  return address.port;
}

function connectDevTools(endpoint) {
  const socket = new WebSocket(endpoint);
  let nextId = 0;
  const pending = new Map();
  const ready = new Promise((resolve, reject) => {
    socket.once('open', resolve);
    socket.once('error', reject);
  });
  socket.on('message', (raw) => {
    const message = JSON.parse(raw.toString());
    if (!pending.has(message.id)) return;
    const { resolve, reject } = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) reject(new Error(message.error.message));
    else resolve(message.result);
  });
  function command(method, params = {}) {
    const id = ++nextId;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });
  }
  return { socket, ready, command };
}

async function evaluate(command, expression, label) {
  const result = await command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
  if (result.exceptionDetails) throw new Error(label + ': ' + result.exceptionDetails.text);
  return result.result?.value;
}

async function waitFor(command, expression, predicate, label, timeoutMs = 25_000) {
  const deadline = Date.now() + timeoutMs;
  let value;
  while (Date.now() < deadline) {
    value = await evaluate(command, expression, label);
    if (predicate(value)) return value;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  const pageText = await evaluate(command, "document.body?.innerText.slice(-1200) ?? ''", label + ' diagnostics').catch(() => '');
  throw new Error(label + ' timed out; last state: ' + JSON.stringify(value) + '; page tail: ' + JSON.stringify(pageText));
}

async function setValue(command, selector, value, label, expectedTag = 'INPUT') {
  const expression = `(() => {
    const element = document.querySelector(${JSON.stringify(selector)});
    if (!element || element.tagName !== ${JSON.stringify(expectedTag)}) return false;
    const prototype = element.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(prototype, 'value').set;
    setter.call(element, ${JSON.stringify(value)});
    element.dispatchEvent(new Event('input', { bubbles: true }));
    element.dispatchEvent(new Event('change', { bubbles: true }));
    return element.value === ${JSON.stringify(value)};
  })()`;
  if (await evaluate(command, expression, label) !== true) throw new Error(label + ' field was unavailable.');
}

async function setLabeledField(command, fieldLabel, suffix) {
  const encodedLabel = JSON.stringify(fieldLabel);
  const expression = `(() => {
    const field = [...document.querySelectorAll('.studio-world-detail label.studio-field')]
      .find((label) => label.querySelector(':scope > span')?.textContent.trim().startsWith(${encodedLabel}))
      ?.querySelector('input, textarea');
    if (!field) return false;
    const prototype = field.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(prototype, 'value').set;
    setter.call(field, field.value + ${JSON.stringify(suffix)});
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`;
  if (await evaluate(command, expression, 'edit ' + fieldLabel) !== true) throw new Error('Structured field was unavailable: ' + fieldLabel);
  const expected = await waitFor(command, `(() => {
    const field = [...document.querySelectorAll('.studio-world-detail label.studio-field')]
      .find((label) => label.querySelector(':scope > span')?.textContent.trim().startsWith(${encodedLabel}))
      ?.querySelector('input, textarea');
    return field?.value ?? null;
  })()`, (fieldValue) => typeof fieldValue === 'string' && fieldValue.endsWith(suffix), fieldLabel + ' controlled value');
  return expected;
}

async function selectFirstType(command, type) {
  const selected = await evaluate(command, `(() => {
    const row = [...document.querySelectorAll('.studio-world-list button')].find((item) => item.querySelector('i')?.textContent.trim() === ${JSON.stringify(type)});
    if (!row) return false;
    row.click();
    return true;
  })()`, 'select ' + type + ' authoring editor');
  if (!selected) throw new Error('No editable world found for type ' + type + '.');
}

async function clickText(command, selector, text, label) {
  const expression = `(() => {
    const element = [...document.querySelectorAll(${JSON.stringify(selector)})].find((item) => item.textContent.trim().includes(${JSON.stringify(text)}));
    if (!element || element.disabled) return false;
    element.click();
    return true;
  })()`;
  if (await evaluate(command, expression, label) !== true) throw new Error(label + ' action was unavailable.');
}

function releaseStateExpression(version) {
  return `(() => {
    const row = [...document.querySelectorAll('.studio-release-row')].find((item) => item.querySelector('.studio-release-title strong')?.textContent.trim() === ${JSON.stringify(version)});
    return row ? { status: row.querySelector('.studio-status')?.className ?? '', text: row.innerText } : null;
  })()`;
}

async function waitRelease(command, version, state) {
  return waitFor(command, releaseStateExpression(version), (value) => Boolean(value?.status?.includes('studio-status-' + state)), version + ' release status ' + state);
}

async function releaseAction(command, version, selector, text, label) {
  const expression = `(() => {
    const row = [...document.querySelectorAll('.studio-release-row')].find((item) => item.querySelector('.studio-release-title strong')?.textContent.trim() === ${JSON.stringify(version)});
    const button = row && [...row.querySelectorAll(${JSON.stringify(selector)})].find((item) => item.textContent.trim() === ${JSON.stringify(text)});
    if (!button || button.disabled) return false;
    button.click();
    return true;
  })()`;
  if (await evaluate(command, expression, label) !== true) throw new Error(label + ' was unavailable for ' + version + '.');
}

async function setRolloutPercent(command, version, percent) {
  const expression = `(() => {
    const row = [...document.querySelectorAll('.studio-release-row')].find((item) => item.querySelector('.studio-release-title strong')?.textContent.trim() === ${JSON.stringify(version)});
    const slider = row?.querySelector('.studio-rollout-actions input[type=range]');
    if (!slider) return false;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(slider, String(${percent}));
    slider.dispatchEvent(new Event('input', { bubbles: true }));
    slider.dispatchEvent(new Event('change', { bubbles: true }));
    return slider.value === String(${percent});
  })()`;
  if (await evaluate(command, expression, 'set rollout percentage') !== true) throw new Error('Rollout slider was unavailable for ' + version + '.');
}

async function attachContentDirectory(command, files) {
  const encodedFiles = JSON.stringify(files);
  const expression = `(() => {
    const input = document.querySelector('.studio-package input[type=file]');
    if (!input) return null;
    const fixtures = ${encodedFiles}.map((item) => {
      const binary = atob(item.base64);
      const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
      const file = new File([bytes], item.name, { type: item.type || 'application/octet-stream' });
      Object.defineProperty(file, 'webkitRelativePath', { configurable: true, value: item.relativePath });
      return file;
    });
    Object.defineProperty(input, 'files', { configurable: true, value: fixtures });
    const count = input.files.length;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return count;
  })()`;
  const count = await evaluate(command, expression, 'dispatch content package selection');
  if (count !== files.length) throw new Error('The isolated content package attached ' + String(count) + ' of ' + files.length + ' files.');
  await waitFor(command,
    "document.querySelector('.studio-toast')?.textContent.trim()",
    (value) => typeof value === 'string' && value.includes('内容包已载入：'), 'content package import');
}

async function clickPublish(command, version) {
  await clickText(command, '.studio-editor-actions button', '校验并生成预览', 'validate ' + version);
  await waitFor(command, "document.querySelector('.studio-validation-ok')?.innerText ?? ''", (value) => value.includes('发布包已通过校验'), version + ' local package validation');
  await clickText(command, '.studio-editor-actions button', '提交审核', 'submit ' + version);
  await waitRelease(command, version, 'in_review');
}

const temporaryProfile = await mkdtemp(path.join(path.resolve(os.tmpdir()), 'pcworld-content-studio-'));
const tempRoot = path.resolve(os.tmpdir());
if (!temporaryProfile.startsWith(tempRoot + path.sep)) throw new Error('Refusing to use an Edge profile outside the system temp directory.');
const databaseAdmin = new Pool({ connectionString: postgresUrl('postgres') });
let databaseCreated = false;
let isolatedDatabasePool;
let apiProcess;
let apiOutput = '';
let browserProcess;
let devtools;
let vite;
let previousApiProxyTarget = process.env.API_PROXY_TARGET;
let checks = [];
let primaryError;
let cleanupError;

try {
  await databaseAdmin.query(`CREATE DATABASE "${testDatabase}" OWNER pcworld`);
  databaseCreated = true;
  isolatedDatabasePool = new Pool({ connectionString: postgresUrl(testDatabase) });

  const savedManifest = {
    ...baseManifest,
    contentVersion: 'ui-e2e-' + randomUUID().slice(0, 8),
    releaseNotes: 'Temporary isolated browser workflow.',
    worlds: baseManifest.worlds.map((world) => ({ ...world, contentFile: `world-${world.id}.json` })),
  };
  const packageFiles = [{
    relativePath: 'manifest.json', name: 'manifest.json', type: 'application/json',
    base64: Buffer.from(JSON.stringify(savedManifest)).toString('base64'),
  }];
  for (const world of savedManifest.worlds) {
    const sourceWorld = baseManifest.worlds.find((candidate) => candidate.id === world.id);
    const absolutePath = path.resolve(packageDirectory, sourceWorld.contentFile);
    if (!absolutePath.startsWith(packageDirectory + path.sep)) throw new Error('Content manifest contains a path outside its package.');
    const bytes = await readFile(absolutePath);
    packageFiles.push({
      relativePath: world.contentFile,
      name: world.contentFile,
      type: 'application/json',
      base64: bytes.toString('base64'),
    });
  }
  for (const asset of savedManifest.assets) {
    const absolutePath = path.resolve(packageDirectory, asset.path);
    if (!absolutePath.startsWith(packageDirectory + path.sep)) throw new Error('Content manifest contains an asset path outside its package.');
    const bytes = await readFile(absolutePath);
    packageFiles.push({ relativePath: asset.path, name: asset.path, type: 'application/octet-stream', base64: bytes.toString('base64') });
  }

  process.env.API_PROXY_TARGET = apiOrigin;
  vite = await createServer({ server: { host: '127.0.0.1', port: 0, strictPort: true } });
  await vite.listen();
  const webOrigin = vite.resolvedUrls?.local?.[0]?.replace(/\/$/, '');
  if (!webOrigin) throw new Error('The isolated content studio web origin is unavailable.');

  const credentials = {
    NODE_ENV: 'development',
    PORT: String(apiPort),
    DATABASE_URL: postgresUrl(testDatabase),
    WEB_ORIGIN: webOrigin,
    WEB_ORIGINS: webOrigin,
    ADMIN_API_TOKEN: ownerToken,
    CONTENT_PUBLISH_TOKEN: publisherToken,
    CONTENT_READ_TOKEN: reviewerToken,
    CONTENT_ROLLBACK_TOKEN: releaseManagerToken,
    AUTH_EMAIL_MODE: 'console',
    PG_POOL_MAX: '5',
  };
  apiProcess = spawn(process.execPath, ['--experimental-strip-types', 'apps/api/server.mjs'], {
    cwd: root,
    env: { ...process.env, ...credentials },
    windowsHide: true,
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  apiProcess.stderr.setEncoding('utf8');
  apiProcess.stderr.on('data', (chunk) => { apiOutput = (apiOutput + chunk).slice(-5000); });
  let apiReady = false;
  for (let attempt = 0; attempt < 300; attempt += 1) {
    if (apiProcess.exitCode !== null) throw new Error('Isolated API stopped during startup: ' + apiOutput);
    try {
      const health = await fetch(apiOrigin + '/health', { signal: AbortSignal.timeout(1_000) });
      if (health.ok) { apiReady = true; break; }
    } catch { /* The isolated API may still be running migrations. */ }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  if (!apiReady) throw new Error('Isolated API did not become healthy: ' + apiOutput);

  const debugPort = await reserveLoopbackPort();
  browserProcess = spawn(edgePath, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--disable-extensions', '--disable-background-mode',
    '--remote-debugging-port=' + debugPort,
    '--user-data-dir=' + temporaryProfile,
    'about:blank',
  ], { windowsHide: true, stdio: 'ignore' });
  let debugReady = false;
  for (let attempt = 0; attempt < 200; attempt += 1) {
    if (browserProcess.exitCode !== null) throw new Error('Isolated Edge exited before its debug endpoint was ready.');
    try {
      const response = await fetch('http://127.0.0.1:' + debugPort + '/json/version');
      if (response.ok) { debugReady = true; break; }
    } catch { /* Edge may need a moment to bind to its loopback port. */ }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  if (!debugReady) throw new Error('Isolated Edge debug endpoint did not become ready.');
  const targets = await (await fetch('http://127.0.0.1:' + debugPort + '/json/list')).json();
  const page = targets.find((target) => target.type === 'page' && target.webSocketDebuggerUrl);
  if (!page) throw new Error('Isolated Edge page target is unavailable.');
  devtools = connectDevTools(page.webSocketDebuggerUrl.replace('localhost', '127.0.0.1'));
  await devtools.ready;
  const command = devtools.command;
  await command('Runtime.enable');
  await command('Page.enable');
  await command('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });

  await command('Page.navigate', { url: webOrigin + '/admin/content' });
  await waitFor(command, "Boolean(document.querySelector('#studio-token'))", Boolean, 'content studio access gate');
  await setValue(command, '#studio-token', publisherToken, 'publisher token');
  await clickText(command, '.studio-token-row button', '安全连接', 'connect publisher role');
  const publisherRole = await waitFor(command, "document.querySelector('.studio-connected')?.innerText.trim()", (value) => value?.includes('发布员'), 'publisher workspace');
  if (!publisherRole.includes('可提交') || publisherRole.includes('可审核') || publisherRole.includes('可灰度') || publisherRole.includes('可回滚')) {
    throw new Error('Publisher UI did not enforce the expected least-privilege boundary.');
  }
  checks.push('publisher role sees only publish permission');

  await attachContentDirectory(command, packageFiles);
  const loadedWorldCount = await waitFor(command,
    "document.querySelectorAll('.studio-world-list button').length",
    (value) => value === savedManifest.worlds.length, '46-world package loaded');
  if (loadedWorldCount !== 46) throw new Error('The complete campaign package did not load into the editor.');

  const expectedEditorHeadings = {
    '战役': 'ADVENTURE MISSION',
    '门诊': 'DIAGNOSIS DESIGN',
    '装机': 'BUILD RULES',
    '竞技': 'PRECISION ARENA',
    '防线': 'WAVE DIRECTOR',
    '密室': 'BOOT SEQUENCE',
  };
  const typeCounts = await evaluate(command, "[...new Set([...document.querySelectorAll('.studio-world-list button i')].map((item) => item.textContent.trim()))]", 'read authoring world types');
  if (!Array.isArray(typeCounts) || Object.keys(expectedEditorHeadings).some((type) => !typeCounts.includes(type))) {
    throw new Error('The imported authoring package did not expose all six world types.');
  }
  for (const [worldType, heading] of Object.entries(expectedEditorHeadings)) {
    const selectWorld = `(() => {
      const row = [...document.querySelectorAll('.studio-world-list button')].find((item) => item.querySelector('i')?.textContent.trim() === ${JSON.stringify(worldType)});
      if (!row) return false;
      row.click();
      return true;
    })()`;
    if (await evaluate(command, selectWorld, 'select ' + worldType + ' editor') !== true) throw new Error('No editable world found for type ' + worldType + '.');
    await waitFor(command,
      `document.querySelector('.studio-world-detail')?.innerText.includes(${JSON.stringify(heading)}) ?? false`,
      Boolean, worldType + ' structured editor');
  }
  checks.push('complete campaign imports and all six structured authoring editors open');

  await selectFirstType(command, '战役');
  await waitFor(command, "Boolean(document.querySelector('.studio-reference-editor'))", Boolean, 'cross-play route editor');
  const adventureSuffix = '（冒险编辑验收）';
  await setLabeledField(command, '玩家任务简报', adventureSuffix);
  await waitFor(command,
    `document.querySelector('.studio-preview')?.innerText.includes(${JSON.stringify(adventureSuffix)}) ?? false`,
    Boolean, 'player-facing adventure preview updates');

  await selectFirstType(command, '门诊');
  await setLabeledField(command, '病例简报', '（病例编辑验收）');
  await waitFor(command,
    "document.querySelector('.studio-clinic-preview > p')?.textContent.includes('病例编辑验收') ?? false",
    Boolean, 'clinic player preview updates');

  await selectFirstType(command, '装机');
  await setLabeledField(command, '玩家任务简报', '（装机编辑验收）');
  await waitFor(command,
    "document.querySelector('.studio-preview p')?.textContent.includes('装机编辑验收') ?? false",
    Boolean, 'builder player preview updates');

  await selectFirstType(command, '竞技');
  await setLabeledField(command, '场景标题', ' · UI 编辑验收');
  await waitFor(command,
    "document.querySelector('.studio-preview strong')?.textContent.includes('UI 编辑验收') ?? false",
    Boolean, 'arena player preview updates');

  await selectFirstType(command, '防线');
  await setLabeledField(command, '波次名称', ' · UI 编辑验收');
  await waitFor(command,
    "document.querySelector('.studio-world-detail .studio-clinic-authoring-group .studio-clinic-authoring-heading strong')?.textContent.includes('UI 编辑验收') ?? false",
    Boolean, 'tower defense wave title updates');

  await selectFirstType(command, '密室');
  await setLabeledField(command, '关键判断问题', '（密室编辑验收）');
  await waitFor(command,
    "[...document.querySelectorAll('.studio-world-detail label.studio-field textarea')].some((field) => field.value.includes('密室编辑验收'))",
    Boolean, 'boot escape checkpoint question updates');
  checks.push('all six structured editors modify a field and refresh the relevant player preview or checkpoint');

  const versions = ['a', 'b', 'reject'].map((suffix) => `ui-e2e-${randomUUID().replaceAll('-', '').slice(0, 16)}-${suffix}`);
  const [versionA, versionB, versionRejected] = versions;
  await setValue(command, '.studio-release-fields input', versionA, 'set first immutable version');
  await setValue(command, '.studio-release-fields textarea', '隔离浏览器发布链 A', 'set first release notes', 'TEXTAREA');
  await clickPublish(command, versionA);
  await setValue(command, '.studio-release-fields input', versionB, 'set second immutable version');
  await setValue(command, '.studio-release-fields textarea', '隔离浏览器发布链 B', 'set second release notes', 'TEXTAREA');
  await clickPublish(command, versionB);
  await setValue(command, '.studio-release-fields input', versionRejected, 'set rejected immutable version');
  await setValue(command, '.studio-release-fields textarea', '隔离浏览器驳回路径', 'set rejected release notes', 'TEXTAREA');
  await clickPublish(command, versionRejected);
  checks.push('publisher edits, validates, and submits three immutable campaign releases');

  await clickText(command, '.studio-topbar-actions button', '断开连接', 'disconnect publisher');
  await waitFor(command, "Boolean(document.querySelector('#studio-token'))", Boolean, 'reviewer sign-in gate');
  await setValue(command, '#studio-token', reviewerToken, 'reviewer token');
  const connectReviewer = await evaluate(command, "(() => { const button = [...document.querySelectorAll('.studio-token-row button')].find((item) => item.textContent.includes('安全连接')); if (!button) return false; button.click(); return true; })()", 'connect reviewer role');
  if (!connectReviewer) throw new Error('Reviewer login button was unavailable.');
  const reviewerRole = await waitFor(command, "document.querySelector('.studio-connected')?.innerText.trim()", (value) => value?.includes('审核员'), 'reviewer workspace');
  if (!reviewerRole.includes('可审核') || reviewerRole.includes('可提交') || reviewerRole.includes('可灰度') || reviewerRole.includes('可回滚')) {
    throw new Error('Reviewer UI did not enforce the expected least-privilege boundary.');
  }
  const submitDisabled = await evaluate(command, "document.querySelector('.studio-editor-actions .studio-primary-button')?.disabled === true", 'reviewer publish control boundary');
  if (!submitDisabled) throw new Error('Reviewer could submit a package despite lacking publish permission.');
  await setValue(command, `[aria-label="${versionRejected} 审核意见"]`, '因果目标需要更清楚，暂不通过。', 'enter rejection feedback', 'TEXTAREA');
  await releaseAction(command, versionRejected, '.studio-review-actions button', '驳回', 'submit rejection note');
  await waitRelease(command, versionRejected, 'rejected');
  await releaseAction(command, versionA, '.studio-review-actions button', '批准', 'approve first version');
  await waitRelease(command, versionA, 'approved');
  await releaseAction(command, versionB, '.studio-review-actions button', '批准', 'approve second version');
  await waitRelease(command, versionB, 'approved');
  checks.push('reviewer role cannot publish, can approve eligible releases, and can reject with a note');

  await clickText(command, '.studio-topbar-actions button', '断开连接', 'disconnect reviewer');
  await waitFor(command, "Boolean(document.querySelector('#studio-token'))", Boolean, 'release manager sign-in gate');
  await setValue(command, '#studio-token', releaseManagerToken, 'release manager token');
  const connectReleaseManager = await evaluate(command, "(() => { const button = [...document.querySelectorAll('.studio-token-row button')].find((item) => item.textContent.includes('安全连接')); if (!button) return false; button.click(); return true; })()", 'connect release manager role');
  if (!connectReleaseManager) throw new Error('Release manager login button was unavailable.');
  const releaseRole = await waitFor(command, "document.querySelector('.studio-connected')?.innerText.trim()", (value) => value?.includes('发布管理员'), 'release manager workspace');
  if (!releaseRole.includes('可灰度') || !releaseRole.includes('可回滚') || releaseRole.includes('可提交') || releaseRole.includes('可审核')) {
    throw new Error('Release manager UI did not enforce the expected least-privilege boundary.');
  }
  const firstGray = await evaluate(command, `Boolean([...document.querySelectorAll('.studio-release-row')].find((row) => row.querySelector('.studio-release-title strong')?.textContent.trim() === ${JSON.stringify(versionA)})?.querySelector('.studio-rollout-actions'))`, 'release manager rollout control boundary');
  if (!firstGray) throw new Error('Approved releases did not expose the release manager rollout controls.');
  await setRolloutPercent(command, versionA, 10);
  await releaseAction(command, versionA, '.studio-rollout-actions button', '应用灰度', 'start 10 percent rollout');
  const grayState = await waitRelease(command, versionA, 'gray');
  if (!grayState.text.includes('10% 玩家')) throw new Error('The UI did not show the selected rollout cohort percentage.');
  await releaseAction(command, versionA, '.studio-rollout-actions button', '暂停', 'pause gray rollout');
  await waitRelease(command, versionA, 'approved');
  await setRolloutPercent(command, versionA, 10);
  await releaseAction(command, versionA, '.studio-rollout-actions button', '应用灰度', 'resume gray rollout');
  await waitRelease(command, versionA, 'gray');
  await setRolloutPercent(command, versionA, 100);
  await releaseAction(command, versionA, '.studio-rollout-actions button', '全量上线', 'promote first version to all players');
  await waitRelease(command, versionA, 'published');
  await setRolloutPercent(command, versionB, 100);
  await releaseAction(command, versionB, '.studio-rollout-actions button', '全量上线', 'promote second version to all players');
  await waitRelease(command, versionB, 'published');
  await releaseAction(command, versionA, '.studio-rollback-button', '恢复归档版本 ↺', 'open archived version rollback');
  await releaseAction(command, versionA, '.studio-rollback-confirm button', '确认恢复', 'confirm archived version rollback');
  await waitRelease(command, versionA, 'published');
  await waitRelease(command, versionB, 'retired');
  await waitRelease(command, versionRejected, 'rejected');
  checks.push('release manager UI completes gray, pause, full rollout, and archived version rollback');

  const audit = await isolatedDatabasePool.query({
    text: "SELECT action, actor_role FROM admin_audit_events WHERE target_content_version = ANY($1::text[]) ORDER BY id",
    values: [versions],
  });
  const actions = audit.rows.map((row) => row.action + ':' + row.actor_role);
  if (!actions.some((item) => item === 'content_submitted:content_publisher') ||
      !actions.some((item) => item === 'content_approved:content_reviewer') ||
      !actions.some((item) => item === 'content_rejected:content_reviewer') ||
      !actions.some((item) => item === 'content_rollout:release_manager') ||
      !actions.some((item) => item === 'content_rollback:release_manager')) {
    throw new Error('UI actions did not persist the expected scoped roles in the isolated audit log.');
  }
  checks.push('isolated audit log records each UI action under its scoped admin role');

  console.log(JSON.stringify({ status: 'passed', viewport: '1440x1000', importedWorlds: loadedWorldCount, worldTypes: typeCounts, checks }, null, 2));
} catch (error) {
  primaryError = error;
} finally {
  devtools?.socket.close();
  if (browserProcess && browserProcess.exitCode === null) {
    browserProcess.kill();
    await Promise.race([
      new Promise((resolve) => browserProcess.once('close', resolve)),
      new Promise((resolve) => setTimeout(resolve, 3000)),
    ]);
  }
  if (vite) await vite.close().catch((error) => { cleanupError ??= error; });
  if (apiProcess && apiProcess.exitCode === null) {
    apiProcess.kill();
    await Promise.race([
      new Promise((resolve) => apiProcess.once('close', resolve)),
      new Promise((resolve) => setTimeout(resolve, 3000)),
    ]);
  }
  if (databaseCreated) {
    await isolatedDatabasePool?.end().catch((error) => { cleanupError ??= error; });
    try { await databaseAdmin.query(`DROP DATABASE IF EXISTS "${testDatabase}" WITH (FORCE)`); }
    catch (error) { cleanupError ??= error; }
  }
  await databaseAdmin.end().catch((error) => { cleanupError ??= error; });
  await rm(temporaryProfile, { recursive: true, force: true }).catch((error) => { cleanupError ??= error; });
  if (previousApiProxyTarget === undefined) delete process.env.API_PROXY_TARGET;
  else process.env.API_PROXY_TARGET = previousApiProxyTarget;
}

if (primaryError && cleanupError) throw new AggregateError([primaryError, cleanupError], 'Content studio UI verification failed and cleanup also failed.');
if (primaryError) throw primaryError;
if (cleanupError) throw new Error('Content studio UI verification finished but isolated cleanup failed: ' + cleanupError.message);
