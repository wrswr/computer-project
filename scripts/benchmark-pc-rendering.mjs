import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer as createTcpServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';
import { createServer, preview } from 'vite';

// Run against the production bundle. The isolated browser never opens a user's profile.
const args = process.argv.slice(2);
const software = args.includes('--software');
const durationArg = args.find((arg) => arg.startsWith('--seconds='));
const seconds = durationArg ? Number(durationArg.split('=')[1]) : 6;
assert.ok(Number.isFinite(seconds) && seconds >= 3 && seconds <= 60, '--seconds must be 3–60');
const cpuArg = args.find((arg) => arg.startsWith('--cpu-rate='));
const cpuRate = cpuArg ? Number(cpuArg.split('=')[1]) : 1;
assert.ok(Number.isInteger(cpuRate) && cpuRate >= 1 && cpuRate <= 20, '--cpu-rate must be 1–20');
const fpsArg = args.find((arg) => arg.startsWith('--min-fps='));
const minFps = fpsArg ? Number(fpsArg.split('=')[1]) : null;
assert.ok(minFps === null || (Number.isFinite(minFps) && minFps > 0), '--min-fps must be positive');
function option(name, allowed) {
  const value = args.find((arg) => arg.startsWith('--' + name + '='))?.split('=')[1];
  assert.ok(value === undefined || allowed.includes(value), 'Invalid --' + name);
  return value;
}
const sceneFilter = option('scene', ['map', 'builder', 'workshop']);
const qualityFilter = option('quality', ['performance', 'balanced']);
const viewportFilter = option('viewport', ['1440', '1366']);
const browser = process.env.PCWORLD_BROWSER_PATH || [
  process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
  process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Google', 'Chrome', 'Application', 'chrome.exe'),
  process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
].filter(Boolean).find(existsSync);
assert.ok(browser && existsSync(browser), 'Install Edge/Chrome or set PCWORLD_BROWSER_PATH');
assert.ok(existsSync('dist/index.html'), 'Run pnpm build before benchmarking');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function freePort() {
  const server = createTcpServer();
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  return address.port;
}

function connect(url) {
  const socket = new WebSocket(url.replace('localhost', '127.0.0.1'));
  const ready = new Promise((resolve, reject) => { socket.once('open', resolve); socket.once('error', reject); });
  let id = 0;
  const pending = new Map();
  socket.on('message', (raw) => {
    const message = JSON.parse(raw.toString());
    const request = pending.get(message.id);
    if (!request) return;
    pending.delete(message.id);
    if (message.error) request.reject(new Error(message.error.message));
    else request.resolve(message.result);
  });
  return {
    socket, ready,
    command(method, params = {}) {
      return new Promise((resolve, reject) => {
        const key = ++id;
        const timeout = setTimeout(() => { pending.delete(key); reject(new Error(method + ' timed out')); }, 120_000);
        pending.set(key, {
          resolve: (value) => { clearTimeout(timeout); resolve(value); },
          reject: (error) => { clearTimeout(timeout); reject(error); },
        });
        socket.send(JSON.stringify({ id: key, method, params }));
      });
    },
  };
}

// Count actual WebGL draw submissions. RAF alone can report 60 FPS for an idle canvas.
// The hook adds overhead, so compare runs made with the same harness.
const probe = `(() => {
  let draws = 0;
  const canvasDraws = new WeakMap();
  for (const type of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) {
    if (!type) continue;
    for (const name of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
      const descriptor = Object.getOwnPropertyDescriptor(type.prototype, name);
      if (!descriptor || typeof descriptor.value !== 'function') continue;
      const original = descriptor.value;
      Object.defineProperty(type.prototype, name, { ...descriptor, value: function(...args) {
        draws++;
        if (this.canvas) canvasDraws.set(this.canvas, (canvasDraws.get(this.canvas) ?? 0) + 1);
        return original.apply(this, args);
      }});
    }
  }
  window.__pcBenchmark = {
    get draws() { return draws; },
    drawCount(canvas) { return canvasDraws.get(canvas) ?? 0; },
    sample(ms, canvas) {
      const countDraws = () => canvasDraws.get(canvas) ?? 0;
      return new Promise((resolve) => {
        let start = 0, last = 0, lastDraws = countDraws(), totalDraws = 0, frames = 0;
        const intervals = [];
        function tick(now) {
          if (!start) { start = now; last = now; lastDraws = countDraws(); requestAnimationFrame(tick); return; }
          const count = countDraws() - lastDraws;
          if (count > 0) {
            frames++; totalDraws += count; intervals.push(now - last); last = now;
          }
          lastDraws = countDraws();
          if (now - start < ms) { requestAnimationFrame(tick); return; }
          intervals.sort((a,b) => a-b);
          const percentile = (p) => intervals.length ? intervals[Math.min(intervals.length-1, Math.ceil(intervals.length*p)-1)] : null;
          resolve({ elapsedMs: now-start, drawnFrames: frames, drawCalls: totalDraws,
            fps: frames*1000/(now-start), frameP50Ms: percentile(.5), frameP95Ms: percentile(.95),
            frameMaxMs: intervals.at(-1) ?? null, visibility: document.visibilityState });
        }
        requestAnimationFrame(tick);
      });
    }
  };
})();`;

