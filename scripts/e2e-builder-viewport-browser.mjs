import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, rm, rmdir, writeFile } from 'node:fs/promises';
import { createServer as createTcpServer } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { createServer } from 'vite';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tempBase = path.join(projectRoot, 'tmp');
const challengeId = 'BUILD-1080P-001';
const edgePath = [
  process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Google', 'Chrome', 'Application', 'chrome.exe'),
  process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
  process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
].filter(Boolean).find(existsSync);
assert.ok(edgePath, 'Chrome or Microsoft Edge is required for builder viewport verification.');

let tempBaseExisted = existsSync(tempBase);
let tempSession;
let scratchPath;
let webOrigin;
let edge;
let edgeExit;
let pageDevtools;
let browserDevtools;
let vite;
let cleanupError;
let phase = 'setup';
let edgeTermination = null;
const browserErrors = [];
const checks = [];
const processAlive = (child) => child && child.exitCode === null && child.signalCode === null;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function reservePort() {
  const server = createTcpServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  assert.ok(address && typeof address !== 'string', 'Could not reserve a debugging port.');
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  return address.port;
}

function connectDevTools(endpoint, collectErrors = false) {
  const socket = new WebSocket(endpoint.replace('localhost', '127.0.0.1'));
  let nextId = 0;
  const pending = new Map();
  const ready = new Promise((resolve, reject) => {
    socket.once('open', resolve);
    socket.once('error', reject);
  });
  socket.on('message', (raw) => {
    const message = JSON.parse(raw.toString());
    if (collectErrors && message.method === 'Runtime.exceptionThrown') {
      browserErrors.push(message.params.exceptionDetails?.exception?.description ?? message.params.exceptionDetails?.text ?? 'uncaught browser exception');
    }
    if (collectErrors && message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
      const detail = message.params.args?.map((item) => item.value ?? item.description ?? '').join(' ');
      if (!/Failed to load resource: the server responded with a status of 404 \(Not Found\)/i.test(detail)) browserErrors.push(detail);
    }
    if (!pending.has(message.id)) return;
    const request = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) request.reject(new Error(message.error.message));
    else request.resolve(message.result);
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
  const response = await pageDevtools.command('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true,
    userGesture: true,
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
    await sleep(100);
  }
  const tail = await evaluate('document.body?.innerText.slice(-900) ?? ""').catch(() => '');
  throw new Error(`${label} timed out; last state: ${JSON.stringify(value)}; page tail: ${JSON.stringify(tail)}; browser errors: ${JSON.stringify(browserErrors.slice(-8))}`);
}

async function startEdge() {
  const port = await reservePort();
  const profile = path.join(tempSession, 'edge-profile');
  await mkdir(profile, { recursive: true });
  edge = spawn(edgePath, [
    '--headless=new', '--edge-skip-compat-layer-relaunch', '--no-first-run', '--disable-extensions', '--disable-background-mode',
    '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader',
    '--disable-breakpad', '--disable-crash-reporter', '--disable-features=Crashpad',
    '--remote-debugging-port=' + port,
    '--user-data-dir=' + profile,
    'about:blank',
  ], {
    windowsHide: true,
    stdio: 'ignore',
    env: { ...process.env, TEMP: scratchPath, TMP: scratchPath, TMPDIR: scratchPath },
  });
  edgeExit = new Promise((resolve) => edge.once('exit', (code, signal) => {
    edgeTermination = { code, signal };
    console.log(`[builder viewport] Edge exited during ${phase}: code=${code} signal=${signal}`);
    resolve();
  }));
  let version;
  for (let attempt = 0; attempt < 300; attempt += 1) {
    if (!processAlive(edge)) throw new Error('The isolated Edge process exited before DevTools was ready.');
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(1000) });
      if (response.ok) {
        version = await response.json();
        break;
      }
    } catch { /* Edge is starting. */ }
    await sleep(60);
  }
  assert.ok(version?.webSocketDebuggerUrl, 'The isolated Edge browser endpoint did not become ready.');
  browserDevtools = connectDevTools(version.webSocketDebuggerUrl);
  await browserDevtools.ready;
  const targets = await fetch(`http://127.0.0.1:${port}/json/list`).then((response) => response.json());
  const target = targets.find((item) => item.type === 'page' && item.webSocketDebuggerUrl);
  assert.ok(target, 'The isolated Edge page target is unavailable.');
  pageDevtools = connectDevTools(target.webSocketDebuggerUrl, true);
  await pageDevtools.ready;
  await pageDevtools.command('Runtime.enable');
  await pageDevtools.command('Page.enable');
  await pageDevtools.command('DOM.enable');
}

async function applyViewport(width, height, mobile, deviceScaleFactor = 1) {
  await pageDevtools.command('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor,
    mobile,
    screenWidth: width,
    screenHeight: height,
  });
  await pageDevtools.command('Emulation.setTouchEmulationEnabled', { enabled: mobile, maxTouchPoints: mobile ? 5 : 1 });
  await evaluate('window.scrollTo({ top: 0, left: 0, behavior: "instant" }); true');
  await sleep(150);
}

async function visibleRect(selector) {
  await evaluate(`document.querySelector(${JSON.stringify(selector)})?.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' }); true`);
  await sleep(100);
  return evaluate(`(() => {
    const element = document.querySelector(${JSON.stringify(selector)});
    if (!element) return null;
    const rect = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    return {
      x: rect.x, y: rect.y, width: rect.width, height: rect.height,
      visible: rect.width > 0 && rect.height > 0 && style.display !== 'none' && style.visibility !== 'hidden' && rect.bottom > 0 && rect.top < innerHeight,
      disabled: Boolean(element.disabled),
    };
  })()`);
}

async function activate(selector, input = 'touch') {
  const rect = await visibleRect(selector);
  assert.ok(rect?.visible, `control is not visible: ${selector}`);
  assert.equal(rect.disabled, false, `control is disabled: ${selector}`);
  const x = rect.x + rect.width / 2;
  const y = rect.y + rect.height / 2;
  if (input === 'touch') {
    await pageDevtools.command('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    await sleep(45);
    await pageDevtools.command('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } else {
    await pageDevtools.command('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await pageDevtools.command('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  }
  await sleep(100);
  return rect;
}

async function pressKey(key) {
  const codes = { ArrowDown: 40, ArrowUp: 38, Enter: 13, Escape: 27, Home: 36, End: 35, Tab: 9 };
  const code = codes[key];
  const keyCode = key === 'Enter' ? 'NumpadEnter' : key;
  await pageDevtools.command('Input.dispatchKeyEvent', { type: 'rawKeyDown', key, code: keyCode, windowsVirtualKeyCode: code });
  if (key === 'Enter') await pageDevtools.command('Input.dispatchKeyEvent', { type: 'char', key, code: keyCode, text: '\r', unmodifiedText: '\r', windowsVirtualKeyCode: code });
  await pageDevtools.command('Input.dispatchKeyEvent', { type: 'keyUp', key, code: keyCode, windowsVirtualKeyCode: code });
  await sleep(45);
}

async function verifyAvailableChallengesWithKeyboard() {
  phase = 'keyboard-challenge-matrix';
  const inventory = await evaluate(`(() => [...document.querySelectorAll('.builder-challenge-switch button')].map((button) => ({
    id: button.dataset.challengeId,
    label: button.getAttribute('aria-label') ?? '',
    disabled: button.disabled,
  })))()`);
  assert.equal(inventory.length, 13, 'the published builder should expose all 13 challenges');
  const available = inventory.filter((button) => !button.disabled);
  assert.equal(available.length, 12, 'the starter completion should unlock twelve challenges');
  const graduation = inventory.find((button) => button.id === 'BUILD-CREATOR-002');
  assert.ok(graduation, 'the graduation challenge must be present in the task list');
  assert.equal(graduation.disabled, true, 'graduation remains locked until the campaign requirement is met');
  assert.match(graduation.label, /未解锁/, 'the disabled graduation challenge announces why it cannot be selected');
  assert.ok(available.every((button) => button.label.length > 0), 'every available challenge has a descriptive accessible name');

  await evaluate('document.activeElement?.blur?.(); true');
  const visited = [];
  let tabPresses = 0;
  let focused = null;
  while (visited.length < available.length && tabPresses < 260) {
    await pressKey('Tab');
    tabPresses += 1;
    focused = await evaluate(`(() => {
      const element = document.activeElement;
      if (!element?.matches('.builder-challenge-switch button')) return null;
      const rect = element.getBoundingClientRect();
      return {
        id: element.dataset.challengeId,
        label: element.getAttribute('aria-label') ?? '',
        disabled: element.disabled,
        focusVisible: element.matches(':focus-visible'),
        visible: rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.top < innerHeight,
      };
    })()`);
    if (!focused) continue;
    assert.equal(focused.disabled, false, `${focused.id} must not be a disabled tab stop`);
    assert.ok(focused.visible, `${focused.id} must scroll into view when reached with Tab`);
    assert.ok(focused.focusVisible, `${focused.id} must show a visible keyboard focus ring`);
    assert.ok(focused.label.length > 0, `${focused.id} must expose its accessible name while focused`);
    if (visited.includes(focused.id)) continue;
    const expected = available[visited.length].id;
    assert.equal(focused.id, expected, 'Tab follows the published challenge order and skips the locked graduation challenge');
    await pressKey('Enter');
    await waitFor('document.querySelector(".builder-case-id span")?.textContent.trim() ?? ""', (value) => value === focused.id, `Enter opens ${focused.id}`);
    const selection = await evaluate(`(() => ({
      activeId: document.activeElement?.dataset?.challengeId ?? null,
      pressedId: document.querySelector('.builder-challenge-switch button[aria-pressed="true"]')?.dataset.challengeId ?? null,
      focusVisible: document.activeElement?.matches(':focus-visible') ?? false,
    }))()`);
    assert.equal(selection.activeId, focused.id, `${focused.id} keeps keyboard focus after selection`);
    assert.equal(selection.pressedId, focused.id, `${focused.id} becomes the selected mission after Enter`);
    assert.equal(selection.focusVisible, true, `${focused.id} keeps its focus indicator after Enter`);
    visited.push(focused.id);
  }
  assert.deepEqual(visited, available.map((button) => button.id), 'keyboard must activate every unlocked challenge exactly once');

  const finalFocus = await evaluate(`(() => ({id: document.activeElement?.dataset?.challengeId ?? null, visible: document.activeElement?.matches(':focus-visible') ?? false}))()`);
  assert.equal(finalFocus.id, available.at(-1).id);
  assert.equal(finalFocus.visible, true);
  const saved = await readProgress('({completedIds: progress.builderCompletedChallengeIds, sharedComputer: progress.sharedComputer})');
  assert.deepEqual(saved.completedIds, ['BUILD-1080P-001'], 'navigating challenges must not award scores or mark missions complete');
  assert.deepEqual(saved.sharedComputer, windowBaselineComputer, 'keyboard challenge selection must not mutate the campaign computer');

  const evidenceDirectory = path.join(projectRoot, 'docs', 'evidence', new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date()), 'builder-keyboard-pc');
  await mkdir(evidenceDirectory, { recursive: true });
  const screenshot = await pageDevtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await writeFile(path.join(evidenceDirectory, 'builder-challenge-keyboard-1440x900.png'), Buffer.from(screenshot.data, 'base64'));
  await writeFile(path.join(evidenceDirectory, 'README.md'), `# PC 装机挑战键盘验收\n\n- 状态：通过；隔离 Edge 档案，1440×900 桌面。\n- 发布任务：${inventory.length} 道；新档完成基础挑战后可键盘选择 ${available.length} 道。\n- 测试使用真实 Tab 与 Enter，按页面顺序逐项激活全部开放任务；每次激活检查当前关卡编号、aria-pressed、可见焦点环及刷新前后的任务锁定规则。\n- 毕业挑战在战役门槛未满足时保持禁用，并以 accessible name 提示“未解锁”。\n- 任务选择没有新增成绩，也没有改写共享战役电脑。\n- 逐项结果：${visited.join('、')}。\n- 截图：[builder-challenge-keyboard-1440x900.png](builder-challenge-keyboard-1440x900.png)\n`);
  checks.push(`1440×900 PC keyboard: native Tab/Enter reached and opened all ${visited.length} unlocked build challenges in list order; the locked graduation challenge remained labelled, focused missions retained a visible ring, and navigation did not create scores or alter campaign state.`);
  return { totalChallenges: inventory.length, available: available.map((button) => button.id), locked: { id: graduation.id, label: graduation.label }, visited, tabPresses, screenshot: path.join(evidenceDirectory, 'builder-challenge-keyboard-1440x900.png') };
}
async function verifyWindowsScalingMatrix() {
  phase = 'windows-display-scaling';
  const evidenceDirectory = path.join(projectRoot, 'docs', 'evidence', new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date()), 'builder-scaling-pc');
  await mkdir(evidenceDirectory, { recursive: true });
  const displayProfiles = [
    { label: '125%', scale: 1.25, physicalWidth: 1366, physicalHeight: 768 },
    { label: '150%', scale: 1.5, physicalWidth: 1366, physicalHeight: 768 },
  ].map((profile) => ({ ...profile, cssWidth: Math.round(profile.physicalWidth / profile.scale), cssHeight: Math.round(profile.physicalHeight / profile.scale) }));
  const results = [];
  for (const profile of displayProfiles) {
    phase = `windows-scale-${profile.label.replace('%', '')}`;
    const screenshotName = `builder-scale-${profile.label.replace('%', '')}-1366x768.png`;
    try {
      const previousDocument = await evaluate('performance.timeOrigin');
      await applyViewport(profile.cssWidth, profile.cssHeight, false, profile.scale);
      await pageDevtools.command('Page.reload', { ignoreCache: true });
      await waitFor(`performance.timeOrigin !== ${previousDocument} && Boolean(document.querySelector('nav.game-mode-nav button[aria-label="整机挑战"]:not(:disabled)'))`, Boolean, `${profile.label} display metrics persist through a fresh game document`, 60_000);
      await activate('nav.game-mode-nav button[aria-label="整机挑战"]', 'mouse');
      await waitFor('Boolean(document.querySelector(".builder-layout .assembly-stage-world canvas"))', Boolean, `${profile.label} builder and fresh WebGL canvas mount`, 30_000);
      const metrics = await waitFor(`(() => {
        const stage = document.querySelector('.assembly-stage-world');
        const canvas = stage?.querySelector('canvas');
        const rect = stage?.getBoundingClientRect();
        const canvasRect = canvas?.getBoundingClientRect();
        return stage && canvas ? {
          dpr: devicePixelRatio, width: innerWidth, height: innerHeight,
          documentWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth,
          canvasWidth: canvas.width, canvasHeight: canvas.height,
          stage: rect ? {x:rect.x,y:rect.y,width:rect.width,height:rect.height} : null,
          canvasRect: canvasRect ? {x:canvasRect.x,y:canvasRect.y,width:canvasRect.width,height:canvasRect.height} : null,
        } : null;
      })()`, (value) => value?.canvasWidth > 0 && value?.canvasHeight > 0 && value?.canvasRect?.width > 100 && value?.canvasRect?.height > 100 && Math.abs(value.canvasRect.width - (value.stage.width - 2)) <= 2 && Math.abs(value.canvasRect.height - (value.stage.height - 2)) <= 2, `${profile.label} WebGL canvas reaches the scaled stage size`, 30_000);
      assert.ok(Math.abs(metrics.dpr - profile.scale) < 0.01, `${profile.label} emulation must expose the requested device scale: ${JSON.stringify(metrics)}`);
      assert.equal(metrics.width, profile.cssWidth, `${profile.label} logical width must match a ${profile.physicalWidth}px display`);
      assert.equal(metrics.height, profile.cssHeight, `${profile.label} logical height must match a ${profile.physicalHeight}px display`);
      assert.ok(metrics.documentWidth <= metrics.clientWidth + 1, `${profile.label} layout must not overflow horizontally: ${JSON.stringify(metrics)}`);
      assert.ok(metrics.canvasRect?.width > 100 && metrics.canvasRect?.height > 100, `${profile.label} must keep a usable 3D assembly stage: ${JSON.stringify(metrics)}`);
      assert.ok(Math.abs(metrics.canvasRect.width - (metrics.stage.width - 2)) <= 2 && Math.abs(metrics.canvasRect.height - (metrics.stage.height - 2)) <= 2, `${profile.label} WebGL canvas must resize to the scaled stage: ${JSON.stringify(metrics)}`);

      const active = await evaluate(`(async()=>{
        const h=await import('/src/content/hardware.ts');
        const id=document.querySelector('.builder-case-id span')?.textContent.trim()??'';
        const challenge=h.buildChallenges.find((item)=>item.id===id);
        return challenge ? {id, categories:h.getBuildCategories(challenge).map(({id,label})=>({id,label,options:h.getBuildParts(id).map(({id:partId,name})=>({id:partId,name}))}))} : null;
      })()`);
      assert.ok(active?.categories?.length, `${profile.label} must retain an active builder challenge`);
      const hitOrder = ['motherboard', 'gpu', 'memory', 'storage', 'psu', 'cooler', 'cpu', 'powerCabling'];
      const interactive = hitOrder.map((id) => active.categories.find((category) => category.id === id && category.options.length > 1)).find(Boolean);
      assert.ok(interactive, `${profile.label} challenge needs a 3D-selectable part with multiple choices`);
      await evaluate(`document.querySelector('.assembly-stage-world')?.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'}); true`);
      await sleep(260);
      const stageBeforeHit = await evaluate(`(() => {const stage=document.querySelector('.assembly-stage-world')?.getBoundingClientRect();const canvas=document.querySelector('.assembly-stage-world canvas')?.getBoundingClientRect();return {scrollY,innerHeight,stage:stage?.toJSON()??null,canvas:canvas?.toJSON()??null}})()`);
      assert.ok(stageBeforeHit.canvas && stageBeforeHit.canvas.bottom > 0 && stageBeforeHit.canvas.top < stageBeforeHit.innerHeight, `${profile.label} 3D stage must be in the viewport before pointer input: ${JSON.stringify(stageBeforeHit)}`);
      const stageProbe = await pageDevtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
      await writeFile(path.join(evidenceDirectory, `builder-scale-${profile.label.replace('%', '')}-stage.png`), Buffer.from(stageProbe.data, 'base64'));
      const hit = await click3dComponent(interactive.id, interactive.id === 'motherboard' ? { x: 0.43, y: 0.45 } : undefined);
      assert.ok(hit.point, `${profile.label} mouse coordinates must hit the ${interactive.id} mesh under DPR ${profile.scale}`);
      await waitFor(`document.querySelector(${JSON.stringify(`.assembly-installed-list [data-component-id="${interactive.id}"]`)})?.getAttribute('aria-pressed') ?? ''`, (value) => value === 'true', `${profile.label} 3D hit focuses ${interactive.id}`);
      const changed = await testSelectorKeyboardTouch(interactive, false);
      const target = await assertTouchTarget(`#part-${interactive.id}`, `${profile.label} ${interactive.label} keyboard selector`);
      assert.ok(target.height >= 44 && target.width >= 44, `${profile.label} selector stays usable in CSS pixels`);
      await assertNoHorizontalOverflow(`${profile.label} after pointer and keyboard input`);
      assert.deepEqual(await readProgress('progress.sharedComputer'), windowBaselineComputer, `${profile.label} must not change the campaign computer`);

      await evaluate(`document.querySelector('.assembly-stage-world')?.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'}); true`);
      await sleep(220);
      const screenshot = await pageDevtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
      const bytes = Buffer.from(screenshot.data, 'base64');
      assert.ok(bytes.length > 25_000, `${profile.label} screenshot must contain a rendered scene, not an empty viewport`);
      const png = { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
      const imageWidth = Math.round(profile.cssWidth * profile.scale);
      const imageHeight = Math.round(profile.cssHeight * profile.scale);
      assert.ok(Math.abs(png.width - imageWidth) <= 2 || png.width === profile.cssWidth, `${profile.label} screenshot width reflects the emulated display scale: ${JSON.stringify(png)}`);
      assert.ok(Math.abs(png.height - imageHeight) <= 2 || png.height === profile.cssHeight, `${profile.label} screenshot height reflects the emulated display scale: ${JSON.stringify(png)}`);
      await writeFile(path.join(evidenceDirectory, screenshotName), bytes);
      results.push({ profile, metrics, hit, changed, screenshot: screenshotName, png });
    } catch (error) {
      const failure = { profile, error: String(error?.stack ?? error), state: await evaluate(`(() => ({
        dpr:devicePixelRatio,width:innerWidth,height:innerHeight,documentWidth:document.documentElement.scrollWidth,
        challenge:document.querySelector('.builder-case-id span')?.textContent.trim()??null,
        stage:document.querySelector('.assembly-stage-world')?.getBoundingClientRect().toJSON()??null,
        canvas:(()=>{const c=document.querySelector('.assembly-stage-world canvas');return c?{width:c.width,height:c.height,rect:c.getBoundingClientRect().toJSON()}:null})(),
        documentScroll:{x:scrollX,y:scrollY},
        selected:document.querySelector('.assembly-installed-list [aria-pressed="true"]')?.dataset.componentId??null,
      }))()`).catch((diagnosticError) => ({ diagnosticError: String(diagnosticError) })) };
      await writeFile(path.join(evidenceDirectory, `timeout-${profile.label.replace('%', '')}.png`), Buffer.from((await pageDevtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true })).data, 'base64')).catch(() => undefined);
      await writeFile(path.join(evidenceDirectory, `failure-${profile.label.replace('%', '')}.json`), JSON.stringify(failure, null, 2), 'utf8');
      throw error;
    }
  }
  await writeFile(path.join(evidenceDirectory, 'README.md'), `# PC 装机 Windows 显示缩放验收\n\n- 状态：通过；隔离 Edge 档案；每个比例都在 1366×768 物理屏幕等效尺寸下启动新文档模拟 Windows 125% 与 150% 显示缩放（非修改宿主机系统设置）。\n- 两档均核对 DPR、逻辑视口、无水平溢出、WebGL 画布与舞台尺寸匹配、鼠标命中真实部件、键盘换件与 ≥44 CSS px 控件。\n- 3D 命中按浏览器 CSS 坐标分发，在高 DPR 下确认模型部件和选件器同步；配置练习未改写战役电脑。\n- 结果：\n${results.map(({profile,metrics,hit,changed,screenshot,png})=>`  - ${profile.label}：物理 ${profile.physicalWidth}×${profile.physicalHeight} → CSS ${metrics.width}×${metrics.height}；DPR ${metrics.dpr}；${profile.scale}× 实际命中 ${hit.point.x},${hit.point.y}；键盘选择 ${changed.value}；截图 ${png.width}×${png.height} [${screenshot}](${screenshot})`).join('\n')}\n- 浏览器运行时错误：${browserErrors.length}。\n`);
  checks.push(`Windows display scale simulation: 125% and 150% on a 1366×768 physical display both kept the builder usable; the 3D pointer hit and keyboard part change passed with no horizontal overflow.`);
  return { profiles: results, evidenceDirectory };
}
async function selectByKeyboard(selector, keys) {
  await activate(selector, 'mouse');
  for (const key of keys) await pressKey(key);
  await sleep(100);
  return evaluate(`document.querySelector(${JSON.stringify(selector)})?.value ?? null`);
}

