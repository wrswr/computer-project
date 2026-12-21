import assert from 'node:assert/strict';
import { createAdventureChallenge } from '../apps/api/adventure-run-verifier.mjs';
import { advanceSimulation, applySimulationCommand } from '../src/simulation/engine.ts';
import { evaluateMissionContract, fullRepairTicks, identifyMissionCause, missionApproachCommands,
  missionSignalsCleared, readMissionScan, scanBeaconPosition, scanInteractionRadius, startAdventureMission } from '../src/game/adventure-rules.ts';
import { createPrecisionChallenge, verifyPrecisionRun } from '../src/game/precision-challenge.ts';
import { createTowerDefenseReplay, createTowerDefenseState, reconfigureDefenseNode, resolveTowerDefenseWave, setInitialDefenseNode } from '../src/simulation/tower-defense.ts';
import { CURRENT_HARDWARE_CATALOG_VERSION } from '../src/content/hardware.ts';

const api = process.env.PCWORLD_RANKED_TEST_API;
const origin = process.env.PCWORLD_RANKED_TEST_ORIGIN;
const cookie = process.env.PCWORLD_RANKED_TEST_COOKIE;
const token = process.env.PCWORLD_RANKED_TEST_RELEASE_TOKEN;
const a = process.env.PCWORLD_RANKED_TEST_VERSION_A;
const b = process.env.PCWORLD_RANKED_TEST_VERSION_B;
if (process.env.PCWORLD_ISOLATED_RANKED !== '1' || !api || new URL(api).hostname !== '127.0.0.1' ||
    !cookie || !token || !/^runtime-a-[a-z0-9-]+$/.test(a ?? '') || !/^runtime-b-[a-z0-9-]+$/.test(b ?? ''))
  throw new Error('Isolated runtime release fixture required.');
