import { WIRE_FAILURE_OUTCOMES, type DesignerStatus } from '@gol/designer';
import { describe, expect, it } from 'vitest';
import { availabilityMessage, failureMessage, triggerBlockReason } from './designerCopy';
import type { FailedAction } from './aiSession';
import type { AiTriggerBlock } from './useNameSuggestions';

const exhausted = (retryAfterSeconds: number): DesignerStatus => ({
  status: 'budget_exhausted',
  retryAfterSeconds,
});

describe('availabilityMessage', () => {
  it.each([[null], [{ status: 'available' } as const]])('says nothing for %o', (status) => {
    expect(availabilityMessage(status)).toBeNull();
  });

  it.each<[DesignerStatus, string, RegExp]>([
    [{ status: 'not_configured' }, "✨ AI isn't set up in this build.", /by hand\.$/],
    [
      exhausted(0),
      '✨ AI has reached its limit for today and is resting until tomorrow.',
      /^The ✨ features are off until it's back\. You can still build and edit organisms by hand\.$/,
    ],
    [
      exhausted(86_400),
      '✨ AI has reached its limit for today and is resting until tomorrow.',
      /by hand\.$/,
    ],
    [
      exhausted(86_401),
      '✨ AI has reached its limit for this month and is resting until next month.',
      /by hand\.$/,
    ],
    [
      { status: 'unavailable' },
      'The AI designer is resting right now.',
      /^You can still build organisms by hand\. If it stays this way, save your organism, then reload the page\.$/,
    ],
  ])('%o', (status, title, body) => {
    const message = availabilityMessage(status);
    expect(message?.title).toBe(title);
    expect(message?.body).toMatch(body);
  });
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
  ])('%o', (block, reason) => {
    expect(triggerBlockReason(block)).toBe(reason);
  });
});

describe('failureMessage', () => {
  const ACTIONS: FailedAction[] = ['names', 'describe'];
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
