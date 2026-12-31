import type { FactRunOrganism, GridFacts } from '@gol/simulation';
import type { MeasuredTraits, TraitClaim } from './factSchemas';
import { FACT_RUN_PROTOCOL } from './factRunProtocol';
import type { DescribeInput, DesignerAbortSignal, OrganismDesigner } from './organismDesigner';
import type { DesignerFailureOutcome } from './outcomes';
import type { DescribeResult } from './resultSchemas';
import { compareClaims, type ClaimComparison, type TraitMismatch } from './traitClaims';
import { validateDescribeOutput, type DescribeRuleChecks } from './validateDescribeOutput';

/**
 * Runs `FACT_RUN_PROTOCOL` on the organism ALONE, never the rival run: claims are about the solo run
 * (RFC-009 Decision 5). `null` when the signal stopped it.
 */
export type MeasureTraits = (
  organism: FactRunOrganism,
  signal: DesignerAbortSignal,
) => Promise<GridFacts | null>;

export interface DescribeWithTraitCheckDeps {
  readonly designer: Pick<OrganismDesigner, 'describe'>;
  readonly measure: MeasureTraits;
  readonly checkRules: DescribeRuleChecks;
  /** Milliseconds, on any clock that does not go back. */
  readonly now: () => number;
}

/** `deadlineMs` is for the whole Describe; the repair is given what is left of it. */
export type DescribeWithTraitCheckRequest = Omit<DescribeInput, 'traitRepair'>;

/**
 * `ok_mismatch` exists only here, never on the wire (RFC-009 Decision 4). `promptVersion` is that of
 * the response whose draft is returned or, with no draft, of the last response.
 *
 * `result.claims` are always the first draft's, a repaired draft's too: they are what `mismatches`
 * compares with `measured`, the values measured on the draft returned.
 */
export type DescribeWithTraitCheckResult =
  | { outcome: 'ok'; result: DescribeResult; promptVersion?: string }
  | {
      outcome: 'ok_mismatch';
      result: DescribeResult;
      mismatches: TraitMismatch[];
      measured: MeasuredTraits;
      /**
       * How the repair request failed, if it did: the draft is still good, but `budget_exhausted`
       * turns the ✨ actions off (RFC-009 Decision 10).
       */
      repairOutcome?: DesignerFailureOutcome;
      retryAfterSeconds?: number;
      promptVersion?: string;
    }
  | { outcome: DesignerFailureOutcome; retryAfterSeconds?: number; promptVersion?: string };

/**
 * One Describe, checked: a draft is `ok` only when its measurement matches everything the first one
 * claims, and a mismatch gets at most one trait repair, none when no time is left for it (CAP-3,
 * RFC-009 Decision 5). At most 2 requests and 2 fact runs.
 *
 * Always resolves. It sets no timer: the caller's signal ends the deadline and the user's cancel
 * alike, and `now` tells the two apart.
 */
export async function describeWithTraitCheck(
  { designer, measure, checkRules, now }: DescribeWithTraitCheckDeps,
  request: DescribeWithTraitCheckRequest,
  signal: DesignerAbortSignal,
): Promise<DescribeWithTraitCheckResult> {
  const deadlineAt = now() + request.deadlineMs;

  /** `null` when it could not be finished, for whatever reason. */
  async function measureClaims(
    organism: FactRunOrganism,
    claims: readonly TraitClaim[],
  ): Promise<ClaimComparison | null> {
    let facts: GridFacts | null;
    try {
      facts = await measure(organism, signal);
    } catch {
      return null;
    }
    return facts && compareClaims(claims, facts, FACT_RUN_PROTOCOL);
  }

  const response = await designer.describe(request, signal);
  if (response.outcome !== 'ok') return response;
  const version = promptVersionOf(response);
  // The client trusts no response, not even one its own endpoint has validated.
  const first = validateDescribeOutput(response.result, { checkRules });
  if (!first.ok) return { outcome: 'invalid_output', ...version };
  if (first.result.claims.length === 0) return { outcome: 'ok', result: first.result, ...version };

  const { claims } = first.result;
  const comparison = await measureClaims(first.candidate, claims);
  if (comparison === null) {
    return { outcome: now() >= deadlineAt ? 'timeout' : 'unavailable', ...version };
  }
  if (comparison.mismatches.length === 0)
    return { outcome: 'ok', result: first.result, ...version };

  const firstDraft = {
    outcome: 'ok_mismatch',
    result: first.result,
    ...comparison,
    ...version,
  } as const;
  const deadlineMs = Math.floor(deadlineAt - now());
  if (deadlineMs < 1) return firstDraft;

  const traitRepair = { draft: first.result, claims, measured: comparison.measured };
  const repair = await designer.describe({ ...request, deadlineMs, traitRepair }, signal);
  if (repair.outcome !== 'ok') {
    const { outcome, retryAfterSeconds } = repair;
    return {
      ...firstDraft,
      repairOutcome: outcome,
      ...(retryAfterSeconds !== undefined && { retryAfterSeconds }),
    };
  }
  // The first draft's claims again, never the repair's own: they come from the user's description,
  // which has not changed, and the repair was told what was measured and could just claim that.
  const repaired = validateDescribeOutput(repair.result, { checkRules, firstDraftClaims: claims });
  if (!repaired.ok) return firstDraft;

  const second = await measureClaims(repaired.candidate, claims);
  if (second === null) return firstDraft;
  const repairedDraft = { result: repaired.result, ...promptVersionOf(repair) };
  return second.mismatches.length === 0
    ? { outcome: 'ok', ...repairedDraft }
    : { outcome: 'ok_mismatch', ...repairedDraft, ...second };
}

/** The key is left out, not set to `undefined`, when there is none. */
function promptVersionOf({ promptVersion }: { promptVersion?: string }): {
  promptVersion?: string;
} {
  return promptVersion === undefined ? {} : { promptVersion };
}
