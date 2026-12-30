/**
 * ⚠️ Constants only, and no import: `lib/designerFactory.ts` is in the first load of three routes,
 * and reading this number from `httpDesigner.ts` instead would bring the whole client with it
 * (AR-3). Nothing but the bundle number would show it.
 */

/** `status()` answers a yes-or-no question behind no spinner, so it gives up early. */
export const STATUS_TIMEOUT_MS = 5_000;

/**
 * A request with less time left than its type's number is not sent. The endpoint refuses to start a
 * model call under its prompt version's `minCallMs`, so such a request is a certain `timeout` that
 * still spends one of the visitor's 10 requests per 10 minutes (Story 8.4's third review).
 *
 * ⚠️ Copies of `minCallMs` in apps/designer-endpoint (`names@1`, `explain@1`), which the client cannot
 * read: a later prompt version with another floor does not move them. `describe` and `refine` have no
 * prompt version yet, and hold the lowest floor there is.
 */
export const MIN_SEND_DEADLINE_MS = {
  describe: 4_000,
  refine: 4_000,
  names: 4_000,
  explain: 6_000,
} as const;
