import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = JSON.parse(await readFile(path.join(root, 'src/content/cases-data.json'), 'utf8'));
if (!Array.isArray(source.cases) || source.cases.length === 0) throw new Error('Clinic case catalog is empty');

const ids = new Set();
const index = source.cases.map((gameCase) => {
  if (typeof gameCase.id !== 'string' || !/^PC-\d{3}$/.test(gameCase.id) || ids.has(gameCase.id)) {
    throw new Error(`Invalid or duplicate clinic case ID: ${String(gameCase.id)}`);
  }
  ids.add(gameCase.id);
  if (!gameCase.repair || !['hardware-bench', 'system-console', 'in-place-service'].includes(gameCase.repair.workflow)) {
    throw new Error(`Clinic case ${gameCase.id} has an invalid repair workflow`);
  }
  return {
    id: gameCase.id,
    name: gameCase.name,
    repair: { workflow: gameCase.repair.workflow, domain: gameCase.repair.domain ?? null },
    ...(gameCase.deviceFormFactor ? { deviceFormFactor: gameCase.deviceFormFactor } : {}),
  };
});

const outputRoot = path.join(root, 'public/clinic-cases');
await mkdir(outputRoot, { recursive: true });
await writeFile(path.join(outputRoot, 'index.json'), JSON.stringify({ schemaVersion: 1, cases: index }) + '\n');
await Promise.all(source.cases.map((gameCase) =>
  writeFile(path.join(outputRoot, gameCase.id.toLowerCase() + '.json'), JSON.stringify(gameCase) + '\n'),
));
console.log(JSON.stringify({ generated: index.length, indexBytes: Buffer.byteLength(JSON.stringify({ schemaVersion: 1, cases: index })), output: 'public/clinic-cases' }));
