import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer as createTcpServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';
import { createServer } from 'vite';

let webOrigin = process.env.PCWORLD_BROWSER_TEST_WEB;
const browserPath = [
  process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Google', 'Chrome', 'Application', 'chrome.exe'),
  process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'Google', 'Chrome', 'Application', 'chrome.exe'),
  process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
  process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
].filter(Boolean).find(existsSync);
if (!browserPath) throw new Error('Chrome or Microsoft Edge is required for the isolated render-quality verification.');

let edge;
let devtools;
let profile;
let viteServer;
let testError;
let cleanupError;
const checks = [];
const evidenceDir = path.resolve('docs/evidence/2026-12-13/adventure-map-story-hud');

async function reserveLoopbackPort() {
  const server = createTcpServer();
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not reserve a browser debugging port.');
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
    const entry = pending.get(message.id);
    if (!entry) return;
    pending.delete(message.id);
    if (message.error) entry.reject(new Error(message.error.message));
    else entry.resolve(message.result);
  });
  const command = (method, params = {}) => {
    const id = ++nextId;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });
  };
  return { socket, ready, command };
}

async function evaluate(expression) {
  const result = await devtools.command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
  return result.result?.value;
}

async function waitFor(expression, predicate, label, timeoutMs = 45_000) {
  const deadline = Date.now() + timeoutMs;
  let value;
  while (Date.now() < deadline) {
    value = await evaluate(expression);
    if (predicate(value)) return value;
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error(label + ' timed out; last state: ' + JSON.stringify(value));
}

async function click(selector, label) {
  const result = await evaluate(`(() => { const button = document.querySelector(${JSON.stringify(selector)}); if (!button || button.disabled) return false; button.click(); return true; })()`);
  assert.equal(result, true, 'button unavailable: ' + label);
}

try {
  await mkdir(evidenceDir, { recursive: true });
  if (!webOrigin) {
    viteServer = await createServer({ server: { host: '127.0.0.1', port: 0, strictPort: true }, appType: 'mpa' });
    await viteServer.listen();
    webOrigin = `http://127.0.0.1:${viteServer.httpServer.address().port}`;
  }
  const health = await fetch(webOrigin, { signal: AbortSignal.timeout(5_000) });
  assert.equal(health.ok, true, 'local game page is unavailable');
  const port = await reserveLoopbackPort();
  profile = await mkdtemp(path.join(path.resolve(os.tmpdir()), 'pcw-render-quality-'));
  edge = spawn(browserPath, [
    '--headless=new', '--no-first-run', '--disable-extensions', '--disable-background-mode',
    '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader',
    '--disable-breakpad', '--disable-crash-reporter', '--disable-features=Crashpad',
    '--remote-debugging-port=' + port, '--user-data-dir=' + profile, 'about:blank',
  ], { windowsHide: true, stdio: 'ignore' });

  let target;
  for (let attempt = 0; attempt < 200 && !target; attempt += 1) {
    if (edge.exitCode !== null) throw new Error('Isolated Edge exited before its debugging endpoint was ready.');
    try {
      target = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((item) => item.type === 'page' && item.webSocketDebuggerUrl);
    } catch { /* Edge is still starting. */ }
    if (!target) await new Promise((resolve) => setTimeout(resolve, 50));
  }
  if (!target) throw new Error('Isolated Edge debugging endpoint did not become ready.');
  devtools = connectDevTools(target.webSocketDebuggerUrl.replace('localhost', '127.0.0.1'));
  await devtools.ready;
  await devtools.command('Runtime.enable');
  await devtools.command('Page.enable');
  await devtools.command('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await devtools.command('Page.navigate', { url: webOrigin + '/' });
  await waitFor(
    "({ scene: Boolean(document.querySelector('.adventure-page canvas')), quality: document.querySelector('.render-quality-button:not(.audio-toggle-button) .render-quality-copy')?.textContent.trim() })",
    (value) => value?.scene && value.quality?.includes('自动'),
    'fresh desktop opens an auto-quality adventure canvas',
  );

  const desktopLayout = await waitFor(
    "(() => { const rect = (selector) => { const element = document.querySelector(selector); if (!element) return null; const box = element.getBoundingClientRect(); return { x: box.x, y: box.y, right: box.right, bottom: box.bottom, width: box.width, height: box.height, position: getComputedStyle(element).position }; }; return { viewport: { width: innerWidth, height: innerHeight }, shell: rect('.adventure-map-shell'), art: rect('.adventure-map-art'), toolbar: rect('.adventure-map-toolbar'), activeMarker: rect('.adventure-map-marker-active'), markerCount: document.querySelectorAll('.adventure-map-marker').length, missionButton: rect('.adventure-map-objective > .primary-button'), dossier: rect('.adventure-intel') }; })()",
    (value) => value?.shell?.height >= value.viewport.height - 2 && value.art?.height >= value.viewport.height - 2 && value.activeMarker?.x >= 0 && value.activeMarker?.y >= value.toolbar?.bottom,
    'the campaign scene fills the desktop viewport and projects its selected beacon',
  );
  assert.ok(desktopLayout.toolbar.x > 700 && desktopLayout.toolbar.right <= desktopLayout.viewport.width, `the mission toolbar must stay at the upper right: ${JSON.stringify(desktopLayout)}`);
  assert.equal(desktopLayout.markerCount, 13, `all thirteen map beacons must stay interactive: ${JSON.stringify(desktopLayout)}`);
  assert.ok(desktopLayout.activeMarker && desktopLayout.activeMarker.y >= desktopLayout.toolbar.bottom && desktopLayout.activeMarker.bottom <= desktopLayout.art.bottom, `the selected beacon must remain visible below the mission toolbar: ${JSON.stringify(desktopLayout)}`);
  assert.ok(desktopLayout.missionButton?.y >= desktopLayout.toolbar.bottom, `the mission action must remain below the mission toolbar: ${JSON.stringify(desktopLayout)}`);
  assert.ok(desktopLayout.dossier?.position === 'absolute' && desktopLayout.dossier.right <= desktopLayout.viewport.width, `the campaign dossier must remain above the scene: ${JSON.stringify(desktopLayout)}`);
  checks.push('the campaign artwork fills the viewport, the mission toolbar anchors right, all 13 beacons remain visible, and the mission action plus dossier stay in bounds');

  const companion = await waitFor(
    "(() => { const image = document.querySelector('.adventure-radio-avatar'); const rect = image?.getBoundingClientRect(); return { complete: image?.complete ?? false, width: image?.naturalWidth ?? 0, renderedWidth: rect?.width ?? 0, animation: image ? getComputedStyle(image).animationName : '', source: image?.getAttribute('src') ?? '' }; })()",
    (value) => value?.complete && value.width === 1312,
    'the transparent Mica companion art decodes in the adventure radio panel',
  );
  assert.ok(companion.source.endsWith('/art/pcw-mica-repair-drone.webp'));
  const desktopMotionPreference = await evaluate("matchMedia('(prefers-reduced-motion: reduce)').matches");
  assert.ok(companion.renderedWidth >= 24, `the campaign radio portrait must retain its compact HUD size: ${JSON.stringify(companion)}`);
  assert.equal(companion.animation === 'none', desktopMotionPreference, 'the floating animation must match the operating-system motion preference');
  await devtools.command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  const reducedMotion = await waitFor(
    "getComputedStyle(document.querySelector('.adventure-radio-avatar')).animationName",
    (value) => value === 'none',
    'reduced-motion preference disables the decorative hover animation',
  );
  assert.equal(reducedMotion, 'none');
  const desktopMapShot = await devtools.command('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  await writeFile(path.join(evidenceDir, 'adventure-map-story-hud-1440.png'), Buffer.from(desktopMapShot.data, 'base64'));
  checks.push('1440 px campaign map screenshot archived after the 13 beacon and HUD boundary assertions');
  await devtools.command('Emulation.setDeviceMetricsOverride', { width: 800, height: 600, deviceScaleFactor: 1, mobile: false });
  const compactLandscape = await waitFor(
    "(() => { const rect = (selector) => { const element = document.querySelector(selector); if (!element) return null; const box = element.getBoundingClientRect(); return { x: box.x, y: box.y, right: box.right, bottom: box.bottom, width: box.width, height: box.height }; }; const active = document.querySelector('.adventure-map-marker-active'); const beacon = rect('.adventure-map-marker-active > span'); const objective = rect('.adventure-map-objective'); const button = rect('.adventure-map-objective > .primary-button'); const dock = rect('nav.game-mode-nav'); const line = document.querySelector('.adventure-radio-comms p'); const lineStyle = line ? getComputedStyle(line) : null; return { viewport: innerWidth, page: document.documentElement.scrollWidth, active: rect('.adventure-map-marker-active'), beacon, beaconHit: Boolean(active && beacon && active.contains(document.elementFromPoint((beacon.x + beacon.right) / 2, (beacon.y + beacon.bottom) / 2))), visibleMarkers: [...document.querySelectorAll('.adventure-map-marker')].filter((item) => getComputedStyle(item).visibility === 'visible').length, objective, button, dock, overlaps: Boolean(objective && beacon && beacon.x < objective.right && beacon.right > objective.x && beacon.y < objective.bottom && beacon.bottom > objective.y), hardware: document.querySelector('.adventure-objective-hardware')?.textContent.trim() ?? '', story: line?.textContent.trim() ?? '', lineDisplay: lineStyle?.display ?? '', lineClamp: lineStyle?.webkitLineClamp ?? '' }; })()",
    (value) => value?.viewport === 800 && value.active?.width > 0 && value.active.y >= 0 && value.visibleMarkers >= 8,
    'the active beacon and campaign markers fit the compact 800×600 landscape viewport',
  );
  assert.ok(compactLandscape.page <= 800 && compactLandscape.beaconHit && !compactLandscape.overlaps, `the compact landscape map must keep its selected projected island unobstructed and clickable: ${JSON.stringify(compactLandscape)}`);
  assert.ok(compactLandscape.button.height >= 44 && compactLandscape.objective.bottom <= compactLandscape.dock.y + 2, `the compact landscape briefing must preserve touch size and stay above the mode dock: ${JSON.stringify(compactLandscape)}`);
  assert.equal(compactLandscape.hardware, 'CPU战区', `the compact landscape first screen must identify CPU: ${JSON.stringify(compactLandscape)}`);
  assert.ok(compactLandscape.story.includes('点亮') && compactLandscape.story.includes('扫描') && compactLandscape.lineDisplay === 'block' && compactLandscape.lineClamp === 'none', `the compact landscape first-step radio clue must remain complete: ${JSON.stringify(compactLandscape)}`);
  const compactLandscapeShot = await devtools.command('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  await writeFile(path.join(evidenceDir, 'adventure-map-story-hud-800x600.png'), Buffer.from(compactLandscapeShot.data, 'base64'));
  checks.push('800×600 landscape HUD fits above the mode dock, shows CPU and the complete first action, and leaves the projected beacon clickable');
  for (const width of [390, 320]) {
    await devtools.command('Emulation.setDeviceMetricsOverride', { width, height: 844, deviceScaleFactor: 1, mobile: true });
    const mobileLayout = await waitFor(
      "(() => { const rect = (selector) => { const element = document.querySelector(selector); if (!element) return null; const box = element.getBoundingClientRect(); return { x: box.x, y: box.y, right: box.right, bottom: box.bottom, width: box.width, height: box.height, position: getComputedStyle(element).position }; }; return { viewport: { width: innerWidth, height: innerHeight, scrollWidth: document.documentElement.scrollWidth }, header: rect('.adventure-header'), toolbar: rect('.adventure-map-toolbar'), activeMarker: rect('.adventure-map-marker-active'), markerCount: document.querySelectorAll('.adventure-map-marker').length, shell: rect('.adventure-map-shell'), art: rect('.adventure-map-art'), objective: rect('.adventure-map-objective'), missionButton: rect('.adventure-map-objective > .primary-button'), modeDock: rect('nav.game-mode-nav'), dossier: rect('.adventure-intel') }; })()",
      (value) => value?.header?.height > 0 && value.toolbar?.height > 0 && value.shell?.height >= value.viewport.height - 2 && value.activeMarker?.x >= 0 && value.activeMarker?.y >= value.toolbar?.bottom,
      `the campaign overlays and projected beacon fit the ${width} px viewport`,
    );
    assert.ok(mobileLayout.toolbar.y >= mobileLayout.header.bottom, `the mission toolbar must not cover the mobile title: ${JSON.stringify(mobileLayout)}`);
    assert.ok(mobileLayout.toolbar.right <= width && mobileLayout.dossier?.right <= width, `mobile campaign overlays must stay inside the viewport: ${JSON.stringify(mobileLayout)}`);
    assert.equal(mobileLayout.markerCount, 13, `the ${width} px map must retain all thirteen beacons`);
    assert.ok(mobileLayout.activeMarker && mobileLayout.activeMarker.y >= mobileLayout.toolbar.bottom && mobileLayout.activeMarker.bottom <= mobileLayout.art.bottom, `the selected beacon must remain inside the ${width} px scene: ${JSON.stringify(mobileLayout)}`);
    assert.ok(mobileLayout.missionButton?.y >= mobileLayout.toolbar.bottom && mobileLayout.missionButton.bottom <= 844, `the mission button must stay reachable below the mobile toolbar: ${JSON.stringify(mobileLayout)}`);
    assert.ok(mobileLayout.missionButton.height >= 44, `the ${width} px mission action must meet the 44 px touch target: ${JSON.stringify(mobileLayout)}`);
    assert.ok(mobileLayout.objective?.bottom <= mobileLayout.modeDock?.y + 2, `the story card must leave the bottom mode dock clear: ${JSON.stringify(mobileLayout)}`);
    await click('.adventure-intel > summary', `expand the campaign dossier at ${width} px`);
    const expandedDossier = await waitFor(
      "(() => { const element = document.querySelector('.adventure-intel'); const box = element?.getBoundingClientRect(); return { open: element?.open ?? false, x: box?.x ?? -1, y: box?.y ?? -1, right: box?.right ?? -1, bottom: box?.bottom ?? -1, width: box?.width ?? 0, height: box?.height ?? 0 }; })()",
      (value) => value?.open && value.width > 0,
      `the campaign dossier expands at ${width} px`,
    );
    assert.ok(expandedDossier.x >= 0 && expandedDossier.y >= 0 && expandedDossier.right <= width && expandedDossier.bottom <= 844, `expanded campaign dossier must remain reachable at ${width} px: ${JSON.stringify(expandedDossier)}`);
    await click('.adventure-intel > summary', `collapse the campaign dossier at ${width} px`);
    await waitFor("document.querySelector('.adventure-intel')?.open ?? false", (value) => value === false, `the campaign dossier closes at ${width} px`);
    const mobileCompanion = await waitFor(
      "(() => { const image = document.querySelector('.adventure-radio-avatar'); const comms = document.querySelector('.adventure-radio-comms'); const line = comms?.querySelector('p'); const lineStyle = line ? getComputedStyle(line) : null; return { viewport: document.documentElement.clientWidth, page: document.documentElement.scrollWidth, width: image?.getBoundingClientRect().width ?? 0, animation: image ? getComputedStyle(image).animationName : '', commsDisplay: comms ? getComputedStyle(comms).display : '', hardware: document.querySelector('.adventure-objective-hardware')?.textContent.trim() ?? '', missionTitle: document.querySelector('.adventure-objective-heading h2')?.textContent.trim() ?? '', story: line?.textContent.trim() ?? '', lineDisplay: lineStyle?.display ?? '', lineClamp: lineStyle?.webkitLineClamp ?? '', lineHeight: Number.parseFloat(lineStyle?.lineHeight ?? '0') || 0, lineClientHeight: line?.clientHeight ?? 0, lineScrollHeight: line?.scrollHeight ?? 0 }; })()",
      (value) => value?.viewport === width && value.width === 26 && value.commsDisplay === 'grid' && value.hardware.length > 0 && value.story.length > 0,
      `Mica's hardware label and first-action callout stay visible at ${width} px`,
    );
    assert.ok(mobileCompanion.page <= mobileCompanion.viewport, `the adventure must not overflow at ${width} px`);
    assert.equal(mobileCompanion.animation, 'none', 'reduced motion must stay disabled on narrow screens');
    assert.equal(mobileCompanion.hardware, 'CPU战区', `the ${width} px first screen must name the active hardware before the mission title: ${JSON.stringify(mobileCompanion)}`);
    assert.ok(mobileCompanion.missionTitle.length > 0, `the ${width} px first screen must show a mission title`);
    assert.ok(mobileCompanion.story.includes('点亮') && mobileCompanion.story.includes('扫描'), `the ${width} px radio clue must state the first action: ${JSON.stringify(mobileCompanion)}`);
    assert.equal(mobileCompanion.lineDisplay, 'block', `the complete ${width} px radio clue must not use a clipped line clamp: ${JSON.stringify(mobileCompanion)}`);
    assert.equal(mobileCompanion.lineClamp, 'none', `the complete ${width} px radio clue must have no line clamp: ${JSON.stringify(mobileCompanion)}`);
    assert.ok(mobileCompanion.lineHeight > 0 && mobileCompanion.lineScrollHeight <= mobileCompanion.lineClientHeight + 1, `the complete ${width} px radio clue must fit its visible text box: ${JSON.stringify(mobileCompanion)}`);
    if (width === 390) {
      const mobileMapShot = await devtools.command('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
      await writeFile(path.join(evidenceDir, 'adventure-map-story-hud-390.png'), Buffer.from(mobileMapShot.data, 'base64'));
    }
    checks.push(`campaign beacons, current hardware, unclipped first-action clue, 44 px mission action, and bottom dock fit the ${width} px layout with reduced motion enabled`);
  }
  await devtools.command('Emulation.setEmulatedMedia', { features: [] });
  await devtools.command('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  checks.push('Mica companion art decodes at full resolution and its floating motion respects prefers-reduced-motion');

  await devtools.command('Emulation.setCPUThrottlingRate', { rate: 12 });
  const adapted = await waitFor(
    "({ label: document.querySelector('.render-quality-button:not(.audio-toggle-button) .render-quality-copy')?.textContent.trim(), title: document.querySelector('.render-quality-button:not(.audio-toggle-button)')?.title })",
    (value) => value?.label?.includes('自动') && value.label.includes('性能') && value.title?.includes('自动 · 性能'),
    'sustained CPU pressure lowers auto quality and reports the active profile',
  );
  assert.ok(adapted.label.includes('性能'));
  checks.push('under sustained emulated CPU pressure, the active 2.5D canvas automatically drops from the hardware-independent balanced baseline to performance');

  await click('.render-quality-button:not(.audio-toggle-button)', 'switch from auto to the manual performance preference');
  await waitFor(
    "document.querySelector('.render-quality-button:not(.audio-toggle-button) .render-quality-copy')?.textContent.trim()",
    (value) => value === '画质 · 性能',
    'manual performance preference is visible',
  );
  await click('.render-quality-button:not(.audio-toggle-button)', 'switch to the manual balanced preference');
  await waitFor(
    "document.querySelector('.render-quality-button:not(.audio-toggle-button) .render-quality-copy')?.textContent.trim()",
    (value) => value === '画质 · 均衡',
    'manual balanced preference is visible',
  );
  await new Promise((resolve) => setTimeout(resolve, 5_000));
  const manualLabel = await evaluate("document.querySelector('.render-quality-button:not(.audio-toggle-button) .render-quality-copy')?.textContent.trim()");
  assert.equal(manualLabel, '画质 · 均衡', 'auto adaptation must not overwrite a manually selected profile');
  checks.push('manual quality selection remains in control after the auto profile has adapted');

  console.log(JSON.stringify({ status: 'passed', checks }, null, 2));
} catch (error) {
  testError = error;
} finally {
  if (devtools?.socket.readyState === WebSocket.OPEN) {
    await Promise.race([
      devtools.command('Browser.close').catch(() => undefined),
      new Promise((resolve) => setTimeout(resolve, 2_000)),
    ]);
    devtools.socket.close();
  }
  if (edge) {
    try { execFileSync('taskkill', ['/PID', String(edge.pid), '/T', '/F'], { stdio: 'ignore' }); }
    catch { if (edge.exitCode === null && edge.signalCode === null) edge.kill(); }
    await Promise.race([
      new Promise((resolve) => {
        if (edge.exitCode !== null || edge.signalCode !== null) return resolve();
        edge.once('close', resolve);
      }),
      new Promise((resolve) => setTimeout(resolve, 3_000)),
    ]);
  }
  if (viteServer) await viteServer.close();
  if (profile) {
    const tempRoot = path.resolve(os.tmpdir());
    if (!profile.startsWith(tempRoot + path.sep)) cleanupError = new Error('Refusing to remove Edge profile outside the temp directory.');
    else {
      try { await rm(profile, { recursive: true, force: true }); }
      catch (error) { cleanupError = error; }
    }
  }
}
if (testError) throw testError;
if (cleanupError) throw cleanupError;
