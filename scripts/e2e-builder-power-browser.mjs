import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer as createTcpServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';
import { createServer } from 'vite';

let webOrigin = process.env.PCWORLD_BROWSER_TEST_WEB;
let isolatedVite;
const challengeId = 'BUILD-POWER-001';
const browserPath = [
  process.env.PCWORLD_BROWSER_EXECUTABLE,
  process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Google', 'Chrome', 'Application', 'chrome.exe'),
  process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'Google', 'Chrome', 'Application', 'chrome.exe'),
  process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
  process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
].filter(Boolean).find(existsSync);
if (!browserPath) throw new Error('Chrome or Microsoft Edge is required for the isolated builder power challenge.');

let browser;
let devtools;
let profile;
let cleanupError;
const checks = [];
const browserErrors = [];
const evidenceDirectory = path.resolve('docs/evidence/2026-12-13', `builder-power-${new Date().toISOString().replaceAll(':', '-').replaceAll('.', '-')}`);

async function reservePort() {
  const server = createTcpServer();
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not allocate a browser debugging port.');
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
    if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
      const detail = message.params.args?.map((item) => item.value ?? item.description ?? '').join(' ');
      if (!/Failed to load resource: the server responded with a status of 404 \(Not Found\)/i.test(detail)) browserErrors.push(detail);
    }
    if (!pending.has(message.id)) return;
    const item = pending.get(message.id);
    pending.delete(message.id);
    clearTimeout(item.timer);
    if (message.error) item.reject(new Error(message.error.message));
    else item.resolve(message.result);
  });
  function command(method, params = {}) {
    const id = ++nextId;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { pending.delete(id); reject(new Error(`CDP timeout: ${method}`)); }, 60000);
      pending.set(id, { resolve, reject, timer });
      socket.send(JSON.stringify({ id, method, params }));
    });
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
  const tail = await evaluate("document.body?.innerText.slice(-1000) ?? ''").catch(() => '');
  throw new Error(`${label} timed out; last=${JSON.stringify(value)}; page=${JSON.stringify(tail)}; errors=${JSON.stringify(browserErrors.slice(-8))}`);
}

async function click(selector, label, text = '') {
  const clicked = await evaluate(`(() => {
    const button = [...document.querySelectorAll(${JSON.stringify(selector)})].find((item) => !item.disabled &&
      (item.textContent.includes(${JSON.stringify(text)}) || item.getAttribute('aria-label')?.includes(${JSON.stringify(text)})));
    if (!button) return false;
    button.click();
    return true;
  })()`);
  assert.equal(clicked, true, `button unavailable: ${label}`);
}

async function selectValue(selector, value) {
  const changed = await evaluate(`(() => {
    const select = document.querySelector(${JSON.stringify(selector)});
    if (!select || ![...select.options].some((option) => option.value === ${JSON.stringify(value)})) return false;
    select.value = ${JSON.stringify(value)};
    select.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`);
  assert.equal(changed, true, `could not select ${value} in ${selector}`);
}

async function readProgress(expression) {
  return evaluate(`(async () => {
    const db = await new Promise((resolve, reject) => { const request = indexedDB.open('pc-world'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
    const progress = await new Promise((resolve, reject) => { const request = db.transaction('player-progress', 'readonly').objectStore('player-progress').get('local-player'); request.onsuccess = () => resolve(request.result ?? null); request.onerror = () => reject(request.error); });
    db.close();
    return progress ? (${expression}) : null;
  })()`);
}

async function derivePassingBuild(id) {
  return evaluate(`(async () => {
    const [hardware, rules] = await Promise.all([import('/src/content/hardware.ts'), import('/src/simulation/build-compatibility.ts')]);
    const challenge = hardware.buildChallenges.find((item) => item.id === ${JSON.stringify(id)});
    if (!challenge) return null;
    const categories = hardware.getBuildCategories(challenge);
    let selection = { ...hardware.getDefaultBuildSelection(${JSON.stringify(id)}) };
    const valueOf = (report) => (report.passed ? 1000000 : 0) - report.issues.length * 10000 + report.score;
    for (let round = 0; round < categories.length + 2; round += 1) {
      let changed = false;
      for (const category of categories) {
        let best = selection;
        let score = valueOf(rules.evaluateBuild(selection, challenge, hardware.CURRENT_HARDWARE_CATALOG_VERSION));
        for (const part of hardware.getBuildParts(category.id)) {
          const candidate = { ...selection, [category.id]: part.id };
          const value = valueOf(rules.evaluateBuild(candidate, challenge, hardware.CURRENT_HARDWARE_CATALOG_VERSION));
          if (value > score) { best = candidate; score = value; }
        }
        if (best !== selection) { selection = best; changed = true; }
      }
      const report = rules.evaluateBuild(selection, challenge, hardware.CURRENT_HARDWARE_CATALOG_VERSION);
      if (report.passed) return { challenge, selection, report, contentVersion: hardware.CURRENT_HARDWARE_CATALOG_VERSION, categories };
      if (!changed) break;
    }
    return { challenge, selection, report: rules.evaluateBuild(selection, challenge, hardware.CURRENT_HARDWARE_CATALOG_VERSION), contentVersion: hardware.CURRENT_HARDWARE_CATALOG_VERSION, categories };
  })()`);
}

