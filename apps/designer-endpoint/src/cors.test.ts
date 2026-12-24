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

// The switch is ignored beside any non-localhost exact origin (owner decision, Sidiar, 2026-12-24,
// second review): config, a dashboard edit, `--var` and a secret all reach the Worker as `env`.
describe('parseOriginPolicy: the switch beside real origins', () => {
  const realOrigins = 'https://game-of-life-studio.com,https://www.game-of-life-studio.com';

  it.each([
    ['the production list', realOrigins],
    ['one real origin', 'https://game-of-life-studio.com'],
    [
      'a real origin beside a localhost one',
      'http://localhost:3000,https://game-of-life-studio.com',
    ],
    ['the loopback address (not localhost here)', 'http://127.0.0.1:3000'],
    ['an https localhost (not localhost here)', 'https://localhost:3000'],
  ])('is ignored beside %s', (_label, list) => {
    const policy = parseOriginPolicy({ ALLOWED_ORIGINS: list, ALLOW_ANY_LOCALHOST_PORT: 'true' });
    expect(policy.anyLocalhostPort).toBe(false);
    expect(isAllowedOrigin(policy, 'http://localhost:5173')).toBe(false);
    // The exact entries themselves are unaffected.
    for (const origin of list.split(',')) expect(isAllowedOrigin(policy, origin)).toBe(true);
  });

  // Read from the list as written: an entry the parser drops still marks a Worker that is not
  // localhost-only, so a typo in a real origin cannot open localhost beside it.
  it.each([
    ['a misspelt real origin', 'https://game-of-life-studio.com/'],
    // A mistyped localhost is not a localhost origin either: the switch goes off with it.
    ['a localhost entry with a trailing slash', 'http://localhost:3000/'],
    ['a localhost entry in capitals', 'http://LOCALHOST:3000'],
    ['a localhost entry with the default port spelt out', 'http://localhost:80'],
    ['localhost entries joined by a semicolon', 'http://localhost:3000;http://localhost:4000'],
    ['a wildcard', '*'],
    ['a list, not a string', ['https://game-of-life-studio.com']],
    ['a number', 3000],
    ['null', null],
  ])('is ignored beside %s, which allows nothing itself', (_label, raw) => {
    const policy = parseOriginPolicy({ ALLOWED_ORIGINS: raw, ALLOW_ANY_LOCALHOST_PORT: 'true' });
    expect(policy.anyLocalhostPort).toBe(false);
    expect(policy.exact.size).toBe(0);
    expect(isAllowedOrigin(policy, 'http://localhost:3000')).toBe(false);
  });

  it.each([
    ['an empty list', ''],
    ['no list at all', undefined],
    ['only localhost entries', 'http://localhost:3000,http://localhost:4000'],
    ['blank entries only', ' , '],
  ])('is honoured with %s', (_label, list) => {
    const policy = parseOriginPolicy({ ALLOWED_ORIGINS: list, ALLOW_ANY_LOCALHOST_PORT: 'true' });
    expect(policy.anyLocalhostPort).toBe(true);
    expect(isAllowedOrigin(policy, 'http://localhost:5173')).toBe(true);
  });

  it('stays off with "false", the value production declares', () => {
    const policy = parseOriginPolicy({ ALLOWED_ORIGINS: '', ALLOW_ANY_LOCALHOST_PORT: 'false' });
    expect(policy.anyLocalhostPort).toBe(false);
  });
});
