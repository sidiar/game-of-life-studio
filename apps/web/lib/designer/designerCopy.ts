import {
  FACT_RUN_PROTOCOL,
  type DesignerFailureOutcome,
  type ClaimableFact,
  type FactValue,
  type MeasuredTraits,
  type RuleWarningId,
  type TaggedSentence,
  type TraitClaim,
  type TraitMismatch,
} from '@gol/designer';
import type { DraftReport, FailedAction } from './aiSession';
import { availabilityMessage, BY_HAND, restingUntil } from './availabilityCopy';
import type { DesignerSizeBlock } from './designerSize';
import type { AiTriggerBlock } from './useNameSuggestions';

// Every sentence the ✨ features say about why they cannot do something (`failure-modes.md`,
// RFC-009 Decision 3). Suitable for children, and never a raw error or an outcome id.

const TOO_LARGE: Record<DesignerSizeBlock, string> = {
  too_many_rules: 'This organism has too many rules for the AI designer',
  too_many_conditions: "One of this organism's rules has too many conditions for the AI designer",
  too_large: 'This organism is too large for the AI designer',
};

/** Why a ✨ trigger is disabled: its tooltip, and its description for a screen reader. */
export function triggerBlockReason(block: AiTriggerBlock): string {
  switch (block.kind) {
    case 'busy':
      return '✨ AI is working…';
    case 'panel_failed':
      return '✨ AI could not be loaded. Save your organism, then reload the page.';
    case 'availability':
      // An available designer blocks nothing, so there is always a message.
      return availabilityMessage(block.status, 'editor')?.title ?? '';
    case 'size':
      return TOO_LARGE[block.block];
    case 'no_rules':
      return "Add a rule first: there's nothing to explain yet.";
    case 'rules_invalid':
      return 'Finish or remove the rules that have errors first.';
    case 'no_prompt':
      // The empty box beside the button is the reason.
      return '';
  }
}

const OFF_TOPIC =
  'I can only help design organisms. Try describing how yours lives, grows or dies.';
const RESTING = 'The AI designer is resting right now. You can still build organisms by hand.';

const FAILURES: Record<DesignerFailureOutcome, string | ((retryAfterSeconds?: number) => string)> =
  {
    invalid_output: "I couldn't build that one. Try describing it another way.",
    off_topic: OFF_TOPIC,
    unsafe: "I can't help with that one. Try describing how your organism lives, grows or dies.",
    // Never says that it was noticed.
    injection: OFF_TOPIC,
    rate_limited: "You've designed a lot. Take a break and try again in a few minutes.",
    budget_exhausted: (retryAfterSeconds) => `${restingUntil(retryAfterSeconds)} ${BY_HAND}`,
    unavailable: RESTING,
    timeout: RESTING,
  };

const NAMES_OFF_TOPIC =
  'I can only suggest names for organisms. Try changing its name or description.';

/** Where a names request needs its own words: its user described nothing. */
const NAMES_FAILURES: Partial<Record<DesignerFailureOutcome, string>> = {
  invalid_output: "I couldn't come up with names this time. Try again.",
  off_topic: NAMES_OFF_TOPIC,
  unsafe: "I can't suggest names for this one. Try changing its name or description.",
  injection: NAMES_OFF_TOPIC,
};

const EXPLAIN_OFF_TOPIC = 'I can only explain organisms. Try changing its name or description.';

/** Explain's user described nothing either. */
const EXPLAIN_FAILURES: Partial<Record<DesignerFailureOutcome, string>> = {
  invalid_output: "I couldn't explain this one. Try again.",
  off_topic: EXPLAIN_OFF_TOPIC,
  unsafe: "I can't explain this one. Try changing its name or description.",
  injection: EXPLAIN_OFF_TOPIC,
};

const REFINE_OFF_TOPIC =
  'I can only change how this organism lives, grows or dies. Try saying what should be different.';

const REFINE_FAILURES: Partial<Record<DesignerFailureOutcome, string>> = {
  invalid_output: "I couldn't make that change. Try saying it another way.",
  off_topic: REFINE_OFF_TOPIC,
  unsafe:
    "I can't help with that one. Try saying what should change about how it lives, grows or dies.",
  injection: REFINE_OFF_TOPIC,
};

const OWN_FAILURES: Record<FailedAction, Partial<Record<DesignerFailureOutcome, string>>> = {
  names: NAMES_FAILURES,
  describe: {},
  explain: EXPLAIN_FAILURES,
  refine: REFINE_FAILURES,
};

/** What a request that failed says in its turn. */
export function failureMessage(
  action: FailedAction,
  outcome: DesignerFailureOutcome,
  retryAfterSeconds?: number,
): string {
  const message = OWN_FAILURES[action][outcome] ?? FAILURES[outcome];
  return typeof message === 'string' ? message : message(retryAfterSeconds);
}

// `behaviour-facts.md`'s meanings. A `Record`, so that a new warning is a compile error until worded.
const WARNINGS: Record<RuleWarningId, string> = {
  shadowedByDie:
    'This Survive rule never applies: a Die rule removes those cells first, because Die rules run before Survive rules.',
  unsatisfiable: "This rule can never apply: its conditions can't all be true at once.",
  bornOnLiving:
    "This Born rule only matches the organism's own living cells. It doesn't create a new cell: it keeps the cell alive and resets its age. Survive may be what you meant.",
  notOwnCell:
    "This rule never applies: Die and Survive rules only look at the organism's own cells, and this one can only match an empty cell or another organism's. To react to rivals nearby, use Occupant Neighbor Count.",
  noBornRule:
    'This organism has no Born rule, so it can never spread beyond the cells it is placed in.',
};

