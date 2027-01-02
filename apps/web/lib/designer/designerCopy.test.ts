import {
  FACT_RUN_PROTOCOL,
  RuleWarningIdSchema,
  WIRE_FAILURE_OUTCOMES,
  type DesignerStatus,
  type TraitClaim,
  type TraitMismatch,
} from '@gol/designer';
import { describe, expect, it } from 'vitest';
import {
  claimChipText,
  DESCRIBE_TOO_LARGE,
  draftAnnouncement,
  draftBuiltSentence,
  draftChangedSentence,
  factChipRuleIds,
  factChipText,
  failureMessage,
  mismatchNote,
  triggerBlockReason,
  warningSentence,
  type FactTag,
} from './designerCopy';
import type { DraftReport, FailedAction } from './aiSession';
import type { AiTriggerBlock } from './useNameSuggestions';

const exhausted = (retryAfterSeconds: number): DesignerStatus => ({
  status: 'budget_exhausted',
  retryAfterSeconds,
});

describe('triggerBlockReason', () => {
  it.each<[AiTriggerBlock, string]>([
    [{ kind: 'busy' }, '✨ AI is working…'],
    [
      { kind: 'panel_failed' },
      '✨ AI could not be loaded. Save your organism, then reload the page.',
    ],
    [
      { kind: 'availability', status: { status: 'not_configured' } },
      "✨ AI isn't set up in this build.",
    ],
    [
      { kind: 'availability', status: exhausted(60) },
      '✨ AI has reached its limit for today and is resting until tomorrow.',
    ],
    [
      { kind: 'size', block: 'too_many_rules' },
      'This organism has too many rules for the AI designer',
    ],
    [
      { kind: 'size', block: 'too_many_conditions' },
      "One of this organism's rules has too many conditions for the AI designer",
    ],
    [{ kind: 'size', block: 'too_large' }, 'This organism is too large for the AI designer'],
    [{ kind: 'no_rules' }, "Add a rule first: there's nothing to explain yet."],
    [{ kind: 'rules_invalid' }, 'Finish or remove the rules that have errors first.'],
    [{ kind: 'no_prompt' }, ''],
  ])('%o', (block, reason) => {
    expect(triggerBlockReason(block)).toBe(reason);
  });
});

describe('failureMessage', () => {
  const ACTIONS: FailedAction[] = ['names', 'describe', 'explain', 'refine'];
  it.each(
    ACTIONS.flatMap((action) => WIRE_FAILURE_OUTCOMES.map((outcome) => [action, outcome] as const)),
  )('%s, %s: has a sentence that shows no outcome id', (action, outcome) => {
    const message = failureMessage(action, outcome, 60);
    expect(message).toMatch(/\.$/);
    for (const id of WIRE_FAILURE_OUTCOMES) {
      // `unsafe`, `unavailable` and `timeout` are words: none may appear either.
      expect(message).not.toContain(id);
    }
  });

  it.each(ACTIONS)('%s: answers an injection as off topic, a timeout as unavailable', (action) => {
    expect(failureMessage(action, 'injection')).toBe(failureMessage(action, 'off_topic'));
    expect(failureMessage(action, 'timeout')).toBe(failureMessage(action, 'unavailable'));
  });

  it.each([
    ['unsafe', "I can't suggest names for this one. Try changing its name or description."],
    ['off_topic', 'I can only suggest names for organisms. Try changing its name or description.'],
    ['invalid_output', "I couldn't come up with names this time. Try again."],
  ] as const)('%s: a names request asks for no description', (outcome, sentence) => {
    expect(failureMessage('names', outcome)).toBe(sentence);
    expect(failureMessage('describe', outcome)).toMatch(/Try describing/);
  });

  it.each([
    ['unsafe', "I can't explain this one. Try changing its name or description."],
    ['off_topic', 'I can only explain organisms. Try changing its name or description.'],
    ['invalid_output', "I couldn't explain this one. Try again."],
  ] as const)('%s: an explanation has its own words', (outcome, sentence) => {
    expect(failureMessage('explain', outcome)).toBe(sentence);
  });

  it.each([
    [
      'unsafe',
      "I can't help with that one. Try saying what should change about how it lives, grows or dies.",
    ],
    [
      'off_topic',
      'I can only change how this organism lives, grows or dies. Try saying what should be different.',
    ],
    ['invalid_output', "I couldn't make that change. Try saying it another way."],
  ] as const)('%s: a follow-up has its own words', (outcome, sentence) => {
    expect(failureMessage('refine', outcome)).toBe(sentence);
  });

  it.each([
    [60, 'limit for today and is resting until tomorrow'],
    [86_400, 'limit for today and is resting until tomorrow'],
    [86_401, 'limit for this month and is resting until next month'],
    [undefined, 'limit and is resting for now'],
  ])('a reached cap with %s seconds left: its %s', (seconds, when) => {
    expect(failureMessage('names', 'budget_exhausted', seconds)).toBe(
      `✨ AI has reached its ${when}. You can still build and edit organisms by hand.`,
    );
  });
});

