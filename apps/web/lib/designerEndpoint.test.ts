import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseEndpoint } from './designerEndpoint';

describe('parseEndpoint', () => {
  it.each([
    undefined,
    '',
    '   ',
    'not a url',
    'http://example.com',
    'https://x.example/path',
    'https://x.example?a=1',
    'https://x.example#a',
    'https://u:p@x.example',
    'https://u@x.example',
    'ftp://x.example',
    'http://localhost.evil.example',
    'http://127.0.0.1:8787',
  ])('reads %j as not configured', (raw) => {
    expect(parseEndpoint(raw)).toBeNull();
  });

  it.each([
    ['https://x.example', 'https://x.example'],
    ['https://x.example/', 'https://x.example'],
    ['http://localhost:8787', 'http://localhost:8787'],
    [' https://x.example ', 'https://x.example'],
  ])('reads %j as %s', (raw, origin) => {
    expect(parseEndpoint(raw)).toBe(origin);
  });
});

describe('DESIGNER_ENDPOINT', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it.each([
    ['https://designer.example/', 'https://designer.example'],
    ['nonsense', null],
    [undefined, null],
  ])('is the parsed variable: %j is %j', async (raw, expected) => {
    vi.stubEnv('NEXT_PUBLIC_DESIGNER_ENDPOINT', raw);
    vi.resetModules();
    const { DESIGNER_ENDPOINT } = await import('./designerEndpoint');
    expect(DESIGNER_ENDPOINT).toBe(expected);
  });
});
