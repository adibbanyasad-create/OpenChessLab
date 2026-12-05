import { Chess, DEFAULT_POSITION } from 'chess.js';
import { availableParallelism, arch, platform } from 'node:os';
import { randomUUID } from 'node:crypto';
import { LIMITS } from '../shared/limits.js';
import { eloEstimate, sprt } from '../shared/sprt.js';
import type { MatchGame, MatchResult, JobProgress } from '../shared/types.js';
import type { EngineConfig } from './config.js';
import { EngineError } from './errors.js';
import { pickBookMove, type PolyglotBook } from './polyglot.js';
import { UciEngine } from './uci.js';
import { APP_VERSION } from './version.js';

export interface MatchRequest {
  engineA: string;
  engineB: string;
  games: number;
  moveTimeMs: number;
  maxPlies: number;
  openings: string[];
  useBook: boolean;
  threads: number;
  hash: number;
  sprt?: { elo0: number; elo1: number; alpha: number; beta: number };
}

type Progress = (progress: JobProgress) => void;

// Small deterministic generator: a match with the same inputs chooses the same
// book moves, so results can be reproduced.
function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Verdict = {
  outcome: 'win-white' | 'win-black' | 'draw';
  termination: MatchGame['termination'];
};

function gameEnd(chess: Chess): Verdict | undefined {
  if (chess.isCheckmate())
    return {
      outcome: chess.turn() === 'w' ? 'win-black' : 'win-white',
      termination: 'checkmate',
    };
  if (chess.isStalemate()) return { outcome: 'draw', termination: 'stalemate' };
  if (chess.isInsufficientMaterial()) return { outcome: 'draw', termination: 'insufficient' };
  if (chess.isThreefoldRepetition()) return { outcome: 'draw', termination: 'repetition' };
  if (chess.isDraw()) return { outcome: 'draw', termination: 'fifty-move' };
  return undefined;
}

export async function runMatch(
  engines: { a: EngineConfig; b: EngineConfig },
  request: MatchRequest,
  signal: AbortSignal,
  progress: Progress,
  id: string = randomUUID(),
  book?: PolyglotBook,
): Promise<MatchResult> {
  // Matches search by fixed time per move, so depth is recorded as the engine
  // ceiling rather than a search limit.
  const settings = {
    depth: LIMITS.maxDepth,
    threads: request.threads,
    hash: request.hash,
    multiPv: 1,
  };
  const openings = request.openings.length ? request.openings : [DEFAULT_POSITION];
  const a = new UciEngine(engines.a);
  const b = new UciEngine(engines.b);
  const games: MatchGame[] = [];
  try {
    await a.start(settings, signal);
    await b.start(settings, signal);
    for (let index = 0; index < request.games; index++) {
      signal.throwIfAborted();
      // Pairs of games share an opening with colours reversed, which removes
      // most of the opening bias from the comparison.
      const opening = openings[Math.floor(index / 2) % openings.length]!;
      const aIsWhite = index % 2 === 0;
      const whiteEngine = aIsWhite ? a : b;
      const blackEngine = aIsWhite ? b : a;
      const random = seededRandom(index + 1);
      await a.newGame(signal);
      await b.newGame(signal);
      const chess = new Chess(opening);
      const moves: string[] = [];
      let bookPlies = 0;
      let inBook = Boolean(request.useBook && book);
      let verdict: Verdict | undefined;
      for (;;) {
        signal.throwIfAborted();
        verdict = gameEnd(chess);
        if (verdict) break;
        if (moves.length >= request.maxPlies) {
          verdict = { outcome: 'draw', termination: 'max-plies' };
          break;
        }
        const mover = chess.turn() === 'w' ? whiteEngine : blackEngine;
        let uci: string | undefined;
        if (inBook && book) {
          const bookMove = pickBookMove(book.movesFor(chess.fen()), random);
          if (bookMove) {
            uci = bookMove.uci;
            bookPlies++;
          } else {
            inBook = false;
          }
        }
        uci ??= await mover.bestMove(chess.fen(), signal, request.moveTimeMs);
        const made = chess.move({
          from: uci.slice(0, 2),
          to: uci.slice(2, 4),
          promotion: uci[4],
        });
        if (!made) throw new EngineError('An engine returned a move that is not legal.');
        moves.push(uci);
        progress({
          completed: index,
          total: request.games,
          message: `Game ${index + 1} of ${request.games}: ${moves.length} plies`,
        });
      }
      const winner = verdict!.outcome;
      const aWon = (winner === 'win-white') === aIsWhite && winner !== 'draw';
      const aLost = winner !== 'draw' && !aWon;
      games.push({
        index: index + 1,
        whiteEngineId: (aIsWhite ? engines.a : engines.b).id,
        blackEngineId: (aIsWhite ? engines.b : engines.a).id,
        outcome: aWon ? 'a' : aLost ? 'b' : 'draw',
        termination: verdict!.termination,
        opening,
        bookPlies,
        plies: moves.length,
        moves,
      });
      progress({
        completed: index + 1,
        total: request.games,
        message: `Finished game ${index + 1} of ${request.games}`,
      });
    }
  } finally {
    await Promise.all([a.close(), b.close()]);
  }
  const wins = games.filter((game) => game.outcome === 'a').length;
  const losses = games.filter((game) => game.outcome === 'b').length;
  const draws = games.length - wins - losses;
  const outcomes = { wins, draws, losses };
  return {
    id,
    appVersion: APP_VERSION,
    createdAt: new Date().toISOString(),
    engineA: engines.a.id,
    engineB: engines.b.id,
    settings: { ...settings, moveTimeMs: request.moveTimeMs, maxPlies: request.maxPlies },
    games,
    score: {
      wins,
      draws,
      losses,
      a: wins + draws / 2,
      b: losses + draws / 2,
    },
    elo: eloEstimate(outcomes),
    sprt: request.sprt && games.length ? sprt(outcomes, request.sprt) : null,
    environment: {
      platform: platform(),
      arch: arch(),
      cpus: availableParallelism(),
      node: process.version,
    },
  };
}
