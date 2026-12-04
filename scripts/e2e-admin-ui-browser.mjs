import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer as createTcpServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';

const ownerToken = process.env.PCW_TEST_ADMIN_TOKEN;
if (!ownerToken || ownerToken.length < 32) throw new Error('Set PCW_TEST_ADMIN_TOKEN to the local owner credential.');
const origin = (process.env.PCW_TEST_WEB_URL ?? 'http://127.0.0.1:5174').replace(/\/$/, '');
const edgeCandidates = [
  process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
  process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
].filter(Boolean);
const edgePath = edgeCandidates.find(existsSync);
if (!edgePath) throw new Error('Microsoft Edge is required for this isolated admin UI verification.');

async function reserveLoopbackPort() {
  const listener = createTcpServer();
  await new Promise((resolve, reject) => {
    listener.once('error', reject);
    listener.listen(0, '127.0.0.1', resolve);
  });
  const address = listener.address();
  if (!address || typeof address === 'string') throw new Error('Could not allocate the Edge debug port.');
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

async function waitFor(command, expression, predicate, label, timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs;
  let value;
  while (Date.now() < deadline) {
    const evaluation = await command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (evaluation.exceptionDetails) throw new Error(label + ': ' + evaluation.exceptionDetails.text);
    value = evaluation.result?.value;
    if (predicate(value)) return value;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(label + ' timed out; last state: ' + JSON.stringify(value));
}

async function evaluate(command, expression, label) {
  const result = await command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
  if (result.exceptionDetails) throw new Error(label + ': ' + result.exceptionDetails.text);
  return result.result?.value;
}

async function setInput(command, selector, value, label) {
  const expression = `(() => {
    const input = document.querySelector(${JSON.stringify(selector)});
    if (!input) return false;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(input, ${JSON.stringify(value)});
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return input.value === ${JSON.stringify(value)};
  })()`;
  if (await evaluate(command, expression, label) !== true) throw new Error(label + ' input was unavailable.');
}

async function clickTab(command, label) {
  const expression = `(() => {
    const button = [...document.querySelectorAll('.ops-tabs button')].find((item) => item.textContent.trim() === ${JSON.stringify(label)});
    if (!button) return false;
    button.click();
    return true;
  })()`;
  if (await evaluate(command, expression, 'open ' + label) !== true) throw new Error('The ' + label + ' tab was unavailable.');
}

const tempRoot = path.resolve(os.tmpdir());
const userDataDirectory = await mkdtemp(path.join(tempRoot, 'pcworld-admin-ui-'));
if (!userDataDirectory.startsWith(tempRoot + path.sep)) throw new Error('Refusing to use an Edge profile outside the system temp directory.');
let browserProcess;
let devtools;
const checks = [];

try {
  const health = await fetch(origin + '/api/health', { signal: AbortSignal.timeout(8_000) });
  if (!health.ok) throw new Error('The local web/API health endpoint returned ' + health.status + '.');
  const port = await reserveLoopbackPort();
  browserProcess = spawn(edgePath, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--disable-extensions', '--disable-background-mode',
    '--remote-debugging-port=' + port,
    '--user-data-dir=' + userDataDirectory,
    'about:blank',
  ], { windowsHide: true, stdio: 'ignore' });
  let debugReady = false;
  for (let attempt = 0; attempt < 200; attempt += 1) {
    if (browserProcess.exitCode !== null) throw new Error('Isolated Edge exited before its debug endpoint was ready.');
    try {
      const response = await fetch('http://127.0.0.1:' + port + '/json/version');
      if (response.ok) { debugReady = true; break; }
    } catch { /* Edge may need a moment to bind to the loopback port. */ }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  if (!debugReady) throw new Error('Isolated Edge debug endpoint did not become ready.');
  const targets = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
  const page = targets.find((target) => target.type === 'page' && target.webSocketDebuggerUrl);
  if (!page) throw new Error('Isolated Edge page target is unavailable.');
  devtools = connectDevTools(page.webSocketDebuggerUrl.replace('localhost', '127.0.0.1'));
  await devtools.ready;
  const command = devtools.command;
  await command('Runtime.enable');
  await command('Page.enable');
  await command('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });

  await command('Page.navigate', { url: origin + '/admin/operations' });
  await waitFor(command, "Boolean(document.querySelector('#ops-token'))", Boolean, 'operations sign-in page');
  await setInput(command, '#ops-token', ownerToken, 'operations token');
  if (await evaluate(command, "(() => { const form = document.querySelector('.ops-connect-form'); if (!form) return false; form.requestSubmit(); return true; })()", 'submit operations sign-in') !== true) {
    throw new Error('The operations sign-in form was unavailable.');
  }
  const operationsRole = await waitFor(command,
    "document.querySelector('.ops-role-pill')?.textContent.trim()",
    (value) => value?.includes('应急管理员'), 'owner operations workspace');
  if (!operationsRole.includes('应急管理员')) throw new Error('The operations workspace did not show the owner role.');
  checks.push('owner can sign into the operations workspace');

  await clickTab(command, '赛季');
  await waitFor(command, "Boolean(document.querySelector('.ops-season-list'))", Boolean, 'season view');
  checks.push('season list opens without changing season state');
  await clickTab(command, '近期比赛');
  await waitFor(command, "Boolean(document.querySelector('.ops-table'))", Boolean, 'recent match view');
  checks.push('recent match table opens');
  await clickTab(command, '操作审计');
  await waitFor(command, "Boolean(document.querySelector('.ops-audit-list'))", Boolean, 'operations audit view');
  checks.push('append-only operations audit view opens');
  await clickTab(command, '管理凭证');
  await waitFor(command, "Boolean(document.querySelector('.ops-credential-list'))", Boolean, 'admin credentials view');
  checks.push('scoped credential metadata view opens');
  await clickTab(command, '账号审计');
  await waitFor(command, "Boolean(document.querySelector('#ops-account-query'))", Boolean, 'account audit view');
  const searchText = 'pcw-e2e-no-account-' + Math.random().toString(36).slice(2, 12);
  await setInput(command, '#ops-account-query', searchText, 'account audit query');
  if (await evaluate(command, "(() => { const form = document.querySelector('.ops-account-search'); if (!form) return false; form.requestSubmit(); return true; })()", 'submit read-only account search') !== true) {
    throw new Error('The read-only account search form was unavailable.');
  }
  await waitFor(command,
    "[...document.querySelectorAll('.ops-support-account-list .ops-empty')].some((item) => item.textContent.includes('没有匹配的账号'))",
    Boolean, 'read-only account audit search');
  checks.push('owner-only account audit performs a read-only masked search');

  await command('Page.navigate', { url: origin + '/admin/content' });
  await waitFor(command, "Boolean(document.querySelector('#studio-token'))", Boolean, 'content studio sign-in page');
  await setInput(command, '#studio-token', ownerToken, 'content studio token');
  if (await evaluate(command, "(() => { const button = [...document.querySelectorAll('button')].find((item) => item.textContent.includes('安全连接')); if (!button) return false; button.click(); return true; })()", 'connect content studio') !== true) {
    throw new Error('The content studio sign-in button was unavailable.');
  }
  const contentRole = await waitFor(command,
    "document.querySelector('.studio-connected')?.textContent.trim()",
    (value) => typeof value === 'string' && value.length > 0, 'content studio read-only workspace');
  if (!documentTextContains(contentRole, ['管理员', 'owner'])) throw new Error('The content studio did not display the owner role.');
  await waitFor(command, "Boolean(document.querySelector('.studio-live-card')) && Boolean(document.querySelector('.studio-history'))", Boolean, 'content release history');
  checks.push('owner can open live content version and release history without publishing');

  console.log(JSON.stringify({ status: 'passed', origin, viewport: '1440x1000', checks }, null, 2));
} finally {
  devtools?.socket.close();
  if (browserProcess && browserProcess.exitCode === null) {
    browserProcess.kill();
    await Promise.race([
      new Promise((resolve) => browserProcess.once('close', resolve)),
      new Promise((resolve) => setTimeout(resolve, 3000)),
    ]);
  }
  await rm(userDataDirectory, { recursive: true, force: true });
}

function documentTextContains(text, candidates) {
  return candidates.some((candidate) => text.includes(candidate));
}
