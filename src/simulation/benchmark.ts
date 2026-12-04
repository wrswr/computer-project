import type { GameCase, BenchmarkResult } from '../game/types';

export function runBenchmark(gameCase: GameCase, repaired: boolean): BenchmarkResult {
  const metrics = repaired ? gameCase.repairedMetrics : gameCase.initialMetrics;

  return {
    ...metrics,
    seed: gameCase.seed,
    causeChain: [...(repaired ? gameCase.causeChain.repaired : gameCase.causeChain.initial)],
    summary: repaired ? gameCase.completionMessage : gameCase.description,
  };
}