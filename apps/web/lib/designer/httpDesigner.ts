import {
  DESIGN_PATH,
  DescribeResultSchema,
  DesignerRequestSchema,
  designerResponseSchema,
  DesignerStatusResponseSchema,
  ExplainOutputSchema,
  MAX_REQUEST_BODY_BYTES,
  NamesOutputSchema,
  STATUS_PATH,
  utf8ByteLength,
  VisitorTokenSchema,
  type DescribeInput,
  type DescribeResult,
  type DesignerAbortSignal,
  type DesignerRequestType,
  type DesignerResult,
  type ExplainInput,
  type ExplainOutput,
  type NamesInput,
  type NamesOutput,
  type OrganismDesigner,
  type RefineInput,
} from '@gol/designer';
import type { z } from 'zod';

/**
 * A request with less time left than this is not sent. The endpoint refuses to start a model call
 * under its prompt version's `minCallMs`, so such a request is a certain `timeout` that still
 * spends one of the visitor's 10 requests per 10 minutes (Story 8.4's third review).
 *
 * ⚠️ Mirrors `names@1`'s `minCallMs` in apps/designer-endpoint, which the client cannot read: a
 * later prompt version with another floor does not move this number.
 */
export const MIN_SEND_DEADLINE_MS = 4_000;

/** `status()` answers a yes-or-no question behind no spinner, so it gives up early. */
export const STATUS_TIMEOUT_MS = 5_000;

/**
 * Why a call did not end in an outcome of the endpoint's. The port's vocabulary folds most of these
 * into `unavailable` on purpose (`failure-modes.md`); this is where they stay apart.
 */
export type DesignerDiagnosticCause =
  | 'deadline_too_short'
  | 'refused_request'
  | 'aborted'
  | 'network'
  | 'http_status'
  | 'bad_response'
  | 'deadline';

/**
 * ⚠️ `issues` holds each schema issue's path and code, never its message or a value: Zod quotes the
 * input in some messages, and no request text and no visitor token is ever logged (Decision L.4).
 */
export interface DesignerDiagnostic {
  method: keyof OrganismDesigner;
  cause: DesignerDiagnosticCause;
  issues?: readonly { path: readonly PropertyKey[]; code: string }[];
}

export interface HttpDesignerOptions {
  /** An origin, as `DESIGNER_ENDPOINT` holds it. */
  endpoint: string;
  /** A getter, so that no token is minted before the first request needs one. */
  visitorToken: () => Promise<string>;
  fetch?: typeof fetch;
  onDiagnostic?: (diagnostic: DesignerDiagnostic) => void;
}

type AnyInput = DescribeInput | RefineInput | NamesInput | ExplainInput;
type Exchange =
  | { body: unknown }
  | { cause: 'aborted' | 'deadline' | 'network' | 'http_status' | 'bad_response' };

const DescribeResponseSchema: z.ZodType<DesignerResult<DescribeResult>> =
  designerResponseSchema(DescribeResultSchema);
const NamesResponseSchema: z.ZodType<DesignerResult<NamesOutput>> =
  designerResponseSchema(NamesOutputSchema);
const ExplainResponseSchema: z.ZodType<DesignerResult<ExplainOutput>> =
  designerResponseSchema(ExplainOutputSchema);

const issuesOf = (error: z.ZodError) => error.issues.map(({ path, code }) => ({ path, code }));

/**
 * Stands in for the visitor token while a request is checked, so that a request the client refuses
 * reads no token, and so mints and stores none (AC7: "when first needed"). Any v4 does: it is as
 * long as the real one, so the byte count is the sent body's, and it is never sent.
 */
const PLACEHOLDER_VISITOR = '00000000-0000-4000-8000-000000000000';

/**
 * The `OrganismDesigner` that talks to the endpoint (RFC-009 Decision 2). Loaded lazily by
 * `lib/designerFactory.ts` and imported by nothing else: it brings the contract's schemas with it.
 *
 * Every method resolves, whatever fails. One call per method call: retrying is the caller's choice.
 */
