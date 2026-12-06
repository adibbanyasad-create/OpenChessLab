import { describe, expect, it } from 'vitest';
import { classifyMove, parseGame } from '../../src/shared/chess';
import type { Score } from '../../src/shared/types';
import { annotateMove, assembleReview, type PositionAnalysis } from '../../src/shared/review';

const cp = (value: number): Score => ({ type: 'cp', value });
const mate = (value: number, winner: 'w' | 'b'): Score => ({ type: 'mate', value, winner });
const pos = (score: Score, bestMove: string | null = null): PositionAnalysis => ({
  score,
  depth: 12,
  depthLimited: false,
  bestMove,
});

describe('brilliant labels are only given for what they claim', () => {
  it('does not call a best move that merely threatens mate in one brilliant', () => {
    // After the move White threatens mate in 1: the position is not a checkmate.
    const label = classifyMove(cp(100), mate(1, 'w'), 'w', true, false, {});
    expect(label.classification).toBe('best');
  });

  it('calls a best move that delivers checkmate brilliant', () => {
    const label = classifyMove(mate(1, 'w'), mate(0, 'w'), 'w', true, false, {});
    expect(label.classification).toBe('brilliant');
  });

  it('does not call a non-best checkmate brilliant', () => {
    // A mate that the engine did not choose is judged by its loss, not as a brilliancy.
    const label = classifyMove(mate(3, 'w'), mate(0, 'w'), 'w', false, false, {});
    expect(label.classification).not.toBe('brilliant');
  });

  it('calls a sacrifice brilliant when the mover is the one who gains', () => {
    const label = classifyMove(cp(0), cp(-320), 'b', true, false, { sacrifice: true });
    expect(label.classification).toBe('brilliant');
  });

  it('allows a near-best sacrifice within 15 cp to be brilliant, as documented', () => {
    const label = classifyMove(cp(100), cp(92), 'w', false, false, { sacrifice: true });
    expect(label).toEqual({ classification: 'brilliant', lossCp: 8, uncertain: false });
  });

  it('does not let a sacrifice with a 16+ cp loss stay brilliant', () => {
    const label = classifyMove(cp(100), cp(80), 'w', false, false, { sacrifice: true });
    expect(label.classification).not.toBe('brilliant');
  });
});

describe('annotateMove sacrifice detection', () => {
  const game = parseGame('1. e4 e5 2. Bc4 Nc6 3. Bxf7+ *');
  const move = game.moves[4]!;
  // Black gives a bishop for a pawn: 1.e4 e5 2.Nf3 Bc5 3.Bc4 Bxf2+.
  const blackGame = parseGame('1. e4 e5 2. Nf3 Bc5 3. Bc4 Bxf2+ *');
  const blackSacrifice = blackGame.moves[5]!;

  it('judges a Black sacrifice from Black, not by the absolute score', () => {
    // White ends up clearly better: the sacrifice did not make Black decisive.
    const wrongWay = annotateMove(
      blackSacrifice,
      pos(cp(0), 'c5f2'),
      pos(cp(320)),
      blackGame.positions.length - 1,
      0,
    );
    expect(wrongWay.classification).not.toBe('brilliant');
    const rightWay = annotateMove(
      blackSacrifice,
      pos(cp(0), 'c5f2'),
      pos(cp(-320)),
      blackGame.positions.length - 1,
      0,
    );
    expect(rightWay.classification).toBe('brilliant');
  });

  it('needs the mover to become decisively ahead, not merely be ahead before', () => {
    // Already +5 for White before the sacrifice: giving a bishop for a pawn does not create a brilliancy.
    const annotation = annotateMove(
      move,
      pos(cp(500), 'c4f7'),
      pos(cp(480)),
      game.positions.length - 1,
      0,
    );
    expect(annotation.classification).not.toBe('brilliant');
  });

  it('marks a best material sacrifice that turns the position decisive as brilliant', () => {
    const annotation = annotateMove(
      move,
      pos(cp(10), 'c4f7'),
      pos(cp(330)),
      game.positions.length - 1,
      0,
    );
    expect(annotation.classification).toBe('brilliant');
  });
});

describe('summary averages are not dominated by one mate-distance swing', () => {
  it('caps the per-move loss used for average loss and accuracy', () => {
    const game = parseGame('1. e4 e5 2. Qh5 Nc6 *');
    const positions: PositionAnalysis[] = [
      pos(cp(0)),
      pos(cp(0)),
      pos(cp(0)),
      pos(cp(0)),
      pos(cp(0)),
    ];
    // Replace the final evaluation with a mate for Black after White's blunder.
    positions[2] = pos(mate(2, 'w'), 'd2d4');
    positions[3] = pos(cp(-200), 'e5e4');
    const result = assembleReview(
      game,
      positions,
      'test-engine',
      { depth: 12, threads: 1, hash: 16, multiPv: 1 },
      1,
    );
    const white = result.summary!.white;
    expect(white.averageLossCp).not.toBeNull();
    expect(white.averageLossCp!).toBeLessThanOrEqual(1000);
    expect(white.accuracy).not.toBe(0);
  });
});
