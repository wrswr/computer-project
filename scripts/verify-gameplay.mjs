import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { loadVerifierModules } from './load-verifier-modules.mjs';

const [campaign, gameTypes, clinic, missions, engine, engineV1, rules, towerDefense, localProgress, precision, freeLab, builderRules, hardware, bootEscape, clinicRecords, missionReplay, replayEnvelope, clinicCheckpointRules, adventureCheckpointRules, lessonContent, publicOnlineReplay, publicReplayFormat, clinicBlind, { fetchLatestModeCatalog }] = await loadVerifierModules([
  "/src/content/campaign.ts",
  "/src/game/types.ts",
  "/src/simulation/clinic-scenarios.ts",
  "/src/game/adventure-mission.ts",
  "/src/simulation/engine.ts",
  "/src/simulation/engine-v1.ts",
  "/src/game/adventure-rules.ts",
  "/src/simulation/tower-defense.ts",
  "/src/storage/local-progress.ts",
  "/src/game/precision-challenge.ts",
  "/src/game/free-lab-experiment.ts",
  "/src/simulation/build-compatibility.ts",
  "/src/content/hardware.ts",
  "/src/simulation/boot-escape.ts",
  "/src/game/clinic-record.ts",
  "/src/game/mission-replay.ts",
  "/src/game/replay-envelope.ts",
  "/src/game/clinic-checkpoint.ts",
  "/src/game/adventure-checkpoint.ts",
  "/src/content/lessons.ts",
  "/src/game/public-match-replay.ts",
  "/src/components/public-replay-format.ts",
  "/src/game/clinic-blind-duel.ts",
  "/src/storage/content-release.ts"
]);
  console.log('verify:gameplay modules loaded');

  const historicalSimulationState = engineV1.createComputerState(123456, 'game-1080p');
  const historicalSimulationCommands = [
    { atTick: 0, command: { type: 'set-variable', variable: 'resolution-scale', value: 1.25 } },
    { atTick: 10, command: { type: 'degrade-component', component: 'cpu', amount: 13 } },
    { atTick: 50, command: { type: 'repair-component', component: 'cpu' } },
  ];
  const historicalDirectReplay = engineV1.replaySimulationFrom(historicalSimulationState, historicalSimulationCommands, 80);
  const historicalDispatchedReplay = engine.replaySimulationFrom(historicalSimulationState, historicalSimulationCommands, 80);
  assert.equal(historicalDispatchedReplay.state.rulesVersion, engineV1.SIMULATION_RULES_VERSION, 'v1 snapshots must stay pinned to the frozen v1 simulator');
  assert.equal(historicalDispatchedReplay.acceptedCommands, 3, 'the v1 compatibility engine must accept its historical commands');
  assert.equal(historicalDispatchedReplay.rejectedCommands, 0, 'the v1 compatibility engine must not reject its own replay');
  assert.equal(engine.simulationFingerprint(historicalDispatchedReplay.state), engineV1.simulationFingerprint(historicalDirectReplay.state), 'the version dispatcher must reproduce the v1 engine state exactly');
  assert.equal(createHash('sha256').update(engineV1.simulationFingerprint(historicalDirectReplay.state)).digest('hex'),
    '11d9c042c227aef3fafc036f30755976098c8da7dc7fae95b70b6eddf6150dfd', 'the frozen v1 rules must keep their historical golden replay fingerprint');
  assert.equal(missionReplay.isComputerSnapshot(historicalSimulationState), true, 'a structurally valid v1 state must remain readable for historical replays');
  const migratedSimulationSave = localProgress.normalizePlayerProgress({
    ...localProgress.createEmptyProgress('PC-014'), schemaVersion: 26, sharedComputer: historicalSimulationState,
  });
  assert.equal(migratedSimulationSave?.sharedComputer.rulesVersion, engine.SIMULATION_RULES_VERSION, 'v1 shared computers must be recalculated under v2 for new gameplay');
  assert.equal(engine.fingerprintStringsMatch('{"nested":{"z":2,"a":1}}', '{"nested":{"a":1,"z":2}}'), true,
    'persisted simulation fingerprints must survive JSONB object-key reordering');
  assert.equal(engine.fingerprintStringsMatch('{"nested":{"z":2,"a":1}}', '{"nested":{"a":1,"z":3}}'), false,
    'canonical fingerprint comparison must still detect changed simulation values');
  assert.equal(engine.fingerprintStringsMatch('{"nested":{}}', 'corrupt'), false,
    'canonical fingerprint comparison must reject malformed fingerprints');

  const envelopePrecisionChallenge = precision.createPrecisionChallenge('cooling-throttle', 10, 80801);
  const envelopePrecisionActions = [{
    atTick: envelopePrecisionChallenge.initialState.tick,
    command: { type: 'repair-component', component: 'cooling' },
  }];
  const envelopePrecisionCheck = precision.verifyPrecisionRun({
    challenge: envelopePrecisionChallenge,
    actions: envelopePrecisionActions,
    prediction: '散热',
    finalTick: envelopePrecisionChallenge.initialState.tick + 10,
  });
  assert.equal(envelopePrecisionCheck.valid, true, 'precision envelope fixture must pass the mode verifier');
  const precisionEnvelope = replayEnvelope.createPrecisionReplayEnvelope({
    challenge: envelopePrecisionChallenge,
    contentVersion: null,
    actions: envelopePrecisionActions,
    prediction: '散热',
    finalTick: envelopePrecisionChallenge.initialState.tick + 10,
    passed: envelopePrecisionCheck.passed,
    score: envelopePrecisionCheck.score,
    finalFingerprint: envelopePrecisionCheck.finalFingerprint,
  }, 1764700000127);
  assert.equal(precisionEnvelope?.mode, 'precision-arena', 'precision replays must adapt into the shared replay envelope');
  assert.equal(replayEnvelope.normalizeReplayEnvelope({ ...precisionEnvelope, seed: 999 }), null, 'shared envelope metadata must match the embedded challenge seed');

  const envelopeFreeLabBaseline = engine.createComputerState(80802, 'game-1080p');
  const envelopeFreeLabComparison = freeLab.replayFreeLabExperiment(envelopeFreeLabBaseline, [], 1);
  const freeLabEnvelope = replayEnvelope.createFreeLabReplayEnvelope({
    baseline: envelopeFreeLabBaseline,
    commands: [],
    seconds: 1,
    controlFingerprint: envelopeFreeLabComparison.controlFingerprint,
    candidateFingerprint: envelopeFreeLabComparison.candidateFingerprint,
  }, 1764700000128);
  assert.equal(freeLabEnvelope?.mode, 'free-lab', 'free-lab A/B experiments must adapt into the shared replay envelope');
  assert.equal(replayEnvelope.normalizeReplayEnvelope({
    ...freeLabEnvelope,
    payload: { ...freeLabEnvelope.payload, candidateFingerprint: 'tampered' },
  }), null, 'free-lab envelopes must re-run the fixed A/B experiment before restoring');

  const historicalFreeLabComparison = freeLab.replayFreeLabExperiment(historicalSimulationState, historicalSimulationCommands.slice(0, 1).map(({ command }) => command), 1);
  const historicalFreeLabEnvelope = replayEnvelope.createFreeLabReplayEnvelope({
    baseline: historicalSimulationState,
    commands: historicalSimulationCommands.slice(0, 1).map(({ command }) => command),
    seconds: 1,
    controlFingerprint: historicalFreeLabComparison.controlFingerprint,
    candidateFingerprint: historicalFreeLabComparison.candidateFingerprint,
  }, 1764700000129);
  assert.equal(historicalFreeLabEnvelope?.rulesVersion, engineV1.SIMULATION_RULES_VERSION, 'legacy free-lab envelopes must retain their original simulation rule version');
  assert.equal(replayEnvelope.normalizeReplayEnvelope(historicalFreeLabEnvelope)?.verificationMode, 'deterministic', 'known v1 replays must be verified by the frozen v1 engine');
  const historicalPrecisionScenario = precision.precisionScenarios.find(({ id }) => id === 'cooling-throttle');
  const historicalPrecisionState = engineV1.advanceSimulation(
    engineV1.createComputerState(80801, historicalPrecisionScenario.workload, historicalPrecisionScenario.setup), 10,
  );
  const historicalPrecisionChallenge = {
    rulesVersion: precision.PRECISION_RULES_VERSION,
    scenarioId: historicalPrecisionScenario.id,
    targetPercent: 10,
    seed: 80801,
    maxActions: 5,
    initialState: historicalPrecisionState,
    scenarioSnapshot: historicalPrecisionScenario,
  };
  const historicalPrecisionActions = [{
    atTick: historicalPrecisionState.tick,
    command: { type: 'repair-component', component: 'cooling' },
  }];
  const historicalPrecisionResult = precision.verifyPrecisionRun({
    challenge: historicalPrecisionChallenge,
    actions: historicalPrecisionActions,
    prediction: '散热',
    finalTick: historicalPrecisionState.tick + 10,
  });
  assert.equal(historicalPrecisionResult.valid, true, 'historical v1 precision runs must be re-simulated with the frozen engine');
  assert.equal(historicalPrecisionResult.passed, true, 'the fixed v1 precision route must still pass under its original rules');
  const historicalPrecisionEnvelope = replayEnvelope.createPrecisionReplayEnvelope({
    challenge: historicalPrecisionChallenge,
    contentVersion: null,
    actions: historicalPrecisionActions,
    prediction: '散热',
    finalTick: historicalPrecisionState.tick + 10,
    passed: historicalPrecisionResult.passed,
    score: historicalPrecisionResult.score,
    finalFingerprint: historicalPrecisionResult.finalFingerprint,
  }, 1764700000131);
  assert.equal(replayEnvelope.normalizeReplayEnvelope(historicalPrecisionEnvelope)?.verificationMode, 'deterministic', 'precision replays with the known v1 engine must remain verifiable');

  const onlineReplayFixture = {
    schemaVersion: 1,
    matchId: '00000000-0000-4000-8000-000000000001',
    mode: 'adventure',
    playerNickname: '测试玩家',
    rank: 2,
    leaderboardScore: 98,
    rulesVersion: 'adventure-v1.0',
    contentVersion: 'campaign-1.5.75',
    seed: 80803,
    initialFingerprint: 'a'.repeat(64),
    finalFingerprint: 'b'.repeat(64),
    fingerprintAlgorithm: 'sha256-stable-json-v1',
    recordedAt: 1764700000129,
    importedAt: 1764700000130,
    payload: { actions: [{ kind: 'scan', component: 'memory', reading: 'pressure' }] },
  };
  const onlineReplayResponse = {
    verification: { valid: true },
    replayEnvelope: {
      mode: onlineReplayFixture.mode,
      rulesVersion: onlineReplayFixture.rulesVersion,
      contentVersion: onlineReplayFixture.contentVersion,
      seed: onlineReplayFixture.seed,
      initialFingerprint: onlineReplayFixture.initialFingerprint,
      finalFingerprint: onlineReplayFixture.finalFingerprint,
      fingerprintAlgorithm: onlineReplayFixture.fingerprintAlgorithm,
      recordedAt: onlineReplayFixture.recordedAt,
      payload: onlineReplayFixture.payload,
    },
  };
  const importedOnlineReplay = publicOnlineReplay.createImportedOnlineReplay(
    onlineReplayFixture.matchId,
    onlineReplayResponse,
    { nickname: onlineReplayFixture.playerNickname, rank: onlineReplayFixture.rank, score: onlineReplayFixture.leaderboardScore },
    onlineReplayFixture.importedAt,
  );
  assert.deepEqual(importedOnlineReplay, onlineReplayFixture, 'only a valid public replay response must normalize into a local archive record');
  assert.equal(publicOnlineReplay.createImportedOnlineReplay(
    onlineReplayFixture.matchId,
    { ...onlineReplayResponse, verification: { valid: false } },
    { nickname: onlineReplayFixture.playerNickname, rank: onlineReplayFixture.rank, score: onlineReplayFixture.leaderboardScore },
    onlineReplayFixture.importedAt,
  ), null, 'unverified public replay responses must not be imported');
  assert.equal(publicOnlineReplay.normalizeImportedOnlineReplay({ ...onlineReplayFixture, payload: { large: 'x'.repeat(900_001) } }), null,
    'oversized public replay payloads must be rejected before IndexedDB storage');
  const retainedOnlineReplays = publicOnlineReplay.normalizeImportedOnlineReplays(Array.from({ length: 13 }, (_, index) => ({
    ...onlineReplayFixture,
    matchId: `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
    importedAt: onlineReplayFixture.importedAt + index,
  })));
  assert.equal(retainedOnlineReplays.length, 12, 'the local public replay archive must retain no more than twelve records');
  assert.equal(retainedOnlineReplays[0]?.matchId, '00000000-0000-4000-8000-000000000013', 'the local public replay archive must retain newest imports first');
  assert.equal(publicReplayFormat.publicReplayRows('adventure', {
    actions: Array.from({ length: 250 }, (_, index) => ({ kind: 'scan', component: `part-${index}` })),
  }).length, publicReplayFormat.MAX_PUBLIC_REPLAY_ROWS, 'public replay timelines must cap rendered rows for responsive UI');

  const expectedSignals = {
    cooling: ['cpu-thermal-throttle'],
    cpu: ['cpu-bound'],
    gpu: ['gpu-bound', 'vram-pressure'],
    memory: ['memory-pressure'],
    storage: ['storage-saturation', 'storage-full', 'storage-media-retry'],
    psu: ['psu-power-limit'],
    motherboard: ['boot-chain-failure', 'vrm-power-delivery-limit'],
    case: ['cpu-thermal-throttle'],
    battery: ['portable-power-limit', 'battery-runtime-low'],
    adapter: ['portable-power-limit'],
    batteryManagement: ['battery-management-discharge-limit'],
    waterPump: ['water-pump-circulation-failure'],
    driver: ['graphics-driver-degraded', 'storage-driver-pio-fallback', 'chipset-driver-performance-cap', 'usb-peripheral-driver-latency', 'boot-storage-driver-mismatch'],
    networkDriver: ['network-driver-compatibility-limit'],
    network: ['network-adapter-degraded'],
    usbPdController: ['usb-pd-negotiation-failure'],
    networkCable: ['damaged-network-link'],
    wifiAntenna: ['weak-wifi-antenna'],
    storageLink: ['storage-link-bandwidth-limit'],
    storageHeatsink: ['storage-controller-thermal-throttle'],
    usbCable: ['usb-storage-link-bandwidth-limit'],
    sataCable: ['sata-storage-link-bandwidth-limit'],
    gpuPowerCable: ['gpu-power-connector-limit'],
    cpuPowerCable: ['cpu-power-connector-limit'],
    atxPowerCable: ['atx-main-power-connection-loss'],
    gpuVrm: ['gpu-vrm-thermal-limit'],
    gpuMemory: ['gpu-memory-thermal-instability'],
    display: ['display-refresh-limit'],
    gpuPcieSlot: ['gpu-pcie-link-bandwidth-limit'],
    dimmChannel: ['memory-channel-bandwidth-limit'],
    radiatorFins: ['radiator-fin-transfer-limit'],
    dustFilter: ['case-intake-airflow-limit'],
    heatPipe: ['heat-pipe-transfer-limit'],
    dcJack: ['dc-input-contact-loss'],
    displayCable: ['display-link-bandwidth-limit'],
    displayPanelCable: ['display-link-bandwidth-limit'],
    displayDock: ['display-dock-bandwidth-limit'],
    fan: ['cpu-thermal-throttle'],
    firmware: ['memory-training-profile-unstable', 'fan-curve-too-conservative'],
    operatingSystem: ['boot-chain-failure', 'file-system-read-only', 'application-save-permission-denied', 'background-service-overload', 'memory-commit-limit-exceeded', 'network-name-resolution-failure', 'operating-system-update-regression', 'network-firewall-policy-block', 'process-affinity-restriction', 'game-routed-to-integrated-graphics', 'process-deadlock-cycle', 'process-scheduler-starvation', 'game-frame-cap-limit'],
  };

  assert.equal(campaign.campaignCases.length, 73, 'campaign must contain all 73 current cases');
  assert.equal(new Set(campaign.campaignCases.map((item) => item.id)).size, 73, 'case IDs must be unique');
  assert.equal(campaign.isCaseUnlocked('PC-142', [], []), false, 'the new GPU VRM case must follow the campaign progression lock');
  assert.equal(campaign.isCaseUnlocked('PC-142', [], ['PC-141']), true, 'the new GPU VRM case must unlock after the preceding clinic case');
  assert.equal(campaign.isCaseUnlocked('PC-143', [], ['PC-142']), true, 'the GPU memory thermal case must unlock after the GPU VRM case');
  assert.equal(campaign.isCaseUnlocked('PC-144', [], ['PC-143']), true, 'the chipset driver case must unlock after the GPU memory thermal case');
  assert.equal(campaign.isCaseUnlocked('PC-145', [], ['PC-144']), true, 'the CPU EPS repair case must unlock after the chipset driver case');
  assert.equal(campaign.isCaseUnlocked('PC-146', [], ['PC-145']), true, 'the ATX main power repair case must unlock after the EPS cable case');
  assert.equal(campaign.isCaseUnlocked('PC-147', [], ['PC-146']), true, 'the memory training configuration repair case must unlock after the ATX main power case');
  assert.equal(campaign.isCaseUnlocked('PC-148', [], ['PC-147']), true, 'the per-game graphics route case must unlock after the UEFI memory training case');
  assert.equal(campaign.isCaseUnlocked('PC-151', [], ['PC-148']), true, 'the UEFI fan response case must unlock after the per-game graphics route case');
  assert.equal(campaign.isCaseUnlocked('PC-152', [], ['PC-151']), true, 'the SFF airflow case must unlock after the UEFI fan response case');
  assert.equal(campaign.isCaseUnlocked('PC-163', [], ['PC-152']), true, 'the mini-PC blower repair must unlock after the SFF airflow case');
  assert.equal(campaign.isCaseUnlocked('PC-163', [], []), false, 'the mini-PC blower repair must remain locked until the SFF case is completed');
  assert.equal(campaign.isCaseUnlocked('PC-153', [], ['PC-152']), true, 'the security response case must unlock after the SFF airflow case');
  assert.equal(campaign.isCaseUnlocked('PC-154', [], ['PC-153']), true, 'the paging-file recovery case must unlock after the virtual security response');
  assert.equal(campaign.isCaseUnlocked('PC-155', [], ['PC-154']), true, 'the wait-cycle clinic case must unlock after OS commit-limit recovery');
  assert.equal(campaign.isCaseUnlocked('PC-156', [], ['PC-155']), true, 'the scheduler starvation clinic case must unlock after the wait-cycle case');
  assert.equal(campaign.isCaseUnlocked('PC-156', [], ['PC-154']), false, 'the scheduler starvation clinic case must remain locked until the wait-cycle case is complete');
  assert.equal(campaign.isCaseUnlocked('PC-157', [], ['PC-156']), true, 'the SSD media health case must unlock after the scheduler case');
  assert.equal(campaign.isCaseUnlocked('PC-157', [], ['PC-155']), false, 'the SSD media health case must remain locked until scheduler training is complete');
  assert.equal(campaign.isCaseUnlocked('PC-158', [], ['PC-157']), true, 'the degraded-memory case must unlock after the SSD case');
  assert.equal(campaign.isCaseUnlocked('PC-159', [], ['PC-158']), true, 'the degraded-PSU case must unlock after the memory case');
  assert.equal(campaign.isCaseUnlocked('PC-159', [], ['PC-157']), false, 'the PSU case must remain locked until memory training is complete');
  assert.equal(campaign.isCaseUnlocked('PC-160', [], ['PC-159']), true, 'the single-game profile repair must unlock after the hardware service chapter');
  assert.equal(campaign.isCaseUnlocked('PC-160', [], ['PC-158']), false, 'the single-game profile repair must remain locked until the PSU case is complete');
  assert.equal(campaign.isCaseUnlocked('PC-161', [], ['PC-078']), true, 'the firmware recovery case must unlock after the platform compatibility case');
  assert.equal(campaign.isCaseUnlocked('PC-161', [], []), false, 'the firmware recovery case must remain locked until the platform compatibility case is complete');
  assert.equal(campaign.isCaseUnlocked('PC-162', [], ['PC-160']), true, 'the peripheral driver repair must unlock after scoped game-profile repair');
  assert.equal(campaign.isCaseUnlocked('PC-162', [], ['PC-159']), false, 'the peripheral driver repair must remain locked before the final game-profile step');
  const platformChapter = campaign.campaignChapters.find(({ id }) => id === 'CH-03');
  assert.deepEqual(platformChapter?.caseIds, ['PC-078', 'PC-161'], 'the platform chapter must present CPU support and interrupted-image recovery');
  const runtimeChapter = campaign.campaignChapters.find(({ id }) => id === 'CH-10');
  assert.deepEqual(runtimeChapter?.caseIds, ['PC-160', 'PC-162'], 'the final repair chapter must progress from per-game settings to external-device drivers');
  const storageHealthChapter = campaign.campaignChapters.find(({ id }) => id === 'CH-08');
  assert.deepEqual(storageHealthChapter?.caseIds, ['PC-157'], 'the SSD health chapter must lead to its clinic case');
  assert.equal(storageHealthChapter?.lessonId, 'HW-STORAGE-01', 'the SSD health chapter must link its lesson');
  const storageHealthLesson = lessonContent.lessons.find(({ id }) => id === 'HW-STORAGE-01');
  assert.equal(storageHealthLesson?.quiz.correctAnswerId, 'backup-replace', 'the SSD lesson must teach backup before replacement');
  const hardwareServiceChapter = campaign.campaignChapters.find(({ id }) => id === 'CH-09');
  assert.deepEqual(hardwareServiceChapter?.caseIds, ['PC-158', 'PC-159'], 'the hardware service chapter must expose the new memory and PSU cases');
  const gameProfileChapter = campaign.campaignChapters.find(({ id }) => id === 'CH-10');
  assert.deepEqual(gameProfileChapter?.caseIds, ['PC-160', 'PC-162'], 'the final runtime chapter must include the game profile and external-device driver repairs');
  assert.equal(lessonContent.lessons.find(({ id }) => id === gameProfileChapter?.lessonId)?.quiz.correctAnswerId, 'game-only', 'the new lesson must teach per-game scope and same-load retesting');

  for (const gameCase of campaign.campaignCases) {
    const replacementId = gameCase.replacementPlan?.compatiblePartIds?.[0];
    const initial = clinic.createClinicSimulation(gameCase);
    const repaired = clinic.createClinicSimulation(gameCase, true, replacementId);
    const isBootCase = initial.workloadId === 'boot-check';
    const roots = gameTypes.getRootCauses(gameCase);
    const rootEvidence = isBootCase
      ? initial.metrics.bootStatus !== '就绪' && initial.activeSignals.includes('boot-chain-failure')
      : roots.every((root) => initial.activeSignals.some((signal) => expectedSignals[root]?.includes(signal)));
    const batteryRuntimePassed = gameCase.targetBatteryRuntimeMinutes === undefined ||
      (repaired.metrics.batteryRuntimeMinutes ?? 0) >= gameCase.targetBatteryRuntimeMinutes;
    const networkTargetsPassed = (gameCase.targetNetworkLatencyMs === undefined || repaired.metrics.networkLatencyMs <= gameCase.targetNetworkLatencyMs) &&
      (gameCase.targetPacketLossPercent === undefined || repaired.metrics.packetLossPercent <= gameCase.targetPacketLossPercent);
    const repairPassed = isBootCase
      ? repaired.metrics.bootStatus === '就绪'
      : repaired.metrics.fps >= gameCase.targetFps && batteryRuntimePassed && networkTargetsPassed;

    assert.ok(rootEvidence, `${gameCase.id}: expected signals for every root cause (${roots.join(', ')})`);
    assert.ok(repairPassed, `${gameCase.id}: repair did not pass its ${isBootCase ? 'boot' : 'performance/network'} contract`);
    assert.equal(repaired.activeSignals.length, 0, `${gameCase.id}: repair left active fault signals`);
  }
  console.log('verify:gameplay campaign contracts checked');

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
      ? hardware.getBuildHardwarePart(gameCase.replacementPlan.category, replacementId)
      : undefined;
    if (gameCase.replacementPlan) {
      const optionIds = gameCase.replacementPlan.optionPartIds;
      assert.equal(new Set(optionIds).size, optionIds.length, `${gameCase.id}: replacement options must be unique`);
      for (const id of optionIds) assert.ok(hardware.getBuildHardwarePart(gameCase.replacementPlan.category, id), `${gameCase.id}: offered replacement ${id} must exist in the correct catalog`);
      assert.deepEqual(
        Object.keys(gameCase.replacementPlan.rejectionReasons).sort(),
        optionIds.filter((id) => !gameCase.replacementPlan.compatiblePartIds.includes(id)).sort(),
        `${gameCase.id}: every rejected option needs exactly one reason and accepted parts must not be rejected`,
      );
    }
    assert.equal(Boolean(gameCase.replacementPlan), Boolean(installedPart), `${gameCase.id}: any replacement case must resolve an actual catalog part`);
    const before = clinic.createClinicSimulation(gameCase);
    const after = clinic.createClinicSimulation(gameCase, true, replacementId);
    const record = clinicRecords.createClinicCaseRecord({
      gameCase,
      contentVersion: 'campaign-1.5.89',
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
  assert.equal(clinicRecordsForCases.length, 73, 'all 73 authored cases must produce a valid clinic report');
  console.log('verify:gameplay clinic records built');
  const clinicRecord = clinicRecordsForCases[0];

  const miniBlindCases = ['PC-152', 'PC-163'].map((id) => byId[id]);
  assert.equal(miniBlindCases.length, 2, 'the mini-PC blind duel requires both authored source cases');
  assert.equal(clinicBlind.chooseClinicMiniBlindCase(miniBlindCases, () => 0).id, 'PC-152', 'the deterministic lower draw must select the sealed-cabinet case');
  assert.equal(clinicBlind.chooseClinicMiniBlindCase(miniBlindCases, () => 0.999).id, 'PC-163', 'the deterministic upper draw must select the worn-blower case');
  assert.match(clinicBlind.readClinicMiniBlindEvidence(miniBlindCases[0], 'clearance'), /柜格|净空|回流/, 'PC-152 must expose cabinet clearance evidence');
  assert.match(clinicBlind.readClinicMiniBlindEvidence(miniBlindCases[0], 'blower'), /2000 RPM|响应正常/, 'PC-152 must expose a healthy blower comparison');
  assert.match(clinicBlind.readClinicMiniBlindEvidence(miniBlindCases[1], 'clearance'), /开放|无遮挡|净空充足/, 'PC-163 must expose healthy external clearance');
  assert.match(clinicBlind.readClinicMiniBlindEvidence(miniBlindCases[1], 'blower'), /700 RPM|低于/, 'PC-163 must expose low blower RPM evidence');
  assert.equal(clinicBlind.scoreClinicMiniBlindDuel({ evidenceReads: 1, wrongDiagnoses: 0, irrelevantRepairs: 0 }), 100, 'one evidence read and a clean diagnosis/repair must earn a perfect blind-duel score');
  assert.equal(clinicBlind.scoreClinicMiniBlindDuel({ evidenceReads: 2, wrongDiagnoses: 1, irrelevantRepairs: 1 }), 48, 'extra scans, a wrong diagnosis, and an irrelevant repair must have deterministic score penalties');
  console.log('verify:gameplay mini-PC blind duel selection, evidence, and score checked');
  assert.deepEqual(clinicRecords.normalizeClinicCaseRecord(clinicRecord), clinicRecord, 'clinic causal report must round-trip through its validator');
  assert.equal(clinicRecords.normalizeClinicCaseRecord({ ...clinicRecord, metrics: { ...clinicRecord.metrics, before: { ...clinicRecord.metrics.before, fps: Infinity } } }), null, 'clinic report must reject non-finite simulation metrics');
  assert.equal(clinicRecords.normalizeClinicCaseRecord({ ...clinicRecord, parts: [{ ...clinicRecord.parts[0], id: 'unknown' }] }), null, 'clinic report must reject unknown part IDs');
    assert.equal(clinicRecord.contentVersion, 'campaign-1.5.89', 'clinic report must retain the exact published content version');
    const legacyClinicRecord = { ...clinicRecord };
    delete legacyClinicRecord.contentVersion;
    assert.equal(clinicRecords.normalizeClinicCaseRecord(legacyClinicRecord)?.contentVersion, undefined, 'legacy clinic reports without a content version must remain readable');
    assert.equal(clinicRecords.normalizeClinicCaseRecord({ ...clinicRecord, contentVersion: '../campaign' }), null, 'clinic reports must reject malformed content version labels');
  const boundedClinicRecords = clinicRecords.normalizeClinicCaseRecords(Array.from({ length: clinicRecords.MAX_CLINIC_RECORDS + 5 }, (_, index) => ({
    ...clinicRecord, id: `${clinicRecord.id}-${index}`, completedAt: clinicRecord.completedAt + index,
  })));
  assert.equal(boundedClinicRecords.length, clinicRecords.MAX_CLINIC_RECORDS, 'clinic history must enforce its global save-size bound');
  assert.equal(boundedClinicRecords[0].id, `${clinicRecord.id}-5`, 'clinic history must retain the most recent bounded records');
  for (const [id, firstRoot, firstMetric, secondMetric, direction] of [
    ['PC-101', 'memory', 'memoryUtilization', 'storageFreeSpaceGb', -1],
    ['PC-102', 'cooling', 'cpuTemperature', 'powerHeadroomW', -1],
    ['PC-103', 'cpu', 'cpuUtilization', 'vramUtilization', -1],
  ]) {
    const gameCase = byId[id];
    const roots = gameTypes.getRootCauses(gameCase);
    assert.equal(clinic.supportsIndividualClinicRepair(gameCase), true, `${id} supports independent repairs`);
    const beforeState = clinic.createClinicSimulation(gameCase);
    const partialState = clinic.createClinicPartialSimulation(gameCase, [firstRoot]);
    const before = beforeState.metrics;
    const partial = partialState.metrics;
    assert.ok((partial[firstMetric] - before[firstMetric]) * direction > 0, `${id} first repair changes its own signal`);
    if (id === 'PC-102') {
      assert.equal(partialState.profile.psuCapacityW, beforeState.profile.psuCapacityW, `${id} leaves PSU capacity unchanged`);
      assert.ok(partial.powerHeadroomW < 0, `${id} still has insufficient power after cooling repair`);
    } else assert.equal(partial[secondMetric], before[secondMetric], `${id} leaves the other fault unresolved`);
    assert.deepEqual(clinic.createClinicPartialSimulation(gameCase, roots).metrics, clinic.createClinicSimulation(gameCase, true).metrics, `${id} final retest matches the existing contract`);
    const checkpoint = clinicCheckpointRules.createClinicCheckpoint({
      schemaVersion: 1, gameCase, phase: 'repair', selected: roots[1], repaired: false, partRemoved: false,
      replacementPartId: '', wrongGuesses: 0, diagnosisSelection: roots, maintenanceActionId: '', notice: '', servicedRootIds: [firstRoot],
    });
    assert.ok(checkpoint, `${id} persists a partial repair`);
    assert.deepEqual(clinicCheckpointRules.normalizeClinicCheckpoint(checkpoint)?.servicedRootIds, [firstRoot]);
    assert.equal(clinicCheckpointRules.normalizeClinicCheckpoint({ ...checkpoint, servicedRootIds: [roots[1]] }), null, `${id} rejects skipped repairs`);
    assert.equal(clinicCheckpointRules.normalizeClinicCheckpoint({ ...checkpoint, phase: 'retest', repaired: true }), null, `${id} rejects premature retest`);
  }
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
  const pc106Before = clinic.createClinicSimulation(byId['PC-106']);
  const pc106After = clinic.createClinicSimulation(byId['PC-106'], true);
  assert.ok(pc106Before.activeSignals.includes('graphics-driver-degraded'), 'driver fault must expose a dedicated software degradation signal');
  assert.ok(pc106After.metrics.fps >= byId['PC-106'].targetFps, 'driver rollback must restore same-workload FPS');
  assert.equal(pc106After.activeSignals.includes('graphics-driver-degraded'), false, 'driver rollback must clear the software fault signal');
  const pc107Before = clinic.createClinicSimulation(byId['PC-107']);
  const pc107After = clinic.createClinicSimulation(byId['PC-107'], true);
  assert.equal(pc107Before.metrics.bootStatus, '未找到启动设备', 'corrupt operating-system boot data must stop the startup chain');
  assert.equal(pc107After.metrics.bootStatus, '就绪', 'repairing operating-system boot data must restore startup');
  assert.ok(pc107Before.activeSignals.includes('boot-chain-failure'), 'OS repair case must expose the startup-chain failure signal');
  const pc108Before = clinic.createClinicSimulation(byId['PC-108']);
  const pc108After = clinic.createClinicSimulation(byId['PC-108'], true);
  assert.ok(pc108Before.metrics.fanRpm < 500 && pc108Before.metrics.cpuThrottle > 0, 'failed fan must expose low RPM and thermal throttling');
  assert.ok(pc108After.metrics.fanRpm > 1500 && pc108After.metrics.cpuThrottle === 0, 'fan replacement must restore airflow and clear thermal throttling');
  assert.ok(pc108After.metrics.fps >= byId['PC-108'].targetFps, 'fan replacement must meet the same-workload FPS target');

  const pc109Before = clinic.createClinicSimulation(byId['PC-109']);
  const pc109After = clinic.createClinicSimulation(byId['PC-109'], true);
  assert.equal(pc109Before.fileSystem?.rulesVersion, 'filesystem-repair-v1', 'PC-109 must keep its historical filesystem rule version');
  assert.equal(pc109Before.fileSystem?.mountMode, 'read-only', 'PC-109 must model read-only filesystem metadata damage');
  assert.equal(pc109Before.metrics.storageFreeSpaceGb, 120, 'PC-109 must distinguish filesystem damage from low disk space');
  assert.equal(pc109Before.metrics.writeFailure, true, 'read-only filesystem must reject writes');
  assert.ok(pc109Before.activeSignals.includes('file-system-read-only'), 'filesystem repair must expose its own diagnosis signal');
  assert.equal(pc109Before.activeSignals.includes('storage-full'), false, 'filesystem damage must not masquerade as a full disk');
  assert.equal(pc109After.fileSystem?.mountMode, 'read-write', 'the virtual maintenance action must restore read-write mounting');
  assert.equal(pc109After.metrics.writeFailure, false, 'filesystem repair must restore application writes');
  assert.ok(pc109After.metrics.fps >= byId['PC-109'].targetFps, 'filesystem repair must pass the fixed same-workload retest');
  const pc109RepairCheckpoint = clinicCheckpointRules.createClinicCheckpoint({
    schemaVersion: 1,
    gameCase: byId['PC-109'],
    phase: 'repair',
    selected: 'operatingSystem',
    repaired: false,
    partRemoved: false,
    replacementPartId: '',
    wrongGuesses: 1,
    diagnosisSelection: [],
    maintenanceActionId: 'replace-healthy-nvme',
    notice: '换盘没有修复文件系统元数据。',
  });
  assert.ok(pc109RepairCheckpoint, 'PC-109 software actions and feedback must persist in a clinic checkpoint');
  assert.ok(missionReplay.isComputerSnapshot(pc109Before), 'the optional filesystem model must pass saved replay validation');
  assert.equal(missionReplay.isComputerSnapshot({ ...pc109Before, fileSystem: { rulesVersion: 'filesystem-repair-v1', mountMode: 'formatted' } }), false,
    'invalid filesystem states must be rejected from replay snapshots');
  assert.notEqual(engine.simulationFingerprint(pc109Before), engine.simulationFingerprint({
    ...pc109Before, fileSystem: { ...pc109Before.fileSystem, mountMode: 'read-write' },
  }), 'filesystem state must affect deterministic replay fingerprints');
  const pc129Before = clinic.createClinicSimulation(byId['PC-129']);
  const pc129After = clinic.createClinicSimulation(byId['PC-129'], true);
  assert.equal(pc129Before.fileSystem?.rulesVersion, 'filesystem-repair-v2', 'the new ACL state must use the extended filesystem rule version');
  assert.equal(pc129Before.fileSystem?.mountMode, 'read-write', 'PC-129 must prove the system volume is writable');
  assert.equal(pc129Before.metrics.storageFreeSpaceGb, 120, 'PC-129 must prove the system volume has ample space');
  assert.equal(pc129Before.metrics.applicationWriteAllowed, false, 'PC-129 must deny writes only to the game process ACL');
  assert.equal(pc129Before.metrics.writeFailure, true, 'the denied save-folder ACL must block game writes');
  assert.ok(pc129Before.activeSignals.includes('application-save-permission-denied'), 'PC-129 must expose an ACL-specific software fault');
  assert.equal(pc129Before.activeSignals.includes('file-system-read-only'), false, 'PC-129 must not disguise ACL denial as a read-only volume');
  assert.equal(pc129Before.activeSignals.includes('storage-full'), false, 'PC-129 must not disguise ACL denial as a full disk');
  assert.equal(pc129After.metrics.applicationWriteAllowed, true, 'PC-129 repair must restore only the game folder write permission');
  assert.equal(pc129After.metrics.writeFailure, false, 'the virtual ACL repair must restore save writes');
  assert.equal(pc129After.activeSignals.length, 0, 'the ACL repair must clear the software fault chain');
  assert.equal(pc129Before.metrics.fps, pc109Before.metrics.fps, 'PC-109 and PC-129 must use the same seed and load for a clean cause comparison');
  assert.equal(pc129After.metrics.fps, pc109After.metrics.fps, 'the two repairs must share the same fixed-load restored performance');
  const pc129StaleSelectionCheckpoint = clinicCheckpointRules.createClinicCheckpoint({
    schemaVersion: 1,
    gameCase: byId['PC-129'],
    phase: 'repair',
    selected: 'operatingSystem',
    repaired: false,
    partRemoved: false,
    replacementPartId: '',
    wrongGuesses: 1,
    diagnosisSelection: ['operatingSystem'],
    maintenanceActionId: 'grant-everyone-full-control',
    notice: '权限范围过宽。',
  });
  assert.deepEqual(pc129StaleSelectionCheckpoint?.diagnosisSelection, [],
    'a stale selection from a prior combined case must not block saving a single-root repair checkpoint');
  assert.ok(missionReplay.isComputerSnapshot(pc129Before), 'the new ACL state must pass replay snapshot validation');
  assert.equal(missionReplay.isComputerSnapshot({ ...pc129Before, fileSystem: { ...pc129Before.fileSystem, applicationWriteAllowed: 'yes' } }), false,
    'invalid filesystem ACL state must be rejected from replay snapshots');
  assert.ok(missionReplay.isComputerSnapshot({ ...pc109Before, fileSystem: { rulesVersion: 'filesystem-repair-v1', mountMode: 'read-write' } }),
    'legacy v1 filesystem snapshots must remain replayable after the v2 ACL extension');
  assert.notEqual(engine.simulationFingerprint(pc129Before), engine.simulationFingerprint(pc129After),
    'the application directory ACL must affect deterministic replay fingerprints');
  const pc130Before = clinic.createClinicSimulation(byId['PC-130']);
  const pc130InvalidBoard = clinic.createClinicSimulation(byId['PC-130'], true, 'bms-office-4s-calibrated');
  const pc130After = clinic.createClinicSimulation(byId['PC-130'], true, 'bms-gaming-6s-calibrated');
  assert.equal(pc130Before.components.battery.health, 100, 'PC-130 must preserve healthy battery cells as a control');
  assert.equal(pc130Before.components.adapter.health, 100, 'PC-130 must preserve a healthy adapter as a control');
  assert.equal(pc130Before.metrics.batteryChargePercent, 100, 'PC-130 must reproduce full charge before the BMS diagnosis');
  assert.equal(pc130Before.portablePower?.batteryMaxDischargeW, 120, 'PC-130 must retain the healthy cell pack rated discharge limit as a control');
  assert.equal(pc130After.portablePower?.batteryMaxDischargeW, 120, 'BMS service must not change the battery cell pack rated discharge limit');
  const pc130AdapterBefore = clinic.readClinicPart(byId['PC-130'], 'adapter', pc130Before).initial;
  const pc130AdapterAfter = clinic.readClinicPart(byId['PC-130'], 'adapter', pc130After).repaired;
  assert.equal(pc130AdapterBefore, pc130AdapterAfter, 'off-line adapter evidence must not change when the BMS is serviced');
  assert.match(pc130AdapterBefore, /当前离电未参与供电/);
  assert.doesNotMatch(pc130AdapterBefore, /功率比例/);
  assert.equal(pc130Before.metrics.batteryManagementCapacityPercent, 25, 'PC-130 must expose the BMS discharge limit');
  assert.ok(pc130Before.activeSignals.includes('battery-management-discharge-limit'), 'PC-130 must expose a BMS-specific hardware signal');
  assert.ok(pc130Before.metrics.fps < byId['PC-130'].targetFps, 'PC-130 must miss its game-load FPS target before service');
  assert.ok(pc130Before.metrics.batteryRuntimeMinutes < byId['PC-130'].targetBatteryRuntimeMinutes, 'PC-130 must miss its battery-runtime target before service');
  assert.ok(pc130InvalidBoard.activeSignals.length > 0, 'an incompatible office BMS cannot clear the gaming battery fault');
  assert.equal(pc130After.metrics.batteryManagementCapacityPercent, 100, 'PC-130 service must restore the BMS discharge permission');
  assert.ok(pc130After.metrics.fps >= byId['PC-130'].targetFps, 'PC-130 service must pass the same-load FPS target');
  assert.ok(pc130After.metrics.batteryRuntimeMinutes >= byId['PC-130'].targetBatteryRuntimeMinutes, 'PC-130 service must pass the same-load runtime target');
  assert.equal(pc130After.activeSignals.length, 0, 'PC-130 BMS service must clear the fault signal');
  assert.ok(missionReplay.isComputerSnapshot(pc130Before), 'the optional BMS state must pass replay snapshot validation');
  assert.equal(missionReplay.isComputerSnapshot({ ...pc130Before, metrics: { ...pc130Before.metrics, batteryManagementCapacityPercent: 101 } }), false,
    'invalid BMS telemetry must be rejected from replay snapshots');
  assert.notEqual(engine.simulationFingerprint(pc130Before), engine.simulationFingerprint(pc130After),
    'BMS health must affect the deterministic simulation fingerprint');
  const pc131Before = clinic.createClinicSimulation(byId['PC-131']);
  const pc131RejectedPump = clinic.createClinicSimulation(byId['PC-131'], true, 'custom-loop-ddc-pump-24v');
  const pc131After = clinic.createClinicSimulation(byId['PC-131'], true, 'aio-240-pump-12v-pwm');
  assert.equal(pc131Before.thermalAssembly?.fanHealth, 100, 'PC-131 must preserve the healthy radiator fan');
  assert.equal(pc131Before.thermalAssembly?.pumpHealth, 18, 'PC-131 must isolate low pump health as the thermal root');
  assert.equal(pc131Before.metrics.fanRpm, 2000, 'PC-131 must prove normal fan RPM does not prove coolant circulation');
  assert.equal(pc131Before.metrics.waterPumpRpm, 540, 'PC-131 must expose pump under-speed telemetry');
  assert.equal(pc131Before.metrics.coolantFlowPercent, 18, 'PC-131 must expose restricted coolant flow');
  assert.ok(pc131Before.activeSignals.includes('water-pump-circulation-failure'), 'PC-131 must emit a pump-specific failure signal');
  assert.ok(pc131Before.metrics.cpuTemperature > 90 && pc131Before.metrics.cpuThrottle > 0, 'PC-131 must model downstream CPU heat throttling');
  assert.ok(pc131Before.metrics.fps < byId['PC-131'].targetFps, 'PC-131 must miss the same-load FPS target before service');
  assert.equal(pc131RejectedPump.metrics.waterPumpRpm, pc131Before.metrics.waterPumpRpm, 'PC-131 must reject the incompatible 24 V custom-loop pump without changing the simulation');
  assert.equal(pc131RejectedPump.metrics.coolantFlowPercent, pc131Before.metrics.coolantFlowPercent, 'PC-131 rejected pump must not restore coolant flow');
  assert.equal(pc131After.metrics.fanRpm, 2000, 'PC-131 pump service must keep the healthy radiator fan unchanged');
  assert.equal(pc131After.metrics.waterPumpRpm, 3000, 'PC-131 service must restore the matched pump training RPM');
  assert.equal(pc131After.metrics.coolantFlowPercent, 100, 'PC-131 service must restore coolant circulation');
  assert.equal(pc131After.metrics.cpuTemperature, 50.6, 'PC-131 service must restore CPU temperature under the same sustained load');
  assert.equal(pc131After.metrics.cpuThrottle, 0, 'PC-131 service must clear the downstream CPU thermal throttle');
  assert.ok(pc131After.metrics.fps >= byId['PC-131'].targetFps, 'PC-131 service must pass the same-load FPS target');
  assert.equal(pc131After.metrics.fps, 119.7, 'PC-131 compatible pump must match the declared fixed-load reference');
  assert.equal(pc131After.activeSignals.length, 0, 'PC-131 service must clear the pump and thermal fault signals');
  assert.ok(missionReplay.isComputerSnapshot(pc131Before), 'the optional water-pump state and telemetry must pass replay validation');
  assert.equal(missionReplay.isComputerSnapshot({ ...pc131Before, thermalAssembly: { ...pc131Before.thermalAssembly, pumpHealth: 101 } }), false,
    'out-of-range water-pump health must be rejected from replay snapshots');
  assert.equal(missionReplay.isComputerSnapshot({ ...pc131Before, metrics: { ...pc131Before.metrics, coolantFlowPercent: 101 } }), false,
    'out-of-range coolant-flow telemetry must be rejected from replay snapshots');
  assert.notEqual(engine.simulationFingerprint(pc131Before), engine.simulationFingerprint(pc131After),
    'water-pump health must affect deterministic replay fingerprints');
  const pc131RepairCheckpoint = clinicCheckpointRules.createClinicCheckpoint({
    schemaVersion: 1, gameCase: byId['PC-131'], phase: 'repair', selected: 'waterPump', repaired: false,
    partRemoved: true, replacementPartId: 'aio-240-pump-12v-pwm', wrongGuesses: 2, diagnosisSelection: [],
    maintenanceActionId: '', completedPreRepairCheckIds: ['pump-power-isolation'], notice: '回路安全检查尚未完成。',
  });
  assert.ok(pc131RepairCheckpoint, 'PC-131 must persist pump-isolation progress while liquid-loop safety is pending');
  assert.equal(clinicCheckpointRules.normalizeClinicCheckpoint({
    ...pc131RepairCheckpoint, phase: 'retest', repaired: true, partRemoved: false,
  }), null, 'PC-131 must not enter retest before both power and liquid-loop safety checks');
  assert.ok(clinicCheckpointRules.normalizeClinicCheckpoint({
    ...pc131RepairCheckpoint, phase: 'retest', repaired: true, partRemoved: false,
    completedPreRepairCheckIds: ['pump-power-isolation', 'coolant-loop-safe'],
  }), 'PC-131 may resume fixed-load retest after both safety checks');
  const pc132Before = clinic.createClinicSimulation(byId['PC-132']);
  const pc132After = clinic.createClinicSimulation(byId['PC-132'], true);
  assert.equal(pc132Before.gpuPcieLink?.generation, 3, 'PC-132 must expose the under-trained PCIe generation');
  assert.equal(pc132Before.gpuPcieLink?.laneCount, 4, 'PC-132 must expose the reduced PCIe lane count');
  assert.equal(pc132Before.metrics.gpuPcieLinkCapacityGbps, 4, 'PC-132 must expose the modeled bandwidth cap');
  assert.equal(pc132Before.metrics.gpuPcieTransferDemandGbps, 12, 'PC-132 must expose the scenario transfer demand');
  assert.equal(pc132Before.metrics.gpuPcieLinkUtilizationPercent, 300, 'PC-132 must show that transfer demand exceeds the slot link');
  assert.ok(pc132Before.activeSignals.includes('gpu-pcie-link-bandwidth-limit'), 'PC-132 must emit a slot/link-specific cause signal');
  assert.ok(pc132Before.metrics.fps < byId['PC-132'].targetFps, 'PC-132 must miss its FPS target before reseating the card');
  assert.equal(pc132After.metrics.gpuPcieGeneration, 4, 'PC-132 repair must restore the trained link generation');
  assert.equal(pc132After.metrics.gpuPcieLaneCount, 16, 'PC-132 repair must restore the full trained lane count');
  assert.equal(pc132After.metrics.gpuPcieLinkCapacityGbps, 32, 'PC-132 repair must restore modeled link capacity');
  assert.ok(pc132After.metrics.fps >= byId['PC-132'].targetFps, 'PC-132 repair must pass the same-load FPS target');
  assert.equal(pc132After.activeSignals.length, 0, 'PC-132 repair must clear the link and GPU-bound signals');
  assert.deepEqual(byId['PC-132'].repair.preRepairChecks.map(({ id }) => id), ['gpu-power-isolation', 'gpu-esd-and-latch'],
    'PC-132 must require independent GPU power and ESD/latch confirmations');
  const pc132RepairCheckpoint = clinicCheckpointRules.createClinicCheckpoint({
    schemaVersion: 1, gameCase: byId['PC-132'], phase: 'repair', selected: 'gpuPcieSlot', repaired: false,
    partRemoved: true, replacementPartId: '', wrongGuesses: 1, diagnosisSelection: [], maintenanceActionId: '',
    completedPreRepairCheckIds: ['gpu-power-isolation'], notice: '显卡已断电，检查卡扣前仍需完成防静电确认。',
  });
  assert.ok(pc132RepairCheckpoint, 'PC-132 must persist partial power-isolation progress before GPU inspection');
  assert.equal(clinicCheckpointRules.normalizeClinicCheckpoint({
    ...pc132RepairCheckpoint, phase: 'retest', repaired: true, partRemoved: false,
  }), null, 'PC-132 must not retest before ESD and latch safety is confirmed');
  assert.ok(clinicCheckpointRules.normalizeClinicCheckpoint({
    ...pc132RepairCheckpoint, phase: 'retest', repaired: true, partRemoved: false,
    completedPreRepairCheckIds: ['gpu-power-isolation', 'gpu-esd-and-latch'],
  }), 'PC-132 may retest after both GPU removal safety steps');
  assert.ok(missionReplay.isComputerSnapshot(pc132Before), 'the optional GPU PCIe state and metrics must pass replay validation');
  assert.equal(missionReplay.isComputerSnapshot({ ...pc132Before, gpuPcieLink: { ...pc132Before.gpuPcieLink, laneCount: 3 } }), false,
    'invalid GPU PCIe lane counts must be rejected from replay snapshots');
  assert.notEqual(engine.simulationFingerprint(pc132Before), engine.simulationFingerprint(pc132After),
    'GPU PCIe training state must affect deterministic replay fingerprints');
  const pc133Before = clinic.createClinicSimulation(byId['PC-133']);
  const pc133After = clinic.createClinicSimulation(byId['PC-133'], true);
  assert.equal(pc133Before.heatPipe?.efficiencyPercent, 15, 'PC-133 must model a low CPU heat-pipe transfer efficiency');
  assert.equal(pc133Before.metrics.heatPipeTransferEfficiencyPercent, 15, 'PC-133 must expose heat-pipe efficiency telemetry');
  assert.ok(pc133Before.activeSignals.includes('heat-pipe-transfer-limit'), 'PC-133 must emit a heat-pipe-specific fault signal');
  assert.equal(pc133Before.metrics.fanRpm, 2000, 'PC-133 must keep the healthy cooling fan at its original speed');
  assert.ok(pc133Before.metrics.cpuTemperature > 100 && pc133Before.metrics.cpuThrottle > 50, 'PC-133 must create a sustained thermal slowdown');
  assert.ok(pc133Before.metrics.fps < byId['PC-133'].targetFps, 'PC-133 must miss its same-load FPS target before heat-pipe repair');
  assert.equal(pc133After.metrics.heatPipeTransferEfficiencyPercent, 100, 'PC-133 repair must restore modeled heat-pipe efficiency');
  assert.equal(pc133After.metrics.fanRpm, 2000, 'PC-133 repair must preserve the healthy fan');
  assert.equal(pc133After.metrics.cpuThrottle, 0, 'PC-133 repair must clear downstream CPU thermal throttling');
  assert.ok(pc133After.metrics.fps >= byId['PC-133'].targetFps, 'PC-133 repair must pass the same-load FPS target');
  assert.equal(pc133After.activeSignals.length, 0, 'PC-133 repair must clear thermal fault signals');
  const pc134Before = clinic.createClinicSimulation(byId['PC-134']);
  const pc134After = clinic.createClinicSimulation(byId['PC-134'], true);
  assert.equal(pc134Before.memoryChannelLink?.activeChannels, 1, 'PC-134 must train only one DIMM channel before service');
  assert.equal(pc134Before.metrics.memoryUtilization, 37.5, 'PC-134 must prove memory capacity is not exhausted');
  assert.equal(pc134Before.metrics.memoryBandwidthCapacityGbps, 24, 'PC-134 must expose single-channel bandwidth capacity');
  assert.equal(pc134Before.metrics.memoryBandwidthDemandGbps, 36, 'PC-134 must expose fixed workload bandwidth demand');
  assert.ok(pc134Before.activeSignals.includes('memory-channel-bandwidth-limit'), 'PC-134 must identify a DIMM channel cause');
  assert.ok(pc134Before.metrics.fps < byId['PC-134'].targetFps, 'PC-134 single-channel run must miss its target');
  assert.equal(pc134After.memoryChannelLink?.activeChannels, 2, 'PC-134 service must restore dual-channel training');
  assert.equal(pc134After.metrics.memoryUtilization, pc134Before.metrics.memoryUtilization, 'PC-134 repair must not change capacity or working set');
  assert.equal(pc134After.metrics.memoryBandwidthCapacityGbps, 48, 'PC-134 repair must restore the expected channel bandwidth');
  assert.ok(pc134After.metrics.fps >= byId['PC-134'].targetFps, 'PC-134 dual-channel retest must pass its target');
  assert.equal(pc134After.activeSignals.length, 0, 'PC-134 repair must clear the channel fault signal');
  assert.equal(missionReplay.isComputerSnapshot(pc134Before), true, 'PC-134 single-channel checkpoint state must validate for resume and replay');
  assert.equal(missionReplay.isComputerSnapshot({ ...pc134Before, memoryChannelLink: { ...pc134Before.memoryChannelLink, activeChannels: 3 } }), false,
    'PC-134 checkpoint validation must reject impossible memory channel counts');
  const pc135Before = clinic.createClinicSimulation(byId['PC-135']);
  const pc135After = clinic.createClinicSimulation(byId['PC-135'], true);
  assert.equal(pc135Before.thermalAssembly?.fanHealth, 100, 'PC-135 must preserve the healthy fan as a control');
  assert.equal(pc135Before.thermalAssembly?.interfaceEfficiency, 100, 'PC-135 must preserve the healthy thermal interface as a control');
  assert.equal(pc135Before.thermalAssembly?.heatsinkEfficiency, 15, 'PC-135 must model dust-blocked radiator fins');
  assert.equal(pc135Before.metrics.heatsinkEfficiencyPercent, 15, 'PC-135 must expose low fin heat-exchange efficiency');
  assert.ok(pc135Before.activeSignals.includes('radiator-fin-transfer-limit'), 'PC-135 must emit a fin-specific fault signal');
  assert.equal(pc135Before.metrics.fanRpm, 2000, 'PC-135 must preserve the original fan speed');
  assert.ok(pc135Before.metrics.cpuTemperature > 100 && pc135Before.metrics.cpuThrottle > 50, 'PC-135 must model sustained thermal throttling');
  assert.ok(pc135Before.metrics.fps < byId['PC-135'].targetFps, 'PC-135 dusty fins must miss the same-load target');
  assert.equal(pc135After.metrics.heatsinkEfficiencyPercent, 100, 'PC-135 cleaning must restore fin exchange efficiency');
  assert.equal(pc135After.metrics.fanRpm, 2000, 'PC-135 must not use a fan speed change as the repair');
  assert.equal(pc135After.metrics.cpuThrottle, 0, 'PC-135 cleaning must clear thermal throttling');
  assert.ok(pc135After.metrics.fps >= byId['PC-135'].targetFps, 'PC-135 cleaned fins must pass the same-load target');
  assert.equal(pc135After.activeSignals.length, 0, 'PC-135 repair must clear the fin blockage signals');
  const pc136Before = clinic.createClinicSimulation(byId['PC-136']);
  const pc136After = clinic.createClinicSimulation(byId['PC-136'], true);
  assert.equal(pc136Before.thermalAssembly?.fanHealth, 100, 'PC-136 must preserve the healthy fan as a control');
  assert.equal(pc136Before.thermalAssembly?.heatsinkEfficiency, 100, 'PC-136 must preserve healthy radiator fins as a control');
  assert.equal(pc136Before.thermalAssembly?.intakeAirflowEfficiency, 15, 'PC-136 must model the dust-blocked case intake filter');
  assert.equal(pc136Before.metrics.intakeAirflowEfficiencyPercent, 15, 'PC-136 must expose restricted case intake airflow');
  assert.equal(pc136Before.metrics.heatsinkEfficiencyPercent, 100, 'PC-136 must distinguish clean radiator fins from its blocked upstream filter');
  assert.ok(pc136Before.activeSignals.includes('case-intake-airflow-limit'), 'PC-136 must emit an intake-specific fault signal');
  assert.equal(pc136Before.metrics.fanRpm, 2000, 'PC-136 must preserve the original fan speed');
  assert.ok(pc136Before.metrics.fps < byId['PC-136'].targetFps, 'PC-136 restricted intake must miss the same-load target');
  assert.equal(pc136After.metrics.intakeAirflowEfficiencyPercent, 100, 'PC-136 filter service must restore intake airflow');
  assert.equal(pc136After.metrics.heatsinkEfficiencyPercent, 100, 'PC-136 filter service must not change healthy radiator fin efficiency');
  assert.equal(pc136After.metrics.fanRpm, 2000, 'PC-136 must not use fan speed as the repair');
  assert.equal(pc136After.metrics.fps, 119.7, 'PC-136 must match its verified fixed-seed repaired FPS');
  assert.equal(pc136Before.metrics.fps, 46.7, 'PC-136 must match its verified fixed-seed intake-limited FPS');
  assert.equal(pc136After.metrics.cpuThrottle, 0, 'PC-136 filter service must clear thermal throttling');
  assert.equal(pc136After.activeSignals.length, 0, 'PC-136 repair must clear the intake blockage signal');
  assert.equal(missionReplay.isComputerSnapshot(pc136Before), true, 'PC-136 airflow state must validate for checkpoint and replay');
  assert.equal(missionReplay.isComputerSnapshot({ ...pc136Before, thermalAssembly: { ...pc136Before.thermalAssembly, intakeAirflowEfficiency: 101 } }), false,
    'PC-136 checkpoint validation must reject impossible intake airflow efficiency');
  assert.notEqual(engine.simulationFingerprint(pc136Before), engine.simulationFingerprint(pc136After),
    'PC-136 intake airflow must affect deterministic replay fingerprints');
  const pc137Before = clinic.createClinicSimulation(byId['PC-137']);
  const pc137After = clinic.createClinicSimulation(byId['PC-137'], true);
  assert.equal(pc137Before.metrics.fps, byId['PC-137'].initialMetrics.fps, 'PC-137 content must match its fixed-seed initial render FPS');
  assert.equal(pc137After.metrics.fps, byId['PC-137'].repairedMetrics.fps, 'PC-137 content must match its fixed-seed repaired render FPS');
  assert.equal(pc137Before.metrics.fps, pc137After.metrics.fps, 'PC-137 must keep GPU rendering FPS unchanged while repairing the dock');
  assert.equal(pc137Before.metrics.displayCableMaxRefreshHz, 144, 'PC-137 must preserve the healthy video cable capacity');
  assert.equal(pc137Before.metrics.displayDockMaxRefreshHz, 60, 'PC-137 must model the dock-limited output mode');
  assert.equal(pc137Before.metrics.displayRefreshHz, 60, 'PC-137 must expose the refresh rate received by the display');
  assert.ok(pc137Before.activeSignals.includes('display-dock-bandwidth-limit'), 'PC-137 must emit a dock-specific fault signal');
  assert.equal(pc137After.metrics.displayDockMaxRefreshHz, 144, 'PC-137 dock replacement must restore target output capability');
  assert.equal(pc137After.metrics.displayRefreshHz, 144, 'PC-137 replacement dock must restore the display mode');
  assert.equal(pc137After.activeSignals.length, 0, 'PC-137 replacement must clear its dock fault signal');
  assert.equal(missionReplay.isComputerSnapshot(pc137Before), true, 'PC-137 dock state must validate for checkpoint and replay');
  assert.equal(missionReplay.isComputerSnapshot({ ...pc137Before, displayLink: { ...pc137Before.displayLink, dockMaxRefreshHz: 61 } }), false,
    'PC-137 replay validation must reject unsupported dock mode ceilings');
  assert.notEqual(engine.simulationFingerprint(pc137Before), engine.simulationFingerprint(pc137After),
    'PC-137 dock output capability must affect deterministic replay fingerprints');
  const pc138Before = clinic.createClinicSimulation(byId['PC-138']);
  const pc138After = clinic.createClinicSimulation(byId['PC-138'], true);
  assert.equal(Math.round(pc138Before.metrics.fps), Math.round(byId['PC-138'].initialMetrics.fps), 'PC-138 must match its fixed-seed laptop render FPS');
  assert.equal(Math.round(pc138After.metrics.fps), Math.round(byId['PC-138'].repairedMetrics.fps), 'PC-138 must match its fixed-seed repaired render FPS');
  assert.equal(pc138Before.metrics.fps, pc138After.metrics.fps, 'PC-138 eDP repair must not claim a GPU render-FPS increase');
  assert.equal(pc138Before.metrics.displayCableMaxRefreshHz, 60, 'PC-138 must model the restricted internal eDP channel');
  assert.equal(pc138Before.metrics.displayRefreshHz, 60, 'PC-138 must expose the internal panel mode received over eDP');
  assert.equal(pc138After.metrics.displayCableMaxRefreshHz, 144, 'PC-138 eDP service must restore internal link capacity');
  assert.equal(pc138After.metrics.displayRefreshHz, 144, 'PC-138 eDP service must restore the internal panel mode');
  assert.ok(pc138Before.activeSignals.includes('display-link-bandwidth-limit'), 'PC-138 must emit the display-link limit fault signal');
  assert.equal(pc138After.activeSignals.length, 0, 'PC-138 eDP repair must clear its fault signal');
  assert.equal(missionReplay.isComputerSnapshot(pc138Before), true, 'PC-138 laptop eDP state must validate for checkpoint and replay');
  assert.equal(missionReplay.isComputerSnapshot({ ...pc138Before, displayLink: { ...pc138Before.displayLink, cableMaxRefreshHz: 145 } }), false,
    'PC-138 replay validation must reject unsupported internal eDP mode ceilings');
  assert.notEqual(engine.simulationFingerprint(pc138Before), engine.simulationFingerprint(pc138After),
    'PC-138 internal display link repair must affect deterministic replay fingerprints');
  const pc139Before = clinic.createClinicSimulation(byId['PC-139']);
  const pc139After = clinic.createClinicSimulation(byId['PC-139'], true);
  assert.equal(Math.round(pc139Before.metrics.fps), Math.round(byId['PC-139'].initialMetrics.fps), 'PC-139 must match its fixed-seed laptop render FPS');
  assert.equal(Math.round(pc139After.metrics.fps), Math.round(byId['PC-139'].repairedMetrics.fps), 'PC-139 must match its fixed-seed repaired render FPS');
  assert.equal(pc139Before.metrics.gpuRenderFps, pc139After.metrics.gpuRenderFps, 'PC-139 panel replacement must keep GPU render FPS unchanged');
  assert.ok(pc139Before.metrics.fps < pc139After.metrics.fps, 'PC-139 panel replacement must restore effective displayed game FPS');
  assert.equal(pc139Before.metrics.displayRefreshHz, 57.6, 'PC-139 must model the degraded panel self-test ceiling');
  assert.equal(pc139Before.metrics.displayCableMaxRefreshHz, 144, 'PC-139 must preserve full eDP link capacity before repair');
  assert.equal(pc139After.metrics.displayRefreshHz, 144, 'PC-139 panel replacement must restore the internal display mode');
  assert.equal(pc139After.metrics.displayCableMaxRefreshHz, 144, 'PC-139 panel replacement must leave the eDP cable unchanged');
  assert.ok(pc139Before.activeSignals.includes('display-refresh-limit'), 'PC-139 must emit a panel-limited refresh signal');
  assert.equal(pc139After.activeSignals.length, 0, 'PC-139 panel replacement must clear its display fault signal');
  assert.equal(missionReplay.isComputerSnapshot(pc139Before), true, 'PC-139 degraded panel state must validate for replay');
  assert.notEqual(engine.simulationFingerprint(pc139Before), engine.simulationFingerprint(pc139After),
    'PC-139 panel repair must change the deterministic replay fingerprint');

  const pc140Before = clinic.createClinicSimulation(byId['PC-140']);
  const pc140After = clinic.createClinicSimulation(byId['PC-140'], true);
  assert.equal(pc140Before.metrics.fps, byId['PC-140'].initialMetrics.fps, 'PC-140 must match its fixed-seed SSD thermal FPS');
  assert.equal(pc140After.metrics.fps, byId['PC-140'].repairedMetrics.fps, 'PC-140 must match its fixed-seed repaired FPS');
  assert.equal(pc140Before.metrics.storageControllerTemperatureC, 103.4, 'PC-140 must overheat the SSD controller');
  assert.equal(pc140Before.metrics.storageThermalThrottlePercent, 68.2, 'PC-140 must throttle the storage path before repair');
  assert.equal(pc140Before.metrics.storageLinkMaxReadMbps, 1200, 'PC-140 must preserve the healthy PCIe 4.0 x4 link');
  assert.equal(pc140Before.metrics.storageLinkMaxReadMbps, pc140After.metrics.storageLinkMaxReadMbps, 'PC-140 must not alter the link during heatsink service');
  assert.equal(pc140After.metrics.storageControllerTemperatureC, 65, 'PC-140 heatsink service must restore modeled controller temperature');
  assert.equal(pc140After.metrics.storageThermalThrottlePercent, 0, 'PC-140 heatsink service must clear thermal throttling');
  assert.ok(pc140Before.metrics.fps < pc140After.metrics.fps, 'PC-140 must restore the same-load preview frame rate');
  assert.ok(pc140Before.activeSignals.includes('storage-controller-thermal-throttle'), 'PC-140 must emit an SSD thermal fault signal');
  assert.equal(pc140After.activeSignals.length, 0, 'PC-140 heatsink repair must clear its storage fault signals');
  assert.equal(missionReplay.isComputerSnapshot(pc140Before), true, 'PC-140 thermal state must validate for replay and checkpoints');
  assert.notEqual(engine.simulationFingerprint(pc140Before), engine.simulationFingerprint(pc140After), 'PC-140 repair must alter the deterministic replay fingerprint');
  const pc157 = byId['PC-157'];
  const pc157Replacement = pc157.replacementPlan.compatiblePartIds[0];
  const pc157Before = clinic.createClinicSimulation(pc157);
  const pc157After = clinic.createClinicSimulation(pc157, true, pc157Replacement);
  assert.deepEqual(pc157Before.storageMedia, { rulesVersion: 'storage-media-v1' }, 'PC-157 must use its explicit versioned media model');
  assert.equal(pc157Before.metrics.storageMediaHealthPercent, 22, 'PC-157 must start with degraded media health');
  assert.equal(pc157Before.metrics.storageMediaRetryPercent, 58.5, 'PC-157 must start with elevated read retries');
  assert.equal(pc157Before.metrics.storageMediaReadCapacityMbps, 373.5, 'PC-157 must apply retries to effective SSD read capacity');
  assert.equal(pc157Before.metrics.storageThermalThrottlePercent, 0, 'PC-157 must keep temperature and thermal throttling healthy');
  assert.equal(pc157Before.metrics.storageLinkMaxReadMbps, 1200, 'PC-157 must keep the PCIe x4 link healthy');
  assert.ok(pc157Before.activeSignals.includes('storage-media-retry'), 'PC-157 must emit the independent media degradation signal');
  assert.equal(pc157After.metrics.storageMediaHealthPercent, 100, 'compatible SSD replacement must restore media health');
  assert.equal(pc157After.metrics.storageMediaRetryPercent, 0, 'compatible SSD replacement must clear retries');
  assert.equal(pc157After.metrics.storageLinkMaxReadMbps, pc157Before.metrics.storageLinkMaxReadMbps, 'PC-157 must not change the healthy PCIe link during replacement');
  assert.ok(pc157After.metrics.fps >= pc157.targetFps, 'PC-157 SSD replacement must pass the same-load preview target');
  assert.equal(pc157After.activeSignals.length, 0, 'PC-157 replacement must clear all modeled storage fault signals');
  assert.equal(missionReplay.isComputerSnapshot({ ...pc157Before, storageMedia: { rulesVersion: 'storage-media-v1', health: 22 } }), false, 'PC-157 replay validation must reject unversioned extra media fields');
  assert.equal(missionReplay.isComputerSnapshot(pc157Before), true, 'PC-157 media state and telemetry must validate for replay');
  assert.equal(missionReplay.isComputerSnapshot({ ...pc157Before, storageMedia: { rulesVersion: 'storage-media-v2' } }), false, 'PC-157 replay validation must reject unknown media-model versions');
  assert.equal(missionReplay.isComputerSnapshot({ ...pc157Before, metrics: { ...pc157Before.metrics, storageMediaRetryPercent: 0 } }), false, 'PC-157 replay validation must reject media telemetry inconsistent with component health');
  assert.equal(pc140Before.storageMedia, undefined, 'older SSD thermal cases must keep their historical snapshot model');
  assert.equal(pc140Before.metrics.storageMediaHealthPercent, undefined, 'older SSD thermal metrics must not be rewritten by the optional media model');
  assert.notEqual(engine.simulationFingerprint(pc157Before), engine.simulationFingerprint(pc157After), 'PC-157 replacement must change deterministic replay fingerprints');
  const pc157Report = clinicRecords.normalizeClinicCaseRecord(clinicRecordsForCases.find(({ caseId }) => caseId === 'PC-157'));
  assert.equal(pc157Report.metrics.before.storageMediaHealthPercent, 22, 'PC-157 report must preserve degraded pre-repair health');
  assert.equal(pc157Report.metrics.before.storageMediaRetryPercent, 58.5, 'PC-157 report must preserve pre-repair read retries');
  assert.equal(pc157Report.metrics.after.storageMediaHealthPercent, 100, 'PC-157 report must preserve repaired media health');
  assert.equal(pc157Report.metrics.after.storageMediaRetryPercent, 0, 'PC-157 report must preserve cleared retries');
  assert.equal(pc157Report.repair.installedPart?.id, pc157Replacement, 'PC-157 report must preserve the selected compatible replacement');
  const pc158 = byId['PC-158'];
  const pc158Replacement = pc158.replacementPlan.compatiblePartIds[0];
  const pc158Before = clinic.createClinicSimulation(pc158);
  const pc158After = clinic.createClinicSimulation(pc158, true, pc158Replacement);
  assert.equal(pc158Before.components.memory.health, 35, 'PC-158 must model the degraded memory module');
  assert.equal(pc158Before.metrics.memoryUtilization, 100, 'PC-158 must saturate usable memory before repair');
  assert.equal(pc158Before.metrics.storageActivity, 100, 'PC-158 must model paging as a secondary effect');
  assert.ok(pc158Before.metrics.fps < pc158.targetFps, 'PC-158 must miss its same-load target before service');
  assert.equal(pc158After.components.memory.health, 100, 'PC-158 replacement must restore memory health');
  assert.equal(pc158After.profile.memoryCapacityGb, 32, 'PC-158 must install the catalogued 32 GB kit');
  assert.equal(pc158After.metrics.memoryUtilization, 87.5, 'PC-158 must leave working-set headroom after repair');
  assert.equal(pc158After.metrics.storageActivity, 34.6, 'PC-158 must reduce paging after the same-load repair');
  assert.ok(pc158After.metrics.fps >= pc158.targetFps, 'PC-158 memory replacement must pass the same-load target');
  assert.equal(pc158After.activeSignals.length, 0, 'PC-158 repair must clear modeled memory fault signals');
  const pc159 = byId['PC-159'];
  const pc159Replacement = pc159.replacementPlan.compatiblePartIds[0];
  const pc159Before = clinic.createClinicSimulation(pc159);
  const pc159After = clinic.createClinicSimulation(pc159, true, pc159Replacement);
  assert.equal(pc159Before.components.psu.health, 30, 'PC-159 must model degraded PSU output health');
  assert.equal(pc159Before.profile.psuCapacityW, 850, 'PC-159 must distinguish PSU health from rated wattage');
  assert.equal(pc159Before.metrics.gpuPowerLimit, 24.1, 'PC-159 must show GPU power protection before repair');
  assert.ok(pc159Before.metrics.fps < pc159.targetFps, 'PC-159 must miss its same-load target before service');
  assert.equal(pc159After.profile.psuCapacityW, 650, 'PC-159 must install the catalogued 650 W ATX unit');
  assert.equal(pc159After.components.psu.health, 100, 'PC-159 replacement must restore PSU output health');
  assert.equal(pc159After.metrics.gpuPowerLimit, 0, 'PC-159 repair must clear GPU power protection');
  assert.ok(pc159After.metrics.fps >= pc159.targetFps, 'PC-159 PSU replacement must pass the same-load target');
  assert.equal(pc159After.activeSignals.length, 0, 'PC-159 repair must clear modeled power fault signals');
  const pc104 = byId['PC-104'];
  const pc104Replacement = pc104.replacementPlan.compatiblePartIds[0];
  const pc104Before = clinic.createClinicSimulation(pc104);
  const pc104After = clinic.createClinicSimulation(pc104, true, pc104Replacement);
  assert.equal(pc104.replacementPlan.category, 'battery', 'PC-104 must replace the laptop battery');
  assert.equal(pc104Before.portablePower?.batteryMaxDischargeW, 24, 'PC-104 must model the aged pack’s 24 W output ceiling');
  assert.equal(pc104Before.components.battery.health, 20, 'PC-104 must preserve the aged battery capacity-health reading');
  assert.equal(pc104Before.metrics.batteryRuntimeMinutes, 6, 'PC-104 must reproduce short unplugged runtime');
  assert.equal(pc104Before.metrics.portablePowerRatio, 0.2, 'PC-104 must limit unplugged performance to available discharge watts');
  assert.equal(pc104Before.portablePower.rulesVersion, 'laptop-power-v2', 'new laptop cases must pin the power draw model version');
  assert.equal(pc104Before.metrics.systemPowerW, 24, 'PC-104 system draw must respect the aged battery output ceiling');
  assert.equal(pc104Before.metrics.powerHeadroomW, -96, 'PC-104 must report the shortfall against its fixed 120 W load');
  const legacyLaptopPowerState = {
    ...pc104Before,
    portablePower: { ...pc104Before.portablePower, rulesVersion: 'laptop-power-v1' },
  };
  assert.ok(missionReplay.isComputerSnapshot(legacyLaptopPowerState), 'legacy laptop power-v1 snapshots remain valid');
  assert.ok(engine.stepSimulation(legacyLaptopPowerState).metrics.systemPowerW > 400,
    'existing laptop-power-v1 simulation snapshots retain their frozen historical power calculation');
  assert.equal(missionReplay.isComputerSnapshot({ ...pc104Before, rulesVersion: 'pc-world-sim-1' }), false,
    'laptop-power-v2 must not be accepted in a legacy outer simulation snapshot');
  assert.equal(pc104After.portablePower?.batteryCapacityWh, 80, 'PC-104 must apply the selected battery capacity');
  assert.equal(pc104After.portablePower?.batteryMaxDischargeW, 120, 'PC-104 must apply the selected battery discharge rating');
  assert.equal(pc104After.components.battery.health, 95, 'PC-104 report must use the selected catalog battery health, not claim 100%');
  assert.equal(pc104After.metrics.batteryRuntimeMinutes, 38, 'PC-104 capacity health must affect runtime while its discharge rating covers the load');
  assert.equal(pc104After.metrics.portablePowerRatio, 1, 'PC-104 selected max discharge must cover the unchanged workload');
  assert.equal(pc104After.metrics.systemPowerW, 120, 'PC-104 draw must match the restored battery-fed workload');
  assert.equal(pc104After.metrics.powerHeadroomW, 0, 'PC-104 must show no excess output over the fixed load');
  assert.ok(pc104After.metrics.fps >= pc104.targetFps, 'PC-104 battery replacement must pass the same unplugged workload');
  assert.equal(pc104After.activeSignals.length, 0, 'PC-104 battery replacement must clear power and runtime signals');
  assert.equal(clinic.createClinicSimulation(pc104, true, 'battery-gaming-80-worn').metrics.fps, pc104Before.metrics.fps,
    'PC-104 must refuse a battery that is not in its compatible replacement list');
  const pc104Reading = clinic.readClinicPart(pc104, 'battery', pc104After, pc104Replacement);
  assert.match(pc104Reading.currentConfiguration, /battery-gaming-80-new|GAMING-6S 80 Wh 新电池/);
  assert.match(pc104Reading.repaired, /95%/);
  assert.match(pc104Reading.repaired, /38/);
  assert.ok(missionReplay.isComputerSnapshot(pc104After), 'the new optional battery discharge field must pass replay validation');
  assert.equal(missionReplay.isComputerSnapshot({ ...pc104After, portablePower: { ...pc104After.portablePower, batteryMaxDischargeW: 501 } }), false,
    'replay validation must reject an out-of-range battery discharge rating');
  const legacyPowerSnapshot = { ...pc104Before, portablePower: { ...pc104Before.portablePower } };
  delete legacyPowerSnapshot.portablePower.batteryMaxDischargeW;
  assert.ok(missionReplay.isComputerSnapshot(legacyPowerSnapshot), 'legacy battery snapshots without an explicit discharge rating must remain valid');
  assert.equal(Object.hasOwn(JSON.parse(engine.simulationFingerprint(legacyPowerSnapshot)), 'portablePower'), false,
    'legacy simulation fingerprints must retain the pre-field shape when no explicit power model was present');
  assert.notEqual(engine.simulationFingerprint(pc104Before), engine.simulationFingerprint(pc104After), 'the selected battery must affect deterministic simulation fingerprints');

  const pc105 = byId['PC-105'];
  const pc105Replacement = pc105.replacementPlan.compatiblePartIds[0];
  const pc105Before = clinic.createClinicSimulation(pc105);
  const pc105After = clinic.createClinicSimulation(pc105, true, pc105Replacement);
  assert.equal(pc105.replacementPlan.category, 'adapter', 'PC-105 must replace the external laptop adapter');
  assert.equal(pc105Before.portablePower?.mode, 'adapter', 'PC-105 must test under the plugged-in power mode');
  assert.equal(pc105Before.metrics.batteryChargePercent, 0, 'PC-105 must keep the battery unable to buffer adapter wattage');
  assert.equal(pc105Before.metrics.adapterAvailablePowerW, 65, 'PC-105 must model the underpowered 65 W adapter');
  assert.equal(pc105Before.metrics.portablePowerDemandW, 160, 'PC-105 must retain the fixed 160 W workload');
  assert.equal(pc105Before.metrics.systemPowerW, 65, 'PC-105 draw must respect the underpowered adapter output');
  assert.equal(pc105Before.metrics.powerHeadroomW, -95, 'PC-105 must report the shortfall against its fixed 160 W load');
  const pc105BatteryReading = clinic.readClinicPart(pc105, 'battery', pc105Before);
  assert.match(pc105BatteryReading.initial, /电量 0%.*本次由适配器承担/, 'PC-105 healthy battery evidence must distinguish an empty battery from a failed adapter');
  assert.equal(pc105After.portablePower?.adapterRatedW, 180, 'PC-105 must apply the selected adapter wattage');
  assert.equal(pc105After.metrics.adapterAvailablePowerW, 180, 'PC-105 must report the selected adapter output');
  assert.equal(pc105After.metrics.systemPowerW, 160, 'PC-105 draw must match the fixed workload after repair');
  assert.equal(pc105After.metrics.powerHeadroomW, 20, 'PC-105 must report 20 W of adapter headroom after repair');
  assert.equal(pc105After.metrics.portablePowerDemandW, pc105Before.metrics.portablePowerDemandW, 'PC-105 must preserve the same workload demand');
  assert.equal(pc105After.components.battery.health, 100, 'PC-105 must retain the healthy battery control');
  assert.equal(pc105After.metrics.batteryChargePercent, 0, 'PC-105 must retain the same zero-charge plugged-in condition');
  assert.ok(pc105After.metrics.fps >= pc105.targetFps, 'PC-105 adapter replacement must pass the same plugged-in workload');
  assert.equal(pc105After.activeSignals.length, 0, 'PC-105 adapter replacement must clear modeled power faults');
  assert.equal(clinic.createClinicSimulation(pc105, true, 'adapter-gaming-120').metrics.fps, pc105Before.metrics.fps,
    'PC-105 must refuse an adapter that cannot cover the selected plan’s load requirement');
  const pc105Reading = clinic.readClinicPart(pc105, 'adapter', pc105After, pc105Replacement);
  assert.match(pc105Reading.currentConfiguration, /180 W/);
  assert.match(pc105Reading.repaired, /180 W/);
  assert.notEqual(engine.simulationFingerprint(pc105Before), engine.simulationFingerprint(pc105After), 'the selected adapter must affect deterministic simulation fingerprints');
  assert.ok(missionReplay.isComputerSnapshot(pc133Before), 'heat-pipe state and telemetry must pass replay validation');
  assert.equal(missionReplay.isComputerSnapshot({ ...pc133Before, heatPipe: { ...pc133Before.heatPipe, efficiencyPercent: 101 } }), false,
    'out-of-range heat-pipe efficiency must be rejected from replay snapshots');
  assert.notEqual(engine.simulationFingerprint(pc133Before), engine.simulationFingerprint(pc133After),
    'heat-pipe efficiency must affect deterministic replay fingerprints');
  const pc110Before = clinic.createClinicSimulation(byId['PC-110']);
  const pc110After = clinic.createClinicSimulation(byId['PC-110'], true);
  assert.equal(pc110Before.softwareService?.status, 'running', 'PC-110 must begin with the background service active');
  assert.ok(pc110Before.activeSignals.includes('background-service-overload'), 'PC-110 must expose a software service diagnosis signal');
  assert.ok(pc110Before.metrics.cpuUtilization >= 95, 'PC-110 background CPU demand must saturate the CPU');
  assert.ok(pc110Before.metrics.memoryUtilization >= 95 && pc110Before.activeSignals.includes('memory-pressure'), 'PC-110 service memory must create paging pressure');
  assert.equal(pc110Before.metrics.writeFailure, false, 'PC-110 paging pressure must not be confused with a failed filesystem');
  assert.equal(pc110After.softwareService?.status, 'disabled', 'PC-110 repair must disable the service');
  assert.equal(pc110After.activeSignals.length, 0, 'PC-110 repair must clear every active fault signal');
  assert.ok(pc110After.metrics.cpuUtilization < pc110Before.metrics.cpuUtilization, 'PC-110 repair must release CPU time');
  assert.ok(pc110After.metrics.memoryUtilization < pc110Before.metrics.memoryUtilization, 'PC-110 repair must release working memory');
  assert.ok(pc110After.metrics.storageActivity < pc110Before.metrics.storageActivity, 'PC-110 repair must reduce paging storage activity');
  assert.ok(pc110After.metrics.fps >= byId['PC-110'].targetFps, 'PC-110 service repair must pass the fixed same-workload FPS target');
  const pc110RepairCheckpoint = clinicCheckpointRules.createClinicCheckpoint({
    schemaVersion: 1,
    gameCase: byId['PC-110'],
    phase: 'repair',
    selected: 'operatingSystem',
    repaired: false,
    partRemoved: false,
    replacementPartId: '',
    wrongGuesses: 1,
    diagnosisSelection: [],
    maintenanceActionId: 'replace-cpu-for-service-load',
    notice: '更换处理器没有停止后台服务。',
  });
  assert.ok(pc110RepairCheckpoint, 'PC-110 software action feedback must persist in a clinic checkpoint');
  assert.ok(missionReplay.isComputerSnapshot(pc110Before), 'the optional software service model must pass saved replay validation');
  assert.equal(missionReplay.isComputerSnapshot({ ...pc110Before, softwareService: { rulesVersion: 'software-service-v1', status: 'paused', cpuDemand: 20, memoryFootprintGb: 6 } }), false,
    'invalid software service states must be rejected from replay snapshots');
  assert.notEqual(engine.simulationFingerprint(pc110Before), engine.simulationFingerprint({
    ...pc110Before, softwareService: { ...pc110Before.softwareService, status: 'disabled' },
  }), 'software service state must affect deterministic replay fingerprints');
  const pc111Before = clinic.createClinicSimulation(byId['PC-111']);
  const pc111After = clinic.createClinicSimulation(byId['PC-111'], true);
  assert.equal(pc111Before.thermalAssembly?.fanHealth, 100, 'PC-111 must keep the fan healthy while the thermal interface is faulty');
  assert.equal(pc111Before.thermalAssembly?.interfaceEfficiency, 22, 'PC-111 must model a degraded thermal interface separately from fan health');
  assert.ok(pc111Before.metrics.fanRpm >= 1900, 'PC-111 must show normal fan RPM during thermal transfer failure');
  assert.ok(pc111Before.metrics.cpuThrottle >= 70, 'PC-111 thermal interface fault must cause sustained CPU protection throttling');
  assert.ok(pc111After.metrics.cpuThrottle === 0 && pc111After.metrics.fanRpm >= 1900, 'PC-111 repair must restore heat transfer without replacing its fan');
  assert.ok(pc111After.metrics.fps >= byId['PC-111'].targetFps, 'PC-111 thermal interface repair must meet the same-workload FPS target');
  assert.notEqual(engine.simulationFingerprint(pc111Before), engine.simulationFingerprint({
    ...pc111Before, thermalAssembly: { ...pc111Before.thermalAssembly, interfaceEfficiency: 100 },
  }), 'thermal interface efficiency must affect deterministic replay fingerprints');
  const pc112Before = clinic.createClinicSimulation(byId['PC-112']);
  const pc112After = clinic.createClinicSimulation(byId['PC-112'], true);
  assert.equal(pc112Before.components.motherboard.health, 100, 'PC-112 must distinguish VRM thermal service from motherboard replacement');
  assert.ok(pc112Before.metrics.vrmTemperatureC > 150 && pc112Before.metrics.vrmPowerLimitPercent >= 70, 'PC-112 must expose a hot VRM and its CPU power limit');
  assert.ok(pc112Before.metrics.cpuTemperature < 90 && pc112Before.metrics.cpuThrottle === 0, 'PC-112 must distinguish VRM protection from CPU thermal throttling');
  assert.equal(pc112Before.metrics.gpuPowerLimit, 0, 'PC-112 must show a healthy PSU with no GPU power limit');
  assert.ok(pc112Before.activeSignals.includes('vrm-power-delivery-limit'), 'PC-112 must expose a dedicated motherboard VRM diagnosis signal');
  assert.equal(pc112After.metrics.vrmPowerLimitPercent, 0, 'PC-112 repair must clear the VRM CPU power limit');
  assert.ok(pc112After.metrics.vrmTemperatureC < 105 && pc112After.metrics.fps >= byId['PC-112'].targetFps, 'PC-112 repair must restore VRM temperature and same-workload FPS');
  assert.ok(missionReplay.isComputerSnapshot(pc112Before), 'the optional motherboard power model must pass saved replay validation');
  assert.equal(missionReplay.isComputerSnapshot({ ...pc112Before, motherboardPower: { rulesVersion: 'motherboard-power-v1', vrmCoolingEfficiency: 101 } }), false,
    'invalid VRM thermal states must be rejected from replay snapshots');
  assert.notEqual(engine.simulationFingerprint(pc112Before), engine.simulationFingerprint({
    ...pc112Before, motherboardPower: { ...pc112Before.motherboardPower, vrmCoolingEfficiency: 100 },
  }), 'VRM cooling efficiency must affect deterministic replay fingerprints');
  const pc113Before = clinic.createClinicSimulation(byId['PC-113']);
  const pc113After = clinic.createClinicSimulation(byId['PC-113'], true);
  assert.equal(pc113Before.metrics.cmosBatteryVoltageV, 1.26, 'PC-113 must expose the depleted CMOS backup-cell voltage');
  assert.equal(pc113Before.metrics.firmwareSettingsRetained, false, 'PC-113 must lose settings after a full power-off');
  assert.equal(pc113Before.metrics.bootStatus, '启动顺序丢失', 'a weak CMOS cell must stop boot at the reset boot order');
  assert.ok(pc113Before.activeSignals.includes('cmos-settings-reset') && pc113Before.activeSignals.includes('boot-chain-failure'), 'PC-113 must distinguish RTC backup-power loss in boot telemetry');
  assert.equal(pc113After.metrics.bootStatus, '就绪', 'PC-113 battery service and UEFI setup must restore boot');
  assert.equal(pc113After.metrics.firmwareSettingsRetained, true, 'PC-113 repair must retain date and boot configuration');
  assert.equal(pc113Before.metrics.fps, 0, 'CMOS failure must show that the boot workload never reached the OS');
  assert.ok(pc113After.metrics.fps >= byId['PC-113'].targetFps * 0.9, 'CMOS repair must pass the same boot-workload threshold');
  assert.ok(missionReplay.isComputerSnapshot(pc113Before), 'the optional CMOS battery model must pass saved replay validation');
  assert.equal(missionReplay.isComputerSnapshot({ ...pc113Before, cmosBattery: { rulesVersion: 'cmos-battery-v1', healthPercent: 101, bootOrderConfigured: true } }), false,
    'invalid CMOS battery health must be rejected from replay snapshots');
  assert.notEqual(engine.simulationFingerprint(pc113Before), engine.simulationFingerprint({
    ...pc113Before, cmosBattery: { ...pc113Before.cmosBattery, healthPercent: 100 },
  }), 'CMOS battery state must affect deterministic replay fingerprints');
  const pc114Before = clinic.createClinicSimulation(byId['PC-114']);
  const pc114After = clinic.createClinicSimulation(byId['PC-114'], true);
  assert.equal(pc114Before.components.network.health, 100, 'PC-114 must keep the healthy NIC as a control');
  assert.equal(pc114Before.metrics.networkLinkSpeedMbps, 100, 'PC-114 must expose the cable-limited 100 Mbps link');
  assert.equal(pc114Before.metrics.networkLinkErrorsPercent, 6.5, 'PC-114 must expose estimated physical-link errors');
  assert.equal(pc114Before.metrics.networkLatencyMs, 191, 'PC-114 must expose elevated latency before cable replacement');
  assert.equal(pc114Before.metrics.packetLossPercent, 36, 'PC-114 must expose packet loss before cable replacement');
  assert.equal(pc114After.metrics.networkLinkSpeedMbps, 1000, 'PC-114 repair must renegotiate the same link to gigabit');
  assert.equal(pc114After.metrics.networkLinkErrorsPercent, 0, 'PC-114 repair must clear estimated physical-link errors');
  assert.equal(pc114After.metrics.networkLatencyMs, 22.7, 'PC-114 must show lower latency under the same network workload');
  assert.equal(pc114After.metrics.packetLossPercent, 0, 'PC-114 must clear packet loss under the same network workload');
  assert.equal(pc114Before.metrics.fps, pc114After.metrics.fps, 'network cable service must not invent an FPS uplift');
  assert.ok(missionReplay.isComputerSnapshot(pc114Before), 'the optional Ethernet-link model must pass saved replay validation');
  assert.equal(missionReplay.isComputerSnapshot({ ...pc114Before, networkLink: { rulesVersion: 'network-link-v1', cableIntegrityPercent: 101, negotiatedSpeedMbps: 100 } }), false,
    'invalid cable integrity must be rejected from replay snapshots');
  assert.notEqual(engine.simulationFingerprint(pc114Before), engine.simulationFingerprint({
    ...pc114Before, networkLink: { ...pc114Before.networkLink, cableIntegrityPercent: 100 },
  }), 'cable integrity must affect deterministic replay fingerprints');
  const pc115Before = clinic.createClinicSimulation(byId['PC-115']);
  const pc115After = clinic.createClinicSimulation(byId['PC-115'], true);
  assert.equal(pc115Before.components.display.health, 100, 'PC-115 must preserve the healthy monitor as a control');
  assert.equal(pc115Before.metrics.displayCableMaxRefreshHz, 60, 'PC-115 must expose the old video cable 60 Hz mode limit');
  assert.equal(pc115Before.metrics.displayRefreshHz, 60, 'PC-115 must show the screen output limited to 60 Hz');
  assert.equal(pc115After.metrics.displayRefreshHz, 144, 'PC-115 cable service must restore the monitor output mode to 144 Hz');
  assert.equal(pc115Before.metrics.fps, pc115After.metrics.fps, 'video cable service must keep GPU-rendered FPS unchanged');
  assert.ok(missionReplay.isComputerSnapshot(pc115Before), 'the optional display-link model must pass saved replay validation');
  assert.equal(missionReplay.isComputerSnapshot({ ...pc115Before, displayLink: { rulesVersion: 'display-link-v1', cableMaxRefreshHz: 1000 } }), false,
    'unsupported display-link capabilities must be rejected from replay snapshots');
  assert.notEqual(engine.simulationFingerprint(pc115Before), engine.simulationFingerprint({
    ...pc115Before, displayLink: { ...pc115Before.displayLink, cableMaxRefreshHz: 144 },
  }), 'video-cable bandwidth tier must affect deterministic replay fingerprints');
  const pc116Before = clinic.createClinicSimulation(byId['PC-116']);
  const pc116After = clinic.createClinicSimulation(byId['PC-116'], true);
  assert.equal(pc116Before.components.network.health, 100, 'PC-116 must preserve the healthy Wi-Fi adapter as a control');
  assert.equal(pc116Before.metrics.wifiSignalDbm, -83.7, 'PC-116 must expose the weak antenna signal');
  assert.equal(pc116Before.metrics.wifiNegotiatedSpeedMbps, 111, 'PC-116 must expose the signal-limited wireless rate');
  assert.equal(pc116Before.metrics.networkLatencyMs, 178.7, 'PC-116 must expose elevated same-load wireless latency');
  assert.equal(pc116Before.metrics.packetLossPercent, 31.2, 'PC-116 must expose same-load packet loss');
  assert.equal(pc116After.metrics.wifiSignalDbm, -55, 'PC-116 antenna service must restore modeled signal strength');
  assert.equal(pc116After.metrics.wifiNegotiatedSpeedMbps, 300, 'PC-116 antenna service must restore the modeled link rate');
  assert.equal(pc116After.metrics.networkLatencyMs, 22.7, 'PC-116 must reduce latency with the same access point and workload');
  assert.equal(pc116After.metrics.packetLossPercent, 0, 'PC-116 antenna service must clear modeled packet loss');
  assert.equal(pc116Before.metrics.fps, pc116After.metrics.fps, 'Wi-Fi antenna service must not invent an FPS uplift');
  assert.ok(missionReplay.isComputerSnapshot(pc116Before), 'the optional Wi-Fi antenna model must pass saved replay validation');
  assert.equal(missionReplay.isComputerSnapshot({ ...pc116Before, wifiLink: { rulesVersion: 'wifi-link-v1', antennaIntegrityPercent: 101 } }), false,
    'invalid Wi-Fi antenna integrity must be rejected from replay snapshots');
  assert.notEqual(engine.simulationFingerprint(pc116Before), engine.simulationFingerprint({
    ...pc116Before, wifiLink: { ...pc116Before.wifiLink, antennaIntegrityPercent: 100 },
  }), 'antenna integrity must affect deterministic replay fingerprints');
  const pc117Before = clinic.createClinicSimulation(byId['PC-117']);
  const pc117After = clinic.createClinicSimulation(byId['PC-117'], true);
  assert.equal(pc117Before.components.storage.health, 100, 'PC-117 must preserve the healthy SSD as a control');
  assert.equal(pc117Before.storageLink.laneCount, 1, 'PC-117 must begin with the M.2 link negotiated at x1');
  assert.equal(pc117Before.metrics.storageLinkMaxReadMbps, 300, 'PC-117 x1 link must cap the training model at 300 MB/s');
  assert.equal(pc117Before.metrics.storageActivity, 100, 'PC-117 x1 link must saturate under the fixed 4K workload');
  assert.ok(pc117Before.activeSignals.includes('storage-link-bandwidth-limit'), 'PC-117 must expose the dedicated PCIe link-width diagnosis');
  assert.equal(pc117After.storageLink.laneCount, 4, 'PC-117 service must restore the same M.2 link to x4');
  assert.equal(pc117After.metrics.storageLinkMaxReadMbps, 1200, 'PC-117 x4 link must restore the modeled bandwidth cap');
  assert.equal(pc117After.metrics.storageActivity, 51.7, 'PC-117 same-load storage queue must clear after reseating');
  assert.equal(pc117After.metrics.fps, 59.6, 'PC-117 same-workload preview FPS must recover after link service');
  assert.equal(pc117After.components.storage.health, 100, 'PC-117 service must not replace or damage the healthy SSD');
  assert.equal(pc117After.activeSignals.length, 0, 'PC-117 reseat must clear all modeled faults');
  assert.ok(missionReplay.isComputerSnapshot(pc117Before), 'the optional M.2 link model must pass saved replay validation');
  assert.equal(missionReplay.isComputerSnapshot({ ...pc117Before, storageLink: { rulesVersion: 'storage-link-v1', laneCount: 3 } }), false,
    'unsupported M.2 lane counts must be rejected from replay snapshots');
  assert.notEqual(engine.simulationFingerprint(pc117Before), engine.simulationFingerprint({
    ...pc117Before, storageLink: { ...pc117Before.storageLink, laneCount: 4 },
  }), 'M.2 lane negotiation must affect deterministic replay fingerprints');
  const pc118Before = clinic.createClinicSimulation(byId['PC-118']);
  const pc118After = clinic.createClinicSimulation(byId['PC-118'], true);
  assert.equal(pc118Before.networkStack.resolverConfigured, false, 'PC-118 must begin with an unavailable system DNS resolver');
  assert.equal(pc118Before.metrics.networkLatencyMs, pc118After.metrics.networkLatencyMs, 'DNS failure must remain distinct from packet latency');
  assert.equal(pc118Before.metrics.packetLossPercent, pc118After.metrics.packetLossPercent, 'DNS failure must not invent physical packet loss');
  assert.equal(pc118Before.metrics.dnsResolutionMs, 1800, 'PC-118 must expose a DNS timeout');
  assert.equal(pc118Before.metrics.networkServerReachable, false, 'PC-118 must make the game server hostname unreachable');
  assert.ok(pc118Before.activeSignals.includes('network-name-resolution-failure'), 'PC-118 must expose an OS DNS diagnosis signal');
  assert.equal(pc118After.networkStack.resolverConfigured, true, 'PC-118 must restore the approved resolver configuration');
  assert.equal(pc118After.metrics.dnsResolutionMs, 18, 'PC-118 same-host DNS lookup must recover');
  assert.equal(pc118After.metrics.networkServerReachable, true, 'PC-118 must reconnect to the same game server');
  assert.equal(pc118After.metrics.fps, pc118Before.metrics.fps, 'DNS repair must not claim an unrelated FPS uplift');
  assert.equal(pc118After.activeSignals.length, 0, 'PC-118 resolver restoration must clear all modeled faults');
  assert.ok(missionReplay.isComputerSnapshot(pc118Before), 'the optional network stack must pass replay validation');
  assert.equal(missionReplay.isComputerSnapshot({ ...pc118Before, networkStack: { rulesVersion: 'network-stack-v1', resolverConfigured: 'false' } }), false,
    'invalid resolver state must be rejected from replay snapshots');
  assert.notEqual(engine.simulationFingerprint(pc118Before), engine.simulationFingerprint({
    ...pc118Before, networkStack: { ...pc118Before.networkStack, resolverConfigured: true },
  }), 'DNS resolver configuration must affect deterministic replay fingerprints');
  const pc119Before = clinic.createClinicSimulation(byId['PC-119']);
  const pc119After = clinic.createClinicSimulation(byId['PC-119'], true);
  assert.equal(pc119Before.operatingSystemUpdate.status, 'regressed', 'PC-119 must begin after the simulated update regression');
  assert.equal(pc119Before.metrics.osCpuPerformanceLimitPercent, 45, 'PC-119 must expose the system update CPU cap');
  assert.equal(pc119Before.metrics.cpuUtilization, 100, 'PC-119 must show saturation caused by the reduced OS performance policy');
  assert.equal(pc119Before.metrics.cpuTemperature, 74.4, 'PC-119 must distinguish software regression from CPU thermal throttling');
  assert.equal(pc119Before.metrics.cpuThrottle, 0, 'PC-119 must not invent thermal throttling');
  assert.ok(pc119Before.activeSignals.includes('operating-system-update-regression'), 'PC-119 must expose a versioned update-regression signal');
  assert.equal(pc119After.operatingSystemUpdate.status, 'rolled-back', 'PC-119 must roll back the single affected update');
  assert.equal(pc119After.metrics.osCpuPerformanceLimitPercent, 100, 'PC-119 must restore the previous system performance policy');
  assert.equal(pc119After.metrics.fps, 119.2, 'PC-119 must recover under the same fixed game workload');
  assert.equal(pc119After.metrics.cpuThrottle, 0, 'PC-119 rollback must keep healthy cooling unchanged');
  assert.equal(pc119After.activeSignals.length, 0, 'PC-119 rollback must clear all modeled faults');
  assert.ok(missionReplay.isComputerSnapshot(pc119Before), 'the optional OS update state must pass replay validation');
  assert.equal(missionReplay.isComputerSnapshot({ ...pc119Before, operatingSystemUpdate: { rulesVersion: 'os-update-v1', status: 'rolled-back', cpuPerformanceLimitPercent: 45 } }), false,
    'an invalid rolled-back performance policy must be rejected from replay snapshots');
  assert.notEqual(engine.simulationFingerprint(pc119Before), engine.simulationFingerprint({
    ...pc119Before, operatingSystemUpdate: { ...pc119Before.operatingSystemUpdate, status: 'rolled-back', cpuPerformanceLimitPercent: 100 },
  }), 'OS update state must affect deterministic replay fingerprints');
  const pc141Before = clinic.createClinicSimulation(byId['PC-141']);
  const pc141After = clinic.createClinicSimulation(byId['PC-141'], true);
  assert.deepEqual(pc141Before.processAffinity, { rulesVersion: 'process-affinity-v1', systemLogicalProcessors: 16, allowedLogicalProcessors: 2 }, 'PC-141 must preserve its scoped game-process affinity mask');
  assert.equal(pc141Before.metrics.processAffinityAllowedLogicalProcessors, 2, 'PC-141 must expose the game process allowed processor count');
  assert.equal(pc141Before.metrics.processAffinitySystemLogicalProcessors, 16, 'PC-141 must expose the system logical processor count');
  assert.equal(pc141Before.metrics.fps, 36, 'PC-141 must miss the fixed game target due to the narrow process affinity');
  assert.equal(pc141Before.metrics.cpuUtilization, 100, 'PC-141 must show the process saturating its restricted effective CPU capacity');
  assert.equal(pc141Before.metrics.cpuThrottle, 0, 'PC-141 must distinguish scheduler affinity from thermal throttling');
  assert.equal(pc141Before.metrics.memoryUtilization, pc141After.metrics.memoryUtilization, 'affinity repair must not change the workload memory demand');
  assert.equal(pc141After.processAffinity.allowedLogicalProcessors, 16, 'PC-141 repair must restore the default sixteen-processor set');
  assert.equal(pc141After.metrics.fps, 119.3, 'PC-141 must pass the same-load target after the affinity override is cleared');
  assert.ok(pc141Before.activeSignals.includes('process-affinity-restriction'), 'PC-141 must emit its distinct scheduler diagnosis signal');
  assert.equal(pc141After.activeSignals.length, 0, 'PC-141 repair must clear the modeled scheduler fault');
  assert.equal(missionReplay.isComputerSnapshot(pc141Before), true, 'process-affinity state and metrics must validate in a saved snapshot');
  assert.equal(missionReplay.isComputerSnapshot({ ...pc141Before, processAffinity: { ...pc141Before.processAffinity, allowedLogicalProcessors: 17 } }), false, 'saved affinity masks outside the system CPU set must be rejected');
  assert.notEqual(engine.simulationFingerprint(pc141Before), engine.simulationFingerprint(pc141After), 'process-affinity repair must change deterministic replay fingerprints');
  const pc142Before = clinic.createClinicSimulation(byId['PC-142']);
  const pc142After = clinic.createClinicSimulation(byId['PC-142'], true);
  assert.deepEqual(pc142Before.gpuVrmThermal, { rulesVersion: 'gpu-vrm-thermal-v1', coolingEfficiencyPercent: 20 }, 'PC-142 must retain its independent GPU VRM thermal model');
  assert.equal(pc142Before.metrics.gpuVrmTemperatureC, 114.4, 'PC-142 must expose modeled GPU board VRM temperature separately from the core');
  assert.equal(pc142Before.metrics.gpuVrmPowerLimitPercent, 43.1, 'PC-142 must expose protection-triggered GPU VRM power limiting');
  assert.equal(pc142Before.metrics.fps, 88.5, 'PC-142 must miss the fixed workload target while the GPU VRM is thermally limited');
  assert.equal(pc142Before.metrics.cpuThrottle, 0, 'PC-142 must distinguish GPU VRM power protection from CPU thermal throttling');
  assert.equal(pc142Before.metrics.powerHeadroomW, 230.1, 'PC-142 must retain positive system PSU headroom as a control');
  assert.ok(pc142Before.activeSignals.includes('gpu-vrm-thermal-limit'), 'PC-142 must emit a GPU board VRM-specific diagnosis signal');
  assert.equal(pc142After.metrics.gpuVrmTemperatureC, 64.8, 'PC-142 repair must restore the modeled GPU VRM thermal path');
  assert.equal(pc142After.metrics.gpuVrmPowerLimitPercent, 0, 'PC-142 repair must clear the GPU VRM protection cap');
  assert.equal(pc142After.metrics.fps, 121.2, 'PC-142 repair must pass the same-load FPS goal without replacing the GPU core');
  assert.equal(pc142After.activeSignals.length, 0, 'PC-142 repair must clear all modeled fault signals');
  assert.equal(missionReplay.isComputerSnapshot(pc142Before), true, 'GPU VRM model and metrics must pass replay snapshot validation');
  assert.equal(missionReplay.isComputerSnapshot({ ...pc142Before, gpuVrmThermal: { rulesVersion: 'gpu-vrm-thermal-v1', coolingEfficiencyPercent: 101 } }), false,
    'invalid GPU VRM thermal efficiency must be rejected from replay snapshots');
  assert.notEqual(engine.simulationFingerprint(pc142Before), engine.simulationFingerprint(pc142After), 'GPU VRM repair must change deterministic replay fingerprints');
  const pc142Report = clinicRecordsForCases.find(({ caseId }) => caseId === 'PC-142');
  assert.equal(clinicRecords.normalizeClinicCaseRecord(pc142Report).metrics.before.gpuVrmTemperatureC, 114.4, 'GPU VRM telemetry must round-trip in the saved clinic report');
  assert.equal(clinicRecords.normalizeClinicCaseRecord(pc142Report).metrics.after.gpuVrmPowerLimitPercent, 0, 'GPU VRM repair telemetry must round-trip in the saved clinic report');
  const pc142RepairCheckpoint = clinicCheckpointRules.createClinicCheckpoint({
    schemaVersion: 1, gameCase: byId['PC-142'], phase: 'repair', selected: 'gpuVrm', repaired: false, partRemoved: true,
    replacementPartId: '', wrongGuesses: 1, diagnosisSelection: [], maintenanceActionId: '', notice: 'VRM 散热片已拆下，等待复装。',
  });
  assert.ok(pc142RepairCheckpoint, 'GPU VRM removal and repair must persist as a valid clinic checkpoint');
  assert.equal(clinicCheckpointRules.normalizeClinicCheckpoint(pc142RepairCheckpoint)?.selected, 'gpuVrm', 'GPU VRM repair checkpoints must restore their selected component');
  const pc143Before = clinic.createClinicSimulation(byId['PC-143']);
  const pc143After = clinic.createClinicSimulation(byId['PC-143'], true);
  assert.deepEqual(pc143Before.gpuMemoryThermal, { rulesVersion: 'gpu-memory-thermal-v1', coolingEfficiencyPercent: 15 }, 'PC-143 must keep GPU memory heat separate from the core and board VRM');
  assert.equal(pc143Before.metrics.vramUtilization, 95.8, 'PC-143 must keep the texture set within the 12 GB capacity');
  assert.equal(pc143Before.metrics.gpuMemoryOverflowGb, 0, 'PC-143 must distinguish thermal instability from VRAM capacity overflow');
  assert.equal(pc143Before.metrics.gpuMemoryTemperatureC, 132, 'PC-143 must expose its synthetic training memory temperature');
  assert.equal(pc143Before.metrics.gpuMemoryRetryPercent, 64.7, 'PC-143 must expose its synthetic training retry estimate');
  assert.equal(pc143Before.metrics.gpuMemoryStallPercent, 45.3, 'PC-143 must map the training retry estimate to modeled frame waits');
  assert.equal(pc143Before.metrics.gpuVrmTemperatureC, pc143After.metrics.gpuVrmTemperatureC, 'PC-143 must preserve the healthy GPU VRM as a control');
  assert.equal(pc143Before.metrics.memoryUtilization, pc143After.metrics.memoryUtilization, 'PC-143 must preserve system memory pressure across a GPU memory thermal repair');
  assert.equal(pc143After.metrics.gpuMemoryTemperatureC, 77.6, 'PC-143 repair must restore the modeled memory thermal path');
  assert.equal(pc143After.metrics.gpuMemoryRetryPercent, 0, 'PC-143 repair must clear the synthetic retry estimate');
  assert.equal(pc143After.metrics.gpuMemoryStallPercent, 0, 'PC-143 repair must clear modeled frame waits');
  assert.equal(pc143After.metrics.fps, 118.2, 'PC-143 repair must meet the same-load frame goal without replacing the card');
  assert.ok(pc143Before.activeSignals.includes('gpu-memory-thermal-instability'), 'PC-143 must emit a distinct GPU memory thermal diagnosis signal');
  assert.equal(pc143After.activeSignals.length, 0, 'PC-143 repair must clear the modeled memory thermal fault');
  assert.equal(missionReplay.isComputerSnapshot(pc143Before), true, 'GPU memory thermal state and telemetry must validate in replay snapshots');
  assert.equal(missionReplay.isComputerSnapshot({ ...pc143Before, gpuMemoryThermal: { rulesVersion: 'gpu-memory-thermal-v1', coolingEfficiencyPercent: 101 } }), false,
    'invalid GPU memory cooling efficiency must be rejected from replay snapshots');
  assert.notEqual(engine.simulationFingerprint(pc143Before), engine.simulationFingerprint(pc143After), 'GPU memory thermal repair must change deterministic replay fingerprints');
  const pc143Report = clinicRecordsForCases.find(({ caseId }) => caseId === 'PC-143');
  assert.equal(clinicRecords.normalizeClinicCaseRecord(pc143Report).parts.find(({ condition }) => condition === 'root')?.id, 'gpuMemory', 'PC-143 reports must retain GPU memory as the sole root cause');
  assert.equal(clinicRecords.normalizeClinicCaseRecord(pc143Report).metrics.before.gpuMemoryRetryPercent, 64.7, 'GPU memory retry estimates must round-trip in the saved clinic report');
  assert.equal(clinicRecords.normalizeClinicCaseRecord(pc143Report).metrics.after.gpuMemoryRetryPercent, 0, 'GPU memory repair telemetry must round-trip in the saved clinic report');
  const pc143RepairCheckpoint = clinicCheckpointRules.createClinicCheckpoint({
    schemaVersion: 1, gameCase: byId['PC-143'], phase: 'repair', selected: 'gpuMemory', repaired: false, partRemoved: true,
    replacementPartId: '', wrongGuesses: 1, diagnosisSelection: [], maintenanceActionId: '', notice: '显存散热组件已拆下，等待检查。',
  });
  assert.ok(pc143RepairCheckpoint, 'GPU memory chip and heatsink removal must persist as a valid clinic checkpoint');
  assert.equal(clinicCheckpointRules.normalizeClinicCheckpoint(pc143RepairCheckpoint)?.selected, 'gpuMemory', 'GPU memory repair checkpoints must restore their selected component');
  const pc144Before = clinic.createClinicSimulation(byId['PC-144']);
  const pc144After = clinic.createClinicSimulation(byId['PC-144'], true);
  assert.deepEqual(pc144Before.chipsetDriver, { rulesVersion: 'chipset-driver-v1', profile: 'compatibility-fallback', cpuCapacityLimitPercent: 45 }, 'PC-144 must persist its versioned synthetic chipset policy');
  assert.equal(pc144Before.metrics.chipsetDriverCpuLimitPercent, 45, 'PC-144 must expose the fallback performance policy in live readings');
  assert.ok(pc144Before.metrics.fps < byId['PC-144'].targetFps, 'PC-144 fallback policy must miss the same-load performance goal');
  assert.ok(pc144Before.metrics.cpuUtilization > pc144After.metrics.cpuUtilization, 'PC-144 must explain downstream CPU saturation as policy-limited capacity');
  assert.ok(pc144Before.metrics.gpuUtilization < pc144After.metrics.gpuUtilization, 'PC-144 must show the GPU waiting for CPU-submitted work');
  assert.ok(pc144Before.activeSignals.includes('chipset-driver-performance-cap'), 'PC-144 must emit a distinct platform-driver diagnosis signal');
  assert.equal(pc144After.metrics.chipsetDriverCpuLimitPercent, 100, 'PC-144 recovery must restore the matched platform profile');
  assert.ok(pc144After.metrics.fps >= byId['PC-144'].targetFps, 'PC-144 matched driver recovery must pass the same-load retest');
  assert.equal(pc144After.activeSignals.length, 0, 'PC-144 recovery must clear its simulation fault');
  assert.ok(missionReplay.isComputerSnapshot(pc144Before), 'the optional chipset driver model must pass replay snapshot validation');
  assert.equal(missionReplay.isComputerSnapshot({ ...pc144Before, chipsetDriver: { ...pc144Before.chipsetDriver, cpuCapacityLimitPercent: 101 } }), false,
    'out-of-range chipset driver policies must be rejected from replay snapshots');
  assert.notEqual(engine.simulationFingerprint(pc144Before), engine.simulationFingerprint(pc144After), 'PC-144 repair must affect deterministic replay fingerprints');
  const pc144Report = clinicRecordsForCases.find(({ caseId }) => caseId === 'PC-144');
  assert.equal(clinicRecords.normalizeClinicCaseRecord(pc144Report).parts.find(({ condition }) => condition === 'root')?.id, 'driver', 'PC-144 reports must preserve the software driver root');
  assert.equal(clinicRecords.normalizeClinicCaseRecord(pc144Report).metrics.before.chipsetDriverCpuLimitPercent, 45, 'platform driver telemetry must round-trip in the repair report');
  const pc145Before = clinic.createClinicSimulation(byId['PC-145']);
  const pc145After = clinic.createClinicSimulation(byId['PC-145'], true);
  assert.deepEqual(pc145Before.cpuPowerConnector, { rulesVersion: 'cpu-power-connector-v1', integrityPercent: 42 }, 'PC-145 must persist a versioned CPU EPS connector model');
  assert.equal(pc145Before.metrics.cpuPowerConnectorIntegrityPercent, 42, 'PC-145 must expose the synthetic EPS contact telemetry');
  assert.ok(pc145Before.metrics.fps < byId['PC-145'].targetFps, 'PC-145 must miss the same-load goal before service');
  assert.equal(pc145Before.metrics.cpuUtilization, 100, 'PC-145 must expose CPU saturation under its modeled capacity limit');
  assert.ok(pc145Before.metrics.gpuUtilization < pc145After.metrics.gpuUtilization, 'PC-145 must show downstream GPU waiting before service');
  assert.ok(pc145Before.activeSignals.includes('cpu-power-connector-limit'), 'PC-145 must expose a cable-specific root signal');
  assert.equal(pc145After.metrics.cpuPowerConnectorIntegrityPercent, 100, 'PC-145 repair must restore the modeled EPS connection');
  assert.ok(pc145After.metrics.fps >= byId['PC-145'].targetFps, 'PC-145 must pass the same-load retest');
  assert.equal(pc145After.activeSignals.length, 0, 'PC-145 repair must clear the modeled fault');
  assert.equal(missionReplay.isComputerSnapshot(pc145Before), true, 'CPU EPS state and telemetry must pass replay snapshot validation');
  assert.equal(missionReplay.isComputerSnapshot({ ...pc145Before, cpuPowerConnector: { rulesVersion: 'cpu-power-connector-v1', integrityPercent: 101 } }), false,
    'out-of-range CPU EPS contact must be rejected from replay snapshots');
  assert.notEqual(engine.simulationFingerprint(pc145Before), engine.simulationFingerprint(pc145After), 'PC-145 service must change deterministic replay fingerprints');
  const pc145Report = clinicRecordsForCases.find(({ caseId }) => caseId === 'PC-145');
  assert.equal(clinicRecords.normalizeClinicCaseRecord(pc145Report).parts.find(({ condition }) => condition === 'root')?.id, 'cpuPowerCable', 'PC-145 reports must preserve the CPU EPS line as root cause');
  assert.equal(clinicRecords.normalizeClinicCaseRecord(pc145Report).metrics.before.cpuPowerConnectorIntegrityPercent, 42, 'the CPU EPS telemetry must round-trip in repair reports');
  assert.equal(clinicRecords.normalizeClinicCaseRecord(pc145Report).metrics.after.cpuPowerConnectorIntegrityPercent, 100, 'repaired CPU EPS telemetry must round-trip in repair reports');
  const pc146Before = clinic.createClinicSimulation(byId['PC-146']);
  const pc146After = clinic.createClinicSimulation(byId['PC-146'], true);
  assert.deepEqual(pc146Before.atxMainPowerConnector, { rulesVersion: 'atx-main-power-connector-v1', integrityPercent: 35 }, 'PC-146 must persist a versioned ATX main connector model');
  assert.equal(pc146Before.metrics.atxMainPowerIntegrityPercent, 35, 'PC-146 must expose the synthetic ATX contact telemetry');
  assert.equal(pc146Before.metrics.bootStatus, '主板自检失败', 'PC-146 must fail POST before service');
  assert.equal(pc146Before.metrics.cpuTemperature, byId['PC-146'].initialMetrics.cpuTemperature, 'PC-146 authored before readings must match deterministic engine telemetry');
  assert.equal(pc146Before.metrics.gpuUtilization, byId['PC-146'].initialMetrics.gpuUtilization, 'PC-146 before GPU reading must match deterministic engine telemetry');
  assert.ok(pc146Before.activeSignals.includes('atx-main-power-connection-loss'), 'PC-146 must emit an ATX-cable-specific root signal');
  assert.ok(pc146Before.activeSignals.includes('boot-chain-failure'), 'PC-146 must retain the overall POST failure signal');
  assert.equal(pc146After.metrics.atxMainPowerIntegrityPercent, 100, 'PC-146 repair must restore the modeled ATX connection');
  assert.equal(pc146After.metrics.bootStatus, '就绪', 'PC-146 must pass POST after service');
  assert.equal(pc146After.metrics.fps, byId['PC-146'].repairedMetrics.fps, 'PC-146 authored retest readings must match the deterministic engine result');
  assert.equal(pc146After.activeSignals.length, 0, 'PC-146 repair must clear both the connector and boot-chain fault signals');
  assert.equal(missionReplay.isComputerSnapshot(pc146Before), true, 'ATX main connector state and telemetry must pass replay validation');
  assert.equal(missionReplay.isComputerSnapshot({ ...pc146Before, atxMainPowerConnector: { rulesVersion: 'atx-main-power-connector-v1', integrityPercent: 101 } }), false,
    'out-of-range ATX contact must be rejected from replay snapshots');
  assert.notEqual(engine.simulationFingerprint(pc146Before), engine.simulationFingerprint(pc146After), 'PC-146 repair must change deterministic replay fingerprints');
  const pc146Report = clinicRecordsForCases.find(({ caseId }) => caseId === 'PC-146');
  assert.equal(clinicRecords.normalizeClinicCaseRecord(pc146Report).parts.find(({ condition }) => condition === 'root')?.id, 'atxPowerCable', 'PC-146 reports must preserve the ATX lead as root cause');
  assert.equal(clinicRecords.normalizeClinicCaseRecord(pc146Report).metrics.before.atxMainPowerIntegrityPercent, 35, 'ATX contact telemetry must round-trip in repair reports');
  assert.equal(clinicRecords.normalizeClinicCaseRecord(pc146Report).metrics.after.atxMainPowerIntegrityPercent, 100, 'repaired ATX telemetry must round-trip in repair reports');
  const pc147Before = clinic.createClinicSimulation(byId['PC-147']);
  const pc147After = clinic.createClinicSimulation(byId['PC-147'], true);
  assert.deepEqual(pc147Before.memoryTrainingProfile, { rulesVersion: 'memory-training-profile-v1', profile: 'unstable-xmp-expo' }, 'PC-147 must persist a versioned UEFI memory profile');
  assert.equal(pc147Before.components.memory.health, 100, 'PC-147 must retain healthy physical memory modules');
  assert.equal(pc147Before.metrics.bootStatus, '主板自检失败', 'PC-147 must fail POST before configuration repair');
  assert.ok(pc147Before.activeSignals.includes('memory-training-profile-unstable'), 'PC-147 must expose a specific unstable training signal');
  assert.ok(pc147Before.activeSignals.includes('boot-chain-failure'), 'PC-147 must retain the overall POST failure signal');
  assert.equal(pc147After.memoryTrainingProfile.profile, 'safe-default', 'PC-147 must restore a stable default profile');
  assert.equal(pc147After.metrics.bootStatus, '就绪', 'PC-147 must pass POST after restoring the safe profile');
  assert.equal(pc147After.activeSignals.length, 0, 'PC-147 configuration repair must clear the training and boot-chain signals');
  assert.equal(missionReplay.isComputerSnapshot(pc147Before), true, 'UEFI memory profile state must pass replay snapshot validation');
  assert.equal(missionReplay.isComputerSnapshot({ ...pc147Before, memoryTrainingProfile: { rulesVersion: 'memory-training-profile-v1', profile: 'unsupported' } }), false,
    'invalid UEFI memory profile values must be rejected from replay snapshots');
  assert.notEqual(engine.simulationFingerprint(pc147Before), engine.simulationFingerprint(pc147After), 'PC-147 UEFI repair must change deterministic replay fingerprints');
  const pc147Report = clinicRecordsForCases.find(({ caseId }) => caseId === 'PC-147');
  assert.equal(clinicRecords.normalizeClinicCaseRecord(pc147Report).parts.find(({ condition }) => condition === 'root')?.id, 'firmware', 'PC-147 report must preserve UEFI as the root cause');
  assert.equal(campaign.isCaseUnlocked('PC-147', [], ['PC-145', 'PC-146']), true, 'PC-147 must remain reachable after sequential repairs');
  const pc148Before = clinic.createClinicSimulation(byId['PC-148']);
  const pc148After = clinic.createClinicSimulation(byId['PC-148'], true);
  assert.deepEqual(pc148Before.graphicsRouting, { rulesVersion: 'graphics-routing-v1', profile: 'power-saving-integrated' }, 'PC-148 must persist the per-game graphics preference');
  assert.equal(pc148Before.components.gpu.health, 100, 'PC-148 must retain the healthy discrete GPU');
  assert.equal(pc148Before.components.driver.health, 100, 'PC-148 must retain the healthy signed graphics driver');
  assert.equal(pc148Before.metrics.gpuUtilization, 100, 'PC-148 must show the configured integrated path under fixed load');
  assert.ok(pc148Before.metrics.fps < byId['PC-148'].targetFps, 'PC-148 must miss its same-load target before route repair');
  assert.ok(pc148Before.activeSignals.includes('game-routed-to-integrated-graphics'), 'PC-148 must expose the per-game route cause');
  assert.equal(pc148After.graphicsRouting.profile, 'high-performance-discrete', 'PC-148 must route the target game to the discrete GPU');
  assert.equal(pc148After.metrics.fps, byId['PC-148'].repairedMetrics.fps, 'PC-148 authored retest readings must match deterministic simulation');
  assert.ok(pc148After.metrics.fps >= byId['PC-148'].targetFps, 'PC-148 must pass the same-load target after route repair');
  assert.ok(pc148After.metrics.gpuUtilization < pc148Before.metrics.gpuUtilization, 'PC-148 discrete routing must reduce GPU saturation under the same load');
  assert.equal(pc148After.activeSignals.length, 0, 'PC-148 route repair must clear the per-game signal');
  assert.equal(missionReplay.isComputerSnapshot(pc148Before), true, 'graphics route state must pass replay snapshot validation');
  assert.equal(missionReplay.isComputerSnapshot({ ...pc148Before, graphicsRouting: { rulesVersion: 'graphics-routing-v1', profile: 'unknown' } }), false,
    'invalid graphics route profiles must be rejected from replay snapshots');
  assert.notEqual(engine.simulationFingerprint(pc148Before), engine.simulationFingerprint(pc148After), 'PC-148 route repair must change the deterministic replay fingerprint');
  const pc148Report = clinicRecordsForCases.find(({ caseId }) => caseId === 'PC-148');
  assert.equal(clinicRecords.normalizeClinicCaseRecord(pc148Report).parts.find(({ condition }) => condition === 'root')?.id, 'operatingSystem', 'PC-148 report must preserve the per-game OS preference as the root cause');
  const pc160Before = clinic.createClinicSimulation(byId['PC-160']);
  const pc160After = clinic.createClinicSimulation(byId['PC-160'], true);
  assert.deepEqual(pc160Before.gameRuntimeProfile, { rulesVersion: 'game-runtime-profile-v1', fpsLimitFps: 30 }, 'PC-160 must model the misconfigured game-only cap');
  assert.equal(pc160Before.metrics.fps, 30, 'PC-160 must hold game output at 30 FPS');
  assert.ok(pc160Before.metrics.gpuRenderFps > pc160Before.metrics.fps * 3, 'PC-160 must keep healthy GPU rendering above the app-level cap');
  assert.ok(pc160Before.activeSignals.includes('game-frame-cap-limit'), 'PC-160 must identify the per-game cap as its root signal');
  assert.equal(pc160Before.metrics.cpuThrottle, 0, 'PC-160 must retain healthy CPU thermals');
  assert.equal(pc160Before.metrics.displayRefreshHz, 144, 'PC-160 must retain a 144 Hz display control');
  assert.equal(pc160After.gameRuntimeProfile.fpsLimitFps, null, 'PC-160 must remove only the scoped cap');
  assert.notEqual(engine.simulationFingerprint(pc160Before), engine.simulationFingerprint(pc160After), 'the v2 state fingerprint must include the per-game frame cap');
  const pc160UncappedForgery = { ...pc160Before, gameRuntimeProfile: { ...pc160Before.gameRuntimeProfile, fpsLimitFps: null } };
  assert.notEqual(engine.simulationFingerprint(pc160Before), engine.simulationFingerprint(pc160UncappedForgery), 'changing the per-game cap must change the state fingerprint even when telemetry is held constant');
  assert.equal(pc160After.metrics.fps, byId['PC-160'].repairedMetrics.fps, 'PC-160 authored retest metrics must match simulation');
  assert.ok(pc160After.metrics.fps >= byId['PC-160'].targetFps, 'PC-160 must meet the same-load goal after repair');
  assert.equal(pc160After.activeSignals.length, 0, 'PC-160 must clear its app-level cap signal after repair');
  assert.equal(missionReplay.isComputerSnapshot(pc160Before), true, 'the versioned game runtime profile must pass strict replay validation');
  assert.equal(missionReplay.isComputerSnapshot({ ...pc160Before, gameRuntimeProfile: { rulesVersion: 'game-runtime-profile-v1', fpsLimitFps: 15 } }), false,
    'replay validation must reject an unsupported per-game cap');
  assert.equal(missionReplay.isComputerSnapshot({ ...pc160Before, gameRuntimeProfile: { ...pc160Before.gameRuntimeProfile, injected: true } }), false,
    'replay validation must reject unknown game profile fields');
  assert.equal(missionReplay.isComputerSnapshot({ ...pc160Before, metrics: { ...pc160Before.metrics, fps: 120 } }), false,
    'replay validation must reject output telemetry above the saved game cap');
  assert.throws(() => engine.configureComputerState(pc160Before, { gameRuntimeProfile: { fpsLimitFps: 15 } }), /Invalid per-game frame cap/,
    'scenario configuration must reject unsupported frame caps');
  const pc160Report = clinicRecordsForCases.find(({ caseId }) => caseId === 'PC-160');
  assert.equal(clinicRecords.normalizeClinicCaseRecord(pc160Report).parts.find(({ condition }) => condition === 'root')?.id, 'operatingSystem', 'PC-160 report must preserve the per-game configuration as its root cause');
  const pc161Before = clinic.createClinicSimulation(byId['PC-161']);
  const pc161After = clinic.createClinicSimulation(byId['PC-161'], true);
  assert.equal(pc161Before.metrics.bootStatus, '固件检查失败', 'PC-161 must stop before POST when the firmware image cannot be validated');
  assert.ok(pc161Before.activeSignals.includes('boot-chain-failure'), 'PC-161 must expose the firmware-stage boot failure');
  assert.equal(pc161Before.components.firmware.health, 10, 'PC-161 must model the interrupted firmware image as degraded');
  assert.equal(pc161After.metrics.bootStatus, '就绪', 'PC-161 must continue into the boot chain after recovery');
  assert.equal(pc161After.components.firmware.health, 100, 'PC-161 must restore firmware image health');
  assert.equal(pc161After.activeSignals.length, 0, 'PC-161 recovery must clear the boot-chain fault');
  for (const key of Object.keys(byId['PC-161'].initialMetrics)) {
    assert.equal(pc161Before.metrics[key], byId['PC-161'].initialMetrics[key], `PC-161 authored initial metric ${key} must match deterministic simulation`);
  }
  for (const key of Object.keys(byId['PC-161'].repairedMetrics)) {
    assert.equal(pc161After.metrics[key], byId['PC-161'].repairedMetrics[key], `PC-161 authored repaired metric ${key} must match deterministic simulation`);
  }
  assert.equal(missionReplay.isComputerSnapshot(pc161Before), true, 'PC-161 firmware state must pass strict replay validation');
  assert.notEqual(engine.simulationFingerprint(pc161Before), engine.simulationFingerprint(pc161After), 'PC-161 firmware recovery must change its deterministic state fingerprint');
  const pc161Report = clinicRecordsForCases.find(({ caseId }) => caseId === 'PC-161');
  assert.equal(clinicRecords.normalizeClinicCaseRecord(pc161Report).parts.find(({ condition }) => condition === 'root')?.id, 'firmware', 'PC-161 report must preserve firmware as the root cause');
  assert.equal(clinicRecords.normalizeClinicCaseRecord(pc161Report).parts.find(({ id }) => id === 'motherboard')?.condition, 'normal', 'PC-161 report must preserve the healthy motherboard as a control');
  const pc164Before = clinic.createClinicSimulation(byId['PC-164']);
  const pc164After = clinic.createClinicSimulation(byId['PC-164'], true);
  assert.equal(pc164Before.metrics.bootStatus, '驱动未就绪');
  assert.equal(pc164Before.metrics.fps, 0);
  assert.ok(pc164Before.activeSignals.includes('boot-storage-driver-mismatch'));
  assert.ok(!pc164Before.activeSignals.includes('graphics-driver-degraded'));
  assert.equal(pc164After.metrics.bootStatus, '就绪');
  assert.equal(pc164After.components.storage.health, 100);
  assert.equal(pc164After.activeSignals.length, 0);
  assert.equal(missionReplay.isComputerSnapshot(pc164Before), true);
  assert.equal(missionReplay.isComputerSnapshot({ ...pc164Before, bootStorageDriver: { rulesVersion: 'boot-storage-driver-v1', binding: 'forged' } }), false);
  assert.notEqual(engine.simulationFingerprint(pc164Before), engine.simulationFingerprint({ ...pc164Before, bootStorageDriver: pc164After.bootStorageDriver }));
  for (const [field, state] of [['initialMetrics', pc164Before], ['repairedMetrics', pc164After]]) {
    for (const key of Object.keys(byId['PC-164'][field])) assert.equal(state.metrics[key], byId['PC-164'][field][key], `PC-164 ${field}.${key}`);
  }
  assert.equal(campaign.isCaseUnlocked('PC-164', [], ['PC-107']), true);
  assert.equal(campaign.isCaseUnlocked('PC-164', [], []), false);
  const pc162Before = clinic.createClinicSimulation(byId['PC-162']);
  const pc162After = clinic.createClinicSimulation(byId['PC-162'], true);
  assert.equal(pc162Before.metrics.processSchedulerQueueDelayMs, 72, 'PC-162 must reproduce the USB driver queue delay');
  assert.equal(pc162After.metrics.processSchedulerQueueDelayMs, 9, 'PC-162 must resolve queue delay after driver rollback');
  assert.equal(pc162Before.metrics.fps, 47.5, 'PC-162 must reproduce the fixed-load stutter');
  assert.equal(pc162After.metrics.fps, 118.6, 'PC-162 must meet the same-load target after repair');
  const pc162Report = clinicRecordsForCases.find(({ caseId }) => caseId === 'PC-162');
  assert.equal(clinicRecords.normalizeClinicCaseRecord(pc162Report).parts.find(({ condition }) => condition === 'root')?.id, 'driver', 'PC-162 report must preserve the external-device driver root');
  const pc162CableReport = clinicRecords.normalizeClinicCaseRecord(pc162Report).parts.find(({ id }) => id === 'usbCable');
  assert.equal(pc162CableReport.condition, 'normal', 'PC-162 must classify the physical USB path as a healthy control');
  assert.equal(pc162CableReport.beforeReading, pc162CableReport.afterReading, 'PC-162 must not change the normal physical cable while repairing a driver');
  const pc151Before = clinic.createClinicSimulation(byId['PC-151']);
  const pc151After = clinic.createClinicSimulation(byId['PC-151'], true);
  assert.equal(pc151Before.variables.fanCurve, 0, 'PC-151 must start at the authored extreme-quiet fan response');
  assert.ok(pc151Before.activeSignals.includes('fan-curve-too-conservative'), 'PC-151 must distinguish UEFI fan response from a generic damaged fan');
  assert.equal(pc151Before.metrics.fanRpm, 300, 'PC-151 initial tachometer telemetry must match the authored training reading');
  assert.equal(pc151Before.metrics.fps, byId['PC-151'].initialMetrics.fps, 'PC-151 initial authored readings must match deterministic simulation');
  assert.equal(pc151After.variables.fanCurve, 78, 'PC-151 must restore the balanced fan response profile');
  assert.equal(pc151After.metrics.fanRpm, 2250, 'PC-151 repair must increase fan response without replacing the fan');
  assert.equal(pc151After.metrics.fps, byId['PC-151'].repairedMetrics.fps, 'PC-151 repaired authored readings must match deterministic simulation');
  assert.ok(pc151After.metrics.fps >= byId['PC-151'].targetFps, 'PC-151 must meet the fixed workload target after configuration repair');
  assert.equal(pc151After.metrics.cpuThrottle, 0, 'PC-151 balanced fan profile must clear CPU thermal throttling');
  assert.equal(pc151After.activeSignals.length, 0, 'PC-151 repair must clear all fan and thermal signals');
  assert.equal(missionReplay.isComputerSnapshot(pc151Before), true, 'PC-151 fan response and authored variables must pass replay snapshot validation');
  assert.notEqual(engine.simulationFingerprint(pc151Before), engine.simulationFingerprint(pc151After), 'PC-151 curve repair must change the deterministic replay fingerprint');
  const pc151Report = clinicRecordsForCases.find(({ caseId }) => caseId === 'PC-151');
  assert.equal(clinicRecords.normalizeClinicCaseRecord(pc151Report).parts.find(({ condition }) => condition === 'root')?.id, 'firmware', 'PC-151 report must preserve UEFI configuration as the root cause');
  const pc152Before = clinic.createClinicSimulation(byId['PC-152']);
  const pc152After = clinic.createClinicSimulation(byId['PC-152'], true);
  assert.equal(byId['PC-152'].deviceFormFactor, 'mini-pc', 'PC-152 must present the SFF mini-PC model');
  assert.ok(pc152Before.activeSignals.includes('cpu-thermal-throttle'), 'PC-152 must surface thermal throttling from restricted mini-PC airflow');
  assert.equal(pc152Before.metrics.fps, byId['PC-152'].initialMetrics.fps, 'PC-152 initial readings must match its deterministic simulation');
  assert.equal(pc152After.metrics.fps, byId['PC-152'].repairedMetrics.fps, 'PC-152 repaired readings must match its deterministic simulation');
  assert.equal(pc152After.metrics.cpuThrottle, 0, 'PC-152 clearance repair must clear thermal throttling');
  assert.equal(pc152After.activeSignals.length, 0, 'PC-152 repair must clear all active signals');
  const pc152Report = clinicRecordsForCases.find(({ caseId }) => caseId === 'PC-152');
  assert.equal(clinicRecords.normalizeClinicCaseRecord(pc152Report).parts.find(({ condition }) => condition === 'root')?.id, 'case', 'PC-152 report must preserve the mini-PC enclosure as root cause');
  const pc163Before = clinic.createClinicSimulation(byId['PC-163']);
  const pc163RejectedFan = clinic.createClinicSimulation(byId['PC-163'], true, 'mini-pc-blower-60mm-12v');
  const pc163After = clinic.createClinicSimulation(byId['PC-163'], true, 'mini-pc-blower-45mm-5v-pwm');
  assert.equal(byId['PC-163'].deviceFormFactor, 'mini-pc', 'PC-163 must use the mini-PC scene');
  assert.equal(pc163Before.metrics.fanRpm, 700, 'PC-163 must expose its low-speed blower reading');
  assert.equal(pc163Before.metrics.fps, byId['PC-163'].initialMetrics.fps, 'PC-163 initial readings must match deterministic simulation');
  assert.equal(pc163RejectedFan.metrics.fps, pc163Before.metrics.fps, 'PC-163 must reject the oversized 12 V replacement without changing state');
  assert.equal(pc163After.metrics.fanRpm, 2000, 'PC-163 compatible replacement must restore training fan response');
  assert.equal(pc163After.metrics.fps, byId['PC-163'].repairedMetrics.fps, 'PC-163 repaired readings must match the same-load simulation');
  assert.ok(pc163After.metrics.fps >= byId['PC-163'].targetFps, 'PC-163 must meet the target after repair');
  assert.equal(pc163After.metrics.cpuThrottle, 0, 'PC-163 fan replacement must clear CPU thermal throttling');
  assert.equal(pc163After.activeSignals.length, 0, 'PC-163 compatible fan replacement must clear all active signals');
  const pc163Report = clinicRecordsForCases.find(({ caseId }) => caseId === 'PC-163');
  assert.equal(clinicRecords.normalizeClinicCaseRecord(pc163Report).parts.find(({ condition }) => condition === 'root')?.id, 'fan', 'PC-163 report must preserve the mini-PC blower as root cause');
  const pc153Before = clinic.createClinicSimulation(byId['PC-153']);
  const pc153After = clinic.createClinicSimulation(byId['PC-153'], true);
  assert.ok(pc153Before.activeSignals.includes('background-service-overload'), 'PC-153 must expose resource contention from the unapproved startup service');
  assert.equal(pc153Before.metrics.fps, byId['PC-153'].initialMetrics.fps, 'PC-153 initial readings must match the deterministic simulation');
  assert.equal(pc153After.metrics.fps, byId['PC-153'].repairedMetrics.fps, 'PC-153 repaired readings must match the deterministic simulation');
  assert.equal(pc153After.metrics.cpuUtilization, 76.9, 'PC-153 quarantine must restore foreground CPU headroom without a CPU replacement');
  assert.equal(pc153After.activeSignals.length, 0, 'PC-153 quarantine must clear the background-service signal');
  const pc153Report = clinicRecordsForCases.find(({ caseId }) => caseId === 'PC-153');
  assert.equal(clinicRecords.normalizeClinicCaseRecord(pc153Report).parts.find(({ condition }) => condition === 'root')?.id, 'operatingSystem', 'PC-153 report must preserve the software service as root cause');
  const pc154Before = clinic.createClinicSimulation(byId['PC-154']);
  const pc154After = clinic.createClinicSimulation(byId['PC-154'], true);
  assert.equal(missionReplay.isComputerSnapshot(pc154Before), true, 'PC-154 OS memory state must survive strict replay snapshot validation');
  assert.equal(missionReplay.isComputerSnapshot({ ...pc154Before, pagingFile: { ...pc154Before.pagingFile, capacityGb: 4 } }), false, 'PC-154 replay validation must reject paging-file telemetry that disagrees with the state');
  assert.deepEqual(pc154Before.pagingFile, { rulesVersion: 'paging-file-v1', mode: 'custom', capacityGb: 0.5, commitChargeGb: 38 }, 'PC-154 must preserve its undersized custom paging-file state');
  assert.equal(pc154Before.metrics.memoryCommitLimitGb, 32.5, 'PC-154 must model RAM plus paging-file commit capacity');
  assert.equal(pc154Before.metrics.memoryCommitPercent, 116.9, 'PC-154 must show commit demand above the current limit');
  assert.equal(pc154Before.metrics.applicationLaunchBlocked, true, 'PC-154 must block the fixed workload before repair');
  assert.ok(pc154Before.activeSignals.includes('memory-commit-limit-exceeded'), 'PC-154 must expose the OS commit-limit cause');
  assert.deepEqual(pc154After.pagingFile, { rulesVersion: 'paging-file-v1', mode: 'system-managed', capacityGb: 16, commitChargeGb: 38 }, 'PC-154 repair must restore system-managed paging-file policy');
  assert.equal(pc154After.metrics.memoryCommitLimitGb, 48, 'PC-154 repair must raise only the simulated commit limit');
  assert.equal(pc154After.metrics.applicationLaunchBlocked, false, 'PC-154 must launch after the same policy repair');
  assert.equal(pc154After.profile.memoryCapacityGb, 32, 'PC-154 must retain the healthy physical RAM');
  assert.equal(pc154After.metrics.fps, byId['PC-154'].repairedMetrics.fps, 'PC-154 repaired readings must match deterministic simulation');
  assert.equal(pc154After.activeSignals.length, 0, 'PC-154 repair must clear the commit-limit signal');
  const pc154Report = clinicRecordsForCases.find(({ caseId }) => caseId === 'PC-154');
  const parsedPc154Report = clinicRecords.normalizeClinicCaseRecord(pc154Report);
  assert.equal(parsedPc154Report.metrics.before.applicationLaunchBlocked, true, 'PC-154 report must retain its pre-repair launch failure');
  assert.equal(parsedPc154Report.metrics.after.memoryCommitLimitGb, 48, 'PC-154 report must retain the post-repair commit limit');
  const pc155Before = clinic.createClinicSimulation(byId['PC-155']);
  const pc155After = clinic.createClinicSimulation(byId['PC-155'], true);
  assert.equal(missionReplay.isComputerSnapshot(pc155Before), true, 'PC-155 wait graph state must pass strict replay snapshot validation');
  assert.deepEqual(pc155Before.processWaitGraph, { rulesVersion: 'process-wait-graph-v1', cycleDetected: true, blockedProcessCount: 2, cycleLength: 2 }, 'PC-155 must preserve the two-thread wait cycle');
  assert.ok(pc155Before.activeSignals.includes('process-deadlock-cycle'), 'PC-155 must expose the wait-cycle signal');
  assert.equal(pc155Before.metrics.processDeadlockDetected, true, 'PC-155 must report a detected deadlock before repair');
  assert.equal(pc155Before.metrics.blockedProcessCount, 2, 'PC-155 must report both blocked threads');
  assert.equal(pc155Before.metrics.fps, byId['PC-155'].initialMetrics.fps, 'PC-155 initial readings must match deterministic simulation');
  assert.equal(pc155Before.metrics.cpuUtilization, pc155After.metrics.cpuUtilization, 'PC-155 must leave CPU demand unchanged while threads are blocked');
  assert.equal(pc155Before.metrics.gpuUtilization, pc155After.metrics.gpuUtilization, 'PC-155 must leave GPU capacity unchanged while threads are blocked');
  assert.equal(pc155After.processWaitGraph.cycleDetected, false, 'PC-155 repair must remove the wait cycle');
  assert.equal(pc155After.metrics.processDeadlockDetected, false, 'PC-155 repair must clear deadlock telemetry');
  assert.equal(pc155After.metrics.blockedProcessCount, 0, 'PC-155 repair must release the blocked threads');
  assert.equal(pc155After.metrics.fps, byId['PC-155'].repairedMetrics.fps, 'PC-155 repaired readings must match deterministic simulation');
  assert.ok(pc155After.metrics.fps >= byId['PC-155'].targetFps, 'PC-155 must meet the same-load frame target after the software fix');
  assert.equal(pc155After.activeSignals.length, 0, 'PC-155 repair must clear the modeled wait-cycle signal');
  assert.equal(missionReplay.isComputerSnapshot({ ...pc155Before, processWaitGraph: { ...pc155Before.processWaitGraph, cycleLength: 1 } }), false, 'PC-155 replay validation must reject an impossible single-node cycle');
  assert.equal(missionReplay.isComputerSnapshot({ ...pc155Before, metrics: { ...pc155Before.metrics, processDeadlockDetected: false } }), false, 'PC-155 replay validation must reject telemetry that disagrees with the wait graph');
  assert.notEqual(engine.simulationFingerprint(pc155Before), engine.simulationFingerprint(pc155After), 'PC-155 wait-cycle repair must change the deterministic simulation fingerprint');
  const pc155Report = clinicRecords.normalizeClinicCaseRecord(clinicRecordsForCases.find(({ caseId }) => caseId === 'PC-155'));
  assert.equal(pc155Report.metrics.before.processDeadlockDetected, true, 'PC-155 report must preserve the deadlock before repair');
  assert.equal(pc155Report.metrics.after.processDeadlockDetected, false, 'PC-155 report must preserve the repaired wait graph');
  const pc156Before = clinic.createClinicSimulation(byId['PC-156']);
  const pc156After = clinic.createClinicSimulation(byId['PC-156'], true);
  assert.equal(missionReplay.isComputerSnapshot(pc156Before), true, 'PC-156 scheduler state must pass strict replay snapshot validation');
  assert.deepEqual(pc156Before.processScheduler, { rulesVersion: 'process-scheduler-v1', backgroundPriority: 'high' }, 'PC-156 must preserve the high-priority background task');
  assert.deepEqual(pc156After.processScheduler, { rulesVersion: 'process-scheduler-v1', backgroundPriority: 'normal' }, 'PC-156 repair must only normalize the task priority');
  assert.ok(pc156Before.activeSignals.includes('process-scheduler-starvation'), 'PC-156 must expose the scheduler starvation signal');
  assert.equal(pc156Before.metrics.processStarvationDetected, true, 'PC-156 must report starvation before repair');
  assert.equal(pc156Before.metrics.processForegroundCpuSharePercent, 18, 'PC-156 must show the foreground time-slice share');
  assert.equal(pc156Before.metrics.processSchedulerQueueDelayMs, 480, 'PC-156 must show the foreground queue delay');
  assert.equal(pc156Before.metrics.fps, byId['PC-156'].initialMetrics.fps, 'PC-156 initial readings must match deterministic simulation');
  assert.equal(pc156Before.metrics.cpuUtilization, pc156After.metrics.cpuUtilization, 'PC-156 must leave CPU hardware demand unchanged');
  assert.equal(pc156After.metrics.processStarvationDetected, false, 'PC-156 priority repair must clear starvation telemetry');
  assert.equal(pc156After.metrics.processForegroundCpuSharePercent, 72, 'PC-156 repair must restore foreground CPU share');
  assert.equal(pc156After.metrics.processSchedulerQueueDelayMs, 18, 'PC-156 repair must reduce queue delay');
  assert.equal(pc156After.metrics.fps, byId['PC-156'].repairedMetrics.fps, 'PC-156 repaired readings must match deterministic simulation');
  assert.ok(pc156After.metrics.fps >= byId['PC-156'].targetFps, 'PC-156 must meet the same-load frame target after the software fix');
  assert.equal(pc156After.activeSignals.length, 0, 'PC-156 repair must clear the scheduler starvation signal');
  assert.equal(missionReplay.isComputerSnapshot({ ...pc156Before, metrics: { ...pc156Before.metrics, processSchedulerQueueDelayMs: 18 } }), false, 'PC-156 replay validation must reject queue telemetry that disagrees with scheduler state');
  assert.equal(missionReplay.isComputerSnapshot({ ...pc156Before, processScheduler: { ...pc156Before.processScheduler, backgroundPriority: 'normal' } }), false, 'PC-156 replay validation must reject scheduler state that disagrees with starvation telemetry');
  assert.notEqual(engine.simulationFingerprint(pc156Before), engine.simulationFingerprint(pc156After), 'PC-156 priority repair must change the deterministic simulation fingerprint');
  const pc156Report = clinicRecords.normalizeClinicCaseRecord(clinicRecordsForCases.find(({ caseId }) => caseId === 'PC-156'));
  assert.equal(pc156Report.metrics.before.processStarvationDetected, true, 'PC-156 report must preserve pre-repair starvation state');
  assert.equal(pc156Report.metrics.before.processSchedulerQueueDelayMs, 480, 'PC-156 report must preserve pre-repair queue delay');
  assert.equal(pc156Report.metrics.after.processStarvationDetected, false, 'PC-156 report must preserve the repaired scheduler state');
  assert.equal(pc156Report.metrics.after.processForegroundCpuSharePercent, 72, 'PC-156 report must preserve repaired foreground CPU share');
  const pc120Before = clinic.createClinicSimulation(byId['PC-120']);
  const pc120After = clinic.createClinicSimulation(byId['PC-120'], true);
  assert.equal(pc120Before.usbStorageLink.negotiatedReadMbps, 35, 'PC-120 must begin with a low-speed USB data cable');
  assert.equal(pc120Before.metrics.usbStorageLinkMaxReadMbps, 35, 'PC-120 must expose the USB link read cap');
  assert.equal(pc120Before.metrics.storageActivity, 100, 'PC-120 must saturate external storage during the fixed game workload');
  assert.equal(pc120Before.metrics.fps, 23.5, 'PC-120 must expose the asset-streaming slowdown under the same game seed');
  assert.equal(pc120Before.metrics.cpuTemperature, 52.1, 'PC-120 must separate the USB slowdown from thermal failure');
  assert.equal(pc120Before.metrics.gpuUtilization, 84.8, 'PC-120 must preserve the healthy GPU as a control');
  assert.ok(pc120Before.activeSignals.includes('usb-storage-link-bandwidth-limit'), 'PC-120 must expose a versioned USB link diagnosis');
  assert.equal(pc120After.usbStorageLink.negotiatedReadMbps, 1200, 'PC-120 must restore the external drive to its high-speed cable profile');
  assert.equal(pc120After.metrics.usbStorageLinkMaxReadMbps, 1200, 'PC-120 must report the repaired USB link capacity');
  assert.equal(pc120After.metrics.storageActivity, 15, 'PC-120 must clear the storage queue with the same workload');
  assert.equal(pc120After.metrics.fps, 121, 'PC-120 must recover the same game load above its FPS target');
  assert.equal(pc120After.activeSignals.length, 0, 'PC-120 cable replacement must clear modeled faults');
  assert.ok(missionReplay.isComputerSnapshot(pc120Before), 'USB storage link state must pass replay validation');
  assert.equal(missionReplay.isComputerSnapshot({ ...pc120Before, usbStorageLink: { rulesVersion: 'usb-storage-link-v1', negotiatedReadMbps: 0 } }), false,
    'invalid USB link rates must be rejected from replay snapshots');
  assert.notEqual(engine.simulationFingerprint(pc120Before), engine.simulationFingerprint({
    ...pc120Before, usbStorageLink: { rulesVersion: 'usb-storage-link-v1', negotiatedReadMbps: 1200 },
  }), 'USB cable negotiation must affect deterministic replay fingerprints');
  const pc121Before = clinic.createClinicSimulation(byId['PC-121']);
  const pc121After = clinic.createClinicSimulation(byId['PC-121'], true);
  assert.equal(pc121Before.networkStack.resolverConfigured, true, 'PC-121 must retain healthy DNS while isolating the firewall fault');
  assert.equal(pc121Before.metrics.dnsResolutionMs, 18, 'PC-121 must prove DNS resolution is healthy');
  assert.equal(pc121Before.metrics.networkPolicyAllowsGameService, false, 'PC-121 must expose the scoped service policy block');
  assert.equal(pc121Before.metrics.networkServerReachable, false, 'PC-121 must block only the modeled game service');
  assert.ok(pc121Before.activeSignals.includes('network-firewall-policy-block'), 'PC-121 must expose the OS firewall diagnosis signal');
  assert.equal(pc121After.networkStack.gameServiceAllowed, true, 'PC-121 must allow the verified game service after repair');
  assert.equal(pc121After.metrics.networkPolicyAllowsGameService, true, 'PC-121 must report that the scoped policy now allows the service');
  assert.equal(pc121After.metrics.networkServerReachable, true, 'PC-121 must pass same-endpoint service retest');
  assert.equal(pc121After.activeSignals.length, 0, 'PC-121 scoped repair must clear the only modeled fault');
  assert.ok(missionReplay.isComputerSnapshot(pc121Before), 'the optional firewall policy must pass replay validation');
  assert.equal(missionReplay.isComputerSnapshot({ ...pc121Before, networkStack: { ...pc121Before.networkStack, gameServiceAllowed: 'yes' } }), false,
    'invalid firewall policy state must be rejected from replay snapshots');
  assert.notEqual(engine.simulationFingerprint(pc121Before), engine.simulationFingerprint({
    ...pc121Before, networkStack: { ...pc121Before.networkStack, gameServiceAllowed: true },
  }), 'the scoped firewall policy must affect deterministic replay fingerprints');
  const pc122Before = clinic.createClinicSimulation(byId['PC-122']);
  const pc122After = clinic.createClinicSimulation(byId['PC-122'], true);
  assert.equal(pc122Before.portablePower.dcInputIntegrityPercent, 10, 'PC-122 must isolate a low-efficiency DC-in connector');
  assert.equal(pc122Before.metrics.adapterAvailablePowerW, 240, 'PC-122 must preserve full adapter output as an upstream control');
  assert.equal(pc122Before.metrics.dcInputAvailablePowerW, 24, 'PC-122 must model the power lost across the connector');
  assert.equal(pc122Before.metrics.fps, 88.4, 'PC-122 must keep the limited laptop below its fixed-load target');
  assert.ok(pc122Before.activeSignals.includes('dc-input-contact-loss'), 'PC-122 must expose a connector-specific root signal');
  assert.ok(pc122Before.metrics.portablePowerLimited, 'the lost DC input must limit the mobile platform');
  assert.equal(pc122After.metrics.dcInputIntegrityPercent, 100, 'PC-122 must restore full connector efficiency');
  assert.equal(pc122After.metrics.dcInputAvailablePowerW, 240, 'PC-122 must pass adapter power through after connector repair');
  assert.equal(pc122After.metrics.fps, 120.7, 'PC-122 must recover the same game load after connector repair');
  assert.equal(pc122After.metrics.portablePowerLimited, false, 'PC-122 must clear platform power limiting');
  assert.equal(pc122After.activeSignals.length, 0, 'PC-122 connector service must clear all modeled faults');
  assert.ok(missionReplay.isComputerSnapshot(pc122Before), 'the DC-in repair state must pass replay validation');
  assert.equal(missionReplay.isComputerSnapshot({ ...pc122Before, portablePower: { ...pc122Before.portablePower, dcInputIntegrityPercent: 101 } }), false,
    'out-of-range connector efficiency must be rejected from replay snapshots');
  assert.notEqual(engine.simulationFingerprint(pc122Before), engine.simulationFingerprint({
    ...pc122Before, portablePower: { ...pc122Before.portablePower, dcInputIntegrityPercent: 100 },
  }), 'connector power efficiency must affect deterministic replay fingerprints');
  const pc123Before = clinic.createClinicSimulation(byId['PC-123']);
  const pc123After = clinic.createClinicSimulation(byId['PC-123'], true);
  assert.equal(pc123Before.metrics.sataStorageLinkMaxReadMbps, 150, 'PC-123 must isolate the slow SATA data cable');
  assert.equal(pc123Before.metrics.storageActivity, 100, 'PC-123 must saturate the storage queue under the fixed workload');
  assert.ok(pc123Before.activeSignals.includes('sata-storage-link-bandwidth-limit'), 'PC-123 must expose a SATA-link root signal');
  assert.equal(pc123After.metrics.sataStorageLinkMaxReadMbps, 550, 'PC-123 cable repair must restore SATA throughput');
  assert.ok(pc123After.metrics.fps >= byId['PC-123'].targetFps, 'PC-123 repair must meet its same-load frame target');
  assert.equal(pc123After.activeSignals.length, 0, 'PC-123 cable service must clear all modeled faults');
  assert.ok(missionReplay.isComputerSnapshot(pc123Before), 'the SATA link state must pass replay validation');
  assert.equal(missionReplay.isComputerSnapshot({ ...pc123Before, sataStorageLink: { ...pc123Before.sataStorageLink, negotiatedReadMbps: 151 } }), false,
    'unsupported SATA negotiation must be rejected in replay snapshots');
  assert.notEqual(engine.simulationFingerprint(pc123Before), engine.simulationFingerprint({
    ...pc123Before, sataStorageLink: { ...pc123Before.sataStorageLink, negotiatedReadMbps: 550 },
  }), 'the SATA cable negotiation must affect deterministic replay fingerprints');
  const pc124Before = clinic.createClinicSimulation(byId['PC-124']);
  const pc124After = clinic.createClinicSimulation(byId['PC-124'], true);
  assert.equal(pc124Before.metrics.sataStorageLinkMaxReadMbps, 550, 'PC-124 must prove the physical SATA link is healthy');
  assert.equal(pc124Before.metrics.storageDriverReadCapacityMbps, 150, 'PC-124 must cap reads only at the disabled-DMA software path');
  assert.equal(pc124Before.metrics.storageDriverDmaEnabled, false, 'PC-124 must expose the PIO fallback state');
  assert.ok(pc124Before.activeSignals.includes('storage-driver-pio-fallback'), 'PC-124 must expose a driver-specific root signal');
  assert.equal(pc124After.metrics.sataStorageLinkMaxReadMbps, 550, 'PC-124 must leave the physical link unchanged');
  assert.equal(pc124After.metrics.storageDriverReadCapacityMbps, 550, 'PC-124 must restore the driver DMA throughput path');
  assert.equal(pc124After.metrics.storageDriverDmaEnabled, true, 'PC-124 must enable DMA after log-backed repair');
  assert.equal(pc124After.activeSignals.length, 0, 'PC-124 software repair must clear its modeled fault');
  assert.ok(missionReplay.isComputerSnapshot(pc124Before), 'the storage controller driver state must pass replay validation');
  assert.equal(missionReplay.isComputerSnapshot({ ...pc124Before, storageControllerDriver: { ...pc124Before.storageControllerDriver, transferMode: 'turbo' } }), false,
    'unsupported storage driver modes must be rejected from replay snapshots');
  assert.notEqual(engine.simulationFingerprint(pc124Before), engine.simulationFingerprint({
    ...pc124Before, storageControllerDriver: { ...pc124Before.storageControllerDriver, transferMode: 'dma-enabled' },
  }), 'the storage driver transfer mode must affect deterministic replay fingerprints');
  const pc125Before = clinic.createClinicSimulation(byId['PC-125']);
  const pc125After = clinic.createClinicSimulation(byId['PC-125'], true);
  assert.equal(pc125Before.metrics.gpuPowerConnectorIntegrityPercent, 35, 'PC-125 must expose the poor auxiliary connector contact');
  assert.equal(pc125Before.metrics.gpuPowerLimit, 0, 'PC-125 must keep the healthy PSU limit distinct from the cable fault');
  assert.ok(pc125Before.activeSignals.includes('gpu-power-connector-limit'), 'PC-125 must expose the GPU connector root signal');
  assert.ok(pc125Before.metrics.fps < byId['PC-125'].targetFps, 'PC-125 must miss the same-load target before service');
  assert.equal(pc125After.metrics.gpuPowerConnectorIntegrityPercent, 100, 'PC-125 service must restore the GPU power connection');
  assert.ok(pc125After.metrics.fps >= byId['PC-125'].targetFps, 'PC-125 cable service must pass the same-load retest');
  assert.equal(pc125After.activeSignals.length, 0, 'PC-125 cable service must clear its signal');
  assert.ok(missionReplay.isComputerSnapshot(pc125Before), 'the optional GPU connector state must pass replay validation');
  assert.equal(missionReplay.isComputerSnapshot({ ...pc125Before, gpuPowerConnector: { ...pc125Before.gpuPowerConnector, integrityPercent: 101 } }), false,
    'invalid GPU connector integrity must be rejected from replay snapshots');
  assert.notEqual(engine.simulationFingerprint(pc125Before), engine.simulationFingerprint(pc125After),
    'GPU auxiliary power condition must affect deterministic replay fingerprints');
  const pc126Before = clinic.createClinicSimulation(byId['PC-126']);
  const pc126After = clinic.createClinicSimulation(byId['PC-126'], true);
  assert.equal(pc126Before.metrics.networkDriverCapacityPercent, 10, 'PC-126 must expose the legacy driver processing path');
  assert.equal(pc126Before.metrics.networkLinkSpeedMbps, 1000, 'PC-126 must preserve a healthy physical gigabit link');
  assert.equal(pc126Before.metrics.dnsResolutionMs, 18, 'PC-126 must preserve healthy DNS resolution');
  assert.equal(pc126Before.metrics.networkPolicyAllowsGameService, true, 'PC-126 must preserve the allowed firewall policy');
  assert.ok(pc126Before.metrics.networkLatencyMs > byId['PC-126'].targetNetworkLatencyMs, 'PC-126 legacy mode must miss its network latency goal');
  assert.ok(pc126Before.metrics.packetLossPercent > byId['PC-126'].targetPacketLossPercent, 'PC-126 legacy mode must miss its packet-loss goal');
  assert.ok(pc126Before.activeSignals.includes('network-driver-compatibility-limit'), 'PC-126 must expose its driver-specific root signal');
  assert.equal(pc126After.metrics.networkDriverCapacityPercent, 100, 'PC-126 repair must restore the supported native-offload path');
  assert.ok(pc126After.metrics.networkLatencyMs <= byId['PC-126'].targetNetworkLatencyMs, 'PC-126 repair must meet the fixed-load latency goal');
  assert.ok(pc126After.metrics.packetLossPercent <= byId['PC-126'].targetPacketLossPercent, 'PC-126 repair must meet the fixed-load packet-loss goal');
  assert.equal(pc126After.metrics.networkServerReachable, true, 'PC-126 repair must restore the same game server');
  assert.equal(pc126After.activeSignals.length, 0, 'PC-126 software repair must clear the network fault chain');
  assert.ok(missionReplay.isComputerSnapshot(pc126Before), 'the optional NIC driver state must pass replay snapshot validation');
  assert.equal(missionReplay.isComputerSnapshot({ ...pc126Before, networkDriver: { ...pc126Before.networkDriver, profile: 'unsafe-unsigned' } }), false,
    'unsupported NIC driver paths must be rejected from replay snapshots');
  assert.notEqual(engine.simulationFingerprint(pc126Before), engine.simulationFingerprint(pc126After),
    'network driver mode must affect deterministic replay fingerprints');
  const pc127Before = clinic.createClinicSimulation(byId['PC-127']);
  const pc127After = clinic.createClinicSimulation(byId['PC-127'], true);
  assert.ok(pc127Before.activeSignals.includes('network-adapter-degraded'), 'PC-127 must identify a hardware adapter fault separately from cable/driver faults');
  assert.equal(pc127Before.metrics.networkDriverCapacityPercent, 100, 'PC-127 must prove the driver is already using native offload');
  assert.equal(pc127Before.metrics.networkLinkSpeedMbps, 1000, 'PC-127 must prove the physical Ethernet link negotiated at gigabit');
  assert.equal(pc127Before.metrics.networkLinkErrorsPercent, 0, 'PC-127 must prove the cable has no modeled physical errors');
  assert.ok(pc127Before.metrics.packetLossPercent > byId['PC-127'].targetPacketLossPercent, 'PC-127 damaged controller must fail the same-load packet-loss goal');
  assert.ok(pc127After.metrics.networkLatencyMs <= byId['PC-127'].targetNetworkLatencyMs, 'PC-127 physical service must pass the latency target');
  assert.ok(pc127After.metrics.packetLossPercent <= byId['PC-127'].targetPacketLossPercent, 'PC-127 physical service must pass the packet-loss target');
  assert.equal(pc127After.activeSignals.length, 0, 'PC-127 physical service must clear the fault chain');
  assert.notEqual(engine.simulationFingerprint(pc127Before), engine.simulationFingerprint(pc127After),
    'physical NIC health must affect deterministic replay fingerprints');
  const pc128Before = clinic.createClinicSimulation(byId['PC-128']);
  const pc128After = clinic.createClinicSimulation(byId['PC-128'], true);
  assert.equal(pc128Before.metrics.adapterAvailablePowerW, 100, 'PC-128 must prove the source adapter supports 100 W');
  assert.equal(pc128Before.metrics.usbPdCableRatedPowerW, 100, 'PC-128 must prove the e-marked cable supports 100 W');
  assert.equal(pc128Before.metrics.usbPdNegotiatedPowerW, 15, 'PC-128 must expose the controller fallback contract');
  assert.equal(pc128Before.metrics.dcInputAvailablePowerW, 15, 'PC-128 must deliver only the negotiated contract to the laptop');
  assert.equal(pc128Before.components.usbPdController.health, 35, 'PC-128 must expose the degraded controller module');
  assert.ok(pc128Before.activeSignals.includes('usb-pd-negotiation-failure'), 'PC-128 must distinguish a PD controller fault from a weak charger/cable');
  assert.ok(pc128Before.metrics.fps < byId['PC-128'].targetFps, 'PC-128 fallback power must fail the fixed game target');
  assert.equal(pc128After.metrics.usbPdNegotiatedPowerW, 100, 'PC-128 controller repair must restore the source/cable supported contract');
  assert.equal(pc128After.metrics.dcInputAvailablePowerW, 100, 'PC-128 must pass the negotiated power to the laptop');
  assert.ok(pc128After.metrics.fps >= byId['PC-128'].targetFps, 'PC-128 service must pass the same-load game target');
  assert.equal(pc128After.activeSignals.length, 0, 'PC-128 controller service must clear the fault chain');
  assert.ok(missionReplay.isComputerSnapshot(pc128Before), 'the optional USB-C PD contract must pass replay validation');
  assert.equal(missionReplay.isComputerSnapshot({ ...pc128Before, usbPdLink: { ...pc128Before.usbPdLink, negotiatedPowerW: 241 } }), false,
    'out-of-range USB-C PD contracts must be rejected from replay snapshots');
  assert.notEqual(engine.simulationFingerprint(pc128Before), engine.simulationFingerprint(pc128After),
    'the negotiated USB-C power contract must affect deterministic replay fingerprints');
  assert.ok(missionReplay.isComputerSnapshot(pc108Before), 'the optional thermal assembly state must pass saved replay validation');
  assert.notEqual(engine.simulationFingerprint(pc108Before), engine.simulationFingerprint({
    ...pc108Before, thermalAssembly: { ...pc108Before.thermalAssembly, fanHealth: 100 },
  }), 'thermal assembly state must affect deterministic replay fingerprints');
  assert.equal(campaign.isCaseUnlocked('PC-044', [], ['PC-014', 'PC-021', 'PC-032']), true, 'existing save path to PC-044 must remain valid');
  assert.equal(campaign.isCaseUnlocked('PC-091', [], ['PC-014', 'PC-021', 'PC-032']), true, 'PC-091 must unlock after the CPU chapter');
  assert.equal(campaign.isCaseUnlocked('PC-091', [], ['PC-014', 'PC-021']), false, 'PC-091 must remain locked until its prerequisite is complete');
  assert.equal(campaign.isCaseUnlocked('PC-106', [], ['PC-104', 'PC-105']), true, 'PC-106 must unlock after the prior stability cases');
  assert.equal(campaign.isCaseUnlocked('PC-106', [], ['PC-104']), false, 'PC-106 must remain locked until PC-105 is complete');
  assert.equal(campaign.isCaseUnlocked('PC-107', [], ['PC-105', 'PC-106']), true, 'PC-107 must unlock after the driver repair chapter step');
  assert.equal(campaign.isCaseUnlocked('PC-107', [], ['PC-105']), false, 'PC-107 must remain locked until PC-106 is complete');
  assert.equal(campaign.isCaseUnlocked('PC-108', [], ['PC-106', 'PC-107']), true, 'PC-108 must unlock after the OS repair step');
  assert.equal(campaign.isCaseUnlocked('PC-108', [], ['PC-106']), false, 'PC-108 must remain locked until PC-107 is complete');
  assert.equal(campaign.isCaseUnlocked('PC-109', [], ['PC-108']), true, 'PC-109 must unlock after the fan maintenance case');
  assert.equal(campaign.isCaseUnlocked('PC-110', [], ['PC-109']), true, 'PC-110 must unlock after filesystem recovery');
  assert.equal(campaign.isCaseUnlocked('PC-110', [], ['PC-108']), false, 'PC-110 must remain locked until PC-109 is complete');
  assert.equal(campaign.isCaseUnlocked('PC-111', [], ['PC-110']), true, 'PC-111 must unlock after the software service case');
  assert.equal(campaign.isCaseUnlocked('PC-112', [], ['PC-111']), true, 'PC-112 must unlock after thermal interface service');
  assert.equal(campaign.isCaseUnlocked('PC-113', [], ['PC-112']), true, 'PC-113 must unlock after VRM repair');
  assert.equal(campaign.isCaseUnlocked('PC-114', [], ['PC-113']), true, 'PC-114 must unlock after CMOS service');
  assert.equal(campaign.isCaseUnlocked('PC-115', [], ['PC-114']), true, 'PC-115 must unlock after the Ethernet-link repair');
  assert.equal(campaign.isCaseUnlocked('PC-116', [], ['PC-115']), true, 'PC-116 must unlock after the display-link repair');
  assert.equal(campaign.isCaseUnlocked('PC-116', [], ['PC-114']), false, 'PC-116 must remain locked until PC-115 is complete');
  assert.equal(campaign.isCaseUnlocked('PC-117', [], ['PC-116']), true, 'PC-117 must unlock after the Wi-Fi antenna service');
  assert.equal(campaign.isCaseUnlocked('PC-117', [], ['PC-115']), false, 'PC-117 must remain locked until PC-116 is complete');
  assert.equal(campaign.isCaseUnlocked('PC-118', [], ['PC-117']), true, 'PC-118 DNS repair must unlock after the M.2 case');
  assert.equal(campaign.isCaseUnlocked('PC-118', [], ['PC-116']), false, 'PC-118 must remain on the sequential clinic path');
  assert.equal(campaign.isCaseUnlocked('PC-119', [], ['PC-118']), true, 'PC-119 update rollback must unlock after DNS repair');
  assert.equal(campaign.isCaseUnlocked('PC-119', [], ['PC-117']), false, 'PC-119 must remain on the sequential clinic path');
  assert.equal(campaign.isCaseUnlocked('PC-120', [], ['PC-119']), true, 'PC-120 USB storage repair must unlock after the OS update case');
  assert.equal(campaign.isCaseUnlocked('PC-120', [], ['PC-118']), false, 'PC-120 must remain on the sequential clinic path');
  assert.equal(campaign.isCaseUnlocked('PC-121', [], ['PC-120']), true, 'PC-121 firewall repair must unlock after PC-120');
  assert.equal(campaign.isCaseUnlocked('PC-121', [], ['PC-119']), false, 'PC-121 must remain on the sequential clinic path');
  assert.equal(campaign.isCaseUnlocked('PC-122', [], ['PC-121']), true, 'PC-122 DC jack repair must unlock after PC-121');
  assert.equal(campaign.isCaseUnlocked('PC-122', [], ['PC-120']), false, 'PC-122 must remain on the sequential clinic path');
  assert.equal(campaign.isCaseUnlocked('PC-123', [], ['PC-122']), true, 'PC-123 SATA cable repair must unlock after PC-122');
  assert.equal(campaign.isCaseUnlocked('PC-123', [], ['PC-121']), false, 'PC-123 must remain on the sequential clinic path');
  assert.equal(campaign.isCaseUnlocked('PC-124', [], ['PC-123']), true, 'PC-124 storage driver service must unlock after PC-123');
  assert.equal(campaign.isCaseUnlocked('PC-124', [], ['PC-122']), false, 'PC-124 must remain on the sequential clinic path');
  assert.equal(campaign.isCaseUnlocked('PC-125', [], ['PC-124']), true, 'PC-125 GPU cable repair must unlock after PC-124');
  assert.equal(campaign.isCaseUnlocked('PC-125', [], ['PC-123']), false, 'PC-125 must remain on the sequential clinic path');
  assert.equal(campaign.isCaseUnlocked('PC-126', [], ['PC-125']), true, 'PC-126 network driver maintenance must unlock after PC-125');
  assert.equal(campaign.isCaseUnlocked('PC-126', [], ['PC-124']), false, 'PC-126 must remain on the sequential clinic path');
  assert.equal(campaign.isCaseUnlocked('PC-127', [], ['PC-126']), true, 'PC-127 physical NIC service must unlock after the driver case');
  assert.equal(campaign.isCaseUnlocked('PC-127', [], ['PC-125']), false, 'PC-127 must remain on the sequential clinic path');
  assert.equal(campaign.isCaseUnlocked('PC-128', [], ['PC-127']), true, 'PC-128 USB-C PD controller service must unlock after PC-127');
  assert.equal(campaign.isCaseUnlocked('PC-128', [], ['PC-126']), false, 'PC-128 must remain on the sequential clinic path');
  assert.equal(campaign.isCaseUnlocked('PC-129', [], ['PC-128']), true, 'PC-129 software ACL repair must unlock after PC-128');
  assert.equal(campaign.isCaseUnlocked('PC-129', [], ['PC-127']), false, 'PC-129 must remain on the sequential clinic path');
  assert.equal(campaign.isCaseUnlocked('PC-130', [], ['PC-129']), true, 'PC-130 BMS service must unlock after PC-129');
  assert.equal(campaign.isCaseUnlocked('PC-130', [], ['PC-128']), false, 'PC-130 must remain on the sequential clinic path');
  assert.equal(campaign.isCaseUnlocked('PC-131', [], ['PC-130']), true, 'PC-131 water-pump service must unlock after PC-130');
  assert.equal(campaign.isCaseUnlocked('PC-131', [], ['PC-129']), false, 'PC-131 must remain on the sequential clinic path');
  assert.equal(campaign.isCaseUnlocked('PC-132', [], ['PC-131']), true, 'PC-132 PCIe slot service must unlock after PC-131');
  assert.equal(campaign.isCaseUnlocked('PC-132', [], ['PC-130']), false, 'PC-132 must remain on the sequential clinic path');
  assert.equal(campaign.isCaseUnlocked('PC-133', [], ['PC-132']), true, 'PC-133 heat-pipe service must unlock after PC-132');
  assert.equal(campaign.isCaseUnlocked('PC-133', [], ['PC-131']), false, 'PC-133 must remain on the sequential clinic path');
  assert.equal(campaign.isCaseUnlocked('PC-134', [], ['PC-133']), true, 'PC-134 DIMM channel service must unlock after PC-133');
  assert.equal(campaign.isCaseUnlocked('PC-134', [], ['PC-132']), false, 'PC-134 must remain on the sequential clinic path');
  assert.equal(campaign.isCaseUnlocked('PC-135', [], ['PC-134']), true, 'PC-135 fin cleaning must unlock after PC-134');
  assert.equal(campaign.isCaseUnlocked('PC-135', [], ['PC-133']), false, 'PC-135 must remain on the sequential clinic path');
  assert.equal(campaign.isCaseUnlocked('PC-136', [], ['PC-135']), true, 'PC-136 filter cleaning must unlock after PC-135');
  assert.equal(campaign.isCaseUnlocked('PC-136', [], ['PC-134']), false, 'PC-136 must remain on the sequential clinic path');
  assert.equal(campaign.isCaseUnlocked('PC-137', [], ['PC-136']), true, 'PC-137 dock repair must unlock after PC-136');
  assert.equal(campaign.isCaseUnlocked('PC-137', [], ['PC-135']), false, 'PC-137 must remain on the sequential clinic path');
  assert.equal(campaign.isCaseUnlocked('PC-138', [], ['PC-137']), true, 'PC-138 laptop eDP repair must unlock after PC-137');
  assert.equal(campaign.isCaseUnlocked('PC-138', [], ['PC-136']), false, 'PC-138 must remain on the sequential clinic path');
  assert.equal(campaign.isCaseUnlocked('PC-139', [], ['PC-138']), true, 'PC-139 panel repair must unlock after PC-138');
  assert.equal(campaign.isCaseUnlocked('PC-139', [], ['PC-137']), false, 'PC-139 must remain on the sequential clinic path');
  assert.equal(campaign.isCaseUnlocked('PC-140', [], ['PC-139']), true, 'PC-140 SSD heatsink repair must unlock after PC-139');
  assert.equal(campaign.isCaseUnlocked('PC-140', [], ['PC-138']), false, 'PC-140 must remain on the sequential clinic path');
  console.log('verify:gameplay clinic fault models and unlocks checked');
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

  assert.equal(campaign.campaignChapters.length, 11, 'the boot driver repair extends the learning path');
  assert.equal(campaign.campaignChapters.at(-7)?.lessonId, 'HW-CACHE-01');
  assert.equal(campaign.campaignChapters.at(-6)?.lessonId, 'OS-CONCURRENCY-01');
  assert.equal(campaign.campaignChapters.at(-5)?.lessonId, 'OS-SCHEDULER-01');
  assert.equal(campaign.campaignChapters.at(-4)?.lessonId, 'HW-STORAGE-01');
  assert.equal(campaign.campaignChapters.at(-3)?.lessonId, 'HW-04');
  assert.equal(campaign.campaignChapters.at(-2)?.lessonId, 'OS-GAME-PROFILE-01');
  assert.deepEqual(campaign.campaignChapters.at(-1)?.caseIds, ['PC-164']);
  const cacheBaseline = engine.createComputerState(72107, 'game-1080p');
  const cacheRepeatedCommand = { type: 'set-cpu-cache', enabled: true, cacheCapacityMb: 16, workingSetMb: 512, accessPattern: 'repeated' };
  const cacheRandomCommand = { ...cacheRepeatedCommand, accessPattern: 'random' };
  const cacheRepeated = engine.applySimulationCommand(cacheBaseline, cacheRepeatedCommand);
  const cacheRandom = engine.applySimulationCommand(cacheBaseline, cacheRandomCommand);
  assert.equal(cacheRepeated.accepted, true, 'the validated cache experiment command must be accepted');
  assert.ok(cacheRepeated.state.metrics.cpuCacheHitRatePercent > cacheRandom.state.metrics.cpuCacheHitRatePercent, 'reusing a hot working set must model more cache hits than random access');
  assert.ok(cacheRepeated.state.metrics.cpuCacheAverageAccessNs < cacheRandom.state.metrics.cpuCacheAverageAccessNs, 'more cache hits must reduce modeled average access latency');
  assert.ok(cacheRepeated.state.metrics.cpuCacheEffectiveCapacityPercent > cacheRandom.state.metrics.cpuCacheEffectiveCapacityPercent, 'more cache hits must improve the modeled CPU supply');
  const cacheRepeatedV2 = engine.applySimulationCommand(cacheBaseline, { ...cacheRepeatedCommand, rulesVersion: 'cpu-cache-v2' });
  assert.equal(cacheRepeated.state.cpuCache?.rulesVersion, 'cpu-cache-v1', 'legacy commands without a rule version must retain the frozen v1 cache model');
  assert.equal(cacheRepeatedV2.state.cpuCache?.rulesVersion, 'cpu-cache-v2', 'the CPU campaign must opt in to its versioned v2 cache model');
  assert.equal(cacheRepeatedV2.state.metrics.cpuCacheHitRatePercent, cacheRepeated.state.metrics.cpuCacheHitRatePercent, 'v2 must preserve hit-rate semantics while changing only its CPU-wait teaching curve');
  assert.ok(cacheRepeated.state.metrics.cpuCacheEffectiveCapacityPercent > cacheRepeatedV2.state.metrics.cpuCacheEffectiveCapacityPercent, 'v2 must make the campaign memory-stall penalty stronger without rewriting v1 results');
  assert.ok(missionReplay.isComputerSnapshot(cacheRepeated.state), 'CPU cache model and derived telemetry must validate in replay snapshots');
  assert.ok(missionReplay.isComputerSnapshot(cacheRepeatedV2.state), 'versioned CPU cache v2 state must validate in replay snapshots');
  assert.equal(missionReplay.isComputerSnapshot({ ...cacheRepeated.state, metrics: { ...cacheRepeated.state.metrics, cpuCacheHitRatePercent: 99 } }), false, 'replay validation must reject cache metrics inconsistent with model state');
  assert.equal(missionReplay.isComputerSnapshot(cacheBaseline), true, 'legacy snapshots without a cache model must remain valid');
  const cacheDisabled = engine.applySimulationCommand(cacheBaseline, { ...cacheRepeatedCommand, enabled: false });
  assert.equal(cacheDisabled.state.metrics.cpuCacheHitRatePercent, 0, 'disabling the teaching cache model must expose a zero-hit baseline');
  assert.equal(cacheDisabled.state.metrics.cpuCacheAverageAccessNs, 95, 'the zero-hit teaching model must use its documented main-memory latency');
  assert.equal(engine.parseSimulationCommand({ ...cacheRepeatedCommand, extra: true }), null, 'cache commands must reject unrecognized fields');
  assert.equal(missionReplay.normalizeSimulationCommand({ ...cacheRepeatedCommand, extra: true }), null, 'cached command replays must reject unrecognized fields');

  const schedulerNormalCommand = { type: 'set-process-scheduler', backgroundPriority: 'normal' };
  const schedulerHighCommand = { type: 'set-process-scheduler', backgroundPriority: 'high' };
  const schedulerNormal = engine.applySimulationCommand(cacheBaseline, schedulerNormalCommand);
  const schedulerHigh = engine.applySimulationCommand(cacheBaseline, schedulerHighCommand);
  assert.equal(schedulerNormal.accepted, true, 'the scheduler training model must accept a normal-priority setup');
  assert.equal(schedulerHigh.state.metrics.processForegroundCpuSharePercent, 18, 'high-priority background work must leave less CPU time for the foreground');
  assert.equal(schedulerHigh.state.metrics.processSchedulerQueueDelayMs, 480, 'high-priority background work must increase ready-queue delay');
  assert.equal(schedulerNormal.state.metrics.processForegroundCpuSharePercent, 72, 'normal-priority background work must restore foreground time slices');
  assert.equal(schedulerNormal.state.metrics.processSchedulerQueueDelayMs, 18, 'normal-priority background work must reduce ready-queue delay');
  assert.equal(missionReplay.isComputerSnapshot(schedulerHigh.state), true, 'scheduler state and derived metrics must validate in replay snapshots');
  assert.equal(engine.parseSimulationCommand({ ...schedulerHighCommand, extra: true }), null, 'scheduler commands must reject unknown fields');
  assert.equal(missionReplay.normalizeSimulationCommand({ ...schedulerHighCommand, extra: true }), null, 'scheduler command replays must reject unknown fields');
  const schedulerComparison = freeLab.replayFreeLabExperiment(cacheBaseline, [schedulerHighCommand], 3);
  assert.ok(schedulerComparison.control.metrics.fps > schedulerComparison.candidate.metrics.fps, 'scheduler starvation must reduce FPS under an otherwise identical workload');
  const schedulerCheckpoint = freeLab.createFreeLabCheckpoint({
    computer: schedulerComparison.candidate,
    prediction: 'CPU',
    lockedPrediction: null,
    predictionResult: null,
    baseline: null,
    experimentBase: cacheBaseline,
    experimentCommands: [schedulerHighCommand],
    experimentSeconds: 3,
    faultComponent: 'operatingSystem',
  });
  assert.equal(freeLab.restoreFreeLabCheckpoint(schedulerCheckpoint)?.comparison?.candidateFingerprint, schedulerComparison.candidateFingerprint, 'scheduler A/B experiments must resume and replay exactly');

  const freeLabBaseline = engine.createComputerState(72108, 'creator-4k');
  const freeLabCommands = [{ type: 'set-variable', variable: 'fan-curve', value: 100 }];
  const freeLabComparison = freeLab.replayFreeLabExperiment(freeLabBaseline, freeLabCommands, 3);
  const freeLabRepeat = freeLab.replayFreeLabExperiment(freeLabBaseline, freeLabCommands, 3);
  assert.equal(freeLabComparison.control.tick, freeLabComparison.candidate.tick, 'A/B experiment must advance both systems for the same ticks');
  assert.equal(freeLabComparison.control.elapsedMs, freeLabComparison.candidate.elapsedMs, 'A/B experiment must use identical elapsed time');
  assert.ok(freeLabComparison.candidate.metrics.cpuTemperature < freeLabComparison.control.metrics.cpuTemperature, 'higher fan curve must reduce CPU temperature under the same 4K load');
  assert.equal(freeLabComparison.candidateFingerprint, freeLabRepeat.candidateFingerprint, 'B experiment replay must reproduce its state fingerprint');
  const cacheFreeLabComparison = freeLab.replayFreeLabExperiment(cacheBaseline, [cacheRepeatedCommand], 3);
  const cacheFreeLabCheckpoint = freeLab.createFreeLabCheckpoint({
    computer: cacheFreeLabComparison.candidate,
    prediction: 'CPU',
    lockedPrediction: null,
    predictionResult: null,
    baseline: null,
    experimentBase: cacheBaseline,
    experimentCommands: [cacheRepeatedCommand],
    experimentSeconds: 3,
    faultComponent: 'cpu',
  });
  assert.ok(cacheFreeLabCheckpoint, 'cache A/B state must survive checkpoint validation and exact command replay');
  assert.equal(freeLab.restoreFreeLabCheckpoint(cacheFreeLabCheckpoint)?.comparison?.candidateFingerprint, cacheFreeLabComparison.candidateFingerprint, 'cache experiment results must be reproducible after resume');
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
      if (mission.cpuCache) {
        assert.equal(state.cpuCache?.rulesVersion, 'cpu-cache-v2', 'CPU campaign must initialize the isolated cache-v2 rules');
        assert.equal(state.cpuCache?.accessPattern, 'random', 'CPU campaign must begin with a cache-unfriendly access pattern');
        assert.ok(state.metrics.cpuCacheHitRatePercent < 10, 'CPU campaign must show misses when the working set exceeds cache and access is random');
        assert.ok(engine.advanceSimulation(state, rules.simulationStepTicks).activeSignals.includes('cpu-bound'), 'the low cache capacity must create the opening CPU-bound combat signal after the first simulation tick');
      }
      if (mission.virtualMemory) {
        assert.deepEqual(state.pagingFile, {
          rulesVersion: 'paging-file-v1',
          mode: 'custom',
          capacityGb: mission.virtualMemory.pagingFileCapacityGb,
          commitChargeGb: mission.virtualMemory.commitChargeGb,
        }, 'OS mainline must initialize the published virtual-memory fault');
        assert.equal(state.profile.memoryCapacityGb, mission.virtualMemory.physicalMemoryGb, 'OS encounter must keep physical memory separate from commit capacity');
        assert.equal(state.metrics.memoryCommitLimitGb, mission.virtualMemory.physicalMemoryGb + mission.virtualMemory.pagingFileCapacityGb, 'OS encounter must calculate the initial commit limit');
        assert.equal(state.metrics.applicationLaunchBlocked, true, 'application must be blocked when its commit charge exceeds the system limit');
        assert.ok(state.activeSignals.includes('memory-commit-limit-exceeded'), 'OS encounter must expose a commit-limit cause signal');
        assert.equal(rules.identifyMissionCause(state), '操作系统', 'commit-limit failure must identify the operating system instead of healthy RAM');
        assert.match(rules.readMissionScan('operatingSystem', state), /38 GB.*32\.5 GB.*应用被阻止启动/, 'OS scan must present commit demand, limit, and launch outcome');
        assert.equal(engine.applySimulationCommand(engine.createComputerState(7100), { type: 'set-paging-file', mode: 'system-managed', capacityGb: 32 }).accepted, false, 'paging-file commands must not apply outside a configured OS training scenario');
      }
      state = engine.advanceSimulation(state, rules.droneMovesAlongRoute([0, 0], scanRoute) * rules.droneMoveTicks);

      for (const component of scanRoute) {
        state = engine.advanceSimulation(state, rules.simulationStepTicks);
        state = engine.applySimulationCommand(state, { type: 'inspect', component }).state;
      }

      state = engine.advanceSimulation(state, rules.simulationStepTicks);
      const cause = rules.identifyMissionCause(state);
      for (const command of rules.missionApproachCommands(mission, approach)) {
        const result = engine.applySimulationCommand(state, command);
        assert.equal(result.accepted, true, `${mission.world}/${approach}: authored repair command must be accepted`);
        state = result.state;
      }
      state = engine.advanceSimulation(state, approach === 'full' ? rules.fullRepairTicks : rules.fieldPatchTicks);

      const contract = rules.evaluateMissionContract(mission, state);
      if (mission.cpuCache) {
        assert.equal(state.cpuCache?.rulesVersion, 'cpu-cache-v2', `${approach} repair must preserve the campaign cache rules version`);
        assert.equal(state.cpuCache?.accessPattern, 'repeated', `${approach} repair must apply its authored locality strategy`);
        assert.ok(state.metrics.cpuCacheHitRatePercent >= 35, `${approach} repair must improve cache hits`);
        assert.ok(state.metrics.fps >= 100, `${approach} cache strategy must restore the campaign frame-rate contract`);
      }
      const elapsedTicks = state.tick - startTick;
      const windowTicks = rules.missionWindowTicksForRoute(scanRoute);
      const estimatedTicks = rules.estimateMissionActionTicks(scanRoute, approach);
      const passed = cause === mission.expected && rules.missionSignalsCleared(state) && contract.passed && elapsedTicks <= windowTicks && elapsedTicks === estimatedTicks;
      assert.ok(passed, `${mission.world}/${approach}: cause=${cause}, contract=${contract.current}, signals=${state.activeSignals}, time=${elapsedTicks}/${windowTicks}`);
      if (mission.virtualMemory) {
        assert.equal(state.metrics.applicationLaunchBlocked, false, `${approach} repair must relaunch the same application workload`);
        assert.equal(state.pagingFile?.mode, 'system-managed', `${approach} repair must restore system-managed virtual memory`);
        assert.equal(state.pagingFile?.capacityGb, approach === 'full' ? mission.virtualMemory.recoveredCapacityGb : mission.virtualMemory.fieldPatchCapacityGb, `${approach} repair must record its selected capacity`);
      }

      results.push({ world: mission.world, elapsedTicks, windowTicks, contract: contract.current });
      computer = state;
    }

    adventureResults[approach] = results;
  }
  console.log('verify:gameplay adventure routes checked');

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
  const defenseEnvelope = replayEnvelope.createTowerDefenseReplayEnvelope(defenseReplay, 1764700000126);
  assert.equal(defenseEnvelope?.mode, 'tower-defense', 'tower replays must adapt into the shared replay envelope');
  assert.ok(replayEnvelope.normalizeReplayEnvelope({ ...defenseEnvelope, finalFingerprint: 'tampered' }) === null, 'shared envelopes must reject a changed final fingerprint');

  let defenseCheckpointState = towerDefense.createTowerDefenseState();
  for (const [slot, lane] of ['memory', 'storage', 'cpu'].entries()) {
    defenseCheckpointState = towerDefense.setInitialDefenseNode(defenseCheckpointState, slot, lane).state;
  }
  defenseCheckpointState = towerDefense.resolveTowerDefenseWave(defenseCheckpointState).state;
  const defenseCheckpoint = towerDefense.createTowerDefenseReplay(defenseCheckpointState);
  assert.deepEqual(towerDefense.restoreTowerDefenseCheckpoint(defenseCheckpoint), defenseCheckpointState, 'unfinished defense checkpoints must restore by replaying validated commands');
  assert.ok(towerDefense.normalizeTowerDefenseCheckpoint(defenseCheckpoint), 'unfinished checkpoints must pass the separate checkpoint validator');
  assert.equal(towerDefense.normalizeTowerDefenseReplay(defenseCheckpoint), null, 'unfinished checkpoints must never be treated as completed replays');
  assert.equal(towerDefense.restoreTowerDefenseCheckpoint({ ...defenseCheckpoint, finalFingerprint: 'tampered' }), null, 'tampered checkpoints must not restore');

  const oldSave = localProgress.normalizePlayerProgress({
    schemaVersion: 12,
    lastCaseId: 'PC-014',
    completedCaseIds: [],
    bestScores: {},
    completionCounts: {},
    towerDefenseBestScore: defense.score,
    towerDefenseWins: 1,
  });
  assert.equal(oldSave?.schemaVersion, 26, 'v12 progress must migrate to the current v26 schema');
  const tacticalSave = localProgress.normalizePlayerProgress({
    schemaVersion: 26, lastCaseId: 'PC-014', completedCaseIds: [], bestScores: {},
    sharedComputer: engine.createComputerState(51029, 'game-1080p'),
    completionCounts: { 'adventure-tactical:cpu:steady': 1, 'adventure-tactical:cpu:tempo': 1 },
  });
  assert.deepEqual(tacticalSave?.completionCounts, { 'adventure-tactical:cpu:steady': 1, 'adventure-tactical:cpu:tempo': 1 }, 'tactical awards from separate runs survive save normalization');
  assert.ok(missionReplay.isComputerSnapshot(oldSave?.sharedComputer), 'migrated progress must always contain the shared virtual computer');
  assert.equal(oldSave?.towerDefenseBestReplay, null, 'legacy tower defense scores must remain valid without historical replay data');
  assert.deepEqual(oldSave?.clinicCaseRecords, [], 'pre-v16 progress must migrate without fabricated clinic history');
  assert.equal(oldSave?.towerDefenseCheckpoint, null, 'older progress must not fabricate a resumable defense round');

  const v19Save = localProgress.normalizePlayerProgress({
    schemaVersion: 19, lastCaseId: 'PC-014', completedCaseIds: [], bestScores: {}, completionCounts: {},
    towerDefenseCheckpoint: defenseCheckpoint,
  });
  assert.equal(v19Save?.towerDefenseCheckpoint, null, 'v19 payloads must not import checkpoint data introduced in v20');
  const v20Save = localProgress.normalizePlayerProgress({
    schemaVersion: 20, lastCaseId: 'PC-014', completedCaseIds: [], bestScores: {}, completionCounts: {},
    towerDefenseCheckpoint: defenseCheckpoint,
  });
  assert.deepEqual(v20Save?.towerDefenseCheckpoint, defenseCheckpoint, 'v20 progress must preserve a validated unfinished defense checkpoint');
  assert.equal(v20Save?.bootEscapeCheckpoint, null, 'v20 payloads must not import startup checkpoints introduced in v21');
  assert.equal(v20Save?.freeLabCheckpoint, null, 'v20 payloads must not import free lab checkpoints introduced in v21');
  const cpuMission = missions.adventureMissions.find(({ world }) => world === 'cpu');
  const initialAdventureState = engine.createComputerState(61701, 'game-1080p');
  const versionedMissionReplay = {
    missionId: 'cpu', rulesVersion: rules.ADVENTURE_RULES_VERSION, contentVersion: 'campaign-1.3.0', missionSnapshot: cpuMission,
    score: 100, approach: 'full', initialState: initialAdventureState, commands: [], actions: [],
    finalTick: initialAdventureState.tick, finalFingerprint: engine.simulationFingerprint(initialAdventureState), createdAt: 1764700000125,
  };
  const historicalMissionReplay = {
    ...versionedMissionReplay,
    initialState: historicalSimulationState,
    commands: historicalSimulationCommands,
    finalTick: 80,
    finalFingerprint: engineV1.simulationFingerprint(historicalDirectReplay.state),
  };
  const normalizedHistoricalMissionReplay = missionReplay.normalizeWorldMissionReplays({ cpu: historicalMissionReplay }).cpu;
  assert.ok(normalizedHistoricalMissionReplay, 'historical v1 adventure replays must pass the normalizer');
  const historicalMissionEnvelope = replayEnvelope.createAdventureReplayEnvelope(historicalMissionReplay);
  const restoredHistoricalMissionEnvelope = replayEnvelope.normalizeReplayEnvelope(historicalMissionEnvelope);
  assert.equal(restoredHistoricalMissionEnvelope?.verificationMode, 'deterministic', 'known historical simulation rules must remain replayable');
  const restoredHistoricalMission = restoredHistoricalMissionEnvelope?.mode === 'adventure' ? restoredHistoricalMissionEnvelope.payload : null;
  assert.ok(restoredHistoricalMission, 'the shared library must restore historical v1 adventure payloads');
  assert.equal(engine.simulationFingerprint(engine.replaySimulationFrom(
    restoredHistoricalMission.initialState, restoredHistoricalMission.commands, restoredHistoricalMission.finalTick,
  ).state), historicalMissionReplay.finalFingerprint, 'watching a historical adventure must end on its original v1 fingerprint');
  const normalizedMissionReplays = missionReplay.normalizeWorldMissionReplays({ cpu: versionedMissionReplay });
  assert.equal(normalizedMissionReplays.cpu?.rulesVersion, rules.ADVENTURE_RULES_VERSION, 'versioned adventure replays must retain the exact rules version');
  assert.equal(normalizedMissionReplays.cpu?.contentVersion, 'campaign-1.3.0', 'adventure replay must retain the content version used for the run');
  assert.deepEqual(normalizedMissionReplays.cpu?.missionSnapshot, cpuMission, 'adventure replay must retain the complete mission configuration');
  assert.equal(missionReplay.getComparableGhostReplay(versionedMissionReplay, {
    missionId: 'cpu', contentVersion: 'campaign-1.3.0', missionSnapshot: cpuMission, initialState: initialAdventureState, ranked: false,
  }), versionedMissionReplay, 'a local best replay must be available as a ghost only on the exact same challenge state');
  const adventureEnvelope = replayEnvelope.createAdventureReplayEnvelope(versionedMissionReplay);
  assert.equal(adventureEnvelope?.verificationMode, 'deterministic', 'new adventure replays must be explicitly versioned');
  const legacyAdventureReplay = { ...versionedMissionReplay, rulesVersion: undefined };
  delete legacyAdventureReplay.rulesVersion;
  const legacyAdventureEnvelope = replayEnvelope.createAdventureReplayEnvelope(legacyAdventureReplay);
  assert.equal(legacyAdventureEnvelope?.verificationMode, 'legacy-display-only', 'unversioned legacy adventure replays must never be mislabeled as current-rule verified');
  assert.equal(missionReplay.getComparableGhostReplay(legacyAdventureReplay, {
    missionId: 'cpu', contentVersion: 'campaign-1.3.0', missionSnapshot: cpuMission, initialState: initialAdventureState, ranked: false,
  }), null, 'legacy rule-unversioned replays must not be compared as current ghosts');
  const unknownAdventureRules = { ...adventureEnvelope, rulesVersion: 'pc-world-adventure-0' };
  const unknownAdventureEnvelope = replayEnvelope.normalizeReplayEnvelope(unknownAdventureRules);
  assert.equal(unknownAdventureEnvelope?.verificationMode, 'unsupported-display-only', 'unknown historical rules must remain visible without being replayed under current logic');
  assert.deepEqual(unknownAdventureEnvelope?.payload, versionedMissionReplay, 'unknown historical rules must preserve the complete original payload');
  assert.equal(unknownAdventureRules.verificationMode, 'deterministic', 'normalization must not mutate the stored source envelope');
  assert.equal(replayEnvelope.normalizeReplayEnvelope({ ...adventureEnvelope, simulationRulesVersion: 'pc-world-sim-0' })?.verificationMode,
    'unsupported-display-only', 'known gameplay rules with an unknown simulation engine must not fall through to the current simulator');
  assert.equal(replayEnvelope.normalizeReplayEnvelope({ ...precisionEnvelope, simulationRulesVersion: 'pc-world-sim-0' })?.verificationMode,
    'unsupported-display-only', 'precision records must preserve an unknown embedded simulation engine');
  const unsupportedRuleFixtures = [
    { ...defenseEnvelope, rulesVersion: 'pc-world-defense-1' },
    { ...precisionEnvelope, rulesVersion: 'pc-world-precision-0' },
    { ...freeLabEnvelope, rulesVersion: 'pc-world-sim-0' },
  ].map((envelope) => replayEnvelope.normalizeReplayEnvelope(envelope));
  assert.ok(unsupportedRuleFixtures.every((envelope) => envelope?.verificationMode === 'unsupported-display-only'),
    'unknown defense, precision, and simulation engines must be retained as display-only data');
  const preservedUnknownLibrary = replayEnvelope.normalizeReplayLibrary({ adventure: unknownAdventureRules });
  assert.equal(preservedUnknownLibrary.adventure?.verificationMode, 'unsupported-display-only', 'local progress migration must not drop unsupported historical rules');
  const emptyReplayProgress = localProgress.createEmptyProgress('PC-014');
  const preservedUnknownProgress = localProgress.normalizePlayerProgress({
    ...emptyReplayProgress,
    replayLibrary: { ...emptyReplayProgress.replayLibrary, adventure: unknownAdventureRules },
  });
  assert.equal(preservedUnknownProgress?.replayLibrary.adventure?.verificationMode, 'unsupported-display-only', 'profile normalization must retain unsupported rule payloads across migrations');
  assert.equal(replayEnvelope.normalizeReplayEnvelope({ ...unknownAdventureRules, payload: { huge: '测'.repeat(250_000) } }), null,
    'opaque replay preservation must have a UTF-8 payload bound');
  const completeReplayLibrary = replayEnvelope.normalizeReplayLibrary({
    adventure: adventureEnvelope,
    'tower-defense': defenseEnvelope,
    'precision-arena': precisionEnvelope,
    'free-lab': freeLabEnvelope,
  });
  assert.deepEqual(Object.values(completeReplayLibrary).map((envelope) => envelope?.mode).filter(Boolean).sort(),
    ['adventure', 'free-lab', 'precision-arena', 'tower-defense'], 'the common library must validate every supported mode');
  const replayLibrarySave = localProgress.normalizePlayerProgress({
    schemaVersion: 26,
    lastCaseId: 'PC-014',
    completedCaseIds: [],
    bestScores: {},
    completionCounts: {},
    sharedComputer: initialAdventureState,
    towerDefenseBestScore: defense.score,
    towerDefenseBestReplay: defenseReplay,
    worldMissionReplays: { cpu: versionedMissionReplay },
    replayLibrary: completeReplayLibrary,
  });
  assert.deepEqual(replayLibrarySave?.replayLibrary, completeReplayLibrary, 'v26 local progress must preserve all four verified replay envelopes');
  assert.equal(missionReplay.getComparableGhostReplay(versionedMissionReplay, {
    missionId: 'cpu', contentVersion: 'campaign-1.3.0', missionSnapshot: cpuMission,
    initialState: engine.createComputerState(61702, 'game-1080p'), ranked: false,
  }), null, 'ghost replays must be hidden when the initial simulation state differs');
  assert.equal(missionReplay.getComparableGhostReplay(versionedMissionReplay, {
    missionId: 'cpu', contentVersion: 'campaign-1.3.0', missionSnapshot: cpuMission, initialState: initialAdventureState, ranked: true,
  }), null, 'personal-best ghosts must not enter server-ranked runs');
  const ghostReplayWithMoves = {
    ...versionedMissionReplay,
    actions: [
      { kind: 'move', atTick: initialAdventureState.tick + 2, x: 0.3, z: 0 },
      { kind: 'scan', atTick: initialAdventureState.tick + 3, component: 'cpu', reading: 'test fixture' },
      { kind: 'move', atTick: initialAdventureState.tick + 5, x: 0.3, z: -0.3 },
    ],
  };
  assert.deepEqual(missionReplay.replayDronePositionAtTick(ghostReplayWithMoves, initialAdventureState.tick + 4), [0.3, 0], 'ghost position must follow the best replay at the current simulation tick');
  assert.deepEqual(missionReplay.replayDroneMovePath(ghostReplayWithMoves), [[0, 0], [0.3, 0], [0.3, -0.3]], 'ghost trail must contain movement actions but ignore scans');
  assert.equal(missionReplay.normalizeWorldMissionReplays({
    cpu: { ...versionedMissionReplay, missionSnapshot: { ...cpuMission, variable: { name: '__proto__', value: 1 } } },
  }).cpu, undefined, 'malformed mission variables must be rejected without throwing');
  const legacyMissionReplay = { ...versionedMissionReplay };
  delete legacyMissionReplay.contentVersion;
  delete legacyMissionReplay.missionSnapshot;
  const normalizedLegacyMissionReplay = missionReplay.normalizeWorldMissionReplays({ cpu: legacyMissionReplay });
  assert.equal(normalizedLegacyMissionReplay.cpu?.contentVersion, undefined, 'legacy adventure replay without a mission snapshot must remain readable');
  assert.equal(missionReplay.getComparableGhostReplay(normalizedLegacyMissionReplay.cpu, {
    missionId: 'cpu', contentVersion: 'campaign-1.3.0', missionSnapshot: cpuMission, initialState: initialAdventureState, ranked: false,
  }), null, 'legacy replays without frozen mission rules must not be used as ghosts');
  const migratedMissionReplay = localProgress.normalizePlayerProgress({
    schemaVersion: 17, lastCaseId: 'PC-014', completedCaseIds: [], bestScores: {}, completionCounts: {},
    worldMissionReplays: { cpu: legacyMissionReplay },
  });
  assert.equal(migratedMissionReplay?.schemaVersion, 26, 'v17 progress must migrate to v26');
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
  assert.deepEqual(clinicRecordSave?.clinicCaseRecords, clinicRecordsForCases, 'all validated clinic histories must survive save normalization');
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

  console.log('verify:gameplay defense replay checked');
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
  assert.equal(bootEscape.bootEscapeScenarios.length, 3, 'the startup chamber must rotate across all three rescue routes');
  const rollbackScenario = bootEscape.bootEscapeScenarioForCompletion(2);
  assert.equal(rollbackScenario.id, 'rollback-relay', 'the third completion must unlock the rollback rescue route');
  assert.equal(rollbackScenario.steps.length, 6, 'the rollback rescue route must preserve six repair checkpoints');
  assert.deepEqual(rollbackScenario.steps.slice(3).map(({ id }) => id), [
    'os-update-recovery', 'signed-display-driver', 'restore-display-mode',
  ], 'the third route must cover update recovery, signed driver recovery, and supported display calibration');
  const makeRouteRun = (scenario, id, createdAt, hintsUsed = 0) => {
    const actions = [];
    for (const [index, step] of scenario.steps.entries()) {
      if (index < hintsUsed) actions.push({ stepId: step.id, kind: 'hint', optionId: null, correct: true });
      actions.push({ stepId: step.id, kind: 'answer', optionId: step.correctOptionId, correct: true });
    }
    return bootEscape.normalizeBootEscapeRun({
      id, rulesVersion: bootEscape.BOOT_ESCAPE_RULES_VERSION, scenarioId: scenario.id,
      score: bootEscape.calculateBootEscapeScore(0, hintsUsed), wrongAnswers: 0, hintsUsed, actions, createdAt,
    });
  };
  const rollbackRun = bootEscape.normalizeBootEscapeRun({
    id: 'boot-run-rollback',
    rulesVersion: bootEscape.BOOT_ESCAPE_RULES_VERSION,
    scenarioId: rollbackScenario.id,
    score: bootEscape.calculateBootEscapeScore(0, 0),
    wrongAnswers: 0,
    hintsUsed: 0,
    actions: rollbackScenario.steps.map((step) => ({
      stepId: step.id, kind: 'answer', optionId: step.correctOptionId, correct: true,
    })),
    createdAt: 1764700000001,
  });
  assert.ok(rollbackRun, 'the third rescue route must pass full ordered replay validation');
  const routeRuns = bootEscape.bootEscapeScenarios.map((route, index) => makeRouteRun(route, 'boot-route-best-' + index, index + 1));
  const repeatedRouteRuns = Array.from({ length: 18 }, (_, index) => makeRouteRun(bootScenario, 'boot-route-repeat-' + index, 100 + index, 1));
  const retainedRouteRuns = bootEscape.retainBootEscapeRuns([...routeRuns, ...repeatedRouteRuns]);
  assert.equal(retainedRouteRuns.length, bootEscape.MAX_BOOT_ESCAPE_RUNS, 'startup records must retain a bounded competitive history');
  assert.deepEqual(new Set(retainedRouteRuns.map(({ scenarioId }) => scenarioId)),
    new Set(bootEscape.bootEscapeScenarios.map(({ id }) => id)), 'route-best records must survive repeated play on a single route');
  assert.deepEqual(bootEscape.summarizeBootEscapeRoute(rollbackScenario.id, retainedRouteRuns),
    { recordCount: 1, bestScore: 100 }, 'the route board must show the preserved best score for each rescue route');
  const retainedRouteSave = localProgress.normalizePlayerProgress({
    ...localProgress.createEmptyProgress('PC-014'),
    bootEscapeRuns: [...routeRuns, ...repeatedRouteRuns],
  });
  assert.deepEqual(retainedRouteSave?.bootEscapeRuns, retainedRouteRuns,
    'per-route best records and the bounded recent run history must survive normal save hydration');
  assert.equal(bootEscape.normalizeBootEscapeRun({ ...bootRun, actions: [bootRun.actions[1], bootRun.actions[0], ...bootRun.actions.slice(2)] }), null, 'replay validator must reject actions after a stage has already passed');
  const bootCheckpointStart = engine.createComputerState(70501, 'game-1080p');
  const wrongBootOption = bootScenario.steps[0].options.find((option) => option.id !== bootScenario.steps[0].correctOptionId).id;
  const bootCheckpoint = bootEscape.createBootEscapeCheckpoint({
    scenario: bootScenario,
    sourceSeed: bootCheckpointStart.seed,
    sourceProfile: bootCheckpointStart.profile,
    sourceVariables: bootCheckpointStart.variables,
    runNumber: 1,
    actions: [
      { stepId: bootScenario.steps[0].id, kind: 'answer', optionId: wrongBootOption, correct: false },
      { stepId: bootScenario.steps[0].id, kind: 'hint', optionId: null, correct: true },
    ],
  });
  assert.ok(bootCheckpoint, 'an unfinished startup checkpoint must pass deterministic replay validation');
  const restoredBootCheckpoint = bootEscape.restoreBootEscapeCheckpoint(bootCheckpoint);
  assert.equal(restoredBootCheckpoint?.wrongAnswers, 1, 'startup resume must restore lifetime wrong-answer count');
  assert.equal(restoredBootCheckpoint?.checkpointMistakes, 1, 'startup resume must restore the current stage stability loss');
  assert.equal(restoredBootCheckpoint?.stepIndex, 0, 'startup resume must restore the same active checkpoint');
  assert.equal(restoredBootCheckpoint?.feedback?.kind, 'hint', 'startup resume must restore the last tactical feedback');
  assert.equal(bootEscape.normalizeBootEscapeCheckpoint({ ...bootCheckpoint, stateFingerprint: '0000000000000000' }), null, 'tampered startup checkpoint fingerprints must be rejected');
  const failedBootActions = [wrongBootOption, wrongBootOption, wrongBootOption].map((optionId) => ({
    stepId: bootScenario.steps[0].id, kind: 'answer', optionId, correct: false,
  }));
  const failedBootCheckpoint = bootEscape.createBootEscapeCheckpoint({
    scenario: bootScenario,
    sourceSeed: bootCheckpointStart.seed,
    sourceProfile: bootCheckpointStart.profile,
    sourceVariables: bootCheckpointStart.variables,
    runNumber: 1,
    actions: failedBootActions,
  });
  assert.equal(bootEscape.restoreBootEscapeCheckpoint(failedBootCheckpoint)?.checkpointFailed, true, 'a failed startup checkpoint must resume at its reset prompt');
  const retriedBootCheckpoint = bootEscape.createBootEscapeCheckpoint({
    scenario: bootScenario,
    sourceSeed: bootCheckpointStart.seed,
    sourceProfile: bootCheckpointStart.profile,
    sourceVariables: bootCheckpointStart.variables,
    runNumber: 1,
    actions: [...failedBootActions, { stepId: bootScenario.steps[0].id, kind: 'retry', optionId: null, correct: true }],
  });
  assert.equal(bootEscape.restoreBootEscapeCheckpoint(retriedBootCheckpoint)?.checkpointMistakes, 0, 'resetting a failed checkpoint must resume with fresh local integrity');
  const freeLabBase = engine.createComputerState(51029, 'game-1080p');
  const freeLabCommand = { type: 'degrade-component', component: 'cooling', amount: 45 };
  const resumedFreeLabComparison = freeLab.replayFreeLabExperiment(freeLabBase, [freeLabCommand], 3);
  const freeLabCheckpoint = freeLab.createFreeLabCheckpoint({
    computer: resumedFreeLabComparison.candidate,
    prediction: '散热',
    lockedPrediction: '散热',
    predictionResult: freeLab.predictFreeLabBottleneck(resumedFreeLabComparison.candidate),
    baseline: freeLabBase,
    experimentBase: freeLabBase,
    experimentCommands: [freeLabCommand],
    experimentSeconds: 3,
    faultComponent: 'cooling',
  });
  assert.ok(freeLabCheckpoint, 'a live A/B lab state must pass command replay and state fingerprint validation');
  const restoredFreeLab = freeLab.restoreFreeLabCheckpoint(freeLabCheckpoint);
  assert.equal(restoredFreeLab?.comparison?.candidateFingerprint, resumedFreeLabComparison.candidateFingerprint, 'A/B comparison must be reconstructed exactly after resume');
  assert.equal(restoredFreeLab?.lockedPrediction, '散热', 'a locked prediction must survive lab resume');
  assert.equal(freeLab.normalizeFreeLabCheckpoint({ ...freeLabCheckpoint, stateFingerprint: 'tampered' }), null, 'tampered lab state fingerprints must be rejected');
  assert.equal(freeLab.normalizeFreeLabCheckpoint({ ...freeLabCheckpoint, experimentCommands: [{ ...freeLabCommand, amount: 500 }] }), null, 'out-of-policy lab commands must be rejected during resume');
  const arenaChallenge = precision.createPrecisionChallenge('cooling-throttle', 10, 35014);
  const arenaAction = { atTick: arenaChallenge.initialState.tick, command: { type: 'repair-component', component: 'cooling' } };
  const arenaApplied = engine.applySimulationCommand(arenaChallenge.initialState, arenaAction.command);
  assert.ok(arenaApplied.accepted, 'a practice arena repair must be accepted by the virtual machine');
  const arenaCheckpoint = precision.createPrecisionArenaCheckpoint({
    challenge: arenaChallenge,
    actions: [arenaAction],
    prediction: '散热',
    predictionLocked: true,
    selectedPart: 'cooling',
    variable: { name: 'fan-curve', value: 90 },
    computer: arenaApplied.state,
  });
  assert.ok(arenaCheckpoint, 'an unfinished practice round must produce a replay-verified checkpoint');
  const restoredArena = precision.restorePrecisionArenaCheckpoint(arenaCheckpoint);
  assert.equal(engine.simulationFingerprint(restoredArena?.computer), engine.simulationFingerprint(arenaApplied.state), 'arena practice state must be reconstructed from its fixed-seed action log');
  assert.equal(restoredArena?.predictionLocked, true, 'a locked practice prediction must survive refresh');
  assert.equal(precision.normalizePrecisionArenaCheckpoint({ ...arenaCheckpoint, computerFingerprint: 'tampered' }), null, 'arena checkpoints with altered state fingerprints must be rejected');
  assert.equal(precision.normalizePrecisionArenaCheckpoint({ ...arenaCheckpoint, actions: [{ ...arenaAction, command: { type: 'repair-component', component: 'cooling', arbitrary: true } }] }), null, 'arena checkpoint commands must reject unknown fields');
  const v21Save = localProgress.normalizePlayerProgress({
    schemaVersion: 21, lastCaseId: 'PC-014', completedCaseIds: [], bestScores: {}, completionCounts: {},
    towerDefenseCheckpoint: defenseCheckpoint, bootEscapeCheckpoint: bootCheckpoint, freeLabCheckpoint,
  });
  assert.deepEqual(v21Save?.bootEscapeCheckpoint, bootCheckpoint, 'v21 progress must preserve a validated startup checkpoint');
  assert.deepEqual(v21Save?.freeLabCheckpoint, freeLabCheckpoint, 'v21 progress must preserve a validated free lab checkpoint');
  assert.equal(v21Save?.precisionArenaCheckpoint, null, 'v21 progress must not import arena checkpoints introduced in v22');
  const v22Save = localProgress.normalizePlayerProgress({
    schemaVersion: 22, lastCaseId: 'PC-014', completedCaseIds: [], bestScores: {}, completionCounts: {},
    precisionArenaCheckpoint: arenaCheckpoint,
  });
  assert.deepEqual(v22Save?.precisionArenaCheckpoint, arenaCheckpoint, 'v22 progress must preserve a replay-validated practice arena checkpoint');
  assert.equal(v22Save?.clinicCheckpoint, null, 'v22 progress must not import clinic checkpoints introduced in v23');
  const clinicCheckpoint = clinicCheckpointRules.createClinicCheckpoint({
    schemaVersion: 1,
    contentVersion: 'campaign-1.5.87',
    gameCase: campaign.campaignCases.find(({ id }) => id === 'PC-014'),
    phase: 'repair', selected: 'cooling', repaired: false, partRemoved: true, replacementPartId: '',
    wrongGuesses: 1, diagnosisSelection: [], notice: '散热器已拆下，检查风道后再装回。',
    maintenanceActionId: '',
  });
  assert.ok(clinicCheckpoint, 'an active clinic repair must produce a schema-validated checkpoint');
  assert.deepEqual(clinicCheckpointRules.normalizeClinicCheckpoint(clinicCheckpoint), clinicCheckpoint, 'clinic checkpoint must round-trip its pinned case and repair state');
  assert.equal(clinicCheckpoint.contentVersion, 'campaign-1.5.87', 'clinic checkpoint must preserve its pinned published case version');
  assert.equal(clinicCheckpointRules.normalizeClinicCheckpoint({ ...clinicCheckpoint, partRemoved: true, phase: 'retest', repaired: true }), null, 'clinic checkpoints must reject impossible repair-stage combinations');
  assert.equal(clinicCheckpointRules.normalizeClinicCheckpoint({ ...clinicCheckpoint, gameCase: { ...clinicCheckpoint.gameCase, rootCause: 'storage' } }), null, 'clinic checkpoints must reject malformed content snapshots');
  const driverCheckpoint = clinicCheckpointRules.createClinicCheckpoint({
    schemaVersion: 1, gameCase: campaign.campaignCases.find(({ id }) => id === 'PC-106'),
    phase: 'repair', selected: 'driver', repaired: false, partRemoved: false, replacementPartId: '',
    wrongGuesses: 1, diagnosisSelection: [], maintenanceActionId: 'reinstall-preview-driver',
    notice: '同一预览版未解决故障。',
  });
  assert.equal(driverCheckpoint?.maintenanceActionId, 'reinstall-preview-driver', 'software maintenance choice must persist in its case checkpoint');
  assert.deepEqual(clinicCheckpointRules.normalizeClinicCheckpoint(driverCheckpoint)?.maintenanceActionId, 'reinstall-preview-driver', 'software maintenance choice must restore after reload');
  const bmsCheckpoint = clinicCheckpointRules.createClinicCheckpoint({
    schemaVersion: 1, gameCase: campaign.campaignCases.find(({ id }) => id === 'PC-130'),
    phase: 'repair', selected: 'batteryManagement', repaired: false, partRemoved: true, replacementPartId: 'bms-gaming-6s-calibrated',
    wrongGuesses: 1, diagnosisSelection: [], maintenanceActionId: '', completedPreRepairCheckIds: ['bms-pack-isolation'],
    notice: '电池包已断开，正在检查采样线。',
  });
  assert.ok(bmsCheckpoint, 'PC-130 repair checkpoint must retain an in-progress safety check');
  const bmsRetestWithoutSafety = clinicCheckpointRules.normalizeClinicCheckpoint({
    ...bmsCheckpoint, phase: 'retest', repaired: true, partRemoved: false,
  });
  assert.equal(bmsRetestWithoutSafety, null, 'PC-130 must not restore a retest checkpoint before both battery safety checks');
  const bmsRetestSafe = clinicCheckpointRules.normalizeClinicCheckpoint({
    ...bmsCheckpoint, phase: 'retest', repaired: true, partRemoved: false,
    completedPreRepairCheckIds: ['bms-pack-isolation', 'bms-cell-inspection'],
  });
  assert.ok(bmsRetestSafe, 'PC-130 may resume the fixed-load retest after both safety checks');
  const pc157Checkpoint = clinicCheckpointRules.createClinicCheckpoint({
    schemaVersion: 1, gameCase: campaign.campaignCases.find(({ id }) => id === 'PC-157'),
    phase: 'repair', selected: 'storage', repaired: false, partRemoved: true, replacementPartId: 'storage-nvme-1tb',
    wrongGuesses: 0, diagnosisSelection: [], maintenanceActionId: '', completedPreRepairCheckIds: [],
    notice: '先把素材复制到安全暂存区。',
  });
  assert.ok(pc157Checkpoint, 'PC-157 repair checkpoint must persist before the safety step is complete');
  assert.deepEqual(clinicCheckpointRules.normalizeClinicCheckpoint(pc157Checkpoint), pc157Checkpoint, 'PC-157 safety checklist state must round-trip before repair');
  const pc157RetestWithoutBackup = clinicCheckpointRules.normalizeClinicCheckpoint({
    ...pc157Checkpoint, phase: 'retest', repaired: true, partRemoved: false,
  });
  assert.equal(pc157RetestWithoutBackup, null, 'PC-157 checkpoints must not enter retest before backup verification');
  const pc157RetestWithWrongPart = clinicCheckpointRules.normalizeClinicCheckpoint({
    ...pc157Checkpoint, phase: 'retest', repaired: true, partRemoved: false, replacementPartId: 'storage-sata-1tb',
    completedPreRepairCheckIds: ['verify-media-backup'],
  });
  assert.equal(pc157RetestWithWrongPart, null, 'PC-157 checkpoints must reject a retest with an incompatible replacement even after backup verification');
  const pc157RetestWithoutReplacement = clinicCheckpointRules.normalizeClinicCheckpoint({
    ...pc157Checkpoint, phase: 'retest', repaired: true, partRemoved: false, replacementPartId: '',
    completedPreRepairCheckIds: ['verify-media-backup'],
  });
  assert.equal(pc157RetestWithoutReplacement, null, 'PC-157 checkpoints must reject a retest without an installed compatible replacement');
  const pc157RetestAfterBackup = clinicCheckpointRules.normalizeClinicCheckpoint({
    ...pc157Checkpoint, phase: 'retest', repaired: true, partRemoved: false,
    completedPreRepairCheckIds: ['verify-media-backup'],
  });
  assert.ok(pc157RetestAfterBackup, 'PC-157 checkpoint must enter retest after the backup checklist is completed');
  assert.equal(clinicCheckpointRules.normalizeClinicCheckpoint({
    ...pc157RetestAfterBackup, completedPreRepairCheckIds: ['erase-before-backup'],
  }), null, 'PC-157 checkpoints must reject unknown safety-check IDs');
  const pc157CheckpointSave = localProgress.normalizePlayerProgress({
    schemaVersion: 25, lastCaseId: 'PC-157', completedCaseIds: [], bestScores: {}, completionCounts: {},
    sharedComputer: engine.createComputerState(157157, 'creator-4k'),
    clinicCheckpoint: pc157RetestAfterBackup,
  });
  assert.deepEqual(pc157CheckpointSave?.clinicCheckpoint, pc157RetestAfterBackup, 'PC-157 backup confirmation must survive a save and reload');
  const v23Save = localProgress.normalizePlayerProgress({
    schemaVersion: 23, lastCaseId: 'PC-014', completedCaseIds: [], bestScores: {}, completionCounts: {},
    precisionArenaCheckpoint: arenaCheckpoint, clinicCheckpoint,
  });
  assert.deepEqual(v23Save?.precisionArenaCheckpoint, arenaCheckpoint, 'v23 progress must keep prior arena practice checkpoints');
  assert.deepEqual(v23Save?.clinicCheckpoint, clinicCheckpoint, 'v23 progress must preserve a validated unfinished clinic case');
  const adventureMissionBase = engine.createComputerState(70401, 'game-1080p');
  const adventureMissionSnapshot = missions.adventureMissions.find(({ world }) => world === 'cpu');
  const adventureMissionBaseline = rules.startAdventureMission(adventureMissionBase, adventureMissionSnapshot);
  const adventureAfterScan = engine.applySimulationCommand(engine.advanceSimulation(adventureMissionBaseline, 10), { type: 'inspect', component: 'cpu' }).state;
  const adventureCurrentState = engine.advanceSimulation(adventureAfterScan, 10);
  const adventureCheckpoint = adventureCheckpointRules.createAdventureCheckpoint({
    missionId: 'cpu', contentVersion: 'campaign-1.5.2', missionSnapshot: adventureMissionSnapshot,
    missionBase: adventureMissionBase, computer: adventureCurrentState,
    commands: [{ atTick: adventureAfterScan.tick, command: { type: 'inspect', component: 'cpu' } }],
    actions: [
      { kind: 'scan', atTick: adventureAfterScan.tick, component: 'cpu', reading: rules.readMissionScan('cpu', adventureAfterScan) },
      { kind: 'lock', atTick: adventureAfterScan.tick, target: 'GPU' },
      { kind: 'observation', atTick: adventureCurrentState.tick, cause: 'CPU', correct: false },
    ],
    prediction: 'GPU', predictionLocked: false, predictionResult: 'CPU', repairApproach: 'full', scanTarget: 'gpu',
    scanReceipts: [{ component: 'cpu', health: adventureAfterScan.components.cpu.health, tick: adventureAfterScan.tick, reading: rules.readMissionScan('cpu', adventureAfterScan) }],
    dronePosition: [0, 0], observationCount: 1, wrongPredictionCount: 1, missionFailed: false, failureIntel: null, repairAttempted: false,
  });
  assert.ok(adventureCheckpoint, 'an unfinished campaign mission must produce a replay-validated checkpoint');
  const restoredAdventure = adventureCheckpointRules.restoreAdventureCheckpoint(adventureCheckpoint);
  assert.ok(restoredAdventure, 'campaign checkpoint must restore from its pinned mission and whitelisted commands');
  assert.equal(engine.simulationFingerprint(restoredAdventure.computer), engine.simulationFingerprint(adventureCurrentState), 'campaign checkpoint replay must reproduce the current simulation fingerprint');
  assert.equal(adventureCheckpointRules.restoreAdventureCheckpoint({ ...adventureCheckpoint, computerFingerprint: 'tampered-fingerprint' }), null, 'campaign checkpoint replay must reject a changed fingerprint');
  assert.equal(adventureCheckpointRules.restoreAdventureCheckpoint({ ...adventureCheckpoint, missionSnapshot: { ...adventureMissionSnapshot, variable: { name: '__proto__', value: 1 } } }), null, 'campaign checkpoint must reject malformed content snapshots');
  const v23AdventureSave = localProgress.normalizePlayerProgress({ schemaVersion: 23, lastCaseId: 'PC-014', completedCaseIds: [], bestScores: {}, completionCounts: {}, adventureCheckpoint });
  assert.equal(v23AdventureSave?.adventureCheckpoint, null, 'v23 payloads must not import adventure checkpoints introduced in v24');
  const v24AdventureSave = localProgress.normalizePlayerProgress({ schemaVersion: 24, lastCaseId: 'PC-014', completedCaseIds: [], bestScores: {}, completionCounts: {}, adventureCheckpoint });
  assert.deepEqual(v24AdventureSave?.adventureCheckpoint, adventureCheckpoint, 'v24 progress must preserve the validated active campaign mission');
  assert.equal(engine.simulationFingerprint(v24AdventureSave?.sharedComputer), engine.simulationFingerprint(restoredAdventure.computer), 'v24 migration must initialize the shared computer from a valid active campaign checkpoint');
  assert.equal(localProgress.normalizePlayerProgress({ schemaVersion: 25, lastCaseId: 'PC-014', completedCaseIds: [], bestScores: {}, completionCounts: {}, sharedComputer: null }), null, 'v25 saves must reject a malformed authoritative shared computer');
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
  const currentSharedComputer = engine.createComputerState(51029, 'game-1080p');
  for (let schemaVersion = 1; schemaVersion <= 26; schemaVersion += 1) {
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
      ...(schemaVersion >= 20 ? { towerDefenseCheckpoint: defenseCheckpoint } : {}),
      ...(schemaVersion >= 21 ? { bootEscapeCheckpoint: bootCheckpoint } : {}),
      ...(schemaVersion >= 21 ? { freeLabCheckpoint } : {}),
      ...(schemaVersion >= 22 ? { precisionArenaCheckpoint: arenaCheckpoint } : {}),
      ...(schemaVersion >= 23 ? { clinicCheckpoint } : {}),
      ...(schemaVersion >= 24 ? { adventureCheckpoint } : {}),
      ...(schemaVersion >= 25 ? { sharedComputer: currentSharedComputer } : {}),
      ...(schemaVersion >= 26 ? { replayLibrary: { adventure: null, 'tower-defense': defenseEnvelope, 'precision-arena': null, 'free-lab': null } } : {}),
      bootEscapeBestScore: 70,
      bootEscapeCompletions: 1,
      worldMissionReplays: { cpu: legacyMissionReplay },
      bootEscapeRuns: [bootRun],
      clinicCaseRecords: [clinicRecord],
    });
    assert.ok(migrated, 'v' + schemaVersion + ' progress must be accepted by the migration path');
    assert.equal(migrated.schemaVersion, 26, 'v' + schemaVersion + ' progress must normalize to current schema v26');
    assert.ok(missionReplay.isComputerSnapshot(migrated.sharedComputer), 'v' + schemaVersion + ' progress must normalize to a validated shared computer');
    assert.equal(Boolean(migrated.replayLibrary.adventure), schemaVersion >= 12, 'v' + schemaVersion + ' progress must migrate adventure replays only after that save field existed');
    if (schemaVersion === 26) assert.equal(migrated.replayLibrary['tower-defense']?.finalFingerprint, defenseEnvelope.finalFingerprint, 'v26 must persist validated tower defense envelopes');
    if (schemaVersion >= 25) assert.deepEqual(migrated.sharedComputer, currentSharedComputer, 'v25+ shared computer must round-trip unchanged');
    assert.deepEqual(migrated.completedCaseIds, ['PC-014'], 'v' + schemaVersion + ' must retain completed cases');
    assert.deepEqual(migrated.bestScores, { 'PC-014': 92 }, 'v' + schemaVersion + ' must retain case scores');
    assert.deepEqual(migrated.completionCounts, { 'PC-014': 2 }, 'v' + schemaVersion + ' must retain completion counts');
    assert.equal(migrated.tutorialCompleted, schemaVersion >= 2, 'tutorial completion must respect its introduction version');
    assert.equal(migrated.builderCompleted, schemaVersion >= 3, 'builder completion must respect its introduction version');
    assert.deepEqual(migrated.completedLessonIds, schemaVersion >= 4 ? ['lesson-core'] : [], 'lesson progress must respect its introduction version');
    assert.deepEqual(migrated.builderCompletedChallengeIds, schemaVersion >= 3 ? ['BUILD-1080P-001'] : [], 'legacy builder completion must migrate to the base challenge');
    assert.deepEqual(migrated.completedWorldMissionIds, schemaVersion >= 9 ? ['cpu'] : [], 'adventure progress must respect its introduction version');
    assert.equal(migrated.towerDefenseBestScore, schemaVersion >= 10 ? 75 : 0, 'defense results must respect their introduction version');
    assert.deepEqual(migrated.towerDefenseCheckpoint, schemaVersion >= 20 ? defenseCheckpoint : null, 'unfinished defense state must respect its v20 introduction version');
    assert.deepEqual(migrated.bootEscapeCheckpoint, schemaVersion >= 21 ? bootCheckpoint : null, 'startup checkpoints must respect their v21 introduction version');
    assert.deepEqual(migrated.freeLabCheckpoint, schemaVersion >= 21 ? freeLabCheckpoint : null, 'free lab checkpoints must respect their v21 introduction version');
    assert.deepEqual(migrated.precisionArenaCheckpoint, schemaVersion >= 22 ? arenaCheckpoint : null, 'arena practice checkpoints must respect their v22 introduction version');
    assert.deepEqual(migrated.clinicCheckpoint, schemaVersion >= 23 ? clinicCheckpoint : null, 'clinic checkpoints must respect their v23 introduction version');
    assert.deepEqual(migrated.adventureCheckpoint, schemaVersion >= 24 ? adventureCheckpoint : null, 'adventure checkpoints must respect their v24 introduction version');
    assert.equal(migrated.bootEscapeBestScore, schemaVersion >= 11 ? 70 : 0, 'startup results must respect their introduction version');
    assert.equal(Boolean(migrated.worldMissionReplays.cpu), schemaVersion >= 12, 'adventure replays must respect their introduction version');
    assert.deepEqual(migrated.bootEscapeRuns, schemaVersion >= 15 ? [bootRun] : [], 'startup replays must respect their introduction version');
    assert.deepEqual(migrated.clinicCaseRecords, schemaVersion >= 16 ? [clinicRecord] : [], 'clinic records must respect their introduction version');
    migratedSchemaVersions.push(schemaVersion);
  }


  const version = 'campaign-1.5.60';
  const contentFolder = new URL('../content/' + version + '/', import.meta.url);
  const bootManifest = JSON.parse(await readFile(new URL('manifest.json', contentFolder), 'utf8'));
  bootManifest.simulationVersion = engine.SIMULATION_RULES_VERSION;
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
  assert.equal(hardware.buildChallenges.length, 13, 'the builder must include laptop power, cooling, cabling, SFF, SSD thermal, display-signal, VRM, PCIe, dual-drive topology, and network-uplink challenges');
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
  assert.equal(hardware.getHardwarePart('gpu', 'gpu-rtx-3050', 2).lengthMm, 212, 'catalog V2 replay data must remain stable after the V3 laptop catalog is added');
  assert.equal(hardware.getHardwarePart('gpu', 'gpu-rtx-4060').lengthMm, 199, 'current RTX 4060 length must match the selected MSI board');
  assert.equal(hardware.getHardwarePart('gpu', 'gpu-rx-7600').lengthMm, 204, 'current RX 7600 length must match AMD reference specs');
  assert.equal(hardware.graduationChallenge.scoreModelVersion, 2, 'new creator challenge must identify its scoring rules version');
  const laptopChallenge = hardware.buildChallenges.find(({ id }) => id === 'BUILD-LAPTOP-001');
  assert.ok(laptopChallenge?.deviceFormFactor === 'laptop', 'the mobile laptop repair challenge must be published in the build catalog');
  const laptopSelection = {
    ...hardware.defaultBuildSelection,
    laptopPlatform: 'laptop-gaming-16',
    laptopMemory: 'laptop-memory-ddr5-16',
    storage: 'storage-nvme-1tb',
    battery: 'battery-gaming-80-new',
    adapter: 'adapter-gaming-180',
    operatingSystem: 'os-training-64',
  };
  const laptopBuild = builderRules.evaluateBuild(laptopSelection, laptopChallenge);
  assert.equal(laptopBuild.passed, true, 'the complete gaming laptop configuration should pass the field-operation challenge: ' + JSON.stringify(laptopBuild.issues));
  assert.equal(laptopBuild.batteryRuntimeMinutes, 70, 'battery runtime must use usable Wh and the mobile workload estimate');
  assert.equal(laptopBuild.adapterHeadroomW, 20, 'adapter headroom must compare adapter output with the full-load system estimate');
  assert.ok(builderRules.evaluateBuild({ ...laptopSelection, battery: 'battery-office-56' }, laptopChallenge).issues.some(({ id }) => id === 'battery-family'), 'a battery from a different voltage family must be rejected');
  assert.ok(builderRules.evaluateBuild({ ...laptopSelection, battery: 'battery-gaming-80-worn' }, laptopChallenge).issues.some(({ id }) => id === 'battery-discharge'), 'an aged battery with inadequate discharge capability must be rejected');
  assert.ok(builderRules.evaluateBuild({ ...laptopSelection, adapter: 'adapter-usbc-100' }, laptopChallenge).issues.some(({ id }) => id === 'adapter-connector'), 'a protocol/connector mismatch must be rejected');
  assert.ok(builderRules.evaluateBuild({ ...laptopSelection, laptopMemory: 'laptop-memory-lpddr5-16' }, laptopChallenge).issues.some(({ id }) => id === 'laptop-memory-form'), 'soldered LPDDR must not be treated as interchangeable with SO-DIMM');
  assert.deepEqual(Object.keys(hardware.selectBuildParts(laptopChallenge, laptopSelection)), hardware.laptopBuildCategories.map(({ id }) => id), 'laptop replays must contain only device-form-factor relevant components');
  const powerChallenge = hardware.buildChallenges.find(({ id }) => id === 'BUILD-POWER-001');
  assert.ok(powerChallenge?.requiredComponentCategories?.includes('powerCabling'), 'the PSU cable challenge must explicitly require a cable harness');
  const powerCableSelection = hardware.getDefaultBuildSelection('BUILD-POWER-001');
  const completePowerCableBuild = builderRules.evaluateBuild(powerCableSelection, powerChallenge);
  assert.equal(completePowerCableBuild.passed, true, 'the correctly wired high-load desktop must pass the power-cabling challenge: ' + JSON.stringify(completePowerCableBuild.issues));
  assert.equal(completePowerCableBuild.powerCableIntegrityPercent, 100, 'power-cable contact integrity must appear in the result');
  assert.ok(completePowerCableBuild.insights.some(({ id }) => id === 'power-cabling-roles-verified'), 'a successful cable challenge must reinforce the distinct role of each power lead');
  assert.ok(builderRules.evaluateBuild({ ...powerCableSelection, powerCabling: 'power-cables-cross-family' }, powerChallenge).issues.some(({ id }) => id === 'power-cable-family'), 'modular PSU cable families must not be cross-mixed');
  assert.ok(builderRules.evaluateBuild({ ...powerCableSelection, powerCabling: 'power-cables-eps-pcie-mixup' }, powerChallenge).issues.some(({ id }) => id === 'power-cpu-eps'), 'CPU/EPS and GPU PCIe cables must not be treated as interchangeable');
  assert.ok(builderRules.evaluateBuild({ ...powerCableSelection, powerCabling: 'power-cables-missing-24pin' }, powerChallenge).issues.some(({ id }) => id === 'power-atx-24pin'), 'the motherboard ATX 24-pin lead must be required');
  assert.ok(builderRules.evaluateBuild({ ...powerCableSelection, powerCabling: 'power-cables-missing-gpu' }, powerChallenge).issues.some(({ id }) => id === 'power-gpu-cable'), 'the GPU auxiliary power lead must be required');
  assert.ok(builderRules.evaluateBuild({ ...powerCableSelection, powerCabling: 'power-cables-loose-contact' }, powerChallenge).issues.some(({ id }) => id === 'power-cable-contact'), 'worn power cable contacts must fail the integrity floor');
  assert.ok(builderRules.evaluateBuild(powerCableSelection, powerChallenge, 4).issues.some(({ id }) => id === 'missing-powerCabling'), 'a V4 replay must not silently use the V5 power-cabling catalog');
  assert.deepEqual(Object.keys(hardware.selectBuildParts(powerChallenge, powerCableSelection)).at(-1), 'powerCabling', 'ranked power-build replay data must include the cable harness selection');
  const sffChallenge = hardware.buildChallenges.find(({ id }) => id === 'BUILD-SFF-001');
  assert.equal(sffChallenge?.maximumCaseVolumeLiters, 12, 'the SFF mission must enforce its compact enclosure target');
  const sffSelection = hardware.getDefaultBuildSelection('BUILD-SFF-001');
  const sffBuild = builderRules.evaluateBuild(sffSelection, sffChallenge);
  assert.equal(sffBuild.passed, true, 'the reference Mini-ITX / SFX build should pass all compact-build constraints: ' + JSON.stringify(sffBuild.issues));
  assert.ok(builderRules.evaluateBuild({ ...sffSelection, motherboard: 'board-b650m-d5' }, sffChallenge).issues.some(({ id }) => id === 'case-board-size'), 'a mATX board must not fit the Mini-ITX-only case');
  assert.ok(builderRules.evaluateBuild({ ...sffSelection, psu: 'psu-650' }, sffChallenge).issues.some(({ id }) => id === 'case-psu-size'), 'an ATX power supply must not fit the SFX-only enclosure');
  assert.ok(builderRules.evaluateBuild({ ...sffSelection, gpu: 'gpu-virtual-12gb' }, sffChallenge).issues.some(({ id }) => id === 'gpu-clearance'), 'a long GPU must fail the compact case length limit');
  assert.ok(builderRules.evaluateBuild({ ...sffSelection, cooler: 'cooler-tower' }, sffChallenge).issues.some(({ id }) => id === 'cooler-clearance'), 'a tower cooler must fail the compact height limit');
  assert.ok(builderRules.evaluateBuild({ ...sffSelection, case: 'case-mid-tower' }, sffChallenge).issues.some(({ id }) => id === 'case-volume-target'), 'a mid tower must fail the 12 L mission limit');
  assert.ok(!builderRules.evaluateBuild(sffSelection, sffChallenge, 5).passed, 'V5 replays must not be able to see or use V6 SFF parts');
  const ssdThermalChallenge = hardware.buildChallenges.find(({ id }) => id === 'BUILD-SSD-001');
  const ssdThermalSelection = hardware.getDefaultBuildSelection('BUILD-SSD-001');
  const ssdThermalBuild = builderRules.evaluateBuild(ssdThermalSelection, ssdThermalChallenge);
  assert.equal(ssdThermalBuild.passed, true, 'the correctly fitted NVMe heatsink must pass the sustained-read challenge: ' + JSON.stringify(ssdThermalBuild.issues));
  assert.equal(ssdThermalBuild.storageHeatsinkEfficiencyPercent, 90, 'SSD thermal evaluation must retain the selected heat-transfer efficiency');
  assert.ok(ssdThermalBuild.storageControllerTemperatureC < 85 && ssdThermalBuild.storageThermalThrottlePercent < 20, 'the correctly fitted M.2 heatsink must keep the model below severe throttling');
  assert.ok(ssdThermalBuild.storageThermallyLimitedReadMbps >= ssdThermalChallenge.minStorageReadMb, 'the thermally limited sustained-read speed must satisfy the mission');
  const misalignedSsdCooling = builderRules.evaluateBuild({ ...ssdThermalSelection, ssdCooling: 'ssd-cooling-misaligned-pad' }, ssdThermalChallenge);
  assert.ok(misalignedSsdCooling.issues.some(({ id }) => id === 'ssd-heatsink-target'), 'misaligned thermal pads must fail the heatsink contact target');
  assert.ok(misalignedSsdCooling.issues.some(({ id }) => id === 'ssd-sustained-speed-target'), 'storage throughput after thermal throttling must affect the build pass result');
  const copperSsdCooling = builderRules.evaluateBuild({ ...ssdThermalSelection, ssdCooling: 'ssd-cooling-copper-spreader' }, ssdThermalChallenge);
  assert.equal(copperSsdCooling.passed, true, 'a correctly installed higher-capacity cooler remains a valid solution');
  assert.ok(copperSsdCooling.score > ssdThermalBuild.score, 'a cooler with more thermal headroom must improve the challenge score');
  assert.equal(hardware.getBuildHardwarePart('ssdCooling', 'ssd-cooling-board-heatsink', 6), undefined, 'V6 catalog snapshots must not see V7 SSD cooling parts');
  assert.ok(builderRules.evaluateBuild(ssdThermalSelection, ssdThermalChallenge, 6).issues.some(({ id }) => id === 'missing-ssdCooling'), 'V6 replay must not silently use the V7 M.2 cooling selection');
  assert.equal(Object.keys(hardware.selectBuildParts(ssdThermalChallenge, ssdThermalSelection)).at(-1), 'ssdCooling', 'ranked SSD thermal replay must include the heatsink selection');
  const displayChallenge = hardware.buildChallenges.find(({ id }) => id === 'BUILD-DISPLAY-001');
  const displaySelection = hardware.getDefaultBuildSelection('BUILD-DISPLAY-001');
  const baseDisplayBuild = builderRules.evaluateBuild(displaySelection, displayChallenge);
  assert.ok(baseDisplayBuild.issues.some(({ id }) => id === 'display-resolution-target'), 'the 1080p starter monitor must fail the 1440p output target');
  assert.ok(baseDisplayBuild.issues.some(({ id }) => id === 'display-refresh-target'), 'the 60 Hz starter monitor must fail the high-refresh target');
  assert.ok(baseDisplayBuild.issues.some(({ id }) => id === 'display-cable-bandwidth'), 'the base video cable must fail the target output mode');
  const hdmiDisplaySelection = { ...displaySelection, monitor: 'monitor-arena-qhd-144', videoCable: 'video-cable-hdmi-arena' };
  const hdmiDisplayBuild = builderRules.evaluateBuild(hdmiDisplaySelection, displayChallenge);
  assert.equal(hdmiDisplayBuild.passed, true, 'a QHD 144 Hz panel and a matching HDMI teaching profile should pass');
  assert.deepEqual([hdmiDisplayBuild.displayWidthPx, hdmiDisplayBuild.displayHeightPx, hdmiDisplayBuild.displayRefreshHz], [2560, 1440, 144], 'the output report must show the mode supported by both panel and link');
  assert.ok(hdmiDisplayBuild.insights.some(({ id }) => id === 'display-render-refresh-distinction'), 'the cleared signal chain must explain rendering versus refresh');
  const displayPortSelection = { ...displaySelection, monitor: 'monitor-arena-qhd-165', videoCable: 'video-cable-displayport-arena' };
  const displayPortBuild = builderRules.evaluateBuild(displayPortSelection, displayChallenge);
  assert.equal(displayPortBuild.passed, true, 'a QHD 165 Hz panel and matching DisplayPort teaching profile should pass');
  assert.equal(displayPortBuild.score, hdmiDisplayBuild.score, 'display mode differences must not alter the established hardware score formula');
  assert.ok(builderRules.evaluateBuild({ ...displaySelection, monitor: 'monitor-arena-qhd-165', videoCable: 'video-cable-hdmi-arena' }, displayChallenge).issues.some(({ id }) => id === 'display-connector'), 'an HDMI cable must not fit a DisplayPort-only monitor input');
  assert.ok(builderRules.evaluateBuild({ ...displaySelection, monitor: 'monitor-arena-qhd-144', videoCable: 'video-cable-hdmi-basic' }, displayChallenge).issues.some(({ id }) => id === 'display-cable-bandwidth'), 'a high-refresh panel cannot exceed the selected cable teaching profile');
  assert.equal(hardware.getBuildHardwarePart('monitor', 'monitor-arena-qhd-144', 7), undefined, 'V7 catalog snapshots must not see V8 display parts');
  assert.ok(builderRules.evaluateBuild(displayPortSelection, displayChallenge, 7).issues.some(({ id }) => id === 'missing-monitor'), 'V7 replays must not silently use the V8 monitor catalog');
  assert.equal(Object.keys(hardware.selectBuildParts(displayChallenge, displayPortSelection)).at(-1), 'videoCable', 'ranked display replay must preserve the selected video cable');
  const vrmChallenge = hardware.buildChallenges.find(({ id }) => id === 'BUILD-VRM-001');
  const vrmWeakSelection = hardware.getDefaultBuildSelection('BUILD-VRM-001');
  const vrmWeakBuild = builderRules.evaluateBuild(vrmWeakSelection, vrmChallenge);
  assert.equal(vrmWeakBuild.passed, false, 'the entry motherboard must fail an 85% sustained CPU load');
  assert.ok(vrmWeakBuild.issues.some(({ id }) => id === 'vrm-cooling-target') && vrmWeakBuild.issues.some(({ id }) => id === 'vrm-cpu-sustained-target'), 'VRM heat and CPU sustained-performance consequences must both be explained');
  assert.ok(vrmWeakBuild.motherboardVrmTemperatureC > 105 && vrmWeakBuild.motherboardVrmPowerLimitPercent > 0 && vrmWeakBuild.effectiveCpuTier < vrmChallenge.minCpuTier, 'the weak VRM model must produce a reproducible CPU power limit');
  const vrmHeatsinkSelection = { ...vrmWeakSelection, motherboard: 'board-training-b650m-vrm-heatsink' };
  const vrmAtxSelection = { ...vrmWeakSelection, motherboard: 'board-training-x870-vrm-atx' };
  const vrmHeatsinkBuild = builderRules.evaluateBuild(vrmHeatsinkSelection, vrmChallenge);
  const vrmAtxBuild = builderRules.evaluateBuild(vrmAtxSelection, vrmChallenge);
  assert.equal(vrmHeatsinkBuild.passed, true, 'the virtual B650M VRM heatsink profile must complete the sustained-load mission');
  assert.equal(vrmAtxBuild.passed, true, 'the virtual ATX VRM profile must provide a second valid solution');
  assert.equal(vrmHeatsinkBuild.motherboardVrmPowerLimitPercent, 0, 'a sufficient teaching VRM profile must not limit CPU power');
  assert.ok(vrmAtxBuild.score >= vrmHeatsinkBuild.score, 'extra VRM thermal headroom must not reduce the challenge result');
  assert.equal(hardware.getHardwarePart('motherboard', 'board-training-b650m-vrm-heatsink', 8), undefined, 'the V8 catalog replay must not accept V9 training boards');
  assert.equal(hardware.CURRENT_HARDWARE_CATALOG_VERSION, 12, 'the current hardware rules must pin catalog V12');
  const vrmSavedProgress = localProgress.normalizePlayerProgress({
    schemaVersion: 26, sharedComputer: currentSharedComputer, lastCaseId: 'PC-014', completedCaseIds: [], bestScores: {}, completionCounts: {},
    builderCompletedChallengeIds: ['BUILD-VRM-001'],
    builderResults: { 'BUILD-VRM-001': { ...vrmHeatsinkBuild, selection: vrmHeatsinkSelection, challengeSnapshot: vrmChallenge, contentVersion: 'campaign-1.5.93-hw9', hardwareCatalogVersion: 9 } },
  });
  assert.equal(vrmSavedProgress?.builderResults['BUILD-VRM-001']?.motherboardVrmTemperatureC, vrmHeatsinkBuild.motherboardVrmTemperatureC, 'V9 local saves must restore VRM teaching telemetry from the frozen challenge snapshot');
  assert.equal(vrmSavedProgress?.builderResults['BUILD-VRM-001']?.hardwareCatalogVersion, 9, 'V9 saves must retain their exact hardware catalog revision');
  assert.ok(publicReplayFormat.publicBuildReplayMetrics({ evaluation: vrmHeatsinkBuild }).some(({ label }) => label === '主板 VRM 教学温度'), 'public build replays must expose the VRM causal telemetry');
  const pcieChallenge = hardware.buildChallenges.find(({ id }) => id === 'BUILD-PCIE-001');
  const pcieSharedSelection = hardware.getDefaultBuildSelection('BUILD-PCIE-001');
  const pcieSharedBuild = builderRules.evaluateBuild(pcieSharedSelection, pcieChallenge);
  assert.equal(pcieSharedBuild.passed, false, 'the shared-lane training board must fail the GPU link target when a capture card is installed');
  assert.ok(pcieSharedBuild.issues.some(({ id }) => id === 'pcie-gpu-lane-share'), 'the shared-lane failure must explain that the capture card reduces GPU link lanes');
  assert.equal(hardware.getBuildHardwarePart('captureCard', 'capture-card-x4-stream', 9), undefined, 'V9 replay snapshots must not see the V10 capture-card catalog');
  assert.equal(hardware.getHardwarePart('motherboard', 'board-training-x870-pcie-independent', 9), undefined, 'V9 replay snapshots must not see V10 PCIe topology boards');
  const pcieIndependentSelection = { ...pcieSharedSelection, motherboard: 'board-training-x870-pcie-independent' };
  const pcieStreamBuild = builderRules.evaluateBuild(pcieIndependentSelection, pcieChallenge);
  const pcieProBuild = builderRules.evaluateBuild({ ...pcieIndependentSelection, captureCard: 'capture-card-x4-pro' }, pcieChallenge);
  assert.equal(pcieStreamBuild.passed, true, 'the independent x4 expansion slot must preserve the target GPU link');
  assert.equal(pcieProBuild.passed, true, 'a second x4 capture-card configuration must provide another valid solution');
  assert.ok(pcieStreamBuild.insights.some(({ id }) => id === 'pcie-lane-topology-verified'), 'the successful build must explain slot lanes versus GPU lanes');
  assert.ok(builderRules.evaluateBuild({ ...pcieIndependentSelection, captureCard: 'capture-card-x1-basic' }, pcieChallenge).issues.some(({ id }) => id === 'capture-throughput-target'), 'a physically compatible low-throughput card must fail the task streaming floor');
  const pcieSavedProgress = localProgress.normalizePlayerProgress({
    schemaVersion: 26, sharedComputer: currentSharedComputer, lastCaseId: 'PC-014', completedCaseIds: [], bestScores: {}, completionCounts: {},
    builderCompletedChallengeIds: ['BUILD-PCIE-001'],
    builderResults: { 'BUILD-PCIE-001': { ...pcieStreamBuild, selection: pcieIndependentSelection, challengeSnapshot: pcieChallenge, contentVersion: 'campaign-1.5.94-hw10', hardwareCatalogVersion: 10 } },
  });
  assert.equal(pcieSavedProgress?.builderResults['BUILD-PCIE-001']?.hardwareCatalogVersion, 10, 'V10 saves must preserve the exact catalog revision');
  assert.equal(builderRules.evaluateBuild(pcieSavedProgress.builderResults['BUILD-PCIE-001'].selection, pcieSavedProgress.builderResults['BUILD-PCIE-001'].challengeSnapshot, 10).score, pcieStreamBuild.score, 'the V10 challenge snapshot must replay with the same deterministic score');
  const storageTopology = hardware.buildChallenges.find(({ id }) => id === 'BUILD-STORAGE-001');
  const storageSharedSelection = hardware.getDefaultBuildSelection('BUILD-STORAGE-001');
  const storageSharedBuild = builderRules.evaluateBuild(storageSharedSelection, storageTopology);
  assert.equal(storageSharedBuild.passed, false, 'the V11 default board must not silently leave a SATA system drive online after M.2_2 disables its port');
  assert.ok(storageSharedBuild.issues.some(({ id }) => id === 'storage-shared-sata-port'), 'the failure must identify the exact shared SATA port and the affected existing drive');
  const storageIndependentMatx = { ...storageSharedSelection, motherboard: 'board-training-b650m-storage-independent' };
  const storageIndependentAtx = { ...storageSharedSelection, motherboard: 'board-training-x870-storage-independent' };
  const storageMatxBuild = builderRules.evaluateBuild(storageIndependentMatx, storageTopology);
  const storageAtxBuild = builderRules.evaluateBuild(storageIndependentAtx, storageTopology);
  assert.equal(storageMatxBuild.passed, true, 'the independent mATX storage topology must preserve both drives');
  assert.equal(storageAtxBuild.passed, true, 'the independent ATX storage topology must provide an alternate build solution');
  assert.ok(storageMatxBuild.insights.some(({ id }) => id === 'storage-lane-topology-verified'), 'the successful dual-drive build must explain its independent links');
  assert.ok(builderRules.evaluateBuild({ ...storageIndependentMatx, secondaryStorage: 'storage-sata-1tb' }, storageTopology).issues.some(({ id }) => id === 'secondary-storage-speed-target'), 'a SATA expansion drive must be rejected by the separate NVMe scratch-drive target');
  assert.equal(hardware.getBuildHardwarePart('secondaryStorage', 'storage-nvme-2tb', 10), undefined, 'V10 snapshots must not see the V11 second-drive selection catalog');
  assert.equal(hardware.getHardwarePart('motherboard', 'board-training-b650m-storage-independent', 10), undefined, 'V10 snapshots must not see V11 storage-topology board profiles');
  const storageSavedProgress = localProgress.normalizePlayerProgress({
    schemaVersion: 26, sharedComputer: currentSharedComputer, lastCaseId: 'PC-014', completedCaseIds: [], bestScores: {}, completionCounts: {},
    builderCompletedChallengeIds: ['BUILD-STORAGE-001'],
    builderResults: { 'BUILD-STORAGE-001': { ...storageMatxBuild, selection: storageIndependentMatx, challengeSnapshot: storageTopology, contentVersion: 'campaign-1.5.95-hw11', hardwareCatalogVersion: 11 } },
  });
  assert.equal(storageSavedProgress?.builderResults['BUILD-STORAGE-001']?.hardwareCatalogVersion, 11, 'V11 saves must preserve their exact hardware catalog revision');
  assert.equal(builderRules.evaluateBuild(storageSavedProgress.builderResults['BUILD-STORAGE-001'].selection, storageSavedProgress.builderResults['BUILD-STORAGE-001'].challengeSnapshot, 11).score, storageMatxBuild.score, 'the V11 challenge must replay with an unchanged deterministic score');
  const networkChallenge = hardware.buildChallenges.find(({ id }) => id === 'BUILD-NETWORK-001');
  const networkNoAntennaSelection = hardware.getDefaultBuildSelection('BUILD-NETWORK-001');
  const networkNoAntenna = builderRules.evaluateBuild(networkNoAntennaSelection, networkChallenge);
  assert.equal(networkNoAntenna.passed, false, 'a Wi-Fi adapter without connected antennas must not pass the tactical uplink target');
  assert.ok(networkNoAntenna.issues.some(({ id }) => id === 'network-antenna-missing') && networkNoAntenna.issues.some(({ id }) => id === 'network-latency-target'), 'the no-antenna failure must explain connection and response issues');
  const networkSingleAntenna = builderRules.evaluateBuild({ ...networkNoAntennaSelection, networkAntenna: 'network-antenna-single' }, networkChallenge);
  assert.equal(networkSingleAntenna.networkThroughputMbps, 1152, 'single-antenna Wi-Fi must model its reduced usable throughput');
  assert.ok(networkSingleAntenna.issues.some(({ id }) => id === 'network-throughput-target') && !networkSingleAntenna.issues.some(({ id }) => id === 'network-latency-target'), 'single antenna must isolate throughput as the remaining failure');
  const networkDualAntennaSelection = { ...networkNoAntennaSelection, networkAntenna: 'network-antenna-dual' };
  const networkDualAntenna = builderRules.evaluateBuild(networkDualAntennaSelection, networkChallenge);
  assert.equal(networkDualAntenna.passed, true, 'the Wi-Fi 6E configuration with both antennas must pass');
  assert.deepEqual([networkDualAntenna.networkThroughputMbps, networkDualAntenna.networkLatencyMs, networkDualAntenna.networkPacketLossPercent], [1600, 8, 0]);
  const networkEthernetSelection = { ...networkNoAntennaSelection, networkAdapter: 'network-adapter-25gbe', networkAntenna: 'network-antenna-none' };
  const networkEthernet = builderRules.evaluateBuild(networkEthernetSelection, networkChallenge);
  assert.equal(networkEthernet.passed, true, '2.5GbE is an independent wired solution');
  assert.deepEqual([networkEthernet.networkThroughputMbps, networkEthernet.networkLatencyMs], [2350, 4]);
  assert.ok(builderRules.evaluateBuild({ ...networkEthernetSelection, networkAdapter: 'network-adapter-1gbe' }, networkChallenge).issues.some(({ id }) => id === 'network-throughput-target'), '1GbE usable throughput must not be confused with its nominal link rate');
  assert.ok(builderRules.evaluateBuild({ ...networkNoAntennaSelection, networkAdapter: 'network-adapter-25gbe', networkAntenna: 'network-antenna-dual' }, networkChallenge).issues.some(({ id }) => id === 'network-antenna-interface'), 'wireless antennas must not be accepted on a wired-only NIC');
  assert.equal(hardware.getBuildHardwarePart('networkAdapter', 'network-adapter-wifi6e', 11), undefined, 'V11 replays must not see the V12 network component catalog');
  const networkSavedProgress = localProgress.normalizePlayerProgress({
    schemaVersion: 26, sharedComputer: currentSharedComputer, lastCaseId: 'PC-014', completedCaseIds: [], bestScores: {}, completionCounts: {},
    builderCompletedChallengeIds: ['BUILD-NETWORK-001'],
    builderResults: { 'BUILD-NETWORK-001': { ...networkDualAntenna, selection: networkDualAntennaSelection, challengeSnapshot: networkChallenge, contentVersion: 'campaign-1.5.96-hw12', hardwareCatalogVersion: 12 } },
  });
  const savedNetworkBuild = networkSavedProgress?.builderResults['BUILD-NETWORK-001'];
  assert.ok(savedNetworkBuild, 'the V12 network replay should normalize into the local save');
  assert.equal(savedNetworkBuild?.hardwareCatalogVersion, 12, 'V12 saves must preserve the exact network-rule revision');
  assert.deepEqual([savedNetworkBuild?.networkThroughputMbps, savedNetworkBuild?.networkLatencyMs, savedNetworkBuild?.networkPacketLossPercent], [1600, 8, 0], 'the network link result must survive local save normalization');
  assert.equal(builderRules.evaluateBuild(savedNetworkBuild.selection, savedNetworkBuild.challengeSnapshot, 12).score, networkDualAntenna.score, 'the V12 network challenge must replay deterministically');
  const legacyDisplayV8 = builderRules.evaluateBuild(displayPortSelection, displayChallenge, 8);
  assert.deepEqual([legacyDisplayV8.displayWidthPx, legacyDisplayV8.displayHeightPx, legacyDisplayV8.displayRefreshHz], [2560, 1440, 165], 'V8 display replays must still reconstruct their frozen outputs after V9');
  assert.equal(legacyDisplayV8.motherboardVrmTemperatureC, undefined, 'older challenges must not gain synthetic VRM telemetry');
  const legacyScoringBuild = builderRules.evaluateBuild({
    ...creatorSelection,
  }, { ...hardware.graduationChallenge, minCpuTier: 3, efficiencyReferencePowerW: 420, scoreModelVersion: 1 });
  assert.equal(legacyScoringBuild.score, 100, 'legacy threshold-only scoring must remain available for old snapshots');
  const efficientCreatorBuild = builderRules.evaluateBuild({
    ...creatorSelection, gpu: 'gpu-rtx-4060', psu: 'psu-650', cooler: 'cooler-tower',
  }, hardware.graduationChallenge);
  assert.ok(efficientCreatorBuild.passed, 'a higher-headroom creator configuration should remain deliverable');
  assert.ok(efficientCreatorBuild.score > creatorBuild.score, 'creator scoring must reward useful performance, cooling, and power headroom over the minimum pass');
  console.log('verify:gameplay save migrations and builder prerequisites checked');
  const creatorScores = new Set();
  const creatorCategories = Object.keys(hardware.hardwareCatalog);
  const enumerateCreatorBuilds = (index, selection) => {
    if (creatorScores.size >= 4) return;
    if (index === creatorCategories.length) {
      const candidate = builderRules.evaluateBuild(selection, hardware.graduationChallenge);
      if (candidate.passed) creatorScores.add(candidate.score);
      return;
    }
    const category = creatorCategories[index];
    for (const part of hardware.hardwareCatalog[category]) {
      enumerateCreatorBuilds(index + 1, { ...selection, [category]: part.id });
      if (creatorScores.size >= 4) break;
    }
  };
  enumerateCreatorBuilds(0, {});
  console.log('verify:gameplay build scoring samples checked', creatorScores.size);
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
  const savedLaptopProgress = localProgress.normalizePlayerProgress({
    schemaVersion: 24,
    lastCaseId: 'PC-014', completedCaseIds: [], bestScores: {}, completionCounts: {},
    builderCompletedChallengeIds: ['BUILD-LAPTOP-001'],
    builderResults: { 'BUILD-LAPTOP-001': {
      ...laptopBuild,
      selection: laptopSelection,
      challengeSnapshot: laptopChallenge,
      contentVersion: 'campaign-1.5.49-hw3',
      hardwareCatalogVersion: 3,
    } },
  });
  assert.ok(savedLaptopProgress?.builderCompletedChallengeIds.includes('BUILD-LAPTOP-001'), 'laptop challenge completion must survive local save normalization');
  assert.equal(savedLaptopProgress?.builderResults['BUILD-LAPTOP-001']?.batteryRuntimeMinutes, 70, 'laptop result must be replayed with catalog V3 during save restoration');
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
    schemaVersion: 21,
    lastCaseId: 'PC-014', completedCaseIds: [], bestScores: {}, completionCounts: {},
    builderResults: { 'BUILD-CREATOR-002': {
      ...creatorBuild,
      selection: creatorSelection,
      challengeSnapshot: hardware.graduationChallenge,
      contentVersion: 'campaign-1.5.1-hw5',
      hardwareCatalogVersion: hardware.CURRENT_HARDWARE_CATALOG_VERSION,
    } },
  });
  assert.equal(currentCreatorSave?.builderResults['BUILD-CREATOR-002']?.hardwareCatalogVersion, hardware.CURRENT_HARDWARE_CATALOG_VERSION, 'new build saves must retain the current hardware catalog version');
  const currentPowerCableSave = localProgress.normalizePlayerProgress({
    schemaVersion: 24,
    lastCaseId: 'PC-014', completedCaseIds: [], bestScores: {}, completionCounts: {},
    builderCompletedChallengeIds: ['BUILD-POWER-001'],
    builderResults: { 'BUILD-POWER-001': {
      ...completePowerCableBuild,
      selection: powerCableSelection,
      challengeSnapshot: powerChallenge,
      contentVersion: 'campaign-1.5.63-hw5',
      hardwareCatalogVersion: 5,
    } },
  });
  assert.equal(currentPowerCableSave?.builderResults['BUILD-POWER-001']?.powerCableIntegrityPercent, 100, 'V5 cable integrity must survive deterministic local save restoration');
  const currentSffSave = localProgress.normalizePlayerProgress({
    schemaVersion: 24,
    lastCaseId: 'PC-014', completedCaseIds: [], bestScores: {}, completionCounts: {},
    builderCompletedChallengeIds: ['BUILD-SFF-001'],
    builderResults: { 'BUILD-SFF-001': {
      ...sffBuild,
      selection: sffSelection,
      challengeSnapshot: sffChallenge,
      contentVersion: 'campaign-1.5.64-hw6',
      hardwareCatalogVersion: 6,
    } },
  });
  assert.equal(currentSffSave?.builderResults['BUILD-SFF-001']?.hardwareCatalogVersion, 6, 'V6 compact-build progress must survive local save restoration');
  assert.equal(currentSffSave?.builderResults['BUILD-SFF-001']?.selection.case, 'case-sff-12l', 'V6 progress must preserve its exact compact hardware selection');
  const currentSsdThermalSave = localProgress.normalizePlayerProgress({
    schemaVersion: 25,
    sharedComputer: currentSharedComputer,
    lastCaseId: 'PC-014', completedCaseIds: [], bestScores: {}, completionCounts: {},
    builderCompletedChallengeIds: ['BUILD-SSD-001'],
    builderResults: { 'BUILD-SSD-001': {
      ...ssdThermalBuild,
      selection: ssdThermalSelection,
      challengeSnapshot: ssdThermalChallenge,
      contentVersion: 'campaign-1.5.73-hw7',
    } },
  });
  assert.equal(currentSsdThermalSave?.builderResults['BUILD-SSD-001']?.hardwareCatalogVersion, 7, 'catalog V7 must be inferred from a versioned SSD thermal save');
  assert.equal(currentSsdThermalSave?.builderResults['BUILD-SSD-001']?.selection.ssdCooling, 'ssd-cooling-board-heatsink', 'local save must preserve the exact M.2 heatsink selection');
  assert.equal(currentSsdThermalSave?.builderResults['BUILD-SSD-001']?.storageThermallyLimitedReadMbps, ssdThermalBuild.storageThermallyLimitedReadMbps, 'local save must preserve the thermally limited SSD read metric');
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

  console.log('verify:gameplay builder compatibility and score replay checked');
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
    'fan-curve-transfer': { type: 'set-variable', variable: 'fan-curve', value: 78 },
  };
  assert.equal(precision.precisionScenarios.length, 14, 'precision arena must cover the hardware fronts and the knowledge-transfer challenge');
  const releasedPrecision = [];
  for (const world of bootManifest.worlds.filter(({ type }) => type === 'arena')) {
    const document = JSON.parse(await readFile(new URL(world.contentFile, contentFolder), 'utf8'));
    const parsed = precision.parsePrecisionScenarioDocument(document, world.id);
    assert.ok(parsed, world.id + ' must be playable from the published document');
    releasedPrecision.push(parsed);
  }
  assert.equal(releasedPrecision.length, 14);
  for (const { scenario, released } of [
    ...precision.precisionScenarios.map((scenario) => ({ scenario, released: false })),
    ...releasedPrecision.map((scenario) => ({ scenario, released: true })),
  ]) {
    for (const targetPercent of precision.precisionTargets) {
      const challenge = precision.createPrecisionChallenge(scenario.id, targetPercent, scenario.practiceSeed, released ? scenario : undefined);
      const canonicalCommands = [
        ...(scenario.requiredInspections ?? []).map((component) => ({ type: 'inspect', component })),
        precisionRepairs[scenario.id],
      ];
      const result = precision.verifyPrecisionRun({
        challenge,
        actions: canonicalCommands.map((command) => ({ atTick: challenge.initialState.tick, command })),
        prediction: scenario.rootLabel,
        finalTick: challenge.initialState.tick + 10,
      });
      assert.equal(result.valid, true, `${scenario.id}/${targetPercent}: canonical repair route rejected (${result.reason})`);
      assert.equal(result.passed, true, `${scenario.id}/${targetPercent}: canonical repair route did not clear its goal`);
      assert.ok(result.score > 0 && result.grade, `${scenario.id}/${targetPercent}: passed challenge did not receive a score and grade`);
      if (scenario.id === 'cooling-throttle' && targetPercent === 10) {
        const repaired = engine.applySimulationCommand(challenge.initialState, precisionRepairs[scenario.id]);
        const retested = engine.advanceSimulation(repaired.state, 10);
        assert.equal(retested.activeSignals.includes('cpu-thermal-throttle'), false, 'repairing the arena root must clear its opening signal after retest');
        assert.ok(result.clearedSignals.includes('cpu-thermal-throttle'), 'the result must record the repaired root signal as cleared');
        assert.equal(result.passed, true, 'a cleared root signal plus a successful metric retest must count as a win');
      }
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
  const transferScenario = precision.getPrecisionScenario('fan-curve-transfer');
  const transferChallenge = precision.createPrecisionChallenge(transferScenario.id, 30, transferScenario.practiceSeed);
  assert.equal(transferChallenge.initialState.metrics.cpuTemperature, 102.7, 'transfer challenge must use a distinct sustained-load device profile');
  assert.equal(transferChallenge.initialState.metrics.fanRpm, 300, 'transfer challenge must expose low fan response on healthy hardware');
  assert.equal(transferChallenge.initialState.components.firmware.health, 100, 'transfer challenge must keep UEFI hardware healthy');
  assert.ok(transferChallenge.initialState.activeSignals.includes('fan-curve-too-conservative'), 'transfer challenge must preserve the UEFI curve fault signal');
  const wrongFanRepair = precision.verifyPrecisionRun({
    challenge: transferChallenge,
    actions: [
      ...transferScenario.requiredInspections.map((component) => ({ atTick: transferChallenge.initialState.tick, command: { type: 'inspect', component } })),
      { atTick: transferChallenge.initialState.tick, command: { type: 'repair-component', component: 'cooling' } },
    ],
    prediction: transferScenario.rootLabel,
    finalTick: transferChallenge.initialState.tick + 10,
  });
  assert.equal(wrongFanRepair.passed, false, 'replacing healthy cooling hardware must not solve the transfer challenge');
  const guessedCurve = precision.verifyPrecisionRun({
    challenge: transferChallenge,
    actions: [{ atTick: transferChallenge.initialState.tick, command: precisionRepairs[transferScenario.id] }],
    prediction: transferScenario.rootLabel,
    finalTick: transferChallenge.initialState.tick + 10,
  });
  assert.equal(guessedCurve.passed, false, 'guessing the correct adjustment without collecting evidence must not clear the contract');
  assert.deepEqual(guessedCurve.missingEvidence, transferScenario.requiredInspections, 'the result must identify the evidence the player skipped');
  const lateEvidence = precision.verifyPrecisionRun({
    challenge: transferChallenge,
    actions: [
      { atTick: transferChallenge.initialState.tick, command: precisionRepairs[transferScenario.id] },
      ...transferScenario.requiredInspections.map((component) => ({ atTick: transferChallenge.initialState.tick, command: { type: 'inspect', component } })),
    ],
    prediction: transferScenario.rootLabel,
    finalTick: transferChallenge.initialState.tick + 10,
  });
  assert.equal(lateEvidence.passed, false, 'collecting evidence after changing the fan curve must not satisfy the contract');
  const transferWin = precision.verifyPrecisionRun({
    challenge: transferChallenge,
    actions: [
      ...transferScenario.requiredInspections.map((component) => ({ atTick: transferChallenge.initialState.tick, command: { type: 'inspect', component } })),
      { atTick: transferChallenge.initialState.tick, command: precisionRepairs[transferScenario.id] },
    ],
    prediction: transferScenario.rootLabel,
    finalTick: transferChallenge.initialState.tick + 10,
  });
  assert.equal(transferWin.passed, true, 'the learned UEFI fan-response strategy must transfer to the unfamiliar machine');
  assert.ok(transferWin.improvement >= 30, 'the transfer challenge must support the hardest ranked target');
  const releasedTransfer = releasedPrecision.find(({ id }) => id === transferScenario.id);
  const releasedTransferChallenge = precision.createPrecisionChallenge(releasedTransfer.id, 30, releasedTransfer.practiceSeed, releasedTransfer);
  let transferCheckpointComputer = releasedTransferChallenge.initialState;
  const transferCheckpointActions = releasedTransfer.requiredInspections.map((component) => {
    const command = { type: 'inspect', component };
    transferCheckpointComputer = engine.applySimulationCommand(transferCheckpointComputer, command).state;
    return { atTick: releasedTransferChallenge.initialState.tick, command };
  });
  const transferCheckpoint = precision.createPrecisionArenaCheckpoint({
    challenge: releasedTransferChallenge,
    contentVersion: 'campaign-1.5.60',
    actions: transferCheckpointActions,
    prediction: releasedTransfer.rootLabel,
    predictionLocked: true,
    selectedPart: 'firmware',
    variable: { name: 'fan-curve', value: 78 },
    computer: transferCheckpointComputer,
  });
  assert.ok(transferCheckpoint, 'the versioned evidence chain must persist in a resumable arena checkpoint');
  const restoredTransfer = precision.restorePrecisionArenaCheckpoint(transferCheckpoint);
  assert.deepEqual(restoredTransfer?.challenge.scenarioSnapshot.requiredInspections, releasedTransfer.requiredInspections, 'refresh resume must retain the versioned evidence contract');
  const resumedTransfer = precision.verifyPrecisionRun({
    challenge: restoredTransfer.challenge,
    actions: [...restoredTransfer.actions, { atTick: restoredTransfer.challenge.initialState.tick, command: precisionRepairs[releasedTransfer.id] }],
    prediction: restoredTransfer.prediction,
    finalTick: restoredTransfer.challenge.initialState.tick + 10,
  });
  assert.equal(resumedTransfer.passed, true, 'the released transfer challenge must remain winnable after refreshing mid-round');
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
    clinic: `${campaign.campaignCases.length}/${campaign.campaignCases.length} cases passed root evidence, repair contract, and fault clear`,
    freeLab: 'same-seed A/B comparison, cooling effect, deterministic replay, and invalid command rejection passed',
    compatibility: 'old PC-044 unlock and new PC-091 prerequisite passed',
    adventure: Object.fromEntries(Object.entries(adventureResults).map(([approach, results]) => [approach, `${results.length}/13 continuous missions passed`])),
    bootEscape: { branches: bootEscape.bootEscapeScenarios.length, repairedStages: expectedBootStatuses.length, replayActions: bootRun.actions.length, orderedReplayAndSaveMigration: 'passed', incompleteCheckpoint: 'restored, fingerprint-checked, and resumable after a stage reset', saveMigration: 'v20 -> v21' },
    clinicRecords: { schema: clinicRecord.version, cases: clinicRecordsForCases.length, metricsCompared: true, causalChains: true, saveRoundTrip: 'passed', corruptedRecordRejected: true },
    localProgressMigrations: `${migratedSchemaVersions.length}/26 schemas normalized to v26 with shared-computer and replay-envelope retention`,
    adventureReplay: { contentVersion: normalizedMissionReplays.cpu.contentVersion, missionSnapshot: 'validated and round-tripped', legacyReplay: 'preserved and explicitly version-marked', corruptVariableRejected: true, activeCheckpoint: 'campaign, scan, prediction, and simulation replay fingerprint validated', saveMigration: 'v17 -> v26' },
    replayEnvelopes: { modes: Object.keys(completeReplayLibrary), crossModeSaveRoundTrip: true, tamperedSeedRejected: true, oldUnversionedAdventure: 'display-only', unknownRuleVersions: 'preserved as opaque display-only across all modes' },
    publicOnlineReplay: { serverVerifiedImportRequired: true, payloadLimitChars: 900000, retainedNewest: retainedOnlineReplays.length, archiveCap: publicOnlineReplay.MAX_IMPORTED_ONLINE_REPLAYS },
    towerDefense: { score: defense.score, replayCommands: defenseReplay.commands.length, savedReplay: 'validated and round-tripped', inProgressCheckpoint: 'validated, tamper-rejected, and restored by replay', saveMigration: 'v12 -> v26', waves: defense.outcomes.map(({ waveId, damage, integrity }) => ({ waveId, damage, integrity })) },
    clinicCheckpoint: { caseSnapshot: 'schema-validated and pinned', repairStage: 'restored', impossibleStateRejected: true },
    thermalFan: { before: { fanRpm: pc108Before.metrics.fanRpm, cpuTemperature: pc108Before.metrics.cpuTemperature, cpuThrottle: pc108Before.metrics.cpuThrottle, fps: pc108Before.metrics.fps }, repaired: { fanRpm: pc108After.metrics.fanRpm, cpuTemperature: pc108After.metrics.cpuTemperature, cpuThrottle: pc108After.metrics.cpuThrottle, fps: pc108After.metrics.fps } },
    filesystemRepair: { before: { mountMode: pc109Before.fileSystem?.mountMode, ...pc109Before.metrics }, repaired: { mountMode: pc109After.fileSystem?.mountMode, ...pc109After.metrics } },
    softwareServiceRepair: { before: { status: pc110Before.softwareService?.status, ...pc110Before.metrics }, repaired: { status: pc110After.softwareService?.status, ...pc110After.metrics } },
    thermalInterfaceRepair: { before: { interfaceEfficiency: pc111Before.thermalAssembly?.interfaceEfficiency, fanRpm: pc111Before.metrics.fanRpm, ...pc111Before.metrics }, repaired: { interfaceEfficiency: pc111After.thermalAssembly?.interfaceEfficiency, fanRpm: pc111After.metrics.fanRpm, ...pc111After.metrics } },
    vrmRepair: { before: { vrmCoolingEfficiency: pc112Before.motherboardPower?.vrmCoolingEfficiency, ...pc112Before.metrics }, repaired: { vrmCoolingEfficiency: pc112After.motherboardPower?.vrmCoolingEfficiency, ...pc112After.metrics } },
    builderChallenge: { vramRequiredGb: vramChallenge.minVramGb, eightGbVramRejectedWith16And32GbRam: true, twelveGbVirtualGpuPasses: true, os32BitUsableMemoryGb: legacyOsBuild.usableMemoryGb, v13SelectionMigratesTo64Bit: legacyBuilderSave.builderSelection.operatingSystem === 'os-training-64', saveNormalizationRetainsCompletion: true, cpuGpuBalanceInsightsForBothWorkloads: true, localPersonalBestPreserved: builderRules.selectBuildPersonalBest(scoredBuild, lowerBuild) === scoredBuild, higherScoreReplacesBest: builderRules.selectBuildPersonalBest(scoredBuild, higherBuild) === higherBuild, newRuleVersionResetsComparison: builderRules.selectBuildPersonalBest(scoredBuild, newReleaseBuild) === newReleaseBuild },
    precisionArena: { scenarios: precision.precisionScenarios.length, targetVariants: precision.precisionTargets.length, verifiedRoutes: (precision.precisionScenarios.length + releasedPrecision.length) * precision.precisionTargets.length, practiceCheckpoint: 'fixed-seed replay, prediction lock and state fingerprint validated', tamperRejected: true, rankedSessionPersisted: false, dailySeedRotation: true, invalidCommandsRejected: true },
    cpuCoolingEvidence: { initialGpu: pc014Before.metrics.gpuUtilization, repairedGpu: pc014After.metrics.gpuUtilization },
  }, null, 2));
