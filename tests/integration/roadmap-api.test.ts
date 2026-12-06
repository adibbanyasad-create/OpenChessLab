import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/server/app';
import { loadConfig } from '../../src/server/config';
import { polyglotKey } from '../../src/server/polyglot';
import { DEFAULT_POSITION } from '../../src/shared/chess';
import type { Job, MatchResult, ReviewResult } from '../../src/shared/types';

let app: Awaited<ReturnType<typeof createApp>>;
let bookDir: string;
let bookApp: Awaited<ReturnType<typeof createApp>> | undefined;

beforeAll(async () => {
  app = await createApp({ rateLimit: false });
  bookDir = await mkdtemp(join(tmpdir(), 'ocl-api-book-'));
});

afterAll(async () => {
  await bookApp?.close();
  await app.close();
  await rm(bookDir, { recursive: true, force: true });
});

async function finish<T extends Job['result']>(
  id: string,
  server = app,
): Promise<Job<NonNullable<T>>> {
  for (let attempt = 0; attempt < 600; attempt++) {
    const response = await server.inject({ method: 'GET', url: `/api/jobs/${id}` });
    const job = response.json<Job<NonNullable<T>>>();
    if (job.status !== 'running') return job;
    await wait(50);
  }
  throw new Error('Job did not finish in time.');
}

describe('content security policy', () => {
  it('lets the page reach only the two online-import origins besides itself', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/health',
      headers: { host: 'localhost' },
    });
    const policy = response.headers['content-security-policy'] as string;
    expect(policy).toContain("connect-src 'self' https://api.chess.com https://lichess.org");
    expect(policy).not.toContain('connect-src * ');
  });
});

describe('option discovery shares engine admission', () => {
  it('refuses option discovery while a benchmark is running', async () => {
    const created = await app.inject({
      method: 'POST',
      url: '/api/benchmarks',
      payload: {
        engineIds: ['stockfish-lite'],
        positions: [{ name: 'Start', fen: DEFAULT_POSITION }],
        depth: 12,
        threads: 1,
        hash: 16,
        multiPv: 1,
      },
    });
    expect(created.statusCode).toBe(202);
    const job = created.json<Job>();
    const probe = await app.inject({ method: 'GET', url: '/api/engines/stockfish-lite/options' });
    expect(probe.statusCode).toBe(409);
    expect(probe.json().error).toContain('Benchmarks run in isolation');
    await app.inject({ method: 'DELETE', url: `/api/jobs/${job.id}` });
    const after = await app.inject({ method: 'GET', url: '/api/engines/stockfish-lite/options' });
    expect(after.statusCode).toBe(200);
  });
});

describe('review warnings', () => {
  it('reports engine warnings from the review instead of an empty list', async () => {
    const created = await app.inject({
      method: 'POST',
      url: '/api/reviews',
      payload: {
        pgn: '1. e4 e5 2. Nf3 Nc6 *',
        engineId: 'stockfish-lite',
        depth: 4,
        threads: 1,
        hash: 16,
        options: { NoSuchOption: 3 },
      },
    });
    const job = await finish<ReviewResult>(created.json<Job>().id);
    expect(job.status).toBe('completed');
    expect(job.result?.warnings?.some((warning) => warning.includes('NoSuchOption'))).toBe(true);
  });
});

describe('engine gauntlets', () => {
  it('runs a short match and reports the record, Elo, and SPRT decision', async () => {
    const created = await app.inject({
      method: 'POST',
      url: '/api/matches',
      payload: {
        engineA: 'stockfish-lite',
        engineB: 'stockfish-lite',
        games: 2,
        moveTimeMs: 20,
        maxPlies: 20,
        sprt: { elo0: 0, elo1: 10 },
      },
    });
    expect(created.statusCode).toBe(202);
    const job = await finish<MatchResult>(created.json<Job>().id);
    expect(job.status).toBe('completed');
    const match = job.result as MatchResult;
    expect(match.games).toHaveLength(2);
    expect(match.games[0]!.whiteEngineId).toBe('stockfish-lite');
    expect(match.games[1]!.whiteEngineId).toBe('stockfish-lite');
    expect(match.score.wins + match.score.draws + match.score.losses).toBe(2);
    expect(match.score.a + match.score.b).toBe(2);
    expect(['accept-h0', 'accept-h1', 'continue']).toContain(match.sprt?.decision);
    expect(match.games.every((game) => game.plies <= 20)).toBe(true);
  });

  it('refuses a match that could exceed the engine-time budget', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/matches',
      payload: {
        engineA: 'stockfish-lite',
        engineB: 'stockfish-lite',
        games: 200,
        maxPlies: 400,
        moveTimeMs: 5000,
      },
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().error).toContain('engine-time budget');
  });

  it('refuses book exits when no book is configured', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/matches',
      payload: { engineA: 'stockfish-lite', engineB: 'stockfish-lite', useBook: true },
    });
    expect(response.statusCode).toBe(409);
    const book = await app.inject({
      method: 'GET',
      url: '/api/book',
      query: { fen: DEFAULT_POSITION },
    });
    expect(book.json()).toEqual({ configured: false, moves: [] });
  });
});

describe('opening books and book-driven matches', () => {
  it('serves book moves and uses them for match openings', async () => {
    const path = join(bookDir, 'start.bin');
    const entry = Buffer.alloc(16);
    entry.writeBigUInt64BE(polyglotKey(DEFAULT_POSITION), 0);
    // e2e4: from e2 (file 4, rank 1) to e4 (file 4, rank 3).
    entry.writeUInt16BE(4 | (3 << 3) | (4 << 6) | (1 << 9), 8);
    entry.writeUInt16BE(10, 10);
    await writeFile(path, entry);
    bookApp = await createApp({
      rateLimit: false,
      config: { ...loadConfig(), polyglotBookPath: path },
    });

    const book = await bookApp.inject({
      method: 'GET',
      url: '/api/book',
      query: { fen: DEFAULT_POSITION },
    });
    expect(book.json()).toMatchObject({
      configured: true,
      moves: [{ uci: 'e2e4', san: 'e4', weight: 10, share: 1 }],
    });

    const created = await bookApp.inject({
      method: 'POST',
      url: '/api/matches',
      payload: {
        engineA: 'stockfish-lite',
        engineB: 'stockfish-lite',
        games: 1,
        moveTimeMs: 20,
        maxPlies: 20,
        useBook: true,
        openings: [DEFAULT_POSITION],
      },
    });
    const job = await finish<MatchResult>(created.json<Job>().id, bookApp);
    expect(job.status).toBe('completed');
    const game = (job.result as MatchResult).games[0]!;
    expect(game.bookPlies).toBeGreaterThan(0);
    expect(game.moves[0]).toBe('e2e4');
  });
});

describe('branching PGN endpoint', () => {
  it('returns the variation tree and rejects invalid movetext', async () => {
    const ok = await app.inject({
      method: 'POST',
      url: '/api/variations/parse',
      payload: { pgn: '1. e4 e5 (1... c5) 2. Nf3 $1 *' },
    });
    expect(ok.statusCode).toBe(200);
    const tree = ok.json();
    expect(tree.root.children[0].children).toHaveLength(2);
    const bad = await app.inject({
      method: 'POST',
      url: '/api/variations/parse',
      payload: { pgn: '1. e5 *' },
    });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error).toContain('not legal');
  });
});
