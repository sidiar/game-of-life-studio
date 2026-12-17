import { z } from 'zod';

/**
 * Every way an LLM request can end, as `failure-modes.md` tables them and in that table's order.
 * This is the vocabulary CAP-7 logs and the UI switches on, so it lists all ten ids, including
 * `ok_mismatch`, which no endpoint response ever carries (see `WIRE_FAILURE_OUTCOMES`).
 * `outcomes.test.ts` reads the spec table off disk, so the two cannot drift.
 */
export const DesignerOutcomeSchema = z.enum([
  'ok',
  'ok_mismatch',
  'invalid_output',
  'off_topic',
  'unsafe',
  'injection',
  'rate_limited',
  'budget_exhausted',
  'unavailable',
  'timeout',
]);
export type DesignerOutcome = z.infer<typeof DesignerOutcomeSchema>;

/**
 * The failures a port method or the endpoint can return. `ok_mismatch` is not one of them: the
 * endpoint never sends it (RFC-009 Decision 4), and the client produces it after the trait check
 * in Story 8.14's `describeWithTraitCheck`, which defines its own result type for it.
 */
export const DesignerFailureOutcomeSchema = DesignerOutcomeSchema.exclude(['ok', 'ok_mismatch']);
export type DesignerFailureOutcome = z.infer<typeof DesignerFailureOutcomeSchema>;
export const WIRE_FAILURE_OUTCOMES: readonly DesignerFailureOutcome[] =
  DesignerFailureOutcomeSchema.options;

/**
 * What every port method except `status()` resolves to. A discriminated union on `outcome` so a
 * caller cannot read `result` without first checking for `ok`. `retryAfterSeconds` travels with a
 * failure because Story 8.8 chooses "back tomorrow" or "back next month" from it.
 */
export type DesignerResult<T> =
  | { outcome: 'ok'; result: T; promptVersion?: string }
  | { outcome: DesignerFailureOutcome; retryAfterSeconds?: number; promptVersion?: string };

const PromptVersionSchema = z.string().min(1);
const RetryAfterSecondsSchema = z.number().int().nonnegative();

/**
 * The `POST /v1/design` response for one request type: `{ outcome, promptVersion?,
 * retryAfterSeconds?, result? }`, where only `ok` carries a `result` and `ok_mismatch` is rejected
 * (RFC-009 Decision 4). A factory because the result's shape depends on the request type; the
 * parsed value is assignable to `DesignerResult<z.infer<typeof result>>`.
 */
export function designerResponseSchema<T extends z.ZodType>(result: T) {
  return z.discriminatedUnion('outcome', [
    z.object({
      outcome: z.literal('ok'),
      promptVersion: PromptVersionSchema.optional(),
      result,
    }),
    z.object({
      outcome: DesignerFailureOutcomeSchema,
      promptVersion: PromptVersionSchema.optional(),
      retryAfterSeconds: RetryAfterSecondsSchema.optional(),
      result: z.never().optional(),
    }),
  ]);
}

/** The four availability values the port's `status()` can report (RFC-009 Decision 2). */
export const DesignerStatusValueSchema = z.enum([
  'available',
  'budget_exhausted',
  'unavailable',
  'not_configured',
]);
export type DesignerStatusValue = z.infer<typeof DesignerStatusValueSchema>;
export const DESIGNER_STATUSES: readonly DesignerStatusValue[] = DesignerStatusValueSchema.options;

const BudgetExhaustedStatusSchema = z.object({
  status: z.literal('budget_exhausted'),
  retryAfterSeconds: RetryAfterSecondsSchema,
});

/**
 * An object rather than a bare string: `budget_exhausted` carries `retryAfterSeconds`, and the
 * app re-checks availability once it has passed (RFC-009 Decision 10). A string union would drop
 * the number at the port.
 */
export const DesignerStatusSchema = z.discriminatedUnion('status', [
  z.object({ status: z.enum(['available', 'unavailable', 'not_configured']) }),
  BudgetExhaustedStatusSchema,
]);
export type DesignerStatus = z.infer<typeof DesignerStatusSchema>;

/**
 * The `GET /v1/status` body. The same shape minus `not_configured`, which only the client's
 * unconfigured port produces: an endpoint that answers is, by definition, configured.
 */
export const DesignerStatusResponseSchema = z.discriminatedUnion('status', [
  z.object({ status: z.enum(['available', 'unavailable']) }),
  BudgetExhaustedStatusSchema,
]);
export type DesignerStatusResponse = z.infer<typeof DesignerStatusResponseSchema>;
