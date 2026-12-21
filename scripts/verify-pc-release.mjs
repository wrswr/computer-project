import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { checkReleaseSignoff } from './release-signoff.mjs';

const root = process.cwd();
const contentArgument = process.argv.find((arg) => arg.startsWith('--content='))?.slice(10);
const candidates = (await readdir(path.join(root, 'content'), { withFileTypes: true }))
  .filter((entry) => entry.isDirectory() && /^campaign-\d+\.\d+\.\d+$/.test(entry.name))
  .map((entry) => entry.name).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
const contentVersion = contentArgument ?? candidates.at(-1);
if (!candidates.includes(contentVersion)) throw new Error('Content version must be an existing campaign directory');
const checks = [
  ['verify:release-signoff'],
  ['lint'], ['build'], ['verify:gameplay'], ['verify:simulation-boundary'], ['verify:simulation-commands'],
  ['verify:replay-budget'], ['verify:multiplayer-replay'], ['verify:api-replay-envelope'], ['verify:indexeddb'],
  ['verify:adventure-runs'], ['verify:adventure-xray'],
  ['verify:real-pc-assembly'], ['verify:real-pc-v42'], ['verify:builder-strategies'], ['verify:clinic-content'], ['verify:clinic-cloud-capacity'],
  ['verify:versioned-content', contentVersion], ['verify:content-archive'], ['verify:art-assets'], ['verify:glb-qa'],
  ['verify:render-quality'], ['verify:game-sfx'], ['verify:production-security'],
  ['verify:admin-auth'], ['verify:studio-drafts'], ['verify:playtest-study'], ['e2e:content-runtime'], ['e2e:first-load-lazy-clinic-browser'], ['e2e:dialog-keyboard-browser'],
  ['e2e:adventure-replay-controls'], ['e2e:adventure-real-visibility'], ['e2e:adventure-clear-cta'], ['e2e:adventure-cross-check-pc', '--isolated-preview', '--no-screenshots'], ['e2e:adventure-cross-check-campaign', '--isolated-preview', '--no-screenshots'],
  ['e2e:build-board-browser'], ['e2e:builder-power-pc'], ['e2e:builder-arena-entry'], ['e2e:builder-arena-entry', '--inject-failure'],
  ['e2e:precision-arena-resume-browser', '--isolated-preview', '--no-screenshots', '--reduced-motion'],
  ['e2e:leaderboard-standing-isolated'],
  ['e2e:multiplayer-browser-current'], ['e2e:cloud-two-device'], ['benchmark:multiplayer-current-soak'],
  ['e2e:builder-storage-reference'], ['e2e:real-pc-workshop-browser'],
  ['e2e:save-recovery-browser'], ['e2e:clinic-combined-pc'], ['e2e:clinic-cloud-pc'],
  ['verify:dev-compose'], ['verify:production-backup'], ['verify:production-alerts'],
];
const manualChecks = ['pc-e2e-and-online-regression', 'physical-low-end-pc', 'human-playtest-and-transfer', 'assistive-technology',
  'production-domain-email-alerts-recovery', 'release-and-rollback-ownership'];

async function fingerprint() {
  const files = [];
  async function walk(relative) {
    const entries = await readdir(path.join(root, relative), { withFileTypes: true });
    for (const entry of entries) {
      const next = path.join(relative, entry.name);
      if (entry.isDirectory()) await walk(next);
      else if (entry.isFile()) files.push(next);
    }
  }
  for (const dir of ['src', 'apps', 'scripts', 'tools', 'deploy', 'public', 'content']) await walk(dir);
  files.push('package.json', 'pnpm-lock.yaml', 'compose.yaml', 'compose.production.yaml', 'Dockerfile', 'Dockerfile.api',
    'Dockerfile.production', 'docker-dev-init.sh', 'docker-deps-key.sh', '.dockerignore', '.gitattributes',
    'compose.alerts.verify.yaml', 'dev.ps1', 'index.html', 'tsconfig.json', 'tsconfig.app.json', 'tsconfig.node.json',
    '.oxlintrc.json', 'vite.config.ts');
  const hash = createHash('sha256');
  for (const file of files.sort()) {
    hash.update(file.replaceAll('\\', '/')).update('\0').update(await readFile(path.join(root, file))).update('\0');
  }
  return hash.digest('hex');
}

