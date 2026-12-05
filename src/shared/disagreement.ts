import type { BenchmarkRow, Score } from './types.js';

// Engine disagreement for one shared position. Centipawn spread is measured only
// over centipawn scores; a mate score is never folded into a centipawn number,
// so a forced-mate conflict is reported as its own flag.

export interface EngineChoice {
  engineId: string;
  engineName: string;
  bestMove: string | null;
  score: Score;
}

export interface PositionDisagreement {
  fen: string;
  position: string;
  engines: EngineChoice[];
  /** Distinct best moves and the engines that chose each one. */
  candidates: { move: string; engineIds: string[] }[];
  /** Max minus min centipawn score across engines reporting a centipawn score. */
  spreadCp: number | null;
  moveAgreement: boolean;
  mateConflict: boolean;
  divergent: boolean;
}

export function analyzeDisagreement(
  rows: BenchmarkRow[],
  thresholdCp = 50,
): PositionDisagreement[] {
  const groups = new Map<string, BenchmarkRow[]>();
  for (const row of rows) {
    const group = groups.get(row.fen) ?? [];
    group.push(row);
    groups.set(row.fen, group);
  }
  const results: PositionDisagreement[] = [];
  for (const [fen, group] of groups) {
    // One row per engine: a repeated engine must not count as independent evidence.
    const byEngine = new Map<string, BenchmarkRow>();
    for (const row of group) if (!byEngine.has(row.engineId)) byEngine.set(row.engineId, row);
    if (byEngine.size < 2) continue;
    const engines: EngineChoice[] = [...byEngine.values()].map((row) => ({
      engineId: row.engineId,
      engineName: row.engineName,
      bestMove: row.bestMove,
      score: row.score,
    }));
    const candidates = new Map<string, string[]>();
    for (const engine of engines) {
      if (!engine.bestMove) continue;
      candidates.set(engine.bestMove, [
        ...(candidates.get(engine.bestMove) ?? []),
        engine.engineId,
      ]);
    }
    const centipawns = engines
      .filter((engine) => engine.score.type === 'cp')
      .map((engine) => engine.score.value);
    const spreadCp =
      centipawns.length >= 2 ? Math.max(...centipawns) - Math.min(...centipawns) : null;
    const mateWinners = new Set(
      engines
        .filter((engine) => engine.score.type === 'mate')
        .map((engine) => (engine.score as Extract<Score, { type: 'mate' }>).winner),
    );
    const mateConflict = mateWinners.size > 1;
    const moveAgreement = candidates.size <= 1;
    const divergent =
      mateConflict || !moveAgreement || (spreadCp !== null && spreadCp >= thresholdCp);
    results.push({
      fen,
      position: group[0]!.position,
      engines,
      candidates: [...candidates].map(([move, engineIds]) => ({ move, engineIds })),
      spreadCp,
      moveAgreement,
      mateConflict,
      divergent,
    });
  }
  // Most divergent first: conflicts, then larger centipawn spreads.
  return results.sort(
    (a, b) =>
      Number(b.mateConflict) - Number(a.mateConflict) ||
      Number(!b.moveAgreement) - Number(!a.moveAgreement) ||
      (b.spreadCp ?? -1) - (a.spreadCp ?? -1),
  );
}
