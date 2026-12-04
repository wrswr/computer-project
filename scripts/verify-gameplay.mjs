import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', optimizeDeps: { noDiscovery: true, include: [] } });

try {
  const [campaign, gameTypes, clinic, missions, engine, rules, towerDefense, localProgress, precision, freeLab, builderRules, hardware, bootEscape, clinicRecords, missionReplay] = await Promise.all([
    vite.ssrLoadModule('/src/content/campaign.ts'),
    vite.ssrLoadModule('/src/game/types.ts'),
    vite.ssrLoadModule('/src/simulation/clinic-scenarios.ts'),
    vite.ssrLoadModule('/src/game/adventure-mission.ts'),
    vite.ssrLoadModule('/src/simulation/engine.ts'),
    vite.ssrLoadModule('/src/game/adventure-rules.ts'),
    vite.ssrLoadModule('/src/simulation/tower-defense.ts'),
    vite.ssrLoadModule('/src/storage/local-progress.ts'),
    vite.ssrLoadModule('/src/game/precision-challenge.ts'),
    vite.ssrLoadModule('/src/game/free-lab-experiment.ts'),
    vite.ssrLoadModule('/src/simulation/build-compatibility.ts'),
    vite.ssrLoadModule('/src/content/hardware.ts'),
    vite.ssrLoadModule('/src/simulation/boot-escape.ts'),
    vite.ssrLoadModule('/src/game/clinic-record.ts'),
    vite.ssrLoadModule('/src/game/mission-replay.ts'),
  ]);

  const expectedSignals = {
    cooling: ['cpu-thermal-throttle'],
    cpu: ['cpu-bound'],
    gpu: ['gpu-bound', 'vram-pressure'],
    memory: ['memory-pressure'],
    storage: ['storage-saturation', 'storage-full'],
    psu: ['psu-power-limit'],
    motherboard: ['boot-chain-failure'],
    case: ['cpu-thermal-throttle'],
  };

  assert.equal(campaign.campaignCases.length, 14, 'campaign must contain all 14 cases');
  assert.equal(new Set(campaign.campaignCases.map((item) => item.id)).size, 14, 'case IDs must be unique');

  for (const gameCase of campaign.campaignCases) {
    const replacementId = gameCase.replacementPlan?.compatiblePartIds?.[0];
    const initial = clinic.createClinicSimulation(gameCase);
    const repaired = clinic.createClinicSimulation(gameCase, true, replacementId);
    const isBootCase = initial.workloadId === 'boot-check';
    const roots = gameTypes.getRootCauses(gameCase);
    const rootEvidence = isBootCase
      ? initial.metrics.bootStatus !== '就绪' && initial.activeSignals.includes('boot-chain-failure')
      : roots.every((root) => initial.activeSignals.some((signal) => expectedSignals[root]?.includes(signal)));
    const repairPassed = isBootCase
      ? repaired.metrics.bootStatus === '就绪'
      : repaired.metrics.fps >= gameCase.targetFps;

    assert.ok(rootEvidence, `${gameCase.id}: expected signals for every root cause (${roots.join(', ')})`);
    assert.ok(repairPassed, `${gameCase.id}: repair did not pass its ${isBootCase ? 'boot' : 'FPS'} contract`);
    assert.equal(repaired.activeSignals.length, 0, `${gameCase.id}: repair left active fault signals`);
  }

  const byId = Object.fromEntries(campaign.campaignCases.map((item) => [item.id, item]));
  const clinicRecordsForCases = campaign.campaignCases.map((gameCase, caseIndex) => {
    const componentIds = [...new Set(gameCase.choices.map(({ id }) => id))];
    const roots = gameTypes.getRootCauses(gameCase);
    assert.ok(roots.every((id) => componentIds.includes(id)), `${gameCase.id}: every report root must be interactively diagnosable`);
    for (const id of componentIds) {
      const condition = gameCase.componentConditions[id] ?? 'normal';
      const part = gameCase.partReadings[id];
      assert.ok(['root', 'complication', 'normal'].includes(condition), `${gameCase.id}/${id}: report state must be classified`);
      assert.ok(part?.role && part.currentConfiguration && part.normalReference && part.causeExplanation && part.treatmentAdvice,
        `${gameCase.id}/${id}: case dossier needs configuration, reference, causal explanation and treatment advice`);
    }

    const replacementId = gameCase.replacementPlan?.compatiblePartIds[0];
    const installedPart = gameCase.replacementPlan && replacementId
      ? hardware.hardwareCatalog[gameCase.replacementPlan.category].find(({ id }) => id === replacementId)
      : undefined;
    assert.equal(Boolean(gameCase.replacementPlan), Boolean(installedPart), `${gameCase.id}: any replacement case must resolve an actual catalog part`);
    const before = clinic.createClinicSimulation(gameCase);
    const after = clinic.createClinicSimulation(gameCase, true, replacementId);
    const record = clinicRecords.createClinicCaseRecord({
      gameCase,
      parts: componentIds.map((id) => {
        const condition = gameCase.componentConditions[id] ?? 'normal';
        const reading = gameCase.partReadings[id];
        return {
          id,
          condition,
          role: reading.role,
          beforeReading: clinic.readClinicPart(gameCase, id, before).initial,
          afterReading: clinic.readClinicPart(gameCase, id, after, replacementId).repaired,
          explanation: reading.causeExplanation,
        };
      }),
      before: before.metrics,
      after: after.metrics,
      score: 92,
      wrongGuesses: caseIndex % 2,
      ...(installedPart ? { installedPart: { id: installedPart.id, name: installedPart.name, summary: installedPart.summary } } : {}),
      completedAt: 1764700000123 + caseIndex,
    });
    assert.deepEqual(record.parts.filter((part) => part.condition === 'root').map((part) => part.id), roots,
      `${gameCase.id}: persisted report must preserve every required root`);
    assert.deepEqual(clinicRecords.normalizeClinicCaseRecord(record), record, `${gameCase.id}: case report must round-trip through its validator`);
    return record;
  });
  assert.equal(clinicRecordsForCases.length, 14, 'all 14 authored cases must produce a valid clinic report');
  const clinicRecord = clinicRecordsForCases[0];
  assert.deepEqual(clinicRecords.normalizeClinicCaseRecord(clinicRecord), clinicRecord, 'clinic causal report must round-trip through its validator');
  assert.equal(clinicRecords.normalizeClinicCaseRecord({ ...clinicRecord, metrics: { ...clinicRecord.metrics, before: { ...clinicRecord.metrics.before, fps: Infinity } } }), null, 'clinic report must reject non-finite simulation metrics');
  assert.equal(clinicRecords.normalizeClinicCaseRecord({ ...clinicRecord, parts: [{ ...clinicRecord.parts[0], id: 'unknown' }] }), null, 'clinic report must reject unknown part IDs');
  const boundedClinicRecords = clinicRecords.normalizeClinicCaseRecords(Array.from({ length: 75 }, (_, index) => ({
    ...clinicRecord, id: `${clinicRecord.id}-${index}`, completedAt: clinicRecord.completedAt + index,
  })));
  assert.equal(boundedClinicRecords.length, clinicRecords.MAX_CLINIC_RECORDS, 'clinic history must enforce its global save-size bound');
  assert.equal(boundedClinicRecords[0].id, `${clinicRecord.id}-5`, 'clinic history must retain the most recent bounded records');
  const pc014Before = clinic.createClinicSimulation(byId['PC-014']);
  const pc014After = clinic.createClinicSimulation(byId['PC-014'], true);
  assert.ok(pc014Before.metrics.gpuUtilization < 40, 'cooling fault must leave the GPU waiting behind CPU thermal throttling');
  assert.ok(pc014After.metrics.gpuUtilization > pc014Before.metrics.gpuUtilization, 'cooling repair must restore GPU work delivery');
  assert.ok(clinic.createClinicSimulation(byId['PC-044']).activeSignals.includes('memory-pressure'), 'low RAM case must expose memory pressure');
  assert.ok(clinic.createClinicSimulation(byId['PC-044']).activeSignals.includes('storage-saturation'), 'low RAM case must show paging pressure on storage');
  assert.ok(clinic.createClinicSimulation(byId['PC-088']).activeSignals.includes('storage-full'), 'full system disk case must expose write failure');
  assert.ok(clinic.createClinicSimulation(byId['PC-088']).activeSignals.includes('memory-pressure'), 'full system disk case must expose paging symptoms');
  assert.ok(clinic.createClinicSimulation(byId['PC-089']).activeSignals.includes('vram-pressure'), 'VRAM case must expose GPU memory pressure');
  assert.ok(clinic.createClinicSimulation(byId['PC-089']).activeSignals.includes('memory-pressure'), 'VRAM overflow must propagate to system memory');
  const pc091Before = clinic.createClinicSimulation(byId['PC-091']);
  const pc091After = clinic.createClinicSimulation(byId['PC-091'], true, byId['PC-091'].replacementPlan.compatiblePartIds[0]);
  assert.ok(pc091Before.metrics.cpuUtilization >= 95 && pc091Before.metrics.gpuUtilization < 30, 'CPU tier case must show saturated CPU and waiting GPU');
  assert.ok(pc091After.metrics.fps >= byId['PC-091'].targetFps, 'CPU tier upgrade must meet the FPS contract');
  assert.equal(clinic.createClinicSimulation(byId['PC-091'], true, 'cpu-r5-7500f').activeSignals.length > 0, true,
    'a CPU for the wrong socket must not clear the clinic fault');
  assert.equal(campaign.isCaseUnlocked('PC-044', [], ['PC-014', 'PC-021', 'PC-032']), true, 'existing save path to PC-044 must remain valid');
  assert.equal(campaign.isCaseUnlocked('PC-091', [], ['PC-014', 'PC-021', 'PC-032']), true, 'PC-091 must unlock after the CPU chapter');
  assert.equal(campaign.isCaseUnlocked('PC-091', [], ['PC-014', 'PC-021']), false, 'PC-091 must remain locked until its prerequisite is complete');
  for (const [caseId, roots] of Object.entries({
    'PC-101': ['memory', 'storage'],
    'PC-102': ['cooling', 'psu'],
    'PC-103': ['cpu', 'gpu'],
  })) {
    const gameCase = byId[caseId];
    assert.deepEqual(gameTypes.getRootCauses(gameCase), roots, `${caseId}: diagnosis must require every parallel root`);
    assert.ok(roots.every((id) => gameCase.componentConditions[id] === 'root'), `${caseId}: every selected cause must be marked as a root`);
    assert.ok(gameCase.componentConditions.memory !== 'root' || roots.includes('memory'), `${caseId}: memory must not mislabel a complication as a root`);
    assert.equal(clinic.createClinicSimulation(gameCase, true).activeSignals.length, 0, `${caseId}: all root repairs must clear the simulation`);
  }
  assert.equal(campaign.isCaseUnlocked('PC-101', [], ['PC-066', 'PC-083']), true, 'first combined case must unlock after chapter 4');
  assert.equal(campaign.isCaseUnlocked('PC-102', [], ['PC-066', 'PC-083', 'PC-101']), true, 'second combined case must unlock sequentially');
  assert.equal(campaign.isCaseUnlocked('PC-103', [], ['PC-066', 'PC-083', 'PC-101']), false, 'final combined case must require the previous challenge');

  const freeLabBaseline = engine.createComputerState(72108, 'creator-4k');
  const freeLabCommands = [{ type: 'set-variable', variable: 'fan-curve', value: 100 }];
  const freeLabComparison = freeLab.replayFreeLabExperiment(freeLabBaseline, freeLabCommands, 3);
  const freeLabRepeat = freeLab.replayFreeLabExperiment(freeLabBaseline, freeLabCommands, 3);
  assert.equal(freeLabComparison.control.tick, freeLabComparison.candidate.tick, 'A/B experiment must advance both systems for the same ticks');
  assert.equal(freeLabComparison.control.elapsedMs, freeLabComparison.candidate.elapsedMs, 'A/B experiment must use identical elapsed time');
  assert.ok(freeLabComparison.candidate.metrics.cpuTemperature < freeLabComparison.control.metrics.cpuTemperature, 'higher fan curve must reduce CPU temperature under the same 4K load');
  assert.equal(freeLabComparison.candidateFingerprint, freeLabRepeat.candidateFingerprint, 'B experiment replay must reproduce its state fingerprint');
  assert.throws(() => freeLab.replayFreeLabExperiment(freeLabBaseline, [{ type: 'teleport' }], 3), /无效命令/, 'tampered experiment command must be rejected');
  assert.throws(() => freeLab.replayFreeLabExperiment(freeLabBaseline, freeLabCommands, 0), /运行时长/, 'zero-duration experiment must be rejected');

  assert.equal(missions.adventureMissions.length, 13, 'campaign must contain 13 adventure worlds');
  const adventureResults = {};
  for (const approach of ['full', 'field-patch']) {
    let computer = engine.createComputerState(51029, 'game-1080p');
    const results = [];

    for (const mission of missions.adventureMissions) {
      const startTick = computer.tick;
      const scanRoute = mission.scanRoute ?? [mission.component];
      let state = rules.startAdventureMission(computer, mission);
      state = engine.advanceSimulation(state, rules.droneMovesAlongRoute([0, 0], scanRoute) * rules.droneMoveTicks);

      for (const component of scanRoute) {
        state = engine.advanceSimulation(state, rules.simulationStepTicks);
        state = engine.applySimulationCommand(state, { type: 'inspect', component }).state;
      }

      state = engine.advanceSimulation(state, rules.simulationStepTicks);
      const cause = rules.identifyMissionCause(state);
      for (const command of rules.missionApproachCommands(mission, approach)) {
        state = engine.applySimulationCommand(state, command).state;
      }
      state = engine.advanceSimulation(state, approach === 'full' ? rules.fullRepairTicks : rules.fieldPatchTicks);

      const contract = rules.evaluateMissionContract(mission, state);
      const elapsedTicks = state.tick - startTick;
      const windowTicks = rules.missionWindowTicksForRoute(scanRoute);
      const estimatedTicks = rules.estimateMissionActionTicks(scanRoute, approach);
      const passed = cause === mission.expected && rules.missionSignalsCleared(state) && contract.passed && elapsedTicks <= windowTicks && elapsedTicks === estimatedTicks;
      assert.ok(passed, `${mission.world}/${approach}: cause=${cause}, contract=${contract.current}, signals=${state.activeSignals}, time=${elapsedTicks}/${windowTicks}`);

      results.push({ world: mission.world, elapsedTicks, windowTicks, contract: contract.current });
      computer = state;
    }

    adventureResults[approach] = results;
  }

  let defense = towerDefense.createTowerDefenseState();
  const acceptDefenseAction = (result, label) => {
    assert.equal(result.accepted, true, `tower defense action rejected: ${label} (${result.reason ?? 'no reason'})`);
    defense = result.state;
  };
  acceptDefenseAction(towerDefense.setInitialDefenseNode(defense, 0, 'memory'), 'deploy memory');
  acceptDefenseAction(towerDefense.setInitialDefenseNode(defense, 1, 'storage'), 'deploy storage');
  acceptDefenseAction(towerDefense.setInitialDefenseNode(defense, 2, 'cpu'), 'deploy CPU');
  acceptDefenseAction(towerDefense.resolveTowerDefenseWave(defense), 'resolve wave 1');
  acceptDefenseAction(towerDefense.reconfigureDefenseNode(defense, 1, { type: 'upgrade' }), 'upgrade storage');
  acceptDefenseAction(towerDefense.resolveTowerDefenseWave(defense), 'resolve wave 2');
  acceptDefenseAction(towerDefense.reconfigureDefenseNode(defense, 0, { type: 'replace', lane: 'gpu' }), 'adapt to rendering wave');
  acceptDefenseAction(towerDefense.resolveTowerDefenseWave(defense), 'resolve wave 3');
  acceptDefenseAction(towerDefense.reconfigureDefenseNode(defense, 2, { type: 'replace', lane: 'cooling' }), 'adapt to thermal wave');
  acceptDefenseAction(towerDefense.resolveTowerDefenseWave(defense), 'resolve wave 4');
  acceptDefenseAction(towerDefense.reconfigureDefenseNode(defense, 2, { type: 'replace', lane: 'psu' }), 'adapt to power wave');
  acceptDefenseAction(towerDefense.resolveTowerDefenseWave(defense), 'resolve wave 5');
  assert.equal(defense.won, true, 'a wave-specific strategy must be able to defend the core through all five waves');
  assert.equal(defense.outcomes.length, 5, 'winning defense must contain five wave outcomes');
  const defenseReplay = towerDefense.createTowerDefenseReplay(defense);
  const defenseReplayResult = towerDefense.replayTowerDefense(defenseReplay);
  assert.equal(defenseReplayResult.accepted, true, 'full tower command log must replay under its rules version');
  assert.equal(defenseReplayResult.matchesFinalState, true, 'tower replay must reproduce the full final-state fingerprint');
  assert.equal(defenseReplayResult.state.score, defense.score, 'tower replay must reproduce the final score');
  const invalidDefenseReplay = {
    ...defenseReplay,
    commands: defenseReplay.commands.map((command, index) => index === 0 ? { ...command, slot: 9 } : command),
  };
  assert.equal(towerDefense.replayTowerDefense(invalidDefenseReplay).accepted, false, 'invalid replay commands must be rejected');
  const unknownDefenseReplay = { ...defenseReplay, commands: [{ type: 'teleport' }, ...defenseReplay.commands.slice(1)] };
  assert.equal(towerDefense.replayTowerDefense(unknownDefenseReplay).accepted, false, 'unknown replay command types must be rejected');
  assert.equal(towerDefense.replayTowerDefense({ ...defenseReplay, finalFingerprint: 'tampered' }).matchesFinalState, false, 'replay must detect a changed final-state fingerprint');
  assert.equal(towerDefense.replayTowerDefense({ ...defenseReplay, rulesVersion: 'pc-world-defense-1' }).accepted, false, 'unknown replay rule versions must be rejected');
  const normalizedReplay = towerDefense.normalizeTowerDefenseReplay(defenseReplay);
  assert.ok(normalizedReplay, 'completed defense replay must pass the persisted replay validator');
  assert.equal(towerDefense.normalizeTowerDefenseReplay({ ...defenseReplay, finalFingerprint: 'tampered' }), null, 'corrupt replay must not enter the save');

  const oldSave = localProgress.normalizePlayerProgress({
    schemaVersion: 12,
    lastCaseId: 'PC-014',
    completedCaseIds: [],
    bestScores: {},
    completionCounts: {},
    towerDefenseBestScore: defense.score,
    towerDefenseWins: 1,
  });
  assert.equal(oldSave?.schemaVersion, 19, 'v12 progress must migrate to the current v19 schema');
  assert.equal(oldSave?.towerDefenseBestReplay, null, 'legacy tower defense scores must remain valid without historical replay data');
  assert.deepEqual(oldSave?.clinicCaseRecords, [], 'pre-v16 progress must migrate without fabricated clinic history');

  const cpuMission = missions.adventureMissions.find(({ world }) => world === 'cpu');
  const initialAdventureState = engine.createComputerState(61701, 'game-1080p');
  const versionedMissionReplay = {
    missionId: 'cpu', contentVersion: 'campaign-1.3.0', missionSnapshot: cpuMission,
    score: 100, approach: 'full', initialState: initialAdventureState, commands: [], actions: [],
    finalTick: initialAdventureState.tick, finalFingerprint: engine.simulationFingerprint(initialAdventureState), createdAt: 1764700000125,
  };
  const normalizedMissionReplays = missionReplay.normalizeWorldMissionReplays({ cpu: versionedMissionReplay });
  assert.equal(normalizedMissionReplays.cpu?.contentVersion, 'campaign-1.3.0', 'adventure replay must retain the content version used for the run');
  assert.deepEqual(normalizedMissionReplays.cpu?.missionSnapshot, cpuMission, 'adventure replay must retain the complete mission configuration');
  assert.equal(missionReplay.normalizeWorldMissionReplays({
    cpu: { ...versionedMissionReplay, missionSnapshot: { ...cpuMission, variable: { name: '__proto__', value: 1 } } },
  }).cpu, undefined, 'malformed mission variables must be rejected without throwing');
  const legacyMissionReplay = { ...versionedMissionReplay };
  delete legacyMissionReplay.contentVersion;
  delete legacyMissionReplay.missionSnapshot;
  const normalizedLegacyMissionReplay = missionReplay.normalizeWorldMissionReplays({ cpu: legacyMissionReplay });
  assert.equal(normalizedLegacyMissionReplay.cpu?.contentVersion, undefined, 'legacy adventure replay without a mission snapshot must remain readable');
  const migratedMissionReplay = localProgress.normalizePlayerProgress({
    schemaVersion: 17, lastCaseId: 'PC-014', completedCaseIds: [], bestScores: {}, completionCounts: {},
    worldMissionReplays: { cpu: legacyMissionReplay },
  });
  assert.equal(migratedMissionReplay?.schemaVersion, 19, 'v17 progress must migrate to v19');
  assert.ok(migratedMissionReplay?.worldMissionReplays.cpu, 'v17 saves must keep valid legacy adventure replays');
  const versionedMissionSave = localProgress.normalizePlayerProgress({
    schemaVersion: 18, lastCaseId: 'PC-014', completedCaseIds: [], bestScores: {}, completionCounts: {},
    worldMissionReplays: { cpu: versionedMissionReplay },
  });
  assert.deepEqual(versionedMissionSave?.worldMissionReplays.cpu, versionedMissionReplay, 'v18 save normalization must preserve the published adventure mission snapshot');

  const clinicRecordSave = localProgress.normalizePlayerProgress({
    schemaVersion: 16,
    lastCaseId: 'PC-014',
    completedCaseIds: ['PC-014'],
    bestScores: { 'PC-014': 92 },
    completionCounts: { 'PC-014': 1 },
    clinicCaseRecords: clinicRecordsForCases,
  });
  assert.deepEqual(clinicRecordSave?.clinicCaseRecords, clinicRecordsForCases, 'all 14 validated clinic histories must survive save normalization');
  const corruptedClinicRecordSave = localProgress.normalizePlayerProgress({
    schemaVersion: 16,
    lastCaseId: 'PC-014',
    completedCaseIds: ['PC-014'],
    bestScores: { 'PC-014': 92 },
    completionCounts: { 'PC-014': 1 },
    clinicCaseRecords: [{ ...clinicRecord, metrics: { ...clinicRecord.metrics, after: { ...clinicRecord.metrics.after, gpuUtilization: NaN } } }],
  });
  assert.deepEqual(corruptedClinicRecordSave?.clinicCaseRecords, [], 'corrupted clinic history must be discarded while player progress is retained');
  const replaySave = localProgress.normalizePlayerProgress({
    schemaVersion: 14,
    lastCaseId: 'PC-014',
    completedCaseIds: [],
    bestScores: {},
    completionCounts: {},
    towerDefenseBestScore: defense.score,
    towerDefenseWins: 1,
    towerDefenseBestReplay: normalizedReplay,
  });
  assert.deepEqual(replaySave?.towerDefenseBestReplay, normalizedReplay, 'validated best replay must survive save normalization');
  const corruptedReplaySave = localProgress.normalizePlayerProgress({
    schemaVersion: 14,
    lastCaseId: 'PC-014',
    completedCaseIds: [],
    bestScores: {},
    completionCounts: {},
    towerDefenseBestScore: defense.score,
    towerDefenseWins: 1,
    towerDefenseBestReplay: { ...defenseReplay, finalFingerprint: 'tampered' },
  });
  assert.equal(corruptedReplaySave?.towerDefenseBestReplay, null, 'corrupted replay must be discarded while player progress is retained');
  const mismatchedReplaySave = localProgress.normalizePlayerProgress({
    schemaVersion: 14,
    lastCaseId: 'PC-014',
    completedCaseIds: [],
    bestScores: {},
    completionCounts: {},
    towerDefenseBestScore: defense.score + 1,
    towerDefenseWins: 1,
    towerDefenseBestReplay: normalizedReplay,
  });
  assert.equal(mismatchedReplaySave?.towerDefenseBestReplay, null, 'replay score must match the persisted best score');

  const bootScenario = bootEscape.bootEscapeScenarioForCompletion(0);
  const bootActions = [];
  for (const [index, step] of bootScenario.steps.entries()) {
    if (index === 0) bootActions.push({ stepId: step.id, kind: 'answer', optionId: step.options.find((option) => option.id !== step.correctOptionId).id, correct: false });
    if (index === 1) bootActions.push({ stepId: step.id, kind: 'hint', optionId: null, correct: true });
    bootActions.push({ stepId: step.id, kind: 'answer', optionId: step.correctOptionId, correct: true });
  }
  const bootRun = bootEscape.normalizeBootEscapeRun({
    id: 'boot-run-0001',
    rulesVersion: bootEscape.BOOT_ESCAPE_RULES_VERSION,
    scenarioId: bootScenario.id,
    score: bootEscape.calculateBootEscapeScore(1, 1),
    wrongAnswers: 1,
    hintsUsed: 1,
    actions: bootActions,
    createdAt: 1764700000000,
  });
  assert.ok(bootRun, 'a completed ordered startup run must pass replay validation');
  assert.equal(bootEscape.normalizeBootEscapeRun({ ...bootRun, actions: [bootRun.actions[1], bootRun.actions[0], ...bootRun.actions.slice(2)] }), null, 'replay validator must reject actions after a stage has already passed');
  const bootMachineStart = bootEscape.createBootEscapeMachine(engine.createComputerState(70501, 'game-1080p'), 1);
  assert.equal(bootMachineStart.workloadId, 'boot-check', 'startup mission must use the boot workload');
  assert.equal(bootMachineStart.metrics.bootStatus, '主板自检失败', 'DRAM POST failure must block the first startup stage');
  const expectedBootStatuses = ['固件检查失败', '未找到启动设备', '未找到启动设备', '驱动未就绪', '就绪', '就绪'];
  let bootMachine = bootMachineStart;
  for (let index = 0; index < expectedBootStatuses.length; index += 1) {
    bootMachine = bootEscape.restoreBootEscapeStage(bootMachine, index);
    assert.equal(bootMachine.metrics.bootStatus, expectedBootStatuses[index], 'repair stage ' + index + ' must reveal the next boot-chain result');
    assert.equal(bootMachine.activeWorld, ['memory', 'firmware', 'storage', 'operatingSystem', 'driver', 'display'][index], 'repair stage must switch the shared virtual-machine focus');
  }
  const bootSave = localProgress.normalizePlayerProgress({
    schemaVersion: 15,
    lastCaseId: 'PC-014',
    completedCaseIds: [],
    bestScores: {},
    completionCounts: {},
    bootEscapeBestScore: bootRun.score,
    bootEscapeCompletions: 1,
    bootEscapeRuns: [bootRun],
  });
  assert.deepEqual(bootSave?.bootEscapeRuns, [bootRun], 'validated boot records must survive local progress normalization');
  const preBootReplaySave = localProgress.normalizePlayerProgress({
    schemaVersion: 14, lastCaseId: 'PC-014', completedCaseIds: [], bestScores: {}, completionCounts: {},
    bootEscapeRuns: [bootRun],
  });
  assert.deepEqual(preBootReplaySave?.bootEscapeRuns, [], 'pre-v15 saves must migrate without accepting unknown boot replay data');
  const preClinicRecordsSave = localProgress.normalizePlayerProgress({
    schemaVersion: 15, lastCaseId: 'PC-014', completedCaseIds: ['PC-014'], bestScores: { 'PC-014': 92 }, completionCounts: { 'PC-014': 1 },
    bootEscapeRuns: [bootRun], clinicCaseRecords: [clinicRecord],
  });
  assert.deepEqual(preClinicRecordsSave?.bootEscapeRuns, [bootRun], 'v15 startup replays must survive the next save migration');
  assert.deepEqual(preClinicRecordsSave?.clinicCaseRecords, [], 'pre-v16 saves must migrate without fabricated clinic history');

  const migratedSchemaVersions = [];
  for (let schemaVersion = 1; schemaVersion <= 19; schemaVersion += 1) {
    const migrated = localProgress.normalizePlayerProgress({
      schemaVersion,
      lastCaseId: 'PC-014',
      completedCaseIds: ['PC-014'],
      bestScores: { 'PC-014': 92 },
      completionCounts: { 'PC-014': 2 },
      tutorialCompleted: true,
      builderCompleted: true,
      completedLessonIds: ['lesson-core'],
      builderCompletedChallengeIds: ['BUILD-1080P-001'],
      completedWorldMissionIds: ['cpu'],
      towerDefenseBestScore: 75,
      towerDefenseWins: 2,
      bootEscapeBestScore: 70,
      bootEscapeCompletions: 1,
      worldMissionReplays: { cpu: legacyMissionReplay },
      bootEscapeRuns: [bootRun],
      clinicCaseRecords: [clinicRecord],
    });
    assert.ok(migrated, 'v' + schemaVersion + ' progress must be accepted by the migration path');
    assert.equal(migrated.schemaVersion, 19, 'v' + schemaVersion + ' progress must normalize to current schema v19');
    assert.deepEqual(migrated.completedCaseIds, ['PC-014'], 'v' + schemaVersion + ' must retain completed cases');
    assert.deepEqual(migrated.bestScores, { 'PC-014': 92 }, 'v' + schemaVersion + ' must retain case scores');
    assert.deepEqual(migrated.completionCounts, { 'PC-014': 2 }, 'v' + schemaVersion + ' must retain completion counts');
    assert.equal(migrated.tutorialCompleted, schemaVersion >= 2, 'tutorial completion must respect its introduction version');
    assert.equal(migrated.builderCompleted, schemaVersion >= 3, 'builder completion must respect its introduction version');
    assert.deepEqual(migrated.completedLessonIds, schemaVersion >= 4 ? ['lesson-core'] : [], 'lesson progress must respect its introduction version');
    assert.deepEqual(migrated.builderCompletedChallengeIds, schemaVersion >= 3 ? ['BUILD-1080P-001'] : [], 'legacy builder completion must migrate to the base challenge');
    assert.deepEqual(migrated.completedWorldMissionIds, schemaVersion >= 9 ? ['cpu'] : [], 'adventure progress must respect its introduction version');
    assert.equal(migrated.towerDefenseBestScore, schemaVersion >= 10 ? 75 : 0, 'defense results must respect their introduction version');
    assert.equal(migrated.bootEscapeBestScore, schemaVersion >= 11 ? 70 : 0, 'startup results must respect their introduction version');
    assert.equal(Boolean(migrated.worldMissionReplays.cpu), schemaVersion >= 12, 'adventure replays must respect their introduction version');
    assert.deepEqual(migrated.bootEscapeRuns, schemaVersion >= 15 ? [bootRun] : [], 'startup replays must respect their introduction version');
    assert.deepEqual(migrated.clinicCaseRecords, schemaVersion >= 16 ? [clinicRecord] : [], 'clinic records must respect their introduction version');
    migratedSchemaVersions.push(schemaVersion);
  }

  const { fetchLatestModeCatalog } = await vite.ssrLoadModule('/src/storage/content-release.ts');
  const version = 'campaign-1.3.0';
  const contentFolder = new URL('../content/' + version + '/', import.meta.url);
  const bootManifest = JSON.parse(await readFile(new URL('manifest.json', contentFolder), 'utf8'));
  const publishedBoot = new Map();
  for (const world of bootManifest.worlds.filter((world) => world.type === 'boot-escape')) {
    publishedBoot.set(world.id, {
      contentVersion: version, worldId: world.id, contentHash: world.sha256,
      document: JSON.parse(await readFile(new URL(world.contentFile, contentFolder), 'utf8')),
    });
  }
  const bootIds = bootEscape.bootEscapeScenarios.map(({ id }) => 'boot-' + id);
  const loadBoot = () => fetchLatestModeCatalog('boot-escape', bootIds, (document, id) =>
    bootEscape.parsePlayableBootScenario(document, id.slice(5)));
  const originalFetch = globalThis.fetch;
  let manifestRequests = 0;
  try {
    globalThis.fetch = async (url) => {
      if (url === '/api/content/latest') {
        manifestRequests += 1;
        return Response.json({ release: { content_version: version, manifest_json: bootManifest } });
      }
      const world = publishedBoot.get(url.split('/').at(-1));
      return world ? Response.json(world) : new Response(null, { status: 404 });
    };
    const published = await loadBoot();
    assert.equal(manifestRequests, 1, 'both variants must use one release selection');
    assert.deepEqual(published?.entries, bootEscape.bootEscapeScenarios, 'released scenarios must map to their built-in rotation positions');
    const updated = publishedBoot.get(bootIds[0]).document.scenario;
    updated.steps[0].options.find(({ id }) => id === updated.steps[0].correctOptionId).id = 'revision-option';
    updated.steps[0].correctOptionId = 'revision-option';
    const revised = await loadBoot();
    assert.equal(revised.entries[0].steps[0].correctOptionId, 'revision-option');
    const versionedRun = bootEscape.normalizeBootEscapeRun({
      ...bootRun, id: 'boot-run-versioned', contentVersion: revised.contentVersion, scenarioSnapshot: revised.entries[0],
      actions: bootRun.actions.map((action) => action.stepId === updated.steps[0].id && action.correct
        ? { ...action, optionId: 'revision-option' } : action),
    });
    assert.ok(versionedRun, 'a changed option ID must validate against the recorded content');
    assert.deepEqual(localProgress.normalizePlayerProgress({ ...bootSave, bootEscapeRuns: [versionedRun, bootRun] }).bootEscapeRuns,
      [versionedRun, bootRun], 'published and built-in runs must survive save round-trips together');
    assert.equal(bootEscape.normalizeBootEscapeRun({ ...versionedRun, scenarioSnapshot: undefined }), null);
    updated.steps.reverse();
    assert.equal(await loadBoot(), null, 'unsupported hardware ordering must fall back as a whole');
    updated.steps.reverse();
    publishedBoot.get(bootIds[1]).contentHash = '0'.repeat(64);
    assert.equal(await loadBoot(), null, 'one mismatched document must invalidate the entire release for this mode');
  } finally {
    globalThis.fetch = originalFetch;
  }

  const vramChallenge = hardware.buildChallenges.find(({ id }) => id === 'BUILD-VRAM-003');
  assert.ok(vramChallenge, 'the VRAM progression challenge must be present');
  const sharedBuild = {
    operatingSystem: 'os-training-64',
    cpu: 'cpu-r5-7500f',
    motherboard: 'board-b650m-d5',
    storage: 'storage-nvme-1tb',
    cooler: 'cooler-stock',
    psu: 'psu-650',
    case: 'case-mid-tower',
  };
  const eightGbVramSixteenGbRam = builderRules.evaluateBuild({
    ...sharedBuild, memory: 'memory-ddr5-16', gpu: 'gpu-rtx-4060',
  }, vramChallenge);
  const eightGbVramThirtyTwoGbRam = builderRules.evaluateBuild({
    ...sharedBuild, memory: 'memory-ddr5-32', gpu: 'gpu-rtx-4060',
  }, vramChallenge);
  const highFpsBuild = builderRules.evaluateBuild({
    operatingSystem: 'os-training-64', cpu: 'cpu-i5-12400f', motherboard: 'board-b660m-d4', memory: 'memory-ddr4-32',
    gpu: 'gpu-rtx-4060', storage: 'storage-nvme-1tb', cooler: 'cooler-stock', psu: 'psu-650', case: 'case-mid-tower',
  }, hardware.starterBuildChallenge);
  const creatorSelection = {
    operatingSystem: 'os-training-64', cpu: 'cpu-r5-7500f', motherboard: 'board-b650m-d5', memory: 'memory-ddr5-32',
    gpu: 'gpu-rtx-3050', storage: 'storage-nvme-2tb', cooler: 'cooler-stock', psu: 'psu-650', case: 'case-mid-tower',
  };
  const creatorBuild = builderRules.evaluateBuild(creatorSelection, hardware.graduationChallenge);
  const legacyCreatorBuild = builderRules.evaluateBuild(
    { ...creatorSelection, psu: 'psu-450' },
    hardware.graduationChallenge,
    1,
  );
  const twelveGbVramBuild = builderRules.evaluateBuild({
    ...sharedBuild, memory: 'memory-ddr5-16', gpu: 'gpu-virtual-12gb',
  }, vramChallenge);
  assert.ok(eightGbVramSixteenGbRam.issues.some(({ id }) => id === 'vram-target'), '8 GB VRAM must not satisfy a 12 GB texture workload');
  assert.ok(eightGbVramThirtyTwoGbRam.issues.some(({ id }) => id === 'vram-target'), 'adding system RAM must not satisfy the VRAM requirement');
  assert.ok(!eightGbVramThirtyTwoGbRam.issues.some(({ id }) => id === 'memory-target'), '32 GB system RAM already meets the separate RAM requirement');
  assert.ok(highFpsBuild.passed, 'a suitable high-FPS build should remain deliverable despite a non-blocking balance insight');
  assert.ok(highFpsBuild.insights.some(({ id }) => id === 'gpu-heavy-cpu-gap'), 'a GPU-heavy task should surface a CPU/GPU balance insight');
  assert.ok(creatorBuild.passed, 'a suitable creator build should remain deliverable despite a non-blocking balance insight');
  assert.ok(creatorBuild.insights.some(({ id }) => id === 'cpu-heavy-gpu-gap'), 'a CPU-heavy task should surface the reverse balance insight');
  assert.ok(!builderRules.evaluateBuild(
    { ...creatorSelection, psu: 'psu-450' },
    hardware.graduationChallenge,
  ).passed, 'the current RTX 3050 model must respect its 550 W vendor recommendation');
  assert.equal(legacyCreatorBuild.passed, true, 'version 1 build snapshots must retain the original 450 W RTX 3050 rule');
  assert.equal(hardware.getHardwarePart('gpu', 'gpu-rtx-3050').lengthMm, 212, 'current RTX 3050 length must match the MSI board spec');
  assert.equal(hardware.getHardwarePart('gpu', 'gpu-rtx-3050', 1).lengthMm, 242, 'legacy build replays must retain the previous modeled RTX 3050 length');
  assert.equal(hardware.getHardwarePart('gpu', 'gpu-rtx-4060').lengthMm, 199, 'current RTX 4060 length must match the selected MSI board');
  assert.equal(hardware.getHardwarePart('gpu', 'gpu-rx-7600').lengthMm, 204, 'current RX 7600 length must match AMD reference specs');
  assert.equal(hardware.graduationChallenge.scoreModelVersion, 2, 'new creator challenge must identify its scoring rules version');
  const legacyScoringBuild = builderRules.evaluateBuild({
    ...creatorSelection,
  }, { ...hardware.graduationChallenge, minCpuTier: 3, efficiencyReferencePowerW: 420, scoreModelVersion: 1 });
  assert.equal(legacyScoringBuild.score, 100, 'legacy threshold-only scoring must remain available for old snapshots');
  const efficientCreatorBuild = builderRules.evaluateBuild({
    ...creatorSelection, gpu: 'gpu-rtx-4060', psu: 'psu-650', cooler: 'cooler-tower',
  }, hardware.graduationChallenge);
  assert.ok(efficientCreatorBuild.passed, 'a higher-headroom creator configuration should remain deliverable');
  assert.ok(efficientCreatorBuild.score > creatorBuild.score, 'creator scoring must reward useful performance, cooling, and power headroom over the minimum pass');
  const creatorScores = new Set();
  const creatorCategories = Object.keys(hardware.hardwareCatalog);
  const enumerateCreatorBuilds = (index, selection) => {
    if (index === creatorCategories.length) {
      const candidate = builderRules.evaluateBuild(selection, hardware.graduationChallenge);
      if (candidate.passed) creatorScores.add(candidate.score);
      return;
    }
    const category = creatorCategories[index];
    for (const part of hardware.hardwareCatalog[category]) enumerateCreatorBuilds(index + 1, { ...selection, [category]: part.id });
  };
  enumerateCreatorBuilds(0, {});
  assert.ok(creatorScores.size >= 4, 'graduation challenge should expose several distinct scores among valid builds');
  assert.equal(twelveGbVramBuild.passed, true, 'the 12 GB virtual GPU must allow a compatible build: ' + JSON.stringify(twelveGbVramBuild.issues));
const vramSelection = { ...sharedBuild, memory: 'memory-ddr5-16', gpu: 'gpu-virtual-12gb' };
  const legacyOsBuild = builderRules.evaluateBuild({ ...vramSelection, operatingSystem: 'os-training-32', memory: 'memory-ddr5-32' }, vramChallenge);
  assert.equal(legacyOsBuild.usableMemoryGb, 4, 'legacy 32-bit training OS must cap usable system memory at 4 GB');
  assert.ok(legacyOsBuild.issues.some(({ id }) => id === 'operating-system-memory-limit'), 'installed RAM above the 32-bit limit must not satisfy the usable-memory target');
  const legacyBuilderSave = localProgress.normalizePlayerProgress({
    schemaVersion: 13, lastCaseId: 'PC-014', completedCaseIds: [], bestScores: {}, completionCounts: {},
    builderSelection: { ...vramSelection, operatingSystem: undefined }, builderCompletedChallengeIds: ['BUILD-1080P-001'],
  });
  assert.equal(legacyBuilderSave?.builderSelection.operatingSystem, 'os-training-64', 'v13 saves without an OS selection must migrate to the 64-bit training default');
  const savedVramProgress = localProgress.normalizePlayerProgress({
    schemaVersion: 14,
    lastCaseId: 'PC-014',
    completedCaseIds: [],
    bestScores: {},
    completionCounts: {},
    builderSelection: vramSelection,
    builderCompletedChallengeIds: ['BUILD-1080P-001', 'BUILD-VRAM-003'],
    builderResults: { 'BUILD-VRAM-003': { ...twelveGbVramBuild, selection: vramSelection } },
  });
  assert.ok(savedVramProgress, 'new builder result should not invalidate a current progress save');
  assert.ok(savedVramProgress.builderCompletedChallengeIds.includes('BUILD-VRAM-003'), 'the VRAM challenge completion must survive save normalization');
  assert.equal(savedVramProgress.builderResults['BUILD-VRAM-003']?.score, twelveGbVramBuild.score, 'the VRAM challenge result must survive save normalization');
  const historicalBuildChallenge = { ...vramChallenge, minVramGb: 8, textureWorkingSetGb: 8 };
  const historicalBuildReport = builderRules.evaluateBuild(vramSelection, historicalBuildChallenge);
  const versionedBuildSave = localProgress.normalizePlayerProgress({
    schemaVersion: 17,
    lastCaseId: 'PC-014', completedCaseIds: [], bestScores: {}, completionCounts: {},
    builderResults: { 'BUILD-VRAM-003': {
      selection: vramSelection,
      score: historicalBuildReport.score,
      challengeSnapshot: historicalBuildChallenge,
      contentVersion: 'campaign-1.2.0',
    } },
  });
  assert.equal(versionedBuildSave?.builderResults['BUILD-VRAM-003']?.challengeSnapshot?.minVramGb, 8, 'completed build result must retain the exact challenge rules that produced it');
  assert.equal(versionedBuildSave?.builderResults['BUILD-VRAM-003']?.contentVersion, 'campaign-1.2.0', 'completed build result must retain its published content version');
  assert.equal(versionedBuildSave?.builderResults['BUILD-VRAM-003']?.score, historicalBuildReport.score, 'historical build score must be recomputed using its saved challenge snapshot');
  const historicalCreatorSelection = { ...creatorSelection, psu: 'psu-450' };
  const historicalCreatorReport = builderRules.evaluateBuild(historicalCreatorSelection, hardware.graduationChallenge, 1);
  const historicalCreatorSave = localProgress.normalizePlayerProgress({
    schemaVersion: 18,
    lastCaseId: 'PC-014', completedCaseIds: [], bestScores: {}, completionCounts: {},
    builderResults: { 'BUILD-CREATOR-002': {
      ...historicalCreatorReport,
      selection: historicalCreatorSelection,
      challengeSnapshot: hardware.graduationChallenge,
      contentVersion: 'campaign-1.5.1',
    } },
  });
  assert.equal(historicalCreatorSave?.builderResults['BUILD-CREATOR-002']?.hardwareCatalogVersion, 1, 'unversioned legacy build saves must retain catalog V1');
  assert.equal(historicalCreatorSave?.builderResults['BUILD-CREATOR-002']?.score, historicalCreatorReport.score, 'old build score must remain stable after the catalog correction');
  const currentCreatorSave = localProgress.normalizePlayerProgress({
    schemaVersion: 19,
    lastCaseId: 'PC-014', completedCaseIds: [], bestScores: {}, completionCounts: {},
    builderResults: { 'BUILD-CREATOR-002': {
      ...creatorBuild,
      selection: creatorSelection,
      challengeSnapshot: hardware.graduationChallenge,
      contentVersion: 'campaign-1.5.1-hw2',
      hardwareCatalogVersion: hardware.CURRENT_HARDWARE_CATALOG_VERSION,
    } },
  });
  assert.equal(currentCreatorSave?.builderResults['BUILD-CREATOR-002']?.hardwareCatalogVersion, 2, 'new build saves must retain catalog V2');
  const scoredBuild = {
    ...creatorBuild,
    score: 95,
    selection: creatorSelection,
    challengeSnapshot: hardware.graduationChallenge,
    contentVersion: 'campaign-1.5.1-hw2',
    hardwareCatalogVersion: 2,
  };
  const lowerBuild = { ...scoredBuild, score: 82 };
  const higherBuild = { ...scoredBuild, score: 99 };
  assert.equal(builderRules.selectBuildPersonalBest(scoredBuild, lowerBuild), scoredBuild, 'a lower score under identical rules must not overwrite the local personal best');
  assert.equal(builderRules.selectBuildPersonalBest(scoredBuild, higherBuild), higherBuild, 'a higher score under identical rules must become the local personal best');
  const newReleaseBuild = { ...lowerBuild, contentVersion: 'campaign-1.5.2-hw2' };
  assert.equal(builderRules.selectBuildPersonalBest(scoredBuild, newReleaseBuild), newReleaseBuild, 'a new content release starts a fresh best-score baseline');
  assert.equal(builderRules.hasBuildResultForRules(scoredBuild, hardware.graduationChallenge, 'campaign-1.5.1-hw2', 2), true, 'matching content, catalog and score rules are comparable');
  assert.equal(builderRules.hasBuildResultForRules(scoredBuild, hardware.graduationChallenge, 'campaign-1.5.2-hw2', 2), false, 'scores from a different content release must not be compared');
  assert.equal(builderRules.hasBuildResultForRules(scoredBuild, hardware.graduationChallenge, 'campaign-1.5.1-hw2', 1), false, 'scores from a different hardware catalog must not be compared');
  const changedScoreModel = { ...hardware.graduationChallenge, scoreModelVersion: 1 };
  assert.equal(builderRules.hasBuildResultForRules(scoredBuild, changedScoreModel, 'campaign-1.5.1-hw2', 2), false, 'scores from a different score model must not be compared');

  const precisionRepairs = {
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
  };
  assert.equal(precision.precisionScenarios.length, 13, 'precision arena must cover all 13 hardware and system fronts');
  const releasedPrecision = [];
  for (const world of bootManifest.worlds.filter(({ type }) => type === 'arena')) {
    const document = JSON.parse(await readFile(new URL(world.contentFile, contentFolder), 'utf8'));
    const parsed = precision.parsePrecisionScenarioDocument(document, world.id);
    assert.ok(parsed, world.id + ' must be playable from the published document');
    releasedPrecision.push(parsed);
  }
  assert.equal(releasedPrecision.length, 13);
  for (const { scenario, released } of [
    ...precision.precisionScenarios.map((scenario) => ({ scenario, released: false })),
    ...releasedPrecision.map((scenario) => ({ scenario, released: true })),
  ]) {
    for (const targetPercent of precision.precisionTargets) {
      const challenge = precision.createPrecisionChallenge(scenario.id, targetPercent, scenario.practiceSeed, released ? scenario : undefined);
      const result = precision.verifyPrecisionRun({
        challenge,
        actions: [{ atTick: challenge.initialState.tick, command: precisionRepairs[scenario.id] }],
        prediction: scenario.rootLabel,
        finalTick: challenge.initialState.tick + 10,
      });
      assert.equal(result.valid, true, `${scenario.id}/${targetPercent}: canonical repair route rejected (${result.reason})`);
      assert.equal(result.passed, true, `${scenario.id}/${targetPercent}: canonical repair route did not clear its goal`);
      assert.ok(result.score > 0 && result.grade, `${scenario.id}/${targetPercent}: passed challenge did not receive a score and grade`);
    }
  }
  const changedCooling = structuredClone(releasedPrecision.find(({ id }) => id === 'cooling-throttle'));
  changedCooling.setup.componentHealth.cooling = 20;
  const changedChallenge = precision.createPrecisionChallenge(changedCooling.id, 30, changedCooling.practiceSeed, changedCooling);
  const originalChallenge = precision.createPrecisionChallenge(changedCooling.id, 30, changedCooling.practiceSeed);
  assert.notDeepEqual(changedChallenge.initialState, originalChallenge.initialState, 'released setup must change the simulated start');
  assert.equal(precision.verifyPrecisionRun({
    challenge: changedChallenge,
    actions: [{ atTick: changedChallenge.initialState.tick, command: precisionRepairs[changedCooling.id] }],
    prediction: changedCooling.rootLabel,
    finalTick: changedChallenge.initialState.tick + 10,
  }).passed, true);
  const dailyPrecisionA = precision.createDailyPrecisionChallenge('season-test', '2026-12-01');
  const dailyPrecisionB = precision.createDailyPrecisionChallenge('season-test', '2026-12-01');
  const nextDailyPrecision = precision.createDailyPrecisionChallenge('season-test', '2026-12-02');
  assert.deepEqual(dailyPrecisionA, dailyPrecisionB, 'daily precision challenge must be stable for a season date');
  assert.notEqual(dailyPrecisionA.seed, nextDailyPrecision.seed, 'daily precision challenge seed must rotate between days');
  const invalidPrecisionAction = precision.verifyPrecisionRun({
    challenge: precision.createPrecisionChallenge('cooling-throttle', 30, 35014),
    actions: [{ atTick: 10, command: { type: 'degrade-component', component: 'cpu', amount: 100 } }],
    prediction: '散热',
    finalTick: 20,
  });
  assert.equal(invalidPrecisionAction.valid, false, 'ranked precision must reject commands outside the player action whitelist');

  console.log(JSON.stringify({
    clinic: `${campaign.campaignCases.length}/14 cases passed root evidence, repair contract, and fault clear`,
    freeLab: 'same-seed A/B comparison, cooling effect, deterministic replay, and invalid command rejection passed',
    compatibility: 'old PC-044 unlock and new PC-091 prerequisite passed',
    adventure: Object.fromEntries(Object.entries(adventureResults).map(([approach, results]) => [approach, `${results.length}/13 continuous missions passed`])),
    bootEscape: { branches: bootEscape.bootEscapeScenarios.length, repairedStages: expectedBootStatuses.length, replayActions: bootRun.actions.length, orderedReplayAndSaveMigration: 'passed' },
    clinicRecords: { schema: clinicRecord.version, cases: clinicRecordsForCases.length, metricsCompared: true, causalChains: true, saveRoundTrip: 'passed', corruptedRecordRejected: true },
    localProgressMigrations: `${migratedSchemaVersions.length}/19 schemas normalized to v19 with versioned field retention`,
    adventureReplay: { contentVersion: normalizedMissionReplays.cpu.contentVersion, missionSnapshot: 'validated and round-tripped', legacyReplay: 'preserved', corruptVariableRejected: true, saveMigration: 'v17 -> v19' },
    towerDefense: { score: defense.score, replayCommands: defenseReplay.commands.length, savedReplay: 'validated and round-tripped', saveMigration: 'v12 -> v19', waves: defense.outcomes.map(({ waveId, damage, integrity }) => ({ waveId, damage, integrity })) },
    builderChallenge: { vramRequiredGb: vramChallenge.minVramGb, eightGbVramRejectedWith16And32GbRam: true, twelveGbVirtualGpuPasses: true, os32BitUsableMemoryGb: legacyOsBuild.usableMemoryGb, v13SelectionMigratesTo64Bit: legacyBuilderSave.builderSelection.operatingSystem === 'os-training-64', saveNormalizationRetainsCompletion: true, cpuGpuBalanceInsightsForBothWorkloads: true, localPersonalBestPreserved: builderRules.selectBuildPersonalBest(scoredBuild, lowerBuild) === scoredBuild, higherScoreReplacesBest: builderRules.selectBuildPersonalBest(scoredBuild, higherBuild) === higherBuild, newRuleVersionResetsComparison: builderRules.selectBuildPersonalBest(scoredBuild, newReleaseBuild) === newReleaseBuild },
    precisionArena: { scenarios: precision.precisionScenarios.length, targetVariants: precision.precisionTargets.length, verifiedRoutes: (precision.precisionScenarios.length + releasedPrecision.length) * precision.precisionTargets.length, dailySeedRotation: true, invalidCommandsRejected: true },
    cpuCoolingEvidence: { initialGpu: pc014Before.metrics.gpuUtilization, repairedGpu: pc014After.metrics.gpuUtilization },
  }, null, 2));
} finally {
  await vite.close();
}
