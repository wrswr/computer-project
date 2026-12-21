const resultNode = document.querySelector('#result');
const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};

function seedVersionOneDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('pc-world', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('player-progress');
    request.onerror = () => reject(request.error ?? new Error('could not create v1 database'));
    request.onsuccess = () => {
      const database = request.result;
      const transaction = database.transaction('player-progress', 'readwrite');
      transaction.objectStore('player-progress').put({
        schemaVersion: 1,
        lastCaseId: 'PC-014',
        completedCaseIds: ['PC-014'],
        bestScores: { 'PC-014': 92 },
        completionCounts: { 'PC-014': 1 },
        tutorialCompleted: true,
        builderCompleted: true,
        completedWorldMissionIds: ['cpu'],
      }, 'local-player');
      transaction.oncomplete = () => { database.close(); resolve(); };
      transaction.onerror = () => reject(transaction.error ?? new Error('could not seed v1 profile'));
      transaction.onabort = () => reject(transaction.error ?? new Error('v1 seed transaction aborted'));
    };
  });
}

function inspectDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('pc-world');
    request.onerror = () => reject(request.error ?? new Error('could not inspect upgraded database'));
    request.onsuccess = () => resolve(request.result);
  });
}

function readValue(database, storeName, key) {
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(storeName, 'readonly');
    const request = transaction.objectStore(storeName).get(key);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('could not read ' + storeName));
    transaction.onerror = () => reject(transaction.error ?? new Error('read transaction failed'));
  });
}

