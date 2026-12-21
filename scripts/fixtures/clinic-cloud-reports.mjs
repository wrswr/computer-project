import { loadVerifierModules } from '../load-verifier-modules.mjs';

// Produce reports with the same simulation and report normalization used by the game.
export async function createClinicCloudFixture() {
  const [catalog, simulation, records, names, progress, hardware] = await loadVerifierModules([
    '/src/content/cases.ts', '/src/simulation/clinic-scenarios.ts',
    '/src/game/clinic-record.ts', '/src/content/component-names.ts', '/src/storage/initial-progress.ts', '/src/content/hardware.ts',
  ]);
  const reports = catalog.gameCases.map((gameCase, index) => {
    const before = simulation.createClinicSimulation(gameCase);
    const partId = gameCase.replacementPlan?.compatiblePartIds[0];
    const installed = partId ? hardware.getBuildHardwarePart(gameCase.replacementPlan.category, partId) : undefined;
    const after = simulation.createClinicSimulation(gameCase, true, partId);
    const parts = [...new Set(gameCase.choices.map(choice => choice.id))].map(id => {
      const condition = gameCase.componentConditions[id] ?? 'normal';
      const fallback = condition === 'root' ? '该部件处于本案故障链上游，处置后通过固定工况复测验证。'
        : condition === 'complication' ? '该部件受到上游病根影响，应随病根修复后恢复。'
          : '该部件作为正常对照，用于排除相似症状。';
      return { id, condition, role: gameCase.partReadings[id]?.role ?? names.componentNames[id],
        beforeReading: simulation.readClinicPart(gameCase, id, before).initial,
        afterReading: simulation.readClinicPart(gameCase, id, after, partId).repaired,
        explanation: gameCase.rootCauseExplanations?.[id] ?? gameCase.partReadings[id]?.causeExplanation ?? fallback };
    });
    return records.createClinicCaseRecord({ gameCase, parts, before: before.metrics, after: after.metrics,
      score: 100, wrongGuesses: 0, contentVersion: 'campaign-1.5.97', completedAt: 1700000000000 + index,
      ...(installed ? { installedPart: { id: installed.id, name: installed.name, summary: installed.summary } } : {}) });
  });
  return { reports, normalized: records.normalizeClinicCaseRecords(reports),
    progress: { ...progress.createEmptyProgress('PC-014'), completedCaseIds: catalog.gameCases.map(c => c.id), clinicCaseRecords: reports } };
}

export async function createMixedClinicHistory(progress, reports) {
  const bytes = value => Buffer.byteLength(JSON.stringify(value), 'utf8');
  const largest = [...reports].sort((a, b) => bytes(b) - bytes(a)).slice(0, 20);
  const history = largest.flatMap((report, index) => Array.from({ length: 5 }, (_, attempt) => ({ ...report,
    id: `${report.id}-repeat-${attempt}`, completedAt: 1700000001000 + index * 5 + attempt })));
  const [boot] = await loadVerifierModules(['/src/simulation/boot-escape.ts']);
  const bootRuns = Array.from({ length: boot.MAX_BOOT_ESCAPE_RUNS }, (_, index) => {
    const scenario = boot.bootEscapeScenarios[index % boot.bootEscapeScenarios.length];
    return { id: `boot-capacity-${index}`, rulesVersion: boot.BOOT_ESCAPE_RULES_VERSION, scenarioId: scenario.id,
      score: 100, wrongAnswers: 0, hintsUsed: 0, createdAt: 1700000002000 + index,
      contentVersion: 'campaign-1.5.96', scenarioSnapshot: scenario,
      actions: scenario.steps.map(step => ({ stepId: step.id, kind: 'answer', optionId: step.correctOptionId, correct: true })) };
  });
  return { progress: { ...progress, clinicCaseRecords: history, bootEscapeRuns: bootRuns },
    normalizedBootRuns: boot.normalizeBootEscapeRuns(bootRuns) };
}
