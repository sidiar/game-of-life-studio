// The counting twin of `compileSession`, for the fact measurement only (RFC-009 Decision 6). Play
// mode, the preview and the benchmark never load it. It is not in `../session/`: it mirrors Phase 2's
// drop of a non-incumbent `survive`, which only the three-phase strategy knows about.
import { compileRule, compileSession, internRule } from '../session/compileEvaluators';
import type {
  CompilableOrganism,
  CompiledSession,
  OrganismEvaluators,
} from '../session/compileEvaluators';

/** One organism's counts, by rule index: ids come back in only when the counts are read. */
export interface RuleCounters {
  /** Copied at creation. Two rules may share an id; the schema does not forbid it. */
  readonly ruleIds: readonly string[];
  /** Same length and order as `ruleIds`. Written by the evaluators (Die) and by the step. */
  readonly applied: number[];
}

export interface CompiledCountingSession extends CompiledSession {
  /** ROSTER-indexed, read as `counters[ref - 1]` like `ConflictDeps.organisms` (M14). */
  readonly counters: readonly RuleCounters[];
}

/**
 * Compiles a roster like `compileSession`, with evaluators that give the same answers and also note
 * which rule gave them.
 *
 * - A Die match is counted at once: Phase 1 asks only a cell's occupant and applies every match.
 * - A Born or Survive match is only a claim, so its rule index is pushed onto `claimedRules`, one
 *   entry per claim and in the claims' order. The caller owns that list, empties it before each
 *   Phase 2 and counts the claims that won.
 *
 * ⚠️ No evaluator cache. `compileSession` hands one object to organisms with equal `contentHash`
 * lists (Decision E.4); shared here, each would count the other's matches as its own.
 *
 * @throws RuleCompilationError from `compileSession`, unchanged.
 */
export function compileCountingSession(
  organisms: readonly CompilableOrganism[],
  claimedRules: number[],
): CompiledCountingSession {
  // Each rule list is read once, so the validated array is the compiled one, as in `compileSession`.
  const roster = organisms.map(({ id, survivalRules }) => ({ id, survivalRules }));
  // First, for its validation sweep: nothing below is compiled from rules it has not accepted.
  const { refById, maxRelevantAge } = compileSession(roster);

  const evaluatorsByRef: (OrganismEvaluators | null)[] = [null];
  const counters: RuleCounters[] = [];
  for (const { survivalRules } of roster) {
    const applied = survivalRules.map(() => 0);
    const compiled = survivalRules.map((rule, index) => ({
      index,
      action: rule.payload.action,
      matches: compileRule(internRule(rule, refById)),
    }));
    // The partition of `compileOrganism`: persisted order kept inside each list (FR-2.6).
    const death = compiled.filter(({ action }) => action === 'die');
    const birthSurvival = compiled.filter(({ action }) => action !== 'die');

    counters.push({ ruleIds: survivalRules.map(({ id }) => id), applied });
    evaluatorsByRef.push({
      resolvesToDeath: (cell) => {
        const match = death.find(({ matches }) => matches(cell));
        if (match === undefined) return false;
        applied[match.index]++;
        return true;
      },
      resolveBirthSurvival: (cell) => {
        const match = birthSurvival.find(({ matches }) => matches(cell));
        if (match === undefined) return null;
        // Phase 2 makes no claim of a `survive` on a cell the organism does not hold, so an entry
        // for it would shift every later claim onto the wrong rule.
        if (match.action !== 'survive' || cell.state === 'alive') claimedRules.push(match.index);
        return match.action;
      },
    });
  }

  return { evaluatorsByRef, refById, maxRelevantAge, counters };
}
