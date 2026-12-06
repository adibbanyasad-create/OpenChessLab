import { describe, expect, it } from 'vitest';
import { reviewShareText } from '../../src/shared/reviewShare';
import type { ReviewPlayerSummary, ReviewResult } from '../../src/shared/types';

const player = (
  color: 'w' | 'b',
  overrides: Partial<ReviewPlayerSummary> = {},
): ReviewPlayerSummary => ({
  color,
  moves: 10,
  confidentMoves: 9,
  uncertainMoves: 1,
  averageLossCp: 37.6,
  accuracy: 86,
  counts: {} as never,
  ...overrides,
});

function review(overrides: Partial<ReviewResult> = {}): ReviewResult {
  return {
    engineId: 'stockfish-lite',
    settings: { depth: 10, threads: 1, hash: 16, multiPv: 1, options: {} } as never,
    scores: [],
    elapsedMs: 1,
    annotations: [
      { ply: 1, san: 'e4', classification: 'book', lossCp: 0, bestMove: 'e2e4', uncertain: false },
      {
        ply: 2,
        san: 'Qh4#',
        classification: 'brilliant',
        lossCp: 0,
        bestMove: 'd8h4',
        uncertain: false,
      },
      {
        ply: 3,
        san: 'g4',
        classification: 'blunder',
        lossCp: 532,
        bestMove: 'e2e4',
        uncertain: true,
      },
    ] as ReviewResult['annotations'],
    summary: {
      opening: { name: "King's Pawn Game", eco: 'C20', plies: 2 },
      white: player('w'),
      black: player('b', { accuracy: null, averageLossCp: null }),
    },
    ...overrides,
  } as ReviewResult;
}

describe('reviewShareText', () => {
  it('reports measured values and labels the review as heuristic', () => {
    const text = reviewShareText(review());
    expect(text).toContain("Opening: C20 King's Pawn Game (first 2 plies)");
    expect(text).toContain('White: 86% accuracy, 37.6 avg cp loss, 9/10 moves confident');
    expect(text).toContain('Labels: 1 brilliant, 1 book');
    expect(text).toContain('Uncertain estimates (not counted): 1');
    expect(text).toContain('heuristics');
  });

  it('writes unavailable values as unavailable, never as zero', () => {
    const text = reviewShareText(review());
    expect(text).toContain('Black: accuracy unavailable, no measured loss');
    expect(text).not.toMatch(/Black: 0%/);
  });

  it('does not count uncertain annotations as labels', () => {
    expect(reviewShareText(review())).not.toMatch(/1 blunder/);
  });

  it('says when no summary exists', () => {
    expect(reviewShareText(review({ summary: undefined }), 'Test')).toBe(
      'Test: no review summary is available yet.',
    );
  });
});
