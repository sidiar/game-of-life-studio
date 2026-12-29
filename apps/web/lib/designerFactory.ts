import type {
  DescribeResult,
  DesignerAbortSignal,
  DesignerResult,
  DesignerStatus,
  ExplainOutput,
  NamesOutput,
  OrganismDesigner,
} from '@gol/designer';
import { createLocalStorageVisitorTokenStore } from '@gol/persistence';

import { STATUS_TIMEOUT_MS } from '@/lib/designer/designerTimeouts';
import { DESIGNER_ENDPOINT } from '@/lib/designerEndpoint';

// ⚠️ `import type` only, from @gol/designer and from the client below: a value import pulls the
// request and result schemas into the first load of three routes (AR-3), and nothing but the bundle
// number shows it.

/** The port of a build with no endpoint: it loads, stores and sends nothing (Decision L.1). */
const NOT_CONFIGURED: OrganismDesigner = {
  describe: async () => ({ outcome: 'unavailable' }),
  refine: async () => ({ outcome: 'unavailable' }),
  suggestNames: async () => ({ outcome: 'unavailable' }),
  explain: async () => ({ outcome: 'unavailable' }),
  status: async () => ({ status: 'not_configured' }),
};

/**
 * The designer port, on the same contract as `createRepositories()` (Decision L.3, AR-27): called
 * ONCE per page instance at the page boundary and passed down as a prop. No Context, no singleton,
 * no component that imports this or the HTTP client. Constructing it touches no storage and no
 * network, so it is safe on a statically exported route.
 */
export function createDesigner(): OrganismDesigner {
  return DESIGNER_ENDPOINT === null ? NOT_CONFIGURED : createLazyDesigner(DESIGNER_ENDPOINT);
}

/** The HTTP client behind a dynamic import: the first method call loads it, once. */
function createLazyDesigner(endpoint: string): OrganismDesigner {
  const visitors = createLocalStorageVisitorTokenStore({ mint: () => crypto.randomUUID() });
  let loading: Promise<OrganismDesigner> | undefined;
  // Development only: a production build logs nothing about a designer call (Decision L.4).
  const warn =
    process.env.NODE_ENV === 'development'
      ? (diagnostic: object) => console.warn('[designer]', diagnostic)
      : undefined;

  async function load(): Promise<OrganismDesigner> {
    const { createHttpDesigner } = await import('@/lib/designer/httpDesigner');
    return createHttpDesigner({
      endpoint,
      visitorToken: visitors.getOrCreate,
      onDiagnostic: warn,
    });
  }

  /**
   * `null` when the chunk could not be fetched, which offline is the first thing to fail.
   *
   * ⚠️ Unbounded: a stalled connection leaves it pending. Callers go through `withClient` below.
   *
   * ⚠️ In the shipped build a failed load lasts until the page is reloaded: this calls `import()`
   * again, but Turbopack's runtime keeps a chunk's rejected promise and sends no second request
   * (seen in Chromium on the static export, 2026-12-28). Accepted: the ✨ AI tab's `unavailable`
   * message says to save, then reload (`lib/designer/designerCopy.ts`).
   */
  async function client(): Promise<OrganismDesigner | null> {
    loading ??= load();
    const attempt = loading;
    try {
      return await attempt;
    } catch (error) {
      // A failure is not kept here, so the next call asks the bundler again (which answers with the
      // same failure, see above). Compared first: a later call may already have started another
      // attempt. The same test makes it one warning per attempt, however many calls shared it.
      if (loading === attempt) {
        loading = undefined;
        // The client's own diagnostics cannot report this one: there is no client.
        warn?.({ cause: 'client_not_loaded', error });
      }
      return null;
    }
  }

  /**
   * Hands the loaded client to `send`, giving up on the load, never on the call itself, when the
   * caller aborts or `timeoutMs` passes: every method resolves (RFC-009 Decision 2), and an
   * `import()` over a stalled connection settles neither way.
   *
   * A load that was given up on stays shared: it may still finish, and a later call then uses it.
   *
   * `send` gets what the load left of `timeoutMs`, so that a call ends within its deadline whatever
   * the load took. Floored: a fractional `deadlineMs` is refused by the contract, unsent. Too little
   * left is the client's to answer (`timeout`), and importing its minimum here would bring the client
   * into the first load of three routes.
   */
  async function withClient<T>(
    timeoutMs: number,
    signal: DesignerAbortSignal,
    { unavailable, timedOut }: { unavailable: T; timedOut: T },
    send: (designer: OrganismDesigner, timeLeftMs: number) => Promise<T>,
  ): Promise<T> {
    // An event that already fired is not repeated, so the listener below would miss it.
    if (signal.aborted) return unavailable;
    const startedAt = performance.now();

    let giveUp: (reason: 'aborted' | 'timeout') => void;
    const stopped = new Promise<'aborted' | 'timeout'>((resolve) => {
      giveUp = resolve;
    });
    const onAbort = () => giveUp('aborted');
    signal.addEventListener('abort', onAbort, { once: true });
    const timer = setTimeout(() => giveUp('timeout'), timeoutMs);
    let loaded: OrganismDesigner | null | 'aborted' | 'timeout';
    try {
      loaded = await Promise.race([client(), stopped]);
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', onAbort);
    }

    if (loaded === 'timeout') {
      warn?.({ cause: 'client_load_timeout' });
      return timedOut;
    }
    if (loaded === null || loaded === 'aborted') return unavailable;
    return send(loaded, Math.floor(timeoutMs - (performance.now() - startedAt)));
  }

  const REQUEST_STOPPED = {
    unavailable: { outcome: 'unavailable' },
    timedOut: { outcome: 'timeout' },
  } as const;
  const STATUS_STOPPED = {
    unavailable: { status: 'unavailable' },
    timedOut: { status: 'unavailable' },
  } as const;

  return {
    describe: (input, signal) =>
      withClient<DesignerResult<DescribeResult>>(
        input.deadlineMs,
        signal,
        REQUEST_STOPPED,
        (designer, deadlineMs) => designer.describe({ ...input, deadlineMs }, signal),
      ),
    refine: (input, signal) =>
      withClient<DesignerResult<DescribeResult>>(
        input.deadlineMs,
        signal,
        REQUEST_STOPPED,
        (designer, deadlineMs) => designer.refine({ ...input, deadlineMs }, signal),
      ),
    suggestNames: (input, signal) =>
      withClient<DesignerResult<NamesOutput>>(
        input.deadlineMs,
        signal,
        REQUEST_STOPPED,
        (designer, deadlineMs) => designer.suggestNames({ ...input, deadlineMs }, signal),
      ),
    explain: (input, signal) =>
      withClient<DesignerResult<ExplainOutput>>(
        input.deadlineMs,
        signal,
        REQUEST_STOPPED,
        (designer, deadlineMs) => designer.explain({ ...input, deadlineMs }, signal),
      ),
    status: (signal) =>
      withClient<DesignerStatus>(STATUS_TIMEOUT_MS, signal, STATUS_STOPPED, (designer) =>
        designer.status(signal),
      ),
  };
}
