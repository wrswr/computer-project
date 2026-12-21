import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer as createTcpServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';

const webOrigin = process.env.PCWORLD_BROWSER_TEST_WEB ?? 'http://127.0.0.1:5174';
const allowStaticRelease = process.env.PCWORLD_BROWSER_TEST_STATIC_RELEASE === '1';
const challengeId = 'BUILD-SFF-001';
const browserPath = [
  process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
  process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
  process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Google', 'Chrome', 'Application', 'chrome.exe'),
].filter(Boolean).find(existsSync);
  if (!browserPath) throw new Error('Chrome or Microsoft Edge is required for the isolated builder SFF challenge.');

let browser;
let devtools;
let profile;
let cleanupError;
const checks = [];
const browserErrors = [];
const evidenceDirectory = path.resolve('docs/evidence/2026-12-13', `builder-sff-${new Date().toISOString().replaceAll(':', '-').replaceAll('.', '-')}`);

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

async function capture3dCaseHit() {
  const canvasSelector = '.assembly-stage-world canvas';
  await evaluate(`document.querySelector(${JSON.stringify(canvasSelector)})?.scrollIntoView({ block: 'center', behavior: 'instant' })`);
  const targets = [];
  for (let y = 0.22; y <= 0.78; y += 0.055) {
    for (let x = 0.20; x <= 0.80; x += 0.055) targets.push([x, y]);
  }
  let samples = 0;
  for (const [rx, ry] of targets) {
    const point = await evaluate(`(() => { const r = document.querySelector(${JSON.stringify(canvasSelector)})?.getBoundingClientRect(); return r ? {x:r.x+r.width*${rx},y:r.y+r.height*${ry},left:r.left,top:r.top,right:r.right,bottom:r.bottom,viewportHeight:innerHeight} : null; })()`);
    if (!point || point.x < point.left || point.x > point.right || point.y < point.top || point.y > point.bottom || point.y < 0 || point.y > point.viewportHeight) continue;
    await devtools.command('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x, y: point.y });
    await devtools.command('Input.dispatchMouseEvent', { type: 'mousePressed', x: point.x, y: point.y, button: 'left', clickCount: 1 });
    await devtools.command('Input.dispatchMouseEvent', { type: 'mouseReleased', x: point.x, y: point.y, button: 'left', clickCount: 1 });
    samples += 1;
    await new Promise((resolve) => setTimeout(resolve, 15));
    if (await evaluate(`document.querySelector('.assembly-installed-list [data-component-id="case"]')?.getAttribute('aria-pressed') === 'true'`)) {
      return { samples, ratio: { x: rx, y: ry }, point: { x: Math.round(point.x), y: Math.round(point.y) } };
    }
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
  let release = null;
  let publishedDocument = null;
  try {
    const latest = await fetch(webOrigin + '/api/content/latest', { signal: AbortSignal.timeout(10_000), headers: { Accept: 'application/json' }, cache: 'no-store' });
    assert.equal(latest.ok, true, 'the local API must publish the current build content');
    release = (await latest.json()).release;
    assert.ok(release?.content_version, 'the published content version must be available');
    const world = release.manifest_json.worlds.find((item) => item.type === 'builder' && item.id === challengeId.toLowerCase());
    assert.ok(world?.sha256, 'the published SFF challenge must be in the latest manifest');
    const documentResponse = await fetch(`${webOrigin}/api/content/${encodeURIComponent(release.content_version)}/worlds/${encodeURIComponent(challengeId.toLowerCase())}`, { signal: AbortSignal.timeout(10_000), cache: 'no-store' });
    assert.equal(documentResponse.ok, true, 'the published SFF challenge must be readable');
    publishedDocument = await documentResponse.json();
    assert.equal(publishedDocument.contentHash, world.sha256, 'SFF challenge document hash must match the manifest');
  } catch (error) {
    if (!allowStaticRelease) throw error;
    checks.push(`API unavailable; explicit static fallback uses the built-in challenge rules for browser UI verification (${error instanceof Error ? error.message : String(error)}).`);
  }

  await startBrowser();
  await devtools.command('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await devtools.command('Page.addScriptToEvaluateOnNewDocument', { source: `if(location.origin===${JSON.stringify(new URL(webOrigin).origin)})localStorage.setItem('pc-world.render-quality.v1','performance');` });
  await devtools.command('Page.navigate', { url: webOrigin + '/' });
  await waitFor(`Boolean(document.querySelector(${JSON.stringify('nav.game-mode-nav button[aria-label="整机挑战"]:not(:disabled)')}))`, Boolean, 'the isolated game profile becomes ready', 60_000);
  const localChallenge = await evaluate(`(async()=>{const h=await import('/src/content/hardware.ts');return h.buildChallenges.find((item)=>item.id===${JSON.stringify(challengeId)})??null})()`);
  assert.equal(localChallenge?.id, challengeId, 'the built-in SFF challenge is available when no API release can be read');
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
  checks.push('Used an isolated, rule-derived starter completion only to unlock the compact-build UI challenge.');

  await click(`.builder-challenge-switch button[data-challenge-id="${challengeId}"]`, 'open compact-build challenge');
  const currentChallenge = await waitFor("document.querySelector('.builder-case-id span')?.textContent.trim()", (value) => value === challengeId, 'SFF challenge loads in the UI');
  assert.equal(currentChallenge, challengeId);
  const candidate = await derivePassingBuild(challengeId);
  assert.equal(candidate.challenge.id, challengeId);
  assert.equal(candidate.report.passed, true, 'current SFF configuration must satisfy the local rules: ' + JSON.stringify(candidate.report.issues));
  if (publishedDocument) assert.equal(publishedDocument.document.challenge.id, challengeId);
  const expectedUiVersion = release?.content_version ?? 'builtin-build-v9';
  const uiContentVersion = await waitFor("document.querySelector('.builder-content-version')?.textContent.trim() ?? ''", (value) => value.includes(expectedUiVersion), 'builder UI loads its active challenge rules');
  assert.ok(uiContentVersion.includes(expectedUiVersion), `builder UI must display ${expectedUiVersion}; saw ${uiContentVersion}`);
  const conflictCases = [
    { category: 'motherboard', value: 'board-b650m-d5', issue: '主板尺寸无法装入机箱', slots: ['case', 'motherboard'] },
    { category: 'psu', value: 'psu-650', issue: '电源外形规格无法装入机箱', slots: ['case', 'psu'] },
    { category: 'gpu', value: 'gpu-virtual-12gb', issue: '显卡长度超过机箱空间', slots: ['case', 'gpu'] },
    { category: 'cooler', value: 'cooler-tower', issue: '散热器高度超过机箱限高', slots: ['case', 'cooler'] },
    { category: 'case', value: 'case-mid-tower', issue: '机箱体积超过任务上限', slots: ['case'] },
  ];
  const conflictEvidence = [];
  for (const entry of conflictCases) {
    await applySelection(candidate);
    await selectValue(`#part-${entry.category}`, entry.value);
    const state = await waitFor(`({ issues: document.querySelector('.issue-list')?.innerText ?? '', blocked: document.querySelector('.builder-report-footer .primary-button')?.disabled ?? false })`,
      (value) => value?.issues.includes(entry.issue), `${entry.category} physical boundary conflict is reported`);
    assert.equal(state.blocked, true, `${entry.category} incompatibility must block delivery`);
    for (const slot of entry.slots) {
      const label = await evaluate(`document.querySelector('.assembly-installed-list [data-component-id="${slot}"]')?.getAttribute('aria-label') ?? ''`);
      assert.ok(label.includes('冲突'), `${entry.category} should visibly flag linked 3D slot ${slot}: ${label}`);
    }
    conflictEvidence.push(entry.issue);
  }
  await applySelection(candidate);
  await saveElementScreenshot('builder-sff-conflicts-desktop.png', '.builder-assembly-stage');
  const desktopConflictViewport = await devtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await mkdir(evidenceDirectory, { recursive: true });
  await writeFile(path.join(evidenceDirectory, 'builder-sff-conflicts-desktop-viewport.png'), Buffer.from(desktopConflictViewport.data, 'base64'));
  const caseHit = await capture3dCaseHit();
  assert.ok(caseHit.point, `a direct 3D case click must focus the case selector; sampled ${caseHit.samples} visible points`);
  await waitFor("document.activeElement?.id", (value) => value === 'part-case', 'direct 3D case click focuses the matching selector');
  checks.push(`Confirmed five physical boundary warnings (${conflictEvidence.join('、')}); each visibly marks the affected slot and blocks delivery. A direct 3D case hit focused its selector at ${JSON.stringify(caseHit.point)}.`);

  await devtools.command('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await devtools.command('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await devtools.command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await evaluate('window.scrollTo({ top: 0, left: 0, behavior: "instant" })');
  const mobileLayout = await assertNoOverflow(390);
  await applySelection(candidate);
  await selectValue('#part-case', 'case-mid-tower');
  await waitFor("document.querySelector('.issue-list')?.innerText ?? ''", (value) => value.includes('机箱体积超过任务上限'), 'mobile case swap presents its boundary warning');
  await evaluate("document.querySelector('[data-component-id=gpu]')?.click()");
  await waitFor("document.querySelector('#builder-stage-part-select')?.getAttribute('aria-label') ?? ''", (value) => value.includes('显卡'), 'the mobile stage picker opens without leaving the assembly scene');
  const armedViewport = await devtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await mkdir(evidenceDirectory, { recursive: true });
  await writeFile(path.join(evidenceDirectory, 'builder-sff-mobile-assembly-armed.png'), Buffer.from(armedViewport.data, 'base64'));
  const phoneCaseHit = await capture3dCaseHit();
  assert.ok(phoneCaseHit.point, `the phone-sized 3D case must remain directly interactive; sampled ${phoneCaseHit.samples} visible points`);
  await evaluate("document.querySelector('[data-component-id=gpu]')?.click()");
  await waitFor("document.querySelector('#builder-stage-part-select')?.getAttribute('aria-label') ?? ''", (value) => value.includes('显卡'), 'the mobile stage picker is reset before a direct touch');
  const touchPoint = await evaluate(`(() => { const r=document.querySelector('.assembly-stage-world canvas')?.getBoundingClientRect(); return r ? {x:r.x+r.width*${phoneCaseHit.ratio.x},y:r.y+r.height*${phoneCaseHit.ratio.y},top:r.top,bottom:r.bottom,width:r.width,height:r.height} : null; })()`);
  assert.ok(touchPoint?.x >= 0 && touchPoint.x <= 390 && touchPoint.y >= touchPoint.top && touchPoint.y <= touchPoint.bottom && touchPoint.y <= 844, `the SFF case touch point must remain inside the visible model: ${JSON.stringify(touchPoint)}`);
  await devtools.command('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: touchPoint.x, y: touchPoint.y, radiusX: 3, radiusY: 3, force: 1, id: 1 }] });
  await devtools.command('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await waitFor("document.querySelector('[data-component-id=case]')?.getAttribute('aria-pressed') === 'true' && document.querySelector('#builder-stage-part-select')?.getAttribute('aria-label')?.includes('机箱')", Boolean, 'touching the red case model opens its case options in place');
  const conflictView = await evaluate(`(() => { const box=(selector)=>{const e=document.querySelector(selector);if(!e)return null;const r=e.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,bottom:r.bottom,visible:r.width>0&&r.height>0&&r.bottom>0&&r.y<innerHeight}};const picker=document.querySelector('#builder-stage-part-select');const r=picker?.getBoundingClientRect();const hit=r?document.elementFromPoint(r.x+r.width/2,r.y+r.height/2):null;return {scrollY,stage:box('.builder-assembly-stage'),model:box('.assembly-stage-world'),picker:box('.assembly-focus-picker'),pickerHeight:r?.height, pickerCenterHits:Boolean(hit&&(hit===picker||picker?.contains(hit))),selected:picker?.value,reducedMotion:matchMedia('(prefers-reduced-motion: reduce)').matches,issue:document.querySelector('.assembly-focus-picker-heading span')?.textContent.trim(),detail:document.querySelector('.assembly-focus-picker-detail')?.textContent.trim()};})()`);
  assert.ok(conflictView.stage?.visible && conflictView.model?.visible && conflictView.picker?.visible, `the model, conflict and selector must share the 390px viewport: ${JSON.stringify(conflictView)}`);
  assert.ok(conflictView.pickerHeight >= 44 && conflictView.pickerCenterHits && conflictView.reducedMotion, `the inline picker must be at least 44px, hit-testable, and honor reduced motion: ${JSON.stringify(conflictView)}`);
  assert.ok(conflictView.issue.includes('体积'), `the in-view selector must explain the current case conflict: ${JSON.stringify(conflictView)}`);
  assert.ok(conflictView.detail.includes('12 L') && conflictView.detail.includes('42 L'), `the in-view explanation must use the published case volume and task limit: ${JSON.stringify(conflictView)}`);
  const conflictViewport = await devtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await mkdir(evidenceDirectory, { recursive: true });
  await writeFile(path.join(evidenceDirectory, 'builder-sff-mobile-case-conflict.png'), Buffer.from(conflictViewport.data, 'base64'));
  await selectValue('#builder-stage-part-select', 'case-sff-12l');
  const correctedView = await waitFor(`({ title:document.querySelector('.assembly-stage-title strong')?.textContent.trim(),case:document.querySelector('.assembly-installed-list [data-component-id="case"]')?.getAttribute('aria-label'),picker:document.querySelector('#builder-stage-part-select')?.value,issues:document.querySelector('.issue-list')?.innerText ?? '' })`,
    (value) => value?.title?.includes('12 L 迷你主机') && value.picker === 'case-sff-12l' && !value.issues.includes('机箱体积超过任务上限'), 'changing the focused phone picker updates the 3D case and removes the warning');
  assert.ok(correctedView.case.includes('12 L SFF 迷你机箱') && !correctedView.case.includes('冲突'));
  const correctedViewport = await devtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await writeFile(path.join(evidenceDirectory, 'builder-sff-mobile-case-corrected.png'), Buffer.from(correctedViewport.data, 'base64'));
  checks.push(`390px touch: case hit at ${JSON.stringify(touchPoint)}, inline picker remained with the model, showed the volume warning, and switching to the 12 L case updated the preview. Reduced motion: ${conflictView.reducedMotion}.`);
  const cta = await evaluate(`(() => { const b=document.querySelector('.builder-report-footer .primary-button'); b?.scrollIntoView({block:'center',behavior:'instant'}); if(!b)return null; const r=b.getBoundingClientRect(); const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2); return {x:r.x,y:r.y,width:r.width,height:r.height,visible:r.width>0&&r.height>0,disabled:b.disabled,hitTarget:Boolean(hit&&(hit===b||b.contains(hit)))}; })()`);
  assert.ok(cta?.visible && cta.width >= 44 && cta.height >= 44 && cta.x >= 0 && cta.x + cta.width <= 390 && cta.hitTarget, `390px submit CTA must remain visible, at least 44px, and win its center hit test: ${JSON.stringify(cta)}`);
  await saveElementScreenshot('builder-sff-conflicts-390-stage.png', '.builder-assembly-stage');
  await saveElementScreenshot('builder-sff-conflicts-390-report.png', '.builder-report-panel');
  const mobileScreenshot = await devtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await mkdir(evidenceDirectory, { recursive: true });
  await writeFile(path.join(evidenceDirectory, 'builder-sff-conflicts-390-viewport.png'), Buffer.from(mobileScreenshot.data, 'base64'));
  checks.push(`390px: ${JSON.stringify(mobileLayout)}, submit target ${JSON.stringify(cta)}; conflict and assembly stage screenshots saved.`);

  await devtools.command('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await devtools.command('Emulation.setTouchEmulationEnabled', { enabled: false });
  await devtools.command('Emulation.setEmulatedMedia', { features: [] });
  await applySelection(candidate);
  const passed = await evaluate(`({ issues: document.querySelector('.issue-list')?.innerText ?? '', status: document.querySelector('.builder-report-heading .report-pass-pill')?.textContent.trim(), case: document.querySelector('.assembly-installed-list [data-component-id="case"]')?.getAttribute('aria-label'), disabled: document.querySelector('.builder-report-footer .primary-button')?.disabled })`);
  assert.equal(passed.status, '全部通过');
  assert.equal(passed.disabled, false);
  assert.ok(passed.case.includes('已安装'));
  assert.equal(passed.issues, '');
  await click('.builder-report-footer button.primary-button', 'deliver the safe computer build', '提交整机方案');
  const result = await waitFor(`({ post: document.querySelector('.assembly-stage-status')?.textContent.trim(), completion: document.querySelector('.builder-progress-card strong')?.textContent.trim(), score: document.querySelector('.builder-report-total strong')?.textContent.trim() })`,
    (value) => value?.post?.includes('POST 已通过') && value.completion === '迷你主机挑战已通过', 'successful build runs the POST self-check and records the challenge');
  await saveElementScreenshot('builder-sff-post-passed-desktop.png', '.builder-assembly-stage');
  await saveElementScreenshot('builder-sff-result-desktop.png', '.builder-report-panel');
  const desktopPostViewport = await devtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await writeFile(path.join(evidenceDirectory, 'builder-sff-post-passed-desktop-viewport.png'), Buffer.from(desktopPostViewport.data, 'base64'));
  const stored = await readProgress(`({ sharedComputer: progress.sharedComputer, result: progress.builderResults?.['${challengeId}'], ids: progress.builderCompletedChallengeIds })`);
  assert.deepEqual(stored.sharedComputer, campaignBaseline, 'SFF challenge settlement must not alter the campaign computer');
  assert.ok(stored.ids.includes(challengeId));
  assert.equal(stored.result.score, Number(result.score.split('/')[0].trim()));
  assert.equal(stored.result.contentVersion, `${release?.content_version ?? 'builtin-build-v9'}-hw${candidate.contentVersion}`);
  const recomputed = await evaluate(`(async()=>{const p=await new Promise((resolve,reject)=>{const q=indexedDB.open('pc-world');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});const progress=await new Promise((resolve,reject)=>{const q=p.transaction('player-progress','readonly').objectStore('player-progress').get('local-player');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});p.close();const {evaluateBuild}=await import('/src/simulation/build-compatibility.ts');const {CURRENT_HARDWARE_CATALOG_VERSION}=await import('/src/content/hardware.ts');const r=progress.builderResults['${challengeId}'];const report=evaluateBuild(r.selection,r.challengeSnapshot,CURRENT_HARDWARE_CATALOG_VERSION);return {passed:report.passed,score:report.score,case:r.selection.case,board:r.selection.motherboard,psu:r.selection.psu,gpu:r.selection.gpu,cooler:r.selection.cooler,issueCount:report.issues.length}})()`);
  assert.deepEqual(recomputed, { passed: true, score: stored.result.score, case: candidate.selection.case, board: candidate.selection.motherboard, psu: candidate.selection.psu, gpu: candidate.selection.gpu, cooler: candidate.selection.cooler, issueCount: 0 }, 'settlement must recompute from its frozen challenge snapshot');

  const previousTimeOrigin = await evaluate('performance.timeOrigin');
  await devtools.command('Page.reload', { ignoreCache: true });
  await waitFor(`location.origin === ${JSON.stringify(new URL(webOrigin).origin)} && document.readyState === 'complete' && performance.timeOrigin > ${previousTimeOrigin}`, Boolean, 'the browser finishes a new game document after refresh', 60_000);
  await waitFor("Boolean(document.querySelector('.game-mode-nav'))", Boolean, 'the game interface remounts after refresh', 60_000);
  const restored = await waitFor(`(async()=>{const db=await new Promise((resolve,reject)=>{const q=indexedDB.open('pc-world');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});const p=await new Promise((resolve,reject)=>{const q=db.transaction('player-progress','readonly').objectStore('player-progress').get('local-player');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});db.close();return p?{sharedComputer:p.sharedComputer,ids:p.builderCompletedChallengeIds,result:p.builderResults?.['${challengeId}']??null}:null})()`,
    (value) => value?.ids?.includes(challengeId) && value.result?.score === Number(result.score.split('/')[0].trim()), 'saved SFF result survives browser refresh');
  assert.equal(restored.result.contentVersion, stored.result.contentVersion);
  assert.deepEqual(restored.sharedComputer, campaignBaseline, 'the restored SFF result must preserve the campaign computer');
  const restoredRecompute = await evaluate(`(async()=>{const db=await new Promise((resolve,reject)=>{const q=indexedDB.open('pc-world');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});const p=await new Promise((resolve,reject)=>{const q=db.transaction('player-progress','readonly').objectStore('player-progress').get('local-player');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});db.close();const {evaluateBuild}=await import('/src/simulation/build-compatibility.ts');const r=p.builderResults['${challengeId}'];const check=evaluateBuild(r.selection,r.challengeSnapshot);return {passed:check.passed,score:check.score,issues:check.issues.length}})()`);
  assert.deepEqual(restoredRecompute, { passed: true, score: Number(result.score.split('/')[0].trim()), issues: 0 });
  assert.deepEqual(browserErrors, [], 'browser exceptions/errors: ' + browserErrors.join(' | '));
  checks.push(`Compact build stored with score ${result.score}, frozen challenge version, no campaign computer change; score recomputed and restored after reload.`);
  console.log(JSON.stringify({ status: 'passed', challengeId, contentVersion: release?.content_version ?? 'builtin-build-v9', result, recomputed, mobileLayout, cta, caseHit, conflictView, correctedView, evidenceDirectory, checks }, null, 2));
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