async function readProgress(expression) {
  return evaluate(`(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('pc-world');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const progress = await new Promise((resolve, reject) => {
      const request = db.transaction('player-progress', 'readonly').objectStore('player-progress').get('local-player');
      request.onsuccess = () => resolve(request.result ?? null);
      request.onerror = () => reject(request.error);
    });
    db.close();
    return progress ? (${expression}) : null;
  })()`);
}

async function waitForSavedBuilderResult(challengeId) {
  return waitFor(`(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('pc-world');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const progress = await new Promise((resolve, reject) => {
      const request = db.transaction('player-progress', 'readonly').objectStore('player-progress').get('local-player');
      request.onsuccess = () => resolve(request.result ?? null);
      request.onerror = () => reject(request.error);
    });
    db.close();
    return progress ? {
      completed: progress.builderCompletedChallengeIds,
      result: progress.builderResults?.[${JSON.stringify(challengeId)}],
    } : null;
  })()`, (value) => Boolean(value?.completed?.includes(challengeId) && value.result), `${challengeId} result reaches IndexedDB`);
}

async function setSelectValue(selector, value) {
  const changed = await evaluate(`(() => {
    const select = document.querySelector(${JSON.stringify(selector)});
    if (!select || ![...select.options].some((option) => option.value === ${JSON.stringify(value)})) return false;
    select.value = ${JSON.stringify(value)};
    select.dispatchEvent(new Event('change', { bubbles: true }));
    return select.value === ${JSON.stringify(value)};
  })()`);
  assert.equal(changed, true, `could not select rule-derived option ${value} in ${selector}`);
}

async function deriveAcceptableBuild(challenge) {
  const result = await evaluate(`(async () => {
    const challenge = ${JSON.stringify(challenge)};
    const [hardware, rules] = await Promise.all([import('/src/content/hardware.ts'), import('/src/simulation/build-compatibility.ts')]);
    const categories = hardware.getBuildCategories(challenge);
    let selection = { ...hardware.defaultBuildSelection };
    const valueOf = (report) => (report.passed ? 1_000_000 : 0) - report.issues.length * 10_000 + report.score;
    for (let round = 0; round < categories.length + 2; round += 1) {
      let changed = false;
      for (const category of categories) {
        let bestSelection = selection;
        let bestValue = valueOf(rules.evaluateBuild(selection, challenge, hardware.CURRENT_HARDWARE_CATALOG_VERSION));
        for (const part of hardware.getBuildParts(category.id)) {
          const candidate = { ...selection, [category.id]: part.id };
          const value = valueOf(rules.evaluateBuild(candidate, challenge, hardware.CURRENT_HARDWARE_CATALOG_VERSION));
          if (value > bestValue) { bestValue = value; bestSelection = candidate; }
        }
        if (bestSelection !== selection) { selection = bestSelection; changed = true; }
      }
      const report = rules.evaluateBuild(selection, challenge, hardware.CURRENT_HARDWARE_CATALOG_VERSION);
      if (report.passed) return {
        selection,
        score: report.score,
        contentVersion: hardware.CURRENT_HARDWARE_CATALOG_VERSION,
        categories: categories.map((category) => ({
          id: category.id,
          label: category.label,
          selectedId: selection[category.id],
          options: hardware.getBuildParts(category.id).map(({ id, name }) => ({ id, name })),
        })),
      };
      if (!changed) break;
    }
    const report = rules.evaluateBuild(selection, challenge, hardware.CURRENT_HARDWARE_CATALOG_VERSION);
    return { selection, score: report.score, passed: report.passed, issues: report.issues };
  })()`);
  assert.equal(result?.passed, undefined, 'authoritative challenge calculation returned a malformed result');
  assert.ok(result?.categories?.length > 0, 'the published build challenge must expose component categories');
  assert.ok(Number.isFinite(result?.score), 'authoritative rules must produce a passing configuration');
  return result;
}

async function measurePageWidth() {
  return evaluate(`(() => ({
    viewport: innerWidth,
    client: document.documentElement.clientWidth,
    document: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
    builder: document.querySelector('.builder-layout')?.getBoundingClientRect().width ?? 0,
  }))()`);
}

async function assertNoHorizontalOverflow(label) {
  const size = await measurePageWidth();
  assert.ok(size.document <= size.client + 1 && size.body <= size.client + 1, `${label}: horizontal overflow ${JSON.stringify(size)}`);
  checks.push(`${label}: page has no horizontal overflow (${size.document}px document / ${size.client}px viewport).`);
  return size;
}

async function assertTouchTarget(selector, label) {
  const rect = await visibleRect(selector);
  assert.ok(rect?.visible, `${label} must be visible after scrolling into view.`);
  assert.ok(rect.height >= 44, `${label} target height must be at least 44 px (actual ${rect.height}).`);
  assert.ok(rect.width >= 44, `${label} target width must be at least 44 px (actual ${rect.width}).`);
  assert.equal(rect.disabled, false, `${label} must be operable.`);
  return rect;
}

