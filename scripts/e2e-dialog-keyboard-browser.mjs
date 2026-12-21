import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';
import { createServer as createViteServer } from 'vite';

const edgePath = [process.env['ProgramFiles(x86)'], process.env.ProgramFiles]
  .filter(Boolean).map((root) => path.join(root, 'Microsoft/Edge/Application/msedge.exe')).find(existsSync);
if (!edgePath) throw new Error('Microsoft Edge is required.');
const listener = createServer();
await new Promise((resolve) => listener.listen(0, '127.0.0.1', resolve));
const port = listener.address().port;
await new Promise((resolve) => listener.close(resolve));
const profile = await mkdtemp(path.join(os.tmpdir(), 'pcw-dialog-keyboard-'));
let vite;
let edge;
let socket;
const pending = new Map();
const buildBoardProbe = process.argv.includes('--build-board');
const requestedBuildBoards = [];
const requestedStandings = [];
const publishedBuildDocuments = new Map();
let publishedManifest;
if (buildBoardProbe) {
  const root = new URL('../content/campaign-1.5.96/', import.meta.url);
  publishedManifest = JSON.parse(readFileSync(new URL('manifest.json', root), 'utf8'));
  for (const world of publishedManifest.worlds.filter((item) => item.type === 'builder')) {
    const document = JSON.parse(readFileSync(new URL(world.contentFile, root), 'utf8'));
    if (world.id === 'build-1080p-001') {
      document.challenge.title = '测试发布 · ' + document.challenge.title;
      world.sha256 = createHash('sha256').update(JSON.stringify(document)).digest('hex');
    }
    publishedBuildDocuments.set(world.id, { world, document });
  }
}
let sequence = 0;

