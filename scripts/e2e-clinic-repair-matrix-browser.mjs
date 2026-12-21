import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer as createTcpServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const viteCli = path.join(projectRoot, 'node_modules', 'vite', 'bin', 'vite.js');
const edgePath = [
  process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
  process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
].filter(Boolean).find(existsSync);
assert.ok(edgePath, 'Microsoft Edge is required for the isolated clinic repair matrix.');

let webOrigin = process.env.PCWORLD_BROWSER_TEST_WEB;
let webProcess;
let webClose;
let edge;
let edgeClose;
let profile;
let devtools;
let browserDevtools;
let cleanupError;
const browserErrors = [];
const browserWarnings = [];
const checks = [];
const keyboardTabStops = [];
const focusCaseIds = ['PC-147', 'PC-148', 'PC-151', 'PC-152', 'PC-153', 'PC-154'];
const allCaseMatrix = process.argv.includes('--all');
const combinedMatrix = process.argv.includes('--combined');
const fullMatrixBehavior = allCaseMatrix || combinedMatrix || process.argv.includes('--case-slice-clean');
const blindDuelMatrix = process.argv.includes('--blind-duel');
const keyboardMatrix = process.argv.includes('--keyboard');
const defaultMatrixCaseIds = keyboardMatrix ? ['PC-155', 'PC-156'] : focusCaseIds;
const requestedCaseIds = (blindDuelMatrix ? 'PC-152,PC-163' : combinedMatrix ? 'PC-101,PC-102,PC-103' : process.env.PCWORLD_CLINIC_MATRIX_CASES ?? '')
  .split(',').map((id) => id.trim()).filter(Boolean);
const expectedClinicContentVersion = process.env.PCWORLD_EXPECTED_CLINIC_CONTENT_VERSION;
const requestedEvidenceDir = process.env.PCWORLD_CLINIC_EVIDENCE_DIR;
const evidenceRoot = requestedEvidenceDir ? path.resolve(projectRoot, requestedEvidenceDir) : null;
if (evidenceRoot) {
  const allowedEvidenceRoot = path.resolve(projectRoot, 'docs/evidence') + path.sep;
  assert.ok(evidenceRoot.startsWith(allowedEvidenceRoot), 'clinic browser evidence must be written under docs/evidence/');
}
const desktopMatrix = process.argv.includes('--desktop');
const viewportProfile = desktopMatrix
  ? { width: 1440, height: 900, mobile: false, label: '1440x900 desktop' }
  : { width: 390, height: 844, mobile: true, label: '390x844 mobile' };
let caseIds = defaultMatrixCaseIds;
const processStillRunning = (child) => child && child.exitCode === null && child.signalCode === null;

async function reserveLoopbackPort() {
  const server = createTcpServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not allocate an isolated browser port.');
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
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
    if (message.method === 'Runtime.exceptionThrown') {
      browserErrors.push(message.params.exceptionDetails?.exception?.description ?? message.params.exceptionDetails?.text ?? 'uncaught browser exception');
    }
    if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'warning') {
      browserWarnings.push(message.params.args?.map((argument) => argument.value ?? argument.description ?? '').join(' '));
    }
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

async function evaluate(expression) {
  const response = await devtools.command('Runtime.evaluate', {
    expression, returnByValue: true, awaitPromise: true, userGesture: true,
  });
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
  const tail = await evaluate("document.body?.innerText.slice(-900) ?? ''").catch(() => '');
  throw new Error(`${label} timed out; last state: ${JSON.stringify(value)}; page tail: ${JSON.stringify(tail)}; browser errors: ${JSON.stringify(browserErrors.slice(-8))}; browser warnings: ${JSON.stringify(browserWarnings.slice(-8))}`);
}

async function pressKeyboardKey(key) {
  const code = key === ' ' ? 'Space' : key;
  const windowsVirtualKeyCode = key === 'Tab' ? 9 : key === 'Enter' ? 13 : key === ' ' ? 32 : null;
  assert.ok(windowsVirtualKeyCode, `unsupported keyboard test key: ${key}`);
  const event = { key, code, windowsVirtualKeyCode, nativeVirtualKeyCode: windowsVirtualKeyCode, ...(key === 'Enter' ? { text: '\r', unmodifiedText: '\r' } : key === ' ' ? { text: ' ', unmodifiedText: ' ' } : {}) };
  await devtools.command('Input.dispatchKeyEvent', { type: 'keyDown', ...event });
  await devtools.command('Input.dispatchKeyEvent', { type: 'keyUp', ...event });
}

async function tabUntilControl(selector, label, text = '', index = null) {
  for (let count = 0; count <= 240; count += 1) {
    const focused = await evaluate(`(() => {
      const elements = [...document.querySelectorAll(${JSON.stringify(selector)})].filter((item) => !item.disabled && (!${JSON.stringify(text)} || item.textContent.includes(${JSON.stringify(text)})));
      const target = elements[${index === null ? '0' : index}] ?? null;
      return Boolean(target && document.activeElement === target);
    })()`);
    if (focused) {
      keyboardTabStops.push({ label, tabCount: count });
      return count;
    }
    await pressKeyboardKey('Tab');
  }
  const active = await evaluate('({ tag: document.activeElement?.tagName ?? "", text: document.activeElement?.textContent?.trim().slice(0, 100) ?? "" }');
  throw new Error(`Tab could not reach keyboard control for ${label}; last focus=${JSON.stringify(active)}`);
}

