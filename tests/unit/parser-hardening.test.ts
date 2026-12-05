import { describe, expect, it } from 'vitest';
import { parseVariations } from '../../src/shared/variations';

// Regression tests for ReDoS and quadratic-parsing findings in the branching PGN reader. Each
// adversarial input must finish quickly. The budget is generous for CI jitter but far below the
// seconds a quadratic or backtracking parser would need at this size.
const BUDGET_MS = 1_000;

function timed(pgn: string): { elapsed: number; error?: string } {
  const started = performance.now();
  try {
    parseVariations(pgn);
    return { elapsed: performance.now() - started };
  } catch (error) {
    return { elapsed: performance.now() - started, error: (error as Error).message };
  }
}

describe('branching PGN reader stays linear on adversarial input', () => {
  it.each([
    ['a long run of annotation suffix marks', '1. e4' + '!'.repeat(200_000)],
    ['a long run of question marks after a move', '1. e4 ' + '?'.repeat(200_000)],
    ['an unterminated brace comment', '1. e4 {' + '{'.repeat(200_000)],
    ['a very long digit run', '1. e4 ' + '9'.repeat(200_000)],
    ['digits followed by many dots', '1. e4 ' + '1'.repeat(100_000) + '.'.repeat(100_000)],
  ])('handles %s quickly', (_label, pgn) => {
    const result = timed(pgn);
    expect(result.elapsed).toBeLessThan(BUDGET_MS);
  });

  it('reads thousands of headers without re-copying the remaining text', () => {
    const headers = Array.from({ length: 20_000 }, (_, index) => `[H${index} "v"]`).join('\n');
    const result = timed(`${headers}\n\n1. e4 *`);
    expect(result.error).toBeUndefined();
    expect(result.elapsed).toBeLessThan(BUDGET_MS);
  });

  it('still reports ordinary errors with a clear message', () => {
    expect(timed('1. e4 ((((e5').error).toBeDefined();
  });
});

describe('PGN headers are plain data', () => {
  it('keeps a header named __proto__ as an own property without touching the prototype', () => {
    const tree = parseVariations('[__proto__ "x"]\n\n1. e4 *');
    expect(Object.prototype.hasOwnProperty.call(tree.headers, '__proto__')).toBe(true);
    expect(({} as Record<string, unknown>).x).toBeUndefined();
    expect(Object.getPrototypeOf({})).toBe(Object.prototype);
  });

  it('reads escaped quotes and a FEN header', () => {
    const tree = parseVariations(
      '[Event "A \\"quoted\\" event"]\n[FEN "8/8/8/8/8/8/8/K6k w - - 0 1"]\n\n*',
    );
    expect(tree.headers.Event).toBe('A "quoted" event');
    expect(tree.startFen).toBe('8/8/8/8/8/8/8/K6k w - - 0 1');
  });
});

describe('annotation suffixes', () => {
  it('turns !, ?, !!, and !? suffixes into NAG values without changing the move', () => {
    const tree = parseVariations('1. e4! d5?? 2. Nf3!? *');
    const moves = tree.root.children[0]!;
    expect(moves.san).toBe('e4');
    expect(moves.nags).toEqual([1]);
    expect(moves.children[0]!.san).toBe('d5');
    expect(moves.children[0]!.nags).toEqual([4]);
    expect(moves.children[0]!.children[0]!.san).toBe('Nf3');
    expect(moves.children[0]!.children[0]!.nags).toEqual([5]);
  });
});

describe('comment syntax after the tokenizer change', () => {
  it('attaches brace and semicolon comments to the preceding move', () => {
    const tree = parseVariations('1. e4 {Good move} e5 ; a line comment\n2. Nf3 *');
    expect(tree.root.children[0]!.comment).toBe('Good move');
    expect(tree.root.children[0]!.children[0]!.comment).toBe('a line comment');
  });

  it('rejects an unterminated brace comment', () => {
    expect(() => parseVariations('1. e4 {never closed')).toThrow('Unable to read');
  });
});