export function createHttpDesigner({
  endpoint,
  visitorToken,
  fetch: injectedFetch,
  onDiagnostic,
}: HttpDesignerOptions): OrganismDesigner {
  const send: typeof fetch = injectedFetch ?? ((input, init) => globalThis.fetch(input, init));

  /** A diagnostic is a side channel: a writer that throws must not turn an outcome into a rejection. */
  const report = (diagnostic: DesignerDiagnostic) => {
    try {
      onDiagnostic?.(diagnostic);
    } catch {
      // Nothing to do with it: the outcome is what the caller asked for.
    }
  };

  /**
   * One request, up to its parsed JSON body. Settles as soon as the caller aborts or the time is up,
   * whether or not `fetch` honours the cancellation.
   */
  async function exchange(
    path: string,
    init: RequestInit,
    timeoutMs: number,
    signal: DesignerAbortSignal,
  ): Promise<Exchange> {
    // An event that already fired is not repeated, so a listener alone would miss it.
    if (signal.aborted) return { cause: 'aborted' };

    const controller = new AbortController();
    let stoppedBy: 'aborted' | 'deadline' | undefined;
    let settleStopped: (exchange: Exchange) => void;
    const stopped = new Promise<Exchange>((resolve) => {
      settleStopped = resolve;
    });
    const stop = (cause: 'aborted' | 'deadline') => {
      stoppedBy ??= cause;
      settleStopped({ cause: stoppedBy });
      controller.abort();
    };
    const onAbort = () => stop('aborted');

    const receive = async (): Promise<Exchange> => {
      let response: Response;
      try {
        response = await send(`${endpoint}${path}`, {
          ...init,
          credentials: 'omit',
          // The endpoint never redirects. Followed, a redirect would hand the visitor token and the
          // request's text to another address (Decision L.4); refused, it is a `network` failure.
          redirect: 'error',
          signal: controller.signal,
        });
      } catch {
        // Our own cancellation rejects `fetch` as well, and is not a network failure.
        return { cause: stoppedBy ?? 'network' };
      }
      if (response.status !== 200) return { cause: 'http_status' };
      try {
        return { body: await response.json() };
      } catch {
        return { cause: stoppedBy ?? 'bad_response' };
      }
    };

    signal.addEventListener('abort', onAbort, { once: true });
    const timer = setTimeout(() => stop('deadline'), timeoutMs);
    try {
      return await Promise.race([stopped, receive()]);
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', onAbort);
      // Releases what is still open: the body of a non-200 answer is never read, and an unread body
      // holds its connection. After a body that was read to the end this does nothing.
      controller.abort();
    }
  }

  async function request<T>(
    method: keyof OrganismDesigner,
    type: DesignerRequestType,
    responseSchema: z.ZodType<DesignerResult<T>>,
    input: AnyInput,
    signal: DesignerAbortSignal,
  ): Promise<DesignerResult<T>> {
    const fail = (
      outcome: 'unavailable' | 'timeout',
      cause: DesignerDiagnosticCause,
      issues?: DesignerDiagnostic['issues'],
    ): DesignerResult<T> => {
      report({ method, cause, ...(issues ? { issues } : {}) });
      return { outcome };
    };
    // ⚠️ This `unavailable` is a CLIENT-SIDE REFUSAL, not a connectivity error: nothing was sent,
    // the endpoint may be perfectly well, and a retry of the same request fails the same way. It
    // keeps the outcome id (no new id in the vocabulary) and differs only in this cause (owner
    // decision 2026-12-24, Story 8.2's review). It is a backstop: a caller disables its action with
    // a reason before a request like this can be made (RFC-009 Decision 4), so a request the
    // schema refuses is a bug in that caller. The one refusal that is not the caller's: no visitor
    // token (it could not be minted or read, for example no `crypto.randomUUID` outside a secure
    // context), reported without issues or with the path `visitor`.
    const refuse = (issues?: DesignerDiagnostic['issues']) =>
      fail('unavailable', 'refused_request', issues);

    // Before the parse: a caller that computes the time left can legitimately reach zero, which the
    // schema would refuse, and that is a `timeout`.
    if (input.deadlineMs < MIN_SEND_DEADLINE_MS) return fail('timeout', 'deadline_too_short');
    if (signal.aborted) return fail('unavailable', 'aborted');

    // The Worker checks a request's structure only, so this parse is the only place the contract's
    // bounds hold (RFC-009 Decision 4). Before the token is read: a refused request needs none.
    const parsed = DesignerRequestSchema.safeParse({
      ...input,
      type,
      visitor: PLACEHOLDER_VISITOR,
    });
    if (!parsed.success) return refuse(issuesOf(parsed.error));
    if (utf8ByteLength(JSON.stringify(parsed.data)) > MAX_REQUEST_BODY_BYTES) {
      return refuse([{ path: [], code: 'too_big' }]);
    }

    let visitor: z.ZodSafeParseResult<string>;
    try {
      visitor = VisitorTokenSchema.safeParse(await visitorToken());
    } catch {
      return refuse();
    }
    if (!visitor.success) {
      return refuse(visitor.error.issues.map(({ code }) => ({ path: ['visitor'], code })));
    }
    // The PARSED request is what is sent: it carries the contract's fields and no others, so a
    // caller that passes a wider object does not send the rest of it (Decision L.4).
    const body = JSON.stringify({ ...parsed.data, visitor: visitor.data });

    const exchanged = await exchange(
      DESIGN_PATH,
      // The one header the Worker's CORS policy allows: any other fails the preflight.
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body },
      parsed.data.deadlineMs,
      signal,
    );
    if ('cause' in exchanged) {
      const { cause } = exchanged;
      return fail(cause === 'deadline' ? 'timeout' : 'unavailable', cause);
    }
    const response = responseSchema.safeParse(exchanged.body);
    if (!response.success) return fail('unavailable', 'bad_response', issuesOf(response.error));
    return response.data;
  }

  return {
    describe: (input, signal) =>
      request('describe', 'describe', DescribeResponseSchema, input, signal),
    refine: (input, signal) => request('refine', 'refine', DescribeResponseSchema, input, signal),
    suggestNames: (input, signal) =>
      request('suggestNames', 'names', NamesResponseSchema, input, signal),
    explain: (input, signal) => request('explain', 'explain', ExplainResponseSchema, input, signal),
    async status(signal) {
      const fail = (cause: DesignerDiagnosticCause, issues?: DesignerDiagnostic['issues']) => {
        report({ method: 'status', cause, ...(issues ? { issues } : {}) });
        return { status: 'unavailable' } as const;
      };
      const exchanged = await exchange(STATUS_PATH, { method: 'GET' }, STATUS_TIMEOUT_MS, signal);
      if ('cause' in exchanged) return fail(exchanged.cause);
      const response = DesignerStatusResponseSchema.safeParse(exchanged.body);
      return response.success ? response.data : fail('bad_response', issuesOf(response.error));
    },
  };
}
