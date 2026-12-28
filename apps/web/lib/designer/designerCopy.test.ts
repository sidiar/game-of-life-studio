import { WIRE_FAILURE_OUTCOMES, type DesignerStatus } from '@gol/designer';
import { describe, expect, it } from 'vitest';
import { availabilityMessage, failureMessage, triggerBlockReason } from './designerCopy';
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
    [exhausted(0), '✨ AI is resting until tomorrow.', /limit has been reached.*by hand\.$/],
    [exhausted(86_400), '✨ AI is resting until tomorrow.', /by hand\.$/],
    [exhausted(86_401), '✨ AI is resting until next month.', /by hand\.$/],
    [
      { status: 'unavailable' },
      'The organism designer is resting right now.',
      /^You can still build one by hand\. If it stays this way, save your organism, then reload the page\.$/,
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
    [{ kind: 'availability', status: exhausted(60) }, '✨ AI is resting until tomorrow.'],
    [
      { kind: 'size', block: 'too_many_rules' },
      'This organism has too many rules for the designer',
    ],
    [{ kind: 'size', block: 'too_large' }, 'This organism is too large for the designer'],
  ])('%o', (block, reason) => {
    expect(triggerBlockReason(block)).toBe(reason);
  });
});

describe('failureMessage', () => {
  it.each(WIRE_FAILURE_OUTCOMES)('%s has a sentence that shows no outcome id', (outcome) => {
    const message = failureMessage(outcome, 60);
    expect(message).toMatch(/\.$/);
    for (const id of WIRE_FAILURE_OUTCOMES) {
      // `unsafe`, `unavailable` and `timeout` are words: none may appear either.
      expect(message).not.toContain(id);
    }
  });

  it('answers an injection as off topic, and a timeout as unavailable', () => {
    expect(failureMessage('injection')).toBe(failureMessage('off_topic'));
    expect(failureMessage('timeout')).toBe(failureMessage('unavailable'));
  });

  it.each([
    [60, 'until tomorrow'],
    [86_400, 'until tomorrow'],
    [86_401, 'until next month'],
    [undefined, 'for now'],
  ])('a reached cap with %s seconds left rests %s', (seconds, when) => {
    expect(failureMessage('budget_exhausted', seconds)).toContain(when);
  });
});
