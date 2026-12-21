import { spawn } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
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
  process.env.PCWORLD_BROWSER_EXECUTABLE,
  process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Google', 'Chrome', 'Application', 'chrome.exe'),
  process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'Google', 'Chrome', 'Application', 'chrome.exe'),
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
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error('DevTools command timed out: ' + method));
      }, 35_000);
      pending.set(id, {
        resolve: value => { clearTimeout(timer); resolve(value); },
        reject: error => { clearTimeout(timer); reject(error); },
      });
      socket.send(JSON.stringify({ id, method, params }));
    });
  }
  return { socket, ready, command };
}

async function evaluate(command, expression, label) {
  const result = await command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
  if (result.exceptionDetails) throw new Error(label + ': ' + (result.exceptionDetails.exception?.description ?? result.exceptionDetails.text));
  return result.result?.value;
}

async function waitFor(command, expression, predicate, label, timeoutMs = 25_000) {
  const deadline = Date.now() + timeoutMs;
  let value;
  while (Date.now() < deadline) {
    try { value = await evaluate(command, expression, label); }
    catch (error) {
      if (!/Inspected target navigated or closed|Execution context was destroyed|Cannot find context/i.test(String(error))) throw error;
      await new Promise((resolve) => setTimeout(resolve, 100));
      continue;
    }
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

async function assertSemanticRepair(command, { type, label, mutate, errors }) {
  await selectFirstType(command, type);
  const prepared = await evaluate(command, `(() => {
    const editor = document.querySelector('.studio-world-detail .studio-json-field textarea');
    if (!editor) return false;
    window.__pcworldSemanticRepairDocument = editor.value;
    const documentValue = JSON.parse(editor.value);
    ${mutate}
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
    setter.call(editor, JSON.stringify(documentValue, null, 2));
    editor.dispatchEvent(new Event('input', { bubbles: true }));
    editor.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`, label + ' prepare semantic error');
  if (!prepared) throw new Error(label + ' editor document was unavailable.');
  await clickText(command, '.studio-editor-actions button', '校验并生成预览', label + ' validate semantic error');
  await waitFor(command,
    `(() => { const text = [...document.querySelectorAll('.studio-validation-errors p')].map(item => item.textContent).join('\\n'); return ${JSON.stringify(errors)}.every((part) => text.includes(part)); })()`,
    Boolean, label + ' semantic error and Chinese field path');
  const restored = await evaluate(command, `(() => {
    const editor = document.querySelector('.studio-world-detail .studio-json-field textarea');
    const original = window.__pcworldSemanticRepairDocument;
    if (!editor || typeof original !== 'string') return false;
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
    setter.call(editor, original);
    editor.dispatchEvent(new Event('input', { bubbles: true }));
    editor.dispatchEvent(new Event('change', { bubbles: true }));
    delete window.__pcworldSemanticRepairDocument;
    return true;
  })()`, label + ' repair semantic error');
  if (!restored) throw new Error(label + ' valid document could not be restored.');
  await clickText(command, '.studio-editor-actions button', '校验并生成预览', label + ' revalidate repaired document');
  await waitFor(command, "document.querySelector('.studio-validation-ok')?.innerText ?? ''", (value) => value.includes('发布包已通过校验'), label + ' repaired document validation');
}

async function attachContentDirectory(command, files, expectFailure = false) {
  const encodedFiles = JSON.stringify(files);
  const expression = `(() => {
    const input = document.querySelector('.studio-package input[type=file]');
    if (!input) return null;
    const transfer = new DataTransfer();
    ${encodedFiles}.forEach((item) => {
      const binary = atob(item.base64);
      const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
      const file = new File([bytes], item.name, { type: item.type || 'application/octet-stream' });
      Object.defineProperty(file, 'webkitRelativePath', { configurable: true, value: item.relativePath });
      transfer.items.add(file);
    });
      Object.defineProperty(input, 'files', { configurable: true, value: transfer.files });
    const count = input.files.length;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return count;
  })()`;
  const count = await evaluate(command, expression, 'dispatch content package selection');
  if (count !== files.length) throw new Error('The isolated content package attached ' + String(count) + ' of ' + files.length + ' files.');
  const importState = await waitFor(command,
    "document.querySelector('.studio-toast')?.textContent.trim()",
    (value) => typeof value === 'string' && (value.includes('内容包已载入：') || value.includes('导入未完成')),
    'content package import');
  if (importState.includes('导入未完成') !== expectFailure) {
    throw new Error((expectFailure ? 'The invalid package was unexpectedly accepted: ' : 'Directory import failed: ') + importState);
  }
  return importState;
}

function createTriangleGlb({ externalTextureUri } = {}) {
  const primitive = { attributes: { POSITION: 0 } };
  const gltf = {
    asset: { version: '2.0', generator: 'PC WORLD isolated content UI E2E' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name: 'fixture-model', mesh: 0 }],
    meshes: [{ primitives: [primitive] }],
    buffers: [{ byteLength: 36 }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 36 }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [-0.5, 0, 0], max: [0.5, 1, 0] }],
  };
  if (externalTextureUri) {
    primitive.material = 0;
    gltf.images = [{ uri: externalTextureUri }];
    gltf.textures = [{ source: 0 }];
    gltf.materials = [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }];
  }
  const json = Buffer.from(JSON.stringify(gltf), 'utf8');
  const jsonLength = Math.ceil(json.length / 4) * 4;
  const positions = Buffer.alloc(36);
  [-0.5, 0, 0, 0.5, 0, 0, 0, 1, 0].forEach((value, index) => positions.writeFloatLE(value, index * 4));
  const totalLength = 12 + 8 + jsonLength + 8 + positions.length;
  const glb = Buffer.alloc(totalLength);
  glb.write('glTF', 0, 'ascii');
  glb.writeUInt32LE(2, 4);
  glb.writeUInt32LE(totalLength, 8);
  glb.writeUInt32LE(jsonLength, 12);
  glb.writeUInt32LE(0x4e4f534a, 16);
  json.copy(glb, 20);
  glb.fill(0x20, 20 + json.length, 20 + jsonLength);
  const binaryHeader = 20 + jsonLength;
  glb.writeUInt32LE(positions.length, binaryHeader);
  glb.writeUInt32LE(0x004e4942, binaryHeader + 4);
  positions.copy(glb, binaryHeader + 8);
  return glb;
}

async function clickPublish(command, version) {
  await waitFor(command, `(() => {
    const button = [...document.querySelectorAll('.studio-editor-actions button')]
      .find(item => item.textContent.includes('校验并生成预览'));
    return button ? { disabled: button.disabled, text: button.textContent.trim() } : null;
  })()`, value => value && !value.disabled, version + ' validation button available');
  await clickText(command, '.studio-editor-actions button', '校验并生成预览', 'validate ' + version);
  await waitFor(command, "document.querySelector('.studio-validation-ok')?.innerText ?? ''", (value) => value.includes('发布包已通过校验'), version + ' local package validation');
  await clickText(command, '.studio-editor-actions button', '提交审核', 'submit ' + version);
  await waitRelease(command, version, 'in_review');
}

