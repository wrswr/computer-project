import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import WebSocket from 'ws';

const edgePath = [process.env['ProgramFiles(x86)'], process.env.ProgramFiles].filter(Boolean)
  .map((root) => path.join(root, 'Microsoft', 'Edge', 'Application', 'msedge.exe')).find(existsSync);
assert.ok(edgePath, 'Microsoft Edge is required');
const listener = createServer();
await new Promise((resolve) => listener.listen(0, '127.0.0.1', resolve));
const port = listener.address().port;
await new Promise((resolve) => listener.close(resolve));
const profile = await mkdtemp(path.join(os.tmpdir(), 'pcw-study-observer-'));
const edge = spawn(edgePath, ['--headless=new', '--no-first-run', '--disable-extensions',
  '--disable-background-mode', '--remote-debugging-port=' + port, '--user-data-dir=' + profile, 'about:blank'],
{ windowsHide: true, stdio: 'ignore' });
let socket;
let nextId = 0;
const pending = new Map();
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
try {
  let target;
  for (let attempt = 0; attempt < 200 && !target; attempt += 1) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(500) });
      target = (await response.json()).find((entry) => entry.type === 'page');
    } catch { /* Edge is starting. */ }
    if (!target) await sleep(50);
  }
  assert.ok(target?.webSocketDebuggerUrl, 'Edge debugging endpoint unavailable');
  socket = new WebSocket(target.webSocketDebuggerUrl.replace('localhost', '127.0.0.1'));
  await new Promise((resolve, reject) => { socket.once('open', resolve); socket.once('error', reject); });
  socket.on('message', (raw) => {
    const message = JSON.parse(raw.toString());
    const request = pending.get(message.id);
    if (!request) return;
    pending.delete(message.id);
    if (message.error) request.reject(new Error(message.error.message));
    else request.resolve(message.result);
  });
  const command = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++nextId;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(method + ' timed out')); }, 10000);
    pending.set(id, { resolve: (value) => { clearTimeout(timer); resolve(value); }, reject: (error) => { clearTimeout(timer); reject(error); } });
    socket.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async (expression) => {
    const response = await command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
    if (response.exceptionDetails) throw new Error(response.exceptionDetails.exception?.description ?? response.exceptionDetails.text);
    return response.result.value;
  };
  await command('Page.enable');
  await command('Page.navigate', { url: pathToFileURL(path.resolve('tools/playtest-observer.html')).href });
  let loaded = false;
  for (let attempt = 0; attempt < 100 && !loaded; attempt += 1) {
    try { loaded = await evaluate("Boolean(globalThis.PCWorldStudy && document.getElementById('start')?.onclick !== undefined && document.readyState === 'complete')"); }
    catch { /* Navigation is in progress. */ }
    if (!loaded) await sleep(50);
  }
  assert.ok(loaded, 'offline observer did not load');
  const result = await evaluate(`(() => {
    const click = (selector) => document.querySelector(selector).click();
    const set = (id, value) => { const element = document.getElementById(id); element.value = value; element.dispatchEvent(new Event('change')); };
    click('#start');
    const rejectedWithoutConsent = document.getElementById('status').textContent.includes('同意');
    click('#generate');
    document.getElementById('consent').checked = true;
    document.getElementById('consent').dispatchEvent(new Event('change'));
    click('#start');
    const rejectedWithoutPretest = document.getElementById('status').textContent.includes('前测');
    document.querySelector('#pre-assessment .rubric input').checked = true;
    document.getElementById('pre-confirmed').checked = true;
    click('#start');
    click('[data-event="valid_action"]');
    click('[data-event="failure"]');
    click('[data-event="retry"]');
    click('#undo');
    click('[data-event="retry"]');
    set('explanation', 'true'); click('#record-explanation');
    set('independent', 'true'); set('intent', 'yes'); click('#finish');
    const rejectedWithoutPosttest = document.getElementById('status').textContent.includes('后测');
    document.querySelectorAll('#post-assessment .rubric input')[2].checked = true;
    document.getElementById('post-confirmed').checked = true; click('#finish');
    return { rejectedWithoutConsent, rejectedWithoutPretest, rejectedWithoutPosttest, session: finished, exportEnabled: !document.getElementById('export').disabled };
  })()`);
  assert.ok(result.rejectedWithoutConsent && result.rejectedWithoutPretest && result.rejectedWithoutPosttest && result.exportEnabled);
  assert.equal(result.session.schemaVersion, 2);
  assert.deepEqual(result.session.preAssessment, [true, false, false, false]);
  assert.deepEqual(result.session.postAssessment, [false, false, true, false]);
  assert.equal(result.session.taskId, 'PC-155');
  assert.deepEqual(result.session.events.map((event) => event.type), ['valid_action', 'failure', 'retry', 'explanation']);
  assert.equal(result.session.explanationCorrect, true);
  const reset = await evaluate(`(() => {
    window.confirm = () => true;
    document.getElementById('reset').click();
    const phase = document.getElementById('phase'); phase.value = 'followup'; phase.dispatchEvent(new Event('change'));
    return { cleared: document.getElementById('code').value === '', exportDisabled: document.getElementById('export').disabled,
      followupHidesPretest: document.getElementById('pre-assessment').hidden, clearedRubric: !document.querySelector('#pre-assessment .rubric input').checked };
  })()`);
  assert.ok(reset.cleared && reset.exportDisabled && reset.followupHidesPretest && reset.clearedRubric);
  const followup = await evaluate(`(() => {
    const click = (selector) => document.querySelector(selector).click();
    const set = (id, value) => { const element = document.getElementById(id); element.value = value; element.dispatchEvent(new Event('change')); };
    document.getElementById('code').value = 'A1B2C3D4';
    document.getElementById('consent').checked = true;
    document.getElementById('consent').dispatchEvent(new Event('change'));
    click('#start'); click('[data-event="valid_action"]');
    set('independent', 'true'); set('intent', 'yes');
    document.getElementById('post-confirmed').checked = true; click('#finish');
    return finished;
  })()`);
  assert.equal(followup.taskId, 'PC-156');
  assert.equal(followup.preAssessment, null);
  assert.deepEqual(followup.postAssessment, [false, false, false, false]);
  console.log('Offline playtest observer browser flow passed with synthetic input.');
} finally {
  socket?.close();
  edge.kill();
  for (let attempt = 0; attempt < 100 && edge.exitCode === null; attempt += 1) await sleep(50);
  await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 });
}
