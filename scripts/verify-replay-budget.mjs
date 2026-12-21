import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { readFile } from 'node:fs/promises';
import { loadVerifierModules } from './load-verifier-modules.mjs';
import { verifyMatchReplay } from '../apps/api/realtime.mjs';

const [{ adventureMissions }, freeLab, { normalizeWorldMissionReplays }, engineV1, engine] = await loadVerifierModules([
  '/src/game/adventure-mission.ts', '/src/game/free-lab-experiment.ts',
  '/src/game/mission-replay.ts', '/src/simulation/engine-v1.ts', '/src/simulation/engine.ts',
]);

const ITERATIONS = 9;
const WARMUPS = 2;

function percentile95(samples) {
  return [...samples].sort((left, right) => left - right)[Math.ceil(samples.length * 0.95) - 1];
}

function benchmark(label, operation, budgetMs, metadata = {}) {
  for (let index = 0; index < WARMUPS; index += 1) operation();
  const samples = [];
  for (let index = 0; index < ITERATIONS; index += 1) {
    const started = performance.now();
    operation();
    samples.push(performance.now() - started);
  }
  const p95Ms = percentile95(samples);
  assert(p95Ms <= budgetMs, `${label} P95 ${p95Ms.toFixed(2)}ms exceeds ${budgetMs}ms budget`);
  return { label, p95Ms: Number(p95Ms.toFixed(2)), budgetMs, ...metadata };
}

function makeSimulationCommands() {
  const components = ['cpu', 'gpu', 'memory', 'storage', 'cooling', 'psu', 'motherboard', 'case', 'network', 'firmware', 'operatingSystem', 'driver', 'display'];
  return Array.from({ length: 256 }, (_, index) => ({
    atTick: index + 1,
    command: { type: 'inspect', component: components[index % components.length] },
  }));
}

function makeFreeLabCheckpoint(createState) {
  const baseline = createState(20261213, 'game-1080p');
  const experimentCommands = Array.from({ length: freeLab.FREE_LAB_MAX_EXPERIMENT_COMMANDS }, (_, index) => ({
    type: 'set-variable',
    variable: 'resolution-scale',
    value: index % 2 === 0 ? 1.25 : 1.1,
  }));
  const comparison = freeLab.replayFreeLabExperiment(baseline, experimentCommands, freeLab.FREE_LAB_MAX_EXPERIMENT_SECONDS);
  return freeLab.createFreeLabCheckpoint({
    computer: comparison.candidate,
    prediction: freeLab.predictFreeLabBottleneck(comparison.candidate),
    lockedPrediction: null,
    predictionResult: null,
    baseline: null,
    experimentBase: baseline,
    experimentCommands,
    experimentSeconds: freeLab.FREE_LAB_MAX_EXPERIMENT_SECONDS,
    faultComponent: 'cpu',
  });
}

const commandStream = makeSimulationCommands();
const metrics = [];
for (const [version, simulation] of [['pc-world-sim-1', engineV1], ['pc-world-sim-2', engine]]) {
  const initialState = simulation.createComputerState(20261213, 'game-1080p');
  const replay = () => {
    const result = simulation.replaySimulationFrom(initialState, commandStream, 100_000);
    assert.equal(result.acceptedCommands, commandStream.length);
    assert.equal(result.rejectedCommands, 0);
    assert.equal(result.state.tick, 100_000);
  };
  metrics.push(benchmark(`${version}-max-simulation-replay`, replay, 1_500, { ticks: 100_000, commands: commandStream.length }));

  const checkpoint = makeFreeLabCheckpoint(simulation.createComputerState);
  assert(checkpoint, `${version} maximum Free Lab checkpoint must normalize`);
  metrics.push(benchmark(`${version}-max-free-lab-resume`, () => {
    const restored = freeLab.restoreFreeLabCheckpoint(checkpoint);
    assert(restored?.comparison);
}, 350, { seconds: freeLab.FREE_LAB_MAX_EXPERIMENT_SECONDS, commands: freeLab.FREE_LAB_MAX_EXPERIMENT_COMMANDS }));
}

const mission = adventureMissions.find((item) => item.world === 'cpu');
assert(mission, 'CPU campaign mission fixture is required');
const initialState = engine.createComputerState(20261213, 'game-1080p');
const missionReplay = {
  missionId: 'cpu',
  rulesVersion: 'pc-world-adventure-1',
  contentVersion: 'campaign-1.5.87',
  missionSnapshot: mission,
  score: 100,
  approach: 'full',
  initialState,
  commands: commandStream,
  actions: Array.from({ length: 512 }, (_, index) => ({ kind: 'move', atTick: index + 1, x: 0, z: 0 })),
  finalTick: 100_000,
  finalFingerprint: engine.simulationFingerprint(initialState),
  createdAt: 1,
};
metrics.push(benchmark('adventure-max-snapshot-normalization', () => {
  assert(normalizeWorldMissionReplays({ cpu: missionReplay }).cpu);
}, 250, { actions: missionReplay.actions.length, commands: missionReplay.commands.length, finalTick: missionReplay.finalTick }));

const multiplayerReplay = JSON.parse(await readFile(new URL('./fixtures/multiplayer-match-v1-replay.json', import.meta.url), 'utf8'));
metrics.push(benchmark('multiplayer-v1-max-match-verification', () => {
  assert.equal(verifyMatchReplay(multiplayerReplay), true);
}, 100, { rounds: multiplayerReplay.rounds.length }));

console.log(JSON.stringify({
  passed: true,
  methodology: { warmups: WARMUPS, measuredRuns: ITERATIONS, statistic: 'P95', hostSpecific: true },
  metrics,
}));
