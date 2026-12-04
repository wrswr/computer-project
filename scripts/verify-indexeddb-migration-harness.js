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
  const loaded = await progressStore.loadPlayerProgress('PC-014');
  assert(loaded.hasSavedData, 'the existing profile must be recognized');
  assert(loaded.progress.schemaVersion === 19, 'the v1 profile must normalize to v19');
  assert(loaded.progress.completedCaseIds.includes('PC-014'), 'completed case progress must survive migration');
  assert(loaded.progress.bestScores['PC-014'] === 92, 'case best score must survive migration');
  assert(!loaded.progress.tutorialCompleted, 'v1 must not inherit the v2 tutorial flag');
  assert(!loaded.progress.builderCompleted, 'v1 must not inherit the v3 builder flag');
  assert(loaded.progress.builderCompletedChallengeIds.length === 0, 'v1 must not fabricate a completed builder challenge');
  assert(loaded.progress.completedWorldMissionIds.length === 0, 'v1 must not inherit the v9 adventure progress');

  await progressStore.savePlayerProgress(loaded.progress);
  const database = await inspectDatabase();
  try {
    assert(database.version === 3, 'opening the profile must upgrade IndexedDB from v1 to v3');
    assert(database.objectStoreNames.contains('player-progress'), 'the original profile store must be retained');
    assert(database.objectStoreNames.contains('cloud-sync-checkpoints'), 'v2 must add the account checkpoint store');
    assert(database.objectStoreNames.contains('save-recovery'), 'v3 must add the isolated save recovery store');
    const persisted = await readValue(database, 'player-progress', 'local-player');
    assert(persisted?.schemaVersion === 19, 'the migrated v19 profile must persist after the next profile write');
    await progressStore.saveCloudSyncCheckpoint('migration-check-account', { revision: 3, progress: loaded.progress });
    const checkpoint = await progressStore.loadCloudSyncCheckpoint('migration-check-account');
    assert(checkpoint?.revision === 3, 'the v2 account checkpoint store must support read/write');
    assert(checkpoint.progress.completedCaseIds.includes('PC-014'), 'the checkpoint must preserve the migrated profile');

    const corruptTransaction = database.transaction('player-progress', 'readwrite');
    corruptTransaction.objectStore('player-progress').put({
      schemaVersion: 19,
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
    assert(persisted?.schemaVersion === 19 && persisted.completedCaseIds.includes('PC-015'), 'confirmed recovered progress must be committed');
    const resolvedBackup = await readValue(afterRecovery, 'save-recovery', recovered.recovery.id);
    assert(typeof resolvedBackup?.resolvedAt === 'string', 'confirmed recovery must retain the original and stop prompting');
  } finally {
    afterRecovery.close();
  }
  resultNode.dataset.status = 'passed';
  resultNode.textContent = JSON.stringify({ status: 'passed', databaseUpgrade: 'v1 -> v3', profileMigration: 'v1 -> v19', checkpointStore: 'read/write', corruptSave: 'quarantined, salvaged, confirmed', preservedCase: 'PC-014', rejectedFutureFields: true });
} catch (error) {
  resultNode.dataset.status = 'failed';
  resultNode.textContent = error instanceof Error ? error.stack ?? error.message : String(error);
}