async function click(selector, label, text) {
  if (keyboardMatrix) {
    await tabUntilControl(selector, label, text);
    const target = await evaluate(`(() => {
      const button = [...document.querySelectorAll(${JSON.stringify(selector)})]
        .find((item) => !item.disabled && item.textContent.includes(${JSON.stringify(text)}));
      if (!button) return null;
      button.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
      window.__pcwClinicKeyboardClickTrace = [];
      document.addEventListener('click', (event) => {
        const focused = event.composedPath().find((item) => item instanceof HTMLButtonElement);
        window.__pcwClinicKeyboardClickTrace.push({ type: 'click', trusted: event.isTrusted, buttonText: focused?.textContent.trim() ?? null });
      }, { capture: true, once: true });
      return { focused: document.activeElement === button, text: button.textContent.trim() };
    })()`);
    assert.ok(target?.focused, `keyboard focus target unavailable: ${label}`);
    await pressKeyboardKey('Enter');
    await waitFor(
      'window.__pcwClinicKeyboardClickTrace ?? []',
      (trace) => trace.some((event) => event.type === 'click' && event.trusted && event.buttonText?.includes(text)),
      `Enter activates the focused control for ${label}`,
      2_000,
    );
    return;
  }
  if (desktopMatrix) {
    const target = await evaluate(`(() => {
      const button = [...document.querySelectorAll(${JSON.stringify(selector)})]
        .find((item) => !item.disabled && item.textContent.includes(${JSON.stringify(text)}));
      if (!button) return null;
      button.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
      const rect = button.getBoundingClientRect();
      const x = rect.x + rect.width / 2;
      const y = rect.y + rect.height / 2;
      const hit = document.elementFromPoint(x, y);
      return rect.width > 0 && rect.height > 0 ? {
        x, y, top: rect.top, bottom: rect.bottom, right: rect.right,
        receivesPointer: Boolean(hit && (hit === button || button.contains(hit))),
        hit: hit ? { tag: hit.tagName, className: typeof hit.className === 'string' ? hit.className : '', text: hit.textContent?.trim().slice(0, 90) ?? '' } : null,
      } : null;
    })()`);
    assert.ok(target, `button unavailable or not visible: ${label}`);
    assert.equal(target.receivesPointer, true, `button is visually visible but covered at its center: ${label} ${JSON.stringify(target)}`);
    await evaluate(`(() => {
      window.__pcwClinicInputTrace = [];
      for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click']) {
        document.addEventListener(type, (event) => {
          const button = event.composedPath().find((item) => item instanceof HTMLButtonElement);
          window.__pcwClinicInputTrace.push({ type, trusted: event.isTrusted, buttonText: button?.textContent.trim() ?? null, x: event.clientX, y: event.clientY });
        }, { capture: true, once: true });
      }
      return true;
    })()`);
    await devtools.command('Input.dispatchMouseEvent', { type: 'mouseMoved', x: target.x, y: target.y });
    await new Promise((resolve) => setTimeout(resolve, 60));
    const settledTarget = await evaluate(`(() => {
      const button = [...document.querySelectorAll(${JSON.stringify(selector)})]
        .find((item) => !item.disabled && item.textContent.includes(${JSON.stringify(text)}));
      if (!button) return null;
      const rect = button.getBoundingClientRect();
      const x = rect.x + rect.width / 2;
      const y = rect.y + rect.height / 2;
      const hit = document.elementFromPoint(x, y);
      return rect.width > 0 && rect.height > 0 ? {
        x, y,
        receivesPointer: Boolean(hit && (hit === button || button.contains(hit))),
        hit: hit ? { tag: hit.tagName, className: typeof hit.className === 'string' ? hit.className : '', text: hit.textContent?.trim().slice(0, 90) ?? '' } : null,
      } : null;
    })()`);
    assert.ok(settledTarget?.receivesPointer, `button moved or became covered before mouse press: ${label} ${JSON.stringify(settledTarget)}`);
    await devtools.command('Input.dispatchMouseEvent', { type: 'mouseMoved', x: settledTarget.x, y: settledTarget.y });
    await new Promise((resolve) => setTimeout(resolve, 40));
    await devtools.command('Input.dispatchMouseEvent', { type: 'mousePressed', x: settledTarget.x, y: settledTarget.y, button: 'left', buttons: 1, clickCount: 1 });
    await new Promise((resolve) => setTimeout(resolve, 60));
    await devtools.command('Input.dispatchMouseEvent', { type: 'mouseReleased', x: settledTarget.x, y: settledTarget.y, button: 'left', buttons: 0, clickCount: 1 });
    const inputTrace = await evaluate('window.__pcwClinicInputTrace');
    assert.ok(inputTrace.some((event) => event.type === 'click' && event.buttonText?.includes(text)), `desktop pointer input did not deliver a click event to the intended button for ${label}; target=${JSON.stringify(settledTarget)} trace=${JSON.stringify(inputTrace)}`);
    return;
  }
  const clicked = await evaluate(`(() => {
    const button = [...document.querySelectorAll(${JSON.stringify(selector)})]
      .find((item) => !item.disabled && item.textContent.includes(${JSON.stringify(text)}));
    if (!button) return false;
    button.click();
    return true;
  })()`);
  assert.equal(clicked, true, `button unavailable: ${label}`);
}

async function clickIndexed(selector, index, label) {
  if (keyboardMatrix) {
    await tabUntilControl(selector, label, '', index);
    const target = await evaluate(`(() => {
      const element = document.querySelectorAll(${JSON.stringify(selector)})[${index}];
      if (!element || element.disabled) return null;
      const key = element instanceof HTMLInputElement && element.type === 'checkbox' ? 'Space' : 'Enter';
      window.__pcwClinicKeyboardControlTrace = [];
      document.addEventListener('click', (event) => {
        const control = event.composedPath().find((item) => item instanceof HTMLElement && item.matches('button, input, select, textarea'));
        window.__pcwClinicKeyboardControlTrace.push({ type: 'click', trusted: event.isTrusted, label: control?.getAttribute('aria-label') ?? control?.textContent?.trim() ?? '' });
      }, { capture: true, once: true });
      return { focused: document.activeElement === element, key };
    })()`);
    assert.ok(target?.focused, `keyboard focus target unavailable: ${label}`);
    await pressKeyboardKey(target.key === 'Space' ? ' ' : 'Enter');
    return;
  }
  if (desktopMatrix) {
    const target = await evaluate(`(() => {
      const element = document.querySelectorAll(${JSON.stringify(selector)})[${index}];
      if (!element || element.disabled) return null;
      element.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
      const rect = element.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0 ? { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 } : null;
    })()`);
    assert.ok(target, `control unavailable or not visible: ${label}`);
    await devtools.command('Input.dispatchMouseEvent', { type: 'mouseMoved', x: target.x, y: target.y });
    await devtools.command('Input.dispatchMouseEvent', { type: 'mousePressed', x: target.x, y: target.y, button: 'left', clickCount: 1 });
    await devtools.command('Input.dispatchMouseEvent', { type: 'mouseReleased', x: target.x, y: target.y, button: 'left', clickCount: 1 });
    return;
  }
  await evaluate(`document.querySelectorAll(${JSON.stringify(selector)})[${index}]?.click(); true`);
}

async function activateLessonAnswer(index) {
  if (!keyboardMatrix) {
    await evaluate(`document.querySelectorAll('.lesson-answer:not(:disabled)')[${index}]?.click(); true`);
    return;
  }
  await tabUntilControl('.lesson-answer:not(:disabled)', 'hardware-guide lesson answer', '', index);
  const focused = await evaluate(`(() => {
    const button = document.querySelectorAll('.lesson-answer:not(:disabled)')[${index}];
    if (!button) return false;
    window.__pcwClinicKeyboardClickTrace = [];
    document.addEventListener('click', (event) => {
      const focused = event.composedPath().find((item) => item instanceof HTMLButtonElement);
      window.__pcwClinicKeyboardClickTrace.push({ type: 'click', trusted: event.isTrusted, buttonText: focused?.textContent.trim() ?? null });
    }, { capture: true, once: true });
    return document.activeElement === button;
  })()`);
  assert.equal(focused, true, 'a keyboard focusable lesson answer initializes the local profile');
  await pressKeyboardKey('Enter');
  await waitFor(
    'window.__pcwClinicKeyboardClickTrace ?? []',
    (trace) => trace.some((event) => event.type === 'click' && event.trusted),
    'Enter submits the focused hardware-guide answer',
    2_000,
  );
}

