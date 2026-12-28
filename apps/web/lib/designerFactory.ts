import type { OrganismDesigner } from '@gol/designer';
import { createLocalStorageVisitorTokenStore } from '@gol/persistence';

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
   * ⚠️ The load is outside the caller's abort and deadline: one that never settles leaves the call
   * pending. Bounding it is Story 8.7's (owner decision 2026-12-28).
   *
   * ⚠️ In the shipped build, expect a failed load to last until the page is reloaded: this calls
   * `import()` again, but Turbopack's runtime keeps a chunk's rejected promise. Recovery is Story
   * 8.7's too (owner decision 2026-12-28).
   */
  async function client(): Promise<OrganismDesigner | null> {
    loading ??= load();
    const attempt = loading;
    try {
      return await attempt;
    } catch (error) {
      // A failure is not kept here, so the next call asks the bundler again (which may answer with
      // the same failure, see above). Compared first: a later call may already have started another
      // attempt. The same test makes it one warning per attempt, however many calls shared it.
      if (loading === attempt) {
        loading = undefined;
        // The client's own diagnostics cannot report this one: there is no client.
        warn?.({ cause: 'client_not_loaded', error });
      }
      return null;
    }
  }

  return {
    describe: async (input, signal) =>
      (await client())?.describe(input, signal) ?? { outcome: 'unavailable' },
    refine: async (input, signal) =>
      (await client())?.refine(input, signal) ?? { outcome: 'unavailable' },
    suggestNames: async (input, signal) =>
      (await client())?.suggestNames(input, signal) ?? { outcome: 'unavailable' },
    explain: async (input, signal) =>
      (await client())?.explain(input, signal) ?? { outcome: 'unavailable' },
    status: async (signal) => (await client())?.status(signal) ?? { status: 'unavailable' },
  };
}
