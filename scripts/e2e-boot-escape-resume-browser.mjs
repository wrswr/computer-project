import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer as createTcpServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';

const webOrigin = process.env.PCWORLD_BROWSER_TEST_WEB ?? 'http://127.0.0.1:5174';
const edgePath = [
  process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
  process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
].filter(Boolean).find(existsSync);
if (!edgePath) throw new Error('Microsoft Edge is required for the isolated defense resume check.');

let edge;
let devtools;
let profile;
let testError;
let cleanupError;
const checks = [];

async function reserveLoopbackPort() {
  const listener = createTcpServer();
  await new Promise((resolve, reject) => {
    listener.once('error', reject);
    listener.listen(0, '127.0.0.1', resolve);
  });
  const address = listener.address();
  if (!address || typeof address === 'string') throw new Error('Could not allocate an Edge debugging port.');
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

async function evaluate(expression) {
  const response = await devtools.command('Runtime.evaluate', {
    expression, returnByValue: true, awaitPromise: true, userGesture: true,
  });
  if (response.exceptionDetails) throw new Error(response.exceptionDetails.text);
  return response.result?.value;
}

async function waitFor(expression, predicate, label, timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs;
  let value;
  while (Date.now() < deadline) {
    try { value = await evaluate(expression); } catch { await new Promise(resolve => setTimeout(resolve, 100)); continue; }
    if (predicate(value)) return value;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  const tail = await evaluate("document.body?.innerText.slice(-1000) ?? ''").catch(() => '');
  throw new Error(label + ' timed out; last state: ' + JSON.stringify(value) + '; page tail: ' + JSON.stringify(tail));
}

async function click(selector, label, text = '') {
  const clicked = await evaluate(`(() => {
    const button = [...document.querySelectorAll(${JSON.stringify(selector)})]
      .find((item) => !item.disabled && (
        item.textContent.includes(${JSON.stringify(text)}) ||
        item.getAttribute('aria-label')?.includes(${JSON.stringify(text)})
      ));
    if (!button) return false;
    button.click();
    return true;
  })()`);
  assert.equal(clicked, true, 'button unavailable: ' + label);
}

async function readCheckpointCommandCount() {
  return evaluate(`(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('pc-world');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('player-progress', 'readonly');
      const request = tx.objectStore('player-progress').get('local-player');
      request.onsuccess = () => resolve(request.result?.bootEscapeCheckpoint?.actions?.length ?? 0);
      request.onerror = () => reject(request.error);
    });
  })()`);
}

async function waitForCheckpointCommandCount(expected, label) {
  const deadline = Date.now() + 20_000;
  let count;
  while (Date.now() < deadline) {
    count = await readCheckpointCommandCount();
    if (count === expected) return count;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(label + ' timed out; last command count: ' + count);
}

async function startEdge() {
  const port = await reserveLoopbackPort();
  profile = await mkdtemp(path.join(path.resolve(os.tmpdir()), 'pcw-boot-resume-'));
  edge = spawn(edgePath, [
    '--headless=new', '--edge-skip-compat-layer-relaunch', '--no-first-run', '--disable-extensions', '--disable-background-mode',
    '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader',
    '--disable-breakpad', '--disable-crash-reporter', '--disable-features=Crashpad',
    '--remote-debugging-port=' + port,
    '--user-data-dir=' + profile,
    'about:blank',
  ], { windowsHide: true, stdio: 'ignore' });
  for (let attempt = 0; attempt < 200; attempt += 1) {
    if (edge.exitCode !== null) throw new Error('Isolated Edge exited before its debugging endpoint was ready.');
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/list`);
      if (response.ok) {
        const targets = await response.json();
        const target = targets.find((item) => item.type === 'page' && item.webSocketDebuggerUrl);
        if (target) {
          devtools = connectDevTools(target.webSocketDebuggerUrl.replace('localhost', '127.0.0.1'));
          await devtools.ready;
          await devtools.command('Runtime.enable');
          await devtools.command('Page.enable');
          return;
        }
      }
    } catch { /* Edge is still starting. */ }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('Isolated Edge debugging endpoint did not become ready.');
}

try {
  const health = await fetch(webOrigin, { signal: AbortSignal.timeout(5_000) });
  assert.equal(health.ok, true, 'local game page is unavailable');
  await startEdge();
  await devtools.command('Page.navigate', { url: webOrigin + '/' });
  await waitFor(
    "Boolean(document.querySelector('nav.game-mode-nav button[aria-label=\"硬件防线\"]:not(:disabled)'))",
    Boolean,
    'the game profile finishes loading',
  );
  await click('nav.game-mode-nav button[aria-controls="game-mode-overflow"]', 'open more game modes', '更多');
  await click('#game-mode-overflow button', 'open startup escape', '启动密室');
  await waitFor(
    "({ title: document.querySelector('#boot-title')?.textContent.trim(), stage: document.querySelector('.boot-puzzle-card h2')?.textContent.trim() })",
    (value) => value?.title?.includes('黑潮停电') && value.stage === '越过主板自检',
    'startup escape opens on its first checkpoint',
  );
  const wrongClicked = await evaluate("(() => { const button = document.querySelectorAll('.boot-options button')[1]; if (!button) return false; button.click(); return true; })()");
  assert.equal(wrongClicked, true, 'the first startup stage must offer a wrong-answer choice for the resume check');
  await waitForCheckpointCommandCount(1, 'the first diagnostic answer checkpoint is saved');
  const beforeRefresh = await evaluate("({ stage: document.querySelector('.boot-puzzle-card h2')?.textContent.trim(), mistakes: document.querySelector('.boot-attempts')?.textContent.trim(), feedback: document.querySelector('.boot-feedback strong')?.textContent.trim(), save: document.querySelector('.boot-save-status')?.textContent.trim() })");
  assert.equal(beforeRefresh.feedback, '路径不匹配');
  assert.match(beforeRefresh.mistakes, /误判 1/);
  checks.push('the active startup stage, one wrong answer, and its field feedback are saved');

  const oldTimeOrigin = await evaluate('performance.timeOrigin');
  await devtools.command('Page.reload', { ignoreCache: true });
  await waitFor('performance.timeOrigin', value => value !== oldTimeOrigin, 'new document after refresh');
  await waitFor(
    "Boolean(document.querySelector('nav.game-mode-nav button[aria-controls=\"game-mode-overflow\"]:not(:disabled)'))",
    Boolean,
    'the game shell reopens after refresh',
  );
  await click('nav.game-mode-nav button[aria-controls="game-mode-overflow"]', 'open more game modes after refresh');
  await click('#game-mode-overflow button', 'reopen startup escape after refresh', '启动密室');
  await waitFor(
    "({ status: document.querySelector('.boot-save-status')?.textContent.trim(), stage: document.querySelector('.boot-puzzle-card h2')?.textContent.trim(), mistakes: document.querySelector('.boot-attempts')?.textContent.trim(), feedback: document.querySelector('.boot-feedback strong')?.textContent.trim(), machine: document.querySelector('.boot-chain-card .lab-card-heading .lab-chip')?.textContent.trim() })",
    (value) => value?.status?.includes('战术状态已恢复') && value.stage === '越过主板自检' && value.mistakes?.includes('误判 1') && value.feedback === '路径不匹配' && value.machine === '主板自检失败',
    'the exact in-progress startup checkpoint is restored after refresh',
  );
  checks.push('refresh restores the same active stage, mistake count, diagnostic feedback, and simulated machine state');
  await click('.boot-options button', 'repair the DRAM checkpoint in the fixed route', '断电后检查内存插槽');
  await waitFor("document.querySelector('.boot-feedback')?.textContent.trim()", value => value?.includes('主板 POST 自检发生在操作系统之前'), 'fixed route repair succeeds');
  await click('nav.game-mode-nav button[aria-label="冒险世界"]', 'return to the adventure world', '冒险世界');
  await waitFor("Boolean(document.querySelector('#adventure-title'))", Boolean, 'adventure opens');
  await click('nav.game-mode-nav button[aria-controls="game-mode-overflow"]', 'open more game modes');
  await click('#game-mode-overflow button', 'open the free lab', '自由实验室');
  await waitFor("Boolean(document.querySelector('#free-lab-title'))", Boolean, 'free lab opens');
  checks.push('fixed startup repair remains in its own route snapshot when switching to Adventure and Free Lab');
  await click('.lab-ab-actions button', 'record the current shared computer as an unfinished lab experiment', '记录当前状态为 A');
  await waitFor(`(async () => {
    const db = await new Promise((resolve, reject) => { const request = indexedDB.open('pc-world'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
    return await new Promise((resolve, reject) => { const tx = db.transaction('player-progress', 'readonly'); const request = tx.objectStore('player-progress').get('local-player'); request.onsuccess = () => resolve(Boolean(request.result?.freeLabCheckpoint)); request.onerror = () => reject(request.error); });
  })()`, Boolean, 'the free lab checkpoint is saved before switching modes');
  await click('nav.game-mode-nav button[aria-label="冒险世界"]', 'return to the adventure world with an unfinished lab checkpoint', '冒险世界');
  await waitFor("Boolean(document.querySelector('.adventure-map-objective button.primary-button'))", Boolean, 'the adventure map is ready to change the shared computer');
  await click('.adventure-map-objective button.primary-button', 'deploy a CPU mission that changes the shared computer', '开始任务');
  const adventureWorld = await waitFor(`(async () => {
    const db = await new Promise((resolve, reject) => { const request = indexedDB.open('pc-world'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
    return await new Promise((resolve, reject) => { const tx = db.transaction('player-progress', 'readonly'); const request = tx.objectStore('player-progress').get('local-player'); request.onsuccess = () => resolve(request.result?.sharedComputer?.activeWorld ?? ''); request.onerror = () => reject(request.error); });
  })()`, (value) => value === 'cpu', 'the adventure world saves its newer shared machine state');
  assert.equal(adventureWorld, 'cpu');
  await click('nav.game-mode-nav button[aria-controls="game-mode-overflow"]', 'open more game modes after changing the shared computer');
  await click('#game-mode-overflow button', 'reopen the free lab after changing the shared computer', '自由实验室');
  const rebasedLab = await waitFor(
    "({ world: document.querySelector('#lab-world')?.value, status: document.querySelector('.lab-save-status')?.innerText ?? '' })",
    (value) => value?.world === 'cpu' && value.status.includes('整机状态已更新'),
    'the free lab keeps the newer CPU mission state instead of restoring its stale checkpoint',
  );
  assert.equal(rebasedLab.world, 'cpu');
  const staleLabCheckpointCleared = await waitFor(`(async () => {
    const db = await new Promise((resolve, reject) => { const request = indexedDB.open('pc-world'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
    return await new Promise((resolve, reject) => { const tx = db.transaction('player-progress', 'readonly'); const request = tx.objectStore('player-progress').get('local-player'); request.onsuccess = () => resolve(request.result?.freeLabCheckpoint === null); request.onerror = () => reject(request.error); });
  })()`, Boolean, 'the stale free lab checkpoint is cleared after preserving the shared machine');
  assert.equal(staleLabCheckpointCleared, true);
  checks.push('a stale lab checkpoint cannot overwrite a newer adventure machine state; it is cleared with an in-game notice');

  await click('.lab-workload-list button', 'change the shared machine workload from the free lab', '4K 创作');
  const labWorkload = await waitFor(`(async () => {
    const db = await new Promise((resolve, reject) => { const request = indexedDB.open('pc-world'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
    return await new Promise((resolve, reject) => { const tx = db.transaction('player-progress', 'readonly'); const request = tx.objectStore('player-progress').get('local-player'); request.onsuccess = () => resolve(request.result?.sharedComputer?.workloadId ?? ''); request.onerror = () => reject(request.error); });
  })()`, (value) => value === 'creator-4k', 'the free lab saves the new shared workload');
  assert.equal(labWorkload, 'creator-4k');
  await click('nav.game-mode-nav button[aria-label="冒险世界"]', 'return to adventure with an older campaign checkpoint', '冒险世界');
  await waitFor(
    "document.querySelector('.adventure-save-status')?.textContent.trim()",
    (value) => value?.includes('旧战役断点已清除'),
    'the adventure world rejects its stale checkpoint after the free lab changes the machine',
  );
  const adventureCheckpointCleared = await evaluate(`(async () => {
    const db = await new Promise((resolve, reject) => { const request = indexedDB.open('pc-world'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
    return await new Promise((resolve, reject) => { const tx = db.transaction('player-progress', 'readonly'); const request = tx.objectStore('player-progress').get('local-player'); request.onsuccess = () => resolve({ workload: request.result?.sharedComputer?.workloadId, checkpoint: request.result?.adventureCheckpoint }); request.onerror = () => reject(request.error); });
  })()`);
  assert.equal(adventureCheckpointCleared.workload, 'creator-4k');
  assert.equal(adventureCheckpointCleared.checkpoint, null);
  checks.push('a stale adventure checkpoint is cleared after the lab changes the shared workload, while the newer 4K machine state remains authoritative');

  await click('nav.game-mode-nav button[aria-controls="game-mode-overflow"]', 'open more game modes to restore startup route');
  await click('#game-mode-overflow button', 'reopen the fixed startup route after a campaign change', '启动密室');
  await waitFor("document.querySelector('.boot-save-status')?.textContent.trim()", value => value?.includes('战术状态已恢复'), 'fixed startup checkpoint survives an independent campaign change');
  checks.push('fixed startup checkpoint remains resumable after the campaign computer changes');
  console.log(JSON.stringify({ status: 'passed', checks }, null, 2));
} catch (error) {
  testError = error;
} finally {
  if (devtools?.socket.readyState === WebSocket.OPEN) devtools.socket.close();
  if (edge?.pid && process.platform === 'win32') {
    await new Promise((resolve) => {
      const killer = spawn('taskkill.exe', ['/PID', String(edge.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
      const timeout = setTimeout(resolve, 5_000);
      killer.once('close', () => { clearTimeout(timeout); resolve(); });
      killer.once('error', () => { clearTimeout(timeout); resolve(); });
    });
  }
  if (edge && edge.exitCode === null) {
    edge.kill();
    await Promise.race([
      new Promise((resolve) => edge.once('close', resolve)),
      new Promise((resolve) => setTimeout(resolve, 3_000)),
    ]);
  }
  if (profile) {
    const tempRoot = path.resolve(os.tmpdir());
    if (!profile.startsWith(tempRoot + path.sep)) cleanupError = new Error('Refusing to remove Edge profile outside the temp directory.');
    else {
      for (let attempt = 0; attempt < 5; attempt += 1) {
        try {
          await rm(profile, { recursive: true, force: true });
          break;
        } catch (error) {
          if (attempt === 4) cleanupError = error;
          else await new Promise((resolve) => setTimeout(resolve, 150 * (attempt + 1)));
        }
      }
    }
  }
}
if (testError) throw testError;
if (cleanupError) throw cleanupError;
