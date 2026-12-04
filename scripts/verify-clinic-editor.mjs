import assert from 'node:assert/strict';
import { toggleClinicRootCause } from '../src/content/clinic-editor.mjs';

const base = {
  rootCause: 'cpu',
  choices: [{ id: 'cpu' }, { id: 'gpu' }, { id: 'cooling' }],
  componentConditions: { cpu: 'root', gpu: 'complication', cooling: 'normal' },
};

const added = toggleClinicRootCause(base, 'gpu', true);
assert.equal(added.rootCause, 'cpu');
assert.deepEqual(added.rootCauses, ['gpu']);
assert.equal(added.componentConditions.gpu, 'root');

const removedPrimary = toggleClinicRootCause(added, 'cpu', false);
assert.equal(removedPrimary.rootCause, 'gpu');
assert.deepEqual(removedPrimary.rootCauses, []);
assert.equal(removedPrimary.componentConditions.cpu, 'complication');
assert.equal(removedPrimary.componentConditions.gpu, 'root');

const cannotRemoveFinalRoot = toggleClinicRootCause(removedPrimary, 'gpu', false);
assert.equal(cannotRemoveFinalRoot.rootCause, 'gpu');
assert.deepEqual(cannotRemoveFinalRoot.rootCauses, []);
assert.equal(toggleClinicRootCause(base, 'memory', true), null);

console.log(JSON.stringify({ passed: true, checks: 4, transitions: 'single ↔ combined root causes' }));
