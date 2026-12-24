import { describe, expect, it } from 'vitest';
import {
  corsHeaders,
  parseAllowedOrigins,
  PREFLIGHT_MAX_AGE_SECONDS,
  preflightHeaders,
} from './cors';

describe('parseAllowedOrigins', () => {
  it('keeps exact origins, trimmed', () => {
    expect([
      ...parseAllowedOrigins(
        ' https://game-of-life-studio.com , https://www.game-of-life-studio.com',
      ),
    ]).toEqual(['https://game-of-life-studio.com', 'https://www.game-of-life-studio.com']);
  });

  it.each([
    ['missing', undefined],
    ['empty', ''],
    ['only separators', ' , ,'],
    ['malformed', 'not a url,game-of-life-studio.com'],
    // A `vars` entry can be any JSON value: it must allow nothing, never throw.
    ['a list, not a string', ['http://localhost:3000']],
    ['a number', 3000],
    ['null', null],
  ])('allows nothing when the value is %s', (_label, raw) => {
    expect(parseAllowedOrigins(raw).size).toBe(0);
  });

  it.each([
    ['a wildcard', '*'],
    ['null', 'null'],
    ['a path', 'https://game-of-life-studio.com/app'],
    ['a trailing slash', 'https://game-of-life-studio.com/'],
    ['a pattern', 'https://*.game-of-life-studio.com'],
    ['an upper-case host (not what a browser sends)', 'https://Game-Of-Life-Studio.com'],
  ])('rejects %s and keeps the valid entries beside it', (_label, entry) => {
    expect([...parseAllowedOrigins(`${entry},http://localhost:3000`)]).toEqual([
      'http://localhost:3000',
    ]);
  });
});

describe('the CORS headers', () => {
  it('echo the origin and never send credentials', () => {
    expect(corsHeaders('http://localhost:3000')).toEqual({
      'Access-Control-Allow-Origin': 'http://localhost:3000',
    });
  });

  it('answer a preflight with the methods, the header and a max age', () => {
    expect(preflightHeaders('http://localhost:3000')).toEqual({
      'Access-Control-Allow-Origin': 'http://localhost:3000',
      'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '86400',
    });
    expect(PREFLIGHT_MAX_AGE_SECONDS).toBe(86_400);
  });
});