describe('warningSentence', () => {
  it('has a sentence for every warning, that names no id', () => {
    const sentences = RuleWarningIdSchema.options.map(warningSentence);
    expect(new Set(sentences).size).toBe(RuleWarningIdSchema.options.length);
    for (const sentence of sentences) {
      expect(sentence).toMatch(/\.$/);
      for (const id of RuleWarningIdSchema.options) expect(sentence).not.toContain(id);
    }
  });
});

describe('factChipText', () => {
  const solo = (fact: FactTag['fact'], value: FactTag['value']): FactTag => ({
    kind: 'fact',
    fact,
    run: 'solo',
    value,
  });
  const list = (fact: FactTag['fact'], value: string[]): FactTag => ({ kind: 'fact', fact, value });
  const { generations } = FACT_RUN_PROTOCOL;

  it.each<[FactTag, string, string[]]>([
    [solo('trend', 'grows'), 'trend: grows', []],
    [solo('extinction', [3, 4, 4]), 'extinction: 3, 4, 4', []],
    [solo('oscillation', ['none', 'none', 2]), 'oscillation: none, none, 2', []],
    [solo('maxAge', { atLeast: 7 }), 'maxAge: ≥ 7', []],
    [solo('maxAge', 3), 'maxAge: 3', []],
    [solo('maxAge', generations), `maxAge: ${generations} (the whole run)`, []],
    [solo('extinction', [generations]), `extinction: ${generations}`, []],
    [{ ...solo('trend', 'dies_out'), run: 'withRival' }, 'with a rival · trend: dies_out', []],
    [{ ...solo('ruleFired', 12), ruleId: 'r1' }, 'fired: 12', ['r1']],
    [
      { ...solo('ruleFired', 0), run: 'withRival', ruleId: 'r1' },
      'with a rival · fired: 0',
      ['r1'],
    ],
    [list('neverFired', ['r1', 'r2']), 'neverFired', ['r1', 'r2']],
    [list('needsRival', ['r1']), 'needsRival', ['r1']],
    [list('needsTarget', ['r1']), 'needsTarget', ['r1']],
    [list('neverFired', []), 'neverFired: none', []],
  ])('%o', (tag, text, ruleIds) => {
    expect(factChipText(tag)).toBe(text);
    expect(factChipRuleIds(tag)).toEqual(ruleIds);
  });
});

