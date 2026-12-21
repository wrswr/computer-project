import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const coreRoots = ['src/simulation', 'src/game'];
const forbiddenPatterns = [
  ['browser host objects', /\b(?:navigator|document)\s*\./],
  ['browser window APIs', /\bwindow\s*\./],
  ['Node process or filesystem APIs', /\bprocess\s*\.|\b(?:node:fs(?:\/promises)?|node:os|node:child_process|child_process)\b/],
  ['host network APIs', /\b(?:fetch|WebSocket|XMLHttpRequest)\s*\(/],
  ['browser persistent storage APIs', /\b(?:localStorage|indexedDB)\b/],
  ['host file operation APIs', /\b(?:readFile|writeFile|showOpenFilePicker|FileReader)\s*\(/],
];

async function sourceFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(entries.map(async (entry) => {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(entryPath);
    return /\.(?:ts|tsx|js|mjs)$/.test(entry.name) ? [entryPath] : [];
  }));
  return nested.flat();
}

const violations = [];
let scannedFiles = 0;
for (const relativeRoot of coreRoots) {
  for (const sourcePath of await sourceFiles(path.join(root, relativeRoot))) {
    scannedFiles += 1;
    const source = await readFile(sourcePath, 'utf8');
    for (const [label, pattern] of forbiddenPatterns) {
      if (pattern.test(source)) violations.push(`${path.relative(root, sourcePath)}: accesses ${label}`);
    }
  }
}

const renderQuality = await readFile(path.join(root, 'src/scene/render-quality.ts'), 'utf8');
for (const api of ['hardwareConcurrency', 'deviceMemory', 'devicePixelRatio', 'navigator.connection']) {
  assert.ok(!renderQuality.includes(api), `Render-quality policy must not inspect ${api}`);
}
assert.ok(renderQuality.includes('recordRenderPerformance'), 'Automatic quality must remain tied to in-game frame measurements');
assert.deepEqual(violations, [], 'Simulation/gameplay core must not access player hardware, OS, files, network, or browser storage');

console.log(JSON.stringify({
  status: 'passed',
  scannedFiles,
  checks: [
    'simulation and gameplay rules contain no browser/Node host, file, network, or persistent-storage APIs',
    'automatic render quality uses in-game frame measurements and does not inspect host hardware specifications',
  ],
}, null, 2));
