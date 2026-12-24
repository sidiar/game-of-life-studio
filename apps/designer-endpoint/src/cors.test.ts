import { describe, expect, it } from 'vitest';
import {
  corsHeaders,
  isAllowedOrigin,
  isLocalhostOrigin,
  parseAllowedOrigins,
  parseAnyLocalhostPort,
  parseOriginPolicy,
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

// Any localhost port, development only (owner decision, Sidiar, 2026-12-24).
describe('isLocalhostOrigin', () => {
  it.each([
    'http://localhost',
    'http://localhost:3000',
    'http://localhost:5173',
    'http://localhost:1',
  ])('recognises %s', (origin) => {
    expect(isLocalhostOrigin(origin)).toBe(true);
  });

  it.each([
    ['a lookalike host', 'http://localhost.evil.example'],
    ['a lookalike host with a port', 'http://localhost.evil.example:3000'],
    ['a subdomain', 'http://evil.localhost:3000'],
    ['https', 'https://localhost:3000'],
    ['the loopback address', 'http://127.0.0.1:3000'],
    ['IPv6 loopback', 'http://[::1]:3000'],
    ['a path', 'http://localhost:3000/app'],
    ['a trailing slash', 'http://localhost:3000/'],
    ['credentials', 'http://user@localhost:3000'],
    ['upper case (not what a browser sends)', 'http://LOCALHOST:3000'],
    ['the default port written out (not what a browser sends)', 'http://localhost:80'],
    ['not a URL', 'localhost:3000'],
    ['null', 'null'],
    ['a trailing dot on the host', 'http://localhost.:3000'],
    ['an empty port', 'http://localhost:'],
    ['a zero-padded port', 'http://localhost:03000'],
    ['a port out of range', 'http://localhost:99999'],
    ['a query', 'http://localhost:3000?x=1'],
    ['a fragment', 'http://localhost:3000#x'],
    ['a second authority after @', 'http://localhost:3000@evil.example'],
    ['surrounding whitespace', ' http://localhost:3000 '],
    ['the empty string', ''],
  ])('refuses %s', (_label, origin) => {
    expect(isLocalhostOrigin(origin)).toBe(false);
  });
});

describe('parseAnyLocalhostPort', () => {
  it('is on for the exact string "true" only', () => {
    expect(parseAnyLocalhostPort('true')).toBe(true);
    for (const raw of [undefined, '', 'TRUE', 'yes', '1', true, 1, null]) {
      expect(parseAnyLocalhostPort(raw)).toBe(false);
    }
  });
});

describe('isAllowedOrigin', () => {
  const production = parseOriginPolicy({ ALLOWED_ORIGINS: 'https://game-of-life-studio.com' });
  const development = parseOriginPolicy({
    ALLOWED_ORIGINS: '',
    ALLOW_ANY_LOCALHOST_PORT: 'true',
  });

  it('matches exact entries by string equality', () => {
    expect(isAllowedOrigin(production, 'https://game-of-life-studio.com')).toBe(true);
    expect(isAllowedOrigin(production, 'https://game-of-life-studio.com.evil.example')).toBe(false);
  });

  it('allows no localhost origin unless the switch is on', () => {
    expect(isAllowedOrigin(production, 'http://localhost:3000')).toBe(false);
    expect(isAllowedOrigin(development, 'http://localhost:3000')).toBe(true);
    expect(isAllowedOrigin(development, 'http://localhost:4321')).toBe(true);
  });

  it('with the switch on, still refuses lookalikes and every other origin', () => {
    expect(isAllowedOrigin(development, 'http://localhost.evil.example')).toBe(false);
    expect(isAllowedOrigin(development, 'https://localhost:3000')).toBe(false);
    expect(isAllowedOrigin(development, 'https://game-of-life-studio.com')).toBe(false);
  });
});
