import { describe, expect, it } from 'vitest';
import { analyzeDisagreement } from '../../src/shared/disagreement';
import type { BenchmarkRow, Score } from '../../src/shared/types';

const FEN = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1';
const row = (
  engineId: string,
  position: string,
  fen: string,
  bestMove: string | null,
  score: Score,
): BenchmarkRow => ({
  engineId,
  engineName: engineId,
  position,
  fen,
  depth: 10,
  requestedDepth: 10,
  depthLimited: false,
  nodes: 1,
  nps: 1,
  engineTimeMs: 1,
  wallTimeMs: 1,
  score,
  bestMove,
  effectiveOptions: {},
  warnings: [],
});

describe('engine disagreement', () => {
  it('flags different best moves and a large centipawn spread', () => {
    const rows = [
      row('a', 'Test', FEN, 'e7e5', { type: 'cp', value: 20 }),
      row('b', 'Test', FEN, 'c7c5', { type: 'cp', value: 180 }),
    ];
    const [result] = analyzeDisagreement(rows);
    expect(result!.moveAgreement).toBe(false);
    expect(result!.spreadCp).toBe(160);
    expect(result!.divergent).toBe(true);
    expect(result!.candidates.map((candidate) => candidate.move).sort()).toEqual(['c7c5', 'e7e5']);
  });

  it('treats agreement within the threshold as not divergent', () => {
    const rows = [
      row('a', 'Test', FEN, 'e7e5', { type: 'cp', value: 20 }),
      row('b', 'Test', FEN, 'e7e5', { type: 'cp', value: 40 }),
    ];
    const [result] = analyzeDisagreement(rows, 50);
    expect(result!.moveAgreement).toBe(true);
    expect(result!.divergent).toBe(false);
  });

  it('reports a forced-mate conflict without folding mate into centipawns', () => {
    const rows = [
      row('a', 'Test', FEN, 'e7e5', { type: 'mate', value: 3, winner: 'w' }),
      row('b', 'Test', FEN, 'e7e5', { type: 'mate', value: 2, winner: 'b' }),
    ];
    const [result] = analyzeDisagreement(rows);
    expect(result!.mateConflict).toBe(true);
    expect(result!.spreadCp).toBeNull();
    expect(result!.divergent).toBe(true);
  });

  it('ignores a single engine and counts each engine once per position', () => {
    expect(analyzeDisagreement([row('a', 'Test', FEN, 'e7e5', { type: 'cp', value: 0 })])).toEqual(
      [],
    );
    const duplicated = [
      row('a', 'Test', FEN, 'e7e5', { type: 'cp', value: 0 }),
      row('a', 'Test', FEN, 'c7c5', { type: 'cp', value: 900 }),
      row('b', 'Test', FEN, 'e7e5', { type: 'cp', value: 0 }),
    ];
    const [result] = analyzeDisagreement(duplicated);
    expect(result!.engines).toHaveLength(2);
    expect(result!.moveAgreement).toBe(true);
  });

  it('orders the most divergent positions first', () => {
    const quiet = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const rows = [
      row('a', 'Quiet', quiet, 'e2e4', { type: 'cp', value: 10 }),
      row('b', 'Quiet', quiet, 'e2e4', { type: 'cp', value: 15 }),
      row('a', 'Sharp', FEN, 'e7e5', { type: 'cp', value: 0 }),
      row('b', 'Sharp', FEN, 'c7c5', { type: 'cp', value: 0 }),
    ];
    expect(analyzeDisagreement(rows).map((item) => item.position)).toEqual(['Sharp', 'Quiet']);
  });
});