async function runCheck(args, logPath) {
  const start = Date.now();
  const windows = process.platform === 'win32';
  const child = spawn(windows ? 'pnpm.cmd' : 'pnpm', ['run', ...args], {
    cwd: root, shell: windows, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  const append = (chunk) => { output = (output + chunk.toString()).slice(-1_000_000); };
  child.stdout.on('data', append);
  child.stderr.on('data', append);
  const exit = await new Promise((resolve) => {
    child.once('error', (error) => { append(error.message); resolve(1); });
    child.once('close', (code) => resolve(code ?? 1));
  });
  await writeFile(logPath, output);
  return { command: ['pnpm', 'run', ...args].join(' '), exitCode: exit, elapsedMs: Date.now() - start, log: path.basename(logPath) };
}

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const resume = process.argv.find((arg) => arg.startsWith('--resume='))?.slice(9);
if (resume && !/^\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d-\d{3}Z$/.test(resume)) {
  throw new Error('Resume must name a release evidence timestamp.');
}
const reportDir = path.join(root, 'docs', 'evidence', 'pc-release', resume ?? stamp);
await mkdir(reportDir, { recursive: true });
const before = await fingerprint();
const results = [];
const checkpointPath = path.join(reportDir, 'checkpoint.json');
if (resume) {
  const checkpoint = JSON.parse(await readFile(checkpointPath, 'utf8'));
  if (checkpoint.sourceFingerprint !== before || checkpoint.contentVersion !== contentVersion ||
      !Array.isArray(checkpoint.results) || checkpoint.results.length > checks.length) {
    throw new Error('Release checkpoint does not match the current source.');
  }
  for (const [index, result] of checkpoint.results.entries()) {
    const expected = ['pnpm', 'run', ...checks[index]].join(' ');
    const log = String(index + 1).padStart(2, '0') + '-' + checks[index][0].replaceAll(':', '-') + '.log';
    if (result.command !== expected || result.log !== log || !(await stat(path.join(reportDir, log))).isFile()) {
      throw new Error('Release checkpoint has an invalid result.');
    }
    if (result.exitCode !== 0) break;
    results.push(result);
  }
}
async function saveCheckpoint() {
  await writeFile(checkpointPath, JSON.stringify({ sourceFingerprint: before, contentVersion, results }, null, 2) + '\n');
}
await saveCheckpoint();
for (const [index, args] of checks.entries()) {
  if (index < results.length) continue;
  const logPath = path.join(reportDir, String(index + 1).padStart(2, '0') + '-' + args[0].replaceAll(':', '-') + '.log');
  const result = await runCheck(args, logPath);
  results.push(result);
  await saveCheckpoint();
  console.log(result.exitCode === 0 ? 'PASS' : 'FAIL', result.command);
}
const after = await fingerprint();
let signoff = {};
try {
  const file = path.join(root, 'docs', 'pc-release-signoff.json');
  if ((await stat(file)).isFile()) signoff = JSON.parse(await readFile(file, 'utf8'));
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
const manual = await Promise.all(manualChecks.map((id) => checkReleaseSignoff({ root, signoff, id, sourceFingerprint: after })));
const automatedPassed = before === after && results.every((result) => result.exitCode === 0);
const releaseReady = automatedPassed && manual.every((item) => item.status === 'signed');
const report = { schemaVersion: 1, contentVersion, sourceFingerprint: after, sourceUnchanged: before === after,
  automatedPassed, releaseReady, results, manual, scope: 'Local automated checks and recorded human signoff only; no deployment performed.' };
await writeFile(path.join(reportDir, 'report.json'), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({ automatedPassed, releaseReady, report: path.relative(root, path.join(reportDir, 'report.json')) }));
if (!automatedPassed) process.exitCode = 1;
else if (process.argv.includes('--require-signoff') && !releaseReady) process.exitCode = 2;
