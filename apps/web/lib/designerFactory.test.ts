import { VisitorTokenSchema, type NamesInput } from '@gol/designer';
import { isVisitorToken, STORAGE_KEYS } from '@gol/persistence';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const ENDPOINT = 'https://designer.example';
const NAMES_INPUT: NamesInput = {
  deadlineMs: 15_000,
  organism: { name: '', rules: [] },
  libraryNames: [],
  exclude: [],
};
const signal = new AbortController().signal;

/** The factory as a build with this endpoint would hold it, and how often it loaded the client. */
async function factoryWith(endpoint: string | null, failedLoads = 0) {
  vi.resetModules();
  vi.doMock('@/lib/designerEndpoint', () => ({ DESIGNER_ENDPOINT: endpoint }));
  const loads = vi.fn();
  vi.doMock('@/lib/designer/httpDesigner', async (importOriginal) => {
    loads();
    if (loads.mock.calls.length <= failedLoads) throw new Error('chunk not reachable');
    return importOriginal();
  });
  const { createDesigner } = await import('./designerFactory');
  return { createDesigner, loads };
}

const fetchSpy = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchSpy.mockReset();
  vi.stubGlobal('fetch', fetchSpy);
});

afterEach(() => {
  vi.doUnmock('@/lib/designerEndpoint');
  vi.doUnmock('@/lib/designer/httpDesigner');
  vi.resetModules();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  localStorage.clear();
});

describe('createDesigner with no endpoint (AC4)', () => {
  it('answers not_configured and unavailable: no load, no storage, no network', async () => {
    const { createDesigner, loads } = await factoryWith(null);
    const read = vi.spyOn(Storage.prototype, 'getItem');
    const write = vi.spyOn(Storage.prototype, 'setItem');
    const designer = createDesigner();

    expect(await designer.status(signal)).toEqual({ status: 'not_configured' });
    const unavailable = { outcome: 'unavailable' };
    expect(await designer.suggestNames(NAMES_INPUT, signal)).toEqual(unavailable);
    expect(
      await designer.describe({ deadlineMs: 15_000, prompt: 'x', palette: [] }, signal),
    ).toEqual(unavailable);
    // The two inputs are never looked at, so their content does not matter here.
    expect(await designer.refine({} as never, signal)).toEqual(unavailable);
    expect(await designer.explain({} as never, signal)).toEqual(unavailable);

    expect(loads).not.toHaveBeenCalled();
    expect(read).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe('createDesigner with an endpoint', () => {
  it('constructs without loading the client, touching storage or calling the network', async () => {
    const { createDesigner, loads } = await factoryWith(ENDPOINT);
    const read = vi.spyOn(Storage.prototype, 'getItem');
    createDesigner();
    await Promise.resolve();
    expect(loads).not.toHaveBeenCalled();
    expect(read).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('loads the client once, on the first call, and mints a token only for a request', async () => {
    fetchSpy.mockImplementation(async (url) =>
      Response.json(
        String(url).endsWith('/v1/status')
          ? { status: 'available' }
          : { outcome: 'ok', result: { names: ['Reef', 'Bloom', 'Polyp', 'Fan', 'Atoll'] } },
      ),
    );
    const { createDesigner, loads } = await factoryWith(ENDPOINT);
    const designer = createDesigner();

    expect(await designer.status(signal)).toEqual({ status: 'available' });
    expect(localStorage.getItem(STORAGE_KEYS.visitor)).toBeNull();

    const answers = await Promise.all([
      designer.suggestNames(NAMES_INPUT, signal),
      designer.suggestNames(NAMES_INPUT, signal),
    ]);
    expect(answers.map((a) => a.outcome)).toEqual(['ok', 'ok']);
    expect(loads).toHaveBeenCalledTimes(1);

    const stored: unknown = JSON.parse(localStorage.getItem(STORAGE_KEYS.visitor) ?? 'null');
    expect(isVisitorToken(stored)).toBe(true);
    const sent = fetchSpy.mock.calls.slice(1).map(([url, init]) => {
      expect(url).toBe(`${ENDPOINT}/v1/design`);
      return (JSON.parse(init?.body as string) as { visitor: unknown }).visitor;
    });
    expect(sent).toEqual([stored, stored]);
  });

  // The factory's half only. `vi.doMock` runs its factory again on each import; the shipped bundler
  // keeps a failed chunk, so this does not prove that a page recovers without a reload (Story 8.7).
  it('is unavailable when the client’s chunk cannot be loaded, and asks for it again on the next call', async () => {
    fetchSpy.mockImplementation(async () => Response.json({ status: 'available' }));
    const { createDesigner, loads } = await factoryWith(ENDPOINT, 2);
    const designer = createDesigner();

    expect(await designer.suggestNames(NAMES_INPUT, signal)).toEqual({ outcome: 'unavailable' });
    expect(await designer.status(signal)).toEqual({ status: 'unavailable' });
    expect(fetchSpy).not.toHaveBeenCalled();

    expect(await designer.status(signal)).toEqual({ status: 'available' });
    expect(loads).toHaveBeenCalledTimes(3);
  });

  it.each([
    ['development', 1],
    ['production', 0],
  ])('in %s, writes %i warnings for a failed call', async (mode, warnings) => {
    vi.stubEnv('NODE_ENV', mode);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    fetchSpy.mockRejectedValue(new TypeError('offline'));
    const { createDesigner } = await factoryWith(ENDPOINT);
    await createDesigner().status(signal);
    expect(warn).toHaveBeenCalledTimes(warnings);
  });
});

describe('a client that cannot be loaded', () => {
  it('warns once per failed attempt in development, whoever was waiting for it', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { createDesigner } = await factoryWith(ENDPOINT, 2);
    const designer = createDesigner();

    await Promise.all([designer.status(signal), designer.suggestNames(NAMES_INPUT, signal)]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith('[designer]', {
      cause: 'client_not_loaded',
      error: expect.any(Error),
    });

    await designer.status(signal);
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it('writes nothing in production', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { createDesigner } = await factoryWith(ENDPOINT, 1);
    expect(await createDesigner().status(signal)).toEqual({ status: 'unavailable' });
    expect(warn).not.toHaveBeenCalled();
  });
});

// @gol/persistence restates the token's shape, because it may not depend on @gol/designer. A token
// one accepts and the other refuses would make every request a client-side refusal, for ever.
describe('isVisitorToken agrees with VisitorTokenSchema', () => {
  it.each([
    ['a v4', '3f2b8c1e-9d4a-4b6f-8a7c-1e2d3c4b5a69', true],
    ['an upper-case v4', '3F2B8C1E-9D4A-4B6F-8A7C-1E2D3C4B5A69', true],
    ['a v1', '6ba7b810-9dad-11d1-80b4-00c04fd430c8', false],
    ['a v7', '018f4e9a-7b3c-7d2e-9f10-2a3b4c5d6e7f', false],
    ['a v4 with a wrong variant', '3f2b8c1e-9d4a-4b6f-7a7c-1e2d3c4b5a69', false],
    ['the nil UUID', '00000000-0000-0000-0000-000000000000', false],
    ['the max UUID', 'ffffffff-ffff-ffff-ffff-ffffffffffff', false],
    ['a trailing line break', '3f2b8c1e-9d4a-4b6f-8a7c-1e2d3c4b5a69\n', false],
    ['garbage', 'nope', false],
    ['an empty string', '', false],
  ])('%s', (_label, value, valid) => {
    expect(isVisitorToken(value)).toBe(valid);
    expect(VisitorTokenSchema.safeParse(value).success).toBe(valid);
  });
});