let profile, child, page, browserConnection, devServer, previewServer;
const results = [];
const evidence = path.resolve('docs/evidence/2026-12-15/pc-render-benchmark');
try {
  // Generate the fixture from the same source as the game, then run the built app.
  devServer = await createServer({ server: { host: '127.0.0.1', port: 0 }, appType: 'spa' });
  const { createEmptyProgress } = await devServer.ssrLoadModule('/src/storage/initial-progress.ts');
  const seed = createEmptyProgress('PC-014');
  seed.builderCompletedChallengeIds = ['BUILD-1080P-001'];
  await devServer.close();
  devServer = null;
  const webPort = await freePort();
  previewServer = await preview({ preview: { host: '127.0.0.1', port: webPort, strictPort: true } });
  const origin = 'http://127.0.0.1:' + webPort;
  profile = await mkdtemp(path.join(os.tmpdir(), 'pc-world-benchmark-'));
  const debugPort = await freePort();
  child = spawn(browser, [
    '--headless=new', '--no-first-run', '--disable-extensions', '--disable-background-mode',
    '--edge-skip-compat-layer-relaunch', '--disable-breakpad', '--disable-crash-reporter',
    ...(software ? ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'] : []),
    '--remote-debugging-port=' + debugPort, '--user-data-dir=' + profile, 'about:blank',
  ], { windowsHide: true, stdio: 'ignore' });
  let info;
  for (let i = 0; i < 300; i++) {
    if (child.exitCode !== null) throw new Error('Browser exited during startup');
    try {
      const response = await fetch('http://127.0.0.1:' + debugPort + '/json/version', { signal: AbortSignal.timeout(1000) });
      if (response.ok) { info = await response.json(); break; }
    } catch { /* Startup is asynchronous. */ }
    await sleep(100);
  }
  assert.ok(info?.webSocketDebuggerUrl, 'Browser debugging endpoint unavailable');
  browserConnection = connect(info.webSocketDebuggerUrl);
  await browserConnection.ready;
  const system = await browserConnection.command('SystemInfo.getInfo').catch(() => null);
  const gpu = system?.gpu?.auxAttributes ?? {};
  const targets = await fetch('http://127.0.0.1:' + debugPort + '/json/list').then((response) => response.json());
  page = connect(targets.find((target) => target.type === 'page').webSocketDebuggerUrl);
  await page.ready;
  const command = page.command;
  async function evaluate(expression) {
    const value = await command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
    if (value.exceptionDetails) throw new Error(value.exceptionDetails.exception?.description ?? value.exceptionDetails.text);
    return value.result?.value;
  }
  async function waitFor(expression, label, timeout = 90_000) {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      try { const value = await evaluate(expression); if (value) return value; } catch { /* Navigation may replace the context. */ }
      await sleep(150);
    }
    throw new Error('Timed out: ' + label);
  }
  async function click(selector) {
    const point = await evaluate(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el || el.disabled) return null;
      el.scrollIntoView({block:'center',behavior:'instant'});
      const r = el.getBoundingClientRect();
      return r.width && r.height ? {x:r.x+r.width/2,y:r.y+r.height/2} : null;
    })()`);
    assert.ok(point, 'Missing enabled control: ' + selector);
    await command('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 });
    await command('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 });
  }
  await command('Page.enable');
  await command('Runtime.enable');
  if (args.includes('--verify-fallback')) {
    await command('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await command('Page.addScriptToEvaluateOnNewDocument', { source: `${probe}
      window.__pcBlockWebGL = true;
      const originalGetContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function(type, ...args) {
        if (window.__pcBlockWebGL && /^(webgl2?|experimental-webgl)$/i.test(type)) return null;
        return originalGetContext.call(this, type, ...args);
      };` });
    await command('Page.navigate', { url: origin });
    await waitFor('Boolean(document.querySelector(".game-scene-fallback"))', 'WebGL unavailable fallback');
    await waitFor('Boolean(document.querySelector(\'.adventure-map-marker[data-world="cpu"]\')?.getBoundingClientRect().width)', 'accessible map marker');
    const fallbackEvidence = path.resolve('docs/evidence/2026-12-15/scene-fallback');
    await mkdir(fallbackEvidence, { recursive: true });
    const mapShot = await command('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    await writeFile(path.join(fallbackEvidence, 'map-without-webgl.png'), Buffer.from(mapShot.data, 'base64'));
    await click('.adventure-map-objective button.primary-button');
    await waitFor('Boolean([...document.querySelectorAll("button")].find((button) => button.textContent.includes("扫描CPU")))', 'mission controls without WebGL');
    const fallbackShot = await command('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    await writeFile(path.join(fallbackEvidence, 'mission-without-webgl.png'), Buffer.from(fallbackShot.data, 'base64'));
    await click('.adventure-required-scan button');
    await waitFor('Boolean(document.querySelector(".adventure-required-scan button") && !document.querySelector(".adventure-required-scan button").textContent.includes("扫描CPU"))', 'scan advances without WebGL');
    const nextScan = await evaluate('document.querySelector(".adventure-required-scan button").textContent.trim()');
    await evaluate('window.__pcBlockWebGL=false; true');
    await click('.game-scene-fallback button');
    await waitFor('Boolean(window.__pcBenchmark?.drawCount(document.querySelector(".adventure-map-art canvas")) > 0)', 'retry draws the scene');
    await evaluate(`document.querySelector('.adventure-map-art canvas').dispatchEvent(new Event('webglcontextlost', {cancelable:true})); true`);
    await waitFor('Boolean(document.querySelector(".game-scene-fallback"))', 'context loss fallback');
    await click('.game-scene-fallback button');
    await waitFor('Boolean(window.__pcBenchmark?.drawCount(document.querySelector(".adventure-map-art canvas")) > 0)', 'context loss retry');
    await waitFor(`document.querySelector(".adventure-required-scan button")?.textContent.trim() === ${JSON.stringify(nextScan)}`, 'mission progress preserved after retry');
    const fallbackReport = { status: 'passed', browser: info.Browser, softwareRequested: software,
      checks: ['WebGL creation failure', 'map and mission controls', 'scan advances without WebGL', 'retry draws', 'context loss and retry', 'mission progress retained'],
      limitation: 'Context loss is a synthetic event. Physical GPU driver recovery remains unverified.' };
    await writeFile(path.join(fallbackEvidence, 'report.json'), JSON.stringify(fallbackReport, null, 2) + '\n');
    console.log(JSON.stringify(fallbackReport));
  } else {
  await command('Page.addScriptToEvaluateOnNewDocument', { source: probe });
  await command('Page.navigate', { url: origin });
  await waitFor('Boolean(document.querySelector("nav.game-mode-nav") && indexedDB)', 'game shell');
  await waitFor(`new Promise((resolve) => {
    const request = indexedDB.open('pc-world');
    request.onupgradeneeded = () => request.transaction.abort();
    request.onerror = () => resolve(false);
    request.onsuccess = () => {
      const db=request.result;
      const ready=db.objectStoreNames.contains('player-progress');
      db.close(); resolve(ready);
    };
  })`, 'game database initialization');
  await evaluate(`(async () => {
    const db = await new Promise((resolve,reject) => {
      const request = indexedDB.open('pc-world',4);
      request.onsuccess=()=>resolve(request.result); request.onerror=()=>reject(request.error);
    });
    const tx=db.transaction('player-progress','readwrite');
    tx.objectStore('player-progress').put(${JSON.stringify(seed)},'local-player');
    await new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});
    db.close();
  })()`);
  for (const viewport of [{ width: 1440, height: 900 }, { width: 1366, height: 768 }]
    .filter((item) => !viewportFilter || String(item.width) === viewportFilter)) {
    for (const quality of ['performance', 'balanced'].filter((item) => !qualityFilter || item === qualityFilter)) {
      await command('Emulation.setDeviceMetricsOverride', { ...viewport, deviceScaleFactor: 1, mobile: false });
      await command('Emulation.setCPUThrottlingRate', { rate: cpuRate });
      await evaluate(`localStorage.setItem('pc-world.render-quality.v1',${JSON.stringify(quality)})`);
      await command('Page.reload');
      await waitFor('Boolean(document.querySelector("nav.game-mode-nav"))', 'reloaded game');
      async function sample(scene, selector) {
        const canvasExpression = `document.querySelector(${JSON.stringify(selector)})`;
        try {
          await waitFor(`Boolean(window.__pcBenchmark?.drawCount(${canvasExpression}) > 0)`, scene + ' WebGL draw', 20_000);
        } catch (error) {
          const diagnostics = await evaluate(`(() => ({
            scene: ${JSON.stringify(scene)}, url: location.href, visibility: document.visibilityState,
            readyState: document.readyState, title: document.title,
            fallback: document.querySelector('.game-scene-fallback')?.innerText ?? null,
            canvases: [...document.querySelectorAll(${JSON.stringify(selector.includes('builder') ? '.builder-layout canvas' : '.adventure-map-art canvas')})].map((canvas) => {
              const rect = canvas.getBoundingClientRect();
              const style = getComputedStyle(canvas);
              return { width: canvas.width, height: canvas.height, cssWidth: rect.width, cssHeight: rect.height,
                display: style.display, visibility: style.visibility, drawCalls: window.__pcBenchmark?.drawCount(canvas) ?? 0 };
            }), webglDraws: window.__pcBenchmark?.draws ?? null,
            webglSupport: (() => { const canvas = document.createElement('canvas'); return Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl')); })(),
          }))()`);
          const timeoutFolder = path.join(evidence, 'timeouts');
          await mkdir(timeoutFolder, { recursive: true });
          const stamp = new Date().toISOString().replaceAll(':', '-');
          const shot = await command('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
          await writeFile(path.join(timeoutFolder, `${scene}-${viewport.width}-${stamp}.png`), Buffer.from(shot.data, 'base64'));
          await writeFile(path.join(timeoutFolder, `${scene}-${viewport.width}-${stamp}.json`), JSON.stringify(diagnostics, null, 2) + '\n');
          throw new Error(`${error.message}; diagnostics ${JSON.stringify(diagnostics)}`);
        }
        await evaluate(`${canvasExpression}.scrollIntoView({block:'center',behavior:'instant'}); true`);
        await sleep(1500);
        const heapBefore = await command('Runtime.getHeapUsage');
        let idle = null;
        let metrics;
        let motionPixelRatio = null;
        let restoredPixelRatio = null;
        let motionInputEvents = 0;
        let motionScreenshot = null;
        if (scene === 'real-pc-workshop') {
          idle = await evaluate(`window.__pcBenchmark.sample(${seconds * 1000}, ${canvasExpression})`);
          const point = await evaluate(`(() => {
            const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
            return {x:r.x+r.width*.5,y:r.y+r.height*.5,span:r.width*.18};
          })()`);
          await command('Input.dispatchMouseEvent', { type: 'mousePressed', x: point.x, y: point.y, button: 'left', buttons: 1, clickCount: 1 });
          await command('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x, y: point.y, button: 'left', buttons: 1 });
          await sleep(80);
          motionPixelRatio = await evaluate(`(() => {
            const canvas = ${canvasExpression};
            const rect = canvas.getBoundingClientRect();
            return rect.width > 0 ? canvas.width / rect.width : null;
          })()`);
          await evaluate(`window.__pcBenchmarkMotion = window.__pcBenchmark.sample(${seconds * 1000}, ${canvasExpression}); true`);
          const motionStartedAt = Date.now();
          while (Date.now() - motionStartedAt < seconds * 1000) {
            const elapsed = Date.now() - motionStartedAt;
            const phase = elapsed / 2000 * Math.PI * 2;
            await command('Input.dispatchMouseEvent', {
              type: 'mouseMoved', x: point.x + point.span * Math.sin(phase),
              y: point.y, button: 'left', buttons: 1,
            });
            motionInputEvents += 1;
            const nextInputAt = motionStartedAt + motionInputEvents * (1000 / 60);
            const inputDelay = nextInputAt - Date.now();
            if (inputDelay > 0) await sleep(inputDelay);
          }
          metrics = await evaluate('window.__pcBenchmarkMotion');
          if (args.includes('--screenshots')) {
            await command('Input.dispatchMouseEvent', {
              type: 'mouseMoved', x: point.x + point.span * Math.sin((Date.now() - motionStartedAt) / 2000 * Math.PI * 2),
              y: point.y, button: 'left', buttons: 1,
            });
            await sleep(80);
            await mkdir(evidence, { recursive: true });
            const shot = await command('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
            motionScreenshot = `scene-${scene}-${viewport.width}-${quality}-motion-${Date.now()}.png`;
            await writeFile(path.join(evidence, motionScreenshot), Buffer.from(shot.data, 'base64'));
          }
          await command('Input.dispatchMouseEvent', { type: 'mouseReleased', x: point.x, y: point.y, button: 'left', buttons: 0, clickCount: 1 });
          await sleep(700);
          restoredPixelRatio = await evaluate(`(() => {
            const canvas = ${canvasExpression};
            const rect = canvas.getBoundingClientRect();
            return rect.width > 0 ? canvas.width / rect.width : null;
          })()`);
          const expectedMotionRatio = quality === 'performance' ? 0.5 : quality === 'balanced' ? 0.68 : 0.78;
          assert.ok(Number.isFinite(motionPixelRatio) && motionPixelRatio <= expectedMotionRatio + 0.06,
            `workshop movement should lower its drawing pixel ratio (${quality}): ${motionPixelRatio}`);
          assert.ok(Number.isFinite(restoredPixelRatio) && Math.abs(restoredPixelRatio - 1) < 0.06,
            `workshop should restore its sharp idle pixel ratio after interaction: ${restoredPixelRatio}`);
        } else if (scene === 'builder') {
          idle = await evaluate(`window.__pcBenchmark.sample(${seconds * 1000}, ${canvasExpression})`);
          const before = await evaluate(`window.__pcBenchmark.drawCount(${canvasExpression})`);
          const inputStartedAt = Date.now();
          await click('.assembly-installed-list button[data-component-id="gpu"]');
          const response = await waitFor(`(() => {
            const canvas=${canvasExpression};
            const delta=window.__pcBenchmark.drawCount(canvas)-${before};
            return delta > 0 ? { delta, visibility: document.visibilityState } : null;
          })()`, 'builder selection redraw', 10_000);
          const inputRedrawLatencyMs = Date.now() - inputStartedAt;
          metrics = { elapsedMs: inputRedrawLatencyMs, inputRedrawLatencyMs, drawnFrames: 1, drawCalls: response.delta, fps: null,
            frameP50Ms: null, frameP95Ms: null, frameMaxMs: null, visibility: response.visibility,
            inputRedraw: 'GPU slot selection', idleRedrawFrames: idle.drawnFrames };
        } else {
          metrics = await evaluate(`window.__pcBenchmark.sample(${seconds * 1000}, ${canvasExpression})`);
        }
        const heapAfter = await command('Runtime.getHeapUsage');
        const canvas = await evaluate(`(() => {
          const el=document.querySelector(${JSON.stringify(selector)});
          const r=el.getBoundingClientRect();
          return {width:el.width,height:el.height,cssWidth:r.width,cssHeight:r.height,
            drawingPixelRatio:r.width ? el.width/r.width : null,devicePixelRatio};
        })()`);
        assert.ok(metrics.drawnFrames > 0 && metrics.visibility === 'visible', scene + ' produced no visible draws');
        assert.ok(canvas.cssWidth > 0 && canvas.cssHeight > 0, scene + ' canvas is not visible');
        const result = { scene, viewport, quality, ...metrics, idle, motionPixelRatio, restoredPixelRatio,
          motionInputEvents: scene === 'real-pc-workshop' ? motionInputEvents : undefined,
          motionInputEventsPerSecond: scene === 'real-pc-workshop' ? +(motionInputEvents / seconds).toFixed(1) : undefined,
          motionInputRatePassed: scene === 'real-pc-workshop' ? motionInputEvents / seconds >= 24 : undefined,
          motionScreenshot, canvas,
          heapBefore, heapAfter, belowRequestedFps: minFps !== null && metrics.fps !== null && metrics.fps < minFps };
        if (args.includes('--screenshots')) {
          await mkdir(evidence, { recursive: true });
          const shot = await command('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
          const imageName = 'scene-' + scene + '-' + viewport.width + '-' + quality + '-' + Date.now() + '.png';
          await writeFile(path.join(evidence, imageName), Buffer.from(shot.data, 'base64'));
          result.screenshot = imageName;
        }
        results.push(result);
        console.log(JSON.stringify({ scene, viewport, quality,
          fps: metrics.fps === null ? null : +metrics.fps.toFixed(1), p95: metrics.frameP95Ms,
          idleDrawnFrames: idle?.drawnFrames ?? null, inputRedraw: metrics.inputRedraw ?? null,
          motionInputEventsPerSecond: scene === 'real-pc-workshop' ? +(motionInputEvents / seconds).toFixed(1) : null,
          continuousInput: scene === 'real-pc-workshop' ? motionInputEvents / seconds >= 24 : null }));
      }
      if (!sceneFilter || sceneFilter === 'map') await sample('adventure-map', '.adventure-map-art canvas');
      if (sceneFilter === 'map') continue;
      await waitFor('Boolean(document.querySelector(\'nav.game-mode-nav button[aria-label="整机挑战"]:not(:disabled)\'))', 'builder unlock');
      await click('nav.game-mode-nav button[aria-label="整机挑战"]');
      await waitFor('Boolean(document.querySelector("[data-open-real-assembly]"))', 'builder');
      if (!sceneFilter || sceneFilter === 'builder') await sample('builder', '.builder-layout canvas');
      if (sceneFilter === 'builder') continue;
      await click('[data-open-real-assembly]');
      await waitFor('document.querySelector(".real-assembly-scene-wrap")?.dataset.realPcModelState === "drawn"', 'ATX model drawn');
      await sample('real-pc-workshop', '.real-assembly-scene-wrap canvas');
    }
  }
  await mkdir(evidence, { recursive: true });
  const report = {
    measuredAt: new Date().toISOString(), bundle: 'production preview', browser: info.Browser,
    softwareRequested: software, gpu: { renderer: gpu.glRenderer ?? null, vendor: gpu.glVendor ?? null },
    cpuThrottlingRate: cpuRate, secondsPerSample: seconds, minFps,
    limitations: ['Headless browser on this host, not a physical low-end PC certification.',
      'Draw-submission frames are sampled via RAF; instrumentation adds overhead.',
      'JS heap excludes GPU memory and other browser processes.'],
    results,
  };
  const filename = path.join(evidence, 'benchmark-' + new Date().toISOString().replaceAll(':', '-') + '.json');
  await writeFile(filename, JSON.stringify(report, null, 2) + '\n');
  console.log('Report: ' + filename);
  if (results.some((result) => result.belowRequestedFps)) process.exitCode = 1;
  }
} finally {
  if (browserConnection?.socket.readyState === WebSocket.OPEN) {
    await Promise.race([
      browserConnection.command('Browser.close').catch(() => undefined),
      sleep(2000),
    ]);
  }
  for (const connection of [page, browserConnection]) connection?.socket.close();
  if (child && child.exitCode === null) {
    if (process.platform === 'win32') {
      try { execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' }); }
      catch { child.kill(); }
    } else child.kill();
    await Promise.race([new Promise((resolve) => child.once('exit', resolve)), sleep(3000)]);
  }
  if (devServer) await devServer.close();
  if (previewServer) await new Promise((resolve) => previewServer.httpServer.close(resolve));
  if (profile) {
    const parent = path.resolve(os.tmpdir());
    assert.equal(path.dirname(path.resolve(profile)), parent);
    assert.ok(path.basename(profile).startsWith('pc-world-benchmark-'));
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 250 });
  }
}
