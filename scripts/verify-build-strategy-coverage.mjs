import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { loadVerifierModules } from './load-verifier-modules.mjs';

{
  const [hardware, { evaluateBuild }] = await loadVerifierModules([
    '/src/content/hardware.ts',
    '/src/simulation/build-compatibility.ts',
  ]);
  const desktop = {
    ...hardware.caseAirflowBuildSelection,
    cpu: 'cpu-i5-12400f', motherboard: 'board-b660m-d4', memory: 'memory-ddr4-32',
    gpu: 'gpu-rtx-4060',
  };
  const seeds = {
    'BUILD-1080P-001': desktop,
    'BUILD-VRAM-003': { ...hardware.caseAirflowBuildSelection, gpu: 'gpu-virtual-12gb' },
    'BUILD-CREATOR-002': { ...hardware.caseAirflowBuildSelection, gpu: 'gpu-rtx-3050', storage: 'storage-nvme-2tb' },
    'BUILD-LAPTOP-001': { ...hardware.defaultBuildSelection, laptopPlatform: 'laptop-gaming-16',
      laptopMemory: 'laptop-memory-ddr5-16', storage: 'storage-nvme-1tb',
      battery: 'battery-gaming-80-new', adapter: 'adapter-gaming-180' },
  };
  const results = [];
  for (const challenge of hardware.buildChallenges) {
    const base = seeds[challenge.id] ?? hardware.getDefaultBuildSelection(challenge.id);
    const categories = hardware.getBuildCategories(challenge).map((category) => category.id);
    const passing = new Map();
    let tested = 0;
    const failures = new Map();
    function test(selection, changes) {
      tested++;
      const report = evaluateBuild(selection, challenge);
      if (!report.passed) {
        for (const issue of report.issues) failures.set(issue.id, (failures.get(issue.id) ?? 0) + 1);
        return;
      }
      const key = JSON.stringify(categories.map((category) => selection[category] ?? ''));
      passing.set(key, { changes, score: report.score, performance: report.performanceScore,
        stability: report.stabilityScore, efficiency: report.efficiencyScore,
        selection: Object.fromEntries(categories.map((category) => [category, selection[category] ?? ''])) });
    }
    test(base, []);
    for (let a = 0; a < categories.length; a++) {
      const first = categories[a];
      for (const part of hardware.getBuildParts(first)) {
        if (part.id === base[first]) continue;
        const one = { ...base, [first]: part.id };
        test(one, [first]);
        for (let b = a + 1; b < categories.length; b++) {
          const second = categories[b];
          for (const other of hardware.getBuildParts(second)) {
            if (other.id === base[second]) continue;
            test({ ...one, [second]: other.id }, [first, second]);
          }
        }
      }
    }
    const solutions = [...passing.values()];
    const scoreCounts = {};
    for (const solution of solutions) scoreCounts[solution.score] = (scoreCounts[solution.score] ?? 0) + 1;
    const alternatives = Object.fromEntries(categories.map((category) => [
      category, [...new Set(solutions.map((solution) => solution.selection[category]))].sort(),
    ]));
    const best = [...solutions].sort((a, b) => b.score - a.score || a.changes.length - b.changes.length);
    const result = { challenge: challenge.id, tested, passing: solutions.length, scoreCounts, alternatives,
      examples: best.slice(0, 3), failureReasons: Object.fromEntries([...failures].sort((a, b) => b[1] - a[1])) };
    results.push(result);
    console.log(JSON.stringify({ challenge: challenge.id, tested, passing: solutions.length, scoreCounts }));
  }
  if (process.argv.includes('--report')) {
    const directory = path.resolve('docs/evidence/2026-12-15/builder-strategy-coverage');
    await mkdir(directory, { recursive: true });
    await writeFile(path.join(directory, 'coverage.json'), JSON.stringify({
      scope: 'All single and double category substitutions around one documented seed per challenge.',
      limitations: 'Does not enumerate the full configuration space or measure player strategy diversity.',
      results,
    }, null, 2) + '\n');
  }
  for (const result of results) {
    assert.ok(result.passing >= 2, result.challenge + ' needs at least two passing configurations in the sampled neighborhood');
  }
}
