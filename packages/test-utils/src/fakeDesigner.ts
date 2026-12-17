import {
  designerResponseSchema,
  DescribeOutputSchema,
  DesignerStatusSchema,
  ExplainOutputSchema,
  NamesOutputSchema,
  type DescribeOutput,
  type DescribeRequest,
  type DesignerAbortSignal,
  type DesignerResult,
  type DesignerStatus,
  type ExplainOutput,
  type ExplainRequest,
  type NamesOutput,
  type NamesRequest,
  type OrganismDesigner,
  type RefineRequest,
} from '@gol/designer';

/**
 * What each port method answers, in call order: one entry is consumed per call. Plain serialisable
 * data, never functions, because e2e (Story 8.6) turns the same scripts into `page.route` response
 * bodies (RFC-009 Decision 2), which only works if a script can be written out as JSON.
 */
export interface FakeDesignerScript {
  describe?: readonly DesignerResult<DescribeOutput>[];
  refine?: readonly DesignerResult<DescribeOutput>[];
  suggestNames?: readonly DesignerResult<NamesOutput>[];
  explain?: readonly DesignerResult<ExplainOutput>[];
  status?: readonly DesignerStatus[];
}

export type FakeDesignerMethod = keyof FakeDesignerScript;

/** One call as the fake received it. `request` is absent for `status()`, which takes none. */
export interface FakeDesignerCall {
  method: FakeDesignerMethod;
  request?: DescribeRequest | RefineRequest | NamesRequest | ExplainRequest;
  signal: DesignerAbortSignal;
}

export interface FakeDesigner extends OrganismDesigner {
  /** Every call in order. Story 8.14 asserts the number of requests on every Describe path. */
  readonly calls: readonly FakeDesignerCall[];
}

const FAKE_DESIGNER_METHODS = [
  'describe',
  'refine',
  'suggestNames',
  'explain',
  'status',
] as const satisfies readonly FakeDesignerMethod[];

const SCHEMAS = {
  describe: designerResponseSchema(DescribeOutputSchema),
  refine: designerResponseSchema(DescribeOutputSchema),
  suggestNames: designerResponseSchema(NamesOutputSchema),
  explain: designerResponseSchema(ExplainOutputSchema),
  status: DesignerStatusSchema,
} as const;

// JSON round trip rather than `structuredClone`, for the reason `fakeRepositories.ts` gives: it is
// not in this package's lib, and it is what a real HTTP response goes through anyway. Each answer
// is a fresh copy, so a test mutating one cannot change what a later call returns.
function roundTrip<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/**
 * Validate a script on the way in, like `fakeRepositories.ts`'s `parseSeed`: an `ok` result the
 * real schemas would reject must fail here, at the fixture, not pass through the fake and let a
 * test exercise a response no endpoint could send.
 */
function validateScript(script: FakeDesignerScript): void {
  for (const method of FAKE_DESIGNER_METHODS) {
    (script[method] ?? []).forEach((entry, index) => {
      if (!SCHEMAS[method].safeParse(roundTrip(entry)).success) {
        throw new Error(
          `createFakeDesigner: scripted ${method} answer ${index + 1} is not a valid response.`,
        );
      }
    });
  }
}

/**
 * A scripted, recording, strict `OrganismDesigner` for tests. Each method returns the next entry
 * of its script and records the call. A call past the end of its script THROWS: running out is a
 * bug in the test, and a fake that answered `unavailable` instead would hide it behind a path the
 * test never meant to take. Every scripted answer resolves; none rejects.
 */
export function createFakeDesigner(script: FakeDesignerScript): FakeDesigner {
  validateScript(script);
  const queues = roundTrip(script);
  const cursors: Record<FakeDesignerMethod, number> = {
    describe: 0,
    refine: 0,
    suggestNames: 0,
    explain: 0,
    status: 0,
  };
  const calls: FakeDesignerCall[] = [];

  function next<T>(method: FakeDesignerMethod, entries: readonly T[] | undefined): T {
    const index = cursors[method];
    const entry = entries?.[index];
    if (entry === undefined) {
      throw new Error(
        `createFakeDesigner: ${method} was called ${index + 1} time(s), but the script has ` +
          `${entries?.length ?? 0} answer(s) for it.`,
      );
    }
    cursors[method] = index + 1;
    return roundTrip(entry);
  }

  return {
    calls,
    async describe(request, signal) {
      calls.push({ method: 'describe', request, signal });
      return next('describe', queues.describe);
    },
    async refine(request, signal) {
      calls.push({ method: 'refine', request, signal });
      return next('refine', queues.refine);
    },
    async suggestNames(request, signal) {
      calls.push({ method: 'suggestNames', request, signal });
      return next('suggestNames', queues.suggestNames);
    },
    async explain(request, signal) {
      calls.push({ method: 'explain', request, signal });
      return next('explain', queues.explain);
    },
    async status(signal) {
      calls.push({ method: 'status', signal });
      return next('status', queues.status);
    },
  };
}
