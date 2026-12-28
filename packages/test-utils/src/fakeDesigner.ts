import {
  designerResponseSchema,
  DescribeResultSchema,
  DesignerStatusSchema,
  ExplainOutputSchema,
  NamesOutputSchema,
  type DescribeInput,
  type DescribeResult,
  type DesignerAbortSignal,
  type DesignerResult,
  type DesignerStatus,
  type ExplainInput,
  type ExplainOutput,
  type NamesInput,
  type NamesOutput,
  type OrganismDesigner,
  type RefineInput,
} from '@gol/designer';

/**
 * What each port method answers, in call order: one entry is consumed per call. Plain serialisable
 * data, never functions, because e2e (Story 8.6) turns the same scripts into `page.route` response
 * bodies (RFC-009 Decision 2), which only works if a script can be written out as JSON.
 */
export interface FakeDesignerScript {
  describe?: readonly DesignerResult<DescribeResult>[];
  refine?: readonly DesignerResult<DescribeResult>[];
  suggestNames?: readonly DesignerResult<NamesOutput>[];
  explain?: readonly DesignerResult<ExplainOutput>[];
  status?: readonly DesignerStatus[];
  /**
   * What `status()` answers once the `status` queue is used up. A page checks availability on its
   * own (when it opens, when the connection or the tab returns), so a test about anything else
   * cannot know how many answers to script. Absent, running out throws like every other method.
   */
  statusFallback?: DesignerStatus;
}

export type FakeDesignerMethod = Exclude<keyof FakeDesignerScript, 'statusFallback'>;

/**
 * One call as the fake received it: the port's input, without the wire's `type` and `visitor`,
 * which only the HTTP client adds. `request` is absent for `status()`, which takes none.
 */
export interface FakeDesignerCall {
  method: FakeDesignerMethod;
  request?: DescribeInput | RefineInput | NamesInput | ExplainInput;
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
  // The wire result: a scripted `ok` carrying a decline is rejected here, as the client would reject
  // it; a decline is scripted as its own outcome (`{ outcome: 'off_topic' }`).
  describe: designerResponseSchema(DescribeResultSchema),
  refine: designerResponseSchema(DescribeResultSchema),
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
 * Parse a script on the way in, like `fakeRepositories.ts`'s `parseSeed`: an `ok` result the real
 * schemas would reject must fail here, at the fixture, not pass through the fake and let a test
 * exercise a response no endpoint could send. The fake answers with the PARSED entries, not the
 * script as written: the schemas strip keys they do not know, so an answer carries exactly what a
 * client that parsed the same body would hold, and a stray field in a fixture cannot reach the
 * code under test.
 */
function parseScript(script: FakeDesignerScript): Record<FakeDesignerMethod, unknown[]> {
  const queues: Record<FakeDesignerMethod, unknown[]> = {
    describe: [],
    refine: [],
    suggestNames: [],
    explain: [],
    status: [],
  };
  for (const method of FAKE_DESIGNER_METHODS) {
    (script[method] ?? []).forEach((entry, index) => {
      const parsed = SCHEMAS[method].safeParse(roundTrip(entry));
      if (!parsed.success) {
        throw new Error(
          `createFakeDesigner: scripted ${method} answer ${index + 1} is not a valid response.`,
        );
      }
      queues[method].push(parsed.data);
    });
  }
  return queues;
}

function parseStatusFallback(fallback: DesignerStatus | undefined): DesignerStatus | undefined {
  if (fallback === undefined) return undefined;
  const parsed = DesignerStatusSchema.safeParse(roundTrip(fallback));
  if (!parsed.success) {
    throw new Error('createFakeDesigner: statusFallback is not a valid response.');
  }
  return parsed.data;
}

/**
 * A scripted, recording, strict `OrganismDesigner` for tests. Each method returns the next entry
 * of its script and records the call. A call past the end of its script THROWS: running out is a
 * bug in the test, and a fake that answered `unavailable` instead would hide it behind a path the
 * test never meant to take. The one exception is asked for by name: `statusFallback`. Every scripted
 * answer resolves; none rejects.
 */
export function createFakeDesigner(script: FakeDesignerScript): FakeDesigner {
  const queues = parseScript(script);
  const statusFallback = parseStatusFallback(script.statusFallback);
  const cursors: Record<FakeDesignerMethod, number> = {
    describe: 0,
    refine: 0,
    suggestNames: 0,
    explain: 0,
    status: 0,
  };
  const calls: FakeDesignerCall[] = [];

  // `T` is the method's declared answer type. The cast is sound because `parseScript` has already
  // parsed every entry with that method's own response schema.
  function next<T>(method: FakeDesignerMethod): T {
    const entries = queues[method];
    const index = cursors[method];
    const entry = entries[index];
    if (entry === undefined) {
      throw new Error(
        `createFakeDesigner: ${method} was called ${index + 1} time(s), but the script has ` +
          `${entries.length} answer(s) for it.`,
      );
    }
    cursors[method] = index + 1;
    return roundTrip(entry) as T;
  }

  // The log keeps a copy of each request, so it shows what was sent even if the caller reuses or
  // edits the object afterwards. The signal is kept by reference: a test asserts on its identity.
  function record(
    method: FakeDesignerMethod,
    request: FakeDesignerCall['request'],
    signal: DesignerAbortSignal,
  ) {
    calls.push({ method, request: roundTrip(request), signal });
  }

  return {
    calls,
    async describe(request, signal) {
      record('describe', request, signal);
      return next('describe');
    },
    async refine(request, signal) {
      record('refine', request, signal);
      return next('refine');
    },
    async suggestNames(request, signal) {
      record('suggestNames', request, signal);
      return next('suggestNames');
    },
    async explain(request, signal) {
      record('explain', request, signal);
      return next('explain');
    },
    async status(signal) {
      calls.push({ method: 'status', signal });
      if (statusFallback !== undefined && cursors.status >= queues.status.length) {
        return roundTrip(statusFallback);
      }
      return next('status');
    },
  };
}
