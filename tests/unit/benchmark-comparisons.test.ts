import { describe, expect, it } from 'vitest';
import { benchmarkComparisons } from '../../src/server/tasks';

const fen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';

describe('benchmark comparisons', () => {
  it('reports the spread and mate count for one position', () => {
    const result = benchmarkComparisons([
      { fen, score: { type: 'cp', value: 20 } },
      { fen, score: { type: 'cp', value: 80 } },
      { fen, score: { type: 'mate', value: 3, winner: 'w' } },
    ]);
    expect(result[fen]).toEqual({
      meanCp: 50,
      disagreementCp: 60,
      mateCount: 1,
      missingScoreCount: 0,
    });
  });

  it('keeps a single-engine position honest: no spread, zero missing', () => {
    const result = benchmarkComparisons([{ fen, score: { type: 'cp', value: 12 } }]);
    expect(result[fen]).toMatchObject({ meanCp: 12, disagreementCp: null, missingScoreCount: 0 });
  });

  it('counts rows without a finite score as missing instead of hard-coding zero', () => {
    const result = benchmarkComparisons([
      { fen, score: { type: 'cp', value: 30 } },
      { fen, score: { type: 'cp', value: Number.NaN } },
    ]);
    expect(result[fen]).toMatchObject({ meanCp: 30, disagreementCp: null, missingScoreCount: 1 });
  });
});
