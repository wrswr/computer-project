import { createServer } from 'vite';

const vite = await createServer({
  server: { middlewareMode: true },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true, include: [] },
});

try {
  const defense = await vite.ssrLoadModule('/src/simulation/tower-defense.ts');
  const lanes = defense.defenseLanes;
  const initialDeployments = [];

  function enumerateDeployments(nodes = []) {
    if (nodes.length === 3) {
      initialDeployments.push([...nodes]);
      return;
    }
    for (const lane of lanes) {
      if (!nodes.includes(lane)) enumerateDeployments([...nodes, lane]);
    }
  }

  enumerateDeployments();

  function stateKey(state) {
    const cleanWaves = state.outcomes.filter((outcome) => outcome.damage === 0).length;
    const nodes = state.nodes.map((node) => node ? `${node.lane}:${node.level}` : '-').join('|');
    return `${state.waveIndex}/${state.integrity}/${cleanWaves}/${nodes}`;
  }

  function maintenanceChoices(state) {
    const choices = [null];
    for (let slot = 0; slot < state.nodes.length; slot += 1) {
      const current = state.nodes[slot];
      if (!current) continue;
      if (current.level === 1) choices.push({ slot, action: { type: 'upgrade' } });
      for (const lane of lanes) {
        if (!state.nodes.some((node, index) => index !== slot && node?.lane === lane) && lane !== current.lane) {
          choices.push({ slot, action: { type: 'replace', lane } });
        }
      }
    }
    return choices;
  }

  const scoreCounts = new Map();
  const openingResults = [];
  let totalTerminalPlans = 0;
  let totalWinningPlans = 0;
  let totalLossPlans = 0;
  let strongestRoute = null;

  for (const opening of initialDeployments) {
    let state = defense.createTowerDefenseState();
    let accepted = true;
    for (let slot = 0; slot < opening.length; slot += 1) {
      const deployed = defense.setInitialDefenseNode(state, slot, opening[slot]);
      state = deployed.state;
      accepted &&= deployed.accepted;
    }
    if (!accepted) throw new Error('generated opening deployment was rejected');

    state = defense.resolveTowerDefenseWave(state).state;
    let frontier = new Map([[stateKey(state), { state, ways: 1 }]]);
    let openingWins = 0;
    let openingLosses = 0;
    let openingBestScore = 0;

    function recordTerminal(finalState, ways) {
      totalTerminalPlans += ways;
      if (finalState.won) {
        totalWinningPlans += ways;
        openingWins += ways;
        openingBestScore = Math.max(openingBestScore, finalState.score);
        scoreCounts.set(finalState.score, (scoreCounts.get(finalState.score) ?? 0) + ways);
        if (!strongestRoute || finalState.score > strongestRoute.score) {
          strongestRoute = {
            opening,
            score: finalState.score,
            integrity: finalState.integrity,
            cleanWaves: finalState.outcomes.filter((outcome) => outcome.damage === 0).length,
            commands: finalState.commandLog,
          };
        }
      } else {
        totalLossPlans += ways;
        openingLosses += ways;
      }
    }

    if (state.finished) recordTerminal(state, 1);

    while (frontier.size > 0 && ![...frontier.values()][0].state.finished) {
      const nextFrontier = new Map();
      for (const { state: current, ways } of frontier.values()) {
        for (const choice of maintenanceChoices(current)) {
          let configured = current;
          if (choice) {
            const result = defense.reconfigureDefenseNode(current, choice.slot, choice.action);
            if (!result.accepted) continue;
            configured = result.state;
          }
          const resolved = defense.resolveTowerDefenseWave(configured);
          if (!resolved.accepted) continue;
          if (resolved.state.finished) {
            recordTerminal(resolved.state, ways);
            continue;
          }
          const key = stateKey(resolved.state);
          const known = nextFrontier.get(key);
          if (known) known.ways += ways;
          else nextFrontier.set(key, { state: resolved.state, ways });
        }
      }
      frontier = nextFrontier;
    }

    openingResults.push({ opening, wins: openingWins, losses: openingLosses, bestScore: openingBestScore });
  }

  const scoreDistribution = [...scoreCounts.entries()]
    .sort(([left], [right]) => left - right)
    .map(([score, plans]) => ({ score, plans }));
  const viableOpenings = openingResults.filter((result) => result.wins > 0);
  const winningScoreValues = scoreDistribution.map((item) => item.score);

  console.log(JSON.stringify({
    openingDeployments: initialDeployments.length,
    totalTerminalPlans,
    totalWinningPlans,
    totalLossPlans,
    viableOpeningDeployments: viableOpenings.length,
    winningScoreBands: winningScoreValues,
    scoreDistribution,
    strongestRoute,
    weakestViableOpenings: [...viableOpenings]
      .sort((left, right) => left.bestScore - right.bestScore || left.opening.join(',').localeCompare(right.opening.join(',')))
      .slice(0, 8),
  }, null, 2));
} finally {
  await vite.close();
}
