// Runs only inside the isolated IndexedDB browser harness.
export async function verifyNestedMigrations(progressStore, database, adventureCheckpoint, historicalFreeLabEnvelope) {
  const [engine, defense, boot, lab, arena, clinic, campaign] = await Promise.all([
    import('/src/simulation/engine.ts'), import('/src/simulation/tower-defense.ts'),
    import('/src/simulation/boot-escape.ts'), import('/src/game/free-lab-experiment.ts'),
    import('/src/game/precision-challenge.ts'), import('/src/game/clinic-checkpoint.ts'),
    import('/src/content/campaign.ts'),
  ]);
  const assert = (condition, message) => { if (!condition) throw new Error(message); };
  const canonical = (value) => JSON.stringify(value, function (_key, entry) {
    return entry && typeof entry === 'object' && !Array.isArray(entry)
      ? Object.fromEntries(Object.entries(entry).sort(([a], [b]) => a.localeCompare(b))) : entry;
  });
  const equal = (a, b, message) => assert(canonical(a) === canonical(b), message);
  const write = (record) => new Promise((resolve, reject) => {
    const tx = database.transaction('player-progress', 'readwrite');
    tx.objectStore('player-progress').put(record, 'local-player');
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });

  let defenseState = defense.createTowerDefenseState();
  for (const [slot, lane] of ['memory', 'storage', 'cpu'].entries()) {
    const result = defense.setInitialDefenseNode(defenseState, slot, lane);
    assert(result.accepted, 'defense fixture deployment failed');
    defenseState = result.state;
  }
  const wave = defense.resolveTowerDefenseWave(defenseState);
  assert(wave.accepted, 'defense fixture wave failed');
  const towerDefenseCheckpoint = defense.createTowerDefenseReplay(wave.state);
  assert(defense.restoreTowerDefenseCheckpoint(towerDefenseCheckpoint), 'invalid defense fixture');

  const scenario = boot.bootEscapeScenarios[0];
  const base = engine.createComputerState(70501, 'game-1080p');
  const wrong = scenario.steps[0].options.find(({ id }) => id !== scenario.steps[0].correctOptionId).id;
  const bootEscapeCheckpoint = boot.createBootEscapeCheckpoint({
    scenario, sourceSeed: base.seed, sourceProfile: base.profile, sourceVariables: base.variables, runNumber: 1,
    actions: [{ stepId: scenario.steps[0].id, kind: 'answer', optionId: wrong, correct: false }],
  });
  assert(boot.restoreBootEscapeCheckpoint(bootEscapeCheckpoint), 'invalid boot fixture');
  const command = { type: 'degrade-component', component: 'cooling', amount: 45 };
  const comparison = lab.replayFreeLabExperiment(base, [command], 3);
  const freeLabCheckpoint = lab.createFreeLabCheckpoint({
    computer: comparison.candidate, prediction: '散热', lockedPrediction: '散热',
    predictionResult: lab.predictFreeLabBottleneck(comparison.candidate), baseline: base, experimentBase: base,
    experimentCommands: [command], experimentSeconds: 3, faultComponent: 'cooling',
  });
  assert(lab.restoreFreeLabCheckpoint(freeLabCheckpoint), 'invalid lab fixture');
  const challenge = arena.createPrecisionChallenge('cooling-throttle', 10, 35014);
  const action = { atTick: challenge.initialState.tick, command: { type: 'repair-component', component: 'cooling' } };
  const applied = engine.applySimulationCommand(challenge.initialState, action.command);
  assert(applied.accepted, 'invalid arena action');
  const precisionArenaCheckpoint = arena.createPrecisionArenaCheckpoint({
    challenge, actions: [action], prediction: '散热', predictionLocked: true, selectedPart: 'cooling',
    variable: { name: 'fan-curve', value: 90 }, computer: applied.state,
  });
  assert(arena.restorePrecisionArenaCheckpoint(precisionArenaCheckpoint), 'invalid arena fixture');
  const clinicCheckpoint = clinic.createClinicCheckpoint({
    schemaVersion: 1, contentVersion: 'campaign-1.5.87',
    gameCase: campaign.campaignCases.find(({ id }) => id === 'PC-014'),
    phase: 'repair', selected: 'cooling', repaired: false, partRemoved: true, replacementPartId: '',
    wrongGuesses: 1, diagnosisSelection: [], maintenanceActionId: '', notice: '散热器已拆下。',
  });
  assert(clinicCheckpoint, 'invalid clinic fixture');
  const fields = [
    ['towerDefenseCheckpoint', 20, towerDefenseCheckpoint],
    ['bootEscapeCheckpoint', 21, bootEscapeCheckpoint], ['freeLabCheckpoint', 21, freeLabCheckpoint],
    ['precisionArenaCheckpoint', 22, precisionArenaCheckpoint], ['clinicCheckpoint', 23, clinicCheckpoint],
    ['adventureCheckpoint', 24, adventureCheckpoint], ['sharedComputer', 25, base],
    ['replayLibrary', 26, { ...progressStore.createEmptyProgress('PC-014').replayLibrary, 'free-lab': historicalFreeLabEnvelope }],
  ];
  const versions = [];
  for (let version = 20; version <= 26; version += 1) {
    const record = { schemaVersion: version, lastCaseId: 'PC-014', completedCaseIds: ['PC-014'],
      bestScores: { 'PC-014': 92 }, completionCounts: { 'PC-014': 1 } };
    for (const [key, introduced, value] of fields) if (version >= introduced) record[key] = value;
    await write(record);
    const loaded = await progressStore.loadPlayerProgress('PC-014');
    assert(!loaded.recovery && loaded.progress.schemaVersion === 26, 'valid v' + version + ' unexpectedly quarantined');
    for (const [key, introduced, value] of fields) {
      if (version >= introduced && key !== 'sharedComputer') equal(loaded.progress[key], value, 'v' + version + ' lost ' + key);
      else if (version < introduced && key !== 'sharedComputer' && key !== 'replayLibrary') {
        assert(loaded.progress[key] === null, 'v' + version + ' imported future ' + key);
      }
    }
    await progressStore.savePlayerProgress(loaded.progress);
    const reloaded = await progressStore.loadPlayerProgress('PC-014');
    equal(reloaded.progress, loaded.progress, 'v' + version + ' changed after write and reload');
    const account = 'nested-migration-' + version;
    await progressStore.saveCloudSyncCheckpoint(account, { revision: version, progress: loaded.progress });
    const cloud = await progressStore.loadCloudSyncCheckpoint(account);
    equal(cloud?.progress, loaded.progress, 'v' + version + ' changed in cloud checkpoint');
    versions.push(version);
  }
  const damaged = { schemaVersion: 26, lastCaseId: 'PC-014', completedCaseIds: ['PC-014'],
    bestScores: { 'PC-014': 92 }, completionCounts: { 'PC-014': 1 },
    ...Object.fromEntries(fields.map(([key, , value]) => [key, value])),
    towerDefenseCheckpoint: { ...towerDefenseCheckpoint, finalFingerprint: 'damaged' },
    bootEscapeCheckpoint: { ...bootEscapeCheckpoint, stateFingerprint: 'damaged' },
    freeLabCheckpoint: { ...freeLabCheckpoint, stateFingerprint: 'damaged' },
    precisionArenaCheckpoint: { ...precisionArenaCheckpoint, computerFingerprint: 'damaged' },
  };
  await write(damaged);
  const recovery = await progressStore.loadPlayerProgress('PC-014');
  assert(recovery.recovery?.backupStored, 'damaged nested checkpoints must be quarantined');
  equal(recovery.recovery.damagedSections, ['硬件防线断点', '启动密室断点', '自由实验断点', '竞技断点'], 'damage must be identified');
  for (const key of ['towerDefenseCheckpoint', 'bootEscapeCheckpoint', 'freeLabCheckpoint', 'precisionArenaCheckpoint']) {
    assert(recovery.progress[key] === null, 'damaged ' + key + ' must not be resumed');
    equal(recovery.recovery.snapshot[key], damaged[key], 'original ' + key + ' must be preserved');
  }
  equal(recovery.progress.clinicCheckpoint, clinicCheckpoint, 'valid clinic checkpoint must survive recovery');
  equal(recovery.progress.adventureCheckpoint, adventureCheckpoint, 'valid adventure checkpoint must survive recovery');
  const repeated = await progressStore.loadPlayerProgress('PC-014');
  assert(repeated.recovery?.id === recovery.recovery.id, 'pending recovery must survive reload without duplicate archives');
  await progressStore.resolveSaveRecovery(recovery.progress, recovery.recovery.id);
  const confirmed = await progressStore.loadPlayerProgress('PC-014');
  assert(!confirmed.recovery, 'confirmed recovery must clear the prompt');
  equal(confirmed.progress, recovery.progress, 'confirmed recovery must persist valid siblings');
  return versions;
}
