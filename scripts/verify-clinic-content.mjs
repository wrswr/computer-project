import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { clinicCaseCatalogSchema, clinicCaseWorldDocumentSchema } from '../apps/api/clinic-content.mjs';

const catalog = JSON.parse(await readFile(new URL('../src/content/cases-data.json', import.meta.url), 'utf8'));
const parsed = clinicCaseCatalogSchema.safeParse(catalog);
if (!parsed.success) {
  throw new Error(parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('\n'));
}

assert.equal(parsed.data.cases.length, 14);
const ids = new Set(parsed.data.cases.map((gameCase) => gameCase.id));
assert.equal(ids.size, 14, 'clinic case IDs must remain unique');
for (const gameCase of parsed.data.cases) {
  assert.ok(['hardware-bench', 'system-console', 'in-place-service'].includes(gameCase.repair.workflow), `${gameCase.id}: repair workflow must be explicit`);
  if (gameCase.replacementPlan) assert.equal(gameCase.repair.workflow, 'hardware-bench', `${gameCase.id}: replacement requires the hardware bench`);
  const document = clinicCaseWorldDocumentSchema.safeParse({
    schemaVersion: 1,
    worldId: gameCase.id.toLowerCase(),
    gameCase,
  });
  assert.ok(document.success, `${gameCase.id}: versioned clinic document schema failed`);
  const roots = new Set([gameCase.rootCause, ...(gameCase.rootCauses ?? [])]);
  assert.ok([...roots].every((rootId) => gameCase.componentConditions[rootId] === 'root'), `${gameCase.id}: root classification drifted`);
}

const validCase = parsed.data.cases[0];
assert.equal(clinicCaseWorldDocumentSchema.safeParse({ schemaVersion: 1, worldId: validCase.id, gameCase: validCase }).success, false,
  'upper-case manifest IDs must not bypass the normalized ID binding');
assert.equal(clinicCaseWorldDocumentSchema.safeParse({ schemaVersion: 1, worldId: validCase.id.toLowerCase(), gameCase: { ...validCase, seed: -1 } }).success, false,
  'invalid seeds must be rejected before publication');
const cpuUpgrade = parsed.data.cases.find(({ id }) => id === 'PC-091');
assert.equal(cpuUpgrade.replacementPlan.category, 'cpu', 'CPU upgrade cases must use the real CPU catalog');
assert.equal(cpuUpgrade.replacementPlan.compatiblePartIds.includes('cpu-r5-7500f'), false, 'wrong-socket CPU must be rejected');

console.log(JSON.stringify({ passed: true, cases: parsed.data.cases.length, uniqueIds: ids.size, typedDocuments: true }));
