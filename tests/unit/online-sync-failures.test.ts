import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchChessComGames } from '../../src/client/onlineSync';

const game = (id: number) => ({
  url: `https://www.chess.com/game/live/${id}`,
  pgn: `[Event "Live"]\n\n1. e4 e5 1-0`,
  end_time: 1_700_000_000 + id,
  time_class: 'rapid',
  white: { username: 'alice', rating: 1500, result: 'win' },
  black: { username: 'bob', rating: 1490, result: 'checkmated' },
});

describe('online sync failure reporting', () => {
  const original = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = original;
    vi.restoreAllMocks();
  });

  it('reports a total archive failure instead of an empty account', async () => {
    globalThis.fetch = vi.fn().mockRejectedValue(new TypeError('network down')) as typeof fetch;
    await expect(fetchChessComGames('alice')).rejects.toThrow('could not be reached');
  });

  it('keeps the games it could load when only one archive fails', async () => {
    const archives = [
      'https://api.chess.com/pub/player/alice/games/2026/10',
      'https://api.chess.com/pub/player/alice/games/2026/11',
    ];
    globalThis.fetch = vi.fn().mockImplementation((url: string) => {
      if (url.endsWith('/games/archives'))
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve({ archives }),
        });
      if (url.endsWith('/2026/11'))
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve({ games: [game(1)] }),
        });
      return Promise.resolve({ ok: false, status: 503, json: () => Promise.resolve({}) });
    }) as typeof fetch;
    const games = await fetchChessComGames('alice', 5);
    expect(games).toHaveLength(1);
    expect(games[0]!.result).toBe('1-0');
  });

  it('returns an honest empty list for an account with no archives', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.resolve({ archives: [] }),
    }) as typeof fetch;
    await expect(fetchChessComGames('alice')).resolves.toEqual([]);
  });
});