async function captureEvidence(name) {
  if (!evidenceRoot) return;
  await mkdir(evidenceRoot, { recursive: true });
  const screenshot = await devtools.command('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  await writeFile(path.join(evidenceRoot, name), Buffer.from(screenshot.data, 'base64'));
}

async function seedProgress(allCaseIds) {
  return evaluate(`(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('pc-world');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const readTx = db.transaction('player-progress', 'readonly');
      const readCompletion = new Promise((resolve, reject) => {
        readTx.oncomplete = resolve;
        readTx.onerror = () => reject(readTx.error ?? new Error('The progress read transaction failed.'));
        readTx.onabort = () => reject(readTx.error ?? new Error('The progress read transaction was aborted.'));
      });
      const request = readTx.objectStore('player-progress').get('local-player');
      const progress = await new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error ?? new Error('Could not read local progress before matrix setup.'));
      });
      await readCompletion;
      if (!progress) throw new Error('The lesson did not initialize local progress.');
      progress.completedCaseIds = [...new Set([...(progress.completedCaseIds ?? []), ...${JSON.stringify(allCaseIds)}])];
      progress.lastCaseId = ${JSON.stringify(caseIds[0])};
      progress.clinicCheckpoint = null;
      const writeTx = db.transaction('player-progress', 'readwrite');
      const writeCompletion = new Promise((resolve, reject) => {
        writeTx.oncomplete = resolve;
        writeTx.onerror = () => reject(writeTx.error ?? new Error('The progress seed transaction failed.'));
        writeTx.onabort = () => reject(writeTx.error ?? new Error('The progress seed transaction was aborted.'));
      });
      writeTx.objectStore('player-progress').put(progress, 'local-player');
      await writeCompletion;
      return true;
    } finally {
      db.close();
    }
  })()`);
}

async function readReport(caseId) {
  return waitFor(`(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('pc-world');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const progress = await new Promise((resolve, reject) => {
      const request = db.transaction('player-progress', 'readonly').objectStore('player-progress').get('local-player');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    db.close();
    return progress?.clinicCaseRecords?.find((record) => record.caseId === ${JSON.stringify(caseId)}) ?? null;
  })()`, Boolean, `${caseId} report reaches IndexedDB`);
}

async function enterClinic() {
  if (await evaluate('Boolean(document.querySelector(".workspace .case-id"))')) {
    await waitFor('document.querySelector(".workspace")?.dataset.clinicProgressHydrated ?? "false"', (value) => value === 'true', 'the clinic restores saved progress before accepting input');
    return;
  }
  await click('nav.game-mode-nav button[aria-controls="game-mode-overflow"]', 'open extra game modes', '更多');
  await click('#game-mode-overflow button', 'open the clinic', '电脑门诊');
  await waitFor('Boolean(document.querySelector(".workspace .case-id"))', Boolean, 'the clinic workspace loads');
  await waitFor('document.querySelectorAll(".clinic-domain-filter").length', (count) => count > 0, 'the clinic domain filters load');
  await waitFor('document.querySelector(".workspace")?.dataset.clinicProgressHydrated ?? "false"', (value) => value === 'true', 'the clinic restores saved progress before accepting input');
  const allFilterActive = await evaluate("document.querySelector('.clinic-domain-filter')?.getAttribute('aria-pressed') === 'true'");
  if (!allFilterActive) {
    const filters = await evaluate("[...document.querySelectorAll('.clinic-domain-filter')].map((button) => ({ text: button.textContent, active: button.getAttribute('aria-pressed') }))");
    const selected = await evaluate("(() => { const button = document.querySelector('.clinic-domain-filter'); if (!button) return false; button.click(); return true; })()");
    assert.equal(selected, true, `the clinic domain filter must be available: ${JSON.stringify(filters)}`);
    await waitFor("document.querySelector('.clinic-domain-filter')?.getAttribute('aria-pressed') === 'true'", Boolean, 'the all-cases clinic filter activates');
  }
}

async function selectCase(caseId) {
  await waitFor(
    "[...document.querySelector('#case-picker')?.options ?? []].map((option) => option.value)",
    (ids) => ids.includes(caseId),
    `${caseId} appears in the full clinic directory`,
  );
  const current = await evaluate("document.querySelector('.case-id')?.textContent.trim() ?? ''");
  if (!current.includes(caseId)) {
    await evaluate(`(() => {
      const picker = document.querySelector('#case-picker');
      picker.value = ${JSON.stringify(caseId)};
      picker.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`);
  }
  await waitFor(
    "({ id: document.querySelector('.case-id')?.textContent.trim(), phase: document.querySelector('.phase-tag')?.textContent.trim() })",
    (state) => state?.id?.includes(caseId) && state.phase?.includes('扫描设备'),
    `${caseId} opens at its evidence scan stage`,
  );
  if (expectedClinicContentVersion) {
    await waitFor("document.querySelector('.workspace')?.dataset.clinicContentVersion ?? ''", (version) => version === expectedClinicContentVersion,
      `${caseId} uses its exact published source version`);
  }
  await waitFor(
    "Boolean(document.querySelector('.clinic-scene') || document.querySelector('.part-row'))",
    Boolean,
    `${caseId} scene and evidence become interactive`,
  );
}

async function viewportCheck(stage) {
  const primarySelector = '.action-card .primary-button, .choice-block .choice-button, .repair-card .primary-button, .result-preview .primary-button, .completion-actions .primary-button, .completion-actions .secondary-button';
  if (keyboardMatrix) {
    const label = await evaluate(`document.querySelector(${JSON.stringify(primarySelector)})?.textContent.trim() ?? ''`);
    assert.ok(label, `${stage} keyboard action is unavailable`);
    await tabUntilControl(primarySelector, `${stage} primary action`, label);
  } else {
    await evaluate(`(() => {
      const button = document.querySelector(${JSON.stringify(primarySelector)});
      button?.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
      return true;
    })()`);
  }
  const layout = await evaluate(`(() => {
    const button = document.querySelector(${JSON.stringify(primarySelector)});
    const rect = button?.getBoundingClientRect();
    return {
      width: document.documentElement.scrollWidth,
      viewport: window.innerWidth,
      viewportHeight: window.innerHeight,
      button: rect ? { x: rect.x, y: rect.y, width: rect.width, height: rect.height, right: rect.right, bottom: rect.bottom } : null,
      stage: ${JSON.stringify(stage)},
    };
  })()`);
  assert.ok(layout.width <= layout.viewport, `${layout.stage} overflows horizontally at ${viewportProfile.label}: ${JSON.stringify(layout)}`);
  assert.ok(layout.button && layout.button.width > 0 && layout.button.height > 0, `${layout.stage} primary control is missing`);
  assert.ok(layout.button.y >= -1 && layout.button.bottom <= layout.viewportHeight + 1, `${layout.stage} primary control is not visible in the active viewport: ${JSON.stringify(layout)}`);
  if (!desktopMatrix) assert.ok(layout.button.height >= 44, `${layout.stage} primary touch target is below 44px: ${JSON.stringify(layout)}`);
  return layout;
}

async function closeBrowserAndProfile() {
  if (devtools?.socket.readyState === WebSocket.OPEN) devtools.socket.close();
  if (browserDevtools?.socket.readyState === WebSocket.OPEN) {
    try {
      await Promise.race([browserDevtools.command('Browser.close'), new Promise((resolve) => setTimeout(resolve, 1_500))]);
    } catch { /* Edge may close before answering. */ }
    browserDevtools.socket.close();
  }
  if (processStillRunning(edge)) {
    await Promise.race([edgeClose, new Promise((resolve) => setTimeout(resolve, 6_000))]);
    if (processStillRunning(edge)) edge.kill();
    await Promise.race([edgeClose, new Promise((resolve) => setTimeout(resolve, 3_000))]);
    if (processStillRunning(edge)) cleanupError = new Error('The isolated Edge process did not close.');
  }
  if (processStillRunning(webProcess)) {
    webProcess.kill();
    await Promise.race([webClose, new Promise((resolve) => setTimeout(resolve, 3_000))]);
    if (processStillRunning(webProcess)) cleanupError = new Error('The isolated Vite preview process did not close.');
  }
  if (profile) {
    const tempRoot = path.resolve(os.tmpdir());
    if (!profile.startsWith(tempRoot + path.sep)) cleanupError = new Error('Refusing to remove a browser profile outside the temp directory.');
    else {
      try { await rm(profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }); }
      catch (error) { cleanupError = error; }
    }
  }
}

