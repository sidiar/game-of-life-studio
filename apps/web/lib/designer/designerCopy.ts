import {
  FACT_RUN_PROTOCOL,
  type DesignerFailureOutcome,
  type DesignerStatus,
  type FactValue,
  type RuleWarningId,
  type TaggedSentence,
} from '@gol/designer';
import type { FailedAction } from './aiSession';
import type { DesignerSizeBlock } from './designerSize';
import type { AiTriggerBlock } from './useNameSuggestions';

// Every sentence the ✨ features say about why they cannot do something (`failure-modes.md`,
// RFC-009 Decision 3). Suitable for children, and never a raw error or an outcome id.

const BY_HAND = 'You can still build and edit organisms by hand.';
const DAY_SECONDS = 86_400;

/**
 * Names the limit itself, because a turn and a tooltip show this sentence alone.
 *
 * The daily cap ends within a day and the monthly one later. On the last day of a month both end
 * tomorrow, and the endpoint does not say which cap it was: "until tomorrow" is true both ways,
 * "for today" is not when it was the monthly one (accepted as rare, owner decision 2026-12-29).
 * A failure may come without its time, and then no day is promised.
 */
function restingUntil(retryAfterSeconds: number | undefined): string {
  if (retryAfterSeconds === undefined) {
    return '✨ AI has reached its limit and is resting for now.';
  }
  return retryAfterSeconds <= DAY_SECONDS
    ? '✨ AI has reached its limit for today and is resting until tomorrow.'
    : '✨ AI has reached its limit for this month and is resting until next month.';
}

export interface AvailabilityMessage {
  title: string;
  body: string;
}

/** Why the ✨ features are off, or `null` when they are not (or it is not known yet). */
export function availabilityMessage(status: DesignerStatus | null): AvailabilityMessage | null {
  if (status === null) return null;
  switch (status.status) {
    case 'available':
      return null;
    case 'not_configured':
      return { title: "✨ AI isn't set up in this build.", body: BY_HAND };
    case 'budget_exhausted':
      return {
        title: restingUntil(status.retryAfterSeconds),
        body: `The ✨ features are off until it's back. ${BY_HAND}`,
      };
    case 'unavailable':
      return {
        title: 'The AI designer is resting right now.',
        // The last sentence is for a client whose code could not be fetched, which only a reload
        // brings back (`lib/designerFactory.ts`). The port cannot say that this was the cause, so
        // it is shown for every `unavailable`. Saving comes first: nothing in the Editor guards a
        // reload, and offline, the commonest cause, a reload loses the draft and the page.
        body: 'You can still build organisms by hand. If it stays this way, save your organism, then reload the page.',
      };
  }
}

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
      return availabilityMessage(block.status)?.title ?? '';
    case 'size':
      return TOO_LARGE[block.block];
    case 'no_rules':
      return "Add a rule first: there's nothing to explain yet.";
    case 'rules_invalid':
      return 'Finish or remove the rules that have errors first.';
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

const OWN_FAILURES: Record<FailedAction, Partial<Record<DesignerFailureOutcome, string>>> = {
  names: NAMES_FAILURES,
  describe: {},
  explain: EXPLAIN_FAILURES,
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
