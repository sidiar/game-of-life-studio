import { factValuesEqual, type FactRunProtocol, type GridFacts } from '@gol/simulation';
import type { ClaimableFact, MaxAgeValue, MeasuredTraits, TraitClaim } from './factSchemas';

/** A claim the measurement does not bear out. `oscillation` is claimed once and measured per seed. */
export type TraitMismatch = {
  [Fact in ClaimableFact]: {
    fact: Fact;
    claimed: Extract<TraitClaim, { fact: Fact }>['value'];
    measured: NonNullable<MeasuredTraits[Fact]>;
  };
}[ClaimableFact];

export interface ClaimComparison {
  mismatches: TraitMismatch[];
  /** The claimed facts only, as measured: what a trait repair sends back to the model. */
  measured: MeasuredTraits;
}

/**
 * CAP-3's comparison of what a draft claims with what its solo run measured (`behaviour-facts.md`,
 * "When a claim matches"). Values are compared in canonical form (RFC-009 Decision 6).
 */
export function compareClaims(
  claims: readonly TraitClaim[],
  facts: GridFacts,
  protocol: Pick<FactRunProtocol, 'generations'>,
): ClaimComparison {
  const mismatches: TraitMismatch[] = [];
  const measured: MeasuredTraits = {};
  for (const { fact, value } of claims) {
    switch (fact) {
      case 'trend':
        measured.trend = facts.trend;
        if (!factValuesEqual(fact, value, facts.trend)) {
          mismatches.push({ fact, claimed: value, measured: facts.trend });
        }
        break;
      case 'oscillation': {
        const perSeed = [...facts.oscillation];
        measured.oscillation = perSeed;
        // One claimed period must hold in every seed.
        const claimedPerSeed = perSeed.map(() => value);
        if (!factValuesEqual(fact, claimedPerSeed, perSeed)) {
          mismatches.push({ fact, claimed: value, measured: perSeed });
        }
        break;
      }
      case 'maxAge':
        measured.maxAge = facts.maxAge;
        if (!maxAgeMatches(value, facts.maxAge, protocol.generations)) {
          mismatches.push({ fact, claimed: value, measured: facts.maxAge });
        }
        break;
    }
  }
  return { mismatches, measured };
}

/**
 * ⚠️ A plain age equal to the run's length is a lower bound, not an age at which cells die: the run
 * ended and the cell did not. Read literally, "cells live 500 cycles" would be a mismatch that no
 * repair can fix. The accepted cost: against such a measurement a claim above the run's length
 * cannot be disproved, not even "cells die at exactly 500" (owner decision, 2026-12-31). This is the
 * one place that looks inside a fact value instead of comparing canonical forms.
 */
function maxAgeMatches(claimed: MaxAgeValue, measured: MaxAgeValue, generations: number): boolean {
  if (measured === generations) {
    return (typeof claimed === 'number' ? claimed : claimed.atLeast) >= generations;
  }
  return factValuesEqual('maxAge', claimed, measured);
}
