import { describe, expect, it } from 'vitest';
import { VISITOR } from '../../test/requests';
import { visitorKey } from './visitorKey';

const SALT = 'test-salt-0123456789abcdef0123456789abcdef';

describe('visitorKey', () => {
  it('is the HMAC-SHA-256 of the token under the salt, as lower-case hex', async () => {
    const key = await visitorKey(VISITOR, SALT);
    expect(key).toMatch(/^[0-9a-f]{64}$/);
    // RFC 2104's construction, checked against the published HMAC-SHA-256 example.
    expect(await visitorKey('The quick brown fox jumps over the lazy dog', 'key')).toBe(
      'f7bc83f430538424b13298e6aa6fb143ef4d59a14946175997479dbc2d1a3cd8',
    );
  });

  it('differs under another salt, and never contains the token', async () => {
    const one = await visitorKey(VISITOR, SALT);
    const other = await visitorKey(VISITOR, `${SALT}x`);
    expect(other).not.toBe(one);
    for (const key of [one, other]) {
      expect(key).not.toContain(VISITOR);
      expect(key).not.toContain(VISITOR.replaceAll('-', ''));
    }
    expect(await visitorKey(VISITOR, SALT)).toBe(one);
  });
});
