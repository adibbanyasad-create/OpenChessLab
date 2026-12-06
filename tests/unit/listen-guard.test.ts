import { describe, expect, it } from 'vitest';
import { assertListenAllowed } from '../../src/server/config';

describe('remote listening guard', () => {
  it('allows loopback addresses without a token', () => {
    for (const host of ['127.0.0.1', 'localhost', '::1'])
      expect(() => assertListenAllowed({ host }, {})).not.toThrow();
  });

  it('refuses a wildcard or LAN address with no token and no acknowledgement', () => {
    expect(() => assertListenAllowed({ host: '0.0.0.0' }, {})).toThrow('Refusing to listen');
    expect(() => assertListenAllowed({ host: '192.168.1.20' }, {})).toThrow(
      'OPENCHESSLAB_API_TOKEN',
    );
  });

  it('allows a remote address when a token is set or the risk is acknowledged', () => {
    expect(() =>
      assertListenAllowed({ host: '0.0.0.0', apiToken: 'x'.repeat(24) }, {}),
    ).not.toThrow();
    expect(() =>
      assertListenAllowed({ host: '0.0.0.0' }, { OPENCHESSLAB_ALLOW_UNAUTHENTICATED_REMOTE: '1' }),
    ).not.toThrow();
    expect(() =>
      assertListenAllowed(
        { host: '0.0.0.0' },
        { OPENCHESSLAB_ALLOW_UNAUTHENTICATED_REMOTE: 'true' },
      ),
    ).toThrow();
  });
});