describe('a generated draft (Story 8.17)', () => {
  const report: DraftReport = { name: 'Quiet Pair', ruleCount: 3, claims: [], mismatches: [] };
  const DIES_OUT: TraitMismatch = { fact: 'trend', claimed: 'stable', measured: 'dies_out' };

  it.each([
    [1, 'I built “Quiet Pair” with 1 rule. Nothing is saved until you click Save.'],
    [3, 'I built “Quiet Pair” with 3 rules. Nothing is saved until you click Save.'],
  ])('says what was built, with %i rule(s)', (ruleCount, sentence) => {
    expect(draftBuiltSentence({ ...report, ruleCount })).toBe(sentence);
  });

  it.each([
    [1, 'I changed “Quiet Pair”. It now has 1 rule. Nothing is saved until you click Save.'],
    [0, 'I changed “Quiet Pair”. It now has 0 rules. Nothing is saved until you click Save.'],
  ])('says what a follow-up left, with %i rule(s)', (ruleCount, sentence) => {
    expect(draftChangedSentence({ ...report, ruleCount })).toBe(sentence);
  });

  it.each<[TraitClaim, TraitMismatch | undefined, string]>([
    [{ fact: 'trend', value: 'stable' }, undefined, 'trend: stable ✓'],
    [{ fact: 'maxAge', value: { atLeast: 7 } }, undefined, 'maxAge: ≥ 7 ✓'],
    [
      { fact: 'maxAge', value: FACT_RUN_PROTOCOL.generations },
      undefined,
      `maxAge: ${FACT_RUN_PROTOCOL.generations} (the whole run) ✓`,
    ],
    [{ fact: 'trend', value: 'stable' }, DIES_OUT, 'trend: intended stable · measured dies_out'],
    [
      { fact: 'oscillation', value: 2 },
      { fact: 'oscillation', claimed: 2, measured: [2, 'none', 2] },
      'oscillation: intended 2 · measured 2, none, 2',
    ],
  ])('the chip of %o', (claim, mismatch, text) => {
    expect(claimChipText(claim, mismatch)).toBe(text);
  });

  it.each<[TraitMismatch, string]>([
    [DIES_OUT, 'dies out'],
    [{ fact: 'trend', claimed: 'grows', measured: 'stable' }, 'stays about the same size'],
    [{ fact: 'trend', claimed: 'stable', measured: 'grows' }, 'keeps growing'],
    [{ fact: 'trend', claimed: 'stable', measured: 'shrinks' }, 'shrinks'],
    [{ fact: 'trend', claimed: 'stable', measured: 'wanders' }, 'keeps changing without settling'],
    [{ fact: 'oscillation', claimed: 2, measured: ['none', 'none', 'none'] }, "doesn't blink"],
    [{ fact: 'oscillation', claimed: 2, measured: [3, 3, 3] }, 'blinks every 3 cycles'],
    [
      { fact: 'oscillation', claimed: 2, measured: [2, 'none', 2] },
      'blinks differently from one test dish to the next',
    ],
    [{ fact: 'maxAge', claimed: 5, measured: 0 }, 'has cells that reach age 0 at most'],
    [
      { fact: 'maxAge', claimed: 5, measured: FACT_RUN_PROTOCOL.generations },
      'has cells that live through the whole test run',
    ],
    [
      { fact: 'maxAge', claimed: 5, measured: { atLeast: 7 } },
      'has cells that reach age 7 or more',
    ],
  ])('the note names what was measured: %o', (mismatch, clause) => {
    expect(mismatchNote([mismatch])).toBe(
      `This one may not behave quite as described: it ${clause}. You can keep it, tweak it, or try again.`,
    );
  });

  it('joins several mismatches in one sentence', () => {
    expect(mismatchNote([DIES_OUT, { fact: 'maxAge', claimed: 5, measured: 2 }])).toContain(
      'it dies out, and has cells that reach age 2 at most.',
    );
  });

  it('is announced with the note’s own sentence when it differs', () => {
    expect(draftAnnouncement(report)).toBe(
      'Draft ready: “Quiet Pair”. Nothing is saved until you click Save.',
    );
    expect(draftAnnouncement({ ...report, mismatches: [DIES_OUT] })).toBe(
      'Draft ready: “Quiet Pair”. This one may not behave quite as described: it dies out.',
    );
  });

  it('a prompt that is too large is not called an organism', () => {
    expect(DESCRIBE_TOO_LARGE).not.toMatch(/organism/);
  });
});
