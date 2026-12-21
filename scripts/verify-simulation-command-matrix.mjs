import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { loadVerifierModules } from './load-verifier-modules.mjs';

const [engine, legacy, replayFormat, { sampleReplayClock }] = await loadVerifierModules([
  '/src/simulation/engine.ts', '/src/simulation/engine-v1.ts',
  '/src/game/mission-replay.ts', '/src/game/replay-clock.ts',
]);
  for (const speed of [0.25, 0.5, 1, 2]) {
    const sample = sampleReplayClock({ elapsedMs: 0, lastTime: 0 }, 400, true, 20, 220, speed);
    assert.equal(sample.tick, 20 + 40 * speed, 'playback speed changes presentation time only');
    const hidden = sampleReplayClock(sample.clock, 5000, false, 20, 220, speed);
    assert.equal(hidden.tick, sample.tick, 'hidden time does not advance accelerated playback');
  }
  for (const hz of [30, 60, 120, 144]) {
    let clock = { elapsedMs: 0, lastTime: 0 };
    let sample;
    for (let frame = 1; frame <= hz; frame++) {
      sample = sampleReplayClock(clock, frame * 1000 / hz, true, 20, 220);
      clock = sample.clock;
    }
    assert.equal(sample.tick, 120, 'replay advances equally at ' + hz + ' Hz');
    assert.equal(sample.complete, false);
    const hidden = sampleReplayClock(clock, 1000, false, 20, 220);
    const resumed = sampleReplayClock(hidden.clock, 6000, true, 20, 220);
    assert.equal(resumed.tick, 120, 'hidden time must not advance replay');
    const finished = sampleReplayClock(resumed.clock, 8000, true, 20, 220);
    assert.equal(finished.tick, 220, 'delayed frames clamp to the final tick');
    assert.equal(finished.complete, true);
  }
  const valid = [
    { type: 'inspect', component: 'cpu' },
    { type: 'switch-world', world: 'gpu' },
    { type: 'set-workload', workload: 'creator-4k' },
    { type: 'set-variable', variable: 'fan-curve', value: 0 },
    { type: 'set-variable', variable: 'fan-curve', value: 100 },
    { type: 'set-cpu-cache', enabled: true, cacheCapacityMb: 32, workingSetMb: 256, accessPattern: 'random', rulesVersion: 'cpu-cache-v2' },
    { type: 'set-process-scheduler', backgroundPriority: 'high' },
    { type: 'degrade-component', component: 'cpu', amount: 12 },
    { type: 'repair-component', component: 'cpu' },
    { type: 'set-paging-file', mode: 'custom', capacityGb: 32 },
  ];
  const invalid = [
    null, [], 'inspect', {}, { type: 'execute', command: 'anything' },
    { type: 'inspect', component: 'battery' }, { type: 'inspect', component: 'cpu', extra: true },
    { type: 'switch-world', world: '__proto__' }, { type: 'set-workload', workload: 'unknown' },
    { type: 'set-variable', variable: 'fan-curve', value: -1 },
    { type: 'set-variable', variable: 'fan-curve', value: 101 },
    { type: 'set-variable', variable: 'fan-curve', value: NaN },
    { type: 'set-variable', variable: 'fan-curve', value: Infinity },
    { ...valid[5], accessPattern: ['random'] }, { ...valid[5], rulesVersion: 'unknown' },
    { ...valid[5], cacheCapacityMb: 0 }, { ...valid[5], workingSetMb: 4097 },
    { ...valid[5], enabled: 1 }, { ...valid[6], backgroundPriority: ['high'] },
    { ...valid[7], amount: 0 }, { ...valid[7], amount: 101 },
    { ...valid[8], component: 'toString' },
    { ...valid[9], mode: ['custom'] }, { ...valid[9], capacityGb: -1 },
    { ...valid[9], capacityGb: 257 },
  ];
  for (const command of valid) {
    assert.ok(engine.parseSimulationCommand(command), 'valid command rejected: ' + JSON.stringify(command));
    assert.deepEqual(replayFormat.normalizeSimulationCommand(command), command, 'valid replay command must round-trip');
    assert.equal(replayFormat.normalizeSimulationCommand({ ...command, injected: true }), null, 'replay must reject extra fields');
  }
  for (const command of invalid) {
    assert.equal(engine.parseSimulationCommand(command), null, 'invalid command accepted: ' + JSON.stringify(command));
    assert.equal(replayFormat.normalizeSimulationCommand(command), null, 'invalid replay command accepted: ' + JSON.stringify(command));
  }
  const workloads = ['desktop', 'game-1080p', 'creator-4k', 'network-lab', 'boot-check'];
  let accepted = 0, rejected = 0, replayed = 0;
  const stripEvents = ({ events: _events, ...state }) => state;
  for (const workload of workloads) {
    for (const seed of [1, 80801, 4294967295]) {
      const initial = engine.createComputerState(seed, workload, {
        pagingFile: { mode: 'custom', capacityGb: 8, commitChargeGb: 12 },
      });
      const noPagingModel = engine.createComputerState(seed, workload);
      const unavailable = engine.applySimulationCommand(noPagingModel, valid[9]);
      assert.equal(unavailable.accepted, false, 'paging changes require a configured model');
      assert.deepEqual(stripEvents(unavailable.state), stripEvents(noPagingModel));
      for (const command of [...valid, ...invalid]) {
        const before = structuredClone(initial);
        const result = engine.applySimulationCommand(initial, command);
        assert.deepEqual(initial, before, 'commands must not mutate the input state');
        if (valid.includes(command)) {
          assert.equal(result.accepted, true, 'valid command must apply: ' + JSON.stringify({ workload, seed, command, reason: result.reason }));
          accepted++;
        } else {
          assert.equal(result.accepted, false, 'invalid command must be rejected');
          assert.deepEqual(stripEvents(result.state), stripEvents(initial), 'rejected command changed simulation state');
          rejected++;
        }
      }
      const commands = [...valid, invalid[4]].map((command, index) => ({ atTick: index * 2, command }));
      const replay = engine.replaySimulationFrom(initial, commands, 25);
      let manual = initial;
      for (const item of commands) {
        manual = engine.advanceSimulation(manual, item.atTick - manual.tick);
        manual = engine.applySimulationCommand(manual, item.command).state;
      }
      manual = engine.advanceSimulation(manual, 25 - manual.tick);
      assert.equal(replay.acceptedCommands, valid.length);
      assert.equal(replay.rejectedCommands, 1);
      assert.equal(engine.simulationFingerprint(replay.state), engine.simulationFingerprint(manual));
      replayed++;
    }
  }
  const old = legacy.createComputerState(123456, 'game-1080p');
  const oldCommand = { type: 'set-variable', variable: 'resolution-scale', value: 1.25 };
  const direct = legacy.applySimulationCommand(old, oldCommand);
  const dispatched = engine.applySimulationCommand(old, oldCommand);
  assert.equal(dispatched.accepted, direct.accepted);
  assert.equal(engine.simulationFingerprint(dispatched.state), engine.simulationFingerprint(direct.state));

  const variableBounds = {
    'resolution-scale': [0.5, 2], 'working-set-gb': [1, 64],
    'texture-workset-gb': [0.5, 64], 'storage-free-space-gb': [0, 10000],
    'fan-curve': [0, 100], 'network-distance-km': [1, 5000],
  };
  const variableKeys = {
    'resolution-scale': 'resolutionScale', 'working-set-gb': 'workingSetGb',
    'texture-workset-gb': 'textureWorkingSetGb', 'storage-free-space-gb': 'storageFreeSpaceGb',
    'fan-curve': 'fanCurve', 'network-distance-km': 'networkDistanceKm',
  };
  let componentTransitions = 0, worldTransitions = 0, variableBoundaries = 0, variantTransitions = 0, mixedStateReplays = 0;
  for (const workload of workloads) {
    for (const seed of [1, 80801, 4294967295]) {
      const initial = engine.createComputerState(seed, workload, {
        pagingFile: { mode: 'custom', capacityGb: 8, commitChargeGb: 12 },
      });
      const pristine = structuredClone(initial);
      const components = Object.keys(initial.components);
      assert.equal(components.length, 13, 'review the command matrix when component coverage changes');
      for (const component of components) {
        const inspect = engine.applySimulationCommand(initial, { type: 'inspect', component });
        assert.ok(inspect.accepted, component + ' inspection');
        assert.deepEqual(inspect.state.components, initial.components, 'inspection does not change hardware');
        assert.equal(inspect.state.events.at(-1).component, component);
        const degraded = engine.applySimulationCommand(inspect.state, { type: 'degrade-component', component, amount: 65 });
        assert.ok(degraded.accepted, component + ' degradation');
        assert.equal(degraded.state.components[component].health, 35);
        const repaired = engine.applySimulationCommand(degraded.state, { type: 'repair-component', component });
        assert.ok(repaired.accepted, component + ' repair');
        assert.deepEqual(repaired.state.components[component], { installed: true, health: 100 });
        assert.equal(repaired.state.workloadId, workload);
        assert.equal(repaired.state.tick, initial.tick);
        for (const other of components.filter((id) => id !== component)) {
          assert.deepEqual(repaired.state.components[other], initial.components[other], 'repair must not alter ' + other);
        }
        componentTransitions += 3;
      }
      for (const world of ['overview', ...components]) {
        const switched = engine.applySimulationCommand(initial, { type: 'switch-world', world });
        assert.ok(switched.accepted, world + ' switch');
        assert.equal(switched.state.activeWorld, world);
        assert.deepEqual(switched.state.components, initial.components);
        assert.deepEqual(switched.state.variables, initial.variables);
        assert.equal(switched.state.workloadId, workload);
        assert.equal(switched.state.tick, initial.tick);
        worldTransitions++;
      }
      for (const [variable, [min, max]] of Object.entries(variableBounds)) {
        for (const value of [min, max]) {
          const command = { type: 'set-variable', variable, value };
          const result = engine.applySimulationCommand(initial, command);
          assert.ok(result.accepted, JSON.stringify(command));
          assert.equal(result.state.variables[variableKeys[variable]], value);
          assert.deepEqual(replayFormat.normalizeSimulationCommand(command), command);
          variableBoundaries++;
        }
        for (const value of [min - 0.01, max + 0.01, NaN, Infinity]) {
          const result = engine.applySimulationCommand(initial, { type: 'set-variable', variable, value });
          assert.equal(result.accepted, false, variable + ' must reject out-of-range input');
          assert.deepEqual(stripEvents(result.state), stripEvents(initial));
          variableBoundaries++;
        }
      }
      const variants = [
        ...['repeated', 'sequential', 'random'].flatMap((accessPattern) =>
          [false, true].flatMap((enabled) => ['cpu-cache-v1', 'cpu-cache-v2'].map((rulesVersion) =>
            ({ type: 'set-cpu-cache', enabled, cacheCapacityMb: 64, workingSetMb: 4096, accessPattern, rulesVersion })))),
        ...['high', 'normal'].map((backgroundPriority) => ({ type: 'set-process-scheduler', backgroundPriority })),
        ...['custom', 'system-managed'].flatMap((mode) => [0, 256].map((capacityGb) => ({ type: 'set-paging-file', mode, capacityGb }))),
        ...workloads.map((nextWorkload) => ({ type: 'set-workload', workload: nextWorkload })),
      ];
      for (const command of variants) {
        const result = engine.applySimulationCommand(initial, command);
        assert.ok(result.accepted, JSON.stringify(command));
        assert.deepEqual(replayFormat.normalizeSimulationCommand(command), command);
        assert.deepEqual(result.state.components, initial.components);
        variantTransitions++;
      }
      const mixed = [
        { type: 'degrade-component', component: 'cooling', amount: 65 },
        { type: 'switch-world', world: 'cpu' },
        { type: 'set-workload', workload: 'creator-4k' },
        { type: 'set-variable', variable: 'fan-curve', value: 25 },
        { type: 'inspect', component: 'cooling' },
        { type: 'repair-component', component: 'cooling' },
        { type: 'execute', command: 'rejected' },
      ].map((command, index) => ({ atTick: index * 3, command }));
      const serialized = JSON.parse(JSON.stringify(initial));
      const replay = engine.replaySimulationFrom(serialized, mixed, 24);
      let manual = initial;
      for (const item of mixed) {
        manual = engine.advanceSimulation(manual, item.atTick - manual.tick);
        manual = engine.applySimulationCommand(manual, item.command).state;
      }
      manual = engine.advanceSimulation(manual, 24 - manual.tick);
      assert.equal(replay.acceptedCommands, 6);
      assert.equal(replay.rejectedCommands, 1);
      assert.equal(engine.simulationFingerprint(replay.state), engine.simulationFingerprint(manual), 'serialized mixed replay must match live execution');
      mixedStateReplays++;
      assert.deepEqual(initial, pristine, 'matrix must not mutate the initial state');
    }
  }

  const report = { status: 'passed', workloads, seeds: 3, validCommandExamples: valid.length,
    invalidCommandExamples: invalid.length, accepted, rejected, deterministicReplays: replayed,
    componentTransitions, worldTransitions, variableBoundaries, variantTransitions, mixedStateReplays,
    legacyDispatch: true, replayNormalization: true, replayClockHz: [30, 60, 120, 144], replayClockBackgroundPause: true, scope: 'Current simulator command boundary across workloads. Mode-specific authority is checked by each mode verifier.' };
  if (process.argv.includes('--report')) {
    const directory = path.resolve('docs/evidence/2026-12-15/simulation-command-matrix');
    await mkdir(directory, { recursive: true });
    await writeFile(path.join(directory, 'report.json'), JSON.stringify(report, null, 2) + '\n');
  }
  console.log(JSON.stringify(report, null, 2));
