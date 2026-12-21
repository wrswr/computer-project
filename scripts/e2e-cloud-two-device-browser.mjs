import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer as tcpServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';
import { createServer } from 'vite';
import { createClinicCloudFixture, createMixedClinicHistory } from './fixtures/clinic-cloud-reports.mjs';
import { CLOUD_SAVE_MAX_BYTES } from '../apps/api/cloud-save-limits.mjs';

const api = process.env.PCWORLD_BROWSER_TEST_API;
assert.match(api ?? '', /^http:\/\/127\.0\.0\.1:\d+$/, 'Use the isolated Compose runner with a loopback API');
const edge = [process.env['ProgramFiles(x86)'], process.env.ProgramFiles].filter(Boolean)
  .map(p => path.join(p, 'Microsoft', 'Edge', 'Application', 'msedge.exe')).find(existsSync);
assert.ok(edge, 'Microsoft Edge is required');
const email = 'pcw-two-device-' + randomUUID() + '@example.test';
const password = 'cloud-two-device-test-password';
const devices = [];
const checks = [];
let cookie = '', vite, origin;

async function request(route, method, body, session = '') {
  const response = await fetch(api + route, { method, headers: {
    'content-type': 'application/json', ...(session ? { cookie: session, 'x-pcw-account-context': userId } : {}),
  }, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(10000) });
  const data = await response.json().catch(() => null);
  return { status: response.status, data, headers: response.headers };
}
function sessionFrom(response) {
  const values = response.headers.getSetCookie?.() ?? [response.headers.get('set-cookie') ?? ''];
  const match = values.join(';').match(/(?:^|;\s*)pcw_session=([^;]+)/);
  assert.ok(match, 'session cookie missing');
  return 'pcw_session=' + match[1];
}
async function port() {
  const s = tcpServer();
  await new Promise((resolve, reject) => s.once('error', reject).listen(0, '127.0.0.1', resolve));
  const p = s.address().port;
  await new Promise(resolve => s.close(resolve));
  return p;
}
async function wait(fn, label, timeout = 30000) {
  const end = Date.now() + timeout;
  let last;
  while (Date.now() < end) {
    last = await fn();
    if (last) return last;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw Error('Timed out: ' + label);
}
async function startDevice(session) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'pcw-cloud-device-'));
  const p = await port();
  const child = spawn(edge, ['--headless=new', '--edge-skip-compat-layer-relaunch', '--disable-gpu', '--no-first-run', '--disable-extensions',
    '--remote-debugging-port=' + p, '--user-data-dir=' + dir, 'about:blank'], { windowsHide: true, stdio: 'ignore' });
  const device = { dir, child };
  devices.push(device);
  const target = await wait(async () => {
    if (child.exitCode !== null) throw Error('Edge exited');
    try {
      const tabs = await fetch('http://127.0.0.1:' + p + '/json/list').then(r => r.json());
      return tabs.find(t => t.type === 'page' && t.webSocketDebuggerUrl);
    } catch { return null; }
  }, 'Edge endpoint');
  const socket = new WebSocket(target.webSocketDebuggerUrl.replace('localhost', '127.0.0.1'));
  device.socket = socket;
  await new Promise((resolve, reject) => socket.once('open', resolve).once('error', reject));
  let id = 0;
  const pending = new Map();
  socket.on('message', raw => {
    const msg = JSON.parse(raw.toString()), entry = pending.get(msg.id);
    if (!entry) return;
    pending.delete(msg.id);
    if (msg.error) entry.reject(Error(msg.error.message)); else entry.resolve(msg.result);
  });
  device.command = (method, params = {}) => new Promise((resolve, reject) => {
    const key = ++id;
    const timer = setTimeout(() => { pending.delete(key); reject(Error(method + ' timed out')); }, 15000);
    pending.set(key, { resolve: v => { clearTimeout(timer); resolve(v); }, reject: e => { clearTimeout(timer); reject(e); } });
    socket.send(JSON.stringify({ id: key, method, params }));
  });
  device.eval = async expression => {
    const result = await device.command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw Error(result.exceptionDetails.text);
    return result.result?.value;
  };
  await device.command('Network.enable');
  await device.command('Page.enable');
  const cookieParams = { name: 'pcw_session', value: session.slice('pcw_session='.length), url: origin, path: '/', httpOnly: true, sameSite: 'Lax' };
  let cookieResult;
  try { cookieResult = await device.command('Network.setCookie', cookieParams); }
  catch (error) {
    if (!String(error.message).includes('timed out') || socket.readyState !== WebSocket.OPEN) throw error;
    cookieResult = await device.command('Network.setCookie', cookieParams);
  }
  assert.ok(cookieResult.success);
  await device.command('Page.navigate', { url: origin + '/scripts/e2e-cloud-save-panel.html' });
  try {
    await wait(() => device.eval("document.querySelector('#cloud-panel-harness')?.dataset.status === 'ready'"), 'profile ready', 90_000);
  } catch (error) {
    const state = await device.eval("({url:location.href, ready:document.readyState, status:document.querySelector('#cloud-panel-harness')?.dataset.status ?? null, text:document.body?.innerText.slice(0,300)})").catch(() => null);
    throw Error(`${error.message}; browser state: ${JSON.stringify(state)}`);
  }
  return device;
}
async function closeDevice(device) {
  if (device.closed) return;
  device.socket?.close();
  if (device.child.exitCode === null) {
    device.child.kill();
    await Promise.race([
      new Promise(resolve => device.child.once('close', resolve)),
      new Promise(resolve => setTimeout(resolve, 3000)),
    ]);
  }
  const root = path.resolve(os.tmpdir()) + path.sep;
  assert.ok(path.resolve(device.dir).startsWith(root + 'pcw-cloud-device-'));
  await rm(device.dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 });
  device.closed = true;
}
async function state(device, text) {
  try {
    return await wait(() => device.eval("document.querySelector('.account-sync-state')?.textContent.trim() === " + JSON.stringify(text)), text);
  } catch (error) {
    const snapshot = await device.eval("({state:document.querySelector('.account-sync-state')?.textContent.trim(), notice:document.querySelector('.account-conflict-card')?.innerText, text:document.body.innerText.slice(0,1000)})");
    throw Error(error.message + '; device state: ' + JSON.stringify(snapshot));
  }
}
async function click(device, text) {
  await wait(() => device.eval("(() => { const b=[...document.querySelectorAll('button')].find(b=>b.textContent.includes(" + JSON.stringify(text) + ") && !b.disabled); if(!b)return false;b.click();return true;})()"), text);
}
async function cloud() {
  const res = await fetch(api + '/api/cloud-save', { headers: { cookie, 'x-pcw-account-context': userId }, signal: AbortSignal.timeout(10000) });
  assert.equal(res.status, 200);
  const { save } = await res.json();
  return { revision: save.revision, progress: save.payload_json ?? save.payloadJson };
}
let userId;
try {
  const reg = await request('/api/auth/register', 'POST', { email, password, nickname: '双端验收' });
  assert.equal(reg.status, 201);
  cookie = sessionFrom(reg);
  userId = reg.data.user.id;
  const login = await request('/api/auth/login', 'POST', { email, password });
  assert.equal(login.status, 200);
  const secondCookie = sessionFrom(login);
  vite = await createServer({ server: { host: '127.0.0.1', port: 0, strictPort: true }, appType: 'mpa' });
  await vite.listen();
  origin = vite.resolvedUrls.local[0].replace(/\/$/, '');
  if (process.argv.includes('--future-version')) {
    const response = await fetch(api + '/api/cloud-save', {
      method: 'PUT', headers: { cookie, 'x-pcw-account-context': userId, 'content-type': 'application/json' },
      body: JSON.stringify({ schemaVersion: 27, contentVersion: 'pc-world-content-v1',
        simulationVersion: 'pc-world-simulation-v2', revision: 0, payload: { schemaVersion: 27, marker: 'future' } }),
    });
    assert.equal(response.status, 200);
    const device = await startDevice(cookie);
    await state(device, '版本不兼容');
    assert.ok(await device.eval("[...document.querySelectorAll('button')].some(b=>b.textContent.includes('下载本机备份'))"));
    await device.eval("window.__pcwAddLocalWorld('cpu'); true");
    await wait(() => device.eval("window.__pcwReadLocalProgress().then(p=>p.completedWorldMissionIds.includes('cpu'))"), 'local save remains available');
    await new Promise(resolve => setTimeout(resolve, 2000));
    const saved = await cloud();
    assert.equal(saved.revision, 1);
    assert.equal(saved.progress.schemaVersion, 27);
    assert.equal(saved.progress.marker, 'future');
    await state(device, '版本不兼容');
    checks.push('Future cloud schema pauses sync, keeps local progress and offers a local backup without overwriting cloud.');
    console.log(JSON.stringify({ status: 'passed', checks }, null, 2));
  } else if (process.argv.includes('--clinic-reports')) {
  const { reports, normalized, progress } = await createClinicCloudFixture();
  assert.equal(reports.length, progress.completedCaseIds.length);
  assert.deepEqual(normalized, reports);
  const a = await startDevice(cookie);
  await state(a, '待选择');
  await a.eval('window.__pcwSetClinicReports(' + JSON.stringify(reports) + '); true');
  await wait(() => a.eval(`window.__pcwReadLocalProgress().then(p=>p.clinicCaseRecords.length === ${reports.length})`), 'A stores all clinic reports');
  await click(a, '上传本机进度');
  await state(a, '已同步');
  const saved = await cloud();
  assert.equal(saved.revision, 1);
  assert.deepEqual(saved.progress.clinicCaseRecords, reports, 'cloud preserves every case report');
  const payloadBytes = Buffer.byteLength(JSON.stringify(saved.progress), 'utf8');
  assert.ok(payloadBytes < CLOUD_SAVE_MAX_BYTES, 'complete clinic history fits the cloud limit');
  const b = await startDevice(secondCookie);
  await state(b, '待选择');
  await click(b, '恢复云端到本机');
  await state(b, '已同步');
  await wait(() => b.eval(`window.__pcwReadLocalProgress().then(p=>p.clinicCaseRecords.length === ${reports.length})`), 'B restores all reports');
  const restored = await b.eval('window.__pcwReadLocalProgress().then(p=>p.clinicCaseRecords)');
  assert.deepEqual(restored, reports, 'all case IDs, content versions, causes, readings, metrics and scores survive cloud restore');
  await b.command('Page.reload', { ignoreCache: true });
  await wait(() => b.eval("document.querySelector('#cloud-panel-harness')?.dataset.status === 'ready'"), 'B reloads its restored progress');
  assert.deepEqual(await b.eval('window.__pcwReadLocalProgress().then(p=>p.clinicCaseRecords)'), reports, 'all reports survive a fresh browser document');
  checks.push(`${reports.length} generated game reports survive account upload, PostgreSQL JSONB, second-profile restore and reload with exact per-case equality.`);
  const { progress: mixed, normalizedBootRuns } = await createMixedClinicHistory(progress, reports);
  assert.equal(normalizedBootRuns.length, 15);
  const mixedBytes = Buffer.byteLength(JSON.stringify(mixed), 'utf8');
  assert.ok(mixedBytes > 500000 && mixedBytes < CLOUD_SAVE_MAX_BYTES, 'mixed history exceeds the former limit');
  await a.eval('window.__pcwSetMixedHistory(' + JSON.stringify(mixed) + '); true');
  await wait(async () => { const value = await cloud(); return value.revision === 2 && value.progress.bootEscapeRuns.length === 15; }, 'mixed history uploads');
  await closeDevice(b);
  const c = await startDevice(secondCookie);
  await state(c, '待选择');
  await click(c, '恢复云端到本机');
  await state(c, '已同步');
  const mixedRestored = await wait(() => c.eval('window.__pcwReadLocalProgress().then(p=>p.bootEscapeRuns.length === 15 ? ({clinicCaseRecords:p.clinicCaseRecords,bootEscapeRuns:p.bootEscapeRuns}) : null)'), 'mixed history restores');
  assert.deepEqual(mixedRestored.clinicCaseRecords, mixed.clinicCaseRecords, '100 clinic reports survive mixed restore');
  assert.deepEqual(mixedRestored.bootEscapeRuns, normalizedBootRuns, '15 boot snapshots survive mixed restore');
  const backupPath = path.join(c.dir, 'mixed-backup.json');
  const damagedPath = path.join(c.dir, 'damaged-backup.json');
  await writeFile(backupPath, JSON.stringify(mixed, null, 2));
  await writeFile(damagedPath, JSON.stringify({ ...mixed, freeLabCheckpoint: { stateFingerprint: 'damaged-file-fixture' } }));
  const { root: documentRoot } = await c.command('DOM.getDocument');
  const { nodeId } = await c.command('DOM.querySelector', { nodeId: documentRoot.nodeId, selector: 'input[type=file]' });
  assert.ok(nodeId, 'backup input must be available');
  await c.command('DOM.setFileInputFiles', { nodeId, files: [damagedPath] });
  await wait(() => c.eval("document.body.innerText.includes('备份中的自由实验断点无法验证')"), 'damaged backup is rejected');
  assert.equal(await c.eval('window.__pcwReadLocalProgress().then(p=>p.clinicCaseRecords.length)'), 100);
  await c.command('DOM.setFileInputFiles', { nodeId, files: [backupPath] });
  await wait(() => c.eval("document.body.innerText.includes('本机存档已从备份恢复')"), 'large formatted backup imports');
  await wait(() => c.eval('window.__pcwReadLocalProgress().then(p=>p.clinicCaseRecords.length === 100)'), 'large backup persists');
  assert.equal((await cloud()).revision, 2, 'local backup import must not overwrite cloud');
  checks.push('A formatted backup above 500 KB imports locally; a damaged nested checkpoint is rejected without changing the local or cloud copy.');
  await a.eval('window.__pcwSetOversize(true); true');
  await state(a, '存档过大');
  assert.ok(await a.eval("[...document.querySelectorAll('button')].some(b=>b.textContent.includes('下载本机备份'))"));
  await new Promise(resolve => setTimeout(resolve, 1600));
  assert.equal((await cloud()).revision, 2, 'oversized upload must not overwrite the cloud');
  await a.eval('window.__pcwSetOversize(false); true');
  await wait(() => a.eval("document.querySelector('#cloud-panel-harness')?.dataset.oversize === 'false'"), 'test overflow is removed');
  await click(a, '重试上传');
  await state(a, '已同步');
  assert.equal((await cloud()).revision, 3, 'explicit retry resumes sync after removing the test overflow');
  const tooLarge = { schemaVersion: mixed.schemaVersion, padding: '' };
  tooLarge.padding = 'x'.repeat(CLOUD_SAVE_MAX_BYTES + 1 - Buffer.byteLength(JSON.stringify(tooLarge), 'utf8'));
  const rejected = await request('/api/cloud-save', 'PUT', { schemaVersion: mixed.schemaVersion,
    contentVersion: 'pc-world-content-v1', simulationVersion: 'pc-world-simulation-v2', revision: 3, payload: tooLarge }, cookie);
  assert.equal(rejected.status, 413);
  assert.equal(rejected.data.error, 'cloud_save_too_large');
  assert.equal((await cloud()).revision, 3, 'oversize rejection preserves the revision');
  checks.push('100 clinic reports and 15 boot snapshots exceed the old limit and restore exactly; oversized writes pause sync, preserve cloud, offer backup and allow explicit retry.');
  console.log(JSON.stringify({ status: 'passed', caseCount: reports.length, payloadBytes, mixedBytes, checks }, null, 2));
  } else {
  const a = await startDevice(cookie);
  await state(a, '待选择');
  await a.eval("window.__pcwAddLocalWorld('cpu'); true");
  await click(a, '上传本机进度');
  await state(a, '已同步');
  assert.equal((await cloud()).revision, 1);
  const b = await startDevice(secondCookie);
  await state(b, '待选择');
  await click(b, '恢复云端到本机');
  await state(b, '已同步');
  await wait(() => b.eval("window.__pcwReadLocalProgress().then(p=>p.completedWorldMissionIds.includes('cpu'))"), 'device B restored A');
  checks.push('Two independent Edge profiles and sessions share revision 1.');
  await b.command('Network.setBlockedURLs', { urls: [origin + '/api/*'] });
  await b.eval("window.__pcwAddLocalWorld('gpu'); true");
  await wait(() => b.eval("window.__pcwReadLocalProgress().then(p=>p.completedWorldMissionIds.includes('gpu'))"), 'B offline save');
  await a.eval("window.__pcwAddLocalWorld('memory'); true");
  await wait(async () => { const s = await cloud(); return s.revision >= 2 && s.progress.completedWorldMissionIds.includes('memory'); }, 'A uploads revision 2');
  await b.command('Network.setBlockedURLs', { urls: [] });
  await click(b, '立即同步本机进度').catch(() => undefined);
  await state(b, '版本冲突');
  const cards = await b.eval("[...document.querySelectorAll('.account-conflict-card .account-save-summary')].map(x=>x.innerText)");
  assert.equal(cards.length, 2);
  await click(b, '采用云端副本');
  await state(b, '已同步');
  const restored = await wait(() => b.eval("window.__pcwReadLocalProgress().then(p=>p.completedWorldMissionIds.includes('memory') && !p.completedWorldMissionIds.includes('gpu'))"), 'B restores cloud');
  assert.ok(restored);
  const final = await cloud();
  assert.ok(final.progress.completedWorldMissionIds.includes('memory'));
  assert.ok(!final.progress.completedWorldMissionIds.includes('gpu'));
  checks.push('B offline progress conflicts with A revision, both copies shown, explicit cloud selection restores B without overwriting A.');
  await b.command('Network.setBlockedURLs', { urls: [origin + '/api/*'] });
  await b.eval("window.__pcwAddLocalWorld('gpu'); true");
  await wait(() => b.eval("window.__pcwReadLocalProgress().then(p=>p.completedWorldMissionIds.includes('gpu'))"), 'B second offline save');
  await a.eval("window.__pcwAddLocalWorld('storage'); true");
  await wait(async () => { const s = await cloud(); return s.revision === 3 && s.progress.completedWorldMissionIds.includes('storage'); }, 'A uploads revision 3');
  await b.eval(`(() => {
    const original = window.fetch.bind(window);
    let conflict = false;
    window.fetch = async (...args) => {
      const [url, init] = args;
      if (url === '/api/cloud-save' && (!init?.method || init.method === 'GET') && conflict) {
        conflict = false;
        await new Promise(resolve => { window.__pcwReleaseConflictRefresh = resolve; });
      }
      const response = await original(...args);
      if (url === '/api/cloud-save' && init?.method === 'PUT' && response.status === 409) conflict = true;
      return response;
    };
    return true;
  })()`);
  await b.command('Network.setBlockedURLs', { urls: [] });
  await state(b, '版本冲突');
  await wait(() => b.eval('Boolean(window.__pcwReleaseConflictRefresh)'), 'conflict refresh is held');
  assert.equal(await b.eval("[...document.querySelectorAll('.account-conflict-actions button, .account-conflict-refresh')].every(b=>b.disabled)"), true,
    'conflict choices are disabled while the latest cloud copy is being refreshed');
  await b.eval('window.__pcwReleaseConflictRefresh(); true');
  await click(b, '采用本机副本');
  await state(b, '已同步');
  const overwritten = await cloud();
  assert.equal(overwritten.revision, 4);
  assert.ok(overwritten.progress.completedWorldMissionIds.includes('gpu'));
  assert.ok(overwritten.progress.completedWorldMissionIds.includes('memory'));
  assert.ok(!overwritten.progress.completedWorldMissionIds.includes('storage'));
  checks.push('A held conflict refresh disables choices until the latest copy is ready; B can then explicitly keep its local copy at revision 4.');
  const damaged = { ...overwritten.progress, freeLabCheckpoint: { stateFingerprint: 'damaged-cloud-fixture' } };
  const damagedWrite = await request('/api/cloud-save', 'PUT', { schemaVersion: 26,
    contentVersion: 'pc-world-content-v1', simulationVersion: 'pc-world-simulation-v2', revision: 4, payload: damaged }, cookie);
  assert.equal(damagedWrite.status, 200);
  await b.command('Page.reload', { ignoreCache: true });
  await state(b, '存档需要检查');
  assert.ok(await b.eval("[...document.querySelectorAll('button')].some(b=>b.textContent.includes('下载云端原始备份'))"));
  const downloaded = await b.eval(`(async () => {
    let href; const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () { href = this.href; };
    try {
      [...document.querySelectorAll('button')].find(b=>b.textContent.includes('下载云端原始备份')).click();
      return await (await fetch(href)).json();
    } finally { HTMLAnchorElement.prototype.click = click; }
  })()`);
  assert.deepEqual(downloaded, damaged, 'the downloaded cloud backup must contain the unmodified payload');
  await b.eval("window.__pcwAddLocalWorld('display'); true");
  await wait(() => b.eval("window.__pcwReadLocalProgress().then(p=>p.completedWorldMissionIds.includes('display'))"), 'local progress continues with damaged cloud');
  await new Promise(resolve => setTimeout(resolve, 1800));
  const preserved = await cloud();
  assert.equal(preserved.revision, 5, 'damaged cloud must not be automatically overwritten');
  assert.deepEqual(preserved.progress, damaged, 'the raw damaged cloud remains intact');
  checks.push('A damaged nested cloud checkpoint pauses sync while local play continues and offers the original cloud backup.');
  console.log(JSON.stringify({ status: 'passed', revision: final.revision, checks }, null, 2));
  }
} finally {
  if (cookie) {
    const deleted = await request('/api/account', 'DELETE', { password }, cookie);
    assert.equal(deleted.status, 204, 'temporary account cleanup failed');
  }
  for (const d of devices) await closeDevice(d);
  await vite?.close();
}
