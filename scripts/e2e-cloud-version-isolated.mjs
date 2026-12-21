import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { loadVerifierModules } from './load-verifier-modules.mjs';

const name = 'pcworld-cloud-version-' + randomUUID().replaceAll('-', '');
const password = randomBytes(24).toString('hex');
const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function port() {
  const server = createServer();
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  const result = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return result;
}
let created = false, api, apiLog = '';
const checks = [];
try {
  assert.match(name, /^pcworld-cloud-version-[a-f0-9]{32}$/);
  docker('run', '--pull', 'never', '--rm', '-d', '--name', name, '--label', 'pcworld.test=cloud-version',
    '--tmpfs', '/var/lib/postgresql:rw', '-p', '127.0.0.1::5432', '-e', 'POSTGRES_USER=pcworld',
    '-e', 'POSTGRES_DB=postgres', '-e', 'POSTGRES_PASSWORD=' + password, 'postgres:18-alpine');
  created = true;
  const binding = docker('port', name, '5432/tcp').match(/^127\.0\.0\.1:(\d+)$/);
  assert.ok(binding, 'PostgreSQL must bind to loopback');
  let ready = false;
  for (let i = 0; i < 60; i++) {
    try { docker('exec', name, 'pg_isready', '-U', 'pcworld', '-d', 'postgres'); ready = true; break; }
    catch { await sleep(1000); }
  }
  assert.ok(ready, 'PostgreSQL startup');
  const apiPort = await port(), origin = 'http://127.0.0.1:' + apiPort;
  api = spawn(process.execPath, ['--experimental-strip-types', 'apps/api/server.mjs'], {
    windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'],
    env: { ...process.env, NODE_ENV: 'development', PORT: String(apiPort), DATABASE_URL: 'postgresql://pcworld:' + password + '@127.0.0.1:' + binding[1] + '/postgres',
      REQUIRE_VERIFIED_EMAIL: 'false', AUTH_EMAIL_MODE: 'console', WEB_ORIGIN: origin, WEB_ORIGINS: origin },
  });
  api.stderr.on('data', chunk => { apiLog = (apiLog + chunk).slice(-4000); });
  ready = false;
  for (let i = 0; i < 300; i++) {
    if (api.exitCode !== null) throw Error('API exited: ' + apiLog);
    try { if ((await fetch(origin + '/health', { signal: AbortSignal.timeout(1000) })).ok) { ready = true; break; } } catch { /* starting */ }
    await sleep(100);
  }
  assert.ok(ready, 'API startup: ' + apiLog);
  const registration = await fetch(origin + '/api/auth/register', { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'version-' + randomUUID() + '@example.test', password: 'isolated-version-test-password', nickname: '版本测试' }) });
  assert.equal(registration.status, 201);
  const user = (await registration.json()).user;
  const cookie = registration.headers.getSetCookie().join(';').match(/(?:^|;\s*)pcw_session=([^;]+)/);
  assert.ok(user?.id && cookie);
  const headers = { 'content-type': 'application/json', cookie: 'pcw_session=' + cookie[1], 'x-pcw-account-context': user.id };
  async function put(version, revision, marker, payloadVersion = version) {
    const response = await fetch(origin + '/api/cloud-save', { method: 'PUT', headers,
      body: JSON.stringify({ schemaVersion: version, contentVersion: 'pc-world-content-v1', simulationVersion: 'pc-world-simulation-v2',
        revision, payload: { schemaVersion: payloadVersion, marker } }) });
    return { status: response.status, body: await response.json() };
  }
  async function read() {
    const response = await fetch(origin + '/api/cloud-save', { headers });
    assert.equal(response.status, 200);
    return (await response.json()).save;
  }
  assert.equal((await put(24, 0, 'legacy')).status, 200);
  assert.equal((await put(26, 1, 'upgraded')).status, 200);
  checks.push('legacy schema 24 upgrades to 26');
  const downgrade = await put(24, 2, 'old-client');
  assert.equal(downgrade.status, 412);
  assert.equal(downgrade.body.error, 'cloud_save_newer_version');
  assert.equal((await read()).payload_json.marker, 'upgraded');
  assert.equal((await put(24, 1, 'stale')).status, 409);
  assert.equal((await put(26, 2, 'mismatch', 24)).status, 400);
  checks.push('same-revision downgrade rejected, stale revision conflicts, inconsistent metadata rejected');
  const race = await Promise.all([put(26, 2, 'current'), put(25, 2, 'old-race')]);
  assert.equal(race[0].status, 200);
  assert.ok([409, 412].includes(race[1].status));
  const saved = await read();
  assert.equal(saved.revision, 3);
  assert.equal(saved.schema_version, 26);
  assert.equal(saved.payload_json.marker, 'current');
  checks.push('concurrent old client cannot overwrite the upgraded save');
  const [cloud] = await loadVerifierModules(['/src/storage/cloud-progress.ts']);
  const originalFetch = globalThis.fetch;
  try {
    for (const save of [{ schema_version: 27, payload_json: { schemaVersion: 27 }, revision: 4 },
      { schema_version: 26, payload_json: { schemaVersion: 27 }, revision: 4 }]) {
      globalThis.fetch = async () => new Response(JSON.stringify({ save }), { status: 200, headers: { 'content-type': 'application/json' } });
      await assert.rejects(cloud.getCloudSave(user.id), error => error.code === 'cloud_save_newer_version');
    }
  } finally { globalThis.fetch = originalFetch; }
  checks.push('client refuses future schema in either metadata or payload');
  const browser = spawn(process.execPath, ['scripts/e2e-cloud-two-device-browser.mjs', '--future-version'], {
    windowsHide: true, stdio: 'inherit',
    env: { ...process.env, PCWORLD_BROWSER_TEST_API: origin, API_PROXY_TARGET: origin },
  });
  const browserExit = await new Promise((resolve, reject) => { browser.once('error', reject); browser.once('close', resolve); });
  assert.equal(browserExit, 0, 'future-version browser flow');
  checks.push('browser pauses synchronization, preserves local progress and offers backup for a newer cloud save');
  const devices = spawn(process.execPath, ['scripts/e2e-cloud-two-device-browser.mjs'], {
    windowsHide: true, stdio: 'inherit',
    env: { ...process.env, PCWORLD_BROWSER_TEST_API: origin, API_PROXY_TARGET: origin },
  });
  const devicesExit = await new Promise((resolve, reject) => { devices.once('error', reject); devices.once('close', resolve); });
  assert.equal(devicesExit, 0, 'two-device conflict regression');
  checks.push('two-device cloud conflict choices still work with current schemas');
  const directory = path.resolve('docs/evidence/2026-12-15/cloud-version-isolated');
  await mkdir(directory, { recursive: true });
  const sources = ['apps/api/server.mjs', 'src/storage/save-version.ts', 'src/storage/cloud-progress.ts',
    'src/storage/local-progress.ts', 'src/components/AccountPanel.tsx', 'scripts/e2e-cloud-version-isolated.mjs',
    'scripts/e2e-cloud-two-device-browser.mjs'];
  const sourceSha256 = Object.fromEntries(await Promise.all(sources.map(async file =>
    [file, createHash('sha256').update(await readFile(file)).digest('hex')])));
  const report = { status: 'passed', recordedAt: new Date().toISOString(),
    scope: 'isolated PostgreSQL, API, client and independent Edge profiles', checks, sourceSha256 };
  await writeFile(path.join(directory, 'report.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report, null, 2));
} finally {
  if (api && api.exitCode === null) {
    api.kill();
    await Promise.race([new Promise(resolve => api.once('close', resolve)), sleep(3000)]);
  }
  if (created) docker('stop', name);
}
