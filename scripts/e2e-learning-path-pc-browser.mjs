import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer as createTcpServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';

const webOrigin = process.env.PCWORLD_BROWSER_TEST_WEB ?? 'http://127.0.0.1:5174';
const browserPath = [
  process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Google', 'Chrome', 'Application', 'chrome.exe'),
  process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'Google', 'Chrome', 'Application', 'chrome.exe'),
  process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
  process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
].filter(Boolean).find(existsSync);
if (!browserPath) throw new Error('Chrome or Microsoft Edge is required for the isolated hardware-atlas check.');

let browser;
let devtools;
let profile;
let cleanupError;
const browserErrors = [];
const checks = [];
const layouts = [];
const clientTime = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
}).formatToParts(new Date()).map((part) => [part.type, part.value]));
const clientDate = `${clientTime.year}-${clientTime.month}-${clientTime.day}`;
const stamp = `${clientDate}T${clientTime.hour}-${clientTime.minute}-${clientTime.second}`;
const evidenceDirectory = path.resolve('docs/evidence', clientDate, `learning-path-pc-${stamp}`);
const screenshots = [];

async function reserveLoopbackPort() {
  const listener = createTcpServer();
  await new Promise((resolve, reject) => {
    listener.once('error', reject);
    listener.listen(0, '127.0.0.1', resolve);
  });
  const address = listener.address();
  if (!address || typeof address === 'string') throw new Error('Could not allocate an isolated browser debugging port.');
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
    if (message.method === 'Runtime.exceptionThrown') {
      browserErrors.push(message.params.exceptionDetails?.exception?.description ?? message.params.exceptionDetails?.text ?? 'uncaught browser exception');
    } else if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
      browserErrors.push(message.params.args?.map((argument) => argument.value ?? argument.description ?? '').join(' '));
    }
    if (!pending.has(message.id)) return;
    const { resolve, reject } = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) reject(new Error(message.error.message));
    else resolve(message.result);
  });
  socket.on('close', () => {
    for (const request of pending.values()) request.reject(new Error('DevTools connection closed while a command was pending.'));
    pending.clear();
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
  if (response.exceptionDetails) throw new Error(JSON.stringify(response.exceptionDetails, null, 2));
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
  throw new Error(`${label} timed out; last state: ${JSON.stringify(value)}; page tail: ${JSON.stringify(tail)}; browser errors: ${JSON.stringify(browserErrors.slice(-10))}`);
}

async function press(key, code, virtualKeyCode, modifiers = 0) {
  const text = key === 'Enter' ? '\r' : key === ' ' ? ' ' : undefined;
  const event = { key, code, windowsVirtualKeyCode: virtualKeyCode, nativeVirtualKeyCode: virtualKeyCode, modifiers,
    ...(text ? { text, unmodifiedText: text } : {}) };
  await devtools.command('Input.dispatchKeyEvent', { type: 'keyDown', ...event });
  await devtools.command('Input.dispatchKeyEvent', { type: 'keyUp', ...event });
}

async function tabUntil(selector, label, maxTabs = 180) {
  for (let count = 0; count <= maxTabs; count += 1) {
    if (await evaluate(`document.activeElement?.matches(${JSON.stringify(selector)}) ?? false`)) return count;
    await press('Tab', 'Tab', 9);
  }
  const focused = await evaluate("document.activeElement?.outerHTML?.slice(0, 240) ?? 'no active element'");
  throw new Error(`Keyboard Tab could not reach ${label}; last focus: ${focused}`);
}

async function rectFor(selector) {
  return evaluate(`(() => {
    const element = document.querySelector(${JSON.stringify(selector)});
    if (!element) return null;
    element.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
    const rect = element.getBoundingClientRect();
    return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
  })()`);
}

async function clickAt(rect, label) {
  assert.ok(rect && rect.width > 0 && rect.height > 0, `mouse target unavailable: ${label}`);
  const x = rect.x + rect.width / 2;
  const y = rect.y + rect.height / 2;
  await devtools.command('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await devtools.command('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await devtools.command('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  await new Promise((resolve) => setTimeout(resolve, 90));
}

async function clickSelector(selector, label) {
  const rect = await rectFor(selector);
  await clickAt(rect, label);
}

async function setViewport(width, height) {
  await devtools.command('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await new Promise((resolve) => setTimeout(resolve, 500));
  await evaluate('window.scrollTo(0, 0)');
}

async function saveScreenshot(name) {
  await mkdir(evidenceDirectory, { recursive: true });
  const image = await devtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true, captureBeyondViewport: false });
  await writeFile(path.join(evidenceDirectory, name), Buffer.from(image.data, 'base64'));
  screenshots.push(name);
}

async function readProgressSummary() {
  return evaluate(`(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('pc-world');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const progress = await new Promise((resolve, reject) => {
        const request = db.transaction('player-progress', 'readonly').objectStore('player-progress').get('local-player');
        request.onsuccess = () => resolve(request.result ?? null);
        request.onerror = () => reject(request.error);
      });
      if (!progress) return {
        stored: false,
        completedLessonIds: [], completedCaseIds: [], completedChapterIds: [], completionCounts: {}, bestScores: {}, lastCaseId: 'PC-014',
      };
      return {
        stored: true,
        completedLessonIds: progress.completedLessonIds ?? [],
        completedCaseIds: progress.completedCaseIds ?? [],
        completedChapterIds: progress.completedChapterIds ?? [],
        completionCounts: progress.completionCounts ?? {},
        bestScores: progress.bestScores ?? {},
        lastCaseId: progress.lastCaseId ?? null,
      };
    } finally { db.close(); }
  })()`);
}

async function startBrowser() {
  const port = await reserveLoopbackPort();
  profile = await mkdtemp(path.join(path.resolve(os.tmpdir()), 'pcw-learning-atlas-'));
  browser = spawn(browserPath, [
    '--headless=new', '--no-first-run', '--disable-extensions', '--disable-background-mode',
    '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader',
    '--disable-breakpad', '--disable-crash-reporter', '--disable-features=Crashpad',
    '--remote-debugging-port=' + port, '--user-data-dir=' + profile, 'about:blank',
  ], { windowsHide: true, stdio: 'ignore' });
  for (let attempt = 0; attempt < 500; attempt += 1) {
    if (browser.exitCode !== null) throw new Error('Isolated browser exited before the debugging endpoint was ready.');
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/list`);
      if (response.ok) {
        const target = (await response.json()).find((item) => item.type === 'page' && item.webSocketDebuggerUrl);
        if (target) {
          devtools = connectDevTools(target.webSocketDebuggerUrl.replace('localhost', '127.0.0.1'));
          await devtools.ready;
          await devtools.command('Runtime.enable');
          await devtools.command('Page.enable');
          return;
        }
      }
    } catch { /* Browser is starting. */ }
    await new Promise((resolve) => setTimeout(resolve, 60));
  }
  throw new Error('Isolated browser debugging endpoint did not become ready.');
}

try {
  assert.equal((await fetch(webOrigin, { signal: AbortSignal.timeout(5_000) })).ok, true, `local game page is unavailable at ${webOrigin}`);
  await startBrowser();
  await devtools.command('Page.addScriptToEvaluateOnNewDocument', {
    source: `if (location.origin === ${JSON.stringify(new URL(webOrigin).origin)}) localStorage.setItem('pc-world.render-quality.v1', 'performance');`,
  });
  await setViewport(1440, 900);
  await devtools.command('Page.navigate', { url: webOrigin + '/' });
  await waitFor("({ mode: document.querySelector('nav.game-mode-nav button[aria-label=\"冒险世界\"]')?.getAttribute('aria-current'), title: document.querySelector('#adventure-title')?.textContent.trim() })",
    (value) => value?.mode === 'page' && Boolean(value.title), 'fresh save can start directly in Adventure without the course');
  await waitFor(`document.querySelector('nav.game-mode-nav button[aria-label="冒险世界"]')?.disabled === false`, Boolean, 'new save is ready');
  const baseline = await readProgressSummary();
  assert.deepEqual(baseline.completedLessonIds, [], 'fresh profile must not be forced through the lesson path');
  assert.deepEqual(baseline.completedCaseIds, [], 'fresh profile must retain its untouched case progress');
  assert.equal(baseline.lastCaseId, 'PC-014', 'fresh profile opens the first campaign case');
  checks.push(`An isolated new profile opens Adventure directly with no lesson or case completions${baseline.stored ? '' : ' (no save record was needed yet)'}.`);

  await clickSelector('button[aria-label="展开更多玩法"]', 'open more game modes');
  await waitFor('Boolean(document.querySelector(".game-mode-more-panel"))', Boolean, 'secondary modes open');
  await clickMatching('.game-mode-more-panel button', '硬件图鉴', 'open the hardware atlas mode');
  await waitFor('Boolean(document.querySelector(".learning-layout"))', Boolean, 'hardware atlas course page loads');
  await waitFor('Boolean(document.querySelector(".lesson-atlas-launch"))', Boolean, 'atlas entry is ready');
  const courseCount = await evaluate('document.querySelectorAll(".lesson-nav-item").length');
  assert.equal(courseCount, 9, 'the existing nine lesson chapters remain available alongside the optional atlas');
  checks.push('The academy still presents all 9 original lesson chapters; the atlas is an additional optional route.');
  await clickSelector('.lesson-atlas-launch', 'open optional field guide');
  await waitFor('Boolean(document.querySelector(".hardware-atlas"))', Boolean, 'optional hardware guide opens');
  const afterAtlasOpen = await readProgressSummary();
  assert.deepEqual(afterAtlasOpen, baseline, 'opening the atlas must not write lesson, case, score, or chapter progress');
  checks.push('The atlas opens as an optional route; IndexedDB progress matches the untouched new-save baseline.');

  const desktopLayout = await inspectLayout(1440, 900);
  layouts.push(desktopLayout);
  assert.equal(desktopLayout.horizontalOverflow, false, 'desktop atlas must not overflow horizontally');
  assert.equal(desktopLayout.indexHorizontalOverflow, false, 'desktop hardware index must not introduce a horizontal scrollbar');
  assert.ok(desktopLayout.cta.bottom <= 900, 'desktop practical mission entry must be visible in the first viewport');
  assert.equal(desktopLayout.sceneNodes.length, 16, 'all 16 scene nodes should be present');
  assert.ok(desktopLayout.sceneNodes.every((node) => node.width >= 44 && node.height >= 44), 'scene nodes should have PC-friendly mouse/keyboard hit targets');
  await saveScreenshot('hardware-atlas-desktop-1440x900.png');

  await clickSelector('input[aria-label="搜索部件、症状或术语"]', 'focus symptom search');
  await devtools.command('Input.insertText', { text: '无信号' });
  const filtered = await waitFor('({ count: document.querySelectorAll(".atlas-part-row").length, name: document.querySelector(".atlas-part-row strong")?.textContent.trim() })',
    (value) => value?.count === 1, 'symptom search filters to a relevant component');
  assert.equal(filtered.name, '显示器与视频链路');
  await press('Escape', 'Escape', 27);
  await waitFor(`({ value: document.querySelector('input[aria-label="搜索部件、症状或术语"]')?.value, count: document.querySelectorAll('.atlas-part-row').length })`,
    (value) => value?.value === '' && value.count === 16, 'Escape clears search without leaving the atlas');

  await devtools.command('Input.insertText', { text: 'zz-no-match-9876' });
  await waitFor('Boolean(document.querySelector(".atlas-empty"))', Boolean, 'empty search has a clear no-results state');
  await clickSelector('.atlas-empty button', 'clear a no-result filter');
  await waitFor(`({ value: document.querySelector('input[aria-label="搜索部件、症状或术语"]')?.value, count: document.querySelectorAll('.atlas-part-row').length })`,
    (value) => value?.value === '' && value.count === 16, 'clear filter restores the atlas index');
  checks.push('Symptom search, one-match filtering, Escape clearing, no-results copy, and mouse clear all work.');

  const targetSelector = '.atlas-scene-node[aria-label="查看笔记本电池：移动供电"]';
  const keyboardTabs = await tabUntil(targetSelector, 'the laptop battery scene node');
  await press('Enter', 'Enter', 13);
  const battery = await waitFor(`({ title: document.querySelector('.atlas-dossier-top h3')?.textContent.trim(), pressed: document.querySelector('.atlas-scene-node[aria-label="查看笔记本电池：移动供电"]')?.getAttribute('aria-pressed'), checks: document.querySelectorAll('.atlas-check-block li').length })`,
    (value) => value?.title === '笔记本电池', 'keyboard scene-node selection updates the hardware dossier');
  assert.equal(battery.pressed, 'true');
  assert.equal(battery.checks, 3, 'selected hardware should show concrete verification steps');
  checks.push(`Tab reached the laptop battery scene node in ${keyboardTabs} keystrokes; Enter opened its three verification steps.`);

  await clickSelector('.atlas-scene-node[aria-label="查看USB 外设与接口：输入/扩展"]', 'directly click a 2.5D component node');
  await waitFor('document.querySelector(".atlas-dossier-top h3")?.textContent.trim()', (value) => value === 'USB 外设与接口', 'direct mouse selection changes the dossier');
  checks.push('A real browser mouse click on the 2.5D USB node selects the matching dossier.');

  await setViewport(1366, 768);
  await clickSelector('.atlas-part-list .atlas-part-row', 'show the top of the hardware index on laptop viewport');
  await waitFor('document.querySelector(".atlas-dossier-top h3")?.textContent.trim()', (value) => value === '处理器 CPU', 'laptop dossier remains interactive after resizing');
  const laptopLayout = await inspectLayout(1366, 768);
  layouts.push(laptopLayout);
  assert.equal(laptopLayout.horizontalOverflow, false, 'laptop atlas must not overflow horizontally');
  assert.equal(laptopLayout.indexHorizontalOverflow, false, 'laptop hardware index must not introduce a horizontal scrollbar');
  assert.ok(laptopLayout.cta.bottom <= 768, 'laptop practical mission entry must remain visible without scrolling');
  assert.ok(laptopLayout.dossier.bottom <= 768, 'laptop dossier should fit the first viewport');
  assert.ok(laptopLayout.nodeInsideSceneCount >= 16, 'all scene nodes should remain placed inside the laptop scene');
  await saveScreenshot('hardware-atlas-laptop-1366x768.png');
  checks.push('At 1366×768, the atlas, selected dossier, 16 scene hit targets, and practical CTA fit the first viewport.');

  await clickSelector('.learning-atlas-back', 'return to the lesson without completing it');
  const focusRestore = await waitFor('({ page: Boolean(document.querySelector(".lesson-atlas-launch")), focused: document.activeElement?.classList.contains("lesson-atlas-launch") ?? false })',
    (value) => value?.page && value.focused, 'return restores keyboard focus to the atlas launcher');
  assert.equal(focusRestore.focused, true);
  await new Promise((resolve) => setTimeout(resolve, 250));
  const afterExit = await readProgressSummary();
  assert.deepEqual(afterExit, baseline, 'browsing and exiting the atlas must not consume any player progress');
  checks.push('Returning to the course restores focus to its launcher and leaves course/case/score data unchanged.');

  await clickSelector('.lesson-atlas-launch', 'reopen the guide to verify the Escape exit route');
  await waitFor('Boolean(document.querySelector(".hardware-atlas"))', Boolean, 'field guide reopens for keyboard exit');
  await clickSelector('input[aria-label="搜索部件、症状或术语"]', 'focus the empty atlas search field');
  await press('Escape', 'Escape', 27);
  const keyboardExit = await waitFor('({ closed: !document.querySelector(".hardware-atlas"), focused: document.activeElement?.classList.contains("lesson-atlas-launch") ?? false })',
    (value) => value?.closed && value.focused, 'Escape exits an empty-search atlas and restores focus');
  assert.equal(keyboardExit.focused, true);
  assert.deepEqual(await readProgressSummary(), baseline, 'keyboard exit must also leave player progress unchanged');
  checks.push('Escape exits the atlas when the search is empty and returns focus to the original launcher.');

  await clickSelector('.lesson-atlas-launch', 'reopen the field guide for its practical mission entry');
  await waitFor('Boolean(document.querySelector(".hardware-atlas"))', Boolean, 'field guide reopens');
  await clickSelector('.atlas-scene-node[aria-label="查看处理器 CPU：计算中枢"]', 'choose the first campaign area');
  await clickMatching('.atlas-practice-link button', '进入本章已开放实战', 'enter the currently unlocked practice case');
  const caseEntry = await waitFor('document.querySelector(".case-id span")?.textContent.trim() ?? ""',
    (value) => value === 'PC-014', 'the existing unlocked starter case opens from its atlas chapter', 30_000);
  assert.equal(caseEntry, 'PC-014');
  const afterPracticeEntry = await readProgressSummary();
  assert.deepEqual(afterPracticeEntry.completedLessonIds, baseline.completedLessonIds, 'opening the practical case must not complete a lesson');
  assert.deepEqual(afterPracticeEntry.completedCaseIds, baseline.completedCaseIds, 'opening the practical case must not complete a case');
  assert.deepEqual(afterPracticeEntry.completionCounts, baseline.completionCounts, 'opening the practical case must not increment completion counts');
  assert.deepEqual(afterPracticeEntry.bestScores, baseline.bestScores, 'opening the practical case must not award or alter scores');
  assert.equal(afterPracticeEntry.lastCaseId, 'PC-014', 'practice entry should reuse the already-active starter case');
  checks.push('The atlas starts existing unlocked case PC-014; no lesson/case completion or score was awarded.');

  assert.deepEqual(browserErrors, [], 'atlas walkthrough should have no browser runtime or console errors');
} catch (error) {
  console.error(JSON.stringify({ status: 'failed', error: error?.stack ?? String(error), checks, browserErrors, evidenceDirectory, screenshots }, null, 2));
  process.exitCode = 1;
} finally {
  if (devtools?.socket.readyState === WebSocket.OPEN) {
    await devtools.command('Browser.close').catch(() => undefined);
    devtools.socket.close();
  }
  browser?.kill();
  if (browser) await new Promise((resolve) => {
    if (browser.exitCode !== null) resolve();
    else { browser.once('exit', resolve); setTimeout(resolve, 3_000).unref(); }
  });
  if (profile) {
    const tempRoot = path.resolve(os.tmpdir());
    if (!profile.startsWith(tempRoot + path.sep)) cleanupError = new Error('Refusing to remove isolated browser profile outside system temp.');
    else {
      for (let attempt = 0; attempt < 5; attempt += 1) {
        try { await rm(profile, { recursive: true, force: true }); break; }
        catch (error) {
          if (attempt === 4) cleanupError = error;
          else await new Promise((resolve) => setTimeout(resolve, 120 * (attempt + 1)));
        }
      }
    }
  }
  if (cleanupError) {
    console.error('Isolated profile cleanup failed: ' + cleanupError.message);
    process.exitCode = 1;
  }
  if (process.exitCode !== 1) {
    await mkdir(evidenceDirectory, { recursive: true });
    const report = {
      status: 'passed',
      viewportProfiles: ['1440x900 desktop', '1366x768 laptop viewport'],
      isolatedProfile: 'temporary Edge/Chrome profile removed after run',
      checks,
      layouts,
      screenshots,
      browserErrors,
    };
    await writeFile(path.join(evidenceDirectory, 'result.json'), JSON.stringify(report, null, 2) + '\n');
    console.log(JSON.stringify({ ...report, evidenceDirectory }, null, 2));
  }
}

async function clickMatching(selector, text, label) {
  const rect = await evaluate(`(() => {
    const element = [...document.querySelectorAll(${JSON.stringify(selector)})].find((item) => !item.disabled && item.innerText.includes(${JSON.stringify(text)}));
    if (!element) return null;
    element.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
    const r = element.getBoundingClientRect();
    return { x: r.x, y: r.y, width: r.width, height: r.height };
  })()`);
  await clickAt(rect, label);
}

async function inspectLayout(width, height) {
  const layout = await evaluate(`(() => {
    const bounds = (selector) => {
      const element = document.querySelector(selector);
      if (!element) return null;
      const r = element.getBoundingClientRect();
      return { left: Math.round(r.left), top: Math.round(r.top), right: Math.round(r.right), bottom: Math.round(r.bottom), width: Math.round(r.width), height: Math.round(r.height) };
    };
    const shell = document.querySelector('.atlas-case-shell')?.getBoundingClientRect();
    const nodes = [...document.querySelectorAll('.atlas-scene-node')].filter((node) => !node.disabled).map((node) => {
      const r = node.getBoundingClientRect();
      return { width: Math.round(r.width), height: Math.round(r.height), visible: r.width > 0 && r.height > 0 && getComputedStyle(node).visibility !== 'hidden',
        insideScene: Boolean(shell && r.left >= shell.left - 1 && r.right <= shell.right + 1 && r.top >= shell.top - 1 && r.bottom <= shell.bottom + 1) };
    });
    const cta = bounds('.atlas-practice-link button');
    const index = document.querySelector('.atlas-part-list');
    return { viewport: { width: innerWidth, height: innerHeight }, horizontalOverflow: document.documentElement.scrollWidth > innerWidth,
      scrollHeight: document.documentElement.scrollHeight, cta, dossier: bounds('.atlas-dossier'), scene: bounds('.atlas-scene-panel'),
      indexHorizontalOverflow: Boolean(index && index.scrollWidth > index.clientWidth),
      sceneNodes: nodes, nodeInsideSceneCount: nodes.filter((node) => node.insideScene).length };
  })()`);
  assert.deepEqual(layout.viewport, { width, height }, 'requested desktop/laptop viewport should be applied');
  assert.ok(layout.cta, 'the atlas should expose a practical mission entry');
  return layout;
}