async function applySelection(candidate) {
  for (const category of candidate.categories) await selectValue('#part-' + category.id, candidate.selection[category.id]);
  return waitFor(`document.querySelector('.builder-report-heading .report-pass-pill')?.textContent.trim()`, (value) => value === '全部通过', 'the selected configuration passes local compatibility rules');
}

async function assertNoOverflow(width) {
  const layout = await evaluate('({ viewport: innerWidth, document: document.documentElement.scrollWidth, body: document.body.scrollWidth })');
  assert.ok(layout.document <= width + 1 && layout.body <= width + 1, `${width}px builder overflows: ${JSON.stringify(layout)}`);
  return layout;
}

async function saveElementScreenshot(name, selector) {
  if (process.argv.includes('--no-screenshots')) return;
  const rect = await evaluate(`(() => {
    const element = document.querySelector(${JSON.stringify(selector)});
    if (!element) return null;
    element.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
    const box = element.getBoundingClientRect();
    return { x: box.x + scrollX, y: box.y + scrollY, width: box.width, height: box.height, scale: 1 };
  })()`);
  assert.ok(rect?.width > 0 && rect?.height > 0, `screenshot element missing: ${selector}`);
  const image = await devtools.command('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: rect });
  await mkdir(evidenceDirectory, { recursive: true });
  await writeFile(path.join(evidenceDirectory, name), Buffer.from(image.data, 'base64'));
}

async function capture3dCableHit(categoryId) {
  await evaluate("document.querySelector('.assembly-stage-world canvas')?.scrollIntoView({ block: 'center', behavior: 'instant' })");
  const ratios = [];
  const rear = await evaluate("document.querySelector('.assembly-rear-toggle')?.getAttribute('aria-pressed') === 'true' && innerWidth > 900");
  if (rear) {
    for (const y of [0.28, 0.32, 0.36, 0.4, 0.44, 0.48, 0.52, 0.56, 0.60, 0.64, 0.68, 0.72]) {
      for (const x of [0.38, 0.42, 0.46, 0.50, 0.54, 0.58, 0.62]) ratios.push([x, y]);
    }
  }
  if (!rear)
  for (const y of [0.38, 0.40, 0.42, 0.45, 0.48, 0.52, 0.56, 0.60, 0.64, 0.68]) {
    for (const x of [0.48, 0.485, 0.49, 0.495, 0.50, 0.505, 0.51, 0.515, 0.52]) ratios.push([x, y]);
  }
  let samples = 0;
  for (const [rx, ry] of ratios) {
    await evaluate("document.querySelector('.assembly-stage-world canvas')?.scrollIntoView({ block: 'center', behavior: 'instant' })");
    const point = await evaluate(`(() => { const r = document.querySelector('.assembly-stage-world canvas')?.getBoundingClientRect(); return r ? { x: r.x + r.width * ${rx}, y: r.y + r.height * ${ry}, left: r.left, top: r.top, right: r.right, bottom: r.bottom, viewportHeight: innerHeight } : null; })()`);
    if (!point || point.x < point.left || point.x > point.right || point.y < point.top || point.y > point.bottom || point.y < 0 || point.y > point.viewportHeight) continue;
    await devtools.command('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x, y: point.y });
    await devtools.command('Input.dispatchMouseEvent', { type: 'mousePressed', x: point.x, y: point.y, button: 'left', clickCount: 1 });
    await devtools.command('Input.dispatchMouseEvent', { type: 'mouseReleased', x: point.x, y: point.y, button: 'left', clickCount: 1 });
    samples += 1;
    await new Promise((resolve) => setTimeout(resolve, 25));
    const focused = await evaluate(`document.querySelector('.assembly-installed-list [data-component-id="${categoryId}"]')?.getAttribute('aria-pressed') === 'true'`);
    if (focused) return { samples, ratio: { x: rx, y: ry }, point: { x: Math.round(point.x), y: Math.round(point.y) } };
  }
  return { samples, point: null };
}

async function startBrowser() {
  const port = await reservePort();
  profile = await mkdtemp(path.join(path.resolve(os.tmpdir()), 'pcw-builder-power-'));
  browser = spawn(browserPath, [
    '--headless=new', '--no-first-run', '--disable-extensions', '--disable-background-mode',
    '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader',
    '--disable-breakpad', '--disable-crash-reporter', '--disable-features=Crashpad',
    '--remote-debugging-port=' + port, '--user-data-dir=' + profile, 'about:blank',
  ], { windowsHide: true, stdio: 'ignore' });
  for (let attempt = 0; attempt < 400; attempt += 1) {
    if (browser.exitCode !== null) throw new Error('Isolated browser exited before DevTools was ready.');
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/list`);
      if (response.ok) {
        const page = (await response.json()).find((item) => item.type === 'page' && item.webSocketDebuggerUrl);
        if (page) {
          devtools = connectDevTools(page.webSocketDebuggerUrl.replace('localhost', '127.0.0.1'));
          await devtools.ready;
          await devtools.command('Runtime.enable');
          await devtools.command('Page.enable');
          await devtools.command('Network.enable');
          return;
        }
      }
    } catch { /* The browser is still starting. */ }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('Isolated browser DevTools did not become ready.');
}

try {
  if (!webOrigin) {
    const webPort = await reservePort();
    isolatedVite = await createServer({ server: { host: '127.0.0.1', port: webPort, strictPort: true }, logLevel: 'warn' });
    await isolatedVite.listen();
    const address = isolatedVite.httpServer.address();
    assert.ok(address && typeof address !== 'string');
    webOrigin = `http://127.0.0.1:${address.port}`;
  }
  const latest = await fetch(webOrigin + '/api/content/latest', { signal: AbortSignal.timeout(10_000), headers: { Accept: 'application/json' }, cache: 'no-store' });
  assert.equal(latest.ok, true, 'the local API must publish the current build content');
  const release = (await latest.json()).release;
  assert.ok(release?.content_version, 'the published content version must be available');
  const world = release.manifest_json.worlds.find((item) => item.type === 'builder' && item.id === challengeId.toLowerCase());
  assert.ok(world?.sha256, 'the published power-cabling challenge must be in the latest manifest');
  const documentResponse = await fetch(`${webOrigin}/api/content/${encodeURIComponent(release.content_version)}/worlds/${encodeURIComponent(challengeId.toLowerCase())}`, { signal: AbortSignal.timeout(10_000), cache: 'no-store' });
  assert.equal(documentResponse.ok, true, 'the published power challenge must be readable');
  const publishedDocument = await documentResponse.json();
  assert.equal(publishedDocument.contentHash, world.sha256, 'power challenge document hash must match the manifest');

  await startBrowser();
  await devtools.command('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await devtools.command('Page.addScriptToEvaluateOnNewDocument', { source: `if(location.origin===${JSON.stringify(new URL(webOrigin).origin)}){ performance.setResourceTimingBufferSize(5000); localStorage.setItem('pc-world.render-quality.v1','performance'); }` });
  await devtools.command('Page.navigate', { url: webOrigin + '/' });
  await waitFor(`Boolean(document.querySelector(${JSON.stringify('nav.game-mode-nav button[aria-label="整机挑战"]:not(:disabled)')}))`, Boolean, 'the isolated game profile becomes ready', 60_000);
  assert.equal(await readProgress('progress'), null, 'the Edge profile must begin without existing player data');
  const campaignBaseline = await evaluate("(async()=>{const {createEmptyProgress}=await import('/src/storage/local-progress.ts');return createEmptyProgress('PC-014').sharedComputer})()");

  await click('nav.game-mode-nav button[aria-label="整机挑战"]', 'open the builder');
  await waitFor('Boolean(document.querySelector(".builder-layout"))', Boolean, 'builder UI opens');
  const starter = await derivePassingBuild('BUILD-1080P-001');
  assert.equal(starter.report.passed, true, 'starter unlock fixture must pass current deterministic rules');
  await applySelection(starter);
  await click('.builder-report-footer button.primary-button', 'complete the prerequisite challenge', '提交整机方案');
  await waitFor("document.querySelector('.builder-progress-card strong')?.textContent.trim()", (value) => value === '练习配置已通过', 'starter completion unlocks the power challenge');
  const starterSave = await waitFor(`(async () => {
    const db = await new Promise((resolve, reject) => { const request = indexedDB.open('pc-world'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
    const progress = await new Promise((resolve, reject) => { const request = db.transaction('player-progress', 'readonly').objectStore('player-progress').get('local-player'); request.onsuccess = () => resolve(request.result ?? null); request.onerror = () => reject(request.error); });
    db.close();
    return progress ? { sharedComputer: progress.sharedComputer, ids: progress.builderCompletedChallengeIds } : null;
  })()`, (value) => value?.ids?.includes('BUILD-1080P-001'), 'starter completion persists and unlocks the power challenge');
  assert.ok(starterSave.ids.includes('BUILD-1080P-001'), JSON.stringify(starterSave));
  assert.deepEqual(starterSave.sharedComputer, campaignBaseline, 'starter challenge must not modify the campaign computer');
  checks.push('Used an isolated, rule-derived starter completion only to unlock the power-cabling UI challenge.');

  await click(`.builder-challenge-switch button[data-challenge-id="${challengeId}"]`, 'open power cabling challenge');
  const currentChallenge = await waitFor("document.querySelector('.builder-case-id span')?.textContent.trim()", (value) => value === challengeId, 'power challenge loads in the UI');
  assert.equal(currentChallenge, challengeId);
  const candidate = await derivePassingBuild(challengeId);
  assert.equal(candidate.challenge.id, challengeId);
  assert.equal(candidate.report.passed, true, 'current published power configuration must satisfy the local rules: ' + JSON.stringify(candidate.report.issues));
  assert.equal(publishedDocument.document.challenge.id, challengeId);
  const uiContentVersion = await waitFor("document.querySelector('.builder-content-version')?.textContent.trim() ?? ''", (value) => value.includes(release.content_version), 'builder UI loads the published content version');
  assert.ok(uiContentVersion.includes(release.content_version), `builder UI must display ${release.content_version}; saw ${uiContentVersion}`);

  const powerSelector = '#part-powerCabling';
  assert.ok(await evaluate(`Boolean(document.querySelector(${JSON.stringify(powerSelector)}))`), 'power challenge exposes the cable harness selection');
  await applySelection(candidate);
  await selectValue(powerSelector, 'power-cables-missing-24pin');
  await waitFor(`({ issue: document.querySelector('.issue-list')?.innerText ?? '', warning: document.querySelector('.assembly-installed-list [data-component-id="powerCabling"]')?.getAttribute('aria-label') ?? '', blocked: document.querySelector('.builder-report-footer .primary-button')?.disabled ?? false })`,
    (value) => value?.issue.includes('ATX 24-pin 主供电未连接') && value.warning.includes('冲突') && value.blocked,
    'missing mainboard power blocks delivery and marks the 3D cable slot red');
  await waitFor(`performance.getEntriesByType('resource').filter(e => /\\.glb(?:\\?|$)/.test(e.name) && e.responseEnd > 0).map(e => e.name)`,
    (entries) => entries?.some(name => name.includes('real-pc-v42-staging/powerCabling.glb')) && entries.length >= 11,
    'all actual ATX model resources finish loading before direct picking', 90000);
  await click('.assembly-installed-list [data-component-id="memory"]', 'begin from memory');
  await click('.assembly-rear-toggle', 'open the cable side of the actual ATX case');
  await waitFor("document.querySelector('.assembly-stage-world-real canvas')?.dataset.harnessView", v=>v==='ready', 'actual cable geometry drawn', 60000);
  assert.equal(await evaluate("document.querySelector('.assembly-installed-list [data-component-id=powerCabling]')?.getAttribute('aria-pressed')"), 'false');
  await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))');
  await saveElementScreenshot('builder-power-conflict-desktop.png', '.builder-assembly-stage');
  const cableHit = await capture3dCableHit('powerCabling');
  assert.ok(cableHit.point, `a direct mouse hit on a 3D power cable must focus its selector; sampled ${cableHit.samples} visible points`);
  await waitFor("({ id: document.activeElement?.id, label: document.activeElement?.getAttribute('aria-label') })", (value) =>
    value?.id === 'builder-stage-part-select' && value.label === '装配舱选件：电源线束', 'direct 3D cable click focuses the matching in-stage selector');
  checks.push(`Missing ATX 24-pin produced the safety explanation and red cable conflict, then a direct 3D cable click focused the harness selector (${JSON.stringify(cableHit.point)}).`);

  await evaluate("document.querySelector('.build-part-trial summary')?.click()");
  const trialBaseline = await evaluate("({ installed: document.querySelector('#builder-stage-part-select')?.value, score: document.querySelector('.builder-report-total strong')?.textContent })");
  assert.equal(trialBaseline.installed, 'power-cables-missing-24pin');
  await selectValue('#build-part-trial-select', candidate.selection.powerCabling);
  const trial = await waitFor("({ text: document.querySelector('.build-part-trial-result')?.textContent ?? '', installed: document.querySelector('#builder-stage-part-select')?.value, score: document.querySelector('.builder-report-total strong')?.textContent, enabled: !document.querySelector('.build-part-trial button')?.disabled })",
    (value) => value?.enabled && value.text.includes('解决'), 'trial shows resolved conflicts before applying');
  assert.equal(trial.installed, trialBaseline.installed, 'preview must not change installed parts');
  assert.equal(trial.score, trialBaseline.score, 'preview must not change the live score');
  await evaluate("document.querySelector('.build-part-trial button')?.click()");
  await waitFor("document.querySelector('#builder-stage-part-select')?.value", (value) => value === candidate.selection.powerCabling, 'confirmed trial installs the cable');
  await saveElementScreenshot('builder-power-repaired-desktop.png', '.builder-assembly-stage');
  await click('.assembly-rear-toggle', 'return to the front view');
  await selectValue('#builder-stage-part-select', 'power-cables-missing-24pin');
  await waitFor("document.querySelector('#builder-stage-part-select')?.value", (value) => value === 'power-cables-missing-24pin', 'restore cable conflict for remaining checks');
  checks.push('Trial preview resolved the cable conflict without changing the installed part or live score; confirmation installed the candidate.');

  let mobileEvidence = {};
  if (!process.argv.includes('--pc-only')) {
  await devtools.command('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await devtools.command('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await devtools.command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await evaluate('window.scrollTo({ top: 0, left: 0, behavior: "instant" })');
  const mobileLayout = await assertNoOverflow(390);
  await evaluate("document.querySelector('[data-component-id=case]')?.click()");
  await waitFor("document.querySelector('#builder-stage-part-select')?.getAttribute('aria-label') ?? ''", (value) => value.includes('机箱'), 'mobile mode shows an inline part picker inside the assembly stage');
  await evaluate("document.querySelector('.assembly-panel-toggle[aria-pressed=false]')?.click()");
  await waitFor("document.querySelector('.assembly-panel-toggle')?.getAttribute('aria-pressed')", (value) => value === 'true', 'open the side panel to expose the cable');
  const phoneCableHit = await capture3dCableHit('powerCabling');
  assert.ok(phoneCableHit.point, `a phone-sized 3D cable hit must focus the harness selector; sampled ${phoneCableHit.samples} visible points`);
  await evaluate("document.querySelector('[data-component-id=case]')?.click()");
  await waitFor("document.querySelector('#builder-stage-part-select')?.getAttribute('aria-label') ?? ''", (value) => value.includes('机箱'), 'phone test resets the focus before touching the cable');
  await evaluate("document.querySelector('.assembly-panel-toggle[aria-pressed=false]')?.click(); document.querySelector('.assembly-stage-world canvas')?.scrollIntoView({ block: 'center', behavior: 'instant' })");
  await waitFor("document.querySelector('.assembly-panel-toggle')?.getAttribute('aria-pressed')", (value) => value === 'true', 'reopen the panel before the touch hit');
  const phoneTouchPoint = await evaluate(`(() => { const r=document.querySelector('.assembly-stage-world canvas')?.getBoundingClientRect(); return r ? {x:r.x+r.width*${phoneCableHit.ratio.x},y:r.y+r.height*${phoneCableHit.ratio.y},top:r.top,bottom:r.bottom} : null; })()`);
  assert.ok(phoneTouchPoint?.x >= 0 && phoneTouchPoint.x <= 390 && phoneTouchPoint.y >= phoneTouchPoint.top && phoneTouchPoint.y <= phoneTouchPoint.bottom && phoneTouchPoint.y <= 844, `the power cable touch point must be visible on the 390px stage: ${JSON.stringify(phoneTouchPoint)}`);
  await devtools.command('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: phoneTouchPoint.x, y: phoneTouchPoint.y, radiusX: 3, radiusY: 3, force: 1, id: 1 }] });
  await devtools.command('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await waitFor("document.querySelector('[data-component-id=powerCabling]')?.getAttribute('aria-pressed') === 'true' && document.querySelector('#builder-stage-part-select')?.getAttribute('aria-label')?.includes('线束')", Boolean, 'touching the 3D cable opens its picker without leaving the model');
  const mobileConflict = await evaluate(`(() => {const box=(selector)=>{const e=document.querySelector(selector);if(!e)return null;const r=e.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,bottom:r.bottom,visible:r.width>0&&r.height>0&&r.bottom>0&&r.y<innerHeight}};const picker=document.querySelector('#builder-stage-part-select');const r=picker?.getBoundingClientRect();const hit=r?document.elementFromPoint(r.x+r.width/2,r.y+r.height/2):null;return {scrollY,stage:box('.builder-assembly-stage'),model:box('.assembly-stage-world'),picker:box('.assembly-focus-picker'),pickerHeight:r?.height,pickerCenterHits:Boolean(hit&&(hit===picker||picker?.contains(hit))),selected:picker?.value,reducedMotion:matchMedia('(prefers-reduced-motion: reduce)').matches,issue:document.querySelector('.assembly-focus-picker-heading span')?.textContent.trim(),detail:document.querySelector('.assembly-focus-picker-detail')?.textContent.trim()}})()`);
  assert.ok(mobileConflict.stage?.visible && mobileConflict.model?.visible && mobileConflict.picker?.visible, `power model, conflict and picker must remain in the 390px viewport: ${JSON.stringify(mobileConflict)}`);
  assert.ok(mobileConflict.pickerHeight >= 44 && mobileConflict.pickerCenterHits && mobileConflict.reducedMotion, `the power picker must be ≥44px, hit-testable and motion-safe: ${JSON.stringify(mobileConflict)}`);
  assert.ok(mobileConflict.issue.includes('24-pin') && mobileConflict.detail.includes('ATX 24-pin'), `the same-screen power explanation must identify the missing connector: ${JSON.stringify(mobileConflict)}`);
  const mobileConflictScreenshot = await devtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await mkdir(evidenceDirectory, { recursive: true });
  await writeFile(path.join(evidenceDirectory, 'builder-power-mobile-cable-conflict.png'), Buffer.from(mobileConflictScreenshot.data, 'base64'));
  await selectValue('#builder-stage-part-select', candidate.selection.powerCabling);
  const mobileCorrected = await waitFor(`({issues:document.querySelector('.issue-list')?.innerText??'',status:document.querySelector('.builder-report-heading .report-pass-pill')?.textContent.trim(),slot:document.querySelector('[data-component-id=powerCabling]')?.getAttribute('aria-label'),selected:document.querySelector('#builder-stage-part-select')?.value})`,
    (value) => value?.status === '全部通过' && !value.issues.includes('ATX 24-pin 主供电未连接') && value.selected === candidate.selection.powerCabling, 'correcting the cable in the stage picker immediately clears the power issue');
  assert.ok(mobileCorrected.slot.includes('已安装') && !mobileCorrected.slot.includes('冲突'));
  const mobileCorrectedScreenshot = await devtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await writeFile(path.join(evidenceDirectory, 'builder-power-mobile-cable-corrected.png'), Buffer.from(mobileCorrectedScreenshot.data, 'base64'));
  const mobilePostCta = await evaluate(`(() => {const b=document.querySelector('.builder-report-footer .primary-button');b?.scrollIntoView({block:'center',behavior:'instant'});if(!b)return null;const r=b.getBoundingClientRect();const stage=document.querySelector('.builder-assembly-stage')?.getBoundingClientRect();const model=document.querySelector('.assembly-stage-world')?.getBoundingClientRect();const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return {x:r.x,y:r.y,width:r.width,height:r.height,visible:r.width>0&&r.height>0,disabled:b.disabled,hitTarget:Boolean(hit&&(hit===b||b.contains(hit))),stage:stage?{top:stage.top,bottom:stage.bottom}:null,model:model?{top:model.top,bottom:model.bottom}:null}})()`);
  assert.ok(mobilePostCta?.visible && mobilePostCta.width >= 44 && mobilePostCta.height >= 44 && mobilePostCta.hitTarget && !mobilePostCta.disabled, `mobile POST action must be touchable beside the sticky assembly: ${JSON.stringify(mobilePostCta)}`);
  assert.ok(mobilePostCta.stage?.top <= 1 && mobilePostCta.stage.bottom <= mobilePostCta.y && mobilePostCta.model?.top >= 0 && mobilePostCta.model.bottom <= 844, `the sticky 3D model must remain fully visible without covering the POST control: ${JSON.stringify(mobilePostCta)}`);
  await devtools.command('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: mobilePostCta.x + mobilePostCta.width / 2, y: mobilePostCta.y + mobilePostCta.height / 2 }] });
  await devtools.command('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  const mobileSelfCheck = await waitFor(`({post:document.querySelector('.assembly-stage-status')?.textContent.trim(),completion:document.querySelector('.builder-progress-card strong')?.textContent.trim(),score:document.querySelector('.builder-report-total strong')?.textContent.trim()})`,
    (value) => value?.post?.includes('POST 已通过') && value.completion === '线束挑战已通过', 'the 390px touch submission runs POST while the assembly remains visible');
  assert.equal(Number(mobileSelfCheck.score.split('/')[0].trim()), candidate.report.score, 'mobile touch POST must score the same full configuration as the rule-derived desktop setup');
  await evaluate("document.querySelector('.builder-report-footer .primary-button')?.scrollIntoView({block:'end',behavior:'instant'})");
  const mobilePostAfter = await evaluate(`(() => {const box=(selector)=>{const e=document.querySelector(selector);if(!e)return null;const r=e.getBoundingClientRect();return {top:r.top,bottom:r.bottom,visible:r.width>0&&r.height>0&&r.bottom>0&&r.top<innerHeight}};return {viewport:innerHeight,stage:box('.builder-assembly-stage'),model:box('.assembly-stage-world'),picker:box('.assembly-focus-picker'),cta:box('.builder-report-footer .primary-button')}})()`);
  assert.ok(mobilePostAfter.stage?.visible && mobilePostAfter.model?.visible && mobilePostAfter.cta?.visible && mobilePostAfter.cta.top >= 0 && mobilePostAfter.cta.bottom <= mobilePostAfter.viewport + 1, `the POST result viewport must keep the 3D assembly and the full action visible: ${JSON.stringify(mobilePostAfter)}`);
  const mobilePostScreenshot = await devtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await writeFile(path.join(evidenceDirectory, 'builder-power-mobile-post-passed.png'), Buffer.from(mobilePostScreenshot.data, 'base64'));
  checks.push(`390px touch: cable hit at ${JSON.stringify(phoneTouchPoint)}, corrected in place, then POST passed with the visible, unobscured 3D assembly; reduced motion ${mobileConflict.reducedMotion}.`);
  const cta = await evaluate(`(() => { const b=document.querySelector('.builder-report-footer .primary-button'); b?.scrollIntoView({block:'center',behavior:'instant'}); if(!b)return null; const r=b.getBoundingClientRect(); const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2); return {x:r.x,y:r.y,width:r.width,height:r.height,visible:r.width>0&&r.height>0,disabled:b.disabled,hitTarget:Boolean(hit&&(hit===b||b.contains(hit)))}; })()`);
  assert.ok(cta?.visible && cta.width >= 44 && cta.height >= 44 && cta.x >= 0 && cta.x + cta.width <= 390 && cta.hitTarget, `390px submit CTA must remain visible, at least 44px, and win its center hit test: ${JSON.stringify(cta)}`);
  await saveElementScreenshot('builder-power-conflict-390-stage.png', '.builder-assembly-stage');
  await saveElementScreenshot('builder-power-conflict-390-report.png', '.builder-report-panel');
  const mobileScreenshot = await devtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await mkdir(evidenceDirectory, { recursive: true });
  await writeFile(path.join(evidenceDirectory, 'builder-power-conflict-390-viewport.png'), Buffer.from(mobileScreenshot.data, 'base64'));
  checks.push(`390px: ${JSON.stringify(mobileLayout)}, submit target ${JSON.stringify(cta)}; conflict and assembly stage screenshots saved.`);
  mobileEvidence = { mobileLayout, cta, phoneCableHit, phoneTouchPoint, mobileConflict, mobileCorrected, mobilePostCta, mobileSelfCheck, mobilePostAfter };
  }

  await devtools.command('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await devtools.command('Emulation.setTouchEmulationEnabled', { enabled: false });
  await devtools.command('Emulation.setEmulatedMedia', { features: [] });
  await applySelection(candidate);
  const passed = await evaluate(`({ issues: document.querySelector('.issue-list')?.innerText ?? '', status: document.querySelector('.builder-report-heading .report-pass-pill')?.textContent.trim(), cable: document.querySelector('.assembly-installed-list [data-component-id="powerCabling"]')?.getAttribute('aria-label'), disabled: document.querySelector('.builder-report-footer .primary-button')?.disabled })`);
  assert.equal(passed.status, '全部通过');
  assert.equal(passed.disabled, false);
  assert.ok(passed.cable.includes('已安装'));
  assert.equal(passed.issues, '');
  // The preceding 390px touch path already POSTed this same valid selection.
  // Its CTA label can vary after the first successful delivery, so activate the
  // currently enabled primary action without assuming its pre-submit wording.
  await click('.builder-report-footer button.primary-button', 'deliver the safe computer build');
  const result = await waitFor(`({ post: document.querySelector('.assembly-stage-status')?.textContent.trim(), completion: document.querySelector('.builder-progress-card strong')?.textContent.trim(), score: document.querySelector('.builder-report-total strong')?.textContent.trim() })`,
    (value) => value?.post?.includes('POST 已通过') && value.completion === '线束挑战已通过', 'successful build runs the POST self-check and records the challenge');
  await saveElementScreenshot('builder-power-post-passed-desktop.png', '.builder-assembly-stage');
  await saveElementScreenshot('builder-power-result-desktop.png', '.builder-report-panel');
  const stored = await waitFor(`(async () => {
    const db = await new Promise((resolve, reject) => { const request = indexedDB.open('pc-world'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
    try { return await new Promise((resolve, reject) => { const tx = db.transaction('player-progress', 'readonly'); const request = tx.objectStore('player-progress').get('local-player'); tx.oncomplete = () => resolve(request.result ? { sharedComputer: request.result.sharedComputer, result: request.result.builderResults?.['${challengeId}'], ids: request.result.builderCompletedChallengeIds } : null); tx.onerror = () => reject(tx.error); }); }
    finally { db.close(); }
  })()`, (value) => value?.ids?.includes(challengeId) && value.result?.score === Number(result.score.split('/')[0].trim()), 'power challenge result and completion ID persist to IndexedDB', 30_000);
  assert.deepEqual(stored.sharedComputer, campaignBaseline, 'power challenge settlement must not alter the campaign computer');
  assert.ok(stored.ids.includes(challengeId));
  assert.equal(stored.result.score, Number(result.score.split('/')[0].trim()));
  assert.equal(stored.result.contentVersion, release.content_version + '-hw' + candidate.contentVersion);
  const recomputed = await evaluate(`(async()=>{const p=await new Promise((resolve,reject)=>{const q=indexedDB.open('pc-world');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});const progress=await new Promise((resolve,reject)=>{const q=p.transaction('player-progress','readonly').objectStore('player-progress').get('local-player');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});p.close();const {evaluateBuild}=await import('/src/simulation/build-compatibility.ts');const {CURRENT_HARDWARE_CATALOG_VERSION}=await import('/src/content/hardware.ts');const r=progress.builderResults['${challengeId}'];const report=evaluateBuild(r.selection,r.challengeSnapshot,CURRENT_HARDWARE_CATALOG_VERSION);return {passed:report.passed,score:report.score,cable:r.selection.powerCabling,issueCount:report.issues.length}})()`);
  assert.deepEqual(recomputed, { passed: true, score: stored.result.score, cable: candidate.selection.powerCabling, issueCount: 0 }, 'settlement must recompute from its frozen challenge snapshot');

  const beforeReload = await evaluate('performance.timeOrigin');
  await devtools.command('Page.reload');
  await waitFor('performance.timeOrigin', (value) => typeof value === 'number' && value !== beforeReload, 'the new document has loaded after refresh', 60_000);
  await waitFor(`(() => { if (document.querySelector('.builder-layout')) return true; const button = document.querySelector(${JSON.stringify('nav.game-mode-nav button[aria-label="整机挑战"]')}); if (!button || button.disabled) return false; button.click(); return true; })()`, Boolean, 'the saved profile restores and reopens the builder after refresh', 60_000);
  await waitFor('Boolean(document.querySelector(".builder-layout"))', Boolean, 'builder reopens after refresh', 60_000);
  if (await evaluate(`document.querySelector('.builder-case-id span')?.textContent.trim()`) !== challengeId) await click(`.builder-challenge-switch button[data-challenge-id="${challengeId}"]`, 'restore the saved power challenge');
  const restored = await waitFor(`({ id: document.querySelector('.builder-case-id span')?.textContent.trim(), status: document.querySelector('.builder-progress-card strong')?.textContent.trim(), score: document.querySelector('.builder-report-total strong')?.textContent.trim() })`,
    (value) => value?.id === challengeId && value.status === '线束挑战已通过', 'completed power challenge and score restore');
  assert.equal(restored.score, result.score);
  assert.deepEqual(await readProgress('progress.sharedComputer'), campaignBaseline, 'restoring the power challenge must preserve the campaign snapshot');
  assert.deepEqual(browserErrors, [], 'browser exceptions/errors: ' + browserErrors.join(' | '));
  checks.push(`Safe build stored with score ${result.score}, frozen challenge version, no campaign computer change; score recomputed and restored after reload.`);
  console.log(JSON.stringify({ status: 'passed', challengeId, contentVersion: release.content_version, result, recomputed, cableHit, ...mobileEvidence, evidenceDirectory, checks }, null, 2));
} finally {

  if (devtools?.socket.readyState === WebSocket.OPEN) devtools.socket.close();
  if (browser?.pid && process.platform === 'win32') {
    await new Promise((resolve) => {
      const killer = spawn('taskkill.exe', ['/PID', String(browser.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
      const timeout = setTimeout(resolve, 5_000);
      killer.once('close', () => { clearTimeout(timeout); resolve(); });
      killer.once('error', () => { clearTimeout(timeout); resolve(); });
    });
  }
  if (browser && browser.exitCode === null) {
    browser.kill();
    await Promise.race([new Promise((resolve) => browser.once('close', resolve)), new Promise((resolve) => setTimeout(resolve, 3_000))]);
  }
  if (isolatedVite) await isolatedVite.close();
  if (profile) {
    const tempRoot = path.resolve(os.tmpdir());
    if (!profile.startsWith(tempRoot + path.sep)) cleanupError = new Error('Refusing to remove browser profile outside the temp directory.');
    else {
      try { await rm(profile, { recursive: true, force: true, maxRetries: 6, retryDelay: 250 }); }
      catch (error) { cleanupError = error; }
    }
  }
}
if (cleanupError) throw cleanupError;
