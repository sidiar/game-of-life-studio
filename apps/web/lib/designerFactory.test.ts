import { VisitorTokenSchema, type NamesInput } from '@gol/designer';
import { isVisitorToken, STORAGE_KEYS } from '@gol/persistence';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { STATUS_TIMEOUT_MS } from './designer/designerTimeouts';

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

describe('a client whose load does not settle in time (Story 8.7)', () => {
  /** A factory whose client arrives only when `finishLoad` is called. */
  async function stalledFactory() {
    vi.resetModules();
    vi.doMock('@/lib/designerEndpoint', () => ({ DESIGNER_ENDPOINT: ENDPOINT }));
    let finishLoad = () => {};
    const gate = new Promise<void>((resolve) => {
      finishLoad = resolve;
    });
    vi.doMock('@/lib/designer/httpDesigner', async (importOriginal) => {
      await gate;
      return importOriginal();
    });
    const { createDesigner } = await import('./designerFactory');
    return { designer: createDesigner(), finishLoad };
  }

  /** Every way to call the port, with the deadline that bounds its load. */
  const input = { ...NAMES_INPUT, deadlineMs: 9_000 } as never;
  type Designer = ReturnType<typeof import('./designerFactory').createDesigner>;
  const METHODS: [
    string,
    number,
    (designer: Designer, signal: AbortSignal) => Promise<unknown>,
    object,
    object,
  ][] = [
    ...(['describe', 'refine', 'suggestNames', 'explain'] as const).map(
      (method): (typeof METHODS)[number] => [
        method,
        9_000,
        (designer, s) => designer[method](input, s),
        { outcome: 'timeout' },
        { outcome: 'unavailable' },
      ],
    ),
    [
      'status',
      STATUS_TIMEOUT_MS,
      (designer, s) => designer.status(s),
      { status: 'unavailable' },
      { status: 'unavailable' },
    ],
  ];

  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it.each(METHODS)('%s gives up at its bound, not before', async (_name, bound, call, timedOut) => {
    const { designer } = await stalledFactory();
    const controller = new AbortController();
    const removed = vi.spyOn(controller.signal, 'removeEventListener');
    const settled = vi.fn();
    void call(designer, controller.signal).then(settled);

    await vi.advanceTimersByTimeAsync(bound - 1);
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(settled).toHaveBeenCalledWith(timedOut);
    expect(removed).toHaveBeenCalledTimes(1);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it.each(METHODS)(
    '%s is unavailable at once when aborted',
    async (_name, _bound, call, _t, aborted) => {
      const { designer } = await stalledFactory();
      const controller = new AbortController();
      const answer = call(designer, controller.signal);
      controller.abort();
      expect(await answer).toEqual(aborted);
      expect(vi.getTimerCount()).toBe(0);
      // And a signal that was aborted before the call, whose event never comes.
      expect(await call(designer, controller.signal)).toEqual(aborted);
      expect(vi.getTimerCount()).toBe(0);
    },
  );

  it('uses the client when it arrives in time, and leaves no timer or listener behind', async () => {
    vi.useRealTimers();
    fetchSpy.mockImplementation(async () => Response.json({ status: 'available' }));
    const { designer, finishLoad } = await stalledFactory();
    const controller = new AbortController();
    const added = vi.spyOn(controller.signal, 'addEventListener');
    const removed = vi.spyOn(controller.signal, 'removeEventListener');
    const armed = vi.spyOn(globalThis, 'setTimeout');
    const cleared = vi.spyOn(globalThis, 'clearTimeout');
    const answer = designer.status(controller.signal);
    finishLoad();
    expect(await answer).toEqual({ status: 'available' });
    // One pair of each for the load and one for the exchange.
    expect(added).toHaveBeenCalledTimes(2);
    expect(removed).toHaveBeenCalledTimes(2);
    const timers = armed.mock.results.map((result) => result.value as unknown);
    expect(timers).toHaveLength(2);
    for (const timer of timers) expect(cleared).toHaveBeenCalledWith(timer);
  });

  it('keeps the load it gave up on: a later call uses it once it has finished', async () => {
    fetchSpy.mockImplementation(async () => Response.json({ status: 'available' }));
    const { designer, finishLoad } = await stalledFactory();
    const first = designer.status(signal);
    await vi.advanceTimersByTimeAsync(STATUS_TIMEOUT_MS);
    expect(await first).toEqual({ status: 'unavailable' });

    vi.useRealTimers();
    finishLoad();
    expect(await designer.status(signal)).toEqual({ status: 'available' });
  });

  // The client answers `timeout`, unsent, under its own minimum (4 s).
  it.each([
    ['6 s', 6_000.4, 8_999],
    ['no time', 0, 15_000],
  ])('takes a load of %s off the deadline it hands on, floored', async (_label, load, left) => {
    fetchSpy.mockImplementation(async () =>
      Response.json({ outcome: 'ok', result: { names: ['A', 'B', 'C', 'D', 'E'] } }),
    );
    const { designer, finishLoad } = await stalledFactory();
    // The dynamic import needs real timers, so the clock is moved by hand.
    vi.useRealTimers();
    let now = 1_000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const answer = designer.suggestNames(NAMES_INPUT, signal);
    now += load;
    finishLoad();
    expect(await answer).toMatchObject({ outcome: 'ok' });
    const sent = JSON.parse(fetchSpy.mock.calls[0]?.[1]?.body as string) as NamesInput;
    expect(sent.deadlineMs).toBe(left);
  });

  it('a load that leaves too little ends in `timeout`, with no request sent', async () => {
    const { designer, finishLoad } = await stalledFactory();
    vi.useRealTimers();
    let now = 1_000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const answer = designer.suggestNames(NAMES_INPUT, signal);
    now += 12_000;
    finishLoad();
    expect(await answer).toEqual({ outcome: 'timeout' });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it.each([
    ['development', [['[designer]', { cause: 'client_load_timeout' }]]],
    ['production', []],
  ])('in %s, warns with its own cause or not at all', async (mode, warnings) => {
    vi.stubEnv('NODE_ENV', mode);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { designer } = await stalledFactory();
    const answer = designer.status(signal);
    await vi.advanceTimersByTimeAsync(STATUS_TIMEOUT_MS);
    await answer;
    expect(warn.mock.calls).toEqual(warnings);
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
