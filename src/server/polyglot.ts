import { Chess, type Square } from 'chess.js';
import { closeSync, fstatSync, openSync, readSync } from 'node:fs';
import { POLYGLOT_RANDOM } from '../shared/polyglot-random.js';
import { EngineError } from './errors.js';

// Polyglot (.bin) opening books: 16-byte big-endian entries (key, move, weight,
// learn) sorted by key. The book is read by binary search, so large books are
// never loaded into memory.

const RANDOM = POLYGLOT_RANDOM.map((value) => BigInt(value));
const ENTRY_BYTES = 16;
const MAX_ENTRIES_PER_KEY = 64;
const PIECE_ORDER: Record<string, number> = { p: 0, n: 1, b: 2, r: 3, q: 4, k: 5 };
const PROMOTIONS = ['n', 'b', 'r', 'q'];

export function polyglotKey(fen: string): bigint {
  const chess = new Chess(fen);
  let key = 0n;
  const board = chess.board();
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const piece = board[row]![col];
      if (!piece) continue;
      // Polyglot piece kinds: black pawn 0, white pawn 1, black knight 2, ... king 11.
      const kind = PIECE_ORDER[piece.type]! * 2 + (piece.color === 'w' ? 1 : 0);
      const rank = 7 - row;
      key ^= RANDOM[64 * kind + 8 * rank + col]!;
    }
  }
  const rights = fen.split(' ')[2] ?? '-';
  if (rights.includes('K')) key ^= RANDOM[768]!;
  if (rights.includes('Q')) key ^= RANDOM[769]!;
  if (rights.includes('k')) key ^= RANDOM[770]!;
  if (rights.includes('q')) key ^= RANDOM[771]!;
  // Polyglot hashes an en-passant file only when a capture is actually legal.
  const enPassant = chess.moves({ verbose: true }).find((move) => move.flags.includes('e'));
  if (enPassant) key ^= RANDOM[772 + enPassant.to.charCodeAt(0) - 97]!;
  if (chess.turn() === 'w') key ^= RANDOM[780]!;
  return key;
}

export interface BookEntry {
  key: bigint;
  move: number;
  weight: number;
  learn: number;
}

/** Decodes the 16-bit Polyglot move into UCI, without castling conversion. */
export function decodePolyglotMove(move: number): string {
  const file = (shift: number) => String.fromCharCode(97 + ((move >> shift) & 7));
  const rank = (shift: number) => String(1 + ((move >> shift) & 7));
  const promotion = (move >> 12) & 7;
  return (
    file(6) + rank(9) + file(0) + rank(3) + (promotion > 0 ? (PROMOTIONS[promotion - 1] ?? '') : '')
  );
}

// Polyglot encodes castling as the king capturing its own rook.
const CASTLING_TARGETS: Record<string, string> = {
  e1h1: 'e1g1',
  e1a1: 'e1c1',
  e8h8: 'e8g8',
  e8a8: 'e8c8',
};

export interface BookMove {
  uci: string;
  san: string;
  weight: number;
  /** Share of the position's total book weight, from 0 to 1. */
  share: number;
}

export class PolyglotBook {
  private constructor(
    private readonly fd: number,
    readonly entries: number,
  ) {}

  static open(path: string): PolyglotBook {
    let fd: number | undefined;
    try {
      fd = openSync(path, 'r');
      const size = fstatSync(fd).size;
      if (size === 0 || size % ENTRY_BYTES !== 0 || size > 2 ** 40)
        throw new EngineError('The opening book is not a valid Polyglot file.');
      const book = new PolyglotBook(fd, size / ENTRY_BYTES);
      fd = undefined;
      return book;
    } catch (error) {
      if (error instanceof EngineError) throw error;
      throw new EngineError('Unable to open the configured opening book.');
    } finally {
      if (fd !== undefined) closeSync(fd);
    }
  }

  close(): void {
    closeSync(this.fd);
  }

  private read(index: number): BookEntry {
    const buffer = Buffer.alloc(ENTRY_BYTES);
    const read = readSync(this.fd, buffer, 0, ENTRY_BYTES, index * ENTRY_BYTES);
    if (read !== ENTRY_BYTES) throw new EngineError('The opening book changed while it was read.');
    return {
      key: buffer.readBigUInt64BE(0),
      move: buffer.readUInt16BE(8),
      weight: buffer.readUInt16BE(10),
      learn: buffer.readUInt32BE(12),
    };
  }

  /** Entries for one key, found by binary search over the sorted file. */
  lookup(key: bigint): BookEntry[] {
    let low = 0;
    let high = this.entries;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (this.read(middle).key < key) low = middle + 1;
      else high = middle;
    }
    const found: BookEntry[] = [];
    for (let index = low; index < this.entries && found.length < MAX_ENTRIES_PER_KEY; index++) {
      const entry = this.read(index);
      if (entry.key !== key) break;
      found.push(entry);
    }
    return found;
  }

  /** Legal book moves for a position, merged by move and sorted by weight. */
  movesFor(fen: string): BookMove[] {
    const chess = new Chess(fen);
    const legal = new Map(
      chess
        .moves({ verbose: true })
        .map((move) => [move.from + move.to + (move.promotion ?? ''), move.san]),
    );
    const merged = new Map<string, number>();
    for (const entry of this.lookup(polyglotKey(fen))) {
      let uci = decodePolyglotMove(entry.move);
      // Only a king can castle; any other piece moving e1->h1 is a real capture.
      if (chess.get(uci.slice(0, 2) as Square)?.type === 'k') uci = CASTLING_TARGETS[uci] ?? uci;
      if (!legal.has(uci)) continue;
      merged.set(uci, (merged.get(uci) ?? 0) + entry.weight);
    }
    const total = [...merged.values()].reduce((sum, weight) => sum + weight, 0);
    if (total === 0) return [];
    return [...merged]
      .map(([uci, weight]) => ({
        uci,
        san: legal.get(uci)!,
        weight,
        share: weight / total,
      }))
      .sort((a, b) => b.weight - a.weight || a.uci.localeCompare(b.uci));
  }
}

/** Weighted choice with an injected random source, so matches can be reproduced. */
export function pickBookMove(moves: BookMove[], random: () => number): BookMove | undefined {
  const total = moves.reduce((sum, move) => sum + move.weight, 0);
  if (total <= 0) return undefined;
  let target = random() * total;
  for (const move of moves) {
    target -= move.weight;
    if (target < 0) return move;
  }
  return moves[moves.length - 1];
}
