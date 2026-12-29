// The three-phase strategy's analysis companion (RFC-009 Decision 6): the same cycle, plus which
// rule decided each cell, and the rule warnings of this precedence. It lives beside the strategy
// because both answers depend on its phases.
import type { FactRunOrganism, StrategyAnalysis } from '../facts/types';
import type { Grid } from '../grid/grid';
import { birthSurvivalPhase } from './birthSurvivalPhase';
import type { Claims } from './claims';
import { compileCountingSession } from './compileCountingSession';
import type { RuleCounters } from './compileCountingSession';
import { conflictPhase } from './conflictPhase';
import { deathPhase } from './deathPhase';
import type { Rng } from './rng';
import { checkThreePhaseRules } from './threePhaseRuleChecks';
import type { SimulationDeps } from './threePhaseStep';

/**
 * Adds one to the rule behind every claim that won its cell. `occupant` is the grid after Phase 3.
 *
 * An organism makes at most one claim on a cell (`claims.ts` invariant 2), so "the cell now holds the
 * claimant" is exactly "this claim won". A birth or a survival that lost its contest adds nothing; a
 * birth on the organism's own cell does count, because its action applied.
 *
 * @throws Error when `claimedRules` does not line up with `claims`: from there on every count would go
 *   to another rule.
 */
export function countAppliedClaims(
  claims: Claims,
  claimedRules: readonly number[],
  occupant: Grid['occupant'],
  counters: readonly RuleCounters[],
): void {
  const { cellIndex, ref } = claims;
  if (claimedRules.length !== cellIndex.length) {
    throw new Error(
      `counting step: ${claimedRules.length} matched rules for ${cellIndex.length} claims`,
    );
  }
  for (let i = 0; i < cellIndex.length; i++) {
    if (occupant[cellIndex[i]] === ref[i]) counters[ref[i] - 1].applied[claimedRules[i]]++;
  }
}

/**
 * ⚠️ Composes the three phases itself, not through `threePhaseStep`: it needs the claims between
 * Phase 2 and Phase 3. `strategyAnalysis.test.ts` pins its grids equal to `activeStrategy`'s, which is
 * what keeps this composition from drifting (RFC-009 Risk 4).
 *
 * ⚠️ Everything read after creation is copied: the Dominances here, the rules and their ids in the
 * compile. A fact run spans many frames, and an organism edited between two slices would otherwise
 * give facts of two different organisms (see `createActiveFactRunStep`).
 */
export const threePhaseAnalysis: StrategyAnalysis = {
  checkRules: checkThreePhaseRules,
  createCountingStep(organisms: readonly FactRunOrganism[], rng: Rng) {
    const claimedRules: number[] = [];
    const { counters, ...session } = compileCountingSession(organisms, claimedRules);
    const roster = organisms.map(({ dominance }) => ({ dominance }));
    const deps: SimulationDeps = { ...session, organisms: roster, rng };

    return {
      step(source, destination) {
        deathPhase(source, destination, deps);
        claimedRules.length = 0;
        const claims = birthSurvivalPhase(destination, deps);
        conflictPhase(destination, claims, deps);
        countAppliedClaims(claims, claimedRules, destination.occupant, counters);
        return destination;
      },
      maxRelevantAge: session.maxRelevantAge,
      refById: session.refById,
      ruleFired(organismId) {
        const ref = session.refById.get(organismId);
        if (ref === undefined) {
          throw new Error(`ruleFired: the step's roster has no organism "${organismId}"`);
        }
        const { ruleIds, applied } = counters[ref - 1];
        const byId = new Map<string, number>();
        ruleIds.forEach((id, index) => byId.set(id, (byId.get(id) ?? 0) + applied[index]));
        // `fromEntries` and not assignment: a rule id is opaque, and `record['__proto__'] = 3` sets
        // nothing.
        return Object.fromEntries(byId);
      },
    };
  },
};