function command(method, params = {}) {
  const id = ++sequence;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
}
async function evaluate(expression) {
  const result = await command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
  return result.result?.value;
}
async function waitFor(expression, predicate = Boolean) {
  const end = Date.now() + 20_000;
  let result;
  while (Date.now() < end) {
    result = await evaluate(expression);
    if (predicate(result)) return result;
    await new Promise((resolve) => setTimeout(resolve, 80));
  }
  throw new Error('Timed out: ' + expression + ' last=' + JSON.stringify(result));
}
async function key(name) {
  const shifted = name === 'Shift+Tab';
  const code = shifted ? 'Tab' : name;
  const number = { Tab: 9, Escape: 27, Enter: 13 }[code];
  const event = { key: code, code, windowsVirtualKeyCode: number, nativeVirtualKeyCode: number, modifiers: shifted ? 8 : 0,
    ...(code === 'Enter' ? { text: '\r', unmodifiedText: '\r' } : {}) };
  await command('Input.dispatchKeyEvent', { type: 'keyDown', ...event });
  await command('Input.dispatchKeyEvent', { type: 'keyUp', ...event });
}
async function click(selector) {
  const point = await evaluate(`(() => {
    const element = document.querySelector(${JSON.stringify(selector)});
    if (!element || element.disabled) return null;
    element.scrollIntoView({ block: 'center', behavior: 'instant' });
    const r = element.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  })()`);
  assert.ok(point, 'Missing click target ' + selector);
  await command('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 });
  await command('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 });
}
async function focusInside(selector) {
  return evaluate(`Boolean(document.querySelector(${JSON.stringify(selector)})?.contains(document.activeElement))`);
}
async function verifyCycle(selector) {
  assert.equal(await focusInside(selector), true, 'initial focus is inside ' + selector);
  const first = await evaluate('document.activeElement.outerHTML');
  await key('Shift+Tab');
  assert.equal(await focusInside(selector), true, 'reverse wrap stays inside ' + selector);
  await key('Tab');
  assert.equal(await evaluate('document.activeElement.outerHTML'), first, 'reverse wrap returns to initial control');
  for (let i = 0; i < 100; i++) {
    await key('Tab');
    assert.equal(await focusInside(selector), true, 'Tab escaped ' + selector);
    if (await evaluate('document.activeElement.outerHTML') === first) return i + 1;
  }
  throw new Error('Focus did not wrap in ' + selector);
}

try {
  const mockApi = {
    name: 'dialog-test-account',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const url = new URL(request.url ?? '/', 'http://localhost');
        if (!url.pathname.startsWith('/api/')) return next();
        let body;
        let status = 200;
        if (url.pathname === '/api/me') {
          body = { user: { id: '12345678-1234-4234-8234-123456789abc', email: 'test@example.invalid', nickname: '测试玩家', leaderboardPublic: true } };
        } else if (url.pathname === '/api/cloud-save') {
          status = 404;
          body = { error: 'cloud_save_not_found' };
        } else if (url.pathname === '/api/leaderboards') {
          if (url.searchParams.get('mode') === 'build') requestedBuildBoards.push(url.searchParams.get('challengeId'));
          body = { entries: [] };
        } else if (url.pathname === '/api/leaderboards/me') {
          requestedStandings.push({ mode: url.searchParams.get('mode'), challengeId: url.searchParams.get('challengeId') });
          body = { mode: url.searchParams.get('mode'), season: 'test-season', public: true, rank: 3, bestScore: 91, totalPlayers: 25 };
        } else if (url.pathname === '/api/content/latest') {
          body = { release: { content_version: publishedManifest.contentVersion, manifest_json: publishedManifest } };
        } else if (/^\/api\/matches\/[^/]+\/replay$/.test(url.pathname)) {
          status = 404;
          body = { error: 'match_not_found' };
        } else {
          const match = url.pathname.match(/^\/api\/content\/campaign-1\.5\.96\/worlds\/(build-[a-z0-9-]+)$/);
          const published = match && publishedBuildDocuments.get(match[1]);
          if (published) {
            body = { contentVersion: publishedManifest.contentVersion, worldId: published.world.id,
              contentHash: published.world.sha256, document: published.document };
          } else {
            status = 503;
            body = { error: 'test_unavailable' };
          }
        }
        response.writeHead(status, { 'content-type': 'application/json' });
        response.end(JSON.stringify(body));
      });
    },
  };
  vite = await createViteServer({ plugins: buildBoardProbe ? [mockApi] : [],
    server: { host: '127.0.0.1', port: 0, strictPort: true }, appType: 'spa' });
  await vite.listen();
  const address = vite.httpServer.address();
  edge = spawn(edgePath, ['--headless=new', '--edge-skip-compat-layer-relaunch', '--no-first-run', '--disable-extensions',
    '--disable-webgl', '--disable-background-mode', '--remote-debugging-port=' + port, '--user-data-dir=' + profile, 'about:blank'],
  { windowsHide: true, stdio: 'ignore' });
  let endpoint;
  for (let i = 0; i < 600 && !endpoint; i++) {
    try {
      const targets = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
      endpoint = targets.find((target) => target.type === 'page')?.webSocketDebuggerUrl;
    } catch { /* Edge is starting. */ }
    if (!endpoint) await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert.ok(endpoint, 'Edge debugging endpoint did not start');
  socket = new WebSocket(endpoint.replace('localhost', '127.0.0.1'));
  await new Promise((resolve, reject) => { socket.once('open', resolve); socket.once('error', reject); });
  socket.on('message', (raw) => {
    const message = JSON.parse(raw.toString());
    const request = pending.get(message.id);
    if (!request) return;
    pending.delete(message.id);
    if (message.error) request.reject(new Error(message.error.message));
    else request.resolve(message.result);
  });
  await command('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await command('Page.navigate', { url: 'http://127.0.0.1:' + address.port });
  await waitFor("Boolean(document.querySelector('.guide-button:not(:disabled)'))");
  await click('.guide-button');
  await waitFor("Boolean(document.querySelector('.guide-dialog'))");
  const guideTabs = await verifyCycle('.guide-dialog');
  await key('Escape');
  await waitFor("!document.querySelector('.guide-dialog') && document.activeElement?.matches('.guide-button')");
  await click('.account-open-button');
  await waitFor("Boolean(document.querySelector('.account-dialog'))");
  const accountTabs = await verifyCycle('.account-dialog');
  if (buildBoardProbe) {
    await waitFor("Boolean(document.querySelector('.account-board-heading select'))");
    const select = async (selector, value) => evaluate(`(() => {
      const element = document.querySelector(${JSON.stringify(selector)});
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(element, ${JSON.stringify(value)});
      element.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await select('.account-board-heading select', 'build');
    const ids = await waitFor("Array.from(document.querySelectorAll('.account-build-board-filter select option'), option => option.value)", (value) => value?.length > 0);
    await waitFor("document.querySelector('.account-build-board-filter select option')?.textContent", (value) => value?.startsWith('测试发布 · '));
    const catalog = await evaluate("import('/src/content/hardware.ts').then(module => module.buildChallenges.map(challenge => challenge.id))");
    assert.deepEqual(ids, catalog, 'every catalog challenge has a leaderboard option');
    for (const id of ids) {
      await select('.account-build-board-filter select', id);
      await waitFor("Boolean(document.querySelector('.account-board-card button:not(:disabled)'))");
      await evaluate("document.querySelector('.account-board-card button:not(:disabled)').click()");
      await waitFor("Boolean(document.querySelector('.account-empty-board'))");
      await waitFor("document.querySelector('.account-board-card [role=status]')?.textContent", (value) => value?.includes('个人第 3 名'));
    }
    assert.deepEqual(requestedBuildBoards, catalog, 'each selected challenge requests its own leaderboard');
    assert.deepEqual(requestedStandings, catalog.map((challengeId) => ({ mode: 'build', challengeId })),
      'personal standings are scoped to each selected challenge');
    for (const mode of ['precision', 'tower-defense', 'adventure', 'multiplayer']) {
      await select('.account-board-heading select', mode);
      await evaluate("document.querySelector('.account-board-card button:not(:disabled)').click()");
      await waitFor("document.querySelector('.account-board-card [role=status]')?.textContent", (value) => value?.includes('个人第 3 名'));
    }
    assert.deepEqual(requestedStandings.slice(-4), ['precision', 'tower-defense', 'adventure', 'multiplayer']
      .map((mode) => ({ mode, challengeId: null })), 'other modes request their own personal standings');
  }
  await key('Escape');
  await waitFor("!document.querySelector('.account-dialog') && document.activeElement?.matches('.account-open-button')");
  await click('.game-mode-more-toggle');
  await click('#game-mode-overflow button[aria-label="回放档案库"] , #game-mode-overflow button:last-child');
  await waitFor("Boolean(document.querySelector('.replay-library-dialog'))");
  const libraryTabs = await verifyCycle('.replay-library-dialog');
  await click('#replay-lookup-id');
  await command('Input.insertText', { text: '12345678-1234-4234-8234-123456789abc' });
  await key('Enter');
  await waitFor("Boolean(document.querySelector('.public-replay-dialog'))");
  await waitFor("Boolean(document.querySelector('.public-replay-dialog .public-replay-state[role=alert] button'))");
  const replayTabs = await verifyCycle('.public-replay-dialog');
  await key('Escape');
  await waitFor("!document.querySelector('.public-replay-dialog') && Boolean(document.querySelector('.replay-library-dialog'))");
  assert.equal(await focusInside('.replay-library-dialog'), true, 'nested close restores parent focus');
  await key('Escape');
  await waitFor("!document.querySelector('.replay-library-dialog')");
  await evaluate(`(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('pc-world');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise((resolve, reject) => {
      const tx = db.transaction('player-progress', 'readwrite');
      tx.objectStore('player-progress').put({ schemaVersion: 999, lastCaseId: 'PC-014', completedCaseIds: [] }, 'local-player');
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  })()`);
  await command('Page.navigate', { url: 'http://127.0.0.1:' + address.port + '/?recovery-focus=1' });
  await waitFor("Boolean(document.querySelector('.save-recovery-backdrop'))");
  const recoveryTabs = await verifyCycle('.save-recovery-backdrop');
  await key('Escape');
  assert.equal(await focusInside('.save-recovery-backdrop'), true, 'recovery cannot be dismissed without saving');
  console.log(JSON.stringify({ status: 'passed', guideTabs, accountTabs, libraryTabs, replayTabs,
    recoveryTabs, nestedEscape: true, recoveryRequiresConfirmation: true, buildBoards: requestedBuildBoards.length, webgl: false }, null, 2));
} finally {
  socket?.close();
  if (edge?.pid && process.platform === 'win32') {
    await new Promise((resolve) => {
      const killer = spawn('taskkill.exe', ['/PID', String(edge.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
      killer.once('close', resolve);
      killer.once('error', resolve);
    });
  } else edge?.kill();
  await vite?.close();
  const root = path.resolve(os.tmpdir());
  if (path.dirname(profile) === root && path.basename(profile).startsWith('pcw-dialog-keyboard-')) {
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}
