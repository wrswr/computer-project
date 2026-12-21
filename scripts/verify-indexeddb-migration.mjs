import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer as createTcpServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';
import { createServer } from 'vite';

const edgeCandidates = [
  process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
  process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
].filter(Boolean);
const browserCandidates = [process.env.PCWORLD_BROWSER_EXECUTABLE,
  process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Google', 'Chrome', 'Application', 'chrome.exe'),
  ...edgeCandidates].filter(Boolean);
const browserPath = browserCandidates.find(existsSync);
if (!browserPath) throw new Error('Google Chrome or Microsoft Edge is required for this isolated IndexedDB browser verification.');
const isEdge = /msedge\.exe$/i.test(browserPath);

const tempRoot = path.resolve(os.tmpdir());
const userDataDirectory = await mkdtemp(path.join(tempRoot, 'pcworld-indexeddb-'));
if (!userDataDirectory.startsWith(tempRoot + path.sep)) {
  throw new Error('Refusing to use a browser profile outside the system temporary directory.');
}
let browserProcess;
let devtools;
const vite = await createServer({
  server: { host: '127.0.0.1', port: 0, strictPort: true },
  appType: 'mpa',
});

async function allocateLoopbackPort() {
  const listener = createTcpServer();
  await new Promise((resolve, reject) => {
    listener.once('error', reject);
    listener.listen(0, '127.0.0.1', resolve);
  });
  const address = listener.address();
  if (!address || typeof address === 'string') throw new Error('Could not allocate a local browser verification port.');
  await new Promise((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()));
  return address.port;
}

async function waitForBrowserDebugEndpoint(port) {
  for (let attempt = 0; attempt < 400; attempt += 1) {
    if (browserProcess.exitCode !== null) throw new Error('Headless browser exited before DevTools was ready.');
    try {
      const response = await fetch('http://127.0.0.1:' + port + '/json/version');
      if (response.ok) return;
    } catch { /* Chromium may need a moment to bind its local DevTools endpoint. */ }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('Headless browser did not expose its local DevTools endpoint.');
}

function connectDevTools(endpoint) {
  const socket = new WebSocket(endpoint);
  let nextId = 0;
  const pending = new Map();
  const exceptions = [];
  socket.on('message', (raw) => {
    const message = JSON.parse(raw.toString());
    if (message.method === 'Runtime.exceptionThrown') exceptions.push(message.params.exceptionDetails?.text ?? 'browser runtime exception');
    if (!pending.has(message.id)) return;
    const { resolve, reject } = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) reject(new Error(message.error.message));
    else resolve(message.result);
  });
  const ready = new Promise((resolve, reject) => {
    socket.once('open', resolve);
    socket.once('error', reject);
  });
  function command(method, params = {}) {
    const id = ++nextId;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });
  }
  return { socket, ready, command, exceptions };
}

try {
  await vite.listen();
  const origin = vite.resolvedUrls?.local?.[0];
  if (!origin) throw new Error('Vite did not expose a local URL for the IndexedDB harness.');
  const devtoolsPort = await allocateLoopbackPort();
  browserProcess = spawn(browserPath, [
    '--headless=new',
    ...(isEdge ? ['--edge-skip-compat-layer-relaunch'] : []),
    '--disable-gpu',
    '--no-first-run',
    '--disable-extensions',
    '--disable-background-mode',
    '--remote-debugging-port=' + devtoolsPort,
    '--user-data-dir=' + userDataDirectory,
    'about:blank',
  ], { windowsHide: true, stdio: 'ignore' });
  await waitForBrowserDebugEndpoint(devtoolsPort);
  const targetsResponse = await fetch('http://127.0.0.1:' + devtoolsPort + '/json/list');
  if (!targetsResponse.ok) throw new Error('Could not inspect the isolated Edge page target.');
  const targets = await targetsResponse.json();
  const page = targets.find((target) => target.type === 'page' && target.webSocketDebuggerUrl);
  if (!page) throw new Error('Headless browser did not provide a page target.');
  devtools = connectDevTools(page.webSocketDebuggerUrl.replace('localhost', '127.0.0.1'));
  await devtools.ready;
  await devtools.command('Runtime.enable');
  await devtools.command('Page.enable');
  await devtools.command('Page.navigate', { url: new URL('/scripts/verify-indexeddb-migration.html', origin).href });

  let browserResult;
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    const evaluation = await devtools.command('Runtime.evaluate', {
      expression: "(() => { const node = document.querySelector('#result'); return node ? { status: node.dataset.status, text: node.textContent } : null; })()",
      returnByValue: true,
      awaitPromise: true,
    });
    browserResult = evaluation.result?.value;
    if (browserResult?.status === 'passed') break;
    if (browserResult?.status === 'failed') throw new Error('Real Edge IndexedDB verification failed:\n' + browserResult.text);
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  if (browserResult?.status !== 'passed') {
    throw new Error('The browser harness did not finish: ' + (browserResult?.text ?? 'no result element') + '\n' + devtools.exceptions.join('\n'));
  }
  console.log('Real browser IndexedDB verification passed: ' + browserResult.text);
} finally {
  await vite.close();
  if (devtools?.socket.readyState === WebSocket.OPEN) {
    // Let Chromium flush and close its profile before removing it on Windows.
    devtools.socket.send(JSON.stringify({ id: 999999, method: 'Browser.close' }));
  }
  if (browserProcess && browserProcess.exitCode === null) {
    await Promise.race([
      new Promise((resolve) => browserProcess.once('close', resolve)),
      new Promise((resolve) => setTimeout(resolve, 5000)),
    ]);
    if (browserProcess.exitCode === null) browserProcess.kill();
  }
  devtools?.socket.close();
  await rm(userDataDirectory, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
}
