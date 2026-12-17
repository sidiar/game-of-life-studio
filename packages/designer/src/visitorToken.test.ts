import { describe, expect, it } from 'vitest';
import { VisitorTokenSchema } from './visitorToken';

describe('VisitorTokenSchema', () => {
  it('accepts a UUID v4, as crypto.randomUUID() mints it', () => {
    expect(VisitorTokenSchema.safeParse('3f2b8c1e-9a4d-4b6e-8f10-2c3d4e5f6a7b').success).toBe(true);
  });

  it.each([
    ['missing', undefined],
    ['empty', ''],
    ['not a UUID', 'visitor-1'],
    ['a UUID v1', '3f2b8c1e-9a4d-1b6e-8f10-2c3d4e5f6a7b'],
    ['a UUID v4 with a bad variant', '3f2b8c1e-9a4d-4b6e-cf10-2c3d4e5f6a7b'],
    ['not a string', 42],
  ])('rejects %s, so the endpoint can answer rate_limited before the full parse', (_l, token) => {
    expect(VisitorTokenSchema.safeParse(token).success).toBe(false);
  });
});
