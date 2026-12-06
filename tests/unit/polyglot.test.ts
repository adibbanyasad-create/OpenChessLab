import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  PolyglotBook,
  decodePolyglotMove,
  pickBookMove,
  polyglotKey,
} from '../../src/server/polyglot';
import { DEFAULT_POSITION } from '../../src/shared/chess';

const START = DEFAULT_POSITION;
const encodeMove = (from: string, to: string, promotion = 0) => {
  const f = (s: string) => s.charCodeAt(0) - 97;
  const r = (s: string) => Number(s[1]) - 1;
  return f(to) | (r(to) << 3) | (f(from) << 6) | (r(from) << 9) | (promotion << 12);
};

describe('Polyglot hashing', () => {
  it('matches the published key for the start position', () => {
    expect(polyglotKey(START).toString(16).padStart(16, '0')).toBe('463b96181691fc9c');
  });

  // Reference keys computed independently with python-chess 1.2.0 (chess.polyglot.zobrist_hash).
  it.each([
    [
      'after 1. e4 with an unused en-passant square',
      'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1',
      '823c9b50fd114196',
    ],
    [
      'after 1. e4 d5 with a legal en-passant capture',
      'rnbqkbnr/ppp1pppp/8/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 3',
      '826057c0f6443c7c',
    ],
    [
      'a dense middlegame with all castling rights',
      'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1',
      'c3ce103f01d15e1d',
    ],
    [
      'a promotion-heavy endgame',
      'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1',
      '297175ba443b0558',
    ],
    ['black to move with one castling right', '4k3/8/8/8/8/8/8/4K2R b K - 0 1', '4609f3578d3e9835'],
  ])('agrees with python-chess for %s', (_label, fen, expected) => {
    expect(polyglotKey(fen).toString(16).padStart(16, '0')).toBe(expected);
  });

  it('decodes promotions and ordinary moves', () => {
    expect(decodePolyglotMove(encodeMove('e2', 'e4'))).toBe('e2e4');
    expect(decodePolyglotMove(encodeMove('e7', 'e8', 4))).toBe('e7e8q');
  });
});

describe('Polyglot book files', () => {
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'ocl-book-'));
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  // Writes a book sorted by key, as the format requires. Entries are synthetic test data.
  async function writeBook(entries: { key: bigint; move: number; weight: number }[]) {
    const sorted = [...entries].sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
    const buffer = Buffer.alloc(sorted.length * 16);
    sorted.forEach((entry, index) => {
      buffer.writeBigUInt64BE(entry.key, index * 16);
      buffer.writeUInt16BE(entry.move, index * 16 + 8);
      buffer.writeUInt16BE(entry.weight, index * 16 + 10);
    });
    const path = join(dir, 'test.bin');
    await writeFile(path, buffer);
    return path;
  }

  it('returns legal moves for a position ordered by weight, with shares', async () => {
    const key = polyglotKey(START);
    const path = await writeBook([
      { key, move: encodeMove('e2', 'e4'), weight: 30 },
      { key, move: encodeMove('d2', 'd4'), weight: 10 },
      // An illegal entry in this position must be ignored, not offered.
      { key, move: encodeMove('e2', 'e5'), weight: 500 },
    ]);
    const book = PolyglotBook.open(path);
    try {
      const moves = book.movesFor(START);
      expect(moves.map((move) => move.uci)).toEqual(['e2e4', 'd2d4']);
      expect(moves[0]!.share).toBeCloseTo(0.75);
      expect(moves[0]!.san).toBe('e4');
    } finally {
      book.close();
    }
  });

  it('finds the right entries in a larger book by binary search', async () => {
    const key = polyglotKey(START);
    const noise = Array.from({ length: 200 }, (_, index) => ({
      key: BigInt(index) * 0x0101010101010101n + 7n,
      move: encodeMove('a2', 'a3'),
      weight: 1,
    }));
    const path = await writeBook([...noise, { key, move: encodeMove('g1', 'f3'), weight: 9 }]);
    const book = PolyglotBook.open(path);
    try {
      expect(book.lookup(key)).toHaveLength(1);
      expect(book.lookup(key)[0]!.weight).toBe(9);
      expect(book.lookup(12345n)).toEqual([]);
    } finally {
      book.close();
    }
  });

  it('decodes castling written in the Polyglot king-takes-rook form', async () => {
    const fen = '4k3/8/8/8/8/8/8/4K2R w K - 0 1';
    const path = await writeBook([
      { key: polyglotKey(fen), move: encodeMove('e1', 'h1'), weight: 4 },
    ]);
    const book = PolyglotBook.open(path);
    try {
      expect(book.movesFor(fen)).toMatchObject([{ uci: 'e1g1', san: 'O-O' }]);
    } finally {
      book.close();
    }
  });

  it('refuses files that cannot be Polyglot books', async () => {
    const path = join(dir, 'bad.bin');
    await writeFile(path, Buffer.alloc(17));
    expect(() => PolyglotBook.open(path)).toThrow('not a valid Polyglot file');
    expect(() => PolyglotBook.open(join(dir, 'missing.bin'))).toThrow('Unable to open');
  });

  it('chooses weighted moves deterministically from an injected random source', () => {
    const moves = [
      { uci: 'e2e4', san: 'e4', weight: 3, share: 0.75 },
      { uci: 'd2d4', san: 'd4', weight: 1, share: 0.25 },
    ];
    expect(pickBookMove(moves, () => 0)?.uci).toBe('e2e4');
    expect(pickBookMove(moves, () => 0.99)?.uci).toBe('d2d4');
    expect(pickBookMove([], () => 0)).toBeUndefined();
  });
});