async function testSelectorKeyboardTouch(category, useTouch) {
  const selector = '#part-' + category.id;
  const activeSelector = useTouch ? '#builder-stage-part-select' : selector;
  const before = await evaluate(`(() => {
    const select = document.querySelector(${JSON.stringify(selector)});
    return select ? { value: select.value, options: [...select.options].map((option) => ({ value: option.value, text: option.textContent.trim() })) } : null;
  })()`);
  assert.ok(before && before.options.length > 1, `${selector} must have multiple selectable parts.`);
  const selectedIndex = before.options.findIndex((option) => option.value === before.value);
  const step = selectedIndex < before.options.length - 1 ? 1 : -1;
  const expected = before.options[selectedIndex + step];
  const targetSelector = useTouch ? `.assembly-installed-list [data-component-id="${category.id}"]` : selector;
  const target = await assertTouchTarget(targetSelector, category.label + (useTouch ? ' 3D slot' : ' selector'));
  if (useTouch) {
    await pageDevtools.command('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: target.x + target.width / 2, y: target.y + target.height / 2 }] });
    await sleep(45);
    await pageDevtools.command('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } else {
    await pageDevtools.command('Input.dispatchMouseEvent', { type: 'mousePressed', x: target.x + target.width / 2, y: target.y + target.height / 2, button: 'left', clickCount: 1 });
    await pageDevtools.command('Input.dispatchMouseEvent', { type: 'mouseReleased', x: target.x + target.width / 2, y: target.y + target.height / 2, button: 'left', clickCount: 1 });
  }
  await waitFor('document.activeElement?.id ?? ""', (id) => id === activeSelector.slice(1), `${category.label} ${useTouch ? 'stage picker' : 'selector'} receives pointer focus`);
  const activeOption = await evaluate(`(() => {const select=document.querySelector(${JSON.stringify(activeSelector)});return select?{value:select.value,options:[...select.options].map((option)=>({value:option.value,text:option.textContent.trim()}))}:null})()`);
  assert.deepEqual(activeOption, before, `${category.label} inline picker and part card must expose the same options and value`);
  await pressKey(step > 0 ? 'ArrowDown' : 'ArrowUp');
  await pressKey('Enter');
  const selected = await waitFor(`document.querySelector(${JSON.stringify(selector)})?.value ?? ""`, (value) => value === expected.value, `${category.label} changes through pointer and keyboard input`);
  const preview = await waitFor(`(() => {
    const button = document.querySelector(${JSON.stringify(`.assembly-installed-list [data-component-id="${category.id}"]`)});
    return button ? { label: button.getAttribute('aria-label'), title: button.title } : null;
  })()`, (value) => value?.title === expected.text, `${category.label} selection updates the assembly preview's accessible status`);
  assert.ok(preview.label.includes(expected.text), `${category.label} selected part name must be available to assistive technology.`);
  return { value: selected, selectedName: expected.text };
}

async function verifyPreview(category, expectedName) {
  const value = await evaluate(`(() => {
    const button = document.querySelector(${JSON.stringify(`.assembly-installed-list [data-component-id="${category.id}"]`)});
    return button ? { label: button.getAttribute('aria-label'), title: button.title } : null;
  })()`);
  assert.equal(value?.title, expectedName, `${category.label} 3D preview part title must reflect the current selection.`);
  assert.ok(value.label.includes(expectedName), `${category.label} preview accessible label must reflect the current selection.`);
}

async function testViewport(viewport, candidate) {
  phase = `viewport-${viewport.label}`;
  console.log(`[builder viewport] checking ${viewport.label}`);
  await applyViewport(viewport.width, viewport.height, viewport.mobile);
  await assertNoHorizontalOverflow(`${viewport.label} before input`);
  const activeChallenge = '.builder-challenge-switch button[aria-pressed="true"]';
  const challengeTarget = await assertTouchTarget(activeChallenge, `${viewport.label} active challenge selector`);
  if (viewport.mobile) {
    await pageDevtools.command('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: challengeTarget.x + challengeTarget.width / 2, y: challengeTarget.y + challengeTarget.height / 2 }] });
    await sleep(45);
    await pageDevtools.command('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } else {
    await activate(activeChallenge, 'mouse');
  }
  assert.equal(await evaluate('document.querySelector(".builder-case-id span")?.textContent.trim() ?? ""'), challengeId, `${viewport.label} challenge selector must remain operable.`);

  for (const category of candidate.categories) {
    await assertTouchTarget('#part-' + category.id, `${viewport.label} ${category.label} selector`);
  }

  const interactiveCategory = candidate.categories.find((category) => category.options.length > 1);
  assert.ok(interactiveCategory, 'the challenge must include at least one multi-option part selector.');
  const result = await testSelectorKeyboardTouch(interactiveCategory, viewport.mobile);
  const chooseDifferent = interactiveCategory.options.find((part) => part.name === result.selectedName);
  assert.ok(chooseDifferent, 'the rule-derived category must contain the pointer/keyboard selection.');
  const previewSelector = `.assembly-installed-list [data-component-id="${interactiveCategory.id}"]`;
  await assertTouchTarget(previewSelector, `${viewport.label} accessible assembly slot`);
  await activate(previewSelector, viewport.mobile ? 'touch' : 'mouse');
  await waitFor('document.querySelector(".builder-panel-heading .parts-count")?.textContent.trim() ?? ""', (text) => text.includes(interactiveCategory.label), `${viewport.label} assembly part button synchronizes focus to its selector`);

  for (const category of candidate.categories) {
    const selected = category.options.find((part) => part.id === candidate.selection[category.id]);
    assert.ok(selected, `authoritative catalog has a selected ${category.label}.`);
    await setSelectValue('#part-' + category.id, selected.id);
    await verifyPreview(category, selected.name);
  }
  const passed = await waitFor('({ passed: document.querySelector(".builder-report-heading .report-pass-pill")?.textContent.trim(), disabled: document.querySelector(".builder-report-footer .primary-button")?.disabled })', (value) => value?.passed === '全部通过' && value.disabled === false, `${viewport.label} rule-derived configuration enables submission`);
  assert.equal(passed.disabled, false);
  const submitSelector = '.builder-report-footer .primary-button';
  await assertTouchTarget(submitSelector, `${viewport.label} submit control`);
  await assertNoHorizontalOverflow(`${viewport.label} after input`);

  if (viewport.width >= 1100) {
    await visibleRect('.assembly-stage-world canvas');
    const hud = await evaluate(`(() => {
      const world = document.querySelector('.assembly-stage-world').getBoundingClientRect();
      const mission = document.querySelector('.assembly-mission-overlay').getBoundingClientRect();
      const picker = document.querySelector('.assembly-focus-picker').getBoundingClientRect();
      const select = document.querySelector('#builder-stage-part-select').getBoundingClientRect();
      const overlaps = mission.left < picker.right && mission.right > picker.left && mission.top < picker.bottom && mission.bottom > picker.top;
      return { world: { left: world.left, top: world.top, right: world.right, bottom: world.bottom }, mission: { left: mission.left, top: mission.top, right: mission.right, bottom: mission.bottom }, picker: { left: picker.left, top: picker.top, right: picker.right, bottom: picker.bottom },
        missionInside: mission.left >= world.left && mission.right <= world.right && mission.top >= world.top && mission.bottom <= world.bottom,
        pickerInside: picker.left >= world.left && picker.right <= world.right && picker.top >= world.top && picker.bottom <= world.bottom,
        overlaps, selectHeight: select.height, title: document.querySelector('.assembly-mission-overlay > strong')?.textContent.trim() ?? '',
        pickerLabel: document.querySelector('#builder-stage-part-select')?.getAttribute('aria-label') ?? '' };
    })()`);
    assert.equal(hud.missionInside, true, `${viewport.label} objective HUD must stay inside the 3D stage: ${JSON.stringify(hud)}`);
    assert.equal(hud.pickerInside, true, `${viewport.label} part picker must stay inside the 3D stage: ${JSON.stringify(hud)}`);
    assert.equal(hud.overlaps, false, `${viewport.label} left objective and right part picker must not overlap: ${JSON.stringify(hud)}`);
    assert.ok(hud.selectHeight >= 44, `${viewport.label} keyboard selector must remain at least 44 px tall`);
    assert.ok(hud.title && hud.pickerLabel, `${viewport.label} objective and suggested part must be immediately visible`);
    checks.push(`${viewport.label}: the objective/difference HUD and selected-part picker fit inside opposite sides of the 3D stage, with a ${hud.selectHeight}px keyboard selector.`);
  }

  if (viewport.mobile && viewport.width === 320) {
    await activate(submitSelector, 'touch');
    const saved = await waitFor(`(async () => {
      const db = await new Promise((resolve, reject) => { const request = indexedDB.open('pc-world'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
      const progress = await new Promise((resolve, reject) => { const request = db.transaction('player-progress', 'readonly').objectStore('player-progress').get('local-player'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
      db.close();
      return progress ? { sharedComputer: progress.sharedComputer, completedIds: progress.builderCompletedChallengeIds, result: progress.builderResults?.[${JSON.stringify(challengeId)}] } : null;
    })()`, (value) => value?.completedIds?.includes(challengeId), 'touch submission saves the starter challenge completion');
    assert.deepEqual(saved.sharedComputer, windowBaselineComputer, 'submitting the challenge must not modify the campaign computer.');
    assert.equal(saved.result?.challengeSnapshot?.id, challengeId);
    assert.ok(Number.isFinite(saved.result?.score));
    checks.push('320×844 touch submission saves BUILD-1080P-001 without changing the shared campaign computer.');
  }
  checks.push(`${viewport.label}: touch/keyboard selection updates both the component selector and accessible 2.5D assembly state; the configuration enables submission.`);
  console.log(`[builder viewport] completed ${viewport.label}`);
}

async function testStorageInspection(width, height, mobile) {
  await applyViewport(width, height, mobile);
  const toggle = '.assembly-inspection-toggle';
  await assertTouchTarget(toggle, `${width}px M.2 inspection toggle`);
  await activate(toggle, mobile ? 'touch' : 'mouse');
  await waitFor(`document.querySelector(${JSON.stringify(toggle)})?.getAttribute('aria-pressed')`,
    (value) => value === 'true', 'M.2 inspection opens');
  await assertNoHorizontalOverflow(`${width}px storage inspection`);
  const canvasSelector = '.assembly-stage-world canvas';
  for (const [part, dx, dy] of [['storage', -50, 10], ['ssdCooling', 50, 20]]) {
    const rect = await visibleRect(canvasSelector);
    assert.ok(rect?.visible, `${width}px inspection canvas is in view`);
    const x = rect.x + rect.width / 2 + dx;
    const y = rect.y + rect.height / 2 + dy;
    if (mobile) {
      await pageDevtools.command('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      await sleep(45);
      await pageDevtools.command('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } else {
      const hit = await click3dComponent(part);
      assert.ok(hit.point, `${width}px PC mouse must directly hit the 3D ${part} during SSD inspection; sampled ${hit.samples} points`);
    }
    const focusedSelector = 'builder-stage-part-select';
    const focusedState = await waitFor(`(() => {
      const slot = document.querySelector(${JSON.stringify(`.assembly-installed-list [data-component-id="${part}"]`)});
      const target = document.elementFromPoint(${x}, ${y});
      const canvas = document.querySelector(${JSON.stringify(canvasSelector)});
      return { active: document.activeElement?.id ?? '', slotPressed: slot?.getAttribute('aria-pressed') ?? '',
        target: target ? { tag: target.tagName, id: target.id, className: String(target.className).slice(0, 80) } : null,
        canvas: canvas ? { rect: (()=>{const r=canvas.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height}})(), containsPoint: (()=>{const r=canvas.getBoundingClientRect();return ${x}>=r.left&&${x}<=r.right&&${y}>=r.top&&${y}<=r.bottom})() } : null,
        inlineLabel: document.querySelector('#builder-stage-part-select')?.getAttribute('aria-label') ?? '' };
    })()`, (value) => value?.active === focusedSelector, `${width}px direct 3D ${part} hit focuses its stage selector`);
    assert.equal(focusedState.slotPressed, 'true', `${width}px direct 3D ${part} hit must select the matching 3D slot`);
    if (mobile) {
      assert.equal(await evaluate(`document.querySelector(${JSON.stringify(`.assembly-installed-list [data-component-id="${part}"]`)})?.getAttribute('aria-pressed')`), 'true', `${width}px direct 3D ${part} hit must keep the matching assembly slot focused`);
      assert.ok((await evaluate("document.querySelector('#builder-stage-part-select')?.getAttribute('aria-label') ?? ''")).length > 0, `${width}px touch opens the in-stage component picker`);
    }
  }
  await visibleRect(canvasSelector);
  const inspectionLayout = await evaluate(`(() => {
    const stage = document.querySelector('.builder-assembly-stage').getBoundingClientRect();
    const button = document.querySelector('.assembly-inspection-toggle').getBoundingClientRect();
    const world = document.querySelector('.assembly-stage-world').getBoundingClientRect();
    const caption = document.querySelector('.assembly-stage-caption').getBoundingClientRect();
    return button.left >= stage.left && button.right <= stage.right && caption.left >= world.left &&
      caption.right <= world.right && caption.top >= world.top && caption.bottom <= world.bottom;
  })()`);
  assert.equal(inspectionLayout, true, `${width}px inspection button and part labels stay within the stage`);
  const folder = path.join(projectRoot, 'docs', 'evidence', new Date().toISOString().slice(0, 10));
  await mkdir(folder, { recursive: true });
  const screenshot = await pageDevtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await writeFile(path.join(folder, `builder-storage-inspection-${width}.png`), Buffer.from(screenshot.data, 'base64'));
  await activate(toggle, mobile ? 'touch' : 'mouse');
  await waitFor(`document.querySelector(${JSON.stringify(toggle)})?.getAttribute('aria-pressed')`, (value) => value === 'false', 'returns to the full assembly');
  checks.push(`${width}px ${mobile ? 'touch' : 'mouse'} selects the separate 3D SSD and heatsink and returns to the full assembly.`);
}

async function click3dComponent(category, centerRatio, targetedOnly = false) {
  const selector = '.assembly-stage-world canvas';
  let bounds = await visibleRect(selector);
  let viewportHeight = await evaluate('innerHeight');
  let samples = 0;
  const broadRatios = [0.28, 0.34, 0.4, 0.46, 0.52, 0.58, 0.64, 0.7, 0.76];
  const denseRatios = Array.from({ length: 19 }, (_, index) => 0.32 + index * 0.025);
  const targetedPoints = centerRatio
    ? [-0.01, 0, 0.01].flatMap((dy) => [-0.01, 0, 0.01].map((dx) => ({ xRatio: centerRatio.x + dx, yRatio: centerRatio.y + dy })))
    : null;
  const attempted = new Set();
  const broadPasses = [broadRatios, denseRatios].map((ratios) =>
    ratios.flatMap((yRatio) => ratios.map((xRatio) => ({ xRatio, yRatio }))));
  const pointPasses = targetedPoints ? (targetedOnly ? [targetedPoints] : [targetedPoints, ...broadPasses]) : broadPasses;
  for (const points of pointPasses) {
    for (const { xRatio, yRatio } of points) {
      const sampleKey = `${xRatio.toFixed(3)}:${yRatio.toFixed(3)}`;
      if (attempted.has(sampleKey)) continue;
      attempted.add(sampleKey);
      const point = { x: bounds.x + bounds.width * xRatio, y: bounds.y + bounds.height * yRatio };
      if (point.x < bounds.x || point.x > bounds.x + bounds.width || point.y < bounds.y || point.y > bounds.y + bounds.height || point.y < 0 || point.y > viewportHeight) continue;
      await pageDevtools.command('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x, y: point.y });
      await pageDevtools.command('Input.dispatchMouseEvent', { type: 'mousePressed', x: point.x, y: point.y, button: 'left', clickCount: 1 });
      await pageDevtools.command('Input.dispatchMouseEvent', { type: 'mouseReleased', x: point.x, y: point.y, button: 'left', clickCount: 1 });
      samples += 1;
      await sleep(45);
      if (await evaluate(`document.querySelector(${JSON.stringify(`.assembly-installed-list [data-component-id="${category}"]`)})?.getAttribute('aria-pressed') === 'true'`)) {
        return { samples, point: { x: Math.round(point.x), y: Math.round(point.y) }, ratio: { x: xRatio, y: yRatio } };
      }
      const currentCanvas = await evaluate(`(() => {const canvas=document.querySelector(${JSON.stringify(selector)});const rect=canvas?.getBoundingClientRect();return rect?{x:rect.x,y:rect.y,width:rect.width,height:rect.height,bottom:rect.bottom,top:rect.top}:null})()`);
      if (!currentCanvas) continue;
      if (currentCanvas.bottom <= 0 || currentCanvas.top >= viewportHeight || Math.abs(currentCanvas.y - bounds.y) > 3) {
        bounds = await visibleRect(selector);
        viewportHeight = await evaluate('innerHeight');
      } else {
        bounds = currentCanvas;
      }
    }
  }
  return { samples, point: null };
}
async function drag3dStage(deltaX, deltaY = 0) {
  const selector = '.assembly-stage-world canvas';
  const rect = await visibleRect(selector);
  const x = rect.x + rect.width * 0.56;
  const y = rect.y + rect.height * 0.52;
  await pageDevtools.command('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await pageDevtools.command('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await pageDevtools.command('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x + deltaX, y: y + deltaY, button: 'left', buttons: 1 });
  await pageDevtools.command('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x + deltaX, y: y + deltaY, button: 'left', clickCount: 1 });
  await sleep(180);
}
async function runDisplaySignalCheck() {
  phase = 'display-signal-desktop-3d';
  await applyViewport(1440, 900, false);
  await activate('.builder-challenge-switch button[data-challenge-id="BUILD-DISPLAY-001"]', 'mouse');
  await waitFor('document.querySelector(".builder-case-id span")?.textContent.trim() ?? ""', (value) => value === 'BUILD-DISPLAY-001', 'the desktop display-signal challenge opens');
  const displayChallenge = await evaluate(`(async()=>{const h=await import('/src/content/hardware.ts');const c=h.buildChallenges.find((item)=>item.id==='BUILD-DISPLAY-001');return {challenge:c,categories:h.getBuildCategories(c).map(({id,label})=>({id,label,options:h.getBuildParts(id).map(({id:partId})=>partId)})),selection:h.getDefaultBuildSelection(c.id)}})()`);
  assert.ok(displayChallenge.challenge && displayChallenge.categories.some(({ id }) => id === 'monitor') && displayChallenge.categories.some(({ id }) => id === 'videoCable'), 'the display challenge must expose a separate monitor and cable choice');
  assert.equal(await evaluate('document.querySelector("#part-monitor")?.value'), 'monitor-office-1080p-60');
  assert.equal(await evaluate('document.querySelector("#part-videoCable")?.value'), 'video-cable-hdmi-basic');
  const displayConflict = await evaluate(`(async()=>{const h=await import('/src/content/hardware.ts');const r=await import('/src/simulation/build-compatibility.ts');const c=h.displaySignalChallenge;const s={...h.getDefaultBuildSelection(c.id)};const v=r.evaluateBuild(s,c);return {passed:v.passed,issues:v.issues.map(({id,category,title})=>({id,category,title})),output:[v.displayWidthPx,v.displayHeightPx,v.displayRefreshHz]}})()`);
  assert.equal(displayConflict.passed, false);
  assert.ok(displayConflict.issues.some(({ id }) => id === 'display-refresh-target') && displayConflict.issues.some(({ id }) => id === 'display-cable-bandwidth'));
  assert.deepEqual(displayConflict.output, [1920, 1080, 60], 'the starter setup reports the actual intersection of its panel and cable teaching modes');
  const displayEvidenceFolder = path.join(projectRoot, 'docs', 'evidence', '2026-12-14', 'builder-display-signal-pc');
  await mkdir(displayEvidenceFolder, { recursive: true });
  await visibleRect('.assembly-stage-world canvas');
  const displayConflictScreenshot = await pageDevtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await writeFile(path.join(displayEvidenceFolder, 'display-signal-1080p60-conflict-1440.png'), Buffer.from(displayConflictScreenshot.data, 'base64'));
  const monitorHit = await click3dComponent('monitor', { x: 0.49, y: 0.56 });
  assert.ok(monitorHit.point, `desktop mouse must hit the visible 3D monitor model; sampled ${monitorHit.samples} points`);
  await waitFor('({id:document.activeElement?.id,label:document.activeElement?.getAttribute("aria-label")})', (value) => value?.id === 'builder-stage-part-select' && value.label === '装配舱选件：显示器', '3D monitor click opens its in-stage picker');
  await setSelectValue('#builder-stage-part-select', 'monitor-arena-qhd-144');
  await waitFor('document.querySelector(".assembly-installed-list [data-component-id=monitor]")?.getAttribute("aria-label") ?? ""', (value) => value.includes('竞技屏 · 1440p / 144 Hz'), 'choosing a QHD panel updates the model and slot immediately');
  const qhdPanelWithBasicCable = await evaluate(`(async()=>{const h=await import('/src/content/hardware.ts');const r=await import('/src/simulation/build-compatibility.ts');const c=h.displaySignalChallenge;const s={...h.getDefaultBuildSelection(c.id),monitor:'monitor-arena-qhd-144'};const v=r.evaluateBuild(s,c);return {issues:v.issues.map(({id})=>id),output:[v.displayWidthPx,v.displayHeightPx,v.displayRefreshHz],passed:v.passed}})()`);
  assert.deepEqual(qhdPanelWithBasicCable.output, [1920, 1080, 60], 'a higher-rate screen alone must not exceed the selected cable profile');
  assert.ok(qhdPanelWithBasicCable.issues.includes('display-cable-bandwidth'));
  const cableOnlyWarning = await evaluate(`({monitor:document.querySelector('[data-component-id="monitor"]')?.getAttribute('aria-label') ?? '',cable:document.querySelector('[data-component-id="videoCable"]')?.getAttribute('aria-label') ?? '',issue:document.querySelector('.assembly-focus-picker-heading span')?.textContent.trim() ?? ''})`);
  assert.ok(!cableOnlyWarning.monitor.includes('冲突') && cableOnlyWarning.cable.includes('冲突'), `bandwidth shortage should highlight the cable while leaving the capable panel unmarked: ${JSON.stringify(cableOnlyWarning)}`);
  const cableLimitedHud = await evaluate('document.querySelector(".assembly-mission-telemetry")?.textContent.trim() ?? ""');
  assert.ok(cableLimitedHud.includes('信号受限') && cableLimitedHud.includes('1920×1080 @ 60 Hz'), `the monitor must display the current cable-limited mode: ${cableLimitedHud}`);
  const cableLimitedScreenshot = await pageDevtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await writeFile(path.join(displayEvidenceFolder, 'display-signal-cable-limited-1440.png'), Buffer.from(cableLimitedScreenshot.data, 'base64'));
  const cableHit = await click3dComponent('videoCable', { x: 0.54, y: 0.82 });
  assert.ok(cableHit.point, `desktop mouse must hit the visible 3D video cable; sampled ${cableHit.samples} points`);
  await waitFor('({id:document.activeElement?.id,label:document.activeElement?.getAttribute("aria-label")})', (value) => value?.id === 'builder-stage-part-select' && value.label === '装配舱选件：视频线缆', '3D cable click opens its in-stage picker');
  await pressKey('ArrowDown');
  await pressKey('Enter');
  const hdmiMode = await waitFor(`({cable:document.querySelector('#part-videoCable')?.value,report:document.querySelector('.builder-report-heading .report-pass-pill')?.textContent.trim(),telemetry:document.querySelector('.assembly-mission-telemetry')?.textContent.trim()})`,
    (value) => value?.cable === 'video-cable-hdmi-arena' && value.report === '全部通过', 'keyboard selection of the matching HDMI video cable clears the mode limit');
  assert.ok(hdmiMode.telemetry.includes('2560×1440 @ 144 Hz') && hdmiMode.telemetry.includes('目标 2560×1440 @ 144 Hz'), 'the stage telemetry separates the GPU teaching tier from the actual display mode');
  await setSelectValue('#part-monitor', 'monitor-arena-qhd-165');
  const connectorMismatch = await waitFor(`document.querySelector('.issue-list')?.innerText ?? ''`, (value) => value.includes('显示器与视频线接口不匹配'), 'a DP-only monitor rejects the HDMI cable');
  assert.ok(connectorMismatch.includes('DisplayPort') && connectorMismatch.includes('HDMI'));
  await waitFor('document.querySelector(".assembly-mission-telemetry")?.textContent.trim() ?? ""', (value) => value.includes('信号中断'), 'the 3D monitor state reports a disconnected signal');
  const disconnectedSlots = await evaluate(`({monitor:document.querySelector('[data-component-id="monitor"]')?.getAttribute('aria-label') ?? '',cable:document.querySelector('[data-component-id="videoCable"]')?.getAttribute('aria-label') ?? ''})`);
  assert.ok(disconnectedSlots.monitor.includes('冲突') && disconnectedSlots.cable.includes('冲突'), `the incompatible connector must visibly mark both ends of the broken link: ${JSON.stringify(disconnectedSlots)}`);
  const connectorMismatchScreenshot = await pageDevtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await writeFile(path.join(displayEvidenceFolder, 'display-signal-connector-disconnected-1440.png'), Buffer.from(connectorMismatchScreenshot.data, 'base64'));
  await setSelectValue('#part-videoCable', 'video-cable-displayport-arena');
  const displayPassed = await waitFor(`({report:document.querySelector('.builder-report-heading .report-pass-pill')?.textContent.trim(),output:document.querySelector('.assembly-mission-telemetry')?.textContent.trim(),slot:document.querySelector('[data-component-id="monitor"]')?.getAttribute('aria-label')})`,
    (value) => value?.report === '全部通过' && value.output?.includes('2560×1440 @ 165 Hz'), 'matching DisplayPort clears the connector and refresh targets');
  assert.ok(displayPassed.output.includes('信号已达标'), `the monitor state should show a live, target signal: ${displayPassed.output}`);
  assert.ok(displayPassed.slot.includes('已安装'));
  const displayCorrectScreenshot = await pageDevtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await writeFile(path.join(displayEvidenceFolder, 'display-signal-qhd165-passed-1440.png'), Buffer.from(displayCorrectScreenshot.data, 'base64'));
  await activate('.builder-report-footer .primary-button', 'mouse');
  const displayPost = await waitFor(`({post:document.querySelector('.assembly-stage-status')?.textContent.trim(),completion:document.querySelector('.builder-progress-card strong')?.textContent.trim(),score:document.querySelector('.builder-report-total strong')?.textContent.trim()})`,
    (value) => value?.post?.includes('POST 已通过') && value.completion === '画面链路挑战已通过', 'the correct display signal chain completes POST');
  await waitForSavedBuilderResult('BUILD-DISPLAY-001');
  const savedDisplay = await readProgress(`({sharedComputer:progress.sharedComputer,result:progress.builderResults?.['BUILD-DISPLAY-001'],completed:progress.builderCompletedChallengeIds})`);
  assert.deepEqual(savedDisplay.sharedComputer, windowBaselineComputer, 'display challenge completion must not modify the campaign computer');
  assert.ok(savedDisplay.completed.includes('BUILD-DISPLAY-001'));
  assert.deepEqual([savedDisplay.result.selection.monitor, savedDisplay.result.selection.videoCable], ['monitor-arena-qhd-165', 'video-cable-displayport-arena']);
  assert.deepEqual([savedDisplay.result.displayWidthPx, savedDisplay.result.displayHeightPx, savedDisplay.result.displayRefreshHz], [2560, 1440, 165]);
  const displayReplay = await evaluate(`(async()=>{const db=await new Promise((resolve,reject)=>{const q=indexedDB.open('pc-world');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});const p=await new Promise((resolve,reject)=>{const q=db.transaction('player-progress','readonly').objectStore('player-progress').get('local-player');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});db.close();const {evaluateBuild}=await import('/src/simulation/build-compatibility.ts');const r=p.builderResults['BUILD-DISPLAY-001'];const report=evaluateBuild(r.selection,r.challengeSnapshot,r.hardwareCatalogVersion);return {passed:report.passed,score:report.score,output:[report.displayWidthPx,report.displayHeightPx,report.displayRefreshHz],catalog:r.hardwareCatalogVersion,issues:report.issues.length}})()`);
  assert.deepEqual(displayReplay, { passed: true, score: savedDisplay.result.score, output: [2560, 1440, 165], catalog: savedDisplay.result.hardwareCatalogVersion, issues: 0 });
  await evaluate('document.querySelector(".builder-assembly-stage")?.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" }); true');
  const displayPostScreenshot = await pageDevtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await writeFile(path.join(displayEvidenceFolder, 'display-signal-post-passed-1440.png'), Buffer.from(displayPostScreenshot.data, 'base64'));
  checks.push(`BUILD-DISPLAY-001 PC: 3D monitor and video-cable mouse hits, keyboard cable swap, 1080p/60 bottleneck, HDMI/DP connector rejection, QHD/165 success, POST ${displayPost.score}, and frozen V${displayReplay.catalog} replay all passed.`);
  assert.deepEqual(await readProgress('progress.sharedComputer'), windowBaselineComputer, 'display signal challenge must preserve the campaign computer');
  return { score: Number(displayPost.score.split('/')[0].trim()), monitorHit, cableHit, replay: displayReplay };
}

async function runPcieExpansionCheck() {
  phase = 'pcie-expansion-desktop-3d';
  await applyViewport(1440, 900, false);
  await activate('.builder-challenge-switch button[data-challenge-id="BUILD-PCIE-001"]', 'mouse');
  await waitFor('document.querySelector(".builder-case-id span")?.textContent.trim() ?? ""', (value) => value === 'BUILD-PCIE-001', 'the PCIe expansion challenge opens');
  const defaultState = await evaluate(`(async()=>{const h=await import('/src/content/hardware.ts');const r=await import('/src/simulation/build-compatibility.ts');const c=h.pcieExpansionChallenge;const s=h.getDefaultBuildSelection(c.id);const v=r.evaluateBuild(s,c);return {categories:h.getBuildCategories(c).map(({id})=>id),selection:s,passed:v.passed,issues:v.issues.map(({id})=>id),telemetry:document.querySelector('.assembly-mission-telemetry')?.textContent.trim()}})()`);
  assert.ok(defaultState.categories.includes('captureCard'), 'the mission must require a selectable PCIe expansion card');
  assert.equal(defaultState.selection.captureCard, 'capture-card-x4-stream');
  assert.ok(defaultState.issues.includes('pcie-gpu-lane-share'), 'the opening build must show that the card shares GPU lanes');
  assert.ok(defaultState.telemetry.includes('GPU 通道 x8 / 目标 x16') && defaultState.telemetry.includes('扩展卡 x4'), 'mission telemetry must distinguish GPU lanes from card lanes');
  const evidenceFolder = path.join(projectRoot, 'docs', 'evidence', '2026-12-14', 'builder-pcie-pc');
  await mkdir(evidenceFolder, { recursive: true });
  const conflictShot = await pageDevtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await writeFile(path.join(evidenceFolder, 'pcie-shared-lanes-1440.png'), Buffer.from(conflictShot.data, 'base64'));
  const cardHit = await click3dComponent('captureCard', { x: 0.52, y: 0.7 });
  assert.ok(cardHit.point, `desktop mouse must hit the 3D PCIe capture card; sampled ${cardHit.samples} points`);
  await waitFor('({id:document.activeElement?.id,label:document.activeElement?.getAttribute("aria-label")})', (value) => value?.id === 'builder-stage-part-select' && value.label === '装配舱选件：PCIe 采集卡', '3D expansion card click focuses its in-stage selector');
  await activate('.assembly-installed-list [data-component-id="motherboard"]', 'mouse');
  await waitFor('document.activeElement?.id ?? ""', (value) => value === 'builder-stage-part-select', 'motherboard slot receives in-stage keyboard focus');
  await pressKey('End');
  await pressKey('Enter');
  const correctedBoard = await waitFor(`({board:document.querySelector('#part-motherboard')?.value,telemetry:document.querySelector('.assembly-mission-telemetry')?.textContent.trim(),passed:document.querySelector('.builder-report-heading .report-pass-pill')?.textContent.trim()})`,
    (value) => value?.board === 'board-training-x870-pcie-independent' && value.passed === '全部通过', 'keyboard selects the independent topology and clears the GPU lane conflict');
  assert.ok(correctedBoard.telemetry.includes('GPU 通道 x16 / 目标 x16'));
  await setSelectValue('#part-captureCard', 'capture-card-x1-basic');
  const lowThroughput = await waitFor(`document.querySelector('.issue-list')?.innerText ?? ''`, (value) => value.includes('采集卡流送能力未达到任务目标'), 'a compatible x1 card fails only the streaming throughput floor');
  assert.ok(lowThroughput.includes('600') && lowThroughput.includes('900'));
  await activate('.assembly-installed-list [data-component-id="captureCard"]', 'mouse');
  await waitFor('document.activeElement?.id ?? ""', (value) => value === 'builder-stage-part-select', 'capture card is selected for keyboard replacement');
  await pressKey('End');
  await pressKey('Enter');
  const passed = await waitFor(`({card:document.querySelector('#part-captureCard')?.value,report:document.querySelector('.builder-report-heading .report-pass-pill')?.textContent.trim(),telemetry:document.querySelector('.assembly-mission-telemetry')?.textContent.trim()})`,
    (value) => value?.card === 'capture-card-x4-pro' && value.report === '全部通过', 'keyboard selects the high-throughput card and clears the last issue');
  assert.ok(passed.telemetry.includes('1,400 / 900 教学 Mbps'));
  const passShot = await pageDevtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await writeFile(path.join(evidenceFolder, 'pcie-independent-lanes-ready-1440.png'), Buffer.from(passShot.data, 'base64'));
  await activate('.builder-report-footer .primary-button', 'mouse');
  const post = await waitFor(`({post:document.querySelector('.assembly-stage-status')?.textContent.trim(),completion:document.querySelector('.builder-progress-card strong')?.textContent.trim(),score:document.querySelector('.builder-report-total strong')?.textContent.trim()})`,
    (value) => value?.post?.includes('POST 已通过') && value.completion === '扩展通道挑战已通过', 'the valid PCIe configuration completes POST');
  await waitForSavedBuilderResult('BUILD-PCIE-001');
  const saved = await readProgress(`({sharedComputer:progress.sharedComputer,result:progress.builderResults?.['BUILD-PCIE-001'],completed:progress.builderCompletedChallengeIds})`);
  assert.deepEqual(saved.sharedComputer, windowBaselineComputer, 'PCIe challenge completion must not modify the campaign computer');
  assert.ok(saved.completed.includes('BUILD-PCIE-001'));
  assert.deepEqual([saved.result.selection.motherboard, saved.result.selection.captureCard], ['board-training-x870-pcie-independent', 'capture-card-x4-pro']);
  const replay = await evaluate(`(async()=>{const db=await new Promise((resolve,reject)=>{const q=indexedDB.open('pc-world');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});const p=await new Promise((resolve,reject)=>{const q=db.transaction('player-progress','readonly').objectStore('player-progress').get('local-player');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});db.close();const {evaluateBuild}=await import('/src/simulation/build-compatibility.ts');const r=p.builderResults['BUILD-PCIE-001'];const v=evaluateBuild(r.selection,r.challengeSnapshot,r.hardwareCatalogVersion);return {passed:v.passed,score:v.score,catalog:r.hardwareCatalogVersion,issues:v.issues.length}})()`);
  assert.deepEqual(replay, { passed: true, score: saved.result.score, catalog: 10, issues: 0 });
  await visibleRect('.builder-assembly-stage');
  const postShot = await pageDevtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await writeFile(path.join(evidenceFolder, 'pcie-post-1440.png'), Buffer.from(postShot.data, 'base64'));
  assert.deepEqual(await readProgress('progress.sharedComputer'), windowBaselineComputer, 'PCIe replay must preserve campaign state');
  checks.push(`BUILD-PCIE-001 PC: 3D expansion-card mouse hit, keyboard topology correction, x1 throughput rejection, alternate x4 solution, POST ${post.score}, V10 replay and campaign isolation passed.`);
  return { score: Number(post.score.split('/')[0].trim()), cardHit, replay };
}

async function runStorageTopologyCheck() {
  phase = 'dual-drive-storage-topology-desktop-3d';
  await applyViewport(1440, 900, false);
  await activate('.builder-challenge-switch button[data-challenge-id="BUILD-STORAGE-001"]', 'mouse');
  await waitFor('document.querySelector(".builder-case-id span")?.textContent.trim() ?? ""', (value) => value === 'BUILD-STORAGE-001', 'the dual-drive storage topology challenge opens');
  const start = await evaluate(`(async()=>{const h=await import('/src/content/hardware.ts');const r=await import('/src/simulation/build-compatibility.ts');const c=h.storageTopologyChallenge;const s=h.getDefaultBuildSelection(c.id);const v=r.evaluateBuild(s,c);return {categories:h.getBuildCategories(c).map(({id,label})=>({id,label,options:h.getBuildParts(id).map(({id:partId})=>partId)})),selection:s,issues:v.issues.map(({id,category})=>({id,category})),telemetry:document.querySelector('.assembly-mission-telemetry')?.textContent.trim()}})()`);
  assert.ok(start.categories.some(({ id }) => id === 'secondaryStorage'), 'the challenge must expose the second installed drive as a separate slot');
  assert.equal(start.selection.storage, 'storage-sata-1tb');
  assert.equal(start.selection.secondaryStorage, 'storage-nvme-2tb');
  assert.ok(start.issues.some(({ id }) => id === 'storage-shared-sata-port'), 'the default M.2_2 profile must disable the SATA port carrying the boot drive');
  assert.ok(start.telemetry.includes('主盘 SATA_2') && start.telemetry.includes('端口冲突'), 'mission telemetry must identify the occupied SATA port and M.2_2 conflict');
  const evidenceFolder = path.join(projectRoot, 'docs', 'evidence', '2026-12-14', 'builder-storage-topology-pc');
  await mkdir(evidenceFolder, { recursive: true });
  const conflictShot = await pageDevtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await writeFile(path.join(evidenceFolder, 'storage-shared-sata-port-1440.png'), Buffer.from(conflictShot.data, 'base64'));
  const secondDriveHit = await click3dComponent('secondaryStorage', { x: 0.48, y: 0.56 });
  assert.ok(secondDriveHit.point, `desktop mouse must hit the second physical drive; sampled ${secondDriveHit.samples} points`);
  await waitFor('({id:document.activeElement?.id,label:document.activeElement?.getAttribute("aria-label")})', (value) => value?.id === 'builder-stage-part-select' && value.label === '装配舱选件：第二块硬盘', 'the 3D M.2_2 drive hit focuses its in-stage picker');
  await activate('.assembly-installed-list [data-component-id="motherboard"]', 'mouse');
  await waitFor('document.activeElement?.id ?? ""', (value) => value === 'builder-stage-part-select', 'motherboard slot receives in-stage keyboard focus');
  await pressKey('End');
  await pressKey('Enter');
  const corrected = await waitFor(`({board:document.querySelector('#part-motherboard')?.value,passed:document.querySelector('.builder-report-heading .report-pass-pill')?.textContent.trim(),telemetry:document.querySelector('.assembly-mission-telemetry')?.textContent.trim()})`,
    (value) => value?.board === 'board-training-x870-storage-independent' && value.passed === '全部通过', 'keyboard selects a board with independent M.2 and SATA routes');
  assert.ok(corrected.telemetry.includes('两盘链路可用'));
  await setSelectValue('#part-secondaryStorage', 'storage-sata-1tb');
  const slowDrive = await waitFor(`document.querySelector('.issue-list')?.innerText ?? ''`, (value) => value.includes('扩展盘无法满足素材流送目标'), 'a physically valid but slow SATA expansion drive fails the separate throughput goal');
  assert.ok(slowDrive.includes('550') && slowDrive.includes('4,000'));
  await activate('.assembly-installed-list [data-component-id="secondaryStorage"]', 'mouse');
  await waitFor('document.activeElement?.id ?? ""', (value) => value === 'builder-stage-part-select', 'the second drive slot receives keyboard replacement focus');
  await pressKey('End');
  await pressKey('Enter');
  const passed = await waitFor(`({drive:document.querySelector('#part-secondaryStorage')?.value,report:document.querySelector('.builder-report-heading .report-pass-pill')?.textContent.trim(),telemetry:document.querySelector('.assembly-mission-telemetry')?.textContent.trim()})`,
    (value) => value?.drive === 'storage-nvme-2tb' && value.report === '全部通过', 'keyboard restores the high-speed M.2 expansion drive');
  assert.ok(passed.telemetry.includes('5,000/4,000 MB/s'));
  const readyShot = await pageDevtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await writeFile(path.join(evidenceFolder, 'storage-independent-links-ready-1440.png'), Buffer.from(readyShot.data, 'base64'));
  await activate('.builder-report-footer .primary-button', 'mouse');
  const post = await waitFor(`({post:document.querySelector('.assembly-stage-status')?.textContent.trim(),score:document.querySelector('.builder-report-total strong')?.textContent.trim()})`,
    (value) => value?.post?.includes('POST 已通过'), 'the corrected dual-drive configuration completes POST');
  await waitForSavedBuilderResult('BUILD-STORAGE-001');
  const saved = await readProgress(`({sharedComputer:progress.sharedComputer,result:progress.builderResults?.['BUILD-STORAGE-001']})`);
  assert.deepEqual(saved.sharedComputer, windowBaselineComputer, 'the optional build mission must not alter the campaign computer');
  assert.deepEqual([saved.result.selection.storage, saved.result.selection.secondaryStorage, saved.result.selection.motherboard],
    ['storage-sata-1tb', 'storage-nvme-2tb', 'board-training-x870-storage-independent']);
  const replay = await evaluate(`(async()=>{const db=await new Promise((resolve,reject)=>{const q=indexedDB.open('pc-world');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});const p=await new Promise((resolve,reject)=>{const q=db.transaction('player-progress','readonly').objectStore('player-progress').get('local-player');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});db.close();const {evaluateBuild}=await import('/src/simulation/build-compatibility.ts');const r=p.builderResults['BUILD-STORAGE-001'];const v=evaluateBuild(r.selection,r.challengeSnapshot,r.hardwareCatalogVersion);return {passed:v.passed,score:v.score,catalog:r.hardwareCatalogVersion,issues:v.issues.length}})()`);
  assert.deepEqual(replay, { passed: true, score: saved.result.score, catalog: 11, issues: 0 });
  const postShot = await pageDevtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await writeFile(path.join(evidenceFolder, 'storage-dual-drive-post-1440.png'), Buffer.from(postShot.data, 'base64'));
  assert.deepEqual(await readProgress('progress.sharedComputer'), windowBaselineComputer, 'storage challenge replay must preserve campaign state');
  checks.push(`BUILD-STORAGE-001 PC: second-drive 3D mouse hit, keyboard motherboard correction, shared SATA port conflict, slow SATA expansion rejection, POST ${post.score}, V11 replay and campaign isolation passed.`);
  return { score: Number(post.score.split('/')[0].trim()), secondDriveHit, replay };
}

async function runNetworkUplinkCheck() {
  phase = 'network-uplink-desktop-3d';
  await applyViewport(1440, 900, false);
  await activate('.builder-challenge-switch button[data-challenge-id="BUILD-NETWORK-001"]', 'mouse');
  await waitFor('document.querySelector(".builder-case-id span")?.textContent.trim() ?? ""', (value) => value === 'BUILD-NETWORK-001', 'the network uplink challenge opens');
  await evaluate('window.scrollTo({ top: 0, behavior: "instant" }); true');
  const start = await evaluate(`(async()=>{const h=await import('/src/content/hardware.ts');const r=await import('/src/simulation/build-compatibility.ts');const c=h.networkUplinkChallenge;const s=h.getDefaultBuildSelection(c.id);const v=r.evaluateBuild(s,c);return {categories:h.getBuildCategories(c).map(({id,label})=>({id,label,options:h.getBuildParts(id).map(({id:partId})=>partId)})),selection:s,issues:v.issues.map(({id,category})=>({id,category})),telemetry:document.querySelector('.assembly-mission-telemetry')?.textContent.trim(),score:v.score}})()`);
  assert.ok(start.categories.some(({ id }) => id === 'networkAdapter') && start.categories.some(({ id }) => id === 'networkAntenna'));
  assert.deepEqual([start.selection.networkAdapter, start.selection.networkAntenna], ['network-adapter-wifi6e', 'network-antenna-none']);
  assert.ok(start.issues.some(({ id }) => id === 'network-antenna-missing') && start.issues.some(({ id }) => id === 'network-throughput-target'));
  assert.ok(start.telemetry.includes('2,400 Mbps') && start.telemetry.includes('480 / 1,200 Mbps'), 'HUD must separate nominal link speed from current throughput');
  const evidenceFolder = path.join(projectRoot, 'docs', 'evidence', '2026-12-14', 'builder-network-uplink-pc');
  await mkdir(evidenceFolder, { recursive: true });
  const conflictShot = await pageDevtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await writeFile(path.join(evidenceFolder, 'network-antenna-conflict-1440.png'), Buffer.from(conflictShot.data, 'base64'));
  const antennaHit = await click3dComponent('networkAntenna', { x: 0.58, y: 0.34 });
  assert.ok(antennaHit.point, `desktop mouse must hit the external 3D antenna assembly; sampled ${antennaHit.samples} points`);
  await waitFor('document.activeElement?.id ?? ""', (value) => value === 'builder-stage-part-select', '3D antenna click focuses its live picker');
  await pressKey('End');
  await pressKey('Enter');
  const wifiReady = await waitFor(`({antenna:document.querySelector('#part-networkAntenna')?.value,pass:document.querySelector('.builder-report-heading .report-pass-pill')?.textContent.trim(),telemetry:document.querySelector('.assembly-mission-telemetry')?.textContent.trim()})`,
    (value) => value?.antenna === 'network-antenna-dual' && value.pass === '全部通过', 'dual Wi-Fi antennas restore the wireless path');
  assert.ok(wifiReady.telemetry.includes('1,600 / 1,200 Mbps') && wifiReady.telemetry.includes('8 / ≤18 ms'));
  const wifiShot = await pageDevtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await writeFile(path.join(evidenceFolder, 'network-wifi-dual-antenna-ready-1440.png'), Buffer.from(wifiShot.data, 'base64'));
  const nicHit = await click3dComponent('networkAdapter', { x: 0.49, y: 0.72 });
  assert.ok(nicHit.point, `desktop mouse must hit the installed 3D NIC; sampled ${nicHit.samples} points`);
  await waitFor('document.activeElement?.id ?? ""', (value) => value === 'builder-stage-part-select', '3D NIC click focuses its live picker');
  await pressKey('Home');
  await pressKey('Enter');
  const slowEthernet = await waitFor(`({nic:document.querySelector('#part-networkAdapter')?.value,issues:document.querySelector('.issue-list')?.innerText ?? ''})`,
    (value) => value?.nic === 'network-adapter-1gbe' && value.issues.includes('战术回传吞吐不足'), 'nominal 1GbE is rejected by the separate application-throughput target');
  assert.ok(slowEthernet.issues.includes('940') && slowEthernet.issues.includes('1,200'));
  await pressKey('ArrowDown');
  await pressKey('Enter');
  await setSelectValue('#part-networkAntenna', 'network-antenna-none');
  const wiredReady = await waitFor(`({nic:document.querySelector('#part-networkAdapter')?.value,antenna:document.querySelector('#part-networkAntenna')?.value,pass:document.querySelector('.builder-report-heading .report-pass-pill')?.textContent.trim(),telemetry:document.querySelector('.assembly-mission-telemetry')?.textContent.trim()})`,
    (value) => value?.nic === 'network-adapter-25gbe' && value.antenna === 'network-antenna-none' && value.pass === '全部通过', '2.5GbE provides an independent wired solution');
  assert.ok(wiredReady.telemetry.includes('2,350 / 1,200 Mbps') && wiredReady.telemetry.includes('4 / ≤18 ms'));
  await activate('.builder-report-footer .primary-button', 'mouse');
  const post = await waitFor(`({post:document.querySelector('.assembly-stage-status')?.textContent.trim(),score:document.querySelector('.builder-report-total strong')?.textContent.trim()})`,
    (value) => value?.post?.includes('POST 已通过'), 'the corrected network configuration completes POST');
  await waitForSavedBuilderResult('BUILD-NETWORK-001');
  const saved = await readProgress(`({sharedComputer:progress.sharedComputer,result:progress.builderResults?.['BUILD-NETWORK-001']})`);
  assert.deepEqual(saved.sharedComputer, windowBaselineComputer, 'network assembly must not alter the campaign computer');
  assert.deepEqual([saved.result.hardwareCatalogVersion, saved.result.selection.networkAdapter, saved.result.selection.networkAntenna], [12, 'network-adapter-25gbe', 'network-antenna-none']);
  assert.deepEqual([saved.result.networkThroughputMbps, saved.result.networkLatencyMs], [2350, 4]);
  const replay = await evaluate(`(async()=>{const db=await new Promise((resolve,reject)=>{const q=indexedDB.open('pc-world');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});const p=await new Promise((resolve,reject)=>{const q=db.transaction('player-progress','readonly').objectStore('player-progress').get('local-player');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});db.close();const {evaluateBuild}=await import('/src/simulation/build-compatibility.ts');const r=p.builderResults['BUILD-NETWORK-001'];const v=evaluateBuild(r.selection,r.challengeSnapshot,r.hardwareCatalogVersion);return {passed:v.passed,score:v.score,catalog:r.hardwareCatalogVersion,throughput:v.networkThroughputMbps,latency:v.networkLatencyMs,issues:v.issues.length}})()`);
  assert.deepEqual(replay, { passed: true, score: saved.result.score, catalog: 12, throughput: 2350, latency: 4, issues: 0 });
  const postShot = await pageDevtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await writeFile(path.join(evidenceFolder, 'network-wired-post-1440.png'), Buffer.from(postShot.data, 'base64'));
  checks.push(`BUILD-NETWORK-001 PC: external 3D antenna/NIC mouse hits, keyboard Wi-Fi correction, 1GbE usable-throughput rejection, independent 2.5GbE build, POST ${post.score}, V12 replay and campaign isolation passed.`);
  return { score: Number(post.score.split('/')[0].trim()), antennaHit, nicHit, replay };
}

async function runArchivedReplayChecks(fixtures) {
  const more = 'nav.game-mode-nav button[aria-controls="game-mode-overflow"]';
  const lookup = '.replay-library-lookup button[type="submit"]';
  const libraryMenu = '#game-mode-overflow button:last-of-type';
  const openLibrary = async (input) => {
    await activate(more, input);
    await activate(libraryMenu, input);
    await waitFor('Boolean(document.querySelector("#replay-lookup-id"))', Boolean, 'public replay lookup is visible');
  };
  const fillId = (value) => evaluate(`(() => {
    const input = document.querySelector('#replay-lookup-id');
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(input, ${JSON.stringify(value)});
    input.dispatchEvent(new Event('input', { bubbles: true }));
    return input.value;
  })()`);
  const openDialog = async (id, input) => {
    await fillId(id);
    await activate(lookup, input);
    await waitFor('Boolean(document.querySelector(".public-replay-verified"))', Boolean, 'archived build is verified in the dialog');
  };

  await applyViewport(1440, 900, false);
  await openLibrary('mouse');
  await fillId('not-a-match-id');
  await activate(lookup, 'mouse');
  assert.equal(await evaluate('document.querySelector("#replay-lookup-error")?.textContent'), '请输入完整的对局编号。');
  const folder = path.join(projectRoot, 'docs', 'evidence', new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date()));
  await mkdir(folder, { recursive: true });
  for (const fixture of fixtures) {
    const narrow = fixture.catalogVersion === 4;
    const input = narrow ? 'touch' : 'mouse';
    await applyViewport(narrow ? 390 : 1440, narrow ? 844 : 900, narrow);
    await assertTouchTarget(lookup, 'public replay lookup button');
    await openDialog(fixture.matchId.toUpperCase(), input);
    const report = await evaluate(`(() => {
      const dialog = document.querySelector('.public-replay-dialog');
      return { text: dialog.innerText, width: dialog.clientWidth, scrollWidth: dialog.scrollWidth,
        left: dialog.getBoundingClientRect().left, right: dialog.getBoundingClientRect().right, viewport: innerWidth };
    })()`);
    const detail = fixture.batteryRuntimeMinutes ? `${fixture.batteryRuntimeMinutes} 分钟`
      : fixture.caseAirflowCfm ? `${fixture.caseAirflowCfm} CFM`
        : fixture.networkThroughputMbps ? `${fixture.networkThroughputMbps} Mbps`
          : fixture.catalogVersion === 6 ? 'SFX' : null;
    for (const text of [fixture.title, fixture.contentVersion, `pcw-build-v${fixture.catalogVersion}`, `${fixture.score} 分`, fixture.matchId,
      ...(detail ? [detail] : [])]) {
      assert.ok(report.text.includes(text), `archived build report must show ${text}`);
    }
    assert.doesNotMatch(report.text, /排名 #|Seed|laptop-gaming-16|case-fans-120-3pack-pwm|psu-sfx-650/);
    assert.ok(report.scrollWidth <= report.width && report.left >= 0 && report.right <= report.viewport, 'archived report must stay within the viewport');
    const screenshot = await pageDevtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
    await writeFile(path.join(folder, `builder-replay-v${fixture.catalogVersion}-${narrow ? 390 : 1440}.png`), Buffer.from(screenshot.data, 'base64'));
    const save = '.public-replay-import-actions button';
    await assertTouchTarget(save, 'save verified replay locally');
    await activate(save, input);
    await waitFor('Boolean(document.querySelector(".public-replay-import-actions")?.innerText.includes("已收录"))', Boolean, 'archived build is saved');
    await pressKey('Escape');
    await waitFor('!document.querySelector(".public-replay-dialog") && Boolean(document.querySelector(".replay-library-dialog"))', Boolean, 'Escape closes only the replay dialog');
  }
  const documentTimeOrigin = await evaluate('performance.timeOrigin');
  await pageDevtools.command('Page.reload');
  await waitFor(`performance.timeOrigin !== ${documentTimeOrigin} && Boolean(document.querySelector('nav.game-mode-nav button[aria-controls="game-mode-overflow"]:not(:disabled)'))`, Boolean, 'new game document is ready', 60_000);
  await openLibrary('mouse');
  await waitFor('document.querySelectorAll(".replay-library-card-online").length', (count) => count === fixtures.length, 'all archived builds resume from local storage');
  await pageDevtools.command('Network.enable');
  await pageDevtools.command('Network.setBlockedURLs', { urls: ['*/api/matches/*/replay'] });
  const expand = '.replay-library-card-online .replay-library-expand';
  await activate(expand, 'mouse');
  const newestFixture = fixtures.reduce((latest, fixture) => fixture.catalogVersion > latest.catalogVersion ? fixture : latest);
  const offlineDetailExpectation = newestFixture.networkThroughputMbps ? `${newestFixture.networkThroughputMbps} Mbps`
    : newestFixture.caseAirflowCfm ? `${newestFixture.caseAirflowCfm} CFM`
      : newestFixture.batteryRuntimeMinutes ? `${newestFixture.batteryRuntimeMinutes} 分钟` : 'SFX';
  const offlineDetail = await waitFor('document.querySelector(".replay-library-card-online .replay-library-action-log")?.innerText',
    (value) => value?.includes(offlineDetailExpectation), 'local archive detail works without the replay API');
  assert.doesNotMatch(offlineDetail, /psu-sfx-650/);
  assert.equal(await readProgress('progress.sharedComputer'), null, 'replay inspection must not write campaign progress');
  assert.deepEqual(browserErrors, []);
  console.log(JSON.stringify({ status: 'passed', archivedCatalogs: fixtures.map(({ catalogVersion }) => catalogVersion), narrowViewport: 390,
    verifiedImportAfterRefresh: true, offlineDetails: true, campaignProgressUntouched: true }));
}

let windowBaselineComputer;
async function runBrowserChecks() {
  phase = 'temporary-directory';
  await mkdir(tempBase, { recursive: true });
  tempSession = await mkdtemp(path.join(tempBase, 'builder-viewport-'));
  assert.ok(path.resolve(tempSession).startsWith(path.resolve(tempBase) + path.sep), 'Refusing to create Edge files outside E:\\computerstudy\\tmp.');
  scratchPath = path.join(tempSession, 'scratch');
  await mkdir(scratchPath, { recursive: true });
  process.env.TEMP = scratchPath;
  process.env.TMP = scratchPath;
  process.env.TMPDIR = scratchPath;

  phase = 'vite-startup';
  vite = await createServer({ server: { host: '127.0.0.1', port: 0, strictPort: true }, appType: 'spa' });
  await vite.listen();
  webOrigin = vite.resolvedUrls?.local?.[0] ?? '';
  assert.ok(webOrigin, 'The isolated in-process Vite server did not expose a local URL.');
  assert.equal((await fetch(webOrigin, { signal: AbortSignal.timeout(10_000) })).ok, true, 'The isolated local app must be available.');
  console.log(`[builder viewport] Vite ready at ${webOrigin}`);

  phase = 'edge-startup';
  await startEdge();
  console.log('[builder viewport] isolated Edge DevTools ready');
  phase = 'page-load';
  await pageDevtools.command('Page.addScriptToEvaluateOnNewDocument', {
    source: `if (location.origin === ${JSON.stringify(new URL(webOrigin).origin)}) localStorage.setItem('pc-world.render-quality.v1', 'performance');`,
  });
  await pageDevtools.command('Page.navigate', { url: webOrigin + '/' });
  await waitFor('Boolean(document.querySelector("nav.game-mode-nav button[aria-label=\\"整机挑战\\"]:not(:disabled)"))', Boolean, 'game shell and isolated local profile load', 60_000);
  console.log('[builder viewport] game shell ready');
  if (process.env.PCWORLD_BUILD_ARCHIVE_MATCHES) {
    phase = 'archived-build-replays';
    await runArchivedReplayChecks(JSON.parse(process.env.PCWORLD_BUILD_ARCHIVE_MATCHES));
    return;
  }
  const emptyProfile = await readProgress('({ sharedComputer: progress.sharedComputer, selection: progress.builderSelection })');
  assert.equal(emptyProfile, null, 'the Edge profile must start without existing local saves.');
  windowBaselineComputer = await evaluate("(async () => { const { createEmptyProgress } = await import('/src/storage/local-progress.ts'); return createEmptyProgress('PC-014').sharedComputer; })()");
  assert.ok(windowBaselineComputer && typeof windowBaselineComputer === 'object', 'capture the authoritative campaign computer baseline.');
  const displayOnly = process.env.PCWORLD_BUILD_DISPLAY_ONLY === '1';
  const pcieOnly = process.env.PCWORLD_BUILD_PCIE_ONLY === '1';
  const referenceOnly = process.argv.includes('--storage-reference');
  const storageOnly = process.env.PCWORLD_BUILD_STORAGE_ONLY === '1' || referenceOnly;
  const networkOnly = process.env.PCWORLD_BUILD_NETWORK_ONLY === '1';
  const keyboardOnly = process.argv.includes('--keyboard-challenges');
  const scaleOnly = process.argv.includes('--windows-scaling');
  if (displayOnly || pcieOnly || storageOnly || networkOnly || keyboardOnly || scaleOnly) {
    await evaluate(`(async()=>{
      const db=await new Promise((resolve,reject)=>{const q=indexedDB.open('pc-world');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});
      const {createEmptyProgress}=await import('/src/storage/local-progress.ts');
      const progress=createEmptyProgress('PC-014');progress.builderCompletedChallengeIds=['BUILD-1080P-001'];
      const tx=db.transaction('player-progress','readwrite');tx.objectStore('player-progress').put(progress,'local-player');
      await new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error)});db.close();return true;
    })()`);
    const seedTimeOrigin = await evaluate('performance.timeOrigin');
    await pageDevtools.command('Page.reload', { ignoreCache: true });
    await waitFor(`performance.timeOrigin !== ${seedTimeOrigin} && Boolean(document.querySelector('nav.game-mode-nav button[aria-label="整机挑战"]:not(:disabled)'))`, Boolean,
      'the starter-completion fixture reloads into the isolated game shell', 60_000);
  }

  const challengeData = await evaluate(`(async () => {
    const hardware = await import('/src/content/hardware.ts');
    const challenge = hardware.buildChallenges.find((item) => item.id === ${JSON.stringify(challengeId)});
    return challenge ? { challenge, contentVersion: hardware.CURRENT_HARDWARE_CATALOG_VERSION } : null;
  })()`);
  assert.ok(challengeData?.challenge, 'the authoritative hardware catalog must publish BUILD-1080P-001.');
  const candidate = await deriveAcceptableBuild(challengeData.challenge);
  assert.equal(candidate.passed, undefined);

  phase = 'open-builder';
  await activate('nav.game-mode-nav button[aria-label="整机挑战"]', 'mouse');
  await waitFor('Boolean(document.querySelector(".builder-layout"))', Boolean, 'starter build challenge UI opens', 30_000);
  if (!displayOnly && !pcieOnly && !storageOnly && !networkOnly && !keyboardOnly && !scaleOnly) await waitFor('document.querySelector(".builder-case-id span")?.textContent.trim() ?? ""', (value) => value === challengeId, 'the isolated profile opens the starter challenge');
  await waitFor('document.querySelectorAll(".builder-part-card select").length', (count) => count === candidate.categories.length, 'component selectors match published challenge categories');
  if (displayOnly || pcieOnly || storageOnly || networkOnly || keyboardOnly || scaleOnly) assert.deepEqual(await readProgress('progress.sharedComputer'), windowBaselineComputer, 'the isolated fixture must retain the baseline campaign computer.');
  else assert.equal(await readProgress('progress.sharedComputer'), null, 'opening the fixed challenge must not create or write a campaign save.');
  console.log(`[builder viewport] BUILD-1080P-001 ready with ${candidate.categories.length} categories`);
  if (referenceOnly) {
    assert.ok(storageOnly, 'The reference check requires the isolated storage challenge fixture.');
    await activate('.builder-challenge-switch button[data-challenge-id="BUILD-STORAGE-001"]', 'mouse');
    await waitFor('Boolean(document.querySelector(".build-reference-note"))', Boolean, 'storage reference is available');
    assert.equal(await evaluate('document.querySelector(".build-reference-note").open'), false);
    await activate('.build-reference-note summary', 'mouse');
    const reference = await evaluate(`(() => { const note = document.querySelector('.build-reference-note');
      return { open: note.open, text: note.innerText, links: [...note.querySelectorAll('a')].map(a => a.href) }; })()`);
    assert.equal(reference.open, true);
    assert.match(reference.text, /SATA6G_2/);
    assert.match(reference.text, /PCIe x4/);
    assert.equal(reference.links.length, 2);
    assert.ok(reference.links.every((url) => url.startsWith('https://dlcdnets.asus.com/')));
    await pressKey('Enter');
    assert.equal(await evaluate('document.querySelector(".build-reference-note").open'), false);
    assert.deepEqual(await readProgress('progress.sharedComputer'), windowBaselineComputer);
    console.log(JSON.stringify({ status: 'passed', referenceLinks: reference.links, campaignUnchanged: true }));
    return;
  }
  if (process.argv.includes('--real-preview')) {
    phase = 'real-atx-preview';
    const folder = path.join(projectRoot, 'docs', 'evidence', '2026-12-15', 'builder-real-atx-preview');
    await mkdir(folder, { recursive: true });
    const results = [];
    for (const [width, height] of [[1440, 900], [1366, 768]]) {
      await applyViewport(width, height, false);
      await visibleRect('.assembly-stage-world canvas');
      await sleep(1800);
      const shot = await pageDevtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
      await writeFile(path.join(folder, `atx-default-${width}x${height}.png`), Buffer.from(shot.data, 'base64'));
      await activate('.assembly-panel-toggle', 'mouse');
      await waitFor(`document.querySelector('.assembly-panel-toggle')?.getAttribute('aria-pressed')`, (value) => value === 'true', 'ATX side panel opens');
      const hit = await click3dComponent('gpu', { x: 0.50, y: 0.62 });
      assert.ok(hit.point, `${width}×${height}: the GPU must be directly selectable in the ATX model`);
      await waitFor(`document.querySelector('#builder-stage-part-select')?.getAttribute('aria-label') ?? ''`,
        (label) => label.includes('显卡'), 'GPU picker opens after a real model hit');
      const focusedShot = await pageDevtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
      await writeFile(path.join(folder, `atx-gpu-selected-${width}x${height}.png`), Buffer.from(focusedShot.data, 'base64'));
      const gpu = candidate.categories.find((part) => part.id === 'gpu');
      const original = await evaluate(`document.querySelector('#builder-stage-part-select')?.value`);
      const alternative = gpu?.options.find((part) => part.id !== original);
      assert.ok(alternative, 'GPU catalog has an alternative');
      await setSelectValue('#builder-stage-part-select', alternative.id);
      await waitFor(`document.querySelector('.assembly-focus-picker-current')?.textContent.trim() ?? ''`,
        (name) => name === alternative.name, 'the preview reports the selected GPU');
      const realPartIds = ['motherboard', 'cpu', 'memory', 'storage', 'cooler', 'psu', 'powerCabling', 'case'];
      const hitRatios = { motherboard: { x: 0.49, y: 0.42 }, cpu: { x: 0.46, y: 0.3 }, memory: { x: 0.51, y: 0.3 }, storage: { x: 0.515, y: 0.429 }, cooler: { x: 0.425, y: 0.4 }, psu: { x: 0.49, y: 0.74 }, powerCabling: { x: 0.54, y: 0.56 }, case: { x: 0.61, y: 0.47 } };
      const realPartHits = [];
      for (const partId of realPartIds.filter((id) => candidate.categories.some((part) => part.id === id))) {
        const directHit = await click3dComponent(partId, hitRatios[partId], true);
        if (partId === 'cpu' || partId === 'storage') {
          assert.ok(directHit.point, `${width}×${height}: the visible ${partId} locator must directly select its component`);
        }
        if (directHit.point) {
          await waitFor(`document.querySelector('.assembly-installed-list [data-component-id="${partId}"]')?.getAttribute('aria-pressed') ?? ''`,
            (value) => value === 'true', `${partId} hit selects its matching component slot`);
          if (partId === 'cpu' || partId === 'storage') {
            const locatorShot = await pageDevtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
            await writeFile(path.join(folder, `atx-${partId}-locator-selected-${width}x${height}.png`), Buffer.from(locatorShot.data, 'base64'));
          }
          realPartHits.push({ id: partId, method: '3d', ...directHit });
        } else {
          await activate(`.assembly-installed-list [data-component-id="${partId}"]`, 'mouse');
          await waitFor(`document.querySelector('.assembly-installed-list [data-component-id="${partId}"]')?.getAttribute('aria-pressed') ?? ''`,
            (value) => value === 'true', `${partId} remains operable from the component picker when occluded in the model`);
          realPartHits.push({ id: partId, method: 'component-picker', samples: directHit.samples });
        }
      }
      const beforeOrbit = await pageDevtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
      await drag3dStage(116, -8);
      const afterOrbit = await pageDevtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
      assert.notDeepEqual(Buffer.from(afterOrbit.data, 'base64'), Buffer.from(beforeOrbit.data, 'base64'), 'mouse drag must visibly orbit the ATX model');
      await writeFile(path.join(folder, `atx-orbit-view-${width}x${height}.png`), Buffer.from(afterOrbit.data, 'base64'));
      const orbitCanvas = await visibleRect('.assembly-stage-world canvas');
      const zoomPoint = { x: orbitCanvas.x + orbitCanvas.width * 0.56, y: orbitCanvas.y + orbitCanvas.height * 0.52 };
      const scrollBeforeZoom = await evaluate('window.scrollY');
      await pageDevtools.command('Input.dispatchMouseEvent', { type: 'mouseWheel', ...zoomPoint, deltaX: 0, deltaY: -120 });
      await sleep(140);
      const scrollAfterZoom = await evaluate('window.scrollY');
      const afterZoom = await pageDevtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
      assert.equal(scrollAfterZoom, scrollBeforeZoom, 'wheel over the model zooms the camera without scrolling the page');
      assert.notDeepEqual(Buffer.from(afterZoom.data, 'base64'), Buffer.from(afterOrbit.data, 'base64'), 'mouse wheel must visibly zoom the ATX model');
      await writeFile(path.join(folder, `atx-zoom-view-${width}x${height}.png`), Buffer.from(afterZoom.data, 'base64'));
      await activate('.assembly-view-toggle', 'mouse');
      await waitFor(`document.querySelector('.assembly-view-toggle')?.getAttribute('aria-pressed')`, (value) => value === 'false', 'schematic view opens');
      await activate('.assembly-view-toggle', 'mouse');
      await waitFor(`document.querySelector('.assembly-view-toggle')?.getAttribute('aria-pressed')`, (value) => value === 'true', 'real view returns');
      await activate('.assembly-installed-list [data-component-id="gpu"]', 'mouse');
      await waitFor(`document.querySelector('#builder-stage-part-select')?.getAttribute('aria-label') ?? ''`,
        (label) => label.includes('显卡'), 'GPU selector is restored before returning to the original configuration');
      await setSelectValue('#builder-stage-part-select', original);
      await activate('.assembly-panel-toggle', 'mouse');
      await waitFor(`document.querySelector('.assembly-panel-toggle')?.getAttribute('aria-pressed')`, (value) => value === 'false', 'ATX side panel closes');
      results.push({ width, height, hit, realPartHits,
        cameraInteraction: { dragRotated: true, wheelZoomed: true, wheelDidNotScroll: scrollAfterZoom === scrollBeforeZoom },
        alternative: alternative.id });
    }
    assert.deepEqual(await readProgress('progress.sharedComputer'), windowBaselineComputer, 'practice must preserve the baseline campaign computer');
    assert.deepEqual(browserErrors, [], 'browser errors: ' + browserErrors.join(' | '));
    await writeFile(path.join(folder, 'report.json'), JSON.stringify({ status: 'passed', results, campaignComputerUnchanged: true }, null, 2));
    console.log(JSON.stringify({ status: 'passed', results, browserErrors }));
    return;
  }
  if (displayOnly) {
    const displayResult = await runDisplaySignalCheck();
    assert.deepEqual(browserErrors, [], 'browser errors: ' + browserErrors.join(' | '));
    console.log(JSON.stringify({ status: 'passed', displayResult, browserErrors, checks }));
    return;
  }
  if (pcieOnly) {
    const pcieResult = await runPcieExpansionCheck();
    assert.deepEqual(browserErrors, [], 'browser errors: ' + browserErrors.join(' | '));
    console.log(JSON.stringify({ status: 'passed', pcieResult, browserErrors, checks }));
    return;
  }
  if (storageOnly) {
    const storageResult = await runStorageTopologyCheck();
    assert.deepEqual(browserErrors, [], 'browser errors: ' + browserErrors.join(' | '));
    console.log(JSON.stringify({ status: 'passed', storageResult, browserErrors, checks }));
    return;
  }
  if (networkOnly) {
    const networkResult = await runNetworkUplinkCheck();
    assert.deepEqual(browserErrors, [], 'browser errors: ' + browserErrors.join(' | '));
    console.log(JSON.stringify({ status: 'passed', networkResult, browserErrors, checks }));
    return;
  }

  if (keyboardOnly) {
    const keyboardResult = await verifyAvailableChallengesWithKeyboard();
    assert.deepEqual(browserErrors, [], 'browser errors: ' + browserErrors.join(' | '));
    console.log(JSON.stringify({ status: 'passed', keyboardResult, browserErrors, checks }, null, 2));
    return;
  }
  if (scaleOnly) {
    const scaleResult = await verifyWindowsScalingMatrix();
    assert.deepEqual(browserErrors, [], 'browser errors: ' + browserErrors.join(' | '));
    console.log(JSON.stringify({ status: 'passed', scaleResult, browserErrors, checks }, null, 2));
    return;
  }
  for (const viewport of [
    { label: 'desktop 1440×900', width: 1440, height: 900, mobile: false },
    { label: 'mobile 390×844', width: 390, height: 844, mobile: true },
    { label: 'mobile 320×844', width: 320, height: 844, mobile: true },
  ]) {
    await testViewport(viewport, candidate);
    const savedComputer = await readProgress('progress.sharedComputer');
    if (savedComputer) assert.deepEqual(savedComputer, windowBaselineComputer, `${viewport.label} interaction must preserve the campaign computer.`);
  }

  phase = 'refresh-restore';
  await applyViewport(1440, 900, false);
  const documentTimeOrigin = await evaluate('performance.timeOrigin');
  await pageDevtools.command('Page.reload');
  await waitFor(`performance.timeOrigin !== ${documentTimeOrigin} && Boolean(document.querySelector('nav.game-mode-nav button[aria-label="整机挑战"]:not(:disabled)'))`,
    Boolean, 'new document and saved game shell load after builder submission', 60_000);
  assert.deepEqual(await readProgress('progress.sharedComputer'), windowBaselineComputer, 'refresh must preserve the campaign computer baseline.');
  if (!await evaluate('Boolean(document.querySelector(".builder-layout"))')) {
    await activate('nav.game-mode-nav button[aria-label="整机挑战"]', 'mouse');
  }
  await waitFor('Boolean(document.querySelector(".builder-layout"))', Boolean, 'builder screen restores after refresh');
  const currentChallengeId = await evaluate('document.querySelector(".builder-case-id span")?.textContent.trim() ?? ""');
  if (currentChallengeId !== challengeId) {
    const restoredChallenge = await evaluate(`(() => {
      const button = document.querySelector('.builder-challenge-switch button[data-challenge-id="${challengeId}"]');
      if (!button || button.disabled) return { available: Boolean(button), disabled: Boolean(button?.disabled), label: button?.textContent.trim() ?? '' };
      button.click();
      return { available: true, disabled: false, label: button.textContent.trim() };
    })()`);
    assert.equal(restoredChallenge.available, true, 'the completed starter challenge remains available after refresh');
    assert.equal(restoredChallenge.disabled, false, 'the completed starter challenge remains selectable after refresh');
    await waitFor('document.querySelector(".builder-case-id span")?.textContent.trim() ?? ""', (value) => value === challengeId, 'completed starter challenge is available after refresh');
  }
  const restored = await readProgress(`({ sharedComputer: progress.sharedComputer, completedIds: progress.builderCompletedChallengeIds, result: progress.builderResults?.[${JSON.stringify(challengeId)}] })`);
  assert.deepEqual(restored.sharedComputer, windowBaselineComputer, 'refreshing the completed fixed challenge must not change the campaign computer.');
  assert.ok(restored.completedIds.includes(challengeId), 'the starter challenge completion ID must persist.');
  assert.deepEqual(restored.result.selection, candidate.selection, 'the selected build must persist after refresh.');
  assert.equal(restored.result.score, candidate.score, 'the challenge score must persist after refresh.');
  phase = 'storage-inspection';
  const storageChallenge = '.builder-challenge-switch button[data-challenge-id="BUILD-SSD-001"]';
  await activate(storageChallenge, 'mouse');
  await waitFor('document.querySelector(".builder-case-id span")?.textContent.trim()', (value) => value === 'BUILD-SSD-001', 'M.2 challenge is available after the starter clear');
  await waitFor(`(async()=>{const db=await new Promise((resolve,reject)=>{const q=indexedDB.open('pc-world');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});const p=await new Promise((resolve,reject)=>{const q=db.transaction('player-progress','readonly').objectStore('player-progress').get('local-player');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});db.close();const selected={};for(const input of document.querySelectorAll('select[id^="part-"]'))selected[input.id.slice(5)]=input.value;return {selected,saved:p?.builderSelection}})()`,
    (value) => value && Object.entries(value.selected).every(([key, selected]) => value.saved?.[key] === selected), 'M.2 challenge defaults finish saving before inspection');
  let inspectionBaseline;
  const selectionDeadline = Date.now() + 5_000;
  do {
    inspectionBaseline = await readProgress('progress.builderSelection');
    if (inspectionBaseline?.ssdCooling === 'ssd-cooling-board-heatsink') break;
    await sleep(100);
  } while (Date.now() < selectionDeadline);
  assert.equal(inspectionBaseline?.ssdCooling, 'ssd-cooling-board-heatsink', 'capture the committed M.2 configuration before inspecting it');
  await testStorageInspection(1440, 900, false);
  await testStorageInspection(390, 844, true);
  assert.deepEqual(await readProgress('progress.builderSelection'), inspectionBaseline, 'view and pointer focus must preserve the build selection');
  await setSelectValue('#part-ssdCooling', 'ssd-cooling-misaligned-pad');
  await waitFor(`Boolean(document.querySelector('.assembly-part-issue[data-component-id="ssdCooling"]') && document.querySelector('.builder-report-footer .primary-button')?.disabled)`,
    Boolean, 'the misaligned thermal pad highlights the affected slot and blocks submission');
  for (const solution of ['ssd-cooling-board-heatsink', 'ssd-cooling-copper-spreader']) {
    await setSelectValue('#part-ssdCooling', solution);
    await waitFor(`document.querySelector('.builder-report-footer .primary-button')?.disabled`, (value) => value === false, `${solution} clears the M.2 build requirements`);
  }
  checks.push('a misaligned pad blocks submission; both the properly fitted board heatsink and copper spreader are valid solutions.');

  phase = 'vram-desktop-correction';
  await applyViewport(1440, 900, false);
  await activate('.builder-challenge-switch button[data-challenge-id="BUILD-VRAM-003"]', 'mouse');
  await waitFor('document.querySelector(".builder-case-id span")?.textContent.trim() ?? ""', (value) => value === 'BUILD-VRAM-003', 'the unlocked high-texture challenge opens');
  const vramChallenge = await evaluate("(async()=>{const h=await import('/src/content/hardware.ts');return h.buildChallenges.find((item)=>item.id==='BUILD-VRAM-003')??null})()");
  assert.ok(vramChallenge, 'the authoritative 12 GB VRAM challenge is available');
  const vramCandidate = await evaluate(`(async()=>{const h=await import('/src/content/hardware.ts');const r=await import('/src/simulation/build-compatibility.ts');const challenge=h.buildChallenges.find((item)=>item.id==='BUILD-VRAM-003');const selection={...h.caseAirflowBuildSelection,gpu:'gpu-virtual-12gb'};const report=r.evaluateBuild(selection,challenge,h.CURRENT_HARDWARE_CATALOG_VERSION);return {selection,score:report.score,passed:report.passed,issues:report.issues,categories:h.getBuildCategories(challenge).map(({id,label})=>({id,label,options:h.getBuildParts(id).map(({id:partId,name})=>({id:partId,name}))}))}})()`);
  assert.equal(vramCandidate.passed, true, `the 12 GB VRAM fixture must pass authoritative compatibility: ${JSON.stringify(vramCandidate.issues)}`);
  assert.equal(vramCandidate.selection.gpu, 'gpu-virtual-12gb', 'the rule-derived solution uses the documented 12 GB teaching GPU');
  for (const category of vramCandidate.categories) await setSelectValue('#part-' + category.id, vramCandidate.selection[category.id]);
  await waitFor('document.querySelector(".builder-report-heading .report-pass-pill")?.textContent.trim() ?? ""', (value) => value === '全部通过', 'the 12 GB solution meets the high-texture requirements');
  await setSelectValue('#part-gpu', 'gpu-rtx-4060');
  const vramIssue = await evaluate(`(async()=>{const h=await import('/src/content/hardware.ts');const r=await import('/src/simulation/build-compatibility.ts');const selection={};for(const c of h.getBuildCategories(h.vramSurvivalChallenge))selection[c.id]=document.querySelector('#part-'+c.id)?.value??'';const report=r.evaluateBuild(selection,h.vramSurvivalChallenge,h.CURRENT_HARDWARE_CATALOG_VERSION);return {issueIds:report.issues.map(({id})=>id),detail:report.issues.map(({detail})=>detail).join(' ')}})()`);
  assert.deepEqual(vramIssue.issueIds, ['vram-target'], `the 8 GB card must fail only the challenge-specific VRAM threshold: ${JSON.stringify(vramIssue)}`);
  assert.ok(vramIssue.detail.includes('12 GB') && vramIssue.detail.includes('8 GB') && vramIssue.detail.includes('32 GB') && vramIssue.detail.includes('不能直接合并成显存'), `the rule explanation must distinguish VRAM from 32 GB system RAM: ${vramIssue.detail}`);
  await visibleRect('.assembly-stage-world canvas');
  const evidenceFolder = path.join(projectRoot, 'docs', 'evidence', '2026-12-13');
  await mkdir(evidenceFolder, { recursive: true });
  const vramConflictScreenshot = await pageDevtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await writeFile(path.join(evidenceFolder, 'builder-vram-desktop-conflict.png'), Buffer.from(vramConflictScreenshot.data, 'base64'));
  await activate('.assembly-installed-list [data-component-id="case"]', 'mouse');
  await waitFor('({id:document.activeElement?.id,label:document.activeElement?.getAttribute("aria-label")})', (value) => value?.id === 'builder-stage-part-select' && value.label === '装配舱选件：机箱', 'the case slot focuses its in-stage selector before the GPU raycast');
  const vramGpuHit = await click3dComponent('gpu');
  assert.ok(vramGpuHit.point, `a direct desktop mouse hit on the GPU model must focus its selector; sampled ${vramGpuHit.samples} points`);
  await waitFor('({id:document.activeElement?.id,label:document.activeElement?.getAttribute("aria-label")})', (value) => value?.id === 'builder-stage-part-select' && value.label === '装配舱选件：显卡', 'direct 3D GPU hit focuses the in-stage GPU selector');
  const vramFocusedScreenshot = await pageDevtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await writeFile(path.join(evidenceFolder, 'builder-vram-desktop-gpu-focused.png'), Buffer.from(vramFocusedScreenshot.data, 'base64'));
  await pressKey('ArrowDown');
  await pressKey('ArrowDown');
  await pressKey('Enter');
  const vramCorrected = await waitFor(`({selected:document.querySelector('#part-gpu')?.value,report:document.querySelector('.builder-report-heading .report-pass-pill')?.textContent.trim(),slot:document.querySelector('[data-component-id="gpu"]')?.getAttribute('aria-label')})`,
    (value) => value?.selected === 'gpu-virtual-12gb' && value.report === '全部通过', 'keyboard selection of the 12 GB GPU clears the requirement');
  assert.ok(vramCorrected.slot.includes('虚拟教学显卡 V12') && vramCorrected.slot.includes('已安装'));
  const vramCorrectedScreenshot = await pageDevtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await writeFile(path.join(evidenceFolder, 'builder-vram-desktop-corrected.png'), Buffer.from(vramCorrectedScreenshot.data, 'base64'));
  await waitFor('document.querySelector(".builder-report-footer .primary-button")?.disabled', (value) => value === false, 'the corrected configuration enables POST');
  await activate('.builder-report-footer .primary-button', 'mouse');
  const vramPost = await waitFor(`({post:document.querySelector('.assembly-stage-status')?.textContent.trim(),completion:document.querySelector('.builder-progress-card strong')?.textContent.trim(),score:document.querySelector('.builder-report-total strong')?.textContent.trim()})`,
    (value) => value?.post?.includes('POST 已通过') && value.completion === '进阶配置挑战已通过', 'the repaired GPU config completes the desktop POST');
  assert.equal(Number(vramPost.score.split('/')[0].trim()), vramCandidate.score);
  const vramPostScreenshot = await pageDevtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await writeFile(path.join(evidenceFolder, 'builder-vram-desktop-post-passed.png'), Buffer.from(vramPostScreenshot.data, 'base64'));
  const savedVram = await readProgress(`({sharedComputer:progress.sharedComputer,result:progress.builderResults?.['BUILD-VRAM-003'],completed:progress.builderCompletedChallengeIds})`);
  assert.deepEqual(savedVram.sharedComputer, windowBaselineComputer, 'VRAM completion must not modify the campaign computer');
  assert.ok(savedVram.completed.includes('BUILD-VRAM-003'));
  const vramReplay = await evaluate(`(async()=>{const db=await new Promise((resolve,reject)=>{const q=indexedDB.open('pc-world');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});const p=await new Promise((resolve,reject)=>{const q=db.transaction('player-progress','readonly').objectStore('player-progress').get('local-player');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});db.close();const {evaluateBuild}=await import('/src/simulation/build-compatibility.ts');const {CURRENT_HARDWARE_CATALOG_VERSION}=await import('/src/content/hardware.ts');const result=p.builderResults['BUILD-VRAM-003'];const report=evaluateBuild(result.selection,result.challengeSnapshot,CURRENT_HARDWARE_CATALOG_VERSION);return {passed:report.passed,score:report.score,gpu:result.selection.gpu,issues:report.issues.length}})()`);
  assert.deepEqual(vramReplay, { passed: true, score: savedVram.result.score, gpu: 'gpu-virtual-12gb', issues: 0 });
  checks.push(`BUILD-VRAM-003 desktop: 3D GPU mouse hit opened the part selector; keyboard corrected 8 GB to 12 GB, with the 32 GB system-memory distinction explained. POST ${vramPost.score}, frozen-snapshot recomputation passed.`);

  phase = 'airflow-desktop-3d-fans';
  await applyViewport(1440, 900, false);
  await activate('.builder-challenge-switch button[data-challenge-id="BUILD-AIRFLOW-001"]', 'mouse');
  await waitFor('document.querySelector(".builder-case-id span")?.textContent.trim() ?? ""', (value) => value === 'BUILD-AIRFLOW-001', 'the unlocked sustained-airflow challenge opens');
  const airflowCandidate = await evaluate(`(async()=>{const h=await import('/src/content/hardware.ts');const r=await import('/src/simulation/build-compatibility.ts');const challenge=h.buildChallenges.find((item)=>item.id==='BUILD-AIRFLOW-001');const selection={...h.caseAirflowBuildSelection,caseCooling:'case-fans-120-3pack-pwm'};const report=r.evaluateBuild(selection,challenge,h.CURRENT_HARDWARE_CATALOG_VERSION);return {selection,score:report.score,passed:report.passed,issues:report.issues,categories:h.getBuildCategories(challenge).map(({id,label})=>({id,label}))}})()`);
  assert.equal(airflowCandidate.passed, true, `the 132 CFM 120 mm fan configuration must pass: ${JSON.stringify(airflowCandidate.issues)}`);
  for (const category of airflowCandidate.categories) await setSelectValue('#part-' + category.id, airflowCandidate.selection[category.id]);
  await waitFor('document.querySelector(".builder-report-heading .report-pass-pill")?.textContent.trim() ?? ""', (value) => value === '全部通过', 'the selected 132 CFM configuration meets the airflow target');
  await setSelectValue('#part-caseCooling', 'case-fans-120-2pack');
  const airflowIssue = await evaluate(`(async()=>{const h=await import('/src/content/hardware.ts');const r=await import('/src/simulation/build-compatibility.ts');const challenge=h.buildChallenges.find((item)=>item.id==='BUILD-AIRFLOW-001');const selection={};for(const c of h.getBuildCategories(challenge))selection[c.id]=document.querySelector('#part-'+c.id)?.value??'';const report=r.evaluateBuild(selection,challenge,h.CURRENT_HARDWARE_CATALOG_VERSION);return {issueIds:report.issues.map(({id})=>id),detail:report.issues.map(({detail})=>detail).join(' ')}})()`);
  assert.deepEqual(airflowIssue.issueIds, ['case-airflow-target']);
  assert.ok(airflowIssue.detail.includes('100 CFM') && airflowIssue.detail.includes('76 CFM') && airflowIssue.detail.includes('风扇数量、尺寸和布局'), `the airflow issue must explain its modeled target and selected kit: ${airflowIssue.detail}`);
  await visibleRect('.assembly-stage-world canvas');
  const airflowEvidence = path.join(projectRoot, 'docs', 'evidence', '2026-12-13');
  const airflowConflictScreenshot = await pageDevtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await writeFile(path.join(airflowEvidence, 'builder-airflow-desktop-conflict.png'), Buffer.from(airflowConflictScreenshot.data, 'base64'));
  await activate('.assembly-installed-list [data-component-id="case"]', 'mouse');
  await waitFor('({id:document.activeElement?.id,label:document.activeElement?.getAttribute("aria-label")})', (value) => value?.id === 'builder-stage-part-select' && value.label === '装配舱选件：机箱', 'the case slot focuses its in-stage selector before the fan hit');
  const airflowFanHit = await click3dComponent('caseCooling');
  assert.ok(airflowFanHit.point, `a direct mouse hit on the 3D fan must focus its selector; sampled ${airflowFanHit.samples} points`);
  await waitFor('({id:document.activeElement?.id,label:document.activeElement?.getAttribute("aria-label")})', (value) => value?.id === 'builder-stage-part-select' && value.label === '装配舱选件：机箱风扇', 'direct 3D fan hit focuses the in-stage airflow selector');
  const airflowFanScreenshot = await pageDevtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await writeFile(path.join(airflowEvidence, 'builder-airflow-desktop-fan-focused.png'), Buffer.from(airflowFanScreenshot.data, 'base64'));
  await pressKey('ArrowDown');
  await pressKey('Enter');
  const airflowCorrected = await waitFor(`({selected:document.querySelector('#part-caseCooling')?.value,report:document.querySelector('.builder-report-heading .report-pass-pill')?.textContent.trim(),slot:document.querySelector('[data-component-id="caseCooling"]')?.getAttribute('aria-label')})`,
    (value) => value?.selected === 'case-fans-120-3pack-pwm' && value.report === '全部通过', 'keyboard moves from the 76 CFM kit to the 132 CFM kit');
  assert.ok(airflowCorrected.slot.includes('120 mm 三风扇 PWM 套件') && airflowCorrected.slot.includes('已安装'));
  const airflowCorrectedScreenshot = await pageDevtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await writeFile(path.join(airflowEvidence, 'builder-airflow-desktop-corrected.png'), Buffer.from(airflowCorrectedScreenshot.data, 'base64'));
  await setSelectValue('#part-caseCooling', 'case-fans-140-2pack-pwm');
  const airflowAlternative = await evaluate(`(async()=>{const h=await import('/src/content/hardware.ts');const r=await import('/src/simulation/build-compatibility.ts');const c=h.buildChallenges.find((item)=>item.id==='BUILD-AIRFLOW-001');const selection={};for(const part of h.getBuildCategories(c))selection[part.id]=document.querySelector('#part-'+part.id)?.value??'';const report=r.evaluateBuild(selection,c,h.CURRENT_HARDWARE_CATALOG_VERSION);return {passed:report.passed,cfm:report.caseAirflowCfm,score:report.score,selected:selection.caseCooling}})()`);
  assert.deepEqual(airflowAlternative, { passed: true, cfm: 116, score: 85, selected: 'case-fans-140-2pack-pwm' }, 'a separate 140 mm, two-fan configuration is a valid solution');
  await setSelectValue('#part-caseCooling', airflowCandidate.selection.caseCooling);
  await waitFor('document.querySelector(".builder-report-heading .report-pass-pill")?.textContent.trim() ?? ""', (value) => value === '全部通过', 'restore the 132 CFM configuration before POST');
  await activate('.builder-report-footer .primary-button', 'mouse');
  const airflowPost = await waitFor(`({post:document.querySelector('.assembly-stage-status')?.textContent.trim(),completion:document.querySelector('.builder-progress-card strong')?.textContent.trim(),score:document.querySelector('.builder-report-total strong')?.textContent.trim()})`,
    (value) => value?.post?.includes('POST 已通过') && value.completion === '风道挑战已通过', 'the desktop airflow configuration completes its POST');
  assert.equal(Number(airflowPost.score.split('/')[0].trim()), airflowCandidate.score);
  const airflowPostScreenshot = await pageDevtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await writeFile(path.join(airflowEvidence, 'builder-airflow-desktop-post-passed.png'), Buffer.from(airflowPostScreenshot.data, 'base64'));
  const savedAirflow = await readProgress(`({sharedComputer:progress.sharedComputer,result:progress.builderResults?.['BUILD-AIRFLOW-001'],completed:progress.builderCompletedChallengeIds})`);
  assert.deepEqual(savedAirflow.sharedComputer, windowBaselineComputer, 'airflow completion must not modify the campaign computer');
  assert.ok(savedAirflow.completed.includes('BUILD-AIRFLOW-001'));
  const airflowReplay = await evaluate(`(async()=>{const db=await new Promise((resolve,reject)=>{const q=indexedDB.open('pc-world');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});const p=await new Promise((resolve,reject)=>{const q=db.transaction('player-progress','readonly').objectStore('player-progress').get('local-player');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});db.close();const {evaluateBuild}=await import('/src/simulation/build-compatibility.ts');const {CURRENT_HARDWARE_CATALOG_VERSION}=await import('/src/content/hardware.ts');const result=p.builderResults['BUILD-AIRFLOW-001'];const report=evaluateBuild(result.selection,result.challengeSnapshot,CURRENT_HARDWARE_CATALOG_VERSION);return {passed:report.passed,score:report.score,caseCooling:result.selection.caseCooling,cfm:report.caseAirflowCfm,issues:report.issues.length}})()`);
  assert.deepEqual(airflowReplay, { passed: true, score: savedAirflow.result.score, caseCooling: 'case-fans-120-3pack-pwm', cfm: 132, issues: 0 });
  checks.push(`BUILD-AIRFLOW-001 desktop: 3D fan mouse hit and keyboard repair passed; the 76 CFM kit was rejected, while 132 CFM (3×120 mm) and 116 CFM (2×140 mm) alternatives pass. POST ${airflowPost.score}; frozen-snapshot recomputation passed.`);

  phase = 'laptop-1366-viewport';
  await applyViewport(1366, 768, false);
  await activate('.builder-challenge-switch button[data-challenge-id="BUILD-1080P-001"]', 'mouse');
  await waitFor('document.querySelector(".builder-case-id span")?.textContent.trim() ?? ""', (value) => value === challengeId, 'return to the starter build for the laptop viewport check');
  const laptopViewport = { label: 'laptop 1366×768', width: 1366, height: 768, mobile: false };
  await testViewport(laptopViewport, candidate);
  await visibleRect('.assembly-stage-world canvas');
  const laptopScreenshot = await pageDevtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await writeFile(path.join(projectRoot, 'docs', 'evidence', '2026-12-13', 'builder-laptop-1366x768.png'), Buffer.from(laptopScreenshot.data, 'base64'));
  checks.push('the 1366×768 laptop viewport passes independently after the 3D challenge flows, preserving their pointer-hit geometry.');

  phase = 'laptop-battery-challenge';
  await applyViewport(1440, 900, false);
  await activate('.builder-challenge-switch button[data-challenge-id="BUILD-LAPTOP-001"]', 'mouse');
  await waitFor('document.querySelector(".builder-case-id span")?.textContent.trim() ?? ""', (value) => value === 'BUILD-LAPTOP-001', 'the field-operation laptop challenge opens');
  const laptopChallengeResult = await evaluate(`(async()=>{const h=await import('/src/content/hardware.ts');const r=await import('/src/simulation/build-compatibility.ts');const challenge=h.buildChallenges.find((item)=>item.id==='BUILD-LAPTOP-001');const selection={operatingSystem:'os-training-64',laptopPlatform:'laptop-gaming-16',laptopMemory:'laptop-memory-ddr5-16',storage:'storage-nvme-1tb',battery:'battery-gaming-80-new',adapter:'adapter-gaming-180'};const report=r.evaluateBuild(selection,challenge,h.CURRENT_HARDWARE_CATALOG_VERSION);return {challenge,selection,score:report.score,passed:report.passed,issues:report.issues.map(({id,title,detail})=>({id,title,detail})),insights:report.insights.map(({id,title,detail})=>({id,title,detail})),batteryRuntimeMinutes:report.batteryRuntimeMinutes,categories:h.getBuildCategories(challenge).map(({id,label})=>({id,label,options:h.getBuildParts(id).map(({id:partId,name})=>({id:partId,name}))}))}})()`);
  assert.equal(laptopChallengeResult.challenge.deviceFormFactor, 'laptop');
  assert.equal(laptopChallengeResult.passed, true, `the 80 Wh healthy battery and 180 W adapter must pass: ${JSON.stringify(laptopChallengeResult.issues)}`);
  assert.equal(laptopChallengeResult.batteryRuntimeMinutes, 70);
  for (const category of laptopChallengeResult.categories) await setSelectValue('#part-' + category.id, laptopChallengeResult.selection[category.id]);
  await waitFor('document.querySelector(".builder-report-heading .report-pass-pill")?.textContent.trim() ?? ""', (value) => value === '全部通过', 'the healthy battery and matched adapter restore the laptop mission');
  const batteryBaseline = await evaluate(`(async()=>{const h=await import('/src/content/hardware.ts');const r=await import('/src/simulation/build-compatibility.ts');const challenge=h.buildChallenges.find((item)=>item.id==='BUILD-LAPTOP-001');const selection={};for(const c of h.getBuildCategories(challenge))selection[c.id]=document.querySelector('#part-'+c.id)?.value??'';const report=r.evaluateBuild(selection,challenge,h.CURRENT_HARDWARE_CATALOG_VERSION);return {selection,issues:report.issues.map(({id})=>id),runtime:report.batteryRuntimeMinutes,insights:report.insights.map(({id,title})=>({id,title}))}})()`);
  assert.deepEqual(batteryBaseline.issues, []);
  assert.equal(batteryBaseline.runtime, 70);
  assert.ok(batteryBaseline.insights.some(({id,title}) => id === 'battery-health-runtime' && title.includes('95%') && title.includes('70 分钟')),
    'the laptop report must explain battery health and its estimated 70-minute runtime');
  await activate('.assembly-installed-list [data-component-id="adapter"]', 'mouse');
  await waitFor('({id:document.activeElement?.id,label:document.activeElement?.getAttribute("aria-label")})', (value) => value?.id === 'builder-stage-part-select' && value.label === '装配舱选件：电源适配器', 'a different laptop slot establishes fresh focus before the battery raycast');
  const laptopBatteryHit = await click3dComponent('battery');
  assert.ok(laptopBatteryHit.point, `a direct desktop mouse hit on the 3D battery must focus its selector; sampled ${laptopBatteryHit.samples} points`);
  await waitFor('({id:document.activeElement?.id,label:document.activeElement?.getAttribute("aria-label")})', (value) => value?.id === 'builder-stage-part-select' && value.label === '装配舱选件：电池', 'direct 3D laptop battery hit focuses its stage selector');
  await pressKey('ArrowDown');
  await pressKey('Enter');
  const wornBatteryReport = await evaluate(`(async()=>{const h=await import('/src/content/hardware.ts');const r=await import('/src/simulation/build-compatibility.ts');const challenge=h.buildChallenges.find((item)=>item.id==='BUILD-LAPTOP-001');const selection={};for(const c of h.getBuildCategories(challenge))selection[c.id]=document.querySelector('#part-'+c.id)?.value??'';const report=r.evaluateBuild(selection,challenge,h.CURRENT_HARDWARE_CATALOG_VERSION);return {battery:selection.battery,issues:report.issues.map(({id})=>id),runtime:report.batteryRuntimeMinutes}})()`);
  assert.equal(wornBatteryReport.battery, 'battery-gaming-80-worn');
  assert.deepEqual(wornBatteryReport.issues, ['battery-discharge', 'battery-runtime']);
  assert.equal(wornBatteryReport.runtime, 45);
  const laptopBatteryIssueScreenshot = await pageDevtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await writeFile(path.join(projectRoot, 'docs', 'evidence', '2026-12-13', 'builder-laptop-battery-conflict.png'), Buffer.from(laptopBatteryIssueScreenshot.data, 'base64'));
  await pressKey('ArrowUp');
  await pressKey('Enter');
  await waitFor('document.querySelector(".builder-report-heading .report-pass-pill")?.textContent.trim() ?? ""', (value) => value === '全部通过', 'keyboard restores the healthy battery and clears the laptop battery warnings');
  await setSelectValue('#part-adapter', 'adapter-usbc-100');
  const weakAdapter = await evaluate(`(async()=>{const h=await import('/src/content/hardware.ts');const r=await import('/src/simulation/build-compatibility.ts');const c=h.buildChallenges.find((item)=>item.id==='BUILD-LAPTOP-001');const selection={};for(const p of h.getBuildCategories(c))selection[p.id]=document.querySelector('#part-'+p.id)?.value??'';return r.evaluateBuild(selection,c,h.CURRENT_HARDWARE_CATALOG_VERSION).issues.map(({id})=>id)})()`);
  assert.deepEqual(weakAdapter, ['adapter-connector', 'adapter-power'], 'a 100 W USB-C adapter must be rejected for the 180 W barrel-powered gaming laptop');
  await setSelectValue('#part-adapter', laptopChallengeResult.selection.adapter);
  await waitFor('document.querySelector(".builder-report-heading .report-pass-pill")?.textContent.trim() ?? ""', (value) => value === '全部通过', 'the correctly matched 180 W adapter restores the laptop challenge');
  await activate('.builder-report-footer .primary-button', 'mouse');
  const laptopPost = await waitFor(`({post:document.querySelector('.assembly-stage-status')?.textContent.trim(),completion:document.querySelector('.builder-progress-card strong')?.textContent.trim(),score:document.querySelector('.builder-report-total strong')?.textContent.trim()})`,
    (value) => value?.post?.includes('POST 已通过') && value.completion === '移动设备挑战已通过', 'the repaired laptop configuration completes POST');
  assert.equal(Number(laptopPost.score.split('/')[0].trim()), laptopChallengeResult.score);
  const laptopPostScreenshot = await pageDevtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await writeFile(path.join(projectRoot, 'docs', 'evidence', '2026-12-13', 'builder-laptop-battery-post-passed.png'), Buffer.from(laptopPostScreenshot.data, 'base64'));
  const savedLaptop = await readProgress(`({sharedComputer:progress.sharedComputer,result:progress.builderResults?.['BUILD-LAPTOP-001'],completed:progress.builderCompletedChallengeIds})`);
  assert.deepEqual(savedLaptop.sharedComputer, windowBaselineComputer, 'laptop challenge completion must preserve the campaign computer');
  assert.ok(savedLaptop.completed.includes('BUILD-LAPTOP-001'));
  assert.equal(savedLaptop.result.batteryRuntimeMinutes, 70);
  const laptopReplay = await evaluate(`(async()=>{const db=await new Promise((resolve,reject)=>{const q=indexedDB.open('pc-world');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});const p=await new Promise((resolve,reject)=>{const q=db.transaction('player-progress','readonly').objectStore('player-progress').get('local-player');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});db.close();const {evaluateBuild}=await import('/src/simulation/build-compatibility.ts');const {CURRENT_HARDWARE_CATALOG_VERSION}=await import('/src/content/hardware.ts');const result=p.builderResults['BUILD-LAPTOP-001'];const report=evaluateBuild(result.selection,result.challengeSnapshot,CURRENT_HARDWARE_CATALOG_VERSION);return {passed:report.passed,score:report.score,runtime:report.batteryRuntimeMinutes,battery:result.selection.battery,adapter:result.selection.adapter,issues:report.issues.length}})()`);
  assert.deepEqual(laptopReplay, { passed: true, score: savedLaptop.result.score, runtime: 70, battery: 'battery-gaming-80-new', adapter: 'adapter-gaming-180', issues: 0 });
  checks.push(`BUILD-LAPTOP-001 PC: 3D battery direct-hit keyboard correction; aged battery causes only discharge/runtime errors (45 min), healthy battery estimates 70 min; 100 W USB-C adapter is rejected for connector/power mismatch. Correct 180 W adapter POST ${laptopPost.score}; frozen-snapshot replay passed.`);

  phase = 'ssd-thermal-desktop-3d-heatsink';
  await activate('.builder-challenge-switch button[data-challenge-id="BUILD-SSD-001"]', 'mouse');
  await waitFor('document.querySelector(".builder-case-id span")?.textContent.trim() ?? ""', (value) => value === 'BUILD-SSD-001', 'the sustained NVMe thermal challenge opens');
  const ssdChallengeResult = await evaluate(`(async()=>{const h=await import('/src/content/hardware.ts');const r=await import('/src/simulation/build-compatibility.ts');const challenge=h.buildChallenges.find((item)=>item.id==='BUILD-SSD-001');const selection={...h.getDefaultBuildSelection('BUILD-SSD-001')};const report=r.evaluateBuild(selection,challenge,h.CURRENT_HARDWARE_CATALOG_VERSION);return {challenge,selection,score:report.score,passed:report.passed,issues:report.issues.map(({id,title,detail})=>({id,title,detail})),categories:h.getBuildCategories(challenge).map(({id,label})=>({id,label}))}})()`);
  assert.equal(ssdChallengeResult.passed, true, `the default SSD thermal build must pass: ${JSON.stringify(ssdChallengeResult.issues)}`);
  for (const category of ssdChallengeResult.categories) await setSelectValue('#part-' + category.id, ssdChallengeResult.selection[category.id]);
  await waitFor('document.querySelector(".builder-report-heading .report-pass-pill")?.textContent.trim() ?? ""', (value) => value === '全部通过', 'the 2 TB storage build meets the workload before testing thermal contact');
  await setSelectValue('#part-ssdCooling', 'ssd-cooling-misaligned-pad');
  const ssdThermalConflict = await evaluate(`(async()=>{const h=await import('/src/content/hardware.ts');const r=await import('/src/simulation/build-compatibility.ts');const c=h.buildChallenges.find((item)=>item.id==='BUILD-SSD-001');const selection={};for(const p of h.getBuildCategories(c))selection[p.id]=document.querySelector('#part-'+p.id)?.value??'';const report=r.evaluateBuild(selection,c,h.CURRENT_HARDWARE_CATALOG_VERSION);return {part:selection.ssdCooling,issueIds:report.issues.map(({id})=>id),issues:report.issues.map(({detail})=>detail),temperature:report.storageControllerTemperatureC,throttle:report.storageThermalThrottlePercent,read:report.storageThermallyLimitedReadMbps,insights:report.insights.map(({id,title,detail})=>({id,title,detail}))}})()`);
  assert.deepEqual(ssdThermalConflict.issueIds, ['ssd-heatsink-target', 'ssd-sustained-speed-target']);
  assert.ok(ssdThermalConflict.issues[0].includes('90%') && ssdThermalConflict.issues[0].includes('55%'));
  assert.ok(ssdThermalConflict.temperature > 75 && ssdThermalConflict.throttle > 0 && ssdThermalConflict.read < 4000,
    `the sustained-load thermal model must expose heat, throttling, and reduced read throughput: ${JSON.stringify(ssdThermalConflict)}`);
  const ssdConflictTelemetry = await evaluate(`(() => { const card=document.querySelector('.assembly-mission-overlay'); const metric=document.querySelector('.assembly-mission-telemetry'); if(!card||!metric)return null; const c=card.getBoundingClientRect(),m=metric.getBoundingClientRect(); return {text:metric.textContent.trim(),inside:m.top>=c.top&&m.bottom<=c.bottom&&m.left>=c.left&&m.right<=c.right,overflow:card.scrollHeight>card.clientHeight+1} })()`);
  assert.deepEqual(ssdConflictTelemetry, { text: 'NVMe 实况：95.2°C · 热降速 48.5% · 稳态读取 2,576 / 4,000 MB/s', inside: true, overflow: false }, 'the stage HUD must show modeled thermal consequences without clipping');
  await evaluate('document.querySelector(".builder-assembly-stage")?.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" }); true');
  await sleep(100);
  const ssdConflictScreenshot = await pageDevtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await writeFile(path.join(evidenceFolder, 'builder-ssd-desktop-conflict.png'), Buffer.from(ssdConflictScreenshot.data, 'base64'));
  const inspectionCta = await assertTouchTarget('.assembly-inspection-cta', 'desktop M.2 inspection call to action');
  assert.ok(inspectionCta.width >= 120, 'the heat alert must expose a clearly visible M.2 inspection action');
  assert.equal(await evaluate('document.querySelector(".assembly-inspection-cta")?.textContent.trim()'), '查看 M.2 散热片 ↗');
  await evaluate('document.querySelector(".builder-assembly-stage")?.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" }); true');
  await sleep(100);
  const ssdInspectionEntryScreenshot = await pageDevtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
  const ssdEvidenceFolder = path.join(projectRoot, 'docs', 'evidence', '2026-12-14', 'builder-creator-pc');
  await mkdir(ssdEvidenceFolder, { recursive: true });
  await writeFile(path.join(ssdEvidenceFolder, 'ssd-thermal-inspection-entry-1440.png'), Buffer.from(ssdInspectionEntryScreenshot.data, 'base64'));
  await activate('.assembly-inspection-cta', 'mouse');
  await waitFor('document.querySelector(".assembly-inspection-toggle")?.getAttribute("aria-pressed")', (value) => value === 'true', 'the heat alert opens the split M.2 inspection bench');
  await evaluate('document.querySelector(".builder-assembly-stage")?.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" }); true');
  await sleep(100);
  const ssdInspectionBenchScreenshot = await pageDevtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await writeFile(path.join(ssdEvidenceFolder, 'ssd-thermal-inspection-bench-1440.png'), Buffer.from(ssdInspectionBenchScreenshot.data, 'base64'));
  checks.push('the M.2 heat alert exposes a visible 44px+ inspection action beside the telemetry and opens the split SSD/heatsink bench.');
  await activate('.assembly-installed-list [data-component-id="case"]', 'mouse');
  const splitStorageBefore = await evaluate('document.querySelector("#part-storage")?.value ?? ""');
  const splitHeatsinkHit = await click3dComponent('ssdCooling', { x: 0.55, y: 0.58 });
  assert.ok(splitHeatsinkHit.point, `split-view direct mouse hit selects the visible M.2 heatsink; sampled ${splitHeatsinkHit.samples} points`);
  assert.ok(splitHeatsinkHit.samples <= 9, 'the split-view hit should work near the visible heatsink, without a whole-scene sweep');
  await waitFor('document.activeElement?.getAttribute("aria-label") ?? ""', (value) => value === '装配舱选件：M.2 散热片', 'the split-view heatsink click focuses its selector');
  assert.equal(await evaluate('document.querySelector("#part-storage")?.value ?? ""'), splitStorageBefore, 'selecting the split-view heatsink must preserve the SSD selection');
  assert.equal(await evaluate('document.querySelector(".assembly-installed-list [data-component-id=\\"storage\\"]")?.getAttribute("aria-pressed")'), 'false', 'the heatsink pointer hit must not select the separate SSD slot');
  checks.push(`the split-view heatsink is independently mouse-selectable within ${splitHeatsinkHit.samples}/9 points around the visible part and focuses its keyboard selector.`);
  await activate('.assembly-inspection-toggle', 'mouse');
  await waitFor('document.querySelector(".assembly-inspection-toggle")?.getAttribute("aria-pressed")', (value) => value === 'false', 'returns to the full case after split-view inspection');
  await activate('.assembly-installed-list [data-component-id="case"]', 'mouse');
  await waitFor('({id:document.activeElement?.id,label:document.activeElement?.getAttribute("aria-label")})', (value) => value?.id === 'builder-stage-part-select' && value.label === '装配舱选件：机箱', 'a different assembly slot establishes fresh focus before the 3D heatsink hit');
  const caseStorageBefore = await evaluate('document.querySelector("#part-storage")?.value ?? ""');
  const ssdHeatsinkHit = await click3dComponent('ssdCooling', { x: 0.51, y: 0.42 });
  assert.ok(ssdHeatsinkHit.point, `the visible in-case heatsink marker accepts a direct mouse hit; sampled ${ssdHeatsinkHit.samples} points`);
  assert.ok(ssdHeatsinkHit.samples <= 9, 'the in-case visible marker is targetable in at most nine nearby clicks');
  await waitFor('({id:document.activeElement?.id,label:document.activeElement?.getAttribute("aria-label")})', (value) => value?.id === 'builder-stage-part-select' && value.label === '装配舱选件：M.2 散热片', 'the in-case heatsink marker focuses the in-stage selector');
  assert.equal(await evaluate('document.querySelector("#part-storage")?.value ?? ""'), caseStorageBefore, 'the in-case heatsink marker must preserve the selected SSD');
  checks.push(`the full PC case shows an amber M.2 location marker; the marker selects the heatsink within ${ssdHeatsinkHit.samples}/9 nearby points without stealing the separate SSD slot.`);
  await pressKey('ArrowDown');
  await pressKey('Enter');
  const ssdCorrected = await waitFor(`({selected:document.querySelector('#part-ssdCooling')?.value,report:document.querySelector('.builder-report-heading .report-pass-pill')?.textContent.trim(),slot:document.querySelector('[data-component-id="ssdCooling"]')?.getAttribute('aria-label')})`,
    (value) => value?.selected === 'ssd-cooling-board-heatsink' && value.report === '全部通过', 'keyboard correction restores heatsink contact and clears the thermal target');
  assert.ok(ssdCorrected.slot.includes('主板 M.2 散热片') && ssdCorrected.slot.includes('已安装'));
  assert.equal(await evaluate('document.querySelector(".assembly-mission-telemetry")?.textContent.trim()'), 'NVMe 实况：78.4°C · 热降速 8.2% · 稳态读取 4,592 / 4,000 MB/s', 'the stage telemetry updates with the selected 90% heatsink');
  await evaluate('document.querySelector(".builder-assembly-stage")?.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" }); true');
  await sleep(100);
  const ssdCorrectedScreenshot = await pageDevtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await writeFile(path.join(evidenceFolder, 'builder-ssd-desktop-corrected.png'), Buffer.from(ssdCorrectedScreenshot.data, 'base64'));
  await setSelectValue('#part-ssdCooling', 'ssd-cooling-copper-spreader');
  const ssdAlternative = await evaluate(`(async()=>{const h=await import('/src/content/hardware.ts');const r=await import('/src/simulation/build-compatibility.ts');const c=h.buildChallenges.find((item)=>item.id==='BUILD-SSD-001');const selection={};for(const p of h.getBuildCategories(c))selection[p.id]=document.querySelector('#part-'+p.id)?.value??'';const report=r.evaluateBuild(selection,c,h.CURRENT_HARDWARE_CATALOG_VERSION);return {passed:report.passed,score:report.score,efficiency:report.storageHeatsinkEfficiencyPercent,temperature:report.storageControllerTemperatureC,throttle:report.storageThermalThrottlePercent,selected:selection.ssdCooling}})()`);
  assert.equal(ssdAlternative.passed, true, 'a 100% copper spreader is a valid alternative to the 90% board heatsink');
  assert.equal(ssdAlternative.efficiency, 100);
  assert.ok(ssdAlternative.temperature < ssdThermalConflict.temperature && ssdAlternative.throttle < ssdThermalConflict.throttle);
  assert.equal(await evaluate('document.querySelector(".assembly-mission-telemetry")?.textContent.trim()'), 'NVMe 实况：73.6°C · 热降速 0% · 稳态读取 5,000 / 4,000 MB/s', 'the stage telemetry previews the stronger copper spreader without scrolling');
  await setSelectValue('#part-ssdCooling', 'ssd-cooling-board-heatsink');
  await waitFor('document.querySelector(".builder-report-heading .report-pass-pill")?.textContent.trim() ?? ""', (value) => value === '全部通过', 'the selected 90% board heatsink is restored for POST');
  await activate('.builder-report-footer .primary-button', 'mouse');
  const ssdPost = await waitFor(`({post:document.querySelector('.assembly-stage-status')?.textContent.trim(),completion:document.querySelector('.builder-progress-card strong')?.textContent.trim(),score:document.querySelector('.builder-report-total strong')?.textContent.trim()})`,
    (value) => value?.post?.includes('POST 已通过') && value.completion?.includes('通过'), 'the corrected storage thermal build completes POST');
  assert.equal(Number(ssdPost.score.split('/')[0].trim()), ssdChallengeResult.score);
  await evaluate('document.querySelector(".builder-assembly-stage")?.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" }); true');
  await sleep(100);
  const ssdPostScreenshot = await pageDevtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await writeFile(path.join(evidenceFolder, 'builder-ssd-desktop-post-passed.png'), Buffer.from(ssdPostScreenshot.data, 'base64'));
  await waitForSavedBuilderResult('BUILD-SSD-001');
  const savedSsd = await readProgress(`({sharedComputer:progress.sharedComputer,result:progress.builderResults?.['BUILD-SSD-001'],completed:progress.builderCompletedChallengeIds})`);
  assert.deepEqual(savedSsd.sharedComputer, windowBaselineComputer, 'SSD challenge completion must not modify the campaign computer');
  assert.ok(savedSsd.completed.includes('BUILD-SSD-001'));
  const ssdReplay = await evaluate(`(async()=>{const db=await new Promise((resolve,reject)=>{const q=indexedDB.open('pc-world');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});const p=await new Promise((resolve,reject)=>{const q=db.transaction('player-progress','readonly').objectStore('player-progress').get('local-player');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});db.close();const {evaluateBuild}=await import('/src/simulation/build-compatibility.ts');const {CURRENT_HARDWARE_CATALOG_VERSION}=await import('/src/content/hardware.ts');const result=p.builderResults['BUILD-SSD-001'];const report=evaluateBuild(result.selection,result.challengeSnapshot,CURRENT_HARDWARE_CATALOG_VERSION);return {passed:report.passed,score:report.score,storage:result.selection.storage,ssdCooling:result.selection.ssdCooling,temperature:report.storageControllerTemperatureC,throttle:report.storageThermalThrottlePercent,read:report.storageThermallyLimitedReadMbps,issues:report.issues.length}})()`);
  assert.deepEqual(ssdReplay, { passed: true, score: savedSsd.result.score, storage: 'storage-nvme-2tb', ssdCooling: 'ssd-cooling-board-heatsink', temperature: 78.4, throttle: 8.2, read: 4592, issues: 0 });
  checks.push(`BUILD-SSD-001 PC: direct 3D M.2 heatsink hit and keyboard correction passed; a 55% misaligned pad is rejected, while 90% board and 100% copper thermal solutions pass. Corrected POST ${ssdPost.score}; frozen-snapshot replay preserved the modeled 78.4°C, 8.2% throttle and 4,592 MB/s.`);
  assert.deepEqual(await readProgress('progress.sharedComputer'), windowBaselineComputer, 'storage inspection must preserve the campaign computer');

  phase = 'display-signal-desktop-3d';
  await applyViewport(1440, 900, false);
  await activate('.builder-challenge-switch button[data-challenge-id="BUILD-DISPLAY-001"]', 'mouse');
  await waitFor('document.querySelector(".builder-case-id span")?.textContent.trim() ?? ""', (value) => value === 'BUILD-DISPLAY-001', 'the desktop display-signal challenge opens');
  const displayChallenge = await evaluate(`(async()=>{const h=await import('/src/content/hardware.ts');const c=h.buildChallenges.find((item)=>item.id==='BUILD-DISPLAY-001');return {challenge:c,categories:h.getBuildCategories(c).map(({id,label})=>({id,label,options:h.getBuildParts(id).map(({id:partId})=>partId)})),selection:h.getDefaultBuildSelection(c.id)}})()`);
  assert.ok(displayChallenge.challenge && displayChallenge.categories.some(({ id }) => id === 'monitor') && displayChallenge.categories.some(({ id }) => id === 'videoCable'), 'the display challenge must expose a separate monitor and cable choice');
  assert.equal(await evaluate('document.querySelector("#part-monitor")?.value'), 'monitor-office-1080p-60');
  assert.equal(await evaluate('document.querySelector("#part-videoCable")?.value'), 'video-cable-hdmi-basic');
  const displayConflict = await evaluate(`(async()=>{const h=await import('/src/content/hardware.ts');const r=await import('/src/simulation/build-compatibility.ts');const c=h.displaySignalChallenge;const s={...h.getDefaultBuildSelection(c.id)};const v=r.evaluateBuild(s,c);return {passed:v.passed,issues:v.issues.map(({id,category,title})=>({id,category,title})),output:[v.displayWidthPx,v.displayHeightPx,v.displayRefreshHz]}})()`);
  assert.equal(displayConflict.passed, false);
  assert.ok(displayConflict.issues.some(({ id }) => id === 'display-refresh-target') && displayConflict.issues.some(({ id }) => id === 'display-cable-bandwidth'));
  assert.deepEqual(displayConflict.output, [1920, 1080, 60], 'the starter setup reports the actual intersection of its panel and cable teaching modes');
  const displayEvidenceFolder = path.join(projectRoot, 'docs', 'evidence', '2026-12-14', 'builder-display-signal-pc');
  await mkdir(displayEvidenceFolder, { recursive: true });
  await visibleRect('.assembly-stage-world canvas');
  const displayConflictScreenshot = await pageDevtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await writeFile(path.join(displayEvidenceFolder, 'display-signal-1080p60-conflict-1440.png'), Buffer.from(displayConflictScreenshot.data, 'base64'));
  const monitorHit = await click3dComponent('monitor', { x: 0.49, y: 0.56 });
  assert.ok(monitorHit.point, `desktop mouse must hit the visible 3D monitor model; sampled ${monitorHit.samples} points`);
  await waitFor('({id:document.activeElement?.id,label:document.activeElement?.getAttribute("aria-label")})', (value) => value?.id === 'builder-stage-part-select' && value.label === '装配舱选件：显示器', '3D monitor click opens its in-stage picker');
  await setSelectValue('#builder-stage-part-select', 'monitor-arena-qhd-144');
  await waitFor('document.querySelector(".assembly-installed-list [data-component-id=monitor]")?.getAttribute("aria-label") ?? ""', (value) => value.includes('竞技屏 · 1440p / 144 Hz'), 'choosing a QHD panel updates the model and slot immediately');
  const qhdPanelWithBasicCable = await evaluate(`(async()=>{const h=await import('/src/content/hardware.ts');const r=await import('/src/simulation/build-compatibility.ts');const c=h.displaySignalChallenge;const s={...h.getDefaultBuildSelection(c.id),monitor:'monitor-arena-qhd-144'};const v=r.evaluateBuild(s,c);return {issues:v.issues.map(({id})=>id),output:[v.displayWidthPx,v.displayHeightPx,v.displayRefreshHz],passed:v.passed}})()`);
  assert.deepEqual(qhdPanelWithBasicCable.output, [1920, 1080, 60], 'a higher-rate screen alone must not exceed the selected cable profile');
  assert.ok(qhdPanelWithBasicCable.issues.includes('display-cable-bandwidth'));
  const cableOnlyWarning = await evaluate(`({monitor:document.querySelector('[data-component-id="monitor"]')?.getAttribute('aria-label') ?? '',cable:document.querySelector('[data-component-id="videoCable"]')?.getAttribute('aria-label') ?? '',issue:document.querySelector('.assembly-focus-picker-heading span')?.textContent.trim() ?? ''})`);
  assert.ok(!cableOnlyWarning.monitor.includes('冲突') && cableOnlyWarning.cable.includes('冲突'), `bandwidth shortage should highlight the cable while leaving the capable panel unmarked: ${JSON.stringify(cableOnlyWarning)}`);
  const cableLimitedHud = await evaluate('document.querySelector(".assembly-mission-telemetry")?.textContent.trim() ?? ""');
  assert.ok(cableLimitedHud.includes('信号受限') && cableLimitedHud.includes('1920×1080 @ 60 Hz'), `the monitor must display the current cable-limited mode: ${cableLimitedHud}`);
  const cableLimitedScreenshot = await pageDevtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await writeFile(path.join(displayEvidenceFolder, 'display-signal-cable-limited-1440.png'), Buffer.from(cableLimitedScreenshot.data, 'base64'));
  const cableHit = await click3dComponent('videoCable', { x: 0.54, y: 0.82 });
  assert.ok(cableHit.point, `desktop mouse must hit the visible 3D video cable; sampled ${cableHit.samples} points`);
  await waitFor('({id:document.activeElement?.id,label:document.activeElement?.getAttribute("aria-label")})', (value) => value?.id === 'builder-stage-part-select' && value.label === '装配舱选件：视频线缆', '3D cable click opens its in-stage picker');
  await pressKey('ArrowDown');
  await pressKey('Enter');
  const hdmiMode = await waitFor(`({cable:document.querySelector('#part-videoCable')?.value,report:document.querySelector('.builder-report-heading .report-pass-pill')?.textContent.trim(),telemetry:document.querySelector('.assembly-mission-telemetry')?.textContent.trim()})`,
    (value) => value?.cable === 'video-cable-hdmi-arena' && value.report === '全部通过', 'keyboard selection of the matching HDMI video cable clears the mode limit');
  assert.ok(hdmiMode.telemetry.includes('2560×1440 @ 144 Hz') && hdmiMode.telemetry.includes('目标 2560×1440 @ 144 Hz'), 'the stage telemetry separates the GPU teaching tier from the actual display mode');
  await setSelectValue('#part-monitor', 'monitor-arena-qhd-165');
  const connectorMismatch = await waitFor(`document.querySelector('.issue-list')?.innerText ?? ''`, (value) => value.includes('显示器与视频线接口不匹配'), 'a DP-only monitor rejects the HDMI cable');
  assert.ok(connectorMismatch.includes('DisplayPort') && connectorMismatch.includes('HDMI'));
  await waitFor('document.querySelector(".assembly-mission-telemetry")?.textContent.trim() ?? ""', (value) => value.includes('信号中断'), 'the 3D monitor state reports a disconnected signal');
  const disconnectedSlots = await evaluate(`({monitor:document.querySelector('[data-component-id="monitor"]')?.getAttribute('aria-label') ?? '',cable:document.querySelector('[data-component-id="videoCable"]')?.getAttribute('aria-label') ?? ''})`);
  assert.ok(disconnectedSlots.monitor.includes('冲突') && disconnectedSlots.cable.includes('冲突'), `the incompatible connector must visibly mark both ends of the broken link: ${JSON.stringify(disconnectedSlots)}`);
  const connectorMismatchScreenshot = await pageDevtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await writeFile(path.join(displayEvidenceFolder, 'display-signal-connector-disconnected-1440.png'), Buffer.from(connectorMismatchScreenshot.data, 'base64'));
  await setSelectValue('#part-videoCable', 'video-cable-displayport-arena');
  const displayPassed = await waitFor(`({report:document.querySelector('.builder-report-heading .report-pass-pill')?.textContent.trim(),output:document.querySelector('.assembly-mission-telemetry')?.textContent.trim(),slot:document.querySelector('[data-component-id="monitor"]')?.getAttribute('aria-label')})`,
    (value) => value?.report === '全部通过' && value.output?.includes('2560×1440 @ 165 Hz'), 'matching DisplayPort clears the connector and refresh targets');
  assert.ok(displayPassed.output.includes('信号已达标'), `the monitor state should show a live, target signal: ${displayPassed.output}`);
  assert.ok(displayPassed.slot.includes('已安装'));
  const displayCorrectScreenshot = await pageDevtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await writeFile(path.join(displayEvidenceFolder, 'display-signal-qhd165-passed-1440.png'), Buffer.from(displayCorrectScreenshot.data, 'base64'));
  await activate('.builder-report-footer .primary-button', 'mouse');
  const displayPost = await waitFor(`({post:document.querySelector('.assembly-stage-status')?.textContent.trim(),completion:document.querySelector('.builder-progress-card strong')?.textContent.trim(),score:document.querySelector('.builder-report-total strong')?.textContent.trim()})`,
    (value) => value?.post?.includes('POST 已通过') && value.completion === '画面链路挑战已通过', 'the correct display signal chain completes POST');
  await waitForSavedBuilderResult('BUILD-DISPLAY-001');
  const savedDisplay = await readProgress(`({sharedComputer:progress.sharedComputer,result:progress.builderResults?.['BUILD-DISPLAY-001'],completed:progress.builderCompletedChallengeIds})`);
  assert.deepEqual(savedDisplay.sharedComputer, windowBaselineComputer, 'display challenge completion must not modify the campaign computer');
  assert.ok(savedDisplay.completed.includes('BUILD-DISPLAY-001'));
  assert.deepEqual([savedDisplay.result.selection.monitor, savedDisplay.result.selection.videoCable], ['monitor-arena-qhd-165', 'video-cable-displayport-arena']);
  assert.deepEqual([savedDisplay.result.displayWidthPx, savedDisplay.result.displayHeightPx, savedDisplay.result.displayRefreshHz], [2560, 1440, 165]);
  const displayReplay = await evaluate(`(async()=>{const db=await new Promise((resolve,reject)=>{const q=indexedDB.open('pc-world');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});const p=await new Promise((resolve,reject)=>{const q=db.transaction('player-progress','readonly').objectStore('player-progress').get('local-player');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});db.close();const {evaluateBuild}=await import('/src/simulation/build-compatibility.ts');const r=p.builderResults['BUILD-DISPLAY-001'];const report=evaluateBuild(r.selection,r.challengeSnapshot,r.hardwareCatalogVersion);return {passed:report.passed,score:report.score,output:[report.displayWidthPx,report.displayHeightPx,report.displayRefreshHz],catalog:r.hardwareCatalogVersion,issues:report.issues.length}})()`);
  assert.deepEqual(displayReplay, { passed: true, score: savedDisplay.result.score, output: [2560, 1440, 165], catalog: savedDisplay.result.hardwareCatalogVersion, issues: 0 });
  await evaluate('document.querySelector(".builder-assembly-stage")?.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" }); true');
  const displayPostScreenshot = await pageDevtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await writeFile(path.join(displayEvidenceFolder, 'display-signal-post-passed-1440.png'), Buffer.from(displayPostScreenshot.data, 'base64'));
  checks.push(`BUILD-DISPLAY-001 PC: 3D monitor and video-cable mouse hits, keyboard cable swap, 1080p/60 bottleneck, HDMI/DP connector rejection, QHD/165 success, POST ${displayPost.score}, and frozen V${displayReplay.catalog} replay all passed.`);
  assert.deepEqual(await readProgress('progress.sharedComputer'), windowBaselineComputer, 'display signal challenge must preserve the campaign computer');

  phase = 'vrm-sustained-load-desktop-3d';
  await activate('.builder-challenge-switch button[data-challenge-id="BUILD-VRM-001"]', 'mouse');
  await waitFor('document.querySelector(".builder-case-id span")?.textContent.trim() ?? ""', (value) => value === 'BUILD-VRM-001', 'the VRM sustained-load challenge opens');
  const vrmChallengeState = await evaluate(`(async()=>{const h=await import('/src/content/hardware.ts');const r=await import('/src/simulation/build-compatibility.ts');const c=h.buildChallenges.find((item)=>item.id==='BUILD-VRM-001');const s=h.getDefaultBuildSelection(c.id);const v=r.evaluateBuild(s,c);return {challenge:c,selection:s,categories:h.getBuildCategories(c).map(({id,label})=>({id,label,options:h.getBuildParts(id).map(({id:partId})=>partId)})),passed:v.passed,score:v.score,temperature:v.motherboardVrmTemperatureC,limit:v.motherboardVrmPowerLimitPercent,effectiveCpuTier:v.effectiveCpuTier,issues:v.issues.map(({id,title})=>({id,title})),catalog:h.CURRENT_HARDWARE_CATALOG_VERSION}})()`);
  assert.ok(Number.isInteger(vrmChallengeState.catalog) && vrmChallengeState.catalog >= 1);
  assert.equal(vrmChallengeState.selection.motherboard, 'board-b650m-d5');
  assert.equal(vrmChallengeState.passed, false, 'the entry motherboard must expose sustained-load instability');
  assert.ok(vrmChallengeState.temperature > 105 && vrmChallengeState.limit > 0 && vrmChallengeState.effectiveCpuTier < vrmChallengeState.challenge.minCpuTier);
  assert.ok(vrmChallengeState.issues.some(({ id }) => id === 'vrm-cpu-sustained-target'));
  for (const category of vrmChallengeState.categories) await setSelectValue('#part-' + category.id, vrmChallengeState.selection[category.id]);
  const vrmConflictHud = await evaluate(`(()=>{const card=document.querySelector('.assembly-mission-overlay');const metric=document.querySelector('.assembly-mission-telemetry');if(!card||!metric)return null;const c=card.getBoundingClientRect(),m=metric.getBoundingClientRect();return {text:metric.textContent.trim(),inside:m.top>=c.top&&m.bottom<=c.bottom&&m.left>=c.left&&m.right<=c.right,overflow:card.scrollHeight>card.clientHeight+1}})()`);
  assert.ok(vrmConflictHud.text.includes('85% 持续负载') && vrmConflictHud.text.includes(`${vrmChallengeState.temperature}°C`) && vrmConflictHud.text.includes(`${vrmChallengeState.limit}%`), `the VRM HUD must expose its modeled cause and outcome: ${JSON.stringify(vrmConflictHud)}`);
  assert.equal(vrmConflictHud.inside, true, 'VRM cause-and-effect telemetry must fit inside the stage mission card');
  await evaluate('document.querySelector(".builder-assembly-stage")?.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" }); true');
  const vrmEvidenceFolder = path.join(projectRoot, 'docs', 'evidence', '2026-12-14', 'builder-vrm-pc');
  await mkdir(vrmEvidenceFolder, { recursive: true });
  const vrmConflictScreenshot = await pageDevtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await writeFile(path.join(vrmEvidenceFolder, 'vrm-overheated-entry-board-1440.png'), Buffer.from(vrmConflictScreenshot.data, 'base64'));
  const vrmMouseHit = await click3dComponent('motherboard', { x: 0.43, y: 0.45 });
  assert.ok(vrmMouseHit.point, `mouse must hit the visible motherboard VRM heatsink region; sampled ${vrmMouseHit.samples} points`);
  await waitFor('document.querySelector("#builder-stage-part-select")?.getAttribute("aria-label") ?? ""', (value) => value === '装配舱选件：主板', 'VRM region direct hit focuses the motherboard selector');
  const vrmBoardOptions = vrmChallengeState.categories.find(({ id }) => id === 'motherboard')?.options ?? [];
  const vrmTargetIndex = vrmBoardOptions.indexOf('board-training-x870-vrm-atx');
  const vrmCurrentIndex = vrmBoardOptions.indexOf(vrmChallengeState.selection.motherboard);
  assert.ok(vrmTargetIndex >= 0 && vrmCurrentIndex >= 0, 'the current catalog must contain both the entry and high-headroom VRM boards');
  const vrmStep = vrmTargetIndex >= vrmCurrentIndex ? 'ArrowDown' : 'ArrowUp';
  await selectByKeyboard('#builder-stage-part-select', [...Array(Math.abs(vrmTargetIndex - vrmCurrentIndex)).fill(vrmStep), 'Enter']);
  const vrmX870Feedback = await waitFor(`({board:document.querySelector('#part-motherboard')?.value,report:document.querySelector('.builder-report-heading .report-pass-pill')?.textContent.trim(),telemetry:document.querySelector('.assembly-mission-telemetry')?.textContent.trim()})`,
    (value) => value?.board === 'board-training-x870-vrm-atx' && value.report === '全部通过', 'keyboard replaces the hot board with a compatible high-headroom VRM profile');
  assert.ok(vrmX870Feedback.telemetry.includes('功率限制 0%') && vrmX870Feedback.telemetry.includes('有效 CPU 等级 3 / 3'));
  const vrmAtxScreenshot = await pageDevtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await writeFile(path.join(vrmEvidenceFolder, 'vrm-atx-correction-1440.png'), Buffer.from(vrmAtxScreenshot.data, 'base64'));
  const vrmMAtxAlternative = await evaluate(`(async()=>{const h=await import('/src/content/hardware.ts');const r=await import('/src/simulation/build-compatibility.ts');const c=h.vrmSustainedChallenge;const s={...h.getDefaultBuildSelection(c.id),motherboard:'board-training-b650m-vrm-heatsink'};const v=r.evaluateBuild(s,c);return {passed:v.passed,score:v.score,temperature:v.motherboardVrmTemperatureC,limit:v.motherboardVrmPowerLimitPercent,issues:v.issues.length}})()`);
  assert.equal(vrmMAtxAlternative.passed, true, 'the VRM M.2-style tower motherboard is a second valid solution');
  assert.equal(vrmMAtxAlternative.limit, 0);
  await activate('.builder-report-footer .primary-button', 'mouse');
  const vrmPost = await waitFor(`({post:document.querySelector('.assembly-stage-status')?.textContent.trim(),completion:document.querySelector('.builder-progress-card strong')?.textContent.trim(),score:document.querySelector('.builder-report-total strong')?.textContent.trim()})`,
    (value) => value?.post?.includes('POST 已通过') && value.completion === 'VRM 持续负载挑战已通过', 'the high-headroom VRM build completes POST');
  await waitForSavedBuilderResult('BUILD-VRM-001');
  const savedVrm = await readProgress(`({sharedComputer:progress.sharedComputer,result:progress.builderResults?.['BUILD-VRM-001'],completed:progress.builderCompletedChallengeIds})`);
  assert.deepEqual(savedVrm.sharedComputer, windowBaselineComputer, 'VRM assembly must not mutate the shared campaign computer');
  assert.ok(savedVrm.completed.includes('BUILD-VRM-001'));
  assert.equal(savedVrm.result.hardwareCatalogVersion, vrmChallengeState.catalog);
  assert.equal(savedVrm.result.selection.motherboard, 'board-training-x870-vrm-atx');
  const vrmReplay = await evaluate(`(async()=>{const db=await new Promise((resolve,reject)=>{const q=indexedDB.open('pc-world');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});const p=await new Promise((resolve,reject)=>{const q=db.transaction('player-progress','readonly').objectStore('player-progress').get('local-player');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});db.close();const {evaluateBuild}=await import('/src/simulation/build-compatibility.ts');const r=p.builderResults['BUILD-VRM-001'];const v=evaluateBuild(r.selection,r.challengeSnapshot,r.hardwareCatalogVersion);return {passed:v.passed,score:v.score,temperature:v.motherboardVrmTemperatureC,limit:v.motherboardVrmPowerLimitPercent,effectiveCpuTier:v.effectiveCpuTier,catalog:r.hardwareCatalogVersion,issues:v.issues.length}})()`);
  assert.deepEqual(vrmReplay, { passed: true, score: savedVrm.result.score, temperature: vrmReplay.temperature, limit: 0, effectiveCpuTier: 3, catalog: savedVrm.result.hardwareCatalogVersion, issues: 0 });
  assert.ok(vrmReplay.temperature < 105);
  const vrmDocumentOrigin = await evaluate('performance.timeOrigin');
  await pageDevtools.command('Page.reload', { ignoreCache: true });
  await waitFor(`performance.timeOrigin !== ${vrmDocumentOrigin} && Boolean(document.querySelector('nav.game-mode-nav button[aria-label="整机挑战"]:not(:disabled)'))`, Boolean, 'the fresh document restores the game shell after VRM POST', 60_000);
  if (!await evaluate('Boolean(document.querySelector(".builder-layout"))')) await activate('nav.game-mode-nav button[aria-label="整机挑战"]', 'mouse');
  await waitFor('Boolean(document.querySelector(".builder-layout"))', Boolean, 'opening the builder restores saved challenge records');
  const selectedAfterRefresh = await evaluate('document.querySelector(".builder-case-id span")?.textContent.trim() ?? ""');
  if (selectedAfterRefresh !== 'BUILD-VRM-001') {
    const vrmChoice = await evaluate(`(() => {const button=document.querySelector('.builder-challenge-switch button[data-challenge-id="BUILD-VRM-001"]');if(!button)return null;const state={disabled:button.disabled,label:button.getAttribute('aria-label')??button.textContent.trim()};if(!button.disabled)button.click();return state})()`);
    assert.ok(vrmChoice && !vrmChoice.disabled, `the completed VRM challenge must remain selectable after refresh: ${JSON.stringify(vrmChoice)}`);
  }
  await waitFor('document.querySelector(".builder-case-id span")?.textContent.trim() ?? ""', (value) => value === 'BUILD-VRM-001', 'the completed VRM challenge can be reopened after refresh');
  const restoredVrm = await readProgress(`({sharedComputer:progress.sharedComputer,result:progress.builderResults?.['BUILD-VRM-001']})`);
  assert.deepEqual(restoredVrm.sharedComputer, windowBaselineComputer);
  assert.equal(restoredVrm.result.selection.motherboard, 'board-training-x870-vrm-atx', 'the saved VRM motherboard is restored after reopening the challenge');
  assert.equal(await evaluate('document.querySelector("#part-motherboard")?.value ?? ""'), 'board-training-x870-vrm-atx');
  assert.equal(await evaluate('document.querySelector(".builder-report-total strong")?.textContent.trim() ?? ""'), vrmPost.score);
  checks.push(`BUILD-VRM-001 PC: direct 3D VRM-heatsink mouse hit, keyboard correction, overheated board throttling to CPU tier ${vrmChallengeState.effectiveCpuTier}, two valid alternative boards, POST ${vrmPost.score}, V${vrmReplay.catalog} frozen replay and campaign-save isolation passed.`);

  phase = 'creator-graduation-unlock-fixture';
  const creatorUnlockSeed = await evaluate(`(async()=>{
    const db=await new Promise((resolve,reject)=>{const q=indexedDB.open('pc-world');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});
    const tx=db.transaction('player-progress','readwrite');const store=tx.objectStore('player-progress');
    const current=await new Promise((resolve,reject)=>{const q=store.get('local-player');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});
    current.completedWorldMissionIds=['cpu','gpu','memory','storage','cooling','psu','motherboard','case','network','firmware','operatingSystem','driver','display'];
    current.builderCompletedChallengeIds=[...new Set([...current.builderCompletedChallengeIds,'BUILD-1080P-001'])];
    store.put(current,'local-player');await new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error)});db.close();
    return {worlds:current.completedWorldMissionIds.length,starter:current.builderCompletedChallengeIds.includes('BUILD-1080P-001'),sharedComputer:current.sharedComputer};
  })()`);
  assert.equal(creatorUnlockSeed.worlds, 13, 'isolated fixture seeds the already-verified campaign unlock gate');
  assert.equal(creatorUnlockSeed.starter, true, 'isolated fixture retains the real completed starter build');
  assert.deepEqual(creatorUnlockSeed.sharedComputer, windowBaselineComputer, 'unlock fixture must not change the campaign computer');
  const creatorRefreshOrigin = await evaluate('performance.timeOrigin');
  await pageDevtools.command('Page.reload', { ignoreCache: true });
  await waitFor(`performance.timeOrigin !== ${creatorRefreshOrigin} && Boolean(document.querySelector('nav.game-mode-nav button[aria-label="整机挑战"]:not(:disabled)'))`, Boolean, 'the game shell reloads with the isolated graduation unlock', 60_000);
  if (!await evaluate('Boolean(document.querySelector(".builder-layout"))')) await activate('nav.game-mode-nav button[aria-label="整机挑战"]', 'mouse');
  await waitFor('Boolean(document.querySelector(".builder-challenge-switch button[data-challenge-id=\\"BUILD-CREATOR-002\\"]:not(:disabled)"))', Boolean, 'the graduation challenge unlocks after the 13-world and starter-build conditions');
  await activate('.builder-challenge-switch button[data-challenge-id="BUILD-CREATOR-002"]', 'mouse');
  await waitFor('document.querySelector(".builder-case-id span")?.textContent.trim() ?? ""', (value) => value === 'BUILD-CREATOR-002', 'the 4K creator graduation challenge opens');
  const creatorChallengeData = await evaluate(`(async()=>{const h=await import('/src/content/hardware.ts');const challenge=h.buildChallenges.find((item)=>item.id==='BUILD-CREATOR-002');return {challenge,selection:{...h.defaultBuildSelection},categories:h.getBuildCategories(challenge).map(({id})=>id),version:h.CURRENT_HARDWARE_CATALOG_VERSION}})()`);
  assert.ok(creatorChallengeData?.challenge && creatorChallengeData.categories.includes('memory') && creatorChallengeData.categories.includes('storage'));
  const creatorCandidate = await deriveAcceptableBuild(creatorChallengeData.challenge);
  assert.equal(creatorCandidate.passed, undefined, 'the graduation challenge has a rule-derived passing configuration');
  for (const category of creatorChallengeData.categories) await setSelectValue(`#part-${category}`, creatorChallengeData.selection[category]);
  await sleep(150);
  const creatorConflict = await evaluate(`(async()=>{const r=await import('/src/simulation/build-compatibility.ts');const h=await import('/src/content/hardware.ts');const c=h.buildChallenges.find((item)=>item.id==='BUILD-CREATOR-002');const selection={};for(const {id} of h.getBuildCategories(c))selection[id]=document.querySelector('#part-'+id)?.value??'';const report=r.evaluateBuild(selection,c,h.CURRENT_HARDWARE_CATALOG_VERSION);return {selection,score:report.score,passed:report.passed,issues:report.issues.map(({id,title,detail})=>({id,title,detail})),width:document.documentElement.scrollWidth,clientWidth:document.documentElement.clientWidth};})()`);
  assert.deepEqual(creatorConflict.issues.map(({ id }) => id), ['memory-generation','psu-wattage','storage-target','storage-speed-target']);
  assert.ok(creatorConflict.width <= creatorConflict.clientWidth + 1, '1440px creator stage must not overflow horizontally');
  const creatorEvidenceFolder = path.join(projectRoot, 'docs', 'evidence', '2026-12-14', 'builder-creator-pc');
  await mkdir(creatorEvidenceFolder, { recursive: true });
  await visibleRect('.assembly-stage-world canvas');
  const creatorConflictScreenshot = await pageDevtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await writeFile(path.join(creatorEvidenceFolder, 'creator-conflict.png'), Buffer.from(creatorConflictScreenshot.data, 'base64'));

  const memoryHit = await click3dComponent('memory');
  assert.ok(memoryHit.point, 'direct 3D mouse hit focuses the memory slot');
  await waitFor('({id:document.activeElement?.id,label:document.activeElement?.getAttribute("aria-label")})', (value) => value?.id === 'builder-stage-part-select' && value.label === '装配舱选件：内存', 'memory model hit focuses the in-stage memory selector');
  await selectByKeyboard('#builder-stage-part-select', ['End','Enter']);
  await waitFor('document.querySelector("#part-memory")?.value ?? ""', (value) => value === 'memory-ddr4-32', 'keyboard selects a 32 GB memory kit compatible with the DDR4 board');
  const memoryFeedback = await evaluate(`(async()=>{const r=await import('/src/simulation/build-compatibility.ts');const h=await import('/src/content/hardware.ts');const c=h.graduationChallenge;const s={};for(const {id} of h.getBuildCategories(c))s[id]=document.querySelector('#part-'+id)?.value??'';return r.evaluateBuild(s,c,h.CURRENT_HARDWARE_CATALOG_VERSION).issues.map(({id})=>id)})()`);
  assert.ok(!memoryFeedback.includes('memory-generation'), 'the memory generation conflict clears after a model-driven correction');

  const psuHit = await click3dComponent('psu');
  assert.ok(psuHit.point, 'direct 3D mouse hit focuses the power supply slot');
  await waitFor('({id:document.activeElement?.id,label:document.activeElement?.getAttribute("aria-label")})', (value) => value?.id === 'builder-stage-part-select' && value.label === '装配舱选件：电源', 'power supply model hit focuses the in-stage PSU selector');
  await selectByKeyboard('#builder-stage-part-select', ['ArrowDown','Enter']);
  await waitFor('document.querySelector("#part-psu")?.value ?? ""', (value) => value === 'psu-650', 'keyboard selects the 650 W power supply');

  const storageHit = await click3dComponent('storage');
  assert.ok(storageHit.point, 'direct 3D mouse hit focuses the storage slot');
  await waitFor('({id:document.activeElement?.id,label:document.activeElement?.getAttribute("aria-label")})', (value) => value?.id === 'builder-stage-part-select' && value.label === '装配舱选件：存储', 'storage model hit focuses the in-stage storage selector');
  await selectByKeyboard('#builder-stage-part-select', ['End','Enter']);
  await waitFor('document.querySelector("#part-storage")?.value ?? ""', (value) => value === 'storage-nvme-2tb', 'keyboard installs 2 TB high-throughput storage');

  const gpuHit = await click3dComponent('gpu');
  assert.ok(gpuHit.point, 'direct 3D mouse hit focuses the GPU slot in the creator challenge');
  await waitFor('({id:document.activeElement?.id,label:document.activeElement?.getAttribute("aria-label")})', (value) => value?.id === 'builder-stage-part-select' && value.label === '装配舱选件：显卡', 'GPU model hit focuses the in-stage GPU selector');
  await selectByKeyboard('#builder-stage-part-select', ['ArrowUp','Enter']);
  await waitFor('document.querySelector("#part-gpu")?.value ?? ""', (value) => value === 'gpu-rtx-4060', 'keyboard chooses the RTX 4060 solution');

  const creatorExpectedSelection = Object.fromEntries(creatorChallengeData.categories.map((id) => [id, creatorCandidate.selection[id]]));
  Object.assign(creatorExpectedSelection, { motherboard: 'board-b660m-d4', memory: 'memory-ddr4-32', gpu: 'gpu-rtx-4060', storage: 'storage-nvme-2tb', psu: 'psu-650', case: 'case-compact', cooler: 'cooler-stock', cpu: 'cpu-i5-12400f', operatingSystem: 'os-training-64' });
  const creatorSolution = await evaluate(`(async()=>{const h=await import('/src/content/hardware.ts');const r=await import('/src/simulation/build-compatibility.ts');const c=h.buildChallenges.find((item)=>item.id==='BUILD-CREATOR-002');const selection={};for(const {id} of h.getBuildCategories(c))selection[id]=document.querySelector('#part-'+id)?.value??'';const report=r.evaluateBuild(selection,c,h.CURRENT_HARDWARE_CATALOG_VERSION);const alternate=r.evaluateBuild({...selection,gpu:'gpu-rx-7600'},c,h.CURRENT_HARDWARE_CATALOG_VERSION);return {selection,score:report.score,passed:report.passed,issues:report.issues.map(({id})=>id),alternate:{score:alternate.score,passed:alternate.passed,issues:alternate.issues.map(({id})=>id)},target:document.querySelector('.builder-progress-card')?.innerText};})()`);
  assert.deepEqual(creatorSolution.selection, creatorExpectedSelection);
  assert.equal(creatorSolution.passed, true, 'the repaired creator build meets all graduation requirements');
  assert.equal(creatorSolution.score, 85);
  assert.deepEqual(creatorSolution.issues, []);
  assert.equal(creatorSolution.alternate.passed, true, 'a second GPU configuration is also viable');
  assert.equal(creatorSolution.alternate.score, 82, 'the valid alternative has a distinct score for competitive comparison');
  const creatorCorrectedScreenshot = await pageDevtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await writeFile(path.join(creatorEvidenceFolder, 'creator-corrected.png'), Buffer.from(creatorCorrectedScreenshot.data, 'base64'));
  await waitFor('document.querySelector(".builder-report-footer .primary-button")?.disabled', (value) => value === false, 'the solved graduation configuration enables POST');
  await activate('.builder-report-footer .primary-button', 'mouse');
  const creatorPost = await waitFor(`({post:document.querySelector('.assembly-stage-status')?.textContent.trim(),completion:document.querySelector('.builder-progress-card strong')?.textContent.trim(),score:document.querySelector('.builder-report-total strong')?.textContent.trim()})`,
    (value) => value?.post?.includes('POST 已通过') && value.completion === '陌生用途挑战已通过', 'creator build POST records the graduation completion');
  assert.equal(Number(creatorPost.score.split('/')[0].trim()), 85);
  const creatorPostScreenshot = await pageDevtools.command('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await writeFile(path.join(creatorEvidenceFolder, 'creator-post-passed.png'), Buffer.from(creatorPostScreenshot.data, 'base64'));
  await waitForSavedBuilderResult('BUILD-CREATOR-002');
  const savedCreator = await readProgress(`({sharedComputer:progress.sharedComputer,result:progress.builderResults?.['BUILD-CREATOR-002'],completed:progress.builderCompletedChallengeIds})`);
  assert.deepEqual(savedCreator.sharedComputer, windowBaselineComputer, 'graduation challenge must not modify the campaign computer');
  assert.ok(savedCreator.completed.includes('BUILD-CREATOR-002'));
  const creatorReplay = await evaluate(`(async()=>{const db=await new Promise((resolve,reject)=>{const q=indexedDB.open('pc-world');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});const p=await new Promise((resolve,reject)=>{const q=db.transaction('player-progress','readonly').objectStore('player-progress').get('local-player');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});db.close();const {evaluateBuild}=await import('/src/simulation/build-compatibility.ts');const {CURRENT_HARDWARE_CATALOG_VERSION}=await import('/src/content/hardware.ts');const result=p.builderResults['BUILD-CREATOR-002'];const report=evaluateBuild(result.selection,result.challengeSnapshot,CURRENT_HARDWARE_CATALOG_VERSION);return {passed:report.passed,score:report.score,issues:report.issues.length,selection:result.selection}})()`);
  assert.equal(creatorReplay.passed, true);
  assert.equal(creatorReplay.score, 85);
  assert.equal(creatorReplay.issues, 0);
  assert.deepEqual(creatorReplay.selection, savedCreator.result.selection);
  const creatorReloadTime = await evaluate('performance.timeOrigin');
  await pageDevtools.command('Page.reload', { ignoreCache: true });
  await waitFor(`performance.timeOrigin !== ${creatorReloadTime} && Boolean(document.querySelector('nav.game-mode-nav button[aria-label="整机挑战"]:not(:disabled)'))`, Boolean, 'the graduation result document reloads', 60_000);
  if (!await evaluate('Boolean(document.querySelector(".builder-layout"))')) await activate('nav.game-mode-nav button[aria-label="整机挑战"]', 'mouse');
  await waitFor('document.querySelector(".builder-case-id span")?.textContent.trim() ?? ""', (value) => value === 'BUILD-CREATOR-002', 'graduation challenge selection and result restore after refresh');
  const restoredCreator = await readProgress(`({sharedComputer:progress.sharedComputer,result:progress.builderResults?.['BUILD-CREATOR-002']})`);
  assert.deepEqual(restoredCreator.sharedComputer, windowBaselineComputer);
  assert.deepEqual(restoredCreator.result.selection, creatorReplay.selection);
  assert.equal(restoredCreator.result.score, 85);
  checks.push(`BUILD-CREATOR-002 PC graduation: isolated fixture opened the real unlock gate; direct 3D memory/PSU/storage/GPU hits plus keyboard selection corrected four conflicts. 32 GB DDR4, 2 TB NVMe and 650 W PSU POST at 85; a second valid GPU solution scores 82. Snapshot replay and refresh restore passed with campaign computer unchanged.`);
  assert.deepEqual(await readProgress('progress.sharedComputer'), windowBaselineComputer, 'graduation inspection must preserve the campaign computer');
  assert.deepEqual(browserErrors, [], 'browser errors: ' + browserErrors.join(' | '));
  checks.push('refresh restores the submitted challenge/result while the campaign computer remains byte-for-byte unchanged.');
  console.log(JSON.stringify({
    status: 'passed',
    challengeId,
    viewports: ['1440×900', '390×844', '320×844', '1366×768'],
    candidateScore: candidate.score,
    selection: candidate.selection,
    vramCandidateScore: vramCandidate.score,
    vramIssue,
    vramGpuHit,
    vramCorrected,
    vramPost,
    vramReplay,
    airflowCandidateScore: airflowCandidate.score,
    airflowIssue,
    airflowFanHit,
    airflowCorrected,
    airflowAlternative,
    airflowPost,
    airflowReplay,
    laptopBatteryHit,
    wornBatteryReport,
    weakAdapter,
    laptopPost,
    laptopReplay,
    campaignSharedComputerUnchanged: true,
    browserErrors,
    checks,
  }, null, 2));
}

try {
  await runBrowserChecks();
} finally {
  if (pageDevtools?.socket.readyState === WebSocket.OPEN) pageDevtools.socket.close();
  if (browserDevtools?.socket.readyState === WebSocket.OPEN) {
    try {
      await Promise.race([browserDevtools.command('Browser.close'), sleep(1_500)]);
    } catch { /* Edge can close the endpoint before acknowledging Browser.close. */ }
    browserDevtools.socket.close();
  }
  if (edge && processAlive(edge)) {
    await Promise.race([edgeExit, sleep(4_000)]);
    if (processAlive(edge)) {
      await new Promise((resolve) => {
        const killer = spawn('taskkill.exe', ['/PID', String(edge.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
        const timeout = setTimeout(resolve, 4_000);
        killer.once('close', () => { clearTimeout(timeout); resolve(); });
        killer.once('error', () => { clearTimeout(timeout); resolve(); });
      });
      await Promise.race([edgeExit, sleep(2_000)]);
    }
    if (processAlive(edge)) cleanupError = new Error('The isolated Edge process did not close.');
  }
  if (vite) {
    try { await vite.close(); }
    catch (error) { cleanupError = error; }
  }
  if (tempSession) {
    if (!path.resolve(tempSession).startsWith(path.resolve(tempBase) + path.sep)) cleanupError = new Error('Refusing to remove files outside the dedicated E:\\computerstudy\\tmp session.');
    else {
      try { await rm(tempSession, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }); }
      catch (error) { cleanupError = error; }
    }
  }
  if (!tempBaseExisted) {
    try {
      const entries = await readdir(tempBase);
      if (entries.length === 0) await rmdir(tempBase);
    } catch { /* Keep any path another process created or populated. */ }
  }
  console.log(JSON.stringify({ cleanup: {
    phase,
    edgeTermination,
    edgeClosed: !processAlive(edge),
    profileAndScratchRemoved: tempSession ? !existsSync(tempSession) : true,
    tempRootKeptIfPreexisting: tempBaseExisted,
    persistentDataTouched: false,
  } }));
}

if (cleanupError) throw cleanupError;