/** What a rule check found, in the app's own words (no AI). */
export function warningSentence(id: RuleWarningId): string {
  return WARNINGS[id];
}

export type FactTag = Extract<TaggedSentence['tag'], { kind: 'fact' }>;

function factValueText({ fact, value }: Pick<FactTag, 'fact' | 'value'>): string {
  if (Array.isArray(value)) return value.length === 0 ? 'none' : value.join(', ');
  if (typeof value === 'object') return `≥ ${value.atLeast}`;
  // That age was set by the end of the run and not by a death. Display only: the value is unchanged.
  if (fact === 'maxAge' && value === FACT_RUN_PROTOCOL.generations)
    return `${value} (the whole run)`;
  return String(value);
}

/**
 * The chip of a sentence about a measured fact. Rules are never named here, because an id means
 * nothing to a user: the chip's rule buttons follow the text (`factChipRuleIds`).
 */
export function factChipText(tag: FactTag): string {
  const { fact, run, value } = tag;
  const prefix = run === 'withRival' ? 'with a rival · ' : '';
  switch (fact) {
    case 'neverFired':
    case 'needsRival':
    case 'needsTarget':
      return factChipRuleIds(tag).length === 0 ? `${fact}: none` : fact;
    case 'ruleFired':
      return `${prefix}fired: ${factValueText({ fact, value })}`;
    default:
      return `${prefix}${fact}: ${factValueText({ fact, value })}`;
  }
}

const isRuleIdList = (value: FactValue): value is string[] => Array.isArray(value);

/** The rules a fact's chip points at: the counted one, or the list the fact is. */
export function factChipRuleIds({ fact, value, ruleId }: FactTag): readonly string[] {
  switch (fact) {
    case 'ruleFired':
      return ruleId === undefined ? [] : [ruleId];
    case 'neverFired':
    case 'needsRival':
    case 'needsTarget':
      return isRuleIdList(value) ? value : [];
    default:
      return [];
  }
}

/** ✨ Describe's own `too_large`: `TOO_LARGE`'s sentences are about an organism, which a prompt is not. */
export const DESCRIBE_TOO_LARGE =
  'That description is too large for the AI designer. Try a shorter one.';

const UNSAVED = 'Nothing is saved until you click Save.';

const rulesText = (count: number) => `${count} ${count === 1 ? 'rule' : 'rules'}`;

/** The draft turn's sentence. */
export function draftBuiltSentence({ name, ruleCount }: DraftReport): string {
  return `I built “${name}” with ${rulesText(ruleCount)}. ${UNSAVED}`;
}

/** The same for a draft a follow-up changed. */
export function draftChangedSentence({ name, ruleCount }: DraftReport): string {
  return `I changed “${name}”. It now has ${rulesText(ruleCount)}. ${UNSAVED}`;
}

/** The chip of a trait the draft claimed, beside its measurement when the two disagree (CAP-3). */
export function claimChipText({ fact, value }: TraitClaim, mismatch?: TraitMismatch): string {
  const claimed = factValueText({ fact, value });
  return mismatch === undefined
    ? `${fact}: ${claimed} ✓`
    : `${fact}: intended ${claimed} · measured ${factValueText({ fact, value: mismatch.measured })}`;
}

type Measured = Required<MeasuredTraits>;

const TREND_CLAUSES: Record<Measured['trend'], string> = {
  dies_out: 'dies out',
  stable: 'stays about the same size',
  grows: 'keeps growing',
  shrinks: 'shrinks',
  wanders: 'keeps changing without settling',
};

// What the draft was measured to do, after "it". By fact, so that a new claimable one is a compile
// error until worded.
const MEASURED_CLAUSES: { readonly [Fact in ClaimableFact]: (measured: Measured[Fact]) => string } =
  {
    trend: (trend) => TREND_CLAUSES[trend],
    oscillation: (perSeed) => {
      const [period] = perSeed;
      if (perSeed.some((other) => other !== period)) {
        return 'blinks differently from one test dish to the next';
      }
      return period === 'none' ? "doesn't blink" : `blinks every ${period} cycles`;
    },
    maxAge: (age) => {
      if (typeof age === 'object') return `has cells that reach age ${age.atLeast} or more`;
      return age === FACT_RUN_PROTOCOL.generations
        ? 'has cells that live through the whole test run'
        : `has cells that reach age ${age} at most`;
    },
  };

const measuredClause = <Fact extends ClaimableFact>(fact: Fact, measured: Measured[Fact]) =>
  MEASURED_CLAUSES[fact](measured);

const mismatchSentence = (mismatches: readonly TraitMismatch[]) =>
  `This one may not behave quite as described: it ${mismatches
    .map(({ fact, measured }) => measuredClause(fact, measured))
    .join(', and ')}.`;

/** The note of an `ok_mismatch` draft (`failure-modes.md`). */
export function mismatchNote(mismatches: readonly TraitMismatch[]): string {
  return `${mismatchSentence(mismatches)} You can keep it, tweak it, or try again.`;
}

/** What the Editor says once it has opened on a draft. */
export function draftAnnouncement({ name, mismatches }: DraftReport): string {
  return `Draft ready: “${name}”. ${mismatches.length === 0 ? UNSAVED : mismatchSentence(mismatches)}`;
}