try {
  const catalog = JSON.parse(await readFile(path.join(projectRoot, 'src/content/cases-data.json'), 'utf8'));
  const gameCases = allCaseMatrix
    ? catalog.cases
    : (requestedCaseIds.length ? requestedCaseIds : defaultMatrixCaseIds).map((id) => {
      const gameCase = catalog.cases.find((candidate) => candidate.id === id);
      assert.ok(gameCase, `the checked-in catalog must contain ${id}`);
      return gameCase;
    });
  caseIds = gameCases.map((gameCase) => gameCase.id);
  if (!webOrigin && blindDuelMatrix) {
    webOrigin = 'http://127.0.0.1:5174';
    const response = await fetch(webOrigin, { signal: AbortSignal.timeout(3_000) }).catch(() => null);
    if (!response?.ok) throw new Error('The blind-duel browser check needs the local Docker Web/API stack on 127.0.0.1:5174; start Compose or set PCWORLD_BROWSER_TEST_WEB.');
  }
  if (!webOrigin) {
    assert.ok(existsSync(viteCli), 'Vite CLI is required to serve the production UI.');
    const port = await reserveLoopbackPort();
    webProcess = spawn(process.execPath, [viteCli, 'preview', '--bypass-lock', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
      cwd: projectRoot, windowsHide: true, stdio: 'ignore',
    });
    webClose = new Promise((resolve) => webProcess.once('exit', resolve));
    webOrigin = `http://127.0.0.1:${port}`;
    for (let attempt = 0; attempt < 300; attempt += 1) {
      if (!processStillRunning(webProcess)) throw new Error('The isolated Vite preview exited before becoming ready.');
      try {
        const response = await fetch(webOrigin, { signal: AbortSignal.timeout(1_000) });
        if (response.ok) break;
      } catch { /* Preview is still starting. */ }
      await new Promise((resolve) => setTimeout(resolve, 100));
      if (attempt === 299) throw new Error('The isolated Vite preview did not become ready within 30 seconds.');
    }
  }
  assert.equal((await fetch(webOrigin, { signal: AbortSignal.timeout(15_000) })).ok, true, 'local game page is unavailable');

  const port = await reserveLoopbackPort();
  profile = await mkdtemp(path.join(path.resolve(os.tmpdir()), 'pcw-clinic-repair-matrix-'));
  edge = spawn(edgePath, [
    '--headless=new', '--no-first-run', '--disable-extensions', '--disable-background-mode',
    '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader',
    '--disable-breakpad', '--disable-crash-reporter', '--disable-features=Crashpad',
    `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, 'about:blank',
  ], { windowsHide: true, stdio: 'ignore' });
  edgeClose = new Promise((resolve) => edge.once('close', resolve));

  let target;
  for (let attempt = 0; attempt < 600; attempt += 1) {
    if (!processStillRunning(edge)) throw new Error('Isolated Edge exited before its debugging endpoint was ready.');
    try {
      const tabs = await fetch(`http://127.0.0.1:${port}/json/list`).then((response) => response.json());
      target = tabs.find((tab) => tab.type === 'page');
      if (target?.webSocketDebuggerUrl) break;
    } catch { /* Edge is still starting. */ }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert.ok(target?.webSocketDebuggerUrl, 'Isolated Edge debugging endpoint did not become ready.');
  devtools = connectDevTools(target.webSocketDebuggerUrl);
  await devtools.ready;
  await devtools.command('Runtime.enable');
  await devtools.command('Page.enable');
  await devtools.command('Emulation.setDeviceMetricsOverride', { width: viewportProfile.width, height: viewportProfile.height, deviceScaleFactor: 1, mobile: viewportProfile.mobile });
  const version = await fetch(`http://127.0.0.1:${port}/json/version`).then((response) => response.json());
  browserDevtools = connectDevTools(version.webSocketDebuggerUrl);
  await browserDevtools.ready;
  await devtools.command('Page.navigate', { url: `${webOrigin}/` });
  await waitFor('Boolean(document.querySelector("nav.game-mode-nav button[aria-controls=\\"game-mode-overflow\\"]:not(:disabled)"))', Boolean, 'the game shell loads');

  await click('nav.game-mode-nav button[aria-controls="game-mode-overflow"]', 'open additional modes for profile setup', '更多');
  await click('#game-mode-overflow button', 'open the hardware guide to initialize the local profile', '硬件图鉴');
  await waitFor('document.querySelectorAll(".lesson-answer:not(:disabled)").length', (count) => count > 0, 'a lesson becomes interactive');
  const answerCount = await evaluate('document.querySelectorAll(".lesson-answer:not(:disabled)").length');
  let profileInitialized = false;
  for (let index = 0; index < answerCount; index += 1) {
    await activateLessonAnswer(index);
    profileInitialized = await waitFor('Boolean(document.querySelector(".lesson-answer.answer-correct"))', Boolean, 'a correct answer initializes the local profile', 2_000).catch(() => false);
    if (profileInitialized) break;
  }
  assert.equal(profileInitialized, true, 'initialize the isolated profile through a real lesson answer');
  await waitFor(`(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('pc-world');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const progress = await new Promise((resolve, reject) => {
      const request = db.transaction('player-progress', 'readonly').objectStore('player-progress').get('local-player');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    db.close();
    return Boolean(progress?.completedLessonIds?.length);
  })()`, Boolean, 'the lesson answer persists before the matrix seeds progress');
  await seedProgress(catalog.cases.map((candidate) => candidate.id));
  await devtools.command('Page.reload', { ignoreCache: true });
  await waitFor('Boolean(document.querySelector("nav.game-mode-nav button[aria-controls=\\"game-mode-overflow\\"]:not(:disabled)"))', Boolean, 'the seeded profile reloads', 60_000);
  await enterClinic();

  const reports = new Map();
  for (const gameCase of gameCases) {
    await selectCase(gameCase.id);
    const baseline = await evaluate(`({
      phase: document.querySelector('.phase-tag')?.textContent.trim() ?? '',
      signals: document.querySelector('.metric-fps')?.innerText ?? '',
      scene: document.querySelector('.clinic-scene')?.innerText ?? '',
    })`);
    assert.ok(baseline.phase.includes('扫描设备'));
    if (gameCase.id === 'PC-155' || gameCase.id === 'PC-156') {
      const semantics = await evaluate("(() => { const deadlock = " + JSON.stringify(gameCase.id === 'PC-155') + "; const selector = deadlock ? '.process-wait-graph' : '.process-scheduler-queue'; const figure = document.querySelector(selector); const image = figure?.querySelector('[role=\"img\"]'); const live = figure?.querySelector('[aria-live=\"polite\"]'); return { imageRole: image?.getAttribute('role') ?? '', imageLabel: image?.getAttribute('aria-label') ?? '', caption: figure?.querySelector('figcaption')?.innerText.trim() ?? '', liveMode: live?.getAttribute('aria-live') ?? '', liveText: live?.innerText.trim() ?? '', note: figure?.querySelector('p')?.textContent.trim() ?? '', minNodeWidth: Math.min(...[...figure?.querySelectorAll('.process-wait-node') ?? []].map((item) => item.getBoundingClientRect().width), Infinity), minLaneWidth: Math.min(...[...figure?.querySelectorAll('.process-scheduler-lane') ?? []].map((item) => item.getBoundingClientRect().width), Infinity), oppositeDiagramCount: document.querySelector(deadlock ? '.process-scheduler-queue' : '.process-wait-graph') ? 1 : 0 }; })()");
      assert.equal(semantics.imageRole, 'img', gameCase.id + ' causal visualization must expose image semantics');
      assert.equal(semantics.liveMode, 'polite', gameCase.id + ' state feedback must announce through a polite live region');
      assert.equal(semantics.oppositeDiagramCount, 0, gameCase.id + ' must not present the opposing process failure type');
      if (gameCase.id === 'PC-155') {
        assert.ok(semantics.imageLabel.includes('长度为 2') && semantics.imageLabel.includes('等待环') &&
          semantics.imageLabel.includes('配置锁') && semantics.imageLabel.includes('场景锁'),
          'PC-155 accessible image description must identify the two-thread lock cycle and both resources');
        assert.ok(semantics.minNodeWidth >= 72, 'PC-155 wait graph nodes must remain wide enough to avoid vertical character wrapping');
        assert.ok(semantics.liveText.includes('环长 2') && semantics.note.includes('单纯增加 CPU、GPU 或内存'),
          'PC-155 accessible status and note must explain the cycle and why replacing hardware does not break it');
      } else {
        assert.ok(semantics.imageLabel.includes('高优先级') && semantics.imageLabel.includes('18% CPU') &&
          semantics.imageLabel.includes('480 毫秒'),
          'PC-156 accessible image description must include priority, foreground share, and wait time');
        assert.ok(semantics.minLaneWidth >= 150, 'PC-156 scheduler lanes must expand across the desktop sidebar for readable labels');
        assert.ok(semantics.liveText.includes('不是在等待锁') && semantics.liveText.includes('普通优先级') &&
          semantics.note.includes('确定性教学模型'),
          'PC-156 accessible status must distinguish ready-queue starvation from a lock wait and label the model');
      }
      checks.push(gameCase.id + ' process diagram exposes a descriptive accessible image name and polite live status without conflating deadlock and ready-queue starvation');
    }
    if (gameCase.initialMetrics?.fps === 0) assert.match(baseline.signals, /0\s*FPS|启动|提交/);
    assert.ok(baseline.scene.length > 0 || await evaluate("document.querySelectorAll('.part-row').length") > 0, `${gameCase.id} shows its virtual scene or component evidence`);
    await viewportCheck(`${gameCase.id} scan`);

    await click('.action-card .primary-button', `finish the evidence scan for ${gameCase.id}`, '完成扫描');
    await waitFor("document.querySelector('.phase-tag')?.textContent.trim() ?? ''", (phase) => phase.includes('定位病根'), `${gameCase.id} opens diagnosis after its evidence scan`);
    await viewportCheck(`${gameCase.id} diagnosis`);
    const rootCauseIds = [...new Set([gameCase.rootCause, ...(gameCase.rootCauses ?? [])])];
    if (keyboardMatrix && (gameCase.id === 'PC-155' || gameCase.id === 'PC-156')) {
      const scrolledToDiagram = await evaluate("(() => { const figure = document.querySelector(" + JSON.stringify(gameCase.id === 'PC-155' ? '.process-wait-graph' : '.process-scheduler-queue') + "); figure?.scrollIntoView({ block: 'center', behavior: 'instant' }); return Boolean(figure); })()");
      assert.equal(scrolledToDiagram, true, gameCase.id + ' process diagram must be available for a direct visual inspection');
      await captureEvidence(gameCase.id.toLowerCase() + '-process-visualization.png');
      await evaluate("window.scrollTo({ top: 0, behavior: 'instant' }); true");
    }    await captureEvidence(`${gameCase.id.toLowerCase()}-diagnosis.png`);
    if (!fullMatrixBehavior && rootCauseIds.length === 1) {
      const wrongChoice = gameCase.choices.find((choice) => choice.id !== rootCauseIds[0]);
      assert.ok(wrongChoice && gameCase.wrongFeedback[wrongChoice.id], `${gameCase.id} supplies feedback for a rejected diagnosis`);
      await click('.choice-block .choice-button', `submit a comparison diagnosis for ${gameCase.id}`, wrongChoice.label);
      const rejectedDiagnosis = await waitFor(
        "({ phase: document.querySelector('.phase-tag')?.textContent.trim() ?? '', notice: document.querySelector('.notice-box')?.textContent.trim() ?? '' })",
        (state) => state.phase.includes('定位病根') && state.notice.includes(gameCase.wrongFeedback[wrongChoice.id]),
        `${gameCase.id} explains why the comparison diagnosis is wrong`,
      );
      assert.ok(rejectedDiagnosis.notice.length > 0);
    }
    if (rootCauseIds.length > 1) {
      const firstRoot = rootCauseIds[0];
      const firstRootChoice = gameCase.choices.find((choice) => choice.id === firstRoot);
      assert.ok(firstRootChoice, `${gameCase.id} exposes first root cause ${firstRoot}`);
      await click('.choice-block .choice-button', `select only the first root cause for ${gameCase.id}`, firstRootChoice.label);
      await click('.diagnosis-submit', `submit an incomplete root set for ${gameCase.id}`, '提交组合诊断');
      const incompleteFeedback = await waitFor(
        "({ phase: document.querySelector('.phase-tag')?.textContent.trim() ?? '', notice: document.querySelector('.notice-box')?.textContent.trim() ?? '' })",
        (state) => state.phase.includes('定位病根') && /还没锁定全部病根|未确认/.test(state.notice),
        `${gameCase.id} blocks a partial root set and identifies the missing cause`,
      );
      assert.ok(incompleteFeedback.notice.length > 0);
      await captureEvidence(`${gameCase.id.toLowerCase()}-incomplete-diagnosis.png`);

      const falseLead = gameCase.choices.find((choice) => !rootCauseIds.includes(choice.id) && gameCase.wrongFeedback[choice.id]);
      assert.ok(falseLead, `${gameCase.id} provides a feedback path for an extra, non-root diagnosis`);
      await click('.choice-block .choice-button', `add a non-root diagnosis for ${gameCase.id}`, falseLead.label);
      await click('.diagnosis-submit', `submit an extra diagnosis for ${gameCase.id}`, '提交组合诊断');
      const extraFeedback = await waitFor(
        "({ phase: document.querySelector('.phase-tag')?.textContent.trim() ?? '', notice: document.querySelector('.notice-box')?.textContent.trim() ?? '' })",
        (state) => state.phase.includes('定位病根') && state.notice.includes(gameCase.wrongFeedback[falseLead.id]),
        `${gameCase.id} explains why the extra diagnosis is not a root cause`,
      );
      assert.ok(extraFeedback.notice.length > 0);
      await captureEvidence(`${gameCase.id.toLowerCase()}-extra-cause-rejected.png`);

      await click('.choice-block .choice-button', `remove the non-root diagnosis for ${gameCase.id}`, falseLead.label);
      for (const rootCauseId of rootCauseIds.slice(1)) {
        const rootChoice = gameCase.choices.find((choice) => choice.id === rootCauseId);
        assert.ok(rootChoice, `${gameCase.id} exposes root cause ${rootCauseId}`);
        await click('.choice-block .choice-button', `select missing root cause ${rootCauseId} for ${gameCase.id}`, rootChoice.label);
      }
      await click('.diagnosis-submit', `submit the complete root set for ${gameCase.id}`, '提交组合诊断');
      checks.push(`${gameCase.id}: incomplete and extra-root submissions remain in diagnosis with causal feedback; only the complete root set opens repair`);
    } else {
      for (const rootCauseId of rootCauseIds) {
        const rootChoice = gameCase.choices.find((choice) => choice.id === rootCauseId);
        assert.ok(rootChoice, `${gameCase.id} exposes root cause ${rootCauseId}`);
        await click('.choice-block .choice-button', `select root cause ${rootCauseId} for ${gameCase.id}`, rootChoice.label);
      }
      if (rootCauseIds.length > 1) await click('.diagnosis-submit', `submit the complete root set for ${gameCase.id}`, '提交组合诊断');
    }
    await waitFor("document.querySelector('.phase-tag')?.textContent.trim() ?? ''", (phase) => phase.includes('执行修复'), `${gameCase.id} opens the correct repair workflow`);
    await viewportCheck(`${gameCase.id} repair`);

    if (gameCase.maintenanceConsole) {
      const correctAction = gameCase.maintenanceConsole.actions.find((action) => action.correct);
      assert.ok(correctAction, `${gameCase.id} has an evidence-supported maintenance action`);
      if (!fullMatrixBehavior && focusCaseIds.includes(gameCase.id)) {
        const wrongAction = gameCase.maintenanceConsole.actions.find((action) => !action.correct);
        assert.ok(wrongAction, `${gameCase.id} includes a rejected maintenance action`);
        await click('.maintenance-action', `choose the unsafe or irrelevant action for ${gameCase.id}`, wrongAction.label);
        await click('.repair-card .primary-button', `submit the rejected action for ${gameCase.id}`, '执行所选处置并复测');
        const rejectedAction = await waitFor(
          "({ phase: document.querySelector('.phase-tag')?.textContent.trim() ?? '', notice: document.querySelector('.notice-box')?.textContent.trim() ?? '' })",
          (state) => state.phase.includes('执行修复') && state.notice.includes(wrongAction.feedback),
          `${gameCase.id} blocks the unsupported system change`,
        );
        assert.ok(rejectedAction.notice.length > 0);
      }
      await click('.maintenance-action', `choose the supported maintenance action for ${gameCase.id}`, correctAction.label);
      await click('.repair-card .primary-button', `apply the supported system repair for ${gameCase.id}`, '执行所选处置并复测');
      if (!fullMatrixBehavior && focusCaseIds.includes(gameCase.id)) checks.push(`${gameCase.id}: rejected a wrong diagnosis and unsafe/irrelevant system action before applying its supported virtual maintenance action`);
    } else if (gameCase.repair.workflow === 'in-place-service') {
      await click('.repair-card .primary-button', `complete the on-site airflow repair for ${gameCase.id}`, '完成原位维护并复测');
      if (!fullMatrixBehavior && focusCaseIds.includes(gameCase.id)) checks.push(`${gameCase.id}: rejected a wrong diagnosis, then completed the in-place mini-PC airflow repair without disassembly`);
    } else if (['PC-101', 'PC-102', 'PC-103'].includes(gameCase.id)) {
      const layout = await evaluate(`(() => {
        const panel = document.querySelector('.clinic-individual-repair');
        const card = panel?.closest('.repair-card');
        const button = panel?.querySelector('.primary-button');
        if (!panel || !card || !button) return null;
        const p = panel.getBoundingClientRect(), c = card.getBoundingClientRect(), b = button.getBoundingClientRect();
        return { panelWidth: p.width, cardWidth: c.width, buttonHeight: b.height, horizontalOverflow: panel.scrollWidth - panel.clientWidth };
      })()`);
      assert.ok(layout && layout.panelWidth >= layout.cardWidth - 30 && layout.buttonHeight >= 44 && layout.horizontalOverflow <= 1,
        `${gameCase.id} repair panel spans the card and remains readable: ${JSON.stringify(layout)}`);
      for (let index = 0; index < rootCauseIds.length; index += 1) {
        const root = rootCauseIds[index];
        const name = { memory: '内存', storage: '存储设备', cooling: '散热系统', psu: '电源', cpu: 'CPU 处理器', gpu: 'GPU 显卡' }[root];
        const action = { memory: '扩充内存容量', storage: '释放系统盘空间', cpu: '提升 CPU 处理能力', gpu: '调整纹理工作集' }[root];
        assert.ok(name, `${gameCase.id} has a named repair root`);
        if (gameCase.repair.workflow === 'hardware-bench') {
          await click('.clinic-individual-repair .primary-button', `remove ${root} for ${gameCase.id}`, `拆下 ${name}`);
          await waitFor("document.querySelector('.scene-caption-bottom')?.innerText ?? ''", (text) => text.includes(`${name} 已拆下`), `${gameCase.id} shows only the current part removed`);
          await captureEvidence(`${gameCase.id.toLowerCase()}-${root}-removed.png`);
          if (index === 0) {
            await waitFor(`(async () => { const db = await new Promise((resolve, reject) => { const r = indexedDB.open('pc-world'); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); }); const p = await new Promise((resolve, reject) => { const r = db.transaction('player-progress', 'readonly').objectStore('player-progress').get('local-player'); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); }); db.close(); return Boolean(p?.clinicCheckpoint?.partRemoved && p.clinicCheckpoint.gameCase.id === '${gameCase.id}'); })()`, Boolean, `${gameCase.id} persists the removed part`);
            await devtools.command('Page.reload', { ignoreCache: true });
            await waitFor("Boolean(document.querySelector('.clinic-individual-repair .primary-button')?.textContent.includes('维护并装回'))", Boolean, `${gameCase.id} restores the removed part`, 120_000);
          }
        }
        await click('.clinic-individual-repair .primary-button', `service ${root} for ${gameCase.id}`, gameCase.repair.workflow === 'hardware-bench' ? `维护并装回 ${name}` : action);
        await waitFor("document.querySelector('.clinic-individual-repair .action-card-label')?.textContent ?? ''", (text) => text.includes(`${index + 1}/${rootCauseIds.length}`), `${gameCase.id} records the individual repair`);
        await captureEvidence(`${gameCase.id.toLowerCase()}-${root}-serviced.png`);
        if (index === 0 && gameCase.id === 'PC-101') {
          await waitFor(`(async () => { const db = await new Promise((resolve, reject) => { const r = indexedDB.open('pc-world'); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); }); const p = await new Promise((resolve, reject) => { const r = db.transaction('player-progress', 'readonly').objectStore('player-progress').get('local-player'); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); }); db.close(); return p?.clinicCheckpoint?.gameCase.id === '${gameCase.id}' && p.clinicCheckpoint.servicedRootIds?.length === 1; })()`, Boolean, `${gameCase.id} saves the first repair`);
          await devtools.command('Page.reload', { ignoreCache: true });
          await waitFor("document.querySelector('.clinic-individual-repair .action-card-label')?.textContent ?? ''", (text) => text.includes('1/2'), `${gameCase.id} restores the first repair`, 120_000);
        }
      }
      await click('.clinic-individual-repair .primary-button', `finish the combined repair for ${gameCase.id}`, '全部处置完成');
      checks.push(`${gameCase.id}: repairs both causes individually before retest${gameCase.id === 'PC-101' ? '; first repair survives reload' : gameCase.id === 'PC-102' ? '; removed part survives reload' : ''}`);
    } else if (gameCase.repair.workflow === 'system-console') {
      await click('.repair-card .primary-button', `apply the documented virtual system repair for ${gameCase.id}`, '应用处置方案并复测');
    } else {
      const removeLabel = rootCauseIds.length > 1 ? '拆下全部病根部件' : '拆下并检查病因部件';
      await click('.repair-card .primary-button', `remove the diagnosed physical components for ${gameCase.id}`, removeLabel);
      if (gameCase.replacementPlan) {
        const compatiblePartId = gameCase.replacementPlan.compatiblePartIds[0];
        assert.ok(compatiblePartId, `${gameCase.id} defines a compatible replacement`);
        await waitFor(
          "[...document.querySelector('#spare-part-select')?.options ?? []].map((option) => option.value)",
          (ids) => ids.includes(compatiblePartId),
          `${gameCase.id} loads the compatible replacement into the spare picker`,
        );
        if (!fullMatrixBehavior) {
          const incompatiblePartId = gameCase.replacementPlan.optionPartIds.find((id) => !gameCase.replacementPlan.compatiblePartIds.includes(id));
          if (incompatiblePartId) {
            await evaluate(`(() => {
              const picker = document.querySelector('#spare-part-select');
              picker.value = ${JSON.stringify(incompatiblePartId)};
              picker.dispatchEvent(new Event('change', { bubbles: true }));
              return true;
            })()`);
            const rejection = await waitFor(
              "({className:document.querySelector('.spare-feedback')?.className ?? '',text:document.querySelector('.spare-feedback')?.textContent ?? '',installDisabled:document.querySelector('.repair-card .primary-button')?.disabled ?? false})",
              (state) => state.className.includes('spare-invalid') && state.text.includes(gameCase.replacementPlan.rejectionReasons[incompatiblePartId]) && state.installDisabled,
              `${gameCase.id} explains and blocks its incompatible replacement`,
            );
            assert.ok(rejection.installDisabled, `${gameCase.id} cannot install an incompatible replacement`);
            checks.push(`${gameCase.id}: rejected ${incompatiblePartId} with its stated mismatch before accepting the matched replacement`);
          }
        }
        await evaluate(`(() => {
          const picker = document.querySelector('#spare-part-select');
          picker.value = ${JSON.stringify(compatiblePartId)};
          picker.dispatchEvent(new Event('change', { bubbles: true }));
          return true;
        })()`);
        await waitFor("document.querySelector('.spare-feedback')?.className ?? ''", (className) => className.includes('spare-valid'), `${gameCase.id} accepts the compatible replacement`);
      }
      const requiredSafetyChecks = gameCase.repair.preRepairChecks ?? [];
      for (let index = 0; index < requiredSafetyChecks.length; index += 1) {
        await clickIndexed('.pre-repair-checks input[type="checkbox"]', index, `${gameCase.id} safety check ${index + 1}`);
      }
      if (requiredSafetyChecks.length > 0) {
        await waitFor(
          "[...document.querySelectorAll('.pre-repair-checks input[type=\"checkbox\"]')].filter((checkbox) => checkbox.checked).length",
          (count) => count === requiredSafetyChecks.length,
          `${gameCase.id} records every required repair safety check`,
        );
      }
      await click('.repair-card .primary-button', `install and secure the repair for ${gameCase.id}`, gameCase.replacementPlan ? '安装备件并装回' : '完成维护并装回');
    }

    await waitFor("document.querySelector('.phase-tag')?.textContent.trim() ?? ''", (phase) => phase.includes('运行复测'), `${gameCase.id} enters its fixed-load retest`);
    await viewportCheck(`${gameCase.id} retest`);
    await click('.result-preview .primary-button', `run the fixed-seed retest for ${gameCase.id}`, '开始复测');
    const completed = await waitFor(
      "({ phase: document.querySelector('.phase-tag')?.textContent.trim() ?? '', report: document.querySelector('.clinic-case-record')?.innerText ?? '' })",
      (state) => state.phase.includes('诊断完成') && state.report.includes(gameCase.id),
      `${gameCase.id} completes and renders its case report`,
      60_000,
    );
    assert.ok(completed.report.length > 0, `${gameCase.id} renders a non-empty teaching report`);
    await viewportCheck(`${gameCase.id} report`);
    await captureEvidence(`${gameCase.id.toLowerCase()}-report.png`);
    const saveStatus = await waitFor(
      "document.querySelector('.progress-caption')?.innerText ?? ''",
      (text) => text.includes('本机已保存') || text.includes('存档不可用'),
      `${gameCase.id} save status settles after report completion`,
      60_000,
    );
    assert.ok(saveStatus.includes('本机已保存'), `${gameCase.id} report must finish saving before IndexedDB verification: ${saveStatus}`);
    const report = await readReport(gameCase.id);
    assert.ok(report, `${gameCase.id} stores a report in IndexedDB`);
    if (expectedClinicContentVersion) assert.equal(report.contentVersion, expectedClinicContentVersion, `${gameCase.id} report pins the expected immutable content version`);
    for (const rootCauseId of rootCauseIds) assert.equal(report.parts.find((part) => part.condition === 'root' && part.id === rootCauseId)?.id, rootCauseId, `${gameCase.id} preserves root cause ${rootCauseId}`);
    const expectedWrongGuesses = rootCauseIds.length > 1 ? 2 : fullMatrixBehavior ? 0 : gameCase.maintenanceConsole && focusCaseIds.includes(gameCase.id) ? 2 : 1;
    assert.equal(report.wrongGuesses, expectedWrongGuesses, `${gameCase.id} preserves rejected choices in the score report`);
    const isBootRepair = Boolean(gameCase.initialMetrics.bootStatus && gameCase.initialMetrics.bootStatus !== '就绪');
    if (isBootRepair) {
      assert.notEqual(report.metrics.before.bootStatus, '就绪', `${gameCase.id} starts in a failed boot state`);
      assert.equal(report.metrics.after.bootStatus, '就绪', `${gameCase.id} recovers to a bootable state`);
      checks.push(`${gameCase.id}: same-platform POST recovers from ${report.metrics.before.bootStatus} to ${report.metrics.after.bootStatus}`);
    } else {
      assert.ok(report.metrics.after.fps >= gameCase.targetFps, `${gameCase.id} meets its post-repair target`);
    }
    if (gameCase.choices.some((choice) => gameCase.componentConditions[choice.id] === 'normal')) {
      assert.ok(report.parts.some((part) => part.condition === 'normal'), `${gameCase.id} records at least one healthy comparison part`);
    }
    reports.set(gameCase.id, report);
    console.log(`clinic matrix ${reports.size}/${gameCases.length}: ${gameCase.id} report saved and verified`);
    checks.push(isBootRepair
      ? `${gameCase.id}: same-seed POST retest reaches ${report.metrics.after.fps} FPS and persists before/after metrics, root cause, and healthy controls`
      : `${gameCase.id}: same-seed retest reaches ${report.metrics.after.fps} FPS, meets the ${gameCase.targetFps} FPS target, and persists before/after metrics, root cause, and healthy controls`);
  }

  if (blindDuelMatrix) {
    const evidenceRoot = path.join(projectRoot, 'docs/evidence/2026-12-14/clinic-mini-pc-blind-duel');
    await mkdir(evidenceRoot, { recursive: true });
    const capture = async (name) => {
      const screenshot = await devtools.command('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
      await writeFile(path.join(evidenceRoot, name), Buffer.from(screenshot.data, 'base64'));
    };
    const duelDialogText = () => evaluate("document.querySelector('.clinic-mini-blind-dialog')?.innerText ?? ''");
    const verifyBlindRound = async ({ expectedId, evidenceId, rootId }) => {
      await evaluate(`(() => { window.__clinicBlindDuelRandom = Math.random; Math.random = () => ${expectedId === 'PC-152' ? '0' : '0.999'}; return true; })()`);
      await click('[data-testid="clinic-mini-blind-start"]', `${expectedId} blind round begins`, '接收随机战情');
      await evaluate('Math.random = window.__clinicBlindDuelRandom; delete window.__clinicBlindDuelRandom; true');
      const secretDuringRound = await duelDialogText();
      assert.ok(!secretDuringRound.includes('PC-152') && !secretDuringRound.includes('PC-163'), `${expectedId} identity stays hidden during its blind round`);
      const scanSelector = `[data-testid="clinic-mini-blind-scan-${evidenceId}"]`;
      await click(scanSelector, `${expectedId} reads its decisive evidence`, evidenceId === 'clearance' ? '检查进风与排风净空' : '读取低矮鼓风机转速');
      const clue = await evaluate(`document.querySelector(${JSON.stringify(scanSelector)})?.innerText ?? ''`);
      assert.match(clue, expectedId === 'PC-152' ? /柜格|净空|回流/ : /700 RPM|低于/, `${expectedId} exposes the expected evidence without its identity`);
      await capture(`${expectedId.toLowerCase()}-blind-evidence.png`);
      const diagnosisLabel = rootId === 'case' ? '外部净空不足，热空气回流' : '低矮鼓风机转速或气流不足';
      await click(`[data-testid="clinic-mini-blind-diagnose-${rootId}"]`, `${expectedId} diagnosis`, diagnosisLabel);
      await click(`[data-testid="clinic-mini-blind-repair-${rootId}"]`, `${expectedId} minimum repair`, rootId === 'case' ? '把主机移到开放位置' : '断电后更换匹配的 45 mm');
      const result = await waitFor("document.querySelector('.clinic-mini-blind-results')?.innerText ?? ''", (text) => text.includes('盲测得分'), `${expectedId} settlement appears`);
      assert.match(result, new RegExp(`本局抽中：\\s*${expectedId}`), `${expectedId} identity is revealed after settlement`);
      assert.ok(result.includes(expectedId === 'PC-152' ? '外部净空不足' : '内部鼓风机'), `${expectedId} cause is revealed after settlement`);
      assert.ok(result.includes(expectedId === 'PC-152' ? 'PC-163' : 'PC-152'), 'both comparison identities are revealed after settlement');
      assert.match(result, /100\s*\/\s*100/, `${expectedId} clean one-scan route earns 100 points`);
    };

    await click('.clinic-mini-blind-launcher', 'open the optional blind-duel launcher', '热岛盲测');
    await waitFor("document.querySelector('.clinic-mini-blind-dialog')?.innerText ?? ''", (text) => text.includes('OPTIONAL REMATCH'), 'blind-duel dialog loads');
    const intro = await duelDialogText();
    assert.ok(!intro.includes('PC-152') && !intro.includes('PC-163'), 'intro seals both case IDs before the draw');
    assert.ok(!intro.includes('迷你主机挤进柜格') && !intro.includes('鼓风机老化'), 'intro seals both case names before the draw');
    await capture('blind-duel-intro.png');
    await verifyBlindRound({ expectedId: 'PC-152', evidenceId: 'clearance', rootId: 'case' });
    await capture('pc-152-blind-result.png');
    await click('[data-testid="clinic-mini-blind-again"]', 'start a new anonymous blind round', '再开一局');
    await waitFor("document.querySelector('.clinic-mini-blind-dialog')?.innerText ?? ''", (text) => text.includes('随机抽案'), 'the next round returns to sealed intro');
    await verifyBlindRound({ expectedId: 'PC-163', evidenceId: 'blower', rootId: 'fan' });
    await capture('pc-163-blind-result.png');
    const savedBlindScore = await waitFor(`(async () => {
      const db = await new Promise((resolve, reject) => { const request = indexedDB.open('pc-world'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
      const progress = await new Promise((resolve, reject) => { const request = db.transaction('player-progress', 'readonly').objectStore('player-progress').get('local-player'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
      db.close(); return progress?.bestScores?.['clinic-blind-mini-pc'] ?? null;
    })()`, (score) => score === 100, 'isolated blind-duel best score saves to IndexedDB');
    assert.equal(savedBlindScore, 100, 'the blind duel saves its score under its own local key');
    checks.push('mini-PC blind duel hides case IDs/names until settlement, plays both random branches from case evidence, reveals the comparison, and saves its isolated best score');
  }

  await devtools.command('Page.reload', { ignoreCache: true });
  await waitFor('Boolean(document.querySelector("nav.game-mode-nav button[aria-controls=\\"game-mode-overflow\\"]:not(:disabled)"))', Boolean, 'the six completed cases survive a browser refresh', 60_000);
  for (const [caseId, expected] of reports) assert.deepEqual(await readReport(caseId), expected, `${caseId} report is unchanged after refresh`);
  checks.push(`all ${reports.size} saved clinic reports survive a fresh page load without metric or score drift`);
  assert.deepEqual(browserErrors, [], `browser must not throw runtime exceptions: ${browserErrors.join(' | ')}`);
  const repairWorkflows = gameCases.reduce((counts, gameCase) => ({ ...counts, [gameCase.repair.workflow]: (counts[gameCase.repair.workflow] ?? 0) + 1 }), {});
  console.log(JSON.stringify({
    status: 'passed',
    scope: blindDuelMatrix ? 'blind-duel' : allCaseMatrix ? 'all-cases' : process.argv.includes('--case-slice-clean') ? 'selected-cases-full-matrix-behavior' : requestedCaseIds.length ? 'selected-cases' : 'focus-cases',
    inputMode: keyboardMatrix ? 'Tab + Enter/Space' : desktopMatrix ? 'CDP mouse' : 'DOM click',
    viewport: viewportProfile.label,
    caseCount: caseIds.length,
    cases: caseIds,
    keyboardTabStops: keyboardMatrix ? keyboardTabStops : undefined,
    repairWorkflows,
    checks,
    browserErrors,
    browserWarnings,
  }, null, 2));
} finally {
  await closeBrowserAndProfile();
}

if (cleanupError) throw cleanupError;
console.log(JSON.stringify({ cleanup: {
  edgeClosed: !processStillRunning(edge),
  previewClosed: !processStillRunning(webProcess),
  profileRemoved: profile ? !existsSync(profile) : true,
} }));