async function issueOperationsCredential(role) {
  const response = await fetch(apiOrigin + '/api/admin/ops/credentials', {
    method: 'POST',
    headers: { authorization: 'Bearer ' + ownerToken, 'content-type': 'application/json' },
    body: JSON.stringify({ label: 'Isolated UI ' + role + ' ' + randomUUID().slice(0, 8), role, expiresInDays: 7 }),
    signal: AbortSignal.timeout(8_000),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || typeof payload.credential?.token !== 'string') throw new Error('Could not issue isolated ' + role + ' UI credential: ' + JSON.stringify(payload));
  return payload.credential.token;
}

function localDateTimeInput(date) {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

const tempRoot = path.resolve(os.tmpdir());
const temporaryProfile = await mkdtemp(path.join(tempRoot, 'pcworld-content-studio-'));
if (!temporaryProfile.startsWith(tempRoot + path.sep)) throw new Error('Refusing to use an Edge profile outside the test cache directory.');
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

  const glbBytes = createTriangleGlb();
  const glbAsset = {
    id: 'ui-fixture-model',
    path: 'models/ui-fixture-model.glb',
    sha256: createHash('sha256').update(glbBytes).digest('hex'),
    kind: 'model',
    license: 'CC0',
    source: 'synthetic isolated UI verification fixture',
  };
  const savedManifest = {
    ...baseManifest,
    contentVersion: 'ui-e2e-' + randomUUID().slice(0, 8),
    releaseNotes: 'Temporary isolated browser workflow.',
    worlds: baseManifest.worlds.map((world) => ({ ...world, contentFile: `worlds/world-${world.id}.json` })),
    assets: [glbAsset],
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
      name: path.basename(world.contentFile),
      type: 'application/json',
      base64: bytes.toString('base64'),
    });
  }
  packageFiles.push({ relativePath: glbAsset.path, name: path.basename(glbAsset.path), type: 'model/gltf-binary', base64: glbBytes.toString('base64') });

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
    REQUIRE_VERIFIED_EMAIL: 'false',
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

  if (process.argv.includes('--boot-routes-only')) {
    const directory = path.resolve('content/campaign-1.5.96');
    const manifest = JSON.parse(await readFile(path.join(directory, 'manifest.json'), 'utf8'));
    const worldDocuments = [];
    for (const world of manifest.worlds) {
      const file = path.resolve(directory, world.contentFile);
      if (!file.startsWith(directory + path.sep)) throw new Error('Unsafe content path');
      worldDocuments.push({ id: world.id, contentBase64: (await readFile(file)).toString('base64') });
    }
    async function publishStep(endpoint, token, body) {
      const response = await fetch(apiOrigin + '/api/admin/content/' + endpoint, {
        method: 'POST', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
        body: JSON.stringify(body), signal: AbortSignal.timeout(60_000),
      });
      if (!response.ok) throw new Error(endpoint + ' failed: ' + (await response.text()).slice(0, 1500));
    }
    await publishStep('publish', publisherToken, { manifest, worldDocuments, assets: [] });
    await publishStep('review', reviewerToken, { contentVersion: manifest.contentVersion, decision: 'approve', note: '隔离航线验收' });
    await publishStep('rollout', releaseManagerToken, { contentVersion: manifest.contentVersion, rolloutPercent: 100 });
    const child = spawn(process.execPath, ['scripts/e2e-boot-escape-routes-browser.mjs', '--desktop'], {
      cwd: root, env: { ...process.env, PCWORLD_BROWSER_TEST_WEB: webOrigin }, windowsHide: true, stdio: 'inherit',
    });
    const exitCode = await new Promise((resolve, reject) => { child.once('error', reject); child.once('close', resolve); });
    if (exitCode !== 0) throw new Error('Isolated boot route walkthrough exited with ' + exitCode);
    console.log(JSON.stringify({ status: 'passed', mode: 'isolated-boot-routes', contentVersion: manifest.contentVersion }));
  } else {
  const debugPort = await reserveLoopbackPort();
  browserProcess = spawn(edgePath, [
    '--headless=new', ...(process.argv.includes('--no-screenshots') ? ['--disable-webgl'] : ['--enable-webgl', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader']), '--disable-crash-reporter', '--disable-breakpad', '--no-first-run', '--disable-extensions', '--disable-background-mode',
    '--remote-debugging-port=' + debugPort,
    '--user-data-dir=' + temporaryProfile,
    'about:blank',
  ], { windowsHide: true, stdio: 'ignore', env: { ...process.env, TEMP: temporaryProfile, TMP: temporaryProfile } });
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

  if (process.argv.includes('--runtime-only')) {
    const { verifyPublishedRuntime } = await import('./e2e-content-runtime-check.mjs');
    await verifyPublishedRuntime({ apiOrigin, webOrigin, command, evaluate, waitFor, publisherToken, reviewerToken, releaseManagerToken });
    console.log(JSON.stringify({ status: 'passed', mode: 'isolated-content-runtime-versions' }));
  } else {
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
  // A second isolated browser context has its own storage and authenticates independently.
  const browserInfo = await (await fetch('http://127.0.0.1:' + debugPort + '/json/version')).json();
  const browserDevtools = connectDevTools(browserInfo.webSocketDebuggerUrl.replace('localhost', '127.0.0.1'));
  let secondDevtools;
  let browserContextId;
  try {
    await browserDevtools.ready;
    ({ browserContextId } = await browserDevtools.command('Target.createBrowserContext'));
    const { targetId } = await browserDevtools.command('Target.createTarget', { url: 'about:blank', browserContextId });
    const pages = await (await fetch('http://127.0.0.1:' + debugPort + '/json/list')).json();
    const secondPage = pages.find(target => target.id === targetId);
    if (!secondPage?.webSocketDebuggerUrl) throw new Error('Second isolated browser target was unavailable.');
    secondDevtools = connectDevTools(secondPage.webSocketDebuggerUrl.replace('localhost', '127.0.0.1'));
    await secondDevtools.ready;
    const second = secondDevtools.command;
    await second('Runtime.enable');
    await second('Page.enable');
    await second('Page.navigate', { url: webOrigin + '/admin/content' });
    await waitFor(second, "Boolean(document.querySelector('#studio-token'))", Boolean, 'second browser access gate');
    await setValue(second, '#studio-token', publisherToken, 'second browser publisher token');
    await clickText(second, '.studio-token-row button', '安全连接', 'connect second browser');
    await waitFor(second, "document.querySelector('.studio-connected')?.innerText.includes('发布员')", Boolean, 'second browser publisher role');
    await clickText(command, '.studio-editor-actions button', '保存到云端', 'save first browser cloud draft');
    await waitFor(command, "document.body.innerText.includes('云端草稿 v1 已保存')", Boolean, 'first cloud draft revision');
    await clickText(second, '.studio-editor-actions button', '查看云端草稿', 'inspect cloud draft in second browser');
    await waitFor(second, "document.body.innerText.includes('云端草稿 v1')", Boolean, 'second browser sees revision one');
    await clickText(second, '.studio-saved-conflict button', '恢复云端草稿', 'restore cloud draft in second browser');
    await waitFor(second, "document.querySelectorAll('.studio-world-list button').length", count => count === savedManifest.worlds.length, 'restored cloud worlds');
    await setValue(second, '.studio-release-fields textarea', '第二浏览器修改', 'second browser edit', 'TEXTAREA');
    await clickText(second, '.studio-editor-actions button', '保存到云端', 'save second browser revision');
    await waitFor(second, "document.body.innerText.includes('云端草稿 v2 已保存')", Boolean, 'second cloud draft revision');
    await setValue(command, '.studio-release-fields textarea', '第一浏览器保留的修改', 'first browser local edit', 'TEXTAREA');
    await clickText(command, '.studio-editor-actions button', '保存到云端', 'attempt stale cloud save');
    await waitFor(command, "document.body.innerText.includes('本机内容仍保留')", Boolean, 'stale cloud conflict');
    const localNotes = await evaluate(command, "document.querySelector('.studio-release-fields textarea')?.value", 'preserved local edit');
    if (localNotes !== '第一浏览器保留的修改') throw new Error('A cloud conflict overwrote the local workspace.');
    await clickText(command, '.studio-saved-conflict button', '用本机草稿覆盖云端', 'explicitly resolve cloud conflict');
    await waitFor(command, "document.body.innerText.includes('云端草稿 v3 已保存')", Boolean, 'resolved cloud revision');
    await second('Page.reload', { ignoreCache: true });
    await waitFor(second, "Boolean(document.querySelector('#studio-token'))", Boolean, 'second browser reload gate');
    await setValue(second, '#studio-token', publisherToken, 'second browser reauthentication');
    await clickText(second, '.studio-token-row button', '安全连接', 'reconnect second browser');
    await waitFor(second, "document.querySelector('.studio-connected')?.innerText.includes('发布员')", Boolean, 'reconnected publisher');
    await clickText(second, '.studio-editor-actions button', '查看云端草稿', 'inspect resolved draft after reload');
    await waitFor(second, "document.body.innerText.includes('云端草稿 v3')", Boolean, 'resolved revision in second browser');
    await clickText(second, '.studio-saved-conflict button', '恢复云端草稿', 'restore resolved draft after reload');
    await waitFor(second, "document.querySelector('.studio-release-fields textarea')?.value", value => value === '第一浏览器保留的修改', 'resolved notes restored');
    const headers = { Authorization: 'Bearer ' + publisherToken, 'Content-Type': 'application/json' };
    const cloud = await (await fetch(apiOrigin + '/api/admin/content/draft', { headers })).json();
    if (cloud.draft?.revision !== 3 || cloud.draft.payload.assets[0]?.base64 !== glbBytes.toString('base64')) throw new Error('Cloud asset bytes were not preserved.');
    const ownerDraft = await (await fetch(apiOrigin + '/api/admin/content/draft', { headers: { Authorization: 'Bearer ' + ownerToken } })).json();
    const reviewerResponse = await fetch(apiOrigin + '/api/admin/content/draft', { headers: { Authorization: 'Bearer ' + reviewerToken } });
    const unauthenticated = await fetch(apiOrigin + '/api/admin/content/draft');
    if (ownerDraft.draft !== null || reviewerResponse.status !== 403 || unauthenticated.status !== 401) throw new Error('Cloud draft permission or credential isolation failed.');
    const invalid = structuredClone(cloud.draft.payload);
    invalid.assets[0].path = '../escape.glb';
    const rejected = await fetch(apiOrigin + '/api/admin/content/draft', { method: 'PUT', headers, body: JSON.stringify({ revision: 3, payload: invalid }) });
    if (rejected.status !== 400) throw new Error('Unsafe draft asset path was not rejected.');
    checks.push('independent browser contexts restore cloud drafts and exact assets, reject stale writes, preserve local edits and resolve explicitly; credentials and unsafe paths are isolated');
    const downloadDirectory = path.join(temporaryProfile, 'studio-portable-downloads');
    await mkdir(downloadDirectory, { recursive: true });
    await browserDevtools.command('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloadDirectory });
    await evaluate(command, `(() => {
      const create = URL.createObjectURL.bind(URL), click = HTMLAnchorElement.prototype.click;
      window.__restorePortableProbe = () => { URL.createObjectURL = create; HTMLAnchorElement.prototype.click = click; };
      URL.createObjectURL = blob => { window.__portableText = blob.text(); return create(blob); };
      HTMLAnchorElement.prototype.click = function() {
        if (this.download && this.href.startsWith('blob:')) window.__portableName = this.download;
        return click.call(this);
      };
      return true;
    })()`, 'observe portable download');
    await clickText(command, '.studio-editor-actions button', '下载草稿文件', 'download portable draft');
    await waitFor(command, "Boolean(window.__portableName && window.__portableText)", Boolean, 'portable download link');
    const archiveNameFromLink = await evaluate(command, 'window.__portableName', 'portable filename');
    if (!archiveNameFromLink.endsWith('.studio.json')) throw new Error('Portable draft filename was invalid.');
    let archiveName;
    for (let attempt = 0; attempt < 30 && !archiveName; attempt++) {
      archiveName = (await readdir(downloadDirectory)).find(name => name.endsWith('.studio.json'));
      if (!archiveName) await new Promise(resolve => setTimeout(resolve, 100));
    }
    const archive = archiveName ? await readFile(path.join(downloadDirectory, archiveName))
      : Buffer.from(await evaluate(command, 'window.__portableText', 'portable blob contents'));
    await evaluate(command, 'window.__restorePortableProbe(); true', 'restore download behavior');
    checks.push('portable native download file observed: ' + Boolean(archiveName) + '; generated blob and download link verified');
    const parsedArchive = JSON.parse(archive.toString('utf8'));
    if (parsedArchive.payload.assets[0]?.base64 !== glbBytes.toString('base64')) throw new Error('Portable export lost asset bytes.');
    await clickText(second, '.studio-topbar-actions button', '断开连接', 'disconnect old credential');
    await waitFor(second, "Boolean(document.querySelector('#studio-token'))", Boolean, 'old credential disconnected');
    console.log('legacy draft migration fixture: seeding');
    await evaluate(second, `new Promise((resolve, reject) => {
      const open = indexedDB.open('pc-world-content-studio', 1);
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result, tx = db.transaction('drafts', 'readonly'), store = tx.objectStore('drafts');
        const keys = store.getAllKeys();
        keys.onsuccess = () => {
          const key = keys.result.find(value => String(value).startsWith('workspace-backup:'));
          if (!key) { db.close(); reject(new Error('No scoped draft is available for legacy migration fixture')); return; }
          const draft = store.get(key);
          draft.onsuccess = () => {
            const write = db.transaction('drafts', 'readwrite').objectStore('drafts').put(draft.result, 'publish-conflict');
            write.onsuccess = () => { db.close(); resolve(true); };
            write.onerror = () => { db.close(); reject(write.error); };
          };
          draft.onerror = () => { db.close(); reject(draft.error); };
        };
        keys.onerror = () => { db.close(); reject(keys.error); };
      };
    })`, 'seed legacy conflict draft');
    console.log('legacy draft migration fixture: seeded');
    await setValue(second, '#studio-token', ownerToken, 'connect alternate credential');
    await clickText(second, '.studio-token-row button', '安全连接', 'connect alternate credential');
    await waitFor(second, "document.querySelector('.studio-connected')?.innerText.includes('管理员')", Boolean, 'alternate credential connected');
    console.log('legacy draft migration fixture: administrator connected');
    await waitFor(second, "document.body.innerText.includes('发现未解决的版本冲突草稿')", Boolean, 'administrator legacy draft recovery');
    const ownerScope = createHash('sha256').update(ownerToken).digest('hex');
    const migratedKeys = await evaluate(second, `new Promise((resolve, reject) => {
      const open = indexedDB.open('pc-world-content-studio', 1);
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result, request = db.transaction('drafts', 'readonly').objectStore('drafts').getAllKeys();
        request.onsuccess = () => { db.close(); resolve(request.result); };
        request.onerror = () => { db.close(); reject(request.error); };
      };
    })`, 'verify legacy draft scoped to administrator');
    if (migratedKeys.includes('publish-conflict') || !migratedKeys.includes('publish-conflict:' + ownerScope)) throw new Error('Legacy draft migration did not scope the record.');
    await clickText(second, '.studio-saved-conflict button', '丢弃', 'discard synthetic legacy fixture');
    await waitFor(second, "!document.body.innerText.includes('发现未解决的版本冲突草稿')", Boolean, 'legacy fixture removed');
    checks.push('legacy unscoped conflict draft is recovered by administrator and migrated to the credential scope');
    console.log('legacy draft migration fixture: passed');
    const attachPortable = async (bytes) => evaluate(second, `(() => {
      const input = document.querySelector('.studio-package input[accept=".json,application/json"]');
      if (!(input instanceof HTMLInputElement)) return false;
      const binary = atob(${JSON.stringify(bytes.toString('base64'))});
      const file = new File([Uint8Array.from(binary, value => value.charCodeAt(0))], 'portable.studio.json', { type: 'application/json' });
      Object.defineProperty(input, 'files', { configurable: true, value: [file] });
      input.dispatchEvent(new Event('change', { bubbles: true }));
      return input.files[0]?.name === 'portable.studio.json';
    })()`, 'attach portable draft test file');
    if (await evaluate(second, "Boolean(document.querySelector('.studio-world-list button'))", 'credential isolation')) throw new Error('Workspace leaked across credentials.');
    if (!await attachPortable(archive)) throw new Error('Portable import input missing.');
    await waitFor(second, "document.body.innerText.includes('待恢复的草稿文件')", Boolean, 'initial portable import staged');
    await clickText(second, '.studio-saved-conflict button', '恢复草稿文件', 'initialize owner workspace from portable file');
    await waitFor(second, "document.querySelector('.studio-release-fields textarea')?.value", value => value === '第一浏览器保留的修改', 'owner workspace restored');
    await setValue(second, '.studio-release-fields textarea', '导入前保留的工作区', 'owner local workspace edit', 'TEXTAREA');
    if (!await attachPortable(archive)) throw new Error('Portable import input missing.');
    await waitFor(second, "document.body.innerText.includes('待恢复的草稿文件')", Boolean, 'portable import staged');
    if (await evaluate(second, "document.querySelector('.studio-release-fields textarea')?.value", 'unchanged workspace') !== '导入前保留的工作区') throw new Error('Staging replaced the workspace.');
    await clickText(second, '.studio-saved-conflict button', '恢复草稿文件', 'restore portable draft');
    await waitFor(second, "document.querySelector('.studio-release-fields textarea')?.value", value => value === '第一浏览器保留的修改', 'portable notes restored');
    await clickText(second, '.studio-saved-conflict summary', '本机工作区备份', 'open local backup history');
    await clickText(second, '.studio-saved-conflict button', '恢复此备份', 'restore pre-import workspace');
    await waitFor(second, "document.querySelector('.studio-release-fields textarea')?.value", value => value === '导入前保留的工作区', 'pre-import workspace restored');
    const invalidArchive = structuredClone(parsedArchive);
    invalidArchive.payload.assets[0].path = '../escape.glb';
    if (!await attachPortable(Buffer.from(JSON.stringify(invalidArchive)))) throw new Error('Invalid archive input missing.');
    await waitFor(second, "document.body.innerText.includes('草稿格式、路径或素材数据无效')", Boolean, 'unsafe portable archive rejected');
    if (await evaluate(second, "document.querySelector('.studio-release-fields textarea')?.value", 'workspace after rejected archive') !== '导入前保留的工作区') throw new Error('Rejected archive changed workspace.');
    await second('Page.reload', { ignoreCache: true });
    await waitFor(second, "Boolean(document.querySelector('#studio-token'))", Boolean, 'portable backup reload gate');
    await setValue(second, '#studio-token', ownerToken, 'backup reauthentication');
    await clickText(second, '.studio-token-row button', '安全连接', 'reconnect backup owner');
    await waitFor(second, "document.body.innerText.includes('本机工作区备份')", Boolean, 'backup history survives reload');
    await clickText(second, '.studio-topbar-actions button', '断开连接', 'disconnect backup owner');
    await waitFor(second, "Boolean(document.querySelector('#studio-token'))", Boolean, 'owner disconnected');
    await setValue(second, '#studio-token', publisherToken, 'reconnect original publisher');
    await clickText(second, '.studio-token-row button', '安全连接', 'connect original publisher');
    await waitFor(second, "document.querySelector('.studio-connected')?.innerText.includes('发布员')", Boolean, 'publisher connected');
    await waitFor(second, "document.querySelector('.studio-toast')?.textContent.includes('后台已连接')", Boolean, 'publisher connection fully initialized');
    const publisherBackups = await evaluate(second, "document.querySelector('details.studio-saved-conflict summary')?.textContent.trim() ?? ''", 'publisher backup isolation');
    if (publisherBackups !== '本机工作区备份 · 1') throw new Error('Unexpected cross-credential backup count: ' + publisherBackups);
    checks.push('portable draft export/import preserves assets across credentials, stages before replacement, retains local workspace backups across reload, and rejects unsafe archives');
    await setValue(command, '.studio-release-fields textarea', savedManifest.releaseNotes, 'restore initial notes for remaining checks', 'TEXTAREA');
  } finally {
    secondDevtools?.socket.close();
    if (browserContextId) await browserDevtools.command('Target.disposeBrowserContext', { browserContextId }).catch(() => {});
    browserDevtools.socket.close();
  }

  const corruptedGlb = Buffer.from(glbBytes);
  corruptedGlb[corruptedGlb.length - 1] ^= 0x01;
  const invalidPackage = packageFiles.map((file) => file.relativePath === glbAsset.path
    ? { ...file, base64: corruptedGlb.toString('base64') }
    : file);
  await attachContentDirectory(command, invalidPackage, true);
  await waitFor(command, "[...document.querySelectorAll('.studio-validation-errors p')].some((item) => item.textContent.includes('SHA-256'))", Boolean, 'asset checksum rejection');
  const retainedWorkspaceCount = await waitFor(command, "document.querySelectorAll('.studio-world-list button').length", (value) => value === 46, 'last valid workspace remains loaded');
  if (retainedWorkspaceCount !== 46) throw new Error('A rejected asset package replaced the last valid workspace.');
  checks.push('asset hash mismatch is explained and preserves the last valid authoring workspace');

  const externalTextureGlb = createTriangleGlb({ externalTextureUri: '../textures/albedo.png' });
  const externalTextureHash = createHash('sha256').update(externalTextureGlb).digest('hex');
  const externalDependencyPackage = packageFiles.map((file) => {
    if (file.relativePath === 'manifest.json') {
      const manifest = { ...savedManifest, assets: [{ ...glbAsset, sha256: externalTextureHash }] };
      return { ...file, base64: Buffer.from(JSON.stringify(manifest)).toString('base64') };
    }
    return file.relativePath === glbAsset.path ? { ...file, base64: externalTextureGlb.toString('base64') } : file;
  });
  await attachContentDirectory(command, externalDependencyPackage, true);
  await waitFor(command,
    "[...document.querySelectorAll('.studio-validation-errors p')].some((item) => item.textContent.includes('外链依赖'))",
    Boolean, 'external GLB texture dependency rejection');
  const keptWorkspaceAfterDependencyError = await evaluate(command, "document.querySelectorAll('.studio-world-list button').length", 'verify workspace after external dependency rejection');
  if (keptWorkspaceAfterDependencyError !== savedManifest.worlds.length) throw new Error('An external GLB dependency replaced the last valid authoring workspace.');
  checks.push('GLB external texture dependencies are explained and leave the last valid authoring workspace intact');

  const apiRejectedExternalTexture = await fetch(apiOrigin + '/api/admin/content/publish', {
    method: 'POST',
    headers: { authorization: 'Bearer ' + publisherToken, 'content-type': 'application/json' },
    body: JSON.stringify({
      manifest: { ...savedManifest, contentVersion: 'invalid-glb-' + randomUUID().slice(0, 8), assets: [{ ...glbAsset, sha256: externalTextureHash }] },
      worldDocuments: savedManifest.worlds.map((world) => ({ id: world.id, contentBase64: packageFiles.find((file) => file.relativePath === world.contentFile).base64 })),
      assets: [{ id: glbAsset.id, contentBase64: externalTextureGlb.toString('base64') }],
    }),
    signal: AbortSignal.timeout(8_000),
  });
  const apiRejectionBody = await apiRejectedExternalTexture.json().catch(() => ({}));
  if (apiRejectedExternalTexture.status !== 400 || apiRejectionBody.error !== 'invalid_glb_content_asset') {
    throw new Error('The publish API accepted or misclassified a GLB with an external texture dependency: ' + JSON.stringify(apiRejectionBody));
  }
  checks.push('publish API independently rejects a hash-correct GLB with an external texture dependency');
  const modelPreview = await waitFor(command, `(() => {
    const preview = document.querySelector('.studio-asset-model');
    return preview ? { state: preview.dataset.modelState, meshes: Number(preview.dataset.modelMeshCount), canvas: Boolean(preview.querySelector('canvas')) } : null;
  })()`, (value) => value?.state === 'ready' && value.meshes > 0 && value.canvas, 'GLB browser model preview');
  checks.push('directory input loads the GLB mesh in the live 3D browser preview (' + modelPreview.meshes + ' mesh)');
  for (const viewport of [{ width: 390, height: 844 }, { width: 320, height: 740 }]) {
    await command('Emulation.setDeviceMetricsOverride', { width: viewport.width, height: viewport.height, deviceScaleFactor: 1, mobile: true });
    const layout = await waitFor(command, `(() => ({
      width: window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      previewRight: document.querySelector('.studio-asset-viewport')?.getBoundingClientRect().right ?? Infinity,
    }))()`, (value) => value?.width === viewport.width, viewport.width + 'px authoring viewport');
    if (layout.scrollWidth > viewport.width + 1 || layout.previewRight > viewport.width + 1) {
      throw new Error('Content authoring overflows the ' + viewport.width + 'px mobile viewport: ' + JSON.stringify(layout));
    }
  }
  await command('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await waitFor(command, 'window.innerWidth', (value) => value === 1440, 'restore desktop authoring viewport');
  checks.push('content authoring and the GLB preview fit 390px and 320px mobile viewports');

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

  await assertSemanticRepair(command, {
    type: '战役', label: 'adventure mission', mutate: 'documentValue.faultAmount = 101;',
    errors: ['故障强度（faultAmount）', '数值不能高于 100。'],
  });
  await assertSemanticRepair(command, {
    type: '门诊', label: 'clinic diagnosis',
    mutate: "documentValue.gameCase.choices.push({ id: 'battery', label: '电池', clue: '笔记本供电线索' });",
    errors: ['设备形态（gameCase.deviceFormFactor）', '电池和适配器诊断需要将设备形态设为笔记本。'],
  });
  await assertSemanticRepair(command, {
    type: '竞技', label: 'precision arena',
    mutate: "documentValue.scenario.expectedSignals = [documentValue.scenario.expectedSignals[0], documentValue.scenario.expectedSignals[0]];",
    errors: ['预期信号（scenario.expectedSignals）', '预期信号不能重复。'],
  });
  await assertSemanticRepair(command, {
    type: '密室', label: 'boot escape', mutate: "documentValue.scenario.steps[0].correctOptionId = 'missing-option';",
    errors: ['正确选项（scenario.steps.0.correctOptionId）', '正确答案必须对应一个仍保留的选项。'],
  });

  await selectFirstType(command, '装机');
  await waitFor(command, "document.querySelector('.studio-world-detail')?.innerText.includes('BUILD RULES') ?? false", Boolean, 'restore builder editor for semantic validation');
  const invalidWeights = await evaluate(command, `(() => {
    const editor = document.querySelector('.studio-world-detail .studio-json-field textarea');
    if (!editor) return null;
    const documentValue = JSON.parse(editor.value);
    window.__pcworldOriginalBuilderDocument = editor.value;
    documentValue.challenge.workloadWeights.cpu = 0.99;
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
    setter.call(editor, JSON.stringify(documentValue, null, 2));
    editor.dispatchEvent(new Event('input', { bubbles: true }));
    editor.dispatchEvent(new Event('change', { bubbles: true }));
    return Object.values(documentValue.challenge.workloadWeights).reduce((sum, weight) => sum + weight, 0);
  })()`, 'create invalid builder scoring weights');
  if (typeof invalidWeights !== 'number' || invalidWeights === 1) throw new Error('The invalid scoring fixture did not violate the 100% rule.');
  await clickText(command, '.studio-editor-actions button', '校验并生成预览', 'validate invalid builder scoring weights');
  await waitFor(command,
    "[...document.querySelectorAll('.studio-validation-errors p')].some((item) => item.textContent.includes('CPU、显卡、内存和存储的工作负载权重合计必须为 1'))",
    Boolean, 'builder semantic validation error');
  const restoredBuilder = await evaluate(command, `(() => {
    const editor = document.querySelector('.studio-world-detail .studio-json-field textarea');
    const original = window.__pcworldOriginalBuilderDocument;
    if (!editor || typeof original !== 'string') return false;
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
    setter.call(editor, original);
    editor.dispatchEvent(new Event('input', { bubbles: true }));
    editor.dispatchEvent(new Event('change', { bubbles: true }));
    delete window.__pcworldOriginalBuilderDocument;
    return true;
  })()`, 'restore valid builder scoring weights');
  if (!restoredBuilder) throw new Error('The valid builder scoring document could not be restored.');
  await clickText(command, '.studio-editor-actions button', '校验并生成预览', 'revalidate restored builder scoring weights');
  await waitFor(command, "document.querySelector('.studio-validation-ok')?.innerText ?? ''", (value) => value.includes('发布包已通过校验'), 'valid builder scoring recovery');

  await selectFirstType(command, '防线');
  const invalidWaveLoad = await evaluate(command, `(() => {
    const editor = document.querySelector('.studio-world-detail .studio-json-field textarea');
    if (!editor) return false;
    const documentValue = JSON.parse(editor.value);
    window.__pcworldOriginalDefenseDocument = editor.value;
    documentValue.challenge.waves[0].loads = { memory: 0, storage: 0, cpu: 0, gpu: 0, cooling: 0, psu: 0 };
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
    setter.call(editor, JSON.stringify(documentValue, null, 2));
    editor.dispatchEvent(new Event('input', { bubbles: true }));
    editor.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`, 'create an empty defense wave load');
  if (!invalidWaveLoad) throw new Error('The defense wave semantic fixture was unavailable.');
  await clickText(command, '.studio-editor-actions button', '校验并生成预览', 'validate empty defense wave load');
  await waitFor(command,
    "[...document.querySelectorAll('.studio-validation-errors p')].some((item) => item.textContent.includes('攻势波次') && item.textContent.includes('每个攻势波次都至少要有一项大于 0 的硬件负载'))",
    Boolean, 'defense wave semantic validation error');
  const restoredDefense = await evaluate(command, `(() => {
    const editor = document.querySelector('.studio-world-detail .studio-json-field textarea');
    const original = window.__pcworldOriginalDefenseDocument;
    if (!editor || typeof original !== 'string') return false;
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
    setter.call(editor, original);
    editor.dispatchEvent(new Event('input', { bubbles: true }));
    editor.dispatchEvent(new Event('change', { bubbles: true }));
    delete window.__pcworldOriginalDefenseDocument;
    return true;
  })()`, 'restore valid defense waves');
  if (!restoredDefense) throw new Error('The valid defense wave document could not be restored.');
  await clickText(command, '.studio-editor-actions button', '校验并生成预览', 'revalidate restored defense waves');
  await waitFor(command, "document.querySelector('.studio-validation-ok')?.innerText ?? ''", (value) => value.includes('发布包已通过校验'), 'valid defense semantic recovery');
  checks.push('all six editors name the Chinese field path for semantic rule errors and pass after repair');

  const versions = ['a', 'b', 'reject'].map((suffix) => `ui-e2e-${randomUUID().replaceAll('-', '').slice(0, 16)}-${suffix}`);
  const [versionA, versionB, versionRejected] = versions;
  const conflictVersion = `ui-e2e-${randomUUID().replaceAll('-', '').slice(0, 16)}-race`;
  await setValue(command, '.studio-release-fields input', conflictVersion, 'set version for competing editor test');
  await setValue(command, '.studio-release-fields textarea', '当前编辑者的本地草稿', 'set local conflict draft notes', 'TEXTAREA');
  await clickText(command, '.studio-editor-actions button', '校验并生成预览', 'validate local conflict draft');
  await waitFor(command, "document.querySelector('.studio-validation-ok')?.innerText ?? ''", (value) => value.includes('发布包已通过校验'), 'local conflict draft validation');

  const competingManifest = { ...savedManifest, contentVersion: conflictVersion, releaseNotes: '另一位发布员先占用了该版本号。' };
  const competingPublish = await fetch(apiOrigin + '/api/admin/content/publish', {
    method: 'POST',
    headers: { authorization: 'Bearer ' + publisherToken, 'content-type': 'application/json' },
    body: JSON.stringify({
      manifest: competingManifest,
      worldDocuments: competingManifest.worlds.map((world) => ({
        id: world.id,
        contentBase64: packageFiles.find((file) => file.relativePath === world.contentFile).base64,
      })),
      assets: competingManifest.assets.map((asset) => ({
        id: asset.id,
        contentBase64: packageFiles.find((file) => file.relativePath === asset.path).base64,
      })),
    }),
    signal: AbortSignal.timeout(8_000),
  });
  const competingPublishBody = await competingPublish.json().catch(() => ({}));
  if (!competingPublish.ok || competingPublishBody.contentVersion !== conflictVersion) {
    throw new Error('The competing publisher fixture could not reserve its immutable version: ' + JSON.stringify(competingPublishBody));
  }
  await clickText(command, '.studio-editor-actions button', '提交审核', 'submit version reserved by another editor');
  const conflictState = await waitFor(command, `(() => {
    const box = document.querySelector('.studio-conflict-recovery');
    return box ? {
      message: box.innerText,
      version: document.querySelector('#studio-content-version')?.value,
      notes: document.querySelector('.studio-release-fields textarea')?.value,
      worlds: document.querySelectorAll('.studio-world-list button').length,
      releaseVisible: [...document.querySelectorAll('.studio-release-title strong')].some((item) => item.textContent.trim() === ${JSON.stringify(conflictVersion)}),
      submitDisabled: [...document.querySelectorAll('.studio-editor-actions button')].find((button) => button.textContent.includes('提交审核'))?.disabled,
    } : null;
  })()`, (value) => value?.version === conflictVersion && value.releaseVisible, 'concurrent content version conflict recovery UI');
  if (!conflictState.message.includes('草稿已保留') || !conflictState.message.includes('另存为新版本') ||
      conflictState.notes !== '当前编辑者的本地草稿' || conflictState.worlds !== savedManifest.worlds.length || !conflictState.submitDisabled) {
    throw new Error('The concurrent conflict did not preserve the draft and block stale submission: ' + JSON.stringify(conflictState));
  }
  if (!conflictState.message.includes('已保存在本机浏览器')) throw new Error('Conflict persistence failed: ' + conflictState.message);
  const conflictKeys = await evaluate(command, `new Promise((resolve, reject) => {
    const open = indexedDB.open('pc-world-content-studio', 1);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => { const db = open.result; const request = db.transaction('drafts').objectStore('drafts').getAllKeys();
      request.onsuccess = () => { db.close(); resolve(request.result); }; request.onerror = () => reject(request.error); };
  })`, 'inspect conflict draft keys');
  if (!conflictKeys.includes('publish-conflict:' + createHash('sha256').update(publisherToken).digest('hex'))) {
    throw new Error('Expected scoped conflict key missing; stored key types: ' + JSON.stringify(conflictKeys.map(key => String(key).replace(/[a-f0-9]{64}/g, '<scope>'))));
  }
  await waitFor(command, `new Promise((resolve, reject) => {
    const open = indexedDB.open('pc-world-content-studio', 1);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => { const db = open.result;
      const request = db.transaction('drafts', 'readonly').objectStore('drafts').get(${JSON.stringify('publish-conflict:' + createHash('sha256').update(publisherToken).digest('hex'))});
      request.onsuccess = () => { db.close(); resolve(request.result?.conflictVersion ?? null); };
      request.onerror = () => { db.close(); reject(request.error); };
    };
  })`, value => value === conflictVersion, 'credential-scoped conflict draft committed before reload');
  const conflictEvidence = path.join(root, 'docs', 'evidence', '2026-12-14', 'content-studio-concurrency');
  await mkdir(conflictEvidence, { recursive: true });
  await evaluate(command, 'document.querySelector(".studio-conflict-recovery")?.scrollIntoView({ block: "center", behavior: "instant" }); true', 'show conflict recovery panel');
  const conflictScreenshot = await command('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await writeFile(path.join(conflictEvidence, 'publish-conflict-draft-preserved-1440.png'), Buffer.from(conflictScreenshot.data, 'base64'));
  await command('Page.reload', { ignoreCache: true });
  await waitFor(command, "Boolean(document.querySelector('#studio-token'))", Boolean, 'publisher reauthentication after reload');
  await setValue(command, '#studio-token', publisherToken, 'publisher token after reload');
  await clickText(command, '.studio-token-row button', '安全连接', 'reconnect publisher after reload');
  await waitFor(command, "document.querySelector('.studio-connected')?.innerText.trim()", (value) => value?.includes('发布员'), 'publisher workspace after reload');
  const savedDraftPanel = await waitFor(command, `(() => {
    const panel = document.querySelector('.studio-saved-conflict');
    return panel ? { text: panel.innerText, actions: [...panel.querySelectorAll('button')].map((button) => button.textContent.trim()) } : null;
  })()`, (value) => value?.text.includes(conflictVersion), 'locally persisted conflict draft recovery offer');
  if (!savedDraftPanel.actions.includes('恢复草稿') || !savedDraftPanel.actions.includes('丢弃')) {
    throw new Error('The saved conflict draft did not offer explicit restore and discard actions: ' + JSON.stringify(savedDraftPanel));
  }
  await clickText(command, '.studio-saved-conflict button', '恢复草稿', 'restore locally persisted conflict draft');
  const restoredConflict = await waitFor(command, `(() => {
    const panel = document.querySelector('.studio-conflict-recovery');
    return panel ? {
      message: panel.innerText,
      version: document.querySelector('#studio-content-version')?.value,
      notes: document.querySelector('.studio-release-fields textarea')?.value,
      worlds: document.querySelectorAll('.studio-world-list button').length,
      assets: [...document.querySelectorAll('.studio-asset-list button small')].map((item) => item.textContent),
      submitDisabled: [...document.querySelectorAll('.studio-editor-actions button')].find((button) => button.textContent.includes('提交审核'))?.disabled,
    } : null;
  })()`, (value) => value?.version === conflictVersion, 'restored draft workspace and assets');
  if (!restoredConflict.message.includes('本机浏览器') || restoredConflict.notes !== '当前编辑者的本地草稿' ||
      restoredConflict.worlds !== savedManifest.worlds.length || restoredConflict.assets.length !== savedManifest.assets.length ||
      restoredConflict.assets.some((item) => item.includes('文件缺失')) || !restoredConflict.submitDisabled) {
    throw new Error('Reload recovery did not preserve the full package or safely block stale publish: ' + JSON.stringify(restoredConflict));
  }
  await evaluate(command, 'document.querySelector(".studio-conflict-recovery")?.scrollIntoView({ block: "center", behavior: "instant" }); true', 'show restored conflict draft');
  const restoredScreenshot = await command('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await writeFile(path.join(conflictEvidence, 'publish-conflict-restored-after-reload-1440.png'), Buffer.from(restoredScreenshot.data, 'base64'));
  checks.push('same-browser IndexedDB recovery restores conflict draft and imported assets after reload, after fresh role authentication');
  await clickText(command, '.studio-conflict-recovery button', '另存为新版本', 'fork the conflicted draft');
  const forkedDraft = await waitFor(command, `(() => ({
    version: document.querySelector('#studio-content-version')?.value,
    notes: document.querySelector('.studio-release-fields textarea')?.value,
    worlds: document.querySelectorAll('.studio-world-list button').length,
    focused: document.activeElement?.id,
    conflictPanel: Boolean(document.querySelector('.studio-conflict-recovery')),
  }))()`, (value) => value?.version.startsWith(conflictVersion + '.rev') && !value.conflictPanel, 'forked content version with draft retained');
  const forkedFocus = await waitFor(command, "document.activeElement?.id", (value) => value === 'studio-content-version', 'focus returns to the forked version field');
  if (forkedDraft.notes !== '当前编辑者的本地草稿' || forkedDraft.worlds !== savedManifest.worlds.length || forkedFocus !== 'studio-content-version') {
    throw new Error('Forking the conflicted content version lost its draft or focus: ' + JSON.stringify(forkedDraft));
  }
  const staleDraftAfterFork = await evaluate(command, `new Promise((resolve, reject) => {
    const open = indexedDB.open('pc-world-content-studio', 1);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const request = db.transaction('drafts', 'readonly').objectStore('drafts').get(${JSON.stringify('publish-conflict:' + createHash('sha256').update(publisherToken).digest('hex'))});
      request.onsuccess = () => { db.close(); resolve(request.result ?? null); };
      request.onerror = () => { db.close(); reject(request.error); };
    };
  })`, 'check resolved local conflict draft is cleared');
  if (staleDraftAfterFork !== null) throw new Error('The resolved conflict snapshot was not removed from local browser storage.');
  await evaluate(command, 'document.querySelector("#studio-content-version")?.scrollIntoView({ block: "center", behavior: "instant" }); true', 'show forked version field');
  const forkedScreenshot = await command('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await writeFile(path.join(conflictEvidence, 'publish-conflict-forked-version-1440.png'), Buffer.from(forkedScreenshot.data, 'base64'));
  await clickPublish(command, forkedDraft.version);
  checks.push('concurrent publish conflict refreshes history, preserves the edited workspace, blocks stale submission, and forks a revalidated immutable version');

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
  const submitDisabled = await evaluate(command, "[...document.querySelectorAll('.studio-editor-actions button')].filter(b=>b.textContent.includes('提交审核')).every(b=>b.disabled) && !document.querySelector('.studio-world-list button')", 'reviewer publish control boundary');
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

  const publishedAsset = await fetch(apiOrigin + '/api/content/' + versionA + '/assets/' + glbAsset.id, { signal: AbortSignal.timeout(8_000) });
  const publishedAssetBytes = Buffer.from(await publishedAsset.arrayBuffer());
  if (!publishedAsset.ok || !publishedAssetBytes.equals(glbBytes) || publishedAsset.headers.get('etag') !== '"' + glbAsset.sha256 + '"') {
    throw new Error('The imported GLB asset did not round-trip byte-for-byte with its immutable hash.');
  }
  checks.push('nested directory package and release pipeline preserve a hashed GLB asset byte-for-byte');

  if (!process.argv.includes('--skip-runtime')) {
    console.log('published runtime verification: starting');
    const { verifyPublishedRuntime } = await import('./e2e-content-runtime-check.mjs');
    await verifyPublishedRuntime({ apiOrigin, webOrigin, command, evaluate, waitFor, publisherToken, reviewerToken, releaseManagerToken });
    checks.push('six published runtime catalogs, visible adventure map, immutable clinic history and rollback use the expected versions');
    console.log('published runtime verification: passed');
  }

  const viewerToken = await issueOperationsCredential('operations_viewer');
  await command('Page.navigate', { url: webOrigin + '/admin/operations' });
  await waitFor(command, "Boolean(document.querySelector('#ops-token'))", Boolean, 'operations viewer sign-in');
  await setValue(command, '#ops-token', viewerToken, 'operations viewer token');
  if (await evaluate(command, "(() => { const form = document.querySelector('.ops-connect-form'); if (!form) return false; form.requestSubmit(); return true; })()", 'submit operations viewer sign-in') !== true) {
    throw new Error('The operations viewer sign-in form was unavailable.');
  }
  const viewerRole = await waitFor(command, "document.querySelector('.ops-role-pill')?.textContent.trim()", (value) => value?.includes('运营只读'), 'operations viewer workspace');
  if (!viewerRole.includes('运营只读')) throw new Error('The operations viewer UI showed the wrong role.');
  await clickText(command, '.ops-tabs button', '赛季', 'open operations viewer season page');
  const viewerSeasonState = await waitFor(command, `(() => ({
    note: document.querySelector('.ops-readonly-note')?.textContent ?? '',
    form: Boolean(document.querySelector('.ops-season-form')),
    tabs: [...document.querySelectorAll('.ops-tabs button')].map((button) => button.textContent.trim()),
  }))()`, (value) => value?.note.includes('只读权限'), 'operations viewer readonly season state');
  if (viewerSeasonState.form || viewerSeasonState.tabs.includes('管理凭证') || viewerSeasonState.tabs.includes('账号审计')) {
    throw new Error('The operations viewer UI exposed a management or account audit control.');
  }
  checks.push('operations viewer can inspect data but has no season, credential, or account controls');

  const managerToken = await issueOperationsCredential('operations_manager');
  await command('Page.navigate', { url: webOrigin + '/admin/operations' });
  await waitFor(command, "Boolean(document.querySelector('#ops-token'))", Boolean, 'operations manager sign-in');
  await setValue(command, '#ops-token', managerToken, 'operations manager token');
  if (await evaluate(command, "(() => { const form = document.querySelector('.ops-connect-form'); if (!form) return false; form.requestSubmit(); return true; })()", 'submit operations manager sign-in') !== true) {
    throw new Error('The operations manager sign-in form was unavailable.');
  }
  const managerRole = await waitFor(command, "document.querySelector('.ops-role-pill')?.textContent.trim()", (value) => value?.includes('赛季管理员'), 'operations manager workspace');
  if (!managerRole.includes('赛季管理员')) throw new Error('The operations manager UI showed the wrong role.');
  await clickText(command, '.ops-tabs button', '赛季', 'open operations manager season page');
  const managerSeasonForm = await waitFor(command, "Boolean(document.querySelector('.ops-season-form'))", Boolean, 'operations manager season controls');
  if (!managerSeasonForm) throw new Error('The season manager could not access the season form.');
  const managerTabs = await evaluate(command, "[...document.querySelectorAll('.ops-tabs button')].map((button) => button.textContent.trim())", 'read operations manager tabs');
  if (managerTabs.includes('管理凭证') || managerTabs.includes('账号审计')) throw new Error('The season manager UI exposed credential or account controls.');
  const seasonSlug = 'ops-e2e-' + randomUUID().replaceAll('-', '').slice(0, 12);
  const seasonStart = new Date(Date.now() + 24 * 60 * 60_000);
  const seasonEnd = new Date(seasonStart.getTime() + 30 * 24 * 60 * 60_000);
  await setValue(command, '.ops-season-form label:nth-of-type(1) input', seasonSlug, 'operations manager season slug');
  await setValue(command, '.ops-season-form label:nth-of-type(2) input', localDateTimeInput(seasonStart), 'operations manager season start');
  await setValue(command, '.ops-season-form label:nth-of-type(3) input', localDateTimeInput(seasonEnd), 'operations manager season end');
  await clickText(command, '.ops-season-form button', '创建待开启赛季', 'create scheduled season as operations manager');
  await waitFor(command, `document.querySelector('.ops-season-list')?.innerText.includes(${JSON.stringify(seasonSlug)}) ?? false`, Boolean, 'manager-created season in operations UI');
  const managerAudit = await isolatedDatabasePool.query("SELECT actor_role FROM ops_audit_events WHERE action = 'season_created' AND detail_json->>'slug' = $1", [seasonSlug]);
  if (managerAudit.rowCount !== 1 || managerAudit.rows[0].actor_role !== 'operations_manager') throw new Error('The season mutation was not audited under the scoped manager role.');
  checks.push('operations manager creates an audited season while account and credential controls stay hidden');

  console.log(JSON.stringify({ status: 'passed', viewport: '1440x1000', importedWorlds: loadedWorldCount, worldTypes: typeCounts, checks }, null, 2));
}
  }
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
  await rm(temporaryProfile, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }).catch((error) => { cleanupError ??= error; });
  if (previousApiProxyTarget === undefined) delete process.env.API_PROXY_TARGET;
  else process.env.API_PROXY_TARGET = previousApiProxyTarget;
}

if (primaryError && cleanupError) throw new AggregateError([primaryError, cleanupError], 'Content studio UI verification failed and cleanup also failed.');
if (primaryError) throw primaryError;
if (cleanupError) throw new Error('Content studio UI verification finished but isolated cleanup failed: ' + cleanupError.message);
