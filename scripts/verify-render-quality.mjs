import assert from 'node:assert/strict';
import {
  recordRenderPerformance,
  resolveRenderProfile,
  setRenderQualityPreference,
  suggestedRenderQuality,
} from '../src/scene/render-quality.ts';

const values = new Map();
const checks = [];
const fakeWindow = {
  localStorage: {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  },
  addEventListener() {},
  removeEventListener() {},
};
Object.defineProperty(globalThis, 'window', { configurable: true, value: fakeWindow });
Object.defineProperty(globalThis, 'navigator', {
  configurable: true,
  value: new Proxy({}, { get: () => { throw new Error('render quality must not inspect host capabilities'); } }),
});

setRenderQualityPreference('auto');
assert.equal(suggestedRenderQuality(), 'balanced', 'automatic quality starts from a hardware-independent baseline');
assert.equal(resolveRenderProfile('auto').resolved, 'balanced');
assert.deepEqual(
  resolveRenderProfile('balanced'),
  { resolved: 'balanced', autoAdjusted: false, pixelRatioCap: 1.5, shadows: true, antialias: true, label: '均衡' },
  'balanced profile should use capped 1.5 DPR, shadows, and antialiasing',
);
assert.deepEqual(
  resolveRenderProfile('cinematic'),
  { resolved: 'cinematic', autoAdjusted: false, pixelRatioCap: 2, shadows: true, antialias: true, label: '精细' },
  'fine profile should use capped 2 DPR, shadows, and antialiasing',
);
assert.deepEqual(
  resolveRenderProfile('performance'),
  { resolved: 'performance', autoAdjusted: false, pixelRatioCap: 1, shadows: false, antialias: false, label: '性能' },
  'performance fallback should keep DPR 1 with shadows and antialiasing disabled',
);
checks.push('manual profiles keep the documented balanced, fine, and performance settings');
recordRenderPerformance(35);
assert.equal(resolveRenderProfile('auto').resolved, 'balanced', 'one low-FPS sample window must not cause a quality change');
recordRenderPerformance(35);
assert.deepEqual(
  { resolved: resolveRenderProfile('auto').resolved, adjusted: resolveRenderProfile('auto').autoAdjusted },
  { resolved: 'performance', adjusted: true },
  'two sustained low-FPS windows should reduce automatic quality to performance',
);
recordRenderPerformance(35);
recordRenderPerformance(35);
assert.equal(resolveRenderProfile('auto').resolved, 'performance', 'continued low FPS should keep the performance profile');
checks.push('two consecutive low-FPS windows lower automatic quality and continued pressure keeps it low');

recordRenderPerformance(60);
recordRenderPerformance(60);
assert.equal(resolveRenderProfile('auto').resolved, 'performance', 'recovery requires three healthy windows');
recordRenderPerformance(60);
assert.equal(resolveRenderProfile('auto').resolved, 'balanced', 'three healthy windows restore automatic quality to balanced');
checks.push('three healthy windows recover automatic quality from performance to balanced');

recordRenderPerformance(60);
recordRenderPerformance(60);
assert.equal(resolveRenderProfile('auto').resolved, 'balanced', 'cinematic quality requires four healthy windows');
recordRenderPerformance(60);
recordRenderPerformance(60);
assert.equal(resolveRenderProfile('auto').resolved, 'cinematic', 'four sustained healthy windows raise automatic quality to cinematic');
checks.push('four healthy windows allow an automatic upgrade to cinematic quality');

recordRenderPerformance(35);
assert.equal(resolveRenderProfile('auto').resolved, 'cinematic', 'one low window must not reduce quality');
recordRenderPerformance(60);
recordRenderPerformance(35);
recordRenderPerformance(35);
assert.equal(resolveRenderProfile('auto').resolved, 'balanced', 'cinematic quality steps down one tier after two consecutive low windows');
checks.push('adaptive quality uses hysteresis and steps down one tier at a time');

setRenderQualityPreference('balanced');
recordRenderPerformance(10);
recordRenderPerformance(10);
assert.deepEqual(
  { resolved: resolveRenderProfile('balanced').resolved, adjusted: resolveRenderProfile('balanced').autoAdjusted },
  { resolved: 'balanced', adjusted: false },
  'runtime adaptation must not override a manual player preference',
);
checks.push('manual quality selection is never overridden');

setRenderQualityPreference('auto');
recordRenderPerformance(35);
recordRenderPerformance(60);
recordRenderPerformance(35);
assert.equal(resolveRenderProfile('auto').resolved, 'balanced', 'a healthy window should clear a single low-FPS sample');
recordRenderPerformance(35);
assert.equal(resolveRenderProfile('auto').resolved, 'performance', 'two new consecutive low-FPS windows should adapt again');
recordRenderPerformance(60);
recordRenderPerformance(35);
assert.equal(resolveRenderProfile('auto').resolved, 'performance', 'a healthy window resets the low-FPS streak');
checks.push('a healthy sample resets the low-FPS streak before any later downgrade');

console.log(JSON.stringify({ status: 'passed', checks: checks.length }, null, 2));
