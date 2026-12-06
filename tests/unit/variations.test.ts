import { describe, expect, it } from 'vitest';
import {
  addMove,
  countNodes,
  mainLine,
  nagFromSymbol,
  nagSymbol,
  parseVariations,
  serializeVariations,
} from '../../src/shared/variations';
import { DEFAULT_POSITION } from '../../src/shared/chess';

const SAMPLE = `[Event "Study"]
[Result "*"]

1. e4 e5 (1... c5 2. Nf3 d6) 2. Nf3 $1 {good development} Nc6!? *`;

describe('branching PGN with annotations', () => {
  it('keeps the main line and the alternative line as sibling branches', () => {
    const tree = parseVariations(SAMPLE);
    expect(mainLine(tree).map((node) => node.san)).toEqual(['e4', 'e5', 'Nf3', 'Nc6']);
    const e4 = tree.root.children[0]!;
    expect(e4.children.map((node) => node.san)).toEqual(['e5', 'c5']);
    expect(e4.children[1]!.children[0]!.san).toBe('Nf3');
    expect(e4.children[1]!.children[0]!.children[0]!.san).toBe('d6');
  });

  it('reads NAG values, symbol suffixes, and brace comments on the right move', () => {
    const tree = parseVariations(SAMPLE);
    const line = mainLine(tree);
    expect(line[2]!.nags).toEqual([1]);
    expect(line[2]!.comment).toBe('good development');
    expect(line[3]!.nags).toEqual([5]);
    expect(line[3]!.san).toBe('Nc6');
    expect(tree.result).toBe('*');
  });

  it('supports semicolon comments, root comments, and $n glyphs', () => {
    const tree = parseVariations('{Opening idea} 1. d4 $3 ; strong central pawn\nd5 *');
    expect(tree.root.comment).toBe('Opening idea');
    expect(mainLine(tree)[0]!.nags).toEqual([3]);
    expect(mainLine(tree)[0]!.comment).toBe('strong central pawn');
  });

  it('serialises a tree back to PGN that parses to the same moves', () => {
    const tree = parseVariations(SAMPLE);
    const text = serializeVariations(tree);
    expect(text).toContain('(1... c5 2. Nf3 d6)');
    expect(text).toContain('$1');
    const again = parseVariations(text);
    expect(mainLine(again).map((node) => node.san)).toEqual(['e4', 'e5', 'Nf3', 'Nc6']);
    expect(countNodes(again.root)).toBe(countNodes(tree.root));
  });

  it('numbers black-to-move starts correctly', () => {
    const fen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1';
    const tree = parseVariations(`[FEN "${fen}"]\n[SetUp "1"]\n\n1... e5 2. Nf3 *`);
    expect(serializeVariations(tree)).toContain('1... e5 2. Nf3');
  });

  it('gives each move the position it creates', () => {
    const tree = parseVariations('1. e4 *');
    expect(
      mainLine(tree)[0]!.fen.startsWith('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b'),
    ).toBe(true);
    expect(tree.startFen).toBe(DEFAULT_POSITION);
  });
});

describe('malformed or unsafe PGN', () => {
  it.each([
    ['an illegal move', '1. e5 *'],
    ['a closing parenthesis with nothing open', '1. e4 ) *'],
    ['an unclosed variation', '1. e4 e5 (1... c5 *'],
    ['a variation with no move before it', '( 1. e4 ) *'],
    ['a NAG beyond the PGN range', '1. e4 $300 *'],
    ['an invalid FEN header', '[FEN "not a fen"]\n[SetUp "1"]\n\n1. e4 *'],
  ])('rejects %s', (_label, pgn) => {
    expect(() => parseVariations(pgn)).toThrow();
  });

  it('limits variation nesting depth', () => {
    const deep = `1. e4 ${'(1. d4 '.repeat(70)}${')'.repeat(70)} *`;
    expect(() => parseVariations(deep)).toThrow('nested too deeply');
  });
});

describe('editing a tree', () => {
  it('adds a legal move once and reuses it on repeat input', () => {
    const tree = parseVariations('1. e4 *');
    // e4 has no replies yet, so the first reply is its first child.
    const first = addMove(tree, [0], 'c5');
    expect(first.path).toEqual([0, 0]);
    const second = addMove(first.tree, [0], 'c5');
    expect(second.path).toEqual([0, 0]);
    expect(tree.root.children[0]!.children).toHaveLength(1);
  });

  it('rejects illegal moves and unknown positions', () => {
    const tree = parseVariations('1. e4 *');
    // Ke2 is not reachable by Black's king from e8, so it is illegal here.
    expect(() => addMove(tree, [0], 'Ke2')).toThrow('not legal');
    expect(() => addMove(tree, [9], 'd5')).toThrow('not in this tree');
  });
});

describe('NAG symbols', () => {
  it('maps the six standard annotation symbols both ways', () => {
    for (const [value, symbol] of [
      [1, '!'],
      [2, '?'],
      [3, '!!'],
      [4, '??'],
      [5, '!?'],
      [6, '?!'],
    ] as const) {
      expect(nagSymbol(value)).toBe(symbol);
      expect(nagFromSymbol(symbol)).toBe(value);
    }
    expect(nagSymbol(99)).toBeUndefined();
  });
});