async function request(route, body, admin = false) {
  const response = await fetch(api + route, { method: body === undefined ? 'GET' : 'POST',
    headers: { origin, cookie, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(admin ? { Authorization: 'Bearer ' + token } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(30000) });
  return { status: response.status, body: await response.json() };
}
async function ok(route, body, admin = false) {
  const result = await request(route, body, admin);
  assert.equal(result.status, 200, route + ': ' + JSON.stringify(result.body).slice(0, 1000));
  return result.body;
}
function nextPosition(position, dx, dz) {
  const x = position[0] + dx * 0.13;
  const z = position[1] + dz * 0.13;
  const radius = Math.hypot(x, z);
  const scale = radius > 0.63 ? 0.63 / radius : 1;
  return [x * scale, z * scale];
}
function makeActions(challenge) {
  const { mission, baseState } = challenge;
  let state = startAdventureMission(baseState, mission);
  let position = [0, 0];
  const actions = [];
  for (const component of mission.scanRoute ?? [mission.component]) {
    const beacon = scanBeaconPosition(component);
    while (Math.hypot(position[0] - beacon[0], position[1] - beacon[1]) > scanInteractionRadius) {
      let next = null;
      let closest = Infinity;
      for (const [dx, dz] of [[0, -1], [-1, 0], [0, 1], [1, 0]]) {
        const candidate = nextPosition(position, dx, dz);
        const remaining = Math.hypot(candidate[0] - beacon[0], candidate[1] - beacon[1]);
        if (remaining < closest) { next = candidate; closest = remaining; }
      }
      if (!next) throw new Error('cannot reach signal beacon');
      state = advanceSimulation(state, 2);
      position = next;
      actions.push({ kind: 'move', atTick: state.tick, x: position[0], z: position[1] });
    }
    state = advanceSimulation(state, 10);
    const inspected = applySimulationCommand(state, { type: 'inspect', component });
    assert(inspected.accepted, 'server scenario rejected signal scan');
    state = inspected.state;
    actions.push({ kind: 'scan', atTick: state.tick, component, reading: readMissionScan(component, state) });
  }
  actions.push({ kind: 'lock', atTick: state.tick, target: mission.expected });
  state = advanceSimulation(state, 10);
  const cause = identifyMissionCause(state);
  actions.push({ kind: 'observation', atTick: state.tick, cause, correct: cause === mission.expected });
  assert(cause === mission.expected, 'server challenge did not expose its configured cause');
  actions.push({ kind: 'repair', atTick: state.tick, approach: 'full' });
  let repaired = state;
  for (const command of missionApproachCommands(mission, 'full')) repaired = applySimulationCommand(repaired, command).state;
  state = advanceSimulation(repaired, fullRepairTicks);
  assert(missionSignalsCleared(state) && evaluateMissionContract(mission, state).passed, 'generated strategy did not clear the mission');
  return { actions, finalState: state };
}

function recoveryActions(scenarioId) {
  const commands = {
    'cpu-supply': { type: 'repair-component', component: 'cpu' },
    'gpu-render': { type: 'set-variable', variable: 'resolution-scale', value: 1 },
    'memory-pressure': { type: 'set-variable', variable: 'working-set-gb', value: 12 },
    'storage-queue': { type: 'set-variable', variable: 'storage-free-space-gb', value: 100 },
    'cooling-throttle': { type: 'repair-component', component: 'cooling' },
    'power-limit': { type: 'repair-component', component: 'psu' },
    'motherboard-post': { type: 'repair-component', component: 'motherboard' },
    'case-airflow': { type: 'repair-component', component: 'case' },
    'network-latency': { type: 'repair-component', component: 'network' },
    'firmware-check': { type: 'repair-component', component: 'firmware' },
    'os-boot': { type: 'repair-component', component: 'operatingSystem' },
    'driver-startup': { type: 'repair-component', component: 'driver' },
    'display-refresh': { type: 'repair-component', component: 'display' },
    'fan-curve-transfer': { type: 'set-variable', variable: 'fan-curve', value: 78 },
  };
  const repair = commands[scenarioId];
  return scenarioId === 'fan-curve-transfer'
    ? [{ type: 'inspect', component: 'cooling' }, { type: 'inspect', component: 'firmware' }, repair]
    : [repair];
}

function buildWinningReplay(release) {
  let state = createTowerDefenseState(release);
  function apply(result, message) {
    assert.equal(result.accepted, true, message + ': ' + (result.reason ?? 'rejected'));
    state = result.state;
  }
  for (const [slot, lane] of ['memory', 'storage', 'cpu'].entries()) {
    apply(setInitialDefenseNode(state, slot, lane), 'opening deployment failed');
  }
  apply(resolveTowerDefenseWave(state), 'wave one failed');
  apply(reconfigureDefenseNode(state, 0, { type: 'replace', lane: 'gpu' }), 'wave two refit failed');
  apply(resolveTowerDefenseWave(state), 'wave two failed');
  apply(reconfigureDefenseNode(state, 0, { type: 'upgrade' }), 'wave three upgrade failed');
  apply(resolveTowerDefenseWave(state), 'wave three failed');
  apply(reconfigureDefenseNode(state, 1, { type: 'replace', lane: 'cooling' }), 'wave four refit failed');
  apply(resolveTowerDefenseWave(state), 'wave four failed');
  apply(reconfigureDefenseNode(state, 1, { type: 'replace', lane: 'psu' }), 'wave five refit failed');
  apply(resolveTowerDefenseWave(state), 'wave five failed');
  assert.equal(state.won, true, 'reference route did not win');
  return { replay: createTowerDefenseReplay(state), state };
}


const adventure = (await ok('/api/adventure-runs', { worldId: 'cpu' })).run;
const precision = (await ok('/api/precision-runs', {})).run;
const defense = (await ok('/api/tower-defense-runs', {})).run;
for (const run of [adventure, precision, defense]) assert.equal(run.contentVersion, b, 'run pins B');
assert.equal(precision.scenarioSnapshot.title, '竞技版本 B');
assert.equal(defense.release.challenge.title, '防线版本 B');
const buildChallengeId = 'BUILD-1080P-001';
const selection = { cpu: 'cpu-r5-7500f', motherboard: 'board-b650m-d5', memory: 'memory-ddr5-32',
  gpu: 'gpu-rtx-4060', storage: 'storage-nvme-2tb', cooler: 'cooler-tower', psu: 'psu-650',
  case: 'case-mid-tower', operatingSystem: 'os-training-64' };
const build = await ok('/api/build-submissions', { challengeId: buildChallengeId,
  contentVersion: b + '-hw' + CURRENT_HARDWARE_CATALOG_VERSION, selection });
assert.equal(build.verified, true);
await ok('/api/admin/content/rollback', { contentVersion: a }, true);
assert.equal((await ok('/api/content/latest')).release.content_version, a);

const canonical = createAdventureChallenge('cpu', adventure.seed);
const route = makeActions({ ...canonical, mission: adventure.mission });
const adventureResult = await ok('/api/adventure-runs/' + adventure.id + '/complete', { actions: route.actions });
assert.equal(adventureResult.verified, true);
assert.equal(adventureResult.score, 100);
const precisionChallenge = createPrecisionChallenge(precision.scenarioId, precision.targetPercent, precision.seed, precision.scenarioSnapshot);
const precisionActions = recoveryActions(precision.scenarioId).map(command => ({ atTick: precisionChallenge.initialState.tick, command }));
const prediction = precision.scenarioSnapshot.rootLabel;
const finalTick = precisionChallenge.initialState.tick + 10;
const local = verifyPrecisionRun({ challenge: precisionChallenge, actions: precisionActions, prediction, finalTick });
assert.equal(local.passed, true);
const precisionResult = await ok('/api/precision-runs/' + precision.id + '/complete', { actions: precisionActions, prediction, finalTick });
assert.equal(precisionResult.score, local.score);
const defenseRoute = buildWinningReplay(defense.release);
const defenseResult = await ok('/api/tower-defense-runs/' + defense.id + '/complete', { replay: defenseRoute.replay });
assert.equal(defenseResult.score, defenseRoute.state.score);
for (const [mode, id] of [['adventure', adventure.id], ['precision-arena', precision.id], ['tower-defense', defense.id], ['build', build.replayId]]) {
  const replay = await ok('/api/matches/' + id + '/replay');
  assert.equal(replay.verification.valid, true, mode + ' replay verifies after rollback');
  assert.equal(replay.replayEnvelope.mode, mode);
  assert.ok(replay.replay.contentVersion?.startsWith(b), mode + ' retains B version');
}
const staleBuild = await request('/api/build-submissions', { challengeId: buildChallengeId,
  contentVersion: b + '-hw' + CURRENT_HARDWARE_CATALOG_VERSION, selection });
assert.equal(staleBuild.status, 409, 'new submissions must use active build version');
assert.equal((await ok('/api/adventure-runs', { worldId: 'cpu' })).run.contentVersion, a);
console.log(JSON.stringify({ status: 'passed', modes: ['adventure', 'precision-arena', 'tower-defense', 'build'],
  checks: ['B runs survive rollback to A', 'server recomputes B and verifies public replay', 'new runs use A', 'stale build submissions rejected'] }));
