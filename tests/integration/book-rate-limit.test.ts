import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/server/app';
import { DEFAULT_POSITION } from '../../src/shared/chess';

// This app keeps rate limiting on, unlike the other integration apps, so the per-route limit is
// exercised. The browsing limit is 120 per minute; the 121st request in a minute is refused.
let app: Awaited<ReturnType<typeof createApp>>;

beforeAll(async () => {
  app = await createApp({ rateLimit: true });
});
afterAll(async () => {
  await app.close();
});

describe('browsing routes are rate limited', () => {
  it('refuses requests beyond the per-route limit with 429', async () => {
    const statuses: number[] = [];
    for (let index = 0; index < 125; index++) {
      const response = await app.inject({
        method: 'GET',
        url: '/api/book',
        query: { fen: DEFAULT_POSITION },
      });
      statuses.push(response.statusCode);
    }
    expect(statuses.slice(0, 120).every((status) => status === 200)).toBe(true);
    expect(statuses).toContain(429);
  });
});