try {
  await seedVersionOneDatabase();
  const progressStore = await import('/src/storage/local-progress.ts');
  const engineV1 = await import('/src/simulation/engine-v1.ts');
  const engine = await import('/src/simulation/engine.ts');
  const freeLab = await import('/src/game/free-lab-experiment.ts');
  const replayEnvelope = await import('/src/game/replay-envelope.ts');
  const missions = await import('/src/game/adventure-mission.ts');
  const adventureRules = await import('/src/game/adventure-rules.ts');
  const adventureCheckpointRules = await import('/src/game/adventure-checkpoint.ts');
  const loaded = await progressStore.loadPlayerProgress('PC-014');
  assert(loaded.hasSavedData, 'the existing profile must be recognized');
  assert(loaded.progress.schemaVersion === 26, 'the v1 profile must normalize to v26');
  assert(loaded.progress.sharedComputer?.rulesVersion, 'the migrated profile must contain a shared virtual computer');
  assert(loaded.progress.completedCaseIds.includes('PC-014'), 'completed case progress must survive migration');
  assert(loaded.progress.bestScores['PC-014'] === 92, 'case best score must survive migration');
  assert(!loaded.progress.tutorialCompleted, 'v1 must not inherit the v2 tutorial flag');
  assert(!loaded.progress.builderCompleted, 'v1 must not inherit the v3 builder flag');
  assert(loaded.progress.builderCompletedChallengeIds.length === 0, 'v1 must not fabricate a completed builder challenge');
  assert(loaded.progress.completedWorldMissionIds.length === 0, 'v1 must not inherit the v9 adventure progress');

  const historicalComputer = engineV1.createComputerState(5678, 'network-lab');
  const historicalExperiment = freeLab.replayFreeLabExperiment(historicalComputer, [], 1);
  const historicalFreeLabEnvelope = replayEnvelope.createFreeLabReplayEnvelope({
    baseline: historicalComputer,
    commands: [],
    seconds: 1,
    controlFingerprint: historicalExperiment.controlFingerprint,
    candidateFingerprint: historicalExperiment.candidateFingerprint,
  }, 1764700000130);
  const cpuCacheMission = missions.adventureMissions.find(({ world }) => world === 'cpu');
  assert(cpuCacheMission?.cpuCache?.rulesVersion === 'cpu-cache-v2', 'the current CPU campaign must opt into its explicit cache rules version');
  const cpuCacheMissionBase = engine.createComputerState(77157, 'game-1080p');
  const cpuCacheMissionState = adventureRules.startAdventureMission(cpuCacheMissionBase, cpuCacheMission);
  const cpuCacheAdventureCheckpoint = adventureCheckpointRules.createAdventureCheckpoint({
    missionId: 'cpu', contentVersion: 'campaign-1.5.77', missionSnapshot: cpuCacheMission,
    missionBase: cpuCacheMissionBase, computer: cpuCacheMissionState, commands: [], actions: [],
    prediction: '', predictionLocked: false, predictionResult: null, repairApproach: 'full',
    scanTarget: 'cpu', scanReceipts: [], dronePosition: [0, 0], observationCount: 0,
    wrongPredictionCount: 0, missionFailed: false, failureIntel: null, repairAttempted: false,
  });
  assert(cpuCacheAdventureCheckpoint, 'the v2 CPU campaign state must produce a replay-valid IndexedDB checkpoint');
  const profileWithUnknownReplay = progressStore.normalizePlayerProgress({
    ...loaded.progress,
    sharedComputer: historicalComputer,
    adventureCheckpoint: cpuCacheAdventureCheckpoint,
    replayLibrary: {
      ...loaded.progress.replayLibrary,
      adventure: {
        schemaVersion: 1,
        mode: 'adventure',
        rulesVersion: 'pc-world-adventure-0',
        verificationMode: 'deterministic',
        simulationRulesVersion: 'pc-world-sim-1',
        contentVersion: 'campaign-1.5.3',
        seed: 42,
        initialFingerprint: 'a'.repeat(64),
        finalFingerprint: 'b'.repeat(64),
        recordedAt: 1764700000129,
        score: 88,
        payload: { actions: [{ kind: 'scan', component: 'cpu' }] },
      },
      'free-lab': historicalFreeLabEnvelope,
    },
  });
  assert(profileWithUnknownReplay?.sharedComputer.rulesVersion === 'pc-world-sim-2', 'a persisted v1 shared computer must be recalculated under current rules');
  assert(profileWithUnknownReplay.replayLibrary['free-lab']?.rulesVersion === 'pc-world-sim-1' && profileWithUnknownReplay.replayLibrary['free-lab']?.verificationMode === 'deterministic', 'known v1 replay rules must survive a profile upgrade and remain verifiable');
  assert(profileWithUnknownReplay?.replayLibrary.adventure?.verificationMode === 'unsupported-display-only', 'unknown replay rules must survive profile normalization as display-only');
  await progressStore.savePlayerProgress(profileWithUnknownReplay);
  const database = await inspectDatabase();
  try {
    assert(database.version === 4, 'opening the profile must upgrade IndexedDB from v1 to v4');
    assert(database.objectStoreNames.contains('player-progress'), 'the original profile store must be retained');
    assert(database.objectStoreNames.contains('cloud-sync-checkpoints'), 'v2 must add the account checkpoint store');
    assert(database.objectStoreNames.contains('save-recovery'), 'v3 must add the isolated save recovery store');
    assert(database.objectStoreNames.contains('online-replays'), 'v4 must add an isolated online replay archive store');
    const persisted = await readValue(database, 'player-progress', 'local-player');
    assert(persisted?.schemaVersion === 26 && persisted.sharedComputer?.rulesVersion && persisted.replayLibrary, 'the migrated v26 profile and replay library must persist after the next profile write');
    assert(persisted.sharedComputer.rulesVersion === 'pc-world-sim-2', 'the browser profile write must persist the recalculated v2 shared computer');
    assert(persisted.adventureCheckpoint?.missionSnapshot?.cpuCache?.rulesVersion === 'cpu-cache-v2', 'IndexedDB must persist the active CPU cache campaign rules version inside its pinned mission snapshot');
    const restoredCacheCheckpoint = adventureCheckpointRules.restoreAdventureCheckpoint(persisted.adventureCheckpoint);
    assert(restoredCacheCheckpoint?.computer.cpuCache?.rulesVersion === 'cpu-cache-v2', 'refresh restoration must replay the saved CPU cache mission under its pinned v2 state');
    assert(engine.simulationFingerprint(restoredCacheCheckpoint.computer) === engine.simulationFingerprint(cpuCacheMissionState), 'the restored CPU cache checkpoint must reproduce the original simulation fingerprint');
    assert(persisted.replayLibrary.adventure?.verificationMode === 'unsupported-display-only' && persisted.replayLibrary.adventure.rulesVersion === 'pc-world-adventure-0', 'the IndexedDB profile must preserve unknown replay rules without current-engine promotion');
    assert(persisted.replayLibrary['free-lab']?.rulesVersion === 'pc-world-sim-1' && persisted.replayLibrary['free-lab']?.verificationMode === 'deterministic', 'the IndexedDB profile must retain and verify historical v1 free-lab replays');
    const importedReplay = {
      schemaVersion: 1,
      matchId: '00000000-0000-4000-8000-000000000001',
      mode: 'adventure',
      playerNickname: 'Migration Pilot',
      rank: 1,
      leaderboardScore: 100,
      rulesVersion: 'adventure-v1.0',
      contentVersion: null,
      seed: 80803,
      initialFingerprint: 'a'.repeat(64),
      finalFingerprint: 'b'.repeat(64),
      fingerprintAlgorithm: 'sha256-stable-json-v1',
      recordedAt: 1764700000129,
      importedAt: 1764700000130,
      payload: { actions: [{ kind: 'scan', component: 'memory' }] },
    };
    const savedOnlineReplays = await progressStore.saveImportedOnlineReplayRecord(importedReplay);
    assert(savedOnlineReplays.length === 1 && savedOnlineReplays[0].matchId === importedReplay.matchId, 'v4 must save a normalized public replay outside the profile record');
    const loadedOnlineReplays = await progressStore.loadImportedOnlineReplays();
    assert(loadedOnlineReplays.length === 1 && loadedOnlineReplays[0].payload.actions.length === 1, 'v4 must preserve the complete replay payload for offline review');
    await progressStore.removeImportedOnlineReplayRecord(importedReplay.matchId);
    assert((await progressStore.loadImportedOnlineReplays()).length === 0, 'v4 must support removing an imported public replay');
    await progressStore.saveCloudSyncCheckpoint('migration-check-account', { revision: 3, progress: loaded.progress });
    const checkpoint = await progressStore.loadCloudSyncCheckpoint('migration-check-account');
    assert(checkpoint?.revision === 3, 'the v2 account checkpoint store must support read/write');
    assert(checkpoint.progress.completedCaseIds.includes('PC-014'), 'the checkpoint must preserve the migrated profile');

    const { verifyNestedMigrations } = await import('/scripts/nested-save-migration-harness.js');
    const nestedMigrationVersions = await verifyNestedMigrations(progressStore, database, cpuCacheAdventureCheckpoint, historicalFreeLabEnvelope);
    window.__nestedMigrationVersions = nestedMigrationVersions;

    const corruptTransaction = database.transaction('player-progress', 'readwrite');
    corruptTransaction.objectStore('player-progress').put({
      schemaVersion: 24,
      lastCaseId: 'PC-015',
      completedCaseIds: ['PC-015', 17],
      bestScores: { 'PC-015': 91, damaged: 'not-a-score' },
      completionCounts: null,
      completedWorldMissionIds: ['gpu', 22],
      clinicCaseRecords: 'broken-nested-archive',
    }, 'local-player');
    await new Promise((resolve, reject) => {
      corruptTransaction.oncomplete = resolve;
      corruptTransaction.onerror = () => reject(corruptTransaction.error ?? new Error('could not seed corrupt profile'));
      corruptTransaction.onabort = () => reject(corruptTransaction.error ?? new Error('corrupt profile seed transaction aborted'));
    });
  } finally {
    database.close();
  }

  const recovered = await progressStore.loadPlayerProgress('PC-014');
  assert(recovered.recovery?.backupStored === true, 'the corrupt original profile must be quarantined before continuing');
  assert(recovered.progress.completedCaseIds.includes('PC-015'), 'valid case progress must be salvaged');
  assert(recovered.progress.bestScores['PC-015'] === 91, 'valid best scores must be salvaged');
  assert(Object.keys(recovered.progress.completionCounts).length === 0, 'malformed counters must be discarded safely');
  const afterQuarantine = await inspectDatabase();
  try {
    const quarantined = await readValue(afterQuarantine, 'save-recovery', recovered.recovery.id);
    assert(quarantined?.snapshot?.bestScores?.damaged === 'not-a-score', 'the original corrupt value must remain available in quarantine');
    const stillCorrupt = await readValue(afterQuarantine, 'player-progress', 'local-player');
    assert(stillCorrupt?.bestScores?.damaged === 'not-a-score', 'loading a corrupt profile must not overwrite it before confirmation');
  } finally {
    afterQuarantine.close();
  }
  await progressStore.resolveSaveRecovery(recovered.progress, recovered.recovery.id);
  const afterRecovery = await inspectDatabase();
  try {
    const persisted = await readValue(afterRecovery, 'player-progress', 'local-player');
    assert(persisted?.schemaVersion === 26 && persisted.completedCaseIds.includes('PC-015') && persisted.sharedComputer?.rulesVersion && persisted.replayLibrary, 'confirmed recovered progress, shared computer, and replay library must be committed');
    const resolvedBackup = await readValue(afterRecovery, 'save-recovery', recovered.recovery.id);
    assert(typeof resolvedBackup?.resolvedAt === 'string', 'confirmed recovery must retain the original and stop prompting');
  } finally {
    afterRecovery.close();
  }
  resultNode.dataset.status = 'passed';
  resultNode.textContent = JSON.stringify({ status: 'passed', databaseUpgrade: 'v1 -> v4', profileMigration: 'v1 -> v26', nestedMigrationVersions: window.__nestedMigrationVersions, sharedComputer: 'migrated and persisted', replayLibrary: 'v26 migrated and persisted', unknownReplay: 'preserved as display-only without current-engine promotion', cpuCacheCampaignCheckpoint: 'persisted and replayed as cpu-cache-v2 after reload', importedOnlineReplayArchive: 'save/load/remove, isolated from profile', checkpointStore: 'read/write', corruptSave: 'quarantined, salvaged, confirmed', preservedCase: 'PC-014', rejectedFutureFields: true });
} catch (error) {
  resultNode.dataset.status = 'failed';
  resultNode.textContent = error instanceof Error ? error.stack ?? error.message : String(error);
}
